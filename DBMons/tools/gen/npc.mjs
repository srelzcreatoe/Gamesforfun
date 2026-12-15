// NPC humans (professor, medic, clerk, gym leaders, elite council, champion, route trainers):
// procedural 64x64 classic-layout skins, plus the capsule models (thrown + display) and helper entities.
import { Img, hex2rgb, shade, mix, hash3, rng, hashStr } from '../lib/util.mjs';
import { capsuleIcon } from './icons.mjs';

// ------------------------------------------------------------------------------------------ roster
// role: professor medic clerk leader elite champion trainer townsfolk
export const NPCS = [
  { id: 'professor', role: 'professor', name: 'Professor Ada Quill', outfit: { skin: '#e8b890', hair: '#6a4a3a', hairStyle: 'bun', shirt: '#4a7ab8', pants: '#3a3a48', shoes: '#4a3020', coat: '#f4f4f0', glasses: true } },
  { id: 'medic', role: 'medic', name: 'Medic Mira', outfit: { skin: '#f0c8a8', hair: '#e86a9a', hairStyle: 'long', shirt: '#ffffff', shirt2: '#ff8ab0', pants: '#ffffff', shoes: '#ff8ab0', hat: { style: 'nurse', color: '#ffffff', mark: '#ff5a8a' } } },
  { id: 'clerk', role: 'clerk', name: 'Clerk Otto', outfit: { skin: '#c89070', hair: '#2a2a2a', hairStyle: 'short', shirt: '#5ab0e8', shirt2: '#2a6ab0', pants: '#3a4050', shoes: '#202020', apron: '#2a6ab0' } },
  // gym leaders (badge order)
  { id: 'leader_1', role: 'leader', name: 'Hazel', type: 'leaf', outfit: { skin: '#f0c8a0', hair: '#5a8a3a', hairStyle: 'ponytail', shirt: '#7ac050', shirt2: '#3a7a2a', pants: '#6a4a2a', shoes: '#4a3020', hat: { style: 'wide', color: '#c8a060' } } },
  { id: 'leader_2', role: 'leader', name: 'Coral', type: 'aqua', outfit: { skin: '#a87050', hair: '#2a8ad8', hairStyle: 'long', shirt: '#38a8e8', shirt2: '#ffffff', pants: '#1a5aa8', shoes: '#e8e8e8' } },
  { id: 'leader_3', role: 'leader', name: 'Joule', type: 'volt', outfit: { skin: '#e8c090', hair: '#f0d030', hairStyle: 'spiky', shirt: '#2a2a30', shirt2: '#f0d030', pants: '#3a3a40', shoes: '#f0d030', goggles: '#40d0ff' } },
  { id: 'leader_4', role: 'leader', name: 'Rocco', type: 'brawl', outfit: { skin: '#b07850', hair: '#1a1a1a', hairStyle: 'short', shirt: '#f0f0f0', shirt2: '#c83a2a', pants: '#f0f0f0', shoes: '#e8c0a0', belt: '#1a1a1a', bareArms: true } },
  { id: 'leader_5', role: 'leader', name: 'Vesper', type: 'toxic', outfit: { skin: '#e0c0d8', hair: '#8a3ac8', hairStyle: 'long', shirt: '#4a2a6a', shirt2: '#a85ae8', pants: '#2a1a3a', shoes: '#1a1020', coat: '#6a3a9a' } },
  { id: 'leader_6', role: 'leader', name: 'Isolde', type: 'frost', outfit: { skin: '#f8e0d8', hair: '#e8f4ff', hairStyle: 'long', shirt: '#a8d8ff', shirt2: '#ffffff', pants: '#5a8ac8', shoes: '#ffffff', hat: { style: 'beanie', color: '#ffffff' } } },
  { id: 'leader_7', role: 'leader', name: 'Morrow', type: 'shade', outfit: { skin: '#d0b8a8', hair: '#2a1a3a', hairStyle: 'swept', shirt: '#1a1a24', shirt2: '#8a2a4a', pants: '#14141c', shoes: '#0a0a10', coat: '#24202e' } },
  { id: 'leader_8', role: 'leader', name: 'Bram', type: 'terra', outfit: { skin: '#a8724a', hair: '#5a3a1a', hairStyle: 'beard', shirt: '#c88a3a', shirt2: '#6a4a2a', pants: '#5a5048', shoes: '#3a2a1a', hat: { style: 'hard', color: '#f0c030' } } },
  // elite council + champion
  { id: 'elite_1', role: 'elite', name: 'Ferrum', type: 'metal', outfit: { skin: '#c8a080', hair: '#a8b0b8', hairStyle: 'short', shirt: '#8898a8', shirt2: '#d8e0e8', pants: '#4a5058', shoes: '#2a2e34', coat: '#6a7480' } },
  { id: 'elite_2', role: 'elite', name: 'Seraphine', type: 'spirit', outfit: { skin: '#f4dcd0', hair: '#c8b0ff', hairStyle: 'long', shirt: '#f0e8ff', shirt2: '#8a6ad8', pants: '#f0e8ff', shoes: '#c8b0ff', coat: '#e0d4ff' } },
  { id: 'elite_3', role: 'elite', name: 'Zephyr', type: 'gale', outfit: { skin: '#d8a880', hair: '#e8f0f0', hairStyle: 'spiky', shirt: '#5ac8b8', shirt2: '#ffffff', pants: '#3a7a70', shoes: '#e8e8e8', scarf: '#ffffff' } },
  { id: 'elite_4', role: 'elite', name: 'Vael', type: 'wyrm', outfit: { skin: '#b88a6a', hair: '#3a2a8a', hairStyle: 'swept', shirt: '#2a1a5a', shirt2: '#d8b040', pants: '#1a1438', shoes: '#d8b040', coat: '#4a2aa8' } },
  { id: 'champion', role: 'champion', name: 'Aurelia', type: 'lumen', outfit: { skin: '#e8c0a0', hair: '#ffe080', hairStyle: 'long', shirt: '#ffffff', shirt2: '#f0c030', pants: '#f8f4e8', shoes: '#f0c030', coat: '#fff8e0', scarf: '#f0c030' } },
  // generic route trainers (16 looks)
  ...[
    ['Rookie', '#f0c8a0', '#6a4a2a', 'short', '#e84a3a', '#3a5aa8', { hat: { style: 'cap', color: '#3a5aa8' }, shorts: true }],
    ['Camper', '#d8a878', '#2a2a2a', 'short', '#6a8a3a', '#6a5a3a', { hat: { style: 'cap', color: '#6a8a3a' }, shorts: true }],
    ['Picnic Pal', '#f0d0b0', '#c87a3a', 'pigtails', '#f0a0c0', '#ffffff', { skirt: true }],
    ['Hiker', '#b88058', '#3a2a1a', 'beard', '#c86a3a', '#5a4a3a', { hat: { style: 'beanie', color: '#a83a2a' } }],
    ['Diver', '#e0b890', '#1a1a1a', 'short', '#2a7ad8', '#2a7ad8', { goggles: '#ffe040' }],
    ['Ranger', '#c89070', '#5a3a1a', 'ponytail', '#4a6a3a', '#5a4a30', { hat: { style: 'wide', color: '#6a5a3a' } }],
    ['Scholar', '#f0d0b8', '#2a2a40', 'swept', '#6a3a8a', '#2a2a3a', { glasses: true }],
    ['Ace Trainer', '#e8c098', '#c83a3a', 'spiky', '#1a1a2a', '#2a2a3a', { shirt2: '#e84a4a', coat: '#2a2a40' }],
    ['Ace Trainer', '#a87050', '#1a1a1a', 'long', '#ffffff', '#2a2a3a', { shirt2: '#3a8ae8', coat: '#3a3a50' }],
    ['Swarm Keeper', '#f0c8a0', '#8a5a2a', 'short', '#e8d040', '#6a8a3a', { hat: { style: 'wide', color: '#e8e0b0' }, shorts: true }],
    ['Biker', '#c89878', '#1a1a1a', 'mohawk', '#2a2a2a', '#3a3a48', { coat: '#1a1a1a', shirt2: '#c83a3a' }],
    ['Kindler', '#d8a070', '#e85a2a', 'spiky', '#e8682a', '#5a2a1a', { scarf: '#f0c030' }],
    ['Mystic', '#e8d0e0', '#5a2a6a', 'long', '#4a2a5a', '#2a1a30', { coat: '#3a1a48', hat: { style: 'wide', color: '#2a1a30' } }],
    ['Rider', '#b08060', '#3a2a1a', 'ponytail', '#a83a2a', '#3a3040', { coat: '#6a3a20' }],
    ['Lass', '#f8d8c0', '#e8b040', 'long', '#7ab8e8', '#ffffff', { skirt: true }],
    ['Fisher', '#d0a080', '#6a6a6a', 'beard', '#3a6aa8', '#4a4a3a', { hat: { style: 'beanie', color: '#e8e0c0' } }],
  ].map(([cls, skin, hair, hs, shirt, pants, extra], i) => ({ id: `trainer_${i}`, role: 'trainer', name: cls, outfit: { skin, hair, hairStyle: hs, shirt, pants, shoes: '#3a2a20', ...extra } })),
  // townsfolk
  ...[
    ['#e8c0a0', '#8a5a2a', 'short', '#c8a070', '#5a5a6a'],
    ['#b07850', '#1a1a1a', 'long', '#e87a8a', '#4a4a5a'],
    ['#f0d0b8', '#d8d8d8', 'bun', '#8a6aa8', '#5a4a6a'],
    ['#c89070', '#4a2a1a', 'short', '#5a9a6a', '#4a4030'],
  ].map(([skin, hair, hs, shirt, pants], i) => ({ id: `town_${i}`, role: 'townsfolk', name: 'Villager', outfit: { skin, hair, hairStyle: hs, shirt, pants, shoes: '#3a2a20' } })),
  // ---- story cast (appended: keeps the skin indices above stable)
  { id: 'rival', role: 'story', name: 'Rook', outfit: { skin: '#e8c098', hair: '#2ab8b0', hairStyle: 'spiky', shirt: '#1e1e2a', shirt2: '#2ab8b0', pants: '#2a2a3a', shoes: '#f0f0f0', coat: '#c8372a', scarf: '#f0c030', eye: '#b02a2a', gloves: '#1e1e2a' } },
  { id: 'hollow_m', role: 'story', name: 'Hollow Grunt', outfit: { skin: '#d8a880', hair: '#2a2a2a', hairStyle: 'short', shirt: '#24182e', shirt2: '#8a5ad8', pants: '#16121e', shoes: '#0a0a10', gloves: '#8a5ad8', belt: '#8a5ad8', emblem: '#c49aff', mask: '#6a3ab0', hat: { style: 'beanie', color: '#16121e' } } },
  { id: 'hollow_f', role: 'story', name: 'Hollow Grunt', outfit: { skin: '#f0c8a8', hair: '#6a3a9a', hairStyle: 'ponytail', shirt: '#24182e', shirt2: '#8a5ad8', pants: '#16121e', shoes: '#0a0a10', gloves: '#8a5ad8', belt: '#8a5ad8', emblem: '#c49aff', mask: '#6a3ab0' } },
  { id: 'admin_vex', role: 'story', name: 'Admin Vex', outfit: { skin: '#e8d0c8', hair: '#d8d4ec', hairStyle: 'long', shirt: '#16121e', shirt2: '#b07aff', pants: '#16121e', shoes: '#2a1a3a', coat: '#3a2458', emblem: '#d8b8ff', eye: '#b07aff', gloves: '#16121e' } },
  { id: 'admin_kestrel', role: 'story', name: 'Admin Kestrel', outfit: { skin: '#b88060', hair: '#f0a020', hairStyle: 'mohawk', shirt: '#3a3a48', shirt2: '#ffd040', pants: '#24242e', shoes: '#ffd040', coat: '#2a2a34', goggles: '#ffd040', emblem: '#ffd040', gloves: '#ffd040' } },
  { id: 'boss_malvek', role: 'story', name: 'Director Malvek', outfit: { skin: '#d8b8a0', hair: '#3a2a4a', hairStyle: 'swept', shirt: '#2a1a3a', shirt2: '#e0c060', pants: '#14101c', shoes: '#0a0a10', coat: '#14101c', glasses: true, emblem: '#e0c060', eye: '#b07aff', gloves: '#e0c060' } },
  { id: 'warden_elm', role: 'story', name: 'Warden Elm', outfit: { skin: '#c89878', hair: '#e8e8e0', hairStyle: 'beard', shirt: '#5a7a3a', shirt2: '#c8b070', pants: '#4a3a2a', shoes: '#3a2a1a', coat: '#3e5a2e', hat: { style: 'wide', color: '#6a5a3a' }, scarf: '#c8a0e8' } },
  { id: 'sister_lyra', role: 'story', name: 'Lyra', outfit: { skin: '#e8c098', hair: '#2ab8b0', hairStyle: 'long', shirt: '#f0f0f8', shirt2: '#2ab8b0', pants: '#3a3a50', shoes: '#f0f0f0', scarf: '#f0c030' } },
];

