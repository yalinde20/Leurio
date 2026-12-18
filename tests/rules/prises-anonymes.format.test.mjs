// US 70 (US 333) : formats de `prisesAnonymes` imposés par les règles (date AAAA-MM-JJ, types et tailles des conditions).
// Lancer avec : npm run test:rules.
import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { doc, setDoc } from 'firebase/firestore';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { ROOT } from '../helpers/run.mjs';

let env;
before(async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST, 'FIRESTORE_EMULATOR_HOST absent : lancer via npm run test:rules');
  env = await initializeTestEnvironment({ projectId: 'demo-leurio', firestore: { rules: readFileSync(join(ROOT, 'firestore.rules'), 'utf8') } });
});
beforeEach(async () => { await env?.clearFirestore(); });
after(async () => { await env?.cleanup(); });

const conditions = { tempEau: 12, vent: 12, pression: 1018, nuages: 80, lune: 'Premier croissant', departement: '49' };
const prise = { espece: 'SAN', tailleCm: 52, typeId: 'shad', conditions, date: '2026-11-09' };
const creer = (data) => setDoc(doc(env.authenticatedContext('alice').firestore(), 'prisesAnonymes', 'p'), data);

test('given une prise anonyme dont des valeurs de conditions valent null, when elle est créée, then la création est acceptée', async () => {
  await assertSucceeds(creer({ ...prise, conditions: { ...conditions, tempEau: null, vent: null, pression: null, nuages: null } }));
});

for (const date of ['2026-11-09T14:20:00.000Z', '09/11/2026', '2026-1-9', 'hier']) {
  test(`given une date « ${date} » qui n'est pas AAAA-MM-JJ, when la prise anonyme est créée, then la création est refusée`, async () => {
    await assertFails(creer({ ...prise, date }));
  });
}

for (const [champ, valeur] of [['tempEau', '12'], ['vent', true], ['pression', 'haute'], ['nuages', {}], ['lune', 3], ['departement', 49], ['lune', 'x'.repeat(41)], ['departement', '12345']]) {
  test(`given conditions.${champ} = ${JSON.stringify(valeur).slice(0, 20)}, when la prise anonyme est créée, then la création est refusée`, async () => {
    await assertFails(creer({ ...prise, conditions: { ...conditions, [champ]: valeur } }));
  });
}

test('given une taille hors bornes ou des textes trop longs, when la prise anonyme est créée, then la création est refusée', async () => {
  await assertFails(creer({ ...prise, tailleCm: -1 }));
  await assertFails(creer({ ...prise, tailleCm: 1000 }));
  await assertFails(creer({ ...prise, espece: 'x'.repeat(50) }));
  await assertFails(creer({ ...prise, typeId: 'x'.repeat(50) }));
  await assertFails(creer({ ...prise, conditions: 'texte' }));
});
