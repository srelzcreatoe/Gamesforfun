// Promise helpers around @minecraft/server-ui forms (retrying while the player is busy).
import { Player } from '@minecraft/server';
import { ActionFormData, MessageFormData, ModalFormData, FormCancelationReason, ActionFormResponse, ModalFormResponse } from '@minecraft/server-ui';
import { sleep } from './util';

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

/** Returns the chosen button index, or -1 if closed. */
export async function choose(p: Player, title: string, body: string, buttons: Btn[]): Promise<number> {
  const f = new ActionFormData().title(title).body(body);
  for (const b of buttons) (b.icon ? f.button(b.text, b.icon) : f.button(b.text));
  const r = await showRetry<ActionFormResponse>(p, () => f.show(p));
  if (!r || r.canceled || r.selection === undefined) return -1;
  return r.selection;
}

export async function confirm(p: Player, title: string, body: string, yes = 'Yes', no = 'No'): Promise<boolean> {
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
