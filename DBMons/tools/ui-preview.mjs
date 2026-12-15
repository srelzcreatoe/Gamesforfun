// JSON UI previewer: renders the generated hud_screen.json / server_form.json (the subset of JSON UI the
// DBMon generator emits: panels, images incl. nineslice, labels, buttons, collection panels, global /
// collection / view bindings with the '%.Ns' slicing expression language) for sample data built by the
// real encoders (tools/ui-scenarios.ts), then screenshots them with Playwright.
// Usage: node tools/ui-preview.mjs [filter]   -> build/ui-preview/<scenario>.png
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RP = path.join(ROOT, 'build/packs/DBMon_RP');
const OUT = path.join(ROOT, 'build/ui-preview');
const VW = 427, VH = 240, Z = 3; // GUI scale 3 at 1281x720
fs.mkdirSync(OUT, { recursive: true });

// ---------------------------------------------------------------------------------- scenarios
const bundle = await build({ entryPoints: [path.join(ROOT, 'tools/ui-scenarios.ts')], bundle: true, write: false, format: 'iife', platform: 'neutral', loader: { '.json': 'json' }, logLevel: 'error' });
new Function(bundle.outputFiles[0].text)();
const filter = process.argv[2];
const scenarios = globalThis.__SCENARIOS__.filter((s) => !filter || s.name.includes(filter));

// ---------------------------------------------------------------------------------- expressions
function tokenize(src) {
  const t = []; let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === "'") { let j = i + 1; while (src[j] !== "'") j++; t.push({ k: 's', v: src.slice(i + 1, j) }); i = j + 1; continue; }
    if ('()*-+=<>'.includes(c)) { t.push({ k: 'op', v: c }); i++; continue; }
    if (c === '#' || c === '$') { let j = i + 1; while (j < src.length && /[\w.]/.test(src[j])) j++; t.push({ k: 'id', v: src.slice(i, j) }); i = j; continue; }
    if (/\d/.test(c)) { let j = i; while (j < src.length && /[\d.]/.test(src[j])) j++; t.push({ k: 'n', v: Number(src.slice(i, j)) }); i = j; continue; }
    let j = i; while (j < src.length && /[a-z]/.test(src[j])) j++;
    const w = src.slice(i, j); if (!w) throw new Error('bad expr at ' + src.slice(i)); t.push({ k: 'op', v: w }); i = j;
  }
  return t;
}
function evaluate(src, scope) {
  const t = tokenize(src); let p = 0;
  const peek = () => t[p], eat = (v) => { if (t[p]?.v !== v) throw new Error(`expected ${v} in ${src}`); p++; };
  const num = (x) => (typeof x === 'number' ? x : Number(x));
  const or = () => { let a = and(); while (peek()?.v === 'or') { p++; const b = and(); a = !!a || !!b; } return a; };
  const and = () => { let a = cmp(); while (peek()?.v === 'and') { p++; const b = cmp(); a = !!a && !!b; } return a; };
  const cmp = () => { let a = add(); while (['=', '<', '>'].includes(peek()?.v)) { const o = t[p++].v; const b = add(); a = o === '=' ? (typeof a === 'number' || typeof b === 'number' ? num(a) === num(b) : String(a) === String(b)) : o === '<' ? num(a) < num(b) : num(a) > num(b); } return a; };
  const add = () => { let a = mul(); while (['-', '+'].includes(peek()?.v)) { const o = t[p++].v; const b = mul(); if (o === '+') a = typeof a === 'number' && typeof b === 'number' ? a + b : String(a) + String(b); else a = typeof a === 'number' && typeof b === 'number' ? a - b : String(a).split(String(b)).join(''); } return a; };
  const mul = () => { let a = un(); while (peek()?.v === '*') { p++; const b = un(); const m = typeof a === 'string' && /^%\.(\d+)s$/.exec(a); a = m ? Buffer.from(String(b)).subarray(0, Number(m[1])).toString() : num(a) * num(b); } return a; };
  const un = () => {
    const x = t[p++];
    if (x.v === 'not') return !un();
    if (x.v === '(') { const v = or(); eat(')'); return v; }
    if (x.k === 's' || x.k === 'n') return x.v;
    if (x.k === 'id') return scope[x.v] ?? '';
    throw new Error('unexpected ' + JSON.stringify(x) + ' in ' + src);
  };
  const v = or(); if (p !== t.length) throw new Error('trailing tokens in ' + src); return v;
}

