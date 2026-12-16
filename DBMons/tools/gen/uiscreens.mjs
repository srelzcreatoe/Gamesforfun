// JSON UI for the Cobblemon-style DBMon interface.
//
//  * hud_screen.json  - left party column (title channel, record "dbq|"), battle cards + turn counter + log
//                       (subtitle channel, record "dbc|"), big banner text (title remainder). The classic text
//                       panels ("dbp:" / "dbb:") stay available for the Classic UI setting.
//  * server_form.json - a router replaces the long-form factory: forms whose title contains "dbm.<screen>"
//                       get a custom layout, every other form keeps the vanilla look. Screens: battle (menu /
//                       moves phase), party, summary (info / moves / stats tabs), starter.
//
// Data protocol (see data/hud_layout.json): HUD fields are fixed-width ASCII slices of the title/subtitle;
// form fields are buttons pinned with collection_index - their text feeds labels and their icon path feeds
// images, so frames, bars, pills and portraits are all chosen by the script and the JSON stays theme-free.
// Generated fully expanded (no $variables) so tools/ui-preview.mjs can render it for previews.
import path from 'node:path';
import fs from 'node:fs';
import { writeJSON } from '../lib/util.mjs';

const L = JSON.parse(fs.readFileSync(new URL('../../data/hud_layout.json', import.meta.url), 'utf8'));

// ------------------------------------------------------------------------------------ binding helpers
const view = (expr, target) => ({ binding_type: 'view', source_property_name: expr, target_property_name: target });
const glob = (g) => ({ binding_name: g, binding_name_override: '#raw', binding_type: 'global' });
const has = (src, tok) => `(not ((${src} - '${tok}') = ${src}))`;
const COLL = { binding_type: 'collection_details', binding_collection_name: 'form_buttons' };
const CTEXT = { binding_name: '#form_button_text', binding_type: 'collection', binding_collection_name: 'form_buttons' };
const CTEX = { binding_name: '#form_button_texture', binding_type: 'collection', binding_collection_name: 'form_buttons' };

/** offsets of a fixed-width record */
function offsets(prefix, groups) {
  const o = {}; let at = prefix.length;
  for (const [g, fields] of groups) for (const [k, w] of fields) { o[g + k] = [at, w]; at += w; }
  return { o, end: at };
}
const PARTY = offsets(L.party.prefix, [['', L.party.head], ...Array.from({ length: L.party.slots }, (_, i) => [`s${i}.`, L.party.slot])]);
const BATTLE = offsets(L.battle.prefix, [['', L.battle.head], ...Array.from({ length: L.battle.sides }, (_, i) => [`b${i}.`, L.battle.side])]);
const sliceExpr = ([off, len]) => `(('%.${len}s' * (#raw - ('%.${off}s' * #raw))) - '~')`;

let uid = 0;
const key = (p) => `${p}${uid++}`;
const pos = (rect, anchor = 'top_left') => ({ size: [rect[2], rect[3]], offset: [rect[0], rect[1]], anchor_from: anchor, anchor_to: anchor });

// ------------------------------------------------------------------------------------ data sources
/** HUD source: fields sliced out of a global string. `gate` = extra visibility condition (theme). */
function hudSource(global, table, prefix) {
  const f = (k) => { const v = table.o[prefix + k]; if (!v) throw new Error('hud field ' + prefix + k); return sliceExpr(v); };
  return {
    img(k, rect, extra = {}) {
      const s = f(k);
      return { [key('i')]: { type: 'image', ...pos(rect), layer: extra.layer ?? 2, visible: false, keep_ratio: false, ...(extra.props ?? {}),
        bindings: [glob(global), view(s, '#texture'), view(`(not (${s} = ''))`, '#visible')] } };
    },
    label(k, rect, o = {}) {
      const s = f(k);
      const mk = (color, shadow, cond) => ({ [key('t')]: { type: 'label', ...pos(rect), layer: o.layer ?? 4, text: '#text', color, shadow, font_scale_factor: o.scale ?? 1, text_alignment: o.align ?? 'left', localize: false, visible: false,
        bindings: [glob(global), view(s, '#text'), view(cond, '#visible')] } });
      if (o.color) return [mk(o.color, o.shadow ?? true, `(not (${s} = ''))`)];
      const th = sliceExpr(table.o.theme);
      return [mk([0.95, 0.95, 0.98], true, `((not (${s} = '')) and (${th} = 'd'))`), mk([0.17, 0.16, 0.22], false, `((not (${s} = '')) and (not (${th} = 'd')))`)];
    },
  };
}
/** Form source: field k of a side lives in data button base + index of k in the side layout. */
function formSource(fieldIndex) {
  return {
    img(k, rect, extra = {}) { return formImg(fieldIndex(k), rect, extra); },
    label(k, rect, o = {}) { return [formLabel(fieldIndex(k), rect, o)]; },
  };
}
function formImg(idx, rect, extra = {}) {
  return { [key('fi')]: { type: 'image', ...pos(rect, extra.anchor), layer: extra.layer ?? 2, collection_index: idx, visible: false, keep_ratio: false,
    bindings: [COLL, CTEX, view('#form_button_texture', '#texture'), view("(not (#form_button_texture = ''))", '#visible')] } };
}
function formLabel(idx, rect, o = {}) {
  return { [key('fl')]: { type: 'label', ...pos(rect, o.anchor), layer: o.layer ?? 4, collection_index: idx, text: '#form_button_text', color: o.color ?? [1, 1, 1], shadow: o.shadow ?? false,
    font_scale_factor: o.scale ?? 1, text_alignment: o.align ?? 'left', localize: false,
    bindings: [COLL, CTEXT] } };
}

