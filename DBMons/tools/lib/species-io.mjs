// Read/write data/species.json in its house format: one species per line.
import fs from 'node:fs';
export const SPECIES_FILE = new URL('../../data/species.json', import.meta.url);
export const readSpecies = () => JSON.parse(fs.readFileSync(SPECIES_FILE, 'utf8'));
export const writeSpecies = (list) => fs.writeFileSync(SPECIES_FILE, '[\n' + list.map((s) => '  ' + JSON.stringify(s)).join(',\n') + '\n]\n');