// ---------------------------------------------------------------------------------- tree
const defs = { hud: JSON.parse(fs.readFileSync(path.join(RP, 'ui/hud_screen.json'), 'utf8')), server_form: JSON.parse(fs.readFileSync(path.join(RP, 'ui/server_form.json'), 'utf8')) };
function splitName(k) { const [n, ref] = k.split('@'); return { n, ref }; }
function resolve(ref) { const [ns, name] = ref.split('.'); return defs[ns]?.[name]; }
function texInfo(tex) {
  const f = path.join(RP, tex + '.png');
  if (!fs.existsSync(f)) return null;
  const j = path.join(RP, tex + '.json');
  const nine = fs.existsSync(j) ? JSON.parse(fs.readFileSync(j, 'utf8')) : null;
  return { url: 'data:image/png;base64,' + fs.readFileSync(f).toString('base64'), nine };
}
const texCache = new Map();
const tex = (t) => { if (!texCache.has(t)) texCache.set(t, texInfo(t)); return texCache.get(t); };
const glyphPages = { E1: tex('font/glyph_E1'), E2: tex('font/glyph_E2') };

const COLORS = { 0: '#000', 1: '#00a', 2: '#0a0', 3: '#0aa', 4: '#a00', 5: '#a0a', 6: '#fa0', 7: '#aaa', 8: '#555', 9: '#55f', a: '#5f5', b: '#5ff', c: '#f55', d: '#f5f', e: '#ff5', f: '#fff', g: '#dd0' };
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
function richText(text, base, scale) {
  let col = base, bold = false, html = '';
  const parts = String(text).split(/(§.)/);
  for (const part of parts) {
    if (/^§.$/.test(part)) { const c = part[1]; if (c === 'r') { col = base; bold = false; } else if (c === 'l') bold = true; else if (COLORS[c]) col = COLORS[c]; continue; }
    if (!part) continue;
    let inner = '';
    for (const ch of part) {
      const cp = ch.codePointAt(0);
      if (cp >= 0xe100 && cp <= 0xe2ff) {
        const page = cp >> 8 === 0xe1 ? 'E1' : 'E2', i = cp & 255, cell = page === 'E1' ? 16 : 32, sheet = page === 'E1' ? 256 : 512;
        const sz = 9 * scale * Z, k = sz / cell;
        inner += `<span style="display:inline-block;width:${sz}px;height:${sz}px;background:url(${glyphPages[page].url}) -${(i % 16) * cell * k}px -${Math.floor(i / 16) * cell * k}px/${sheet * k}px ${sheet * k}px;image-rendering:pixelated;vertical-align:-${scale * Z}px"></span>`;
      } else inner += esc(ch);
    }
    html += `<span style="color:${col};${bold ? 'font-weight:bold;' : ''}">${inner}</span>`;
  }
  return html.replace(/\n/g, '<br>');
}

function anchorPt(a, w, h) {
  const [v, hz] = a === 'center' ? ['middle', 'middle'] : a.split('_');
  const x = { left: 0, middle: w / 2, right: w }[hz === undefined ? 'middle' : hz] ?? w / 2;
  const y = { top: 0, middle: h / 2, bottom: h }[v] ?? h / 2;
  if (a === 'top_middle') return [w / 2, 0]; if (a === 'bottom_middle') return [w / 2, h]; if (a === 'left_middle') return [0, h / 2]; if (a === 'right_middle') return [w, h / 2];
  return [x, y];
}
function dim(v, parent, auto) { if (typeof v === 'number') return v; if (v === '100%') return parent; if (v === 'default') return auto; const m = /^(\d+)%$/.exec(v ?? ''); if (m) return (parent * Number(m[1])) / 100; return auto ?? parent; }

/**
 * Renders a control and its children into ctx.out as flat, absolutely positioned divs. JSON UI layers are
 * cumulative (child = parent + own), so every div gets z-index = absolute layer; clipping is carried down
 * as an absolute rectangle and applied with clip-path.
 */