// ------------------------------------------------------------------------------------ shared battle card
const CARD_W = 136, CARD_H = 40;
/** controls of one battle card (+ team dots + stage text), relative to a 136x60 panel */
function cardControls(src, foe) {
  const X = (x, w) => (foe ? CARD_W - x - w : x);
  const R = (x, y, w, h) => [X(x, w), y, w, h];
  const out = [
    src.img('frame', [0, 0, CARD_W, CARD_H], { layer: 1 }),
    src.img('pic', R(3, 3, 34, 34), { layer: 3 }),
    ...src.label('name', R(42, 7, 66, 10), { scale: 0.9, align: foe ? 'right' : 'left' }),
    ...src.label('lv', R(100, 7, 30, 10), { scale: 0.75, align: foe ? 'left' : 'right' }),
    src.img('st', R(42, 16, 20, 8), { layer: 3 }),
    src.img('gender', R(65, 16, 7, 7), { layer: 3 }),
    src.img('shiny', R(74, 16, 7, 7), { layer: 3 }),
    src.img('mega', R(83, 15, 9, 9), { layer: 3 }),
    ...src.label('hptxt', R(92, 17, 38, 7), { scale: 0.65, align: foe ? 'left' : 'right' }),
    src.img('hp', R(52, 26, 78, 6), { layer: 3 }),
  ];
  for (let i = 0; i < 6; i++) out.push(src.img(`d${i}`, R(42 + i * 9, 42, 7, 7), { layer: 3 }));
  out.push(...src.label('stages', R(42, 51, 94, 8), { scale: 0.6, align: foe ? 'right' : 'left' }));
  return out;
}
const cardPanel = (name, controls, foe) => ({ [name]: { type: 'panel', size: [CARD_W, 60], offset: [foe ? -4 : 4, 4], anchor_from: foe ? 'top_right' : 'top_left', anchor_to: foe ? 'top_right' : 'top_left', controls } });

