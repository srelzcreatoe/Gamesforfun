import sys, numpy as np
from PIL import Image
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
import view, hydra_model, paint
from geo import bone_matrices, to3
from render import Renderer, model_mesh, world_matrix
phase=int(sys.argv[1]) if len(sys.argv)>1 else 1
M=hydra_model.build(); M.pack(); tex=paint.paint_model(M,(phase,))
R=Renderer(800,450); R.load_texture(0,tex[phase]); R.load_texture(1,view.checker()); R.add_static(view.ground_data())
mats=bone_matrices(M,{})
Wm=world_matrix((0,0,0),0,view.SCALE)
dyn=model_mesh(M,mats,Wm)
def wp(bone):
    p=mats[bone]@np.r_[to3(M.bones[bone].pivot),1]; return (Wm@p)[:3]
env=view.studio_env(); env.update(sun=(-0.4,0.8,-0.5), sun_col=(1.3,1.25,1.2), amb_top=(0.6,0.58,0.68), amb_bot=(0.3,0.28,0.34))
hc=wp('head_c'); hl=wp('head_l'); print('head_c',hc,'head_l',hl, 'tail', wp('tail_blade'), 'wingtip', wp('wing_l_tip'))
shots=[(hc+np.array([-5,2,-7]), hc+np.array([0,-0.3,-2.5])), (hl+np.array([6,1,-6]), hl+np.array([0,0,-2.5])),
       ((-20,8,-22),(0,8,-4)), ((0,6,-30),(0,9,0))]
ims=[Image.fromarray(R.render(e,t,dyn,env,fov=45)) for e,t in shots]
sheet=Image.new('RGB',(1600,900))
for i,im in enumerate(ims): sheet.paste(im,((i%2)*800,(i//2)*450))
sheet.save('/tmp/close.png')
