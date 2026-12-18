// US 71 : un redéploiement (deploy.yml) ne doit pas faire disparaître les poids publiés.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, run } from '../helpers/run.mjs';

const SCRIPT = join(ROOT, 'scripts/reprendre-poids-publies.mjs');

async function avecServeur(reponse, essai) {
  const serveur = createServer((_req, res) => {
    res.statusCode = reponse.statut;
    res.end(reponse.corps);
  });
  await new Promise((r) => serveur.listen(0, '127.0.0.1', r));
  const dossier = mkdtempSync(join(tmpdir(), 'poids-'));
  try {
    await essai(`http://127.0.0.1:${serveur.address().port}/poids-publies.json`, join(dossier, 'public', 'poids-publies.json'));
  } finally {
    serveur.close();
    rmSync(dossier, { recursive: true, force: true });
  }
}

test('given un fichier publié valide, when on le reprend, then il est écrit dans la destination', async () => {
  const { reprendrePoidsPublies } = await import(pathToFileURL(SCRIPT).href);
  await avecServeur({ statut: 200, corps: '{"temperature":4}' }, async (url, destination) => {
    assert.equal(await reprendrePoidsPublies({ url, destination }), true);
    assert.equal(readFileSync(destination, 'utf8'), '{"temperature":4}');
  });
});

test('given un contenu qui n\'est pas du JSON, when on le reprend, then rien n\'est écrit', async () => {
  const { reprendrePoidsPublies } = await import(pathToFileURL(SCRIPT).href);
  await avecServeur({ statut: 200, corps: '<html>pas du json' }, async (url, destination) => {
    assert.equal(await reprendrePoidsPublies({ url, destination }), false);
    assert.equal(existsSync(destination), false);
  });
});

test('given un fichier absent (404), when on le reprend, then rien n\'est écrit et rien ne lève', async () => {
  const { reprendrePoidsPublies } = await import(pathToFileURL(SCRIPT).href);
  await avecServeur({ statut: 404, corps: '{"temperature":4}' }, async (url, destination) => {
    assert.equal(await reprendrePoidsPublies({ url, destination }), false);
    assert.equal(existsSync(destination), false);
  });
});

test('given un site injoignable, when on lance le script, then il sort avec le code 0 sans rien écrire', () => {
  const r = run('node', [SCRIPT, 'http://127.0.0.1:1/poids-publies.json', join(tmpdir(), 'jamais-ecrit', 'p.json')]);
  assert.equal(r.status, 0, r.output);
  assert.equal(existsSync(join(tmpdir(), 'jamais-ecrit', 'p.json')), false);
});

test('given deploy.yml, when on lit ses étapes, then la reprise précède le build de production et cible le site publié', () => {
  const yml = readFileSync(join(ROOT, '.github/workflows/deploy.yml'), 'utf8');
  const reprise = yml.indexOf('scripts/reprendre-poids-publies.mjs');
  assert.ok(reprise > 0, 'deploy.yml doit lancer scripts/reprendre-poids-publies.mjs');
  assert.ok(reprise < yml.indexOf('npm run build'), 'la reprise doit précéder le build');
  assert.match(yml, /https:\/\/\$\{FIREBASE_PROJECT_ID\}\.web\.app\/poids-publies\.json/);
});