// ------------------------------------------------------------------------------------ HUD
function hudScreen() {
  // party column
  // party column: the party record travels in the subtitle (see scripts/game/hud.ts)
  const PSRC = '#hud_subtitle_text_string';
  const slots = [];
  for (let i = 0; i < L.party.slots; i++) {
    const s = hudSource(PSRC, PARTY, `s${i}.`);
    slots.push({ [`slot${i}`]: { type: 'panel', size: [84, 26], offset: [0, i * 28], anchor_from: 'top_left', anchor_to: 'top_left', controls: [
      s.img('frame', [0, 0, 84, 26], { layer: 1 }),
      s.img('pic', [2, 2, 22, 22], { layer: 3 }),
      ...s.label('name', [28, 4, 36, 8], { scale: 0.6 }),
      ...s.label('lv', [58, 4, 23, 8], { scale: 0.55, align: 'right' }),
      s.img('st', [28, 11, 15, 5], { layer: 3 }),
      s.img('hp', [28, 17, 52, 4], { layer: 3 }),
      s.img('shiny', [17, 17, 7, 7], { layer: 4 }),
    ] } });
  }
  const pShow = `((not ((#raw - '${L.party.prefix}') = #raw)) and (${sliceExpr(PARTY.o.show)} = 'v'))`;
  const partyCol = { type: 'panel', size: [84, 168], offset: [2, -2], anchor_from: 'left_middle', anchor_to: 'left_middle', layer: 20, visible: false,
    bindings: [glob(PSRC), view(pShow, '#visible')], controls: slots };
  // story quest tracker (top right): chapter title + current goal
  const qt = hudSource(PSRC, PARTY, '');
  const qVis = `((not ((#raw - '${L.party.prefix}') = #raw)) and (not (${sliceExpr(PARTY.o.qt)} = '')))`;
  const quest = { type: 'panel', size: [196, 30], offset: [-4, 4], anchor_from: 'top_right', anchor_to: 'top_right', layer: 20, visible: false,
    bindings: [glob(PSRC), view(qVis, '#visible')], controls: [
      { bg: { type: 'image', texture: 'textures/dbm/qt_bg', size: [196, 30], layer: 1 } },
      { ic: { type: 'image', texture: 'textures/dbm/qt_icon', size: [9, 9], offset: [8, 4], anchor_from: 'top_left', anchor_to: 'top_left', layer: 2 } },
      ...qt.label('qt', [20, 5, 172, 9], { scale: 0.78, color: [1, 0.84, 0.42] }),
      ...qt.label('qg', [9, 17, 184, 9], { scale: 0.7, color: [0.96, 0.96, 1] }),
    ] };
  // banner (after the party record): title in the big title font on a gold-trimmed plate, subtitle below, and a
  // light streak sweeping across. Fields: ASCII title padded to L.banner.title, a colour letter, the subtitle.
  const BT = L.banner.title;
  const TP = L.title.prefix;
  const rem = `(#raw - ('%.${TP.length}s' * #raw))`;
  const bTitle = `(('%.${BT}s' * ${rem}) - '~')`;
  const bCol = `('%.1s' * (${rem} - ('%.${BT}s' * ${rem})))`;
  const bSub = `(${rem} - ('%.${BT + 1}s' * ${rem}))`;
  const bLabel = (text, extra) => ({ type: 'label', anchor_from: 'top_middle', anchor_to: 'top_middle', layer: 4, text: '#t', color: [1, 1, 1], shadow: true,
    text_alignment: 'center', localize: false, ...extra, bindings: [glob('#hud_title_text_string'), view(text, '#t')] });
  const banner = { type: 'panel', size: [300, 50], offset: [0, 64], anchor_from: 'top_middle', anchor_to: 'top_middle', layer: 40, visible: false,
    bindings: [glob('#hud_title_text_string'), view(`((not ((#raw - '${TP}') = #raw)) and (not (${rem} = '')))`, '#visible')], controls: [
      // the plate colour follows the banner's colour code: red for crits/K.O., blue, purple, green, grey, else gold
      ...bannerPlates(),
      { burst: { type: 'image', texture: 'textures/dbm/ban_burst', size: [180, 70], offset: [0, -10], anchor_from: 'top_middle', anchor_to: 'top_middle', layer: 0, alpha: 0.75, anims: ['@hud.dbm_ban_pulse'] } },
      { shine: { type: 'panel', size: [236, 32], offset: [0, 9], anchor_from: 'top_middle', anchor_to: 'top_middle', layer: 2, clips_children: true, controls: [
        { s: { type: 'image', texture: 'textures/dbm/ban_shine', size: [48, 32], layer: 2, anims: ['@hud.dbm_ban_shine'] } }] } },
      { wl: { type: 'image', texture: 'textures/dbm/ban_wing_l', size: [20, 16], offset: [14, 12], anchor_from: 'top_left', anchor_to: 'top_left', layer: 3 } },
      { wr: { type: 'image', texture: 'textures/dbm/ban_wing_r', size: [20, 16], offset: [-14, 12], anchor_from: 'top_right', anchor_to: 'top_right', layer: 3 } },
      { title: bLabel(`('§' + ${bCol} + ${bTitle})`, { size: [232, 'default'], offset: [0, 11], font_type: 'MinecraftTen', font_scale_factor: 1.3 }) },
      { sub: bLabel(bSub, { size: [260, 'default'], offset: [0, 31], font_scale_factor: 0.78, color: [0.93, 0.93, 1] }) },
    ] };
  function bannerPlates() {
    const THEME = { red: ['c', '4'], blue: ['b', '3', '9', '1'], purple: ['d', '5'], green: ['a', '2'], grey: ['7', '8', '0'] };
    const all = Object.values(THEME).flat();
    const isAny = (cs) => cs.map((c) => `(${bCol} = '${c}')`).join(' or ');
    const plate = (name, tex, cond) => ({ [name]: { type: 'image', texture: tex, size: [300, 46], offset: [0, 2], anchor_from: 'top_middle', anchor_to: 'top_middle', layer: 1, visible: false,
      bindings: [glob('#hud_title_text_string'), view(`(${cond})`, '#visible')] } });
    return [
      plate('plate', 'textures/dbm/ban_plate', `not (${isAny(all)})`),
      ...Object.entries(THEME).map(([t, cs]) => plate(`plate_${t}`, `textures/dbm/ban_plate_${t}`, isAny(cs))),
    ];
  }
  const bannerAnims = {
    dbm_ban_pulse: { anim_type: 'alpha', easing: 'in_out_sine', from: 0.45, to: 0.85, duration: 0.6, next: '@hud.dbm_ban_pulse_back' },
    dbm_ban_pulse_back: { anim_type: 'alpha', easing: 'in_out_sine', from: 0.85, to: 0.45, duration: 0.6, next: '@hud.dbm_ban_pulse' },
    dbm_ban_shine: { anim_type: 'offset', easing: 'in_out_sine', from: [-150, 0], to: [150, 0], duration: 1.6, next: '@hud.dbm_ban_shine_wait' },
    dbm_ban_shine_wait: { anim_type: 'wait', duration: 1.4, next: '@hud.dbm_ban_shine' },
  };

  // battle overlay
  const bShow = `((not ((#raw - '${L.battle.prefix}') = #raw)) and (${sliceExpr(BATTLE.o.show)} = 'v'))`;
  const th = sliceExpr(BATTLE.o.theme);
  const hb = hudSource('#hud_subtitle_text_string', BATTLE, '');
  const logText = `(#raw - ('%.${BATTLE.end}s' * #raw))`;
  const battle = { type: 'panel', size: ['100%', '100%'], layer: 20, visible: false,
    bindings: [glob('#hud_subtitle_text_string'), view(bShow, '#visible')], controls: [
      cardPanel('ally', cardControls(hudSource('#hud_subtitle_text_string', BATTLE, 'b0.'), false), false),
      cardPanel('foe', cardControls(hudSource('#hud_subtitle_text_string', BATTLE, 'b1.'), true), true),
      { turn: { type: 'panel', size: [46, 13], offset: [0, 6], anchor_from: 'top_middle', anchor_to: 'top_middle', controls: [
        { bg_l: { type: 'image', texture: 'textures/dbm/turn_l', size: [46, 13], layer: 1, visible: false, bindings: [glob('#hud_subtitle_text_string'), view(`(not (${th} = 'd'))`, '#visible')] } },
        { bg_d: { type: 'image', texture: 'textures/dbm/turn_d', size: [46, 13], layer: 1, visible: false, bindings: [glob('#hud_subtitle_text_string'), view(`(${th} = 'd')`, '#visible')] } },
        ...hb.label('turn', [0, 3, 46, 8], { scale: 0.7, align: 'center' }),
      ] } },
      { trainer: { type: 'panel', size: [150, 10], offset: [0, 21], anchor_from: 'top_middle', anchor_to: 'top_middle', controls: hb.label('trainer', [0, 0, 150, 10], { scale: 0.65, align: 'center', color: [1, 0.85, 0.4] }) } },
      { log: { type: 'panel', size: [152, 48], offset: [-4, -4], anchor_from: 'bottom_right', anchor_to: 'bottom_right', controls: [
        { bg_l: { type: 'image', texture: 'textures/dbm/log_l', size: [152, 48], layer: 1, visible: false, bindings: [glob('#hud_subtitle_text_string'), view(`((not (${th} = 'd')) and (not (${logText} = '')))`, '#visible')] } },
        { bg_d: { type: 'image', texture: 'textures/dbm/log_d', size: [152, 48], layer: 1, visible: false, bindings: [glob('#hud_subtitle_text_string'), view(`((${th} = 'd') and (not (${logText} = '')))`, '#visible')] } },
        { clip: { type: 'panel', size: [144, 42], offset: [4, 3], anchor_from: 'top_left', anchor_to: 'top_left', clips_children: true, layer: 3, controls: [
          { text: { type: 'label', size: [144, 'default'], anchor_from: 'bottom_left', anchor_to: 'bottom_left', layer: 3, text: '#text', color: [1, 1, 1], shadow: true, font_scale_factor: 0.62, localize: false,
            bindings: [glob('#hud_subtitle_text_string'), view(logText, '#text')] } },
        ] } },
      ] } },
    ] };

  // classic text panels (Classic UI setting)
  const panel = (prefix, source) => ({
    type: 'image', texture: 'textures/ui/dbmon/hud_panel', size: ['100%c + 10px', '100%c + 8px'], alpha: 0.9, layer: 30,
    bindings: [glob(source), view(`((not ((#raw - '${prefix}') = #raw)) and (not ((#raw - '${prefix}') = '')))`, '#visible')],
    controls: [{ text: { type: 'label', size: ['default', 'default'], max_size: [240, 'default'], text: '#text', color: [1, 1, 1], shadow: true, layer: 31, offset: [0, 0.5],
      bindings: [glob(source), view(`(#raw - '${prefix}')`, '#text')] } }],
  });
  const hideVanilla = `(((#hud_title_text_string - 'dbp:') = #hud_title_text_string) and ((#hud_title_text_string - '${L.party.prefix}') = #hud_title_text_string) and ((#hud_title_text_string - '${L.title.prefix}') = #hud_title_text_string))`;
  return {
    namespace: 'hud',
    root_panel: { modifications: [{ array_name: 'controls', operation: 'insert_back', value: [
      { 'dbm_party@hud.dbm_party_column': {} }, { 'dbm_quest@hud.dbm_quest': {} }, { 'dbm_banner@hud.dbm_banner': {} }, { 'dbm_battle@hud.dbm_battle_overlay': {} },
      { 'dbm_classic_party@hud.dbm_party_panel': {} }, { 'dbm_classic_battle@hud.dbm_battle_panel': {} },
    ] }] },
    dbm_party_column: partyCol,
    dbm_quest: quest,
    dbm_banner: banner,
    ...bannerAnims,
    dbm_battle_overlay: battle,
    dbm_party_panel: { ...panel('dbp:', '#hud_title_text_string'), anchor_from: 'left_middle', anchor_to: 'left_middle', offset: [3, -10] },
    dbm_battle_panel: { ...panel('dbb:', '#hud_subtitle_text_string'), anchor_from: 'top_middle', anchor_to: 'top_middle', offset: [0, 3] },
    hud_title_text: { bindings: [{ binding_name: '#hud_title_text_string' }, view(hideVanilla, '#visible')] },
  };
}

