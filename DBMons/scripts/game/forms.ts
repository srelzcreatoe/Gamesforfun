// Promise helpers around @minecraft/server-ui forms (retrying while the player is busy).
import { Player } from '@minecraft/server';
import { ActionFormData, MessageFormData, ModalFormData, FormCancelationReason, ActionFormResponse, ModalFormResponse } from '@minecraft/server-ui';
import { sleep } from './util';
import { menuLayout, menuPage, isCustomScreen } from '../core/uicodec';

export interface Btn { text: string; icon?: string }

async function showRetry<T extends { canceled: boolean; cancelationReason?: FormCancelationReason }>(p: Player, show: () => Promise<T>, tries = 40): Promise<T | undefined> {
  for (let i = 0; i < tries; i++) {
    let r: T;
    try { r = await show(); } catch { return undefined; }
    if (r.canceled && r.cancelationReason === FormCancelationReason.UserBusy) { await sleep(6); continue; }
    return r;
  }
  return undefined;
}

/** The custom DBMon Pad look (off when the player picked the Classic UI setting). */
let fancy: (p: Player) => boolean = () => true;
export function setMenuStyle(fn: (p: Player) => boolean) { fancy = fn; }

/** Returns the chosen button index, or -1 if closed. Plain menus get the DBMon Pad look; screens with their
 *  own layout (starter, party, summary, battle, dialogue) are shown exactly as built. */
export async function choose(p: Player, title: string, body: string, buttons: Btn[]): Promise<number> {
  if (fancy(p) && !isCustomScreen(title)) return choosePad(p, title, body, buttons);
  const f = new ActionFormData().title(title).body(body);
  for (const b of buttons) (b.icon ? f.button(b.text, b.icon) : f.button(b.text));
  const r = await showRetry<ActionFormResponse>(p, () => f.show(p));
  if (!r || r.canceled || r.selection === undefined) return -1;
  return r.selection;
}

/** The same menu on the DBMon Pad screen: tiles, pages of up to 10, close button. */
async function choosePad(p: Player, title: string, body: string, buttons: Btn[]): Promise<number> {
  const layout = menuLayout(body, buttons.length);
  let page = 0;
  for (let guard = 0; guard < 200; guard++) {
    // dark tiles: lift dark-grey (§8) captions to light grey so they stay readable
    const pg = menuPage(layout, title.replace(/\|/g, '/'), buttons.map((b) => ({ ...b, text: b.text.replace(/§8/g, '§7') })), page);
    const f = new ActionFormData().title(pg.title).body(body);
    for (const b of pg.buttons) (b.icon ? f.button(b.text, b.icon) : f.button(b.text));
    const r = await showRetry<ActionFormResponse>(p, () => f.show(p));
    if (!r || r.canceled || r.selection === undefined) return -1;
    const m = pg.map[r.selection] ?? -1;
    if (m === -2) { page--; continue; }
    if (m === -3) { page++; continue; }
    return m;
  }
  return -1;
}

export async function confirm(p: Player, title: string, body: string, yes = 'Yes', no = 'No'): Promise<boolean> {
  if (fancy(p)) return (await choosePad(p, title, body, [{ text: `§a${yes}`, icon: 'textures/ui/dbmon/btn_next' }, { text: `§c${no}`, icon: 'textures/ui/dbmon/btn_back' }])) === 0;
  const f = new MessageFormData().title(title).body(body).button1(yes).button2(no);
  const r = await showRetry(p, () => f.show(p));
  return !!r && !r.canceled && r.selection === 0;
}

export async function info(p: Player, title: string, body: string, ok = 'OK') {
  await choose(p, title, body, [{ text: ok }]);
}

export async function askText(p: Player, title: string, label: string, def = ''): Promise<string | undefined> {
  const f = new ModalFormData().title(title).textField(label, def, { defaultValue: def });
  const r = await showRetry<ModalFormResponse>(p, () => f.show(p));
  if (!r || r.canceled || !r.formValues) return undefined;
  return String(r.formValues[0] ?? '');
}

export async function askModal(p: Player, f: ModalFormData): Promise<(string | number | boolean | undefined)[] | undefined> {
  const r = await showRetry<ModalFormResponse>(p, () => f.show(p));
  if (!r || r.canceled || !r.formValues) return undefined;
  return r.formValues as (string | number | boolean | undefined)[];
}
