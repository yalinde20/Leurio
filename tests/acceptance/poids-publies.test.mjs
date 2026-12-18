// US 71 : scripts/agreger-poids.ts exporte `agreger({ feedback, prisesAnonymes, embarques })` (pure) ;
// le fichier produit est conforme à schemas/engine-weights.schema.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Ajv } from 'ajv';
import { ROOT } from '../helpers/run.mjs';

const SCRIPT = join(ROOT, 'scripts/agreger-poids.ts');
const embarques = JSON.parse(readFileSync(join(ROOT, 'src/assets/data/engine-weights.json'), 'utf8'));
const schema = JSON.parse(readFileSync(join(ROOT, 'schemas/engine-weights.schema.json'), 'utf8'));

async function charger() {
  assert.ok(existsSync(SCRIPT), 'scripts/agreger-poids.ts doit exister');
  const module = await import(pathToFileURL(SCRIPT).href);
  assert.equal(typeof module.agreger, 'function', 'scripts/agreger-poids.ts doit exporter agreger');
  return module.agreger;
}

const feedback = (utile, i = 0) => ({
  conseilId: 'leurre:technique',
  typeId: 'leurre',
  techniqueId: 'technique',
  utile,
  conditions: { tempEau: 12, vent: 10, debitTendance: 'normal', pressionTendance48h: 1, departement: '49' },
  date: `2026-11-${String((i % 28) + 1).padStart(2, '0')}T10:00:00.000Z`,
});
const lot = (n, utiles) => Array.from({ length: n }, (_, i) => feedback(i < utiles, i));

function valider(poids) {
  const ajv = new Ajv({ allErrors: true });
  const ok = ajv.validate(schema, poids);
  assert.ok(ok, `le fichier de poids doit suivre le schéma : ${ajv.errorsText()}`);
}

test('critère 1 : given assez de retours, when on agrège, then le fichier de poids publié est conforme au schéma et recalcule les facteurs actifs', async () => {
  const agreger = await charger();
  const poids = agreger({ feedback: lot(40, 40), prisesAnonymes: [], embarques });
  valider(poids);
  assert.notEqual(poids.temperature, embarques.temperature, 'la température (≥ 30 retours) doit être recalculée');
  assert.ok(poids.temperature > embarques.temperature && poids.temperature <= embarques.temperature * 2);
  assert.deepEqual(poids.phasesLuneBonus, embarques.phasesLuneBonus);
  assert.equal(poids.seuilPression, embarques.seuilPression);
});

test('critère 1 : given assez de retours en partie dans les prises anonymes, when on agrège, then ils comptent et le résultat suit le schéma', async () => {
  const agreger = await charger();
  const prises = Array.from({ length: 35 }, () => ({
    espece: 'brochet',
    tailleCm: 60,
    conditions: { tempEau: 12, vent: 10, pression: 1012, nuages: 40, lune: 'Pleine lune' },
    date: '2026-11-09',
  }));
  const poids = agreger({ feedback: [], prisesAnonymes: prises, embarques });
  valider(poids);
  assert.ok(poids.temperature > embarques.temperature);
});

test('critère 2 : given trop peu de retours, when on agrège, then tous les poids d\'origine sont conservés', async () => {
  const agreger = await charger();
  const poids = agreger({ feedback: lot(29, 29), prisesAnonymes: [], embarques });
  valider(poids);
  assert.deepEqual(poids, embarques);
});

test('critère 2 : given des documents mal formés, when on agrège, then ils sont ignorés', async () => {
  const agreger = await charger();
  const poids = agreger({ feedback: [{}, null, { utile: 'x' }], prisesAnonymes: [{}], embarques });
  assert.deepEqual(poids, embarques);
});