// ------------------------------------------------------------------------------------ form buttons
/**
 * Interactive button pinned to `idx`: its own icon is the background (rect `bg`, default = whole button), its
 * own text the label. Hover/pressed draw a highlight. `tip` = {idx, rect} shows data button `tip.idx` (icon =
 * background, text = body) while hovered. Hidden when it has neither text nor icon.
 */
function formButton(idx, rect, o = {}) {
  const [, , w, h] = rect;
  const bg = o.bg ?? [0, 0, w, h];
  const overlay = (alpha, col) => ({ [key('ov')]: { type: 'image', texture: 'textures/ui/white_background', size: [o.ovRect?.[2] ?? w - 2, o.ovRect?.[3] ?? h - 2], offset: [o.ovRect?.[0] ?? 1, o.ovRect?.[1] ?? 1], anchor_from: 'top_left', anchor_to: 'top_left', color: col, alpha, layer: 6 } });
  const tip = (on) => (o.tip && on ? [{ [key('tp')]: { type: 'collection_panel', collection_name: 'form_buttons', ...pos([o.tip.rect[0], o.tip.rect[1], o.tip.rect[2], o.tip.rect[3]]), layer: 60, controls: [
    formImg(o.tip.idx, [0, 0, o.tip.rect[2], o.tip.rect[3]], { layer: 61 }),
    formLabel(o.tip.idx, [6, 3, o.tip.rect[2] - 12, o.tip.rect[3] - 6], { scale: o.tip.scale ?? 0.66, layer: 62, shadow: true }),
  ] } }] : []);
  const state = (name, ov, on) => ({ [name]: { type: 'panel', size: [w, h], controls: [...ov, ...tip(on)] } });
  return { [key('b') + '@common.button']: {
    ...pos(rect, o.anchor), layer: o.layer ?? 5, collection_index: idx,
    $pressed_button_name: 'button.form_button_click',
    default_control: 'default', hover_control: 'hover', pressed_control: 'pressed', locked_control: 'default',
    bindings: [COLL, CTEXT, CTEX,
      view("(not ((#form_button_text = '') and (#form_button_texture = '')))", '#visible'),
      view("(not ((#form_button_text = '') and (#form_button_texture = '')))", '#enabled')],
    controls: [
      state('default', [], false),
      state('hover', [overlay(0.22, [1, 1, 1])], true),
      state('pressed', [overlay(0.3, [0, 0, 0])], true),
      { bg: { type: 'image', size: [bg[2], bg[3]], offset: [bg[0], bg[1]], anchor_from: 'top_left', anchor_to: 'top_left', layer: 1, keep_ratio: false, visible: false,
        bindings: [COLL, CTEX, view('#form_button_texture', '#texture'), view("(not (#form_button_texture = ''))", '#visible')] } },
      ...(o.label === false ? [] : [{ lbl: { type: 'label', size: [o.label?.[2] ?? w - 8, o.label?.[3] ?? h - 4], offset: [o.label?.[0] ?? 4, o.label?.[1] ?? 2], anchor_from: 'top_left', anchor_to: 'top_left', layer: 7,
        text: '#form_button_text', color: [1, 1, 1], shadow: o.shadow ?? true, font_scale_factor: o.scale ?? 1, text_alignment: o.align ?? 'left', localize: false,
        bindings: [COLL, CTEXT] } }]),
    ],
  } };
}

