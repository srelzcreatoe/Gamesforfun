import { system } from '@minecraft/server';

/** Earth-96283: the ruined city's own dimension (an empty void world the add-on builds into). */
export const CITY_DIM = 'spidey:earth_96283';

// custom dimensions can only be registered while the world starts up
system.beforeEvents.startup.subscribe((ev) => {
  try {
    ev.dimensionRegistry.registerCustomDimension(CITY_DIM);
  } catch (e) {
    console.warn(`[spidey] could not register ${CITY_DIM}: ${e}`);
  }
});
