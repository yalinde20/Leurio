// US 71 : l'agrégation tourne chaque mois (GitHub Actions planifiée) ou à la main, et publie sur Firebase Hosting.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../helpers/run.mjs';

const WORKFLOW = join(ROOT, '.github/workflows/poids-moteur.yml');
const lire = () => {
  assert.ok(existsSync(WORKFLOW), '.github/workflows/poids-moteur.yml doit exister');
  return readFileSync(WORKFLOW, 'utf8');
};

test('given le workflow poids-moteur, when on lit ses déclencheurs, then il a un cron mensuel (schedule) et workflow_dispatch', () => {
  const yml = lire();
  assert.match(yml, /^\s*schedule:/m, 'déclencheur schedule attendu');
  assert.match(yml, /cron:\s*['"]?\s*\S+\s+\S+\s+\d+\s+\*\s+\*\s*['"]?/, 'cron mensuel attendu (jour du mois fixe, mois « * »)');
  assert.match(yml, /^\s*workflow_dispatch:/m, 'déclencheur workflow_dispatch attendu');
});

test('given le workflow poids-moteur, when on lit ses étapes, then il lance node scripts/agreger-poids.ts', () => {
  assert.match(lire(), /node scripts\/agreger-poids\.ts/);
});

test('given le workflow poids-moteur, when on lit ses étapes, then il publie poids-publies.json sur Firebase Hosting', () => {
  const yml = lire();
  assert.match(yml, /poids-publies\.json/);
  assert.match(yml, /hosting/i);
  assert.match(yml, /firebase/i);
  assert.match(yml, /FIREBASE_SERVICE_ACCOUNT/);
});