/** screen root: full-size collection panel, visible when the form title contains `token` */
function screen(token, controls) {
  return { type: 'collection_panel', collection_name: 'form_buttons', size: ['100%', '100%'], layer: 40, visible: false,
    bindings: [{ binding_name: '#title_text' }, view(has('#title_text', token), '#visible')], controls };
}
const phase = (token, size, offset, anchor, controls) => ({ [key('ph')]: { type: 'collection_panel', collection_name: 'form_buttons', size, offset, anchor_from: anchor, anchor_to: anchor, layer: 4, visible: false,
  bindings: [{ binding_name: '#title_text' }, view(has('#title_text', token), '#visible')], controls } });
const centered = (w, h, controls) => ({ [key('c')]: { type: 'collection_panel', collection_name: 'form_buttons', size: [w, h], anchor_from: 'center', anchor_to: 'center', controls } });

// ------------------------------------------------------------------------------------ battle form
function battleForm() {
  const B = L.forms.battle;
  const sideField = (base) => (k) => base + L.battle.side.findIndex(([n]) => n === k);
  const menuPos = [[0, 0], [95, 0], [0, 31], [95, 31]];
  const movePos = [[0, 0], [111, 0], [0, 31], [111, 31]];
  return screen('dbm.battle', [
    { ally: { type: 'collection_panel', collection_name: 'form_buttons', size: [CARD_W, 60], offset: [4, 4], anchor_from: 'top_left', anchor_to: 'top_left', controls: cardControls(formSource(sideField(B.side0)), false) } },
    { foe: { type: 'collection_panel', collection_name: 'form_buttons', size: [CARD_W, 60], offset: [-4, 4], anchor_from: 'top_right', anchor_to: 'top_right', controls: cardControls(formSource(sideField(B.side1)), true) } },
    formImg(B.turn, [0, 6, 46, 13], { anchor: 'top_middle', layer: 1 }),
    formLabel(B.turn, [0, 9, 46, 8], { anchor: 'top_middle', scale: 0.7, align: 'center' }),
    formLabel(B.trainer, [0, 21, 150, 10], { anchor: 'top_middle', scale: 0.65, align: 'center', shadow: true }),
    // log (form body)
    formImg(B.log_bg, [-4, -4, 152, 62], { anchor: 'bottom_right', layer: 1 }),
    { log: { type: 'panel', size: [144, 56], offset: [-8, -7], anchor_from: 'bottom_right', anchor_to: 'bottom_right', clips_children: true, layer: 3, controls: [
      { text: { type: 'label', size: [144, 'default'], anchor_from: 'bottom_left', anchor_to: 'bottom_left', layer: 3, text: '#form_text', color: [1, 1, 1], shadow: true, font_scale_factor: 0.62, localize: false, bindings: [{ binding_name: '#form_text' }] } },
    ] } },
    formLabel(B.prompt, [6, -68, 220, 10], { anchor: 'bottom_left', scale: 0.85, shadow: true }),
    phase('dbm.battle.menu', [187, 59], [6, -6], 'bottom_left', menuPos.map(([x, y], i) => formButton(i, [x, y, 92, 28], { label: [30, 10, 60, 10], scale: 1 }))),
    phase('dbm.battle.moves', [266, 59], [6, -6], 'bottom_left', [
      ...movePos.map(([x, y], i) => formButton(i, [x, y, 108, 28], { label: [27, 5, 64, 20], scale: 0.8, tip: { idx: B.tips + i, rect: [0, y === 0 ? -74 : -105, 156, 72] } })),
      formButton(B.mega, [222, 0, 44, 28], { label: false }),
      formButton(B.back, [222, 31, 44, 28], { label: false }),
    ]),
  ]);
}