// ------------------------------------------------------------------------------------------ skins
// Classic 64x64 layout: part -> {face: [u, v, w, h]}
function boxUV(u, v, w, h, d) {
  return { top: [u + d, v, w, d], bottom: [u + d + w, v, w, d], right: [u, v + d, d, h], front: [u + d, v + d, w, h], left: [u + d + w, v + d, d, h], back: [u + d + w + d, v + d, w, h] };
}
const PARTS = {
  head: boxUV(0, 0, 8, 8, 8), hat: boxUV(32, 0, 8, 8, 8),
  body: boxUV(16, 16, 8, 12, 4), jacket: boxUV(16, 32, 8, 12, 4),
  rarm: boxUV(40, 16, 4, 12, 4), rsleeve: boxUV(40, 32, 4, 12, 4),
  larm: boxUV(32, 48, 4, 12, 4), lsleeve: boxUV(48, 48, 4, 12, 4),
  rleg: boxUV(0, 16, 4, 12, 4), rpants: boxUV(0, 32, 4, 12, 4),
  lleg: boxUV(16, 48, 4, 12, 4), lpants: boxUV(0, 48, 4, 12, 4),
};

export function paintSkin(npc) {
  const o = npc.outfit;
  const img = new Img(64, 64);
  const C = (h) => (h ? hex2rgb(h) : null);
  const skin = C(o.skin), hair = C(o.hair), shirt = C(o.shirt), shirt2 = C(o.shirt2) || shade(C(o.shirt), 0.8), pants = C(o.pants), shoes = C(o.shoes);
  const coat = C(o.coat), seed = hashStr(npc.id);
  const tex = (c, x, y, k = 0.06) => shade(c, 1 + (hash3(x, y, seed) - 0.5) * k);
  const paint = (part, face, fn) => {
    const [u, v, w, h] = PARTS[part][face];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = fn(x, y, w, h); if (c) img.set(u + x, v + y, c[0] ? c : c, c.length === 4 ? c[3] : 255); }
  };
  const allFaces = ['top', 'bottom', 'right', 'front', 'left', 'back'];
  // ---- head
  const hs = o.hairStyle;
  const hairTopRows = hs === 'bald' ? 0 : 2;
  for (const f of allFaces) {
    paint('head', f, (x, y, w, h) => {
      let c = tex(skin, x, y, 0.04);
      if (f === 'top') return hs === 'bald' ? c : tex(hair, x, y, 0.12);
      if (f === 'bottom') return shade(skin, 0.85);
      const back = f === 'back';
      const side = f === 'left' || f === 'right';
      const fringe = hs === 'spiky' ? (x % 2 ? 2 : 3) : hs === 'swept' ? (x < 5 ? 3 : 2) : hs === 'mohawk' ? 1 : 2;
      if (!back && !side && y < fringe && hs !== 'mohawk' && hs !== 'bald') return tex(hair, x, y, 0.12);
      if (hs === 'mohawk' && !side && y < 1 && x >= 3 && x <= 4) return tex(hair, x, y);
      if (side) {
        const longH = ['long', 'pigtails', 'ponytail', 'bun'].includes(hs);
        const backCols = f === 'right' ? x < 4 : x >= 4; // which half is toward the back
        if (y < 2 || (backCols && y < (longH ? 8 : 5)) || (y < 3 && hs !== 'mohawk')) return hs === 'bald' || hs === 'mohawk' ? c : tex(hair, x, y, 0.12);
      }
      if (back) {
        if (hs === 'bald') return c;
        if (hs === 'mohawk') return x >= 3 && x <= 4 ? tex(hair, x, y) : c;
        return y < (['long', 'pigtails', 'ponytail', 'bun'].includes(hs) ? 8 : 6) ? tex(hair, x, y, 0.12) : c;
      }
      if (f === 'front') {
        // eyes row 4, brows row 3, mouth row 6
        if (y === 4 && (x === 1 || x === 6)) return [250, 250, 250];
        if (y === 4 && (x === 2 || x === 5)) return C(o.eye) || [40, 60, 110];
        if (y === 3 && (x === 1 || x === 2 || x === 5 || x === 6) && hs !== 'bald') return shade(hair, 0.7);
        if (y === 6 && (x === 3 || x === 4)) return shade(skin, 0.68);
        if (o.glasses && y === 4 && (x === 0 || x === 3 || x === 4 || x === 7)) return [40, 40, 50];
        if (hs === 'beard' && y >= 5 && (y > 5 || x === 0 || x === 7 || x === 1 || x === 6) && !(y === 6 && (x === 3 || x === 4))) return tex(hair, x, y, 0.15);
        if (y === 5 && (x === 1 || x === 6)) return mix(skin, [255, 140, 150], 0.18);
      }
      return c;
    });
  }
  // ---- hat layer
  if (o.hat) {
    const hc = C(o.hat.color);
    for (const f of allFaces) {
      paint('hat', f, (x, y) => {
        if (f === 'bottom') return null;
        if (f === 'top') return o.hat.style === 'nurse' && x >= 2 && x <= 5 && y >= 2 && y <= 5 ? ((x === 3 || x === 4 || y === 3 || y === 4) ? C(o.hat.mark) : tex(hc, x, y)) : tex(hc, x, y);
        const rows = o.hat.style === 'beanie' ? 3 : o.hat.style === 'nurse' ? 2 : o.hat.style === 'hard' ? 3 : 2;
        if (y < rows) return o.hat.style === 'nurse' && f === 'front' && y === 1 && (x === 3 || x === 4) ? C(o.hat.mark) : tex(hc, x, y, 0.1);
        if (o.hat.style === 'cap' && f === 'front' && y === rows) return shade(hc, 0.8);
        if (o.hat.style === 'wide' && y === rows) return shade(hc, 0.85);
        return null;
      });
    }
  }
  if (o.goggles) paint('hat', 'front', (x, y) => (y === 2 ? (x === 0 || x === 7 || x === 3 || x === 4 ? [40, 40, 40] : C(o.goggles)) : null));
  if (hs === 'ponytail' || hs === 'bun') paint('hat', 'back', (x, y) => (hs === 'bun' ? (y >= 1 && y <= 3 && x >= 2 && x <= 5 ? tex(hair, x, y, 0.2) : null) : x >= 3 && x <= 4 && y >= 2 ? tex(hair, x, y, 0.15) : null));
  if (hs === 'pigtails') for (const f of ['left', 'right']) paint('hat', f, (x, y) => (y >= 3 && y <= 7 && (f === 'right' ? x === 1 : x === 6) ? tex(hair, x, y, 0.2) : null));
  // ---- body + arms + legs
  const torso = (x, y, w, f) => {
    if (o.belt && y === 9) return C(o.belt);
    if (o.apron && f === 'front' && y >= 3) return tex(C(o.apron), x, y);
    if (o.scarf && y <= 1) return tex(C(o.scarf), x, y);
    const mid = f === 'front' && (x === 3 || x === 4);
    if (f === 'front' && y >= 1 && y <= 6 && mid && !coat) return tex(shirt2, x, y);
    return tex(shirt, x, y);
  };
  for (const f of allFaces) paint('body', f, (x, y, w) => (f === 'top' ? tex(shirt, x, y) : f === 'bottom' ? pants : torso(x, y, w, f)));
  if (coat) {
    for (const f of allFaces) paint('jacket', f, (x, y, w) => {
      if (f === 'bottom') return null;
      if (f === 'front' && (x === 3 || x === 4)) return null; // open coat shows shirt
      if (f === 'front' && (x === 2 || x === 5) && y < 3) return shade(coat, 0.85);
      return tex(coat, x, y, 0.05);
    });
    // coat tails over the legs
    for (const leg of ['rpants', 'lpants']) for (const f of ['front', 'back', 'left', 'right']) paint(leg, f, (x, y) => (y < 6 && !(f === 'front' && ((leg === 'rpants' && x === 3) || (leg === 'lpants' && x === 0))) ? tex(coat, x, y, 0.05) : null));
  }
  for (const arm of ['rarm', 'larm']) for (const f of allFaces) paint(arm, f, (x, y) => {
    if (f === 'top') return o.bareArms ? skin : tex(coat || shirt, x, y);
    if (f === 'bottom') return shade(skin, 0.9);
    const sleeve = o.bareArms ? 0 : coat ? 10 : 4;
    if (y < sleeve) return tex(coat || shirt, x, y);
    if (y >= 10 && o.gloves) return C(o.gloves);
    return tex(skin, x, y, 0.04);
  });
  for (const leg of ['rleg', 'lleg']) for (const f of allFaces) paint(leg, f, (x, y) => {
    if (f === 'top') return pants;
    if (f === 'bottom') return shade(shoes, 0.8);
    if (y >= 10) return y === 10 && f === 'front' ? shade(shoes, 1.2) : tex(shoes, x, y);
    if (o.shorts && y >= 4) return y >= 8 ? [240, 240, 240] : tex(skin, x, y, 0.04);
    if (o.skirt && y >= 3) return y >= 8 ? [240, 240, 240] : tex(skin, x, y, 0.04);
    return tex(pants, x, y);
  });
  if (o.skirt) for (const leg of ['rpants', 'lpants']) for (const f of ['front', 'back', 'left', 'right']) paint(leg, f, (x, y) => (y < 4 ? tex(pants, x, y) : null));
  // Team Hollow crescent-and-eye emblem (chest, and the coat's back when there is a coat)
  if (o.emblem) {
    const E = C(o.emblem);
    const CRES = ['.XX..', 'X..X.', 'X.O..', 'X..X.', '.XX..'];
    const mark = (x0, y0) => (x, y) => { const r = CRES[y - y0]; const ch = r && r[x - x0]; return ch === 'X' ? E : ch === 'O' ? mix(E, [255, 255, 255], 0.55) : null; };
    paint(coat ? 'jacket' : 'body', 'back', mark(2, 3));
    if (!coat) paint('body', 'front', mark(2, 2));
    else paint('body', 'front', (x, y) => (y >= 2 && y <= 4 && (x === 3 || x === 4) ? (y === 3 ? mix(E, [255, 255, 255], 0.5) : E) : null));
  }
  // eye visor (hat layer, rows 3-4) with glowing lenses
  if (o.mask) paint('hat', 'front', (x, y) => (y === 3 || y === 4 ? ((x === 1 || x === 2 || x === 5 || x === 6) && y === 4 ? [235, 220, 255] : shade(C(o.mask), y === 3 ? 1.1 : 0.85)) : null));
  return img;
}