function renderControl(name, def, ctx, parent) {
  const { n, ref } = splitName(name);
  let d = def;
  if (ref && ref !== 'common.button') { const base = resolve(ref); if (!base) return; d = { ...base, ...def }; }
  if (ref === 'server_form.long_form' || n === 'vanilla') return;
  const isButton = ref === 'common.button';
  const type = isButton ? 'button' : d.type ?? 'panel';
  const cidx = d.collection_index ?? ctx.cidx;
  const scope = { ...ctx.globals };
  const item = ctx.buttons?.[cidx];
  for (const b of d.bindings ?? []) {
    if (b.binding_type === 'collection_details') continue;
    if (b.binding_type === 'view') { scope[b.target_property_name] = evaluate(b.source_property_name, scope); continue; }
    if (b.binding_type === 'collection') { const v = b.binding_name === '#form_button_text' ? item?.text ?? '' : item?.icon ?? ''; scope[b.binding_name_override ?? b.binding_name] = v; continue; }
    scope[b.binding_name_override ?? b.binding_name] = ctx.globals[b.binding_name] ?? '';
  }
  const visible = scope['#visible'] !== undefined ? !!scope['#visible'] : d.visible !== false;
  if (!visible) return;
  const scale = d.font_scale_factor ?? 1;
  let text = '';
  if (type === 'label') { text = d.text === '#form_text' ? ctx.globals['#form_text'] ?? '' : typeof d.text === 'string' && d.text.startsWith('#') ? scope[d.text] ?? '' : d.text ?? ''; }
  const w = dim(d.size?.[0], parent.w, parent.w);
  // labels with a 'default' height wrap to their width in Bedrock: estimate ~5.6 px per glyph at scale 1
  const lines = String(text).replace(/§./g, '').split('\n').reduce((n, l) => n + Math.max(1, Math.ceil((l.length * 5.6 * scale) / Math.max(1, w))), 0);
  const h = dim(d.size?.[1], parent.h, lines * 10 * scale);
  const [ax, ay] = anchorPt(d.anchor_from ?? 'center', parent.w, parent.h), [bx, by] = anchorPt(d.anchor_to ?? 'center', w, h);
  const x = parent.x + ax + (d.offset?.[0] ?? 0) - bx, y = parent.y + ay + (d.offset?.[1] ?? 0) - by;
  const layer = parent.layer + (d.layer ?? 0);
  const alpha = (parent.alpha ?? 1) * (d.alpha ?? 1);
  const clip = parent.clip;
  const st = [`left:${x * Z}px`, `top:${y * Z}px`, `width:${w * Z}px`, `height:${h * Z}px`, `z-index:${Math.round(layer * 10)}`];
  if (alpha !== 1) st.push(`opacity:${alpha}`);
  if (clip) st.push(`clip-path:inset(${Math.max(0, clip.y - y) * Z}px ${Math.max(0, x + w - clip.x - clip.w) * Z}px ${Math.max(0, y + h - clip.y - clip.h) * Z}px ${Math.max(0, clip.x - x) * Z}px)`);
  let inner = '', draw = false;
  if (type === 'image') {
    const t = scope['#texture'] ?? d.texture;
    draw = true;
    if (t === 'textures/ui/white_background') st.push(`background:rgb(${(d.color ?? [1, 1, 1]).map((c) => Math.round(c * 255)).join(',')})`);
    else if (t) {
      const ti = tex(t);
      if (!ti) { ctx.missing.add(t); st.push('background:repeating-conic-gradient(#f0f 0 25%,#000 0 50%) 0 0/8px 8px'); }
      else if (ti.nine) { const n9 = ti.nine.nineslice_size; st.push(`border-style:solid;border-width:${n9 * Z}px;border-image:url(${ti.url}) ${n9} fill stretch;box-sizing:border-box`); }
      else st.push(`background:url(${ti.url}) 0 0/100% 100% no-repeat`);
    }
  }
  if (type === 'label') {
    draw = true;
    const col = `rgb(${(d.color ?? [1, 1, 1]).map((c) => Math.round(c * 255)).join(',')})`;
    st.push(`font-size:${8 * scale * Z}px;line-height:${10 * scale * Z}px;text-align:${d.text_alignment ?? 'left'};white-space:pre-wrap;overflow-wrap:anywhere;color:${col}`);
    if (d.shadow) st.push(`text-shadow:${scale * Z}px ${scale * Z}px 0 rgba(0,0,0,.55)`);
    inner = richText(text, col, scale);
  }
  if (draw) ctx.out.push(`<div class="c ${type}" data-n="${n}" style="${st.join(';')}">${inner}</div>`);
  const me = { x, y, w, h, layer, alpha, clip: d.clips_children ? intersect(clip, { x, y, w, h }) : clip };
  for (const c of d.controls ?? []) for (const [k, v] of Object.entries(c)) {
    if (isButton && (k === 'hover' || k === 'pressed') && ctx.hover !== cidx) continue;
    if (isButton && k === 'pressed') continue;
    if (isButton && k === 'default' && ctx.hover === cidx) continue;
    renderControl(k, v, { ...ctx, cidx }, me);
  }
}
function intersect(a, b) {
  if (!a) return b;
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  return { x, y, w: Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x), h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y) };
}

