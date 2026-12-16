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
// The DBMon Capsule: a bevelled cube with a graphite clamp ring, side fins and a glowing core gem on
// the front. Built at 2x detail (integer cubes for crisp box UVs) and drawn at half scale by the client
// entity. Front is -z. Every capsule kind gets its own shell colour and lid pattern.
const CAP_PARTS = {
  //            origin            size          uv
  lid:     [[-7, 8, -7],  [14, 5, 14], [0, 0]],
  base:    [[-7, 1, -7],  [14, 5, 14], [0, 19]],
  ring:    [[-8, 6, -8],  [16, 2, 16], [0, 38]],
  topcap:  [[-6, 13, -6], [12, 1, 12], [0, 56]],
  botcap:  [[-6, 0, -6],  [12, 1, 12], [0, 69]],
  emblem:  [[-2, 14, -2], [4, 1, 4],   [48, 56]],
  finL:    [[-9, 5, -2],  [1, 4, 4],   [48, 62]],
  finR:    [[8, 5, -2],   [1, 4, 4],   [48, 62]],
  frame:   [[-3, 4, -9],  [6, 6, 1],   [48, 70]],
  gem:     [[-2, 5, -10], [4, 4, 1],   [48, 78]],
};
/** The texture regions of each face of a capsule part (same layout the painter uses). */
const capFaces = (k) => {
  const [, [w, h, d], [u, v]] = CAP_PARTS[k];
  return { up: [u + d, v, w, d], down: [u + d + w, v, w, d], east: [u, v + d, d, h], north: [u + d, v + d, w, h], west: [u + d + w, v + d, d, h], south: [u + 2 * d + w, v + d, w, h] };
};
const capCube = (k) => {
  const [origin, size] = CAP_PARTS[k];
  const uv = Object.fromEntries(Object.entries(capFaces(k)).map(([f, [u, v, w, h]]) => [f, { uv: [u, v], uv_size: [w, h] }]));
  return { origin, size, uv };
};

export function capsuleGeometry(id) {
  return {
    format_version: '1.16.0',
    'minecraft:geometry': [{
      description: { identifier: id, texture_width: 64, texture_height: 96, visible_bounds_width: 1.5, visible_bounds_height: 1.5, visible_bounds_offset: [0, 0.4, 0] },
      bones: [
        { name: 'root', pivot: [0, 0, 0] },
        { name: 'body', parent: 'root', pivot: [0, 7, 0] },
        { name: 'base', parent: 'body', pivot: [0, 0, 0], cubes: [capCube('base'), capCube('botcap'), capCube('ring'), capCube('finL'), capCube('finR')] },
        { name: 'lid', parent: 'body', pivot: [0, 8, 7], cubes: [capCube('lid'), capCube('topcap')] },
        { name: 'emblem', parent: 'lid', pivot: [0, 14, 0], rotation: [0, 45, 0], cubes: [capCube('emblem')] },
        { name: 'button', parent: 'body', pivot: [0, 7, -9], cubes: [capCube('frame'), capCube('gem')] },
      ],
    }],
  };
}

/** Lid patterns: what makes each capsule kind recognisable at a glance. */
const CAP_STYLE = {
  capsule:       { lower: '#eeeef2', pattern: 'none', gem: '#9ff0ff' },
  prime_capsule: { lower: '#eeeef2', pattern: 'stripes', mark: '#f4f6ff', gem: '#bfe0ff' },
  apex_capsule:  { lower: '#2a2a32', pattern: 'crown', mark: '#2a2a32', gem: '#fff2a0' },
  swift_capsule: { lower: '#eeeef2', pattern: 'chevron', mark: '#f8fcff', gem: '#c8ffff' },
  dusk_capsule:  { lower: '#2c2a3a', pattern: 'moon', mark: '#ffd870', gem: '#ffd870' },
  tide_capsule:  { lower: '#eeeef2', pattern: 'wave', mark: '#bff6ff', gem: '#8ff0e0' },
  heal_capsule:  { lower: '#ffffff', pattern: 'plus', mark: '#ffffff', gem: '#ffd0e8' },
  lux_capsule:   { lower: '#d8b040', pattern: 'trim', mark: '#e8c050', gem: '#ffe080' },
  omni_capsule:  { lower: '#eeeef2', pattern: 'star', mark: '#ffd6ff', gem: '#ffb0ff' },
};