/** 32x32 bust for the dialogue box: the head (with its hat layer) at 3x, shoulders below. */
export function paintPortrait(npc) {
  const skin = paintSkin(npc);
  const out = new Img(32, 32);
  const blit = (part, face, dx, dy, k, rows = 99) => {
    const [u, v, w, h] = PARTS[part][face];
    for (let y = 0; y < Math.min(h, rows); y++) for (let x = 0; x < w; x++) {
      const c = skin.get(u + x, v + y);
      if (!c[3]) continue;
      for (let yy = 0; yy < k; yy++) for (let xx = 0; xx < k; xx++) {
        const X = dx + x * k + xx, Y = dy + y * k + yy;
        if (X >= 0 && Y >= 0 && X < 32 && Y < 32) out.set(X, Y, c, c[3]);
      }
    }
  };
  // shoulders: torso + arms (top rows), jacket and sleeves over them
  blit('body', 'front', 4, 25, 3, 3); blit('jacket', 'front', 4, 25, 3, 3);
  blit('rarm', 'front', -8, 25, 3, 3); blit('rsleeve', 'front', -8, 25, 3, 3);
  blit('larm', 'front', 28, 25, 3, 3); blit('lsleeve', 'front', 28, 25, 3, 3);
  blit('head', 'front', 4, 1, 3); blit('hat', 'front', 4, 1, 3);
  return out;
}