// ------------------------------------------------------------------------------------ party form
function partyForm() {
  const P = L.forms.party;
  const c = [formImg(P.bg, [0, 0, 272, 150], { layer: 1 }), formLabel(P.header, [8, 7, 200, 10], { scale: 1 })];
  c.push(formButton(P.back, [224, 5, 42, 14], { label: [2, 3, 38, 8], scale: 0.7, align: 'center' }));
  for (let i = 0; i < P.slots; i++) {
    const x = 6 + (i % 2) * 132, y = 23 + Math.floor(i / 2) * 41;
    c.push(formImg(P.frame + i, [x, y, 128, 36], { layer: 2 }));
    c.push(formButton(i, [x, y, 128, 36], { bg: [3, 4, 28, 28], label: [40, 6, 64, 16], scale: 0.8, ovRect: [12, 3, 115, 30] }));
    c.push(formImg(P.hp + i, [x + 42, y + 24, 56, 5], { layer: 6 }));
    c.push(formLabel(P.hp + i, [x + 99, y + 23, 25, 7], { scale: 0.55, align: 'right', layer: 8 }));
    c.push(formImg(P.st + i, [x + 103, y + 6, 20, 8], { layer: 8 }));
  }
  return screen('dbm.party', [centered(272, 150, c)]);
}

// ------------------------------------------------------------------------------------ summary form
function summaryForm() {
  const S = L.forms.summary;
  const c = [
    formImg(S.bg, [0, 0, 304, 184], { layer: 1 }),
    formLabel(S.name, [10, 8, 104, 10], { scale: 1 }),
    formLabel(S.lvline, [10, 19, 104, 8], { scale: 0.75 }),
    formImg(S.pbg, [17, 30, 80, 80], { layer: 2 }),
    formImg(S.name, [25, 38, 64, 64], { layer: 3 }),
    formImg(S.type1, [12, 113, 42, 11], { layer: 3 }),
    formImg(S.type2, [58, 113, 42, 11], { layer: 3 }),
    formImg(S.hp, [10, 130, 96, 6], { layer: 3 }),
    formLabel(S.hp, [10, 137, 96, 7], { scale: 0.6 }),
    formImg(S.xp, [10, 148, 96, 6], { layer: 3 }),
    formLabel(S.xp, [10, 155, 96, 7], { scale: 0.6 }),
    formButton(S.prev, [8, 165, 48, 14], { label: [2, 3, 44, 8], scale: 0.7, align: 'center' }),
    formButton(S.next, [60, 165, 48, 14], { label: [2, 3, 44, 8], scale: 0.7, align: 'center' }),
    formImg(S.inner, [120, 24, 178, 137], { layer: 2 }),
  ];
  for (let i = 0; i < 3; i++) c.push(formButton(S.tabs + i, [122 + i * 52, 6, 50, 16], { label: [2, 4, 46, 9], scale: 0.75, align: 'center' }));
  c.push(formButton(S.close, [280, 6, 18, 16], { label: [1, 4, 16, 9], scale: 0.75, align: 'center' }));
  for (let i = 0; i < S.nactions; i++) c.push(formButton(S.actions + i, [122 + i * 36, 165, 34, 14], { label: [1, 3, 32, 8], scale: 0.6, align: 'center' }));
  c.push(phase('dbm.summary.info', [178, 137], [120, 24], 'top_left', [formLabel(S.info, [7, 5, 166, 128], { scale: 0.68 })]));
  const mv = [];
  for (let i = 0; i < 4; i++) {
    mv.push(formImg(S.moves + i, [4, 4 + i * 33, 108, 28], { layer: 3 }));
    mv.push(formLabel(S.moves + i, [31, 9 + i * 33, 64, 20], { scale: 0.8, layer: 4, shadow: true }));
    mv.push(formLabel(S.moveinfo + i, [115, 6 + i * 33, 60, 26], { scale: 0.55, layer: 4 }));
  }
  c.push(phase('dbm.summary.moves', [178, 137], [120, 24], 'top_left', mv));
  const st = [];
  for (let i = 0; i < 6; i++) {
    st.push(formLabel(S.stats + i, [7, 6 + i * 17, 90, 8], { scale: 0.7 }));
    st.push(formImg(S.stats + i, [92, 7 + i * 17, 80, 6], { layer: 3 }));
  }
  st.push(formLabel(S.statfoot, [7, 108, 166, 26], { scale: 0.58 }));
  c.push(phase('dbm.summary.stats', [178, 137], [120, 24], 'top_left', st));
  return screen('dbm.summary', [centered(304, 184, c)]);
}

