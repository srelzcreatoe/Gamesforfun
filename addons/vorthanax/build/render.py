"""Small OpenGL (moderngl/EGL) renderer for previewing Bedrock models:
texture-mapped cubes, emissive alpha (Bedrock entity_emissive_alpha),
shadow mapping, sky, voxel terrain, additive particles, bloom."""
import math
import numpy as np
import moderngl
from PIL import Image

VS_MAIN = """
#version 330
uniform mat4 u_vp; uniform mat4 u_lvp;
in vec3 in_pos; in vec3 in_nrm; in vec2 in_uv; in float in_tex;
out vec3 v_pos; out vec3 v_nrm; out vec2 v_uv; out vec4 v_lpos; flat out int v_tex;
void main(){ v_pos=in_pos; v_nrm=in_nrm; v_uv=in_uv; v_tex=int(in_tex+0.5);
 v_lpos=u_lvp*vec4(in_pos,1.0); gl_Position=u_vp*vec4(in_pos,1.0);}"""

FS_MAIN = """
#version 330
uniform sampler2D u_tex0; uniform sampler2D u_tex1; uniform sampler2D u_tex2; uniform sampler2D u_tex3; uniform sampler2D u_tex4; uniform sampler2D u_shadow;
uniform vec3 u_sun; uniform vec3 u_sun_col; uniform vec3 u_amb_top; uniform vec3 u_amb_bot;
uniform vec3 u_cam; uniform vec3 u_fog_col; uniform float u_fog_near; uniform float u_fog_far;
uniform float u_hurt; uniform vec3 u_rim_col; uniform float u_glow_gain;
uniform vec3 u_plight; uniform vec3 u_plight_col; uniform float u_plight_rad;
in vec3 v_pos; in vec3 v_nrm; in vec2 v_uv; in vec4 v_lpos; flat in int v_tex;
layout(location=0) out vec4 o_col; layout(location=1) out vec4 o_glow;
float shadow(){ vec3 p=v_lpos.xyz/v_lpos.w*0.5+0.5; if(p.x<0.0||p.x>1.0||p.y<0.0||p.y>1.0) return 1.0;
 float s=0.0; vec2 ts=1.0/vec2(textureSize(u_shadow,0)); float bias=0.0015;
 for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++){ float d=texture(u_shadow,p.xy+vec2(i,j)*ts*1.2).r; s+= (p.z-bias>d)?0.0:1.0; }
 return s/9.0; }
void main(){
 vec4 t; if(v_tex==0) t=texture(u_tex0,v_uv); else if(v_tex==1) t=texture(u_tex1,v_uv); else if(v_tex==2) t=texture(u_tex2,v_uv); else if(v_tex==3) t=texture(u_tex3,v_uv); else t=texture(u_tex4,v_uv);
 float glow=0.0;
 if(v_tex==0||v_tex==3){ glow=1.0-t.a; } else if(v_tex==4){ glow=0.12; if(t.a<0.02) discard; } else { if(t.a<0.5) discard; }
 vec3 n=normalize(v_nrm); if(!gl_FrontFacing) n=-n;
 float nd=dot(n,normalize(u_sun)); float sh=shadow();
 float dif=max(nd,0.0)*sh;
 vec3 amb=mix(u_amb_bot,u_amb_top,n.y*0.5+0.5);
 vec3 V=normalize(u_cam-v_pos); float rim=pow(1.0-max(dot(n,V),0.0),3.0);
 vec3 light=amb+u_sun_col*dif+u_rim_col*rim*0.9;
 vec3 Lp=u_plight-v_pos; float dl=length(Lp); float pl=max(dot(n,Lp/dl),0.0)*max(1.0-dl/u_plight_rad,0.0);
 light+=u_plight_col*pl*pl;
 // minecraft-ish face shading
 light*= (abs(n.y)>0.7)? (n.y>0.0?1.0:0.62) : (abs(n.x)>abs(n.z)?0.84:0.92);
 vec3 c=t.rgb*mix(light,vec3(1.35),glow);
 c=mix(c,vec3(1.0,0.15,0.15),u_hurt*0.45);
 float d=length(v_pos-u_cam); float f=clamp((d-u_fog_near)/(u_fog_far-u_fog_near),0.0,1.0);
 c=mix(c,u_fog_col,f*f);
 float oa=(v_tex==4)?t.a:1.0;   // slot 4: translucent blocks (clouds, portals), drawn in a blended pass
 o_col=vec4(c,oa); o_glow=vec4(t.rgb*glow*u_glow_gain*(1.0-f),oa);
}"""