// ---------------------------------------------------------------------------------- backdrops
function backdrop(kind) {
  if (kind === 'battle') return 'linear-gradient(#7fb6ef 0%,#b9dcf7 44%,#6fae4e 45%,#4f8c38 100%)';
  if (kind === 'lab') return 'linear-gradient(#e8e1d0 0%,#d8cfb8 60%,#b59a74 61%,#9a7f5c 100%)';
  return 'linear-gradient(#8ec5f4 0%,#cfe8fa 50%,#78b85a 51%,#4e8a3a 100%)';
}

function page(sc) {
  const ctx = { globals: {}, buttons: null, hover: sc.form?.hover, missing: new Set(), out: [] };
  if (sc.hud) {
    ctx.globals = { '#hud_title_text_string': sc.hud.title, '#hud_subtitle_text_string': sc.hud.subtitle };
    for (const v of defs.hud.root_panel.modifications[0].value) for (const k of Object.keys(v)) renderControl(k, {}, ctx, { x: 0, y: 0, w: VW, h: VH, layer: 0 });
  }
  let html = `<div style="position:absolute;left:0;top:0;width:100%;height:100%;isolation:isolate;z-index:1">${ctx.out.join('')}</div>`;
  if (sc.form) {
    const fctx = { ...ctx, out: [], globals: { '#title_text': sc.form.title, '#form_text': sc.form.body }, buttons: sc.form.buttons };
    renderControl('router', defs.server_form.dbm_router, fctx, { x: 0, y: 0, w: VW, h: VH, layer: 0 });
    html += `<div style="position:absolute;left:0;top:0;width:100%;height:100%;background:rgba(0,0,0,.25);z-index:2"></div>`;
    html += `<div style="position:absolute;left:0;top:0;width:100%;height:100%;isolation:isolate;z-index:3">${fctx.out.join('')}</div>`;
  }
  return { html: `<!doctype html><html><head><meta charset="utf-8"><style>
    body{margin:0;width:${VW * Z}px;height:${VH * Z}px;overflow:hidden;background:${backdrop(sc.bg)};font-family:'DejaVu Sans','Noto Sans',sans-serif;}
    .c{position:absolute;image-rendering:pixelated;}
    </style></head><body>${sc.bgImg ?? ''}${html}</body></html>`, missing: ctx.missing };
}

const browser = await chromium.launch();
const pg = await browser.newPage({ viewport: { width: VW * Z, height: VH * Z } });
for (const sc of scenarios) {
  if (fs.existsSync(path.join(ROOT, `build/ui-preview/bg_${sc.bg}.png`))) sc.bgImg = `<img src="data:image/png;base64,${fs.readFileSync(path.join(ROOT, `build/ui-preview/bg_${sc.bg}.png`)).toString('base64')}" style="position:absolute;left:0;top:0;width:100%;height:100%;image-rendering:pixelated">`;
  const { html, missing } = page(sc);
  await pg.setContent(html);
  await pg.screenshot({ path: path.join(OUT, `${sc.name}.png`) });
  console.log(sc.name, missing.size ? 'MISSING ' + [...missing].join(', ') : 'ok');
}
await browser.close();
