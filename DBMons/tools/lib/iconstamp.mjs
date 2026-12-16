// Portrait icons (build/gen/icons) are rendered from the creature models in a browser, which is slow, so
// they are cached. Each one is stamped with a hash of everything that shapes it: the model, paint and
// animation code plus that species' own data. The build re-renders any portrait whose stamp no longer
// matches, so the game never ships portraits of an older model.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const CODE_DIRS = ['tools/model', 'tools/anim'];
const CODE_FILES = ['tools/lib/util.mjs', 'tools/render-icons.mjs', 'preview/dbviewer.js', 'preview/render.html'];

export function codeHash(ROOT) {
  const h = crypto.createHash('sha1');
  const files = [...CODE_FILES];
  for (const d of CODE_DIRS) for (const f of fs.readdirSync(path.join(ROOT, d)).sort()) if (f.endsWith('.mjs') || f.endsWith('.js')) files.push(path.join(d, f));
  for (const f of files) { const p = path.join(ROOT, f); if (fs.existsSync(p)) h.update(f).update(fs.readFileSync(p)); }
  return h.digest('hex');
}

export const iconStamp = (code, spec) => crypto.createHash('sha1').update(code).update(JSON.stringify(spec)).digest('hex').slice(0, 16);

const stampFile = (ROOT) => path.join(ROOT, 'build/gen/icons/.stamps.json');
export function readStamps(ROOT) { try { return JSON.parse(fs.readFileSync(stampFile(ROOT), 'utf8')); } catch { return {}; } }
export function writeStamps(ROOT, stamps) { fs.mkdirSync(path.dirname(stampFile(ROOT)), { recursive: true }); fs.writeFileSync(stampFile(ROOT), JSON.stringify(stamps, null, 1)); }

/** Species keys whose cached portrait is missing or was rendered from older models/data. */
export function staleIcons(ROOT, species) {
  const code = codeHash(ROOT), stamps = readStamps(ROOT);
  return species.filter((s) => stamps[s.key] !== iconStamp(code, s) || !fs.existsSync(path.join(ROOT, 'build/gen/icons', `${s.key}.png`))).map((s) => s.key);
}
