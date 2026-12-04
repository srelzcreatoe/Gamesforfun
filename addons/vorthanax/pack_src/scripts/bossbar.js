// Boss bars: every boss gets a real, consistent name (the old bar read "Unknown"), and the
// resource pack's HUD overlay (ui/hud_screen.json) recognises that name and draws the
// boss's own animated aura frame and fill around the vanilla bar. The stage is part of the
// name, so the overlay can intensify the aura in stages II and III.
import { safe, valid } from "./lib.js";

const tracked = new Map(); // entity id -> hydra

function labelFor(h) {
  const d = h.def;
  const ph = Math.max(1, Math.min(3, h.phase || 1));
  if (ph === 1) return `${d.barName}§r§7 - ${d.epithet}`;
  return `${d.barName}§r§7 - ${ph === 2 ? "§dStage II" : "§cStage III"}`;
}

function apply(h) {
  if (!valid(h.e)) return;
  const want = labelFor(h);
  safe(() => { if (h.e.nameTag !== want) h.e.nameTag = want; });
  safe(() => { if (h.e.nameplateRenderDistance !== 0) h.e.nameplateRenderDistance = 0; });
}

export const bossBars = {
  /** start managing a boss (called when the script adopts it) */
  track(h) {
    tracked.set(h.id, h);
    apply(h);
  },
  /** the intro title card has shown: make sure the bar is labelled right away */
  reveal(h) {
    tracked.set(h.id, h);
    apply(h);
  },
  drop(id) {
    tracked.delete(id);
  },
  /** keep the labels in sync with the stage (cheap: only writes when something changed) */
  tick(hydras) {
    for (const [id, h] of tracked) {
      if (!valid(h.e) || !hydras.has(id)) { tracked.delete(id); continue; }
      apply(h);
    }
  },
};