// ------------------------------------------------------------------------------------ starter form
function starterForm() {
  const S = L.forms.starter;
  const c = [
    formImg(S.bg, [0, 0, 300, 180], { layer: 1 }),
    formLabel(S.title, [8, 7, 230, 10], { scale: 1 }),
    formButton(S.close, [278, 5, 16, 14], { label: [1, 3, 14, 9], scale: 0.75, align: 'center' }),
    formImg(S.inner, [154, 20, 140, 154], { layer: 2 }),
    formImg(S.pbg, [184, 22, 80, 80], { layer: 3 }),
    formImg(S.big, [192, 30, 64, 64], { layer: 4 }),
    formLabel(S.name, [156, 103, 136, 10], { scale: 1, align: 'center' }),
    formImg(S.type1, [178, 114, 42, 11], { layer: 4 }),
    formImg(S.type2, [224, 114, 42, 11], { layer: 4 }),
    formLabel(S.dex, [160, 128, 130, 20], { scale: 0.52 }),
    formLabel(S.sig, [160, 147, 130, 8], { scale: 0.55 }),
    formButton(S.go, [160, 156, 128, 16], { label: [2, 4, 124, 10], scale: 0.8, align: 'center' }),
  ];
  for (let i = 0; i < S.ntiles; i++) {
    const x = 8 + (i % 4) * 36, y = 21 + Math.floor(i / 4) * 38;
    c.push(formImg(S.frames + i, [x, y, 34, 34], { layer: 2 }));
    c.push(formButton(S.tiles + i, [x, y, 34, 34], { bg: [2, 2, 30, 30], label: false }));
  }
  return screen('dbm.starter', [centered(300, 180, c)]);
}

// ------------------------------------------------------------------------------------ story dialogue
function dialogForm() {
  const D = L.forms.dialog;
  const W = 364, H = 98;
  const c = [
    formImg(D.box, [0, 16, W, 82], { layer: 1 }),
    formImg(D.frame, [10, 0, 62, 62], { layer: 3 }),
    formImg(D.pic, [17, 7, 48, 48], { layer: 4 }),
    formImg(D.name, [80, 6, 128, 17], { layer: 3 }),
    formLabel(D.name, [86, 10, 118, 10], { scale: 0.92, shadow: true, layer: 5 }),
    formLabel(D.tag, [212, 21, 144, 8], { scale: 0.58, align: 'right', shadow: true, layer: 5 }),
    { text: { type: 'panel', size: [272, 66], offset: [82, 28], anchor_from: 'top_left', anchor_to: 'top_left', layer: 5, clips_children: true, controls: [
      { lbl: { type: 'label', size: [272, 'default'], anchor_from: 'top_left', anchor_to: 'top_left', layer: 5, text: '#form_text', color: [1, 1, 1], shadow: true, font_scale_factor: 0.86, localize: false,
        bindings: [{ binding_name: '#form_text' }] } }] } },
    // the whole box advances; the arrow sits in the corner
    formButton(D.next, [0, 16, W, 82], { bg: [W - 24, 60, 16, 16], ovRect: [W - 26, 58, 20, 20], label: false }),
  ];
  for (let i = 0; i < D.nchoices; i++) c.push(formButton(D.choices + i, [W - 150, -88 + i * 21, 148, 19], { label: [10, 5, 134, 10], scale: 0.8 }));
  const bar = (anchor, h) => ({ [`bar_${anchor}`]: { type: 'image', texture: 'textures/dbm/bar_black', size: ['100%', h], anchor_from: anchor, anchor_to: anchor, alpha: 0.92, layer: 1 } });
  return screen('dbm.dialog', [
    bar('top_middle', 26), bar('bottom_middle', 18),
    { [key('dl')]: { type: 'collection_panel', collection_name: 'form_buttons', size: [W, H], offset: [0, -12], anchor_from: 'bottom_middle', anchor_to: 'bottom_middle', layer: 4, controls: c } },
  ]);
}


