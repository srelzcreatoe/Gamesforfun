import fs from 'node:fs';
import { withRenderer } from './preview/shoot.mjs';
const keys = process.argv.slice(2);
const D = '/home/user/Gamesforfun/DBMons/build/dev/';
await withRenderer(async (R) => {
  for (const k of keys) {
    await R.set(D + k + '.geo.json', D + k + '.png', D + k + '.anim.json');
    fs.writeFileSync(D + k + '_front.png', await R.frame({ play: [{ name: 'idle' }, { name: 'blink' }], t: 0.3, size: 400, view: [0.0, 0.12, -1], zoom: 1.5 }));
    fs.writeFileSync(D + k + '_side.png', await R.frame({ play: [{ name: 'idle' }, { name: 'blink' }], t: 0.3, size: 400, view: [1, 0.3, 0.1] }));
  }
});