VS_SHADOW = """
#version 330
uniform mat4 u_lvp; in vec3 in_pos; in vec3 in_nrm; in vec2 in_uv; in float in_tex;
out vec2 v_uv; flat out int v_tex;
void main(){ v_uv=in_uv; v_tex=int(in_tex+0.5); gl_Position=u_lvp*vec4(in_pos,1.0);} """
FS_SHADOW = """
#version 330
uniform sampler2D u_tex1; in vec2 v_uv; flat in int v_tex; void main(){ if(v_tex==1){ if(texture(u_tex1,v_uv).a<0.5) discard; } }"""

VS_QUAD = """
#version 330
in vec2 in_p; out vec2 v_uv; void main(){ v_uv=in_p*0.5+0.5; gl_Position=vec4(in_p,0.0,1.0);} """

FS_SKY = """
#version 330
uniform mat4 u_inv_vp; uniform vec3 u_cam; uniform vec3 u_top; uniform vec3 u_hor; uniform vec3 u_bot;
uniform vec3 u_sun; uniform vec3 u_sun_disc; uniform float u_stars; uniform float u_time; uniform vec3 u_rift; uniform float u_rift_amt;
uniform float u_clouds; uniform vec3 u_cloud_col;
in vec2 v_uv; layout(location=0) out vec4 o_col; layout(location=1) out vec4 o_glow;
float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
 return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
float fb(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<5;i++){ s+=a*n2(p); p*=2.03; a*=0.5;} return s; }
void main(){ vec4 q=u_inv_vp*vec4(v_uv*2.0-1.0,1.0,1.0); vec3 d=normalize(q.xyz/q.w-u_cam);
 float y=d.y; vec3 c= y>0.0 ? mix(u_hor,u_top,pow(clamp(y,0.0,1.0),0.55)) : mix(u_hor,u_bot,clamp(-y*3.0,0.0,1.0));
 vec3 g=vec3(0.0);
 float sd=max(dot(d,normalize(u_sun)),0.0); c+=u_sun_disc*pow(sd,900.0)*2.0+u_sun_disc*pow(sd,12.0)*0.25;
 g+=u_sun_disc*pow(sd,900.0)*1.5;
 if(u_stars>0.0 && y>0.0){ vec2 sp=d.xz/(y+0.25)*220.0; float s=step(0.996,h(floor(sp))); c+=vec3(s)*u_stars*smoothstep(0.0,0.3,y); }
 if(u_clouds>0.0 && y>0.02){ vec2 cp=d.xz/(y)*1.5+vec2(u_time*0.02,0.0); float cl=smoothstep(0.45,0.85,fb(cp));
   c=mix(c,u_cloud_col,cl*u_clouds*smoothstep(0.02,0.25,y)); }
 if(u_rift_amt>0.0){ float rd=max(dot(d,normalize(u_rift)),0.0); float r=pow(rd,300.0)*3.0+pow(rd,40.0)*0.6;
   float sw=fb(vec2(atan(d.z,d.x)*6.0+u_time*0.5, acos(clamp(rd,0.0,1.0))*30.0));
   vec3 rc=mix(vec3(0.6,0.1,1.0),vec3(1.0,0.75,1.0),sw)*r*u_rift_amt; c+=rc; g+=rc*0.8; }
 o_col=vec4(c,1.0); o_glow=vec4(g,1.0); }"""

VS_PART = """
#version 330
uniform mat4 u_vp; uniform vec3 u_right; uniform vec3 u_up;
in vec2 in_corner; in vec3 i_pos; in float i_size; in vec4 i_col; in float i_rot; in float i_kind;
out vec2 v_uv; out vec4 v_col; flat out int v_kind;
void main(){ float c=cos(i_rot), s=sin(i_rot); vec2 k=vec2(c*in_corner.x-s*in_corner.y, s*in_corner.x+c*in_corner.y);
 vec3 p=i_pos+(u_right*k.x+u_up*k.y)*i_size; v_uv=in_corner*0.5+0.5; v_col=i_col; v_kind=int(i_kind+0.5);
 gl_Position=u_vp*vec4(p,1.0);} """