/** 64x96 texture for the geometry above (box UV). */
export function capsuleTexture(hex, kind = 'capsule') {
  const st = CAP_STYLE[kind] || CAP_STYLE.capsule;
  const img = new Img(64, 96);
  const top = hex2rgb(hex), low = hex2rgb(st.lower), metal = [58, 60, 70], line = [26, 24, 32];
  const mark = st.mark ? hex2rgb(st.mark) : [255, 255, 255];
  const gem = hex2rgb(st.gem);
  // box UV helper: paint(face, x, y, w, h) for each face of a cube
  const box = (k, paint) => {
    for (const [face, [x0, y0, fw, fh]] of Object.entries(capFaces(k))) for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
      const r = paint(face, x, y, fw, fh);
      if (r) img.set(x0 + x, y0 + y, r[0], r[1] ?? 255);
    }
  };
  const sideLight = { north: 1.0, east: 0.86, west: 0.86, south: 0.74 };
  // glossy shell: a soft top-left highlight, darker toward the clamp ring, a crisp panel line at the edge
  const shell = (col, isLid) => (face, x, y, w, h) => {
    if (face === 'up' || face === 'down') {
      if (face === 'down') return [shade(col, 0.62)];
      const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1;
      const g = 1.14 - ((x + y) / (w + h)) * 0.26;
      return [edge ? shade(col, 0.82) : shade(col, g)];
    }
    const L = sideLight[face] ?? 1;
    const t = isLid ? y / (h - 1) : 1 - y / (h - 1);            // 0 = far from the ring, 1 = at the ring
    let c = shade(col, L * (1.1 - t * 0.22));
    if (isLid && y === 0) c = shade(col, L * 1.22);              // rim highlight
    if (!isLid && y === h - 1) c = shade(col, L * 0.7);           // underside shadow
    if (x === 0 || x === w - 1) c = shade(c, 0.85);               // corner bevel
    if (face === 'north' && isLid && y === 1 && x > 1 && x < w - 2 && x < w * 0.45) c = mix(c, [255, 255, 255], 0.35);   // specular streak
    return [c];
  };
  box('lid', shell(top, true));
  box('base', shell(low, false));
  // bevel caps
  box('topcap', (face, x, y, w, h) => face === 'up' ? [shade(top, 1.18 - ((x + y) / (w + h)) * 0.22)] : [shade(top, face === 'down' ? 0.7 : 1.08 * (sideLight[face] ?? 1))]);
  box('botcap', (face) => [shade(low, face === 'down' ? 0.5 : 0.72 * (sideLight[face] ?? 1))]);
  // graphite clamp ring with bolts
  box('ring', (face, x, y, w, h) => {
    if (face === 'up' || face === 'down') return [shade(metal, face === 'up' ? 1.15 : 0.6)];
    const L = sideLight[face] ?? 1;
    let c = shade(metal, L * (y === 0 ? 1.35 : 0.92));
    if ((x === 2 || x === w - 3) && y === 1) c = [200, 204, 214];   // bolts
    return [c];
  });
  box('finL', (face, x, y) => [shade(metal, (sideLight[face] ?? 1.05) * (y === 0 ? 1.3 : 1))]);
  box('emblem', (face) => [face === 'up' ? mark : shade(mark, 0.8)]);
  box('frame', (face, x, y, w, h) => [shade(metal, (face === 'north' ? 1.25 : 0.9) * (x === 0 || y === 0 ? 1.2 : 1))]);
  // core gem: glows (alpha < 255 = emissive in entity_emissive_alpha)
  box('gem', (face, x, y, w, h) => {
    if (face !== 'north') return [shade(gem, 0.8), 120];
    const hi = x + y <= 1;
    const rim = x === w - 1 || y === h - 1;
    return [hi ? [255, 255, 255] : rim ? shade(gem, 0.75) : gem, hi ? 40 : 70];
  });
  // lid patterns, drawn on the top and on the lid's front face (14x5 at 14,14)
  // (the visible top is the bevel cap's 12x12 face; the 14x14 pattern grid maps onto it without its border)
  const T = (x, y, c, a = 255) => { if (x >= 1 && x <= 12 && y >= 1 && y <= 12) img.set(12 + x - 1, 56 + y - 1, c, a); };
  const F = (x, y, c, a = 255) => img.set(14 + x, 14 + y, c, a);
  switch (st.pattern) {
    case 'stripes':
      for (let y = 0; y < 14; y++) for (const x of [4, 5, 8, 9]) T(x, y, mark);
      for (let y = 0; y < 5; y++) for (const x of [4, 5, 8, 9]) F(x, y, mark);
      break;
    case 'crown':
      for (let x = 0; x < 14; x++) F(x, 4, shade(mark, 1));
      for (const cx of [2, 7, 11]) { F(cx, 3, mark); F(cx, 2, mark); F(cx, 1, [255, 240, 150]); }
      for (let i = 2; i < 12; i++) { T(i, 2, shade(top, 1.3)); T(i, 11, shade(top, 0.8)); }
      break;
    case 'chevron':
      for (let i = 0; i < 6; i++) { T(1 + i, 3 + i, mark); T(12 - i, 3 + i, mark); T(1 + i, 6 + i, mark); T(12 - i, 6 + i, mark); }
      for (let x = 2; x < 12; x++) if (Math.abs(x - 6.5) < 4) F(x, 2 - Math.floor(Math.abs(x - 6.5) / 2.5) + 1, mark);
      break;
    case 'moon':
      for (let y = 0; y < 14; y++) for (let x = 0; x < 14; x++) {
        const a = Math.hypot(x - 6.5, y - 6.5), b = Math.hypot(x - 8.3, y - 5.2);
        if (a < 4.6 && b > 3.6) T(x, y, mark, 150);
      }
      for (const [x, y] of [[2, 2], [11, 10], [3, 11]]) T(x, y, [255, 255, 255], 120);
      break;
    case 'wave':
      for (let x = 0; x < 14; x++) { const y = Math.round(2 + Math.sin(x * 0.9) * 1.1); F(x, y, mark); T(x, 4 + Math.round(Math.sin(x * 0.9)), mark); T(x, 9 + Math.round(Math.sin(x * 0.9 + 1.5)), mark); }
      break;
    case 'plus':
      for (let i = 3; i < 11; i++) { T(i, 6, mark); T(i, 7, mark); T(6, i, mark); T(7, i, mark); }
      for (let i = 5; i < 9; i++) F(i, 2, mark);
      F(6, 1, mark); F(7, 1, mark); F(6, 3, mark); F(7, 3, mark);
      break;
    case 'trim':
      for (let i = 0; i < 14; i++) { T(i, 0, mark); T(i, 13, mark); T(0, i, mark); T(13, i, mark); T(i, 1, shade(mark, 0.8)); F(i, 4, mark); }
      for (let i = 4; i < 10; i++) { T(i, i, shade(mark, 1.1)); T(13 - i, i, shade(mark, 1.1)); }
      break;
    case 'star':
      for (let y = 0; y < 14; y++) for (let x = 0; x < 14; x++) {
        const dx = x - 6.5, dy = y - 6.5, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
        if (r < 2.2 + 2.6 * Math.max(0, Math.cos(a * 5 / 2) ** 8)) T(x, y, mark, 110);
      }
      for (let x = 0; x < 14; x += 3) F(x, 1, mark, 110);
      break;
    default:
      // standard capsule: a white diamond window on top
      for (let y = 0; y < 14; y++) for (let x = 0; x < 14; x++) if (Math.abs(x - 6.5) + Math.abs(y - 6.5) < 2.6) T(x, y, [255, 255, 255]);
  }
  return img;
}