// ------------------------------------------------------------------------------------ DBMon Pad menus
// Every ordinary DBMon menu (the Pad, PC, Dex, Bag, shops, settings...) uses this screen. The form title
// is "dbm.menu.<layout>|<title>"; buttons are pinned tiles (icon + label). Layout a: short text and up to
// 10 tiles; layout b: a large text area and up to 6 tiles. Slots without a button are hidden, so the
// script pages long lists (see scripts/game/forms.ts).
export const MENU_LAYOUTS = {
  a: { body: [14, 36, 302, 38], tiles: 10, tileY: 80 },
  b: { body: [14, 36, 302, 96], tiles: 6, tileY: 140 },
};
function menuTileButton(idx, rect) {
  const [, , w, h] = rect;
  const img = (n, tex) => ({ [n]: { type: 'image', texture: tex, size: [w, h], layer: 1 } });
  const state = (name, tex) => ({ [name]: { type: 'panel', size: [w, h], controls: [img(key('t'), tex)] } });
  return { [key('mt') + '@common.button']: {
    ...pos(rect), layer: 5, collection_index: idx,
    $pressed_button_name: 'button.form_button_click',
    default_control: 'default', hover_control: 'hover', pressed_control: 'pressed', locked_control: 'default',
    bindings: [COLL, CTEXT, CTEX,
      view("(not ((#form_button_text = '') and (#form_button_texture = '')))", '#visible'),
      view("(not ((#form_button_text = '') and (#form_button_texture = '')))", '#enabled')],
    controls: [
      state('default', 'textures/dbm/m_tile_n'), state('hover', 'textures/dbm/m_tile_h'), state('pressed', 'textures/dbm/m_tile_p'),
      { icon: { type: 'image', size: [16, 16], offset: [8, 5], anchor_from: 'top_left', anchor_to: 'top_left', layer: 6, keep_ratio: true, visible: false,
        bindings: [COLL, CTEX, view('#form_button_texture', '#texture'), view("(not (#form_button_texture = ''))", '#visible')] } },
      { lbl: { type: 'label', size: [w - 36, 'default'], offset: [30, 0], anchor_from: 'left_middle', anchor_to: 'left_middle', layer: 7, text: '#form_button_text', color: [1, 1, 1], shadow: true,
        font_scale_factor: 0.8, localize: false, text_alignment: 'left', bindings: [COLL, CTEXT] } },
    ] } };
}
function menuForm(layout) {
  const LY = MENU_LAYOUTS[layout];
  const tag = `dbm.menu.${layout}|`;
  const W = 330, H = 236;
  const titleText = `(#title_text - '${tag}')`;
  const c = [
    { frame: { type: 'image', texture: 'textures/dbm/m_frame', size: [W, H], layer: 1 } },
    { head: { type: 'image', texture: 'textures/dbm/m_head', size: [W - 2, 30], offset: [1, 1], anchor_from: 'top_left', anchor_to: 'top_left', layer: 2 } },
    { title: { type: 'label', size: [230, 'default'], offset: [26, 9], anchor_from: 'top_left', anchor_to: 'top_left', layer: 4, text: '#t', color: [1, 1, 1], shadow: true,
      font_type: 'MinecraftTen', font_scale_factor: 1.15, localize: false, bindings: [{ binding_name: '#title_text' }, view(titleText, '#t')] } },
    { tag: { type: 'label', size: [70, 'default'], offset: [-28, 11], anchor_from: 'top_right', anchor_to: 'top_right', layer: 4, text: 'DBMon Pad', color: [0.84, 1, 0.23], font_scale_factor: 0.6, text_alignment: 'right', localize: false } },
    { [key('x') + '@common.button']: { size: [18, 18], offset: [-6, 6], anchor_from: 'top_right', anchor_to: 'top_right', layer: 6, $pressed_button_name: 'button.menu_exit',
      default_control: 'default', hover_control: 'hover', pressed_control: 'hover', locked_control: 'default',
      controls: [
        { default: { type: 'image', texture: 'textures/dbm/m_close_n', size: [18, 18], layer: 1 } },
        { hover: { type: 'image', texture: 'textures/dbm/m_close_h', size: [18, 18], layer: 1 } },
      ] } },
    { body: { type: 'panel', ...pos(LY.body), clips_children: true, layer: 3, controls: [
      { text: { type: 'label', size: [LY.body[2], 'default'], anchor_from: 'top_left', anchor_to: 'top_left', layer: 3, text: '#form_text', color: [0.92, 0.94, 1], shadow: true,
        font_scale_factor: 0.72, localize: false, bindings: [{ binding_name: '#form_text' }] } },
    ] } },
  ];
  for (let i = 0; i < LY.tiles; i++) c.push(menuTileButton(i, [14 + (i % 2) * 154, LY.tileY + Math.floor(i / 2) * 30, 150, 26]));
  return { type: 'collection_panel', collection_name: 'form_buttons', size: ['100%', '100%'], layer: 40, visible: false,
    bindings: [{ binding_name: '#title_text' }, view(has('#title_text', tag), '#visible')], controls: [
      { dim: { type: 'image', texture: 'textures/dbm/m_dim', tiled: true, size: ['100%', '100%'], layer: 0 } },
      centered(W, H, c),
    ] };
}

// ------------------------------------------------------------------------------------ write
export function buildUIScreens({ RP }) {
  uid = 0;
  writeJSON(path.join(RP, 'ui/hud_screen.json'), hudScreen(), false);
  const sf = {
    namespace: 'server_form',
    main_screen_content: { type: 'panel', size: ['100%', '100%'], anchor_from: 'center', anchor_to: 'center', controls: [
      { server_form_factory: { type: 'factory', control_ids: { long_form: '@server_form.dbm_router', custom_form: '@server_form.custom_form' } } }] },
    long_form: { modifications: [{ array_name: 'bindings', operation: 'insert_back', value: [{ binding_name: '#title_text' }, view("(#title_text = (#title_text - 'dbm.'))", '#visible')] }] },
    dbm_router: { type: 'panel', size: ['100%', '100%'], bindings: [{ binding_name: '#title_text' }], controls: [
      { 'vanilla@server_form.long_form': {} }, { 'battle@server_form.dbm_battle': {} }, { 'party@server_form.dbm_party': {} },
      { 'summary@server_form.dbm_summary': {} }, { 'starter@server_form.dbm_starter': {} }, { 'dialog@server_form.dbm_dialog': {} },
      { 'menu_a@server_form.dbm_menu_a': {} }, { 'menu_b@server_form.dbm_menu_b': {} }] },
    dbm_battle: battleForm(),
    dbm_party: partyForm(),
    dbm_summary: summaryForm(),
    dbm_starter: starterForm(),
    dbm_dialog: dialogForm(),
    dbm_menu_a: menuForm('a'),
    dbm_menu_b: menuForm('b'),
  };
  writeJSON(path.join(RP, 'ui/server_form.json'), sf, false);
  const kb = (f) => (fs.statSync(path.join(RP, 'ui', f)).size / 1024).toFixed(0);
  console.log(`[ui] hud_screen.json ${kb('hud_screen.json')} KB, server_form.json ${kb('server_form.json')} KB (party record ${PARTY.end} B, battle record ${BATTLE.end} B)`);
}
export const RECORDS = { PARTY, BATTLE };