FS_PART = """
#version 330
in vec2 v_uv; in vec4 v_col; flat in int v_kind; layout(location=0) out vec4 o_col; layout(location=1) out vec4 o_glow;
void main(){ vec2 p=v_uv*2.0-1.0; float r=length(p); float a;
 if(v_kind==1){ a=step(max(abs(p.x),abs(p.y)),0.6); }            // pixel square (minecraft-ish)
 else if(v_kind==2){ a=smoothstep(1.0,0.85,r)*smoothstep(0.55,0.75,r); } // ring
 else { a=pow(max(1.0-r,0.0),1.6); }
 vec3 c=v_col.rgb*a*v_col.a; o_col=vec4(c,1.0); o_glow=vec4(c*0.9,1.0);} """

FS_BLUR = """
#version 330
uniform sampler2D u_src; uniform vec2 u_dir; in vec2 v_uv; out vec4 o;
void main(){ float w[5]=float[](0.227,0.194,0.121,0.054,0.016); vec3 s=texture(u_src,v_uv).rgb*w[0];
 for(int i=1;i<5;i++){ s+=texture(u_src,v_uv+u_dir*float(i)).rgb*w[i]; s+=texture(u_src,v_uv-u_dir*float(i)).rgb*w[i]; }
 o=vec4(s,1.0);} """

FS_POST = """
#version 330
uniform sampler2D u_col; uniform sampler2D u_b1; uniform sampler2D u_b2; uniform float u_time; uniform float u_flash;
uniform vec3 u_grade; uniform float u_vig; uniform float u_bars;
in vec2 v_uv; out vec4 o;
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){ vec3 c=texture(u_col,v_uv).rgb; vec3 b=texture(u_b1,v_uv).rgb*0.9+texture(u_b2,v_uv).rgb*1.2;
 c+=b; c=c*u_grade; c=c/(1.0+c*0.18)*1.12;
 float v=length(v_uv-0.5); c*=1.0-u_vig*smoothstep(0.35,0.85,v);
 c+=(h(v_uv*vec2(1280.0,720.0)+u_time)-0.5)*0.025;
 c=mix(c,vec3(1.0,0.92,1.0),u_flash);
 if(v_uv.y<u_bars || v_uv.y>1.0-u_bars) c=vec3(0.0);
 o=vec4(pow(clamp(c,0.0,1.0),vec3(1.0/1.05)),1.0);} """


def perspective(fovy, aspect, near, far):
    f = 1.0 / math.tan(math.radians(fovy) / 2)
    M = np.zeros((4, 4))
    M[0, 0] = f / aspect
    M[1, 1] = f
    M[2, 2] = (far + near) / (near - far)
    M[2, 3] = 2 * far * near / (near - far)
    M[3, 2] = -1
    return M


def ortho(l, r, b, t, n, f):
    M = np.eye(4)
    M[0, 0] = 2 / (r - l)
    M[1, 1] = 2 / (t - b)
    M[2, 2] = -2 / (f - n)
    M[0, 3] = -(r + l) / (r - l)
    M[1, 3] = -(t + b) / (t - b)
    M[2, 3] = -(f + n) / (f - n)
    return M


def look_at(eye, target, up=(0, 1, 0)):
    eye, target, up = map(lambda v: np.array(v, float), (eye, target, up))
    f = target - eye
    f /= np.linalg.norm(f)
    s = np.cross(f, up)
    s /= np.linalg.norm(s)
    u = np.cross(s, f)
    M = np.eye(4)
    M[0, :3], M[1, :3], M[2, :3] = s, u, -f
    M[:3, 3] = -M[:3, :3] @ eye
    return M


def gl(m):
    return m.T.astype('f4').tobytes()