export function capsuleAnimations() {
  const id = (n) => `animation.dbmon.capsule.${n}`;
  return {
    format_version: '1.8.0',
    animations: {
      [id('spin')]: { loop: true, bones: { body: { rotation: ['q.life_time * 900', 'q.life_time * 400', 0] } } },
      [id('idle')]: { loop: true, bones: { body: { position: [0, 'math.sin(q.life_time * 200) * 0.6', 0] }, emblem: { rotation: [0, 'q.life_time * 90', 0] } } },
      [id('shake')]: {
        animation_length: 1.0,
        bones: { root: { rotation: { '0.0': [0, 0, 0], '0.15': [0, 0, -24], '0.35': [0, 0, 20], '0.5': [0, 0, -9], '0.62': [0, 0, 0] } }, button: { scale: { '0.0': [1, 1, 1], '0.1': [1.25, 1.25, 1.25], '0.3': [1, 1, 1] } } },
      },
      [id('open')]: { animation_length: 0.4, loop: 'hold_on_last_frame', bones: { lid: { rotation: { '0.0': [0, 0, 0], '0.25': [-115, 0, 0], '0.4': [-100, 0, 0] } }, button: { scale: { '0.0': [1, 1, 1], '0.2': [1.4, 1.4, 1.4], '0.4': [1.15, 1.15, 1.15] } } } },
      [id('close')]: { animation_length: 0.3, loop: 'hold_on_last_frame', bones: { lid: { rotation: { '0.0': [-100, 0, 0], '0.2': [8, 0, 0], '0.3': [0, 0, 0] } } } },
      [id('success')]: {
        animation_length: 1.2,
        bones: { body: { scale: { '0.0': [1, 1, 1], '0.12': [1.25, 0.8, 1.25], '0.3': [0.9, 1.15, 0.9], '0.45': [1, 1, 1] } }, button: { scale: { '0.0': [1, 1, 1], '0.2': [1.7, 1.7, 1.7], '0.5': [1, 1, 1] } }, emblem: { rotation: { '0.0': [0, 0, 0], '0.6': [0, 360, 0] } } },
      },
      [id('burst')]: { animation_length: 0.3, loop: 'hold_on_last_frame', bones: { lid: { rotation: { '0.0': [0, 0, 0], '0.15': [-150, 0, 0] }, position: { '0.0': [0, 0, 0], '0.2': [0, 8, 6] } } } },
    },
  };
}

export const CAPSULE_ORDER = ['capsule', 'prime_capsule', 'apex_capsule', 'swift_capsule', 'dusk_capsule', 'tide_capsule', 'heal_capsule', 'lux_capsule', 'omni_capsule'];
export { capsuleIcon };
