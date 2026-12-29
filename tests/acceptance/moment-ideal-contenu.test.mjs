// US 125 : « Moment idéal ». Préférences de lumière par espèce et réglages du calcul dans le contenu, avec leurs sources (PLAN §7, §9).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, run } from '../helpers/run.mjs';
import { creerDossierDonnees, supprimerDossierDonnees } from '../helpers/dossier-donnees.mjs';

const lire = (f) => JSON.parse(readFileSync(join(ROOT, f), 'utf8'));

/** Copie du contenu réel, `fichier` modifié par `mutate`, puis validé. */
function valider(fichier, mutate) {
  const dir = creerDossierDonnees(`moment-${process.pid}-`);
  try {
    const src = join(ROOT, 'src/assets/data');
    for (const f of readdirSync(src)) if (f.endsWith('.json')) cpSync(join(src, f), join(dir, f));
    const contenu = lire(`src/assets/data/${fichier}`);
    mutate(contenu);
    writeFileSync(join(dir, fichier), JSON.stringify(contenu, null, 2));
    return run('node', ['scripts/validate-data.ts', dir], 60_000);
  } finally {
    supprimerDossierDonnees(dir);
  }
}

test('US 125 critère 4 : given le contenu réel, when on lit les espèces, then chacune a son genre et ses préférences de lumière', () => {
  const attendu = {
    BRO: ['m', 0.5, 0.8, 1, 'chasse mieux quand la lumière est faible'],
    SAN: ['m', 0.1, 0.5, 1, 'chasse surtout quand il fait sombre'],
    PER: ['f', 1, 0.7, 0.3, 'chasse à vue'],
    BBG: ['m', 0.4, 0.8, 1, 'chasse plus volontiers quand la lumière est douce'],
    CHE: ['m', 0.5, 0.9, 1, 'monte plus volontiers quand la lumière est douce'],
    ASP: ['m', 0.4, 0.8, 1, 'chasse surtout quand la lumière est douce'],
    SIL: ['m', 0.2, 0.6, 1, 'est plus actif quand la lumière est faible'],
  };
  const especes = lire('src/assets/data/species.json');

  for (const [code, [genre, forte, moyenne, faible, habitude]] of Object.entries(attendu)) {
    const e = especes.find((x) => x.code === code);
    assert.equal(e.genre, genre, `${code} : genre`);
    assert.deepEqual(e.lumiere, { points: { forte, moyenne, faible }, habitude }, `${code} : lumiere`);
    assert.equal(e.dateVerif, '2026-12-29', `${code} : dateVerif`);
  }
});

test('US 125 critère 2 : given moment-ideal.json, when on le lit, then il porte les poids, les seuils, ses sources et sa date de vérification', () => {
  const r = lire('src/assets/data/moment-ideal.json');
  const { sources, dateVerif, ...reglages } = r;

  assert.deepEqual(reglages, {
    poids: { lumiere: 3, vent: 1, pression: 1 },
    vent: { modereMinKmh: 10, modereMaxKmh: 20, fortKmh: 30, points: { modere: 1, neutre: 0.5, fort: 0.2 } },
    pression: { points: { baisse: 1, stable: 0.5, hausse: 0.2 } },
    temperature: { facteurs: { active: 1, ralentie: 0.85, quasiNulle: 0.3, tropChaude: 0.85 } },
    lumiere: { faibleMinutes: 120, moyenneMinutes: 180 },
    niveaux: { bon: 0.75, moyen: 0.5 },
  });
  assert.ok(Array.isArray(sources) && sources.length > 0 && sources.every((s) => typeof s === 'string' && s.trim()), 'sources vides');
  assert.equal(dateVerif, '2026-12-29');
});

for (const [cas, mutate] of [
  ['sans source', (r) => (r.sources = [])],
  ['sans le champ vent', (r) => delete r.vent],
  ['avec un champ inconnu', (r) => (r.inconnu = 1)],
  ['avec un poids qui n’est pas un nombre', (r) => (r.poids.vent = 'fort')],
]) {
  test(`US 125 critère 2 : given un moment-ideal.json ${cas}, when on lance validate-data, then il est refusé`, () => {
    const r = valider('moment-ideal.json', mutate);

    assert.notEqual(r.status, 0, 'la validation aurait dû échouer');
    assert.match(r.output, /moment-ideal\.json/);
  });
}

test('US 125 critère 4 : given des préférences de lumière valides puis hors de 0 à 1, when on valide, then seules les premières passent', () => {
  const valide = valider('species.json', () => undefined);
  assert.equal(valide.status, 0, valide.output);
  assert.ok(lire('src/assets/data/species.json')[0].lumiere, 'species.json n’a pas de préférences de lumière');

  const invalide = valider('species.json', (especes) => (especes[0].lumiere.points.forte = 2));
  assert.notEqual(invalide.status, 0, 'la validation aurait dû échouer');
  assert.match(invalide.output, /lumiere/);
});