// ------------------------------------------------------------------------------------------ capsule models
// A capsule is a little cube: lower shell + hinged lid + front button.
export function capsuleGeometry(id, scale = 1) {
  const s = scale;
  return {
    format_version: '1.16.0',
    'minecraft:geometry': [{
      description: { identifier: id, texture_width: 32, texture_height: 32, visible_bounds_width: 1, visible_bounds_height: 1, visible_bounds_offset: [0, 0.25, 0] },
      bones: [
        { name: 'root', pivot: [0, 0, 0] },
        { name: 'body', parent: 'root', pivot: [0, 3 * s, 0] },
        { name: 'base', parent: 'body', pivot: [0, 0, 0], cubes: [{ origin: [-3 * s, 0, -3 * s], size: [6 * s, 3 * s, 6 * s], uv: [0, 12] }] },
        { name: 'lid', parent: 'body', pivot: [0, 3 * s, 3 * s], cubes: [{ origin: [-3 * s, 3 * s, -3 * s], size: [6 * s, 3 * s, 6 * s], uv: [0, 0] }] },
        { name: 'button', parent: 'body', pivot: [0, 3 * s, -3 * s], cubes: [{ origin: [-1 * s, 2 * s, -3.4 * s], size: [2 * s, 2 * s, 0.5 * s], uv: [24, 0] }] },
      ],
    }],
  };
}