class Renderer:
    def __init__(self, W=1280, H=720, shadow_size=2048):
        self.W, self.H = W, H
        self.ctx = moderngl.create_standalone_context(backend='egl')
        ctx = self.ctx
        self.p_main = ctx.program(vertex_shader=VS_MAIN, fragment_shader=FS_MAIN)
        self.p_shadow = ctx.program(vertex_shader=VS_SHADOW, fragment_shader=FS_SHADOW)
        self.p_sky = ctx.program(vertex_shader=VS_QUAD, fragment_shader=FS_SKY)
        self.p_part = ctx.program(vertex_shader=VS_PART, fragment_shader=FS_PART)
        self.p_blur = ctx.program(vertex_shader=VS_QUAD, fragment_shader=FS_BLUR)
        self.p_post = ctx.program(vertex_shader=VS_QUAD, fragment_shader=FS_POST)
        quad = np.array([-1, -1, 1, -1, -1, 1, 1, 1], 'f4')
        qb = ctx.buffer(quad.tobytes())
        self.vao_sky = ctx.vertex_array(self.p_sky, [(qb, '2f', 'in_p')])
        self.vao_blur = ctx.vertex_array(self.p_blur, [(qb, '2f', 'in_p')])
        self.vao_post = ctx.vertex_array(self.p_post, [(qb, '2f', 'in_p')])
        self.col = ctx.texture((W, H), 4, dtype='f2')
        self.glow = ctx.texture((W, H), 4, dtype='f2')
        self.depth = ctx.depth_renderbuffer((W, H))
        self.fbo = ctx.framebuffer([self.col, self.glow], self.depth)
        self.sh_tex = ctx.depth_texture((shadow_size, shadow_size))
        self.sh_tex.compare_func = ''
        self.sh_fbo = ctx.framebuffer(depth_attachment=self.sh_tex)
        hw, hh = W // 2, H // 2
        self.b = [ctx.texture((hw, hh), 4, dtype='f2') for _ in range(2)]
        self.b2 = [ctx.texture((W // 4, H // 4), 4, dtype='f2') for _ in range(2)]
        for t in self.b + self.b2 + [self.col, self.glow]:
            t.filter = (moderngl.LINEAR, moderngl.LINEAR)
            t.repeat_x = t.repeat_y = False
        self.bf = [ctx.framebuffer([t]) for t in self.b]
        self.bf2 = [ctx.framebuffer([t]) for t in self.b2]
        self.out = ctx.texture((W, H), 3)
        self.out_fbo = ctx.framebuffer([self.out])
        corner = np.array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1], 'f4')
        self.corner_buf = ctx.buffer(corner.tobytes())
        self.textures = {}
        self.dummy = ctx.texture((1, 1), 4, bytes([0, 0, 0, 0]))
        self.static = []   # (vbo, vao_main, vao_shadow, n)
        self.trans = []    # translucent static meshes (texture slot 4), blended after the opaque pass

    def load_texture(self, slot, img):
        img = img.convert('RGBA')
        t = self.ctx.texture(img.size, 4, img.tobytes())
        t.filter = (moderngl.NEAREST, moderngl.NEAREST)
        self.textures[slot] = t

    def make_mesh(self, P, UV, N, tex_w, tex_h, tex_id):
        """P (n,4,3) quads, UV (n,4,2) in texels, N (n,3)"""
        n = len(P)
        if n == 0:
            return None
        idx = [0, 1, 2, 0, 2, 3]
        pos = P[:, idx, :].reshape(-1, 3)
        uv = (UV[:, idx, :] / np.array([tex_w, tex_h])).reshape(-1, 2)
        nrm = np.repeat(N, 6, axis=0)
        tid = np.full((n * 6, 1), float(tex_id))
        data = np.hstack([pos, nrm, uv, tid]).astype('f4')
        return data

    def upload(self, data, vbo=None):
        if vbo is None or vbo.size < data.nbytes:
            vbo = self.ctx.buffer(reserve=max(data.nbytes, 64), dynamic=True)
        vbo.write(data.tobytes())
        fmt = [(vbo, '3f 3f 2f 1f', 'in_pos', 'in_nrm', 'in_uv', 'in_tex')]
        vm = self.ctx.vertex_array(self.p_main, fmt)
        vs = self.ctx.vertex_array(self.p_shadow, [(vbo, '3f 12x 2f 1f', 'in_pos', 'in_uv', 'in_tex')])
        return vbo, vm, vs, len(data)

    def add_static(self, data):
        self.static.append(self.upload(data))

    def add_translucent(self, data):
        self.trans.append(self.upload(data))

    def render(self, cam_eye, cam_target, dyn_data, env, particles=None, fov=55, t=0.0,
               flash=0.0, bars=0.0, shake=(0, 0), extra=None):
        """extra: optional callable(renderer, vp, view) drawn into the scene buffers after the particles
        (vx_video.py draws Vorthanax's textured particles and beams with it)"""
        ctx = self.ctx
        W, H = self.W, self.H
        for u in range(8):
            self.dummy.use(u)
        dyn = self.upload(dyn_data) if dyn_data is not None and len(dyn_data) else None
        meshes = self.static + ([dyn] if dyn else [])
        # light
        sun = np.array(env['sun'], float)
        sun /= np.linalg.norm(sun)
        center = np.array(env.get('shadow_center', cam_target), float)
        R = env.get('shadow_radius', 60.0)
        lv = look_at(center + sun * 150, center, (0, 1, 0) if abs(sun[1]) < 0.99 else (1, 0, 0))
        lp = ortho(-R, R, -R, R, 1, 400)
        lvp = lp @ lv
        # shadow pass
        self.sh_fbo.use()
        self.sh_fbo.clear(depth=1.0)
        ctx.enable(moderngl.DEPTH_TEST)
        ctx.disable(moderngl.CULL_FACE)
        self.p_shadow['u_lvp'].write(gl(lvp))
        if 1 in self.textures:
            self.textures[1].use(1)
            self.p_shadow['u_tex1'].value = 1
        for vbo, vm, vs, n in meshes:
            vs.render(moderngl.TRIANGLES, vertices=n)
        # main pass
        self.fbo.use()
        ctx.viewport = (0, 0, W, H)
        self.fbo.clear(0, 0, 0, 1, depth=1.0)
        eye = np.array(cam_eye, float)
        tgt = np.array(cam_target, float)
        view = look_at(eye, tgt)
        if shake != (0, 0):
            sh = np.eye(4)
            sh[0, 3], sh[1, 3] = shake
            view = sh @ view
        proj = perspective(fov, W / H, 0.3, 900)
        vp = proj @ view
        # sky
        ctx.disable(moderngl.DEPTH_TEST)
        ps = self.p_sky
        ps['u_inv_vp'].write(gl(np.linalg.inv(vp)))
        ps['u_cam'].value = tuple(eye)
        for k in ('top', 'hor', 'bot'):
            ps['u_' + k].value = tuple(env['sky_' + k])
        ps['u_sun'].value = tuple(sun)
        ps['u_sun_disc'].value = tuple(env.get('sun_disc', (0, 0, 0)))
        ps['u_stars'].value = env.get('stars', 0.0)
        ps['u_time'].value = t
        ps['u_rift'].value = tuple(env.get('rift_dir', (0, 1, 0)))
        ps['u_rift_amt'].value = env.get('rift_amt', 0.0)
        ps['u_clouds'].value = env.get('clouds', 0.0)
        ps['u_cloud_col'].value = tuple(env.get('cloud_col', (0.3, 0.3, 0.35)))
        self.vao_sky.render(moderngl.TRIANGLE_STRIP)
        ctx.enable(moderngl.DEPTH_TEST)
        p = self.p_main
        p['u_vp'].write(gl(vp))
        p['u_lvp'].write(gl(lvp))
        p['u_sun'].value = tuple(sun)
        p['u_sun_col'].value = tuple(env['sun_col'])
        p['u_amb_top'].value = tuple(env['amb_top'])
        p['u_amb_bot'].value = tuple(env['amb_bot'])
        p['u_cam'].value = tuple(eye)
        p['u_fog_col'].value = tuple(env['fog_col'])
        p['u_fog_near'].value = env['fog_near']
        p['u_fog_far'].value = env['fog_far']
        p['u_hurt'].value = env.get('hurt', 0.0)
        p['u_rim_col'].value = tuple(env.get('rim', (0.25, 0.1, 0.35)))
        p['u_glow_gain'].value = env.get('glow_gain', 1.0)
        p['u_plight'].value = tuple(env.get('plight', (0, -999, 0)))
        p['u_plight_col'].value = tuple(env.get('plight_col', (0, 0, 0)))
        p['u_plight_rad'].value = env.get('plight_rad', 1.0)
        for i in range(5):
            if i in self.textures:
                self.textures[i].use(i)
                p['u_tex%d' % i].value = i
        self.sh_tex.use(5)
        p['u_shadow'].value = 5
        for vbo, vm, vs, n in meshes:
            vm.render(moderngl.TRIANGLES, vertices=n)
        if self.trans:
            ctx.enable(moderngl.BLEND)
            ctx.blend_func = (moderngl.SRC_ALPHA, moderngl.ONE_MINUS_SRC_ALPHA)
            self.fbo.depth_mask = False   # moderngl 5.x: the depth write mask lives on the framebuffer
            for vbo, vm, vs, n in self.trans:
                vm.render(moderngl.TRIANGLES, vertices=n)
            self.fbo.depth_mask = True   # moderngl 5.x: the depth write mask lives on the framebuffer
            ctx.disable(moderngl.BLEND)
        # particles
        if particles is not None and len(particles):
            ctx.enable(moderngl.BLEND)
            ctx.blend_func = (moderngl.ONE, moderngl.ONE)
            self.fbo.depth_mask = False   # moderngl 5.x: the depth write mask lives on the framebuffer
            inv = np.linalg.inv(view)
            right, up = inv[:3, 0], inv[:3, 1]
            pp = self.p_part
            pp['u_vp'].write(gl(vp))
            pp['u_right'].value = tuple(right)
            pp['u_up'].value = tuple(up)
            ib = self.ctx.buffer(particles.astype('f4').tobytes())
            vao = self.ctx.vertex_array(pp, [(self.corner_buf, '2f', 'in_corner'),
                                              (ib, '3f 1f 4f 1f 1f/i', 'i_pos', 'i_size', 'i_col', 'i_rot', 'i_kind')])
            vao.render(moderngl.TRIANGLES, vertices=6, instances=len(particles))
            vao.release()
            ib.release()
            self.fbo.depth_mask = True   # moderngl 5.x: the depth write mask lives on the framebuffer
            ctx.disable(moderngl.BLEND)
        if extra is not None:
            extra(self, vp, view)
        # bloom + grading on the CPU (robust on software GL)
        import cv2
        col = np.frombuffer(self.col.read(), np.float16).reshape(H, W, 4)[::-1, :, :3].astype(np.float32)
        glo = np.frombuffer(self.glow.read(), np.float16).reshape(H, W, 4)[::-1, :, :3].astype(np.float32)
        g2 = cv2.resize(glo, (W // 2, H // 2), interpolation=cv2.INTER_AREA)
        b1 = cv2.GaussianBlur(g2, (0, 0), 4.0)
        g4 = cv2.resize(g2, (W // 4, H // 4), interpolation=cv2.INTER_AREA)
        b2 = cv2.GaussianBlur(g4, (0, 0), 7.0)
        bloom = cv2.resize(b1, (W, H)) * 1.1 + cv2.resize(b2, (W, H)) * 1.6
        c = col + bloom * env.get('bloom', 1.0)
        c = c * np.array(env.get('grade', (1, 1, 1)), np.float32)
        c = c / (1.0 + c * 0.18) * 1.12
        yy, xx = np.mgrid[0:H, 0:W]
        v = np.sqrt(((xx / W) - 0.5) ** 2 + ((yy / H) - 0.5) ** 2)
        vig = 1.0 - env.get('vignette', 0.45) * np.clip((v - 0.35) / 0.5, 0, 1) ** 2
        c = c * vig[..., None]
        rng = np.random.default_rng(int(t * 1000) % 100000)
        c = c + (rng.random((H, W, 1), dtype=np.float32) - 0.5) * 0.02
        if flash > 0:
            c = c + (np.array([1.0, 0.92, 1.0], np.float32) - c) * flash
        c = np.clip(c, 0, 1) ** (1 / 1.05)
        img = (c * 255 + 0.5).astype(np.uint8)
        if bars > 0:
            bh = int(H * bars)
            img[:bh] = 0
            img[H - bh:] = 0
        if dyn:
            dyn[0].release(); dyn[1].release(); dyn[2].release()
        return img


def model_mesh(model, mats, world, tex_id=0, hidden=()):
    from geo import model_quads
    P, UV, N, META = model_quads(model, mats, hidden)
    if len(P) == 0:
        return np.zeros((0, 9), 'f4')
    Pw = (np.c_[P.reshape(-1, 3), np.ones(len(P) * 4)] @ world.T)[:, :3].reshape(P.shape)
    Nw = N @ world[:3, :3].T
    Nw /= np.linalg.norm(Nw, axis=1, keepdims=True) + 1e-9
    idx = [0, 1, 2, 0, 2, 3]
    pos = Pw[:, idx, :].reshape(-1, 3)
    uv = (UV[:, idx, :] / np.array([model.tex_w, model.tex_h])).reshape(-1, 2)
    nrm = np.repeat(Nw, 6, axis=0)
    tid = np.full((len(pos), 1), float(tex_id))
    return np.hstack([pos, nrm, uv, tid]).astype('f4')


def world_matrix(pos, yaw_deg, scale_px):
    """three-space world matrix: model px -> world blocks; yaw rotates about +Y."""
    a = math.radians(yaw_deg)
    c, s = math.cos(a), math.sin(a)
    R = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    M = np.eye(4)
    M[:3, :3] = R * scale_px
    M[:3, 3] = pos
    return M
