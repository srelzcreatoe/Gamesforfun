import { system } from '@minecraft/server';

/** Earth-96283: the ruined city's own dimension (an empty void world the add-on builds into). */
export const CITY_DIM = 'spidey:earth_96283';

/** Battleworld: the patchwork planet of saga 7, also an empty void world the add-on builds into. */
export const BATTLE_DIM = 'spidey:battleworld';

// custom dimensions can only be registered while the world starts up
system.beforeEvents.startup.subscribe((ev) => {
  for (const id of [CITY_DIM, BATTLE_DIM]) {
    try {
      ev.dimensionRegistry.registerCustomDimension(id);
    } catch (e) {
      console.warn(`[spidey] could not register ${id}: ${e}`);
    }
  }
});