/** 32x32 texture in box-UV layout for the capsule geometry above (lid at 0,0; base at 0,12). */
export function capsuleTexture(hex, lowerHex = '#ececf0') {
  const img = new Img(32, 32);
  const c = hex2rgb(hex), w = hex2rgb(lowerHex), band = [34, 30, 40];
  const box = (u, v, col, isLid) => {
    // box UV for 6x3x6: top (u+6,v,6,6) bottom (u+12,v,6,6) sides at v+6, height 3: right(u), front(u+6), left(u+12), back(u+18)
    for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) {
      img.set(u + 6 + x, v + y, isLid ? shade(col, x + y < 5 ? 1.2 : x + y > 8 ? 0.88 : 1.05) : shade(col, 0.9));
      img.set(u + 12 + x, v + y, shade(col, isLid ? 0.8 : 0.75));
    }
    for (let y = 0; y < 3; y++) for (let x = 0; x < 24; x++) {
      const edge = isLid ? y === 2 : y === 0;
      const sideShade = x < 6 ? 0.85 : x < 12 ? 1 : x < 18 ? 0.85 : 0.75;
      img.set(u + x, v + 6 + y, edge ? band : shade(col, sideShade * (isLid && y === 0 ? 1.12 : 1)));
    }
  };
  box(0, 0, c, true);
  box(0, 12, w, false);
  // button: 2x2x0.5 box uv at (24,0)
  for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) img.set(24 + x, y, y === 0 || x === 0 ? [255, 255, 255] : [220, 220, 228]);
  return img;
}

export function capsuleAnimations() {
  const id = (n) => `animation.dbmon.capsule.${n}`;
  return {
    format_version: '1.8.0',
    animations: {
      [id('spin')]: { loop: true, bones: { body: { rotation: ['q.life_time * 900', 'q.life_time * 400', 0] } } },
      [id('idle')]: { loop: true, bones: { body: { position: [0, 'math.sin(q.life_time * 200) * 0.3', 0] } } },
      [id('shake')]: {
        animation_length: 1.0,
        bones: { root: { rotation: { '0.0': [0, 0, 0], '0.15': [0, 0, -22], '0.35': [0, 0, 18], '0.5': [0, 0, -8], '0.62': [0, 0, 0] } } },
      },
      [id('open')]: { animation_length: 0.4, loop: 'hold_on_last_frame', bones: { lid: { rotation: { '0.0': [0, 0, 0], '0.25': [-110, 0, 0], '0.4': [-95, 0, 0] } } } },
      [id('close')]: { animation_length: 0.3, loop: 'hold_on_last_frame', bones: { lid: { rotation: { '0.0': [-95, 0, 0], '0.2': [8, 0, 0], '0.3': [0, 0, 0] } } } },
      [id('success')]: {
        animation_length: 1.2,
        bones: { body: { scale: { '0.0': [1, 1, 1], '0.12': [1.25, 0.8, 1.25], '0.3': [0.9, 1.15, 0.9], '0.45': [1, 1, 1] } }, button: { scale: { '0.0': [1, 1, 1], '0.2': [1.6, 1.6, 1.6], '0.5': [1, 1, 1] } } },
      },
      [id('burst')]: { animation_length: 0.3, loop: 'hold_on_last_frame', bones: { lid: { rotation: { '0.0': [0, 0, 0], '0.15': [-140, 0, 0] }, position: { '0.0': [0, 0, 0], '0.2': [0, 4, 3] } } } },
    },
  };
}

export const CAPSULE_ORDER = ['capsule', 'prime_capsule', 'apex_capsule', 'swift_capsule', 'dusk_capsule', 'tide_capsule', 'heal_capsule', 'lux_capsule', 'omni_capsule'];
export { capsuleIcon };
