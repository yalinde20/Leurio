// US 297 : les étapes du geste et la trajectoire sont du contenu de techniques.json, validé par son schéma
// (PLAN §3, §7, §9 ; règle plan.md « Contenu » : rien en dur dans le code). Maquette : docs/maquettes/us-297-le-combo-detail-du-conseil.html.
// Contrat imposé aux tests (le développeur reste libre du dossier des SVG) :
//  - chaque technique porte `etapes` : tableau non vide d'objets { titre, detail }, deux textes non vides, dans l'ordre du geste ;
//  - chaque technique porte `trajectoire` : chemin du SVG de son tracé, relatif à `src/assets/` (ex. « trajectoires/tiree-relachee.svg »),
//    comme `pictogramme` des familles (US 293) ; `validate-data` le résout depuis le dossier parent du dossier de données ;
//  - `validate-data` échoue en nommant la technique quand les étapes manquent, sont vides ou mal formées, ou quand le tracé manque.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ROOT, run } from '../helpers/run.mjs';
import { creerDossierDonnees, supprimerDossierDonnees } from '../helpers/dossier-donnees.mjs';

const ASSETS = join(ROOT, 'src/assets');
const lire = (f) => JSON.parse(readFileSync(join(ROOT, f), 'utf8'));
const techniques = () => lire('src/assets/data/techniques.json');
const texte = (v) => typeof v === 'string' && v.trim().length > 0;

/** Les étapes d'exemple de la maquette validée : celles de la tirée-relâchée. */
const ETAPES_TIREE_RELACHEE = [
  { titre: 'Lance', detail: 'Envoie le shad vers le large, au-delà du poste que tu vises.' },
  { titre: 'Laisse couler', detail: "Garde le fil tendu jusqu'à ce que le leurre touche le fond." },
  { titre: 'Tire', detail: "Lève la canne d'un coup souple pour décoller le leurre." },
  { titre: 'Relâche', detail: 'Redescends la canne en reprenant le mou, puis recommence.' },
];

/** Copie du contenu réel (et des SVG qu'il référence) dans un dossier temporaire, techniques modifiées par `mutate`, puis validate-data. */
function valider(mutate = () => {}) {
  const dir = creerDossierDonnees(`geste-etapes-${process.pid}-`);
  try {
    const racine = dirname(dirname(dir));
    const src = join(ASSETS, 'data');
    for (const f of readdirSync(src)) if (f.endsWith('.json')) cpSync(join(src, f), join(dir, f));
    const liste = techniques();
    for (const t of liste) {
      if (typeof t.trajectoire === 'string' && existsSync(join(ASSETS, t.trajectoire))) {
        mkdirSync(dirname(join(racine, 'assets', t.trajectoire)), { recursive: true });
        cpSync(join(ASSETS, t.trajectoire), join(racine, 'assets', t.trajectoire));
      }
    }
    mutate(liste, racine);
    writeFileSync(join(dir, 'techniques.json'), JSON.stringify(liste, null, 2));
    return run('node', ['scripts/validate-data.ts', dir], 60_000);
  } finally {
    supprimerDossierDonnees(dir);
  }
}

const preconditionEtapes = () =>
  assert.ok(
    techniques().every((t) => Array.isArray(t.etapes) && t.etapes.length > 0),
    'précondition : le contenu réel donne des étapes à chaque technique',
  );
const preconditionTrajectoires = () =>
  assert.ok(
    techniques().every((t) => texte(t.trajectoire)),
    'précondition : le contenu réel donne une trajectoire à chaque technique',
  );
const parId = (liste, id) => liste.find((t) => t.id === id);

// ---------- critère 2 : le contenu réel ----------

test('US 297 critère 2 : given le contenu réel, when on lit chaque technique, then elle a au moins une étape { titre, detail } faite de deux textes non vides', () => {
  const liste = techniques();
  assert.equal(liste.length, 8, `8 techniques attendues, ${liste.length} trouvée(s)`);
  for (const t of liste) {
    assert.ok(Array.isArray(t.etapes) && t.etapes.length >= 1, `${t.id} : étapes du geste manquantes (champ « etapes »)`);
    t.etapes.forEach((e, i) => {
      assert.ok(texte(e.titre), `${t.id} : étape ${i + 1} sans titre`);
      assert.ok(texte(e.detail), `${t.id} : étape ${i + 1} sans detail`);
      assert.deepEqual(Object.keys(e).sort(), ['detail', 'titre'], `${t.id} : étape ${i + 1} ne porte que titre et detail`);
    });
  }
});

test('US 297 critère 2 : given la tirée-relâchée du contenu, when on lit ses étapes, then ce sont, dans l\'ordre, celles de la maquette validée : Lance, Laisse couler, Tire, Relâche', () => {
  const t = parId(techniques(), 'tiree-relachee');
  assert.ok(t, 'tiree-relachee est dans le contenu');
  assert.deepEqual(t.etapes, ETAPES_TIREE_RELACHEE);
});

test('US 297 critère 2 : given le contenu réel, when on lit chaque technique, then elle nomme sa trajectoire : un SVG qui existe dans les assets', () => {
  for (const t of techniques()) {
    assert.ok(texte(t.trajectoire) && t.trajectoire.endsWith('.svg'), `${t.id} : champ « trajectoire » (chemin .svg relatif à assets/) manquant`);
    const chemin = join(ASSETS, t.trajectoire);
    assert.ok(existsSync(chemin), `${t.id} : ${t.trajectoire} est absent de src/assets`);
    assert.match(readFileSync(chemin, 'utf8'), /<svg[\s>]/, `${t.id} : ${t.trajectoire} n'est pas un SVG`);
  }
});

// ---------- critère 3 : le schéma et la validation ----------

test('US 297 critère 3 : given le schéma des techniques, when on le lit, then il exige des étapes { titre, detail } non vides et une trajectoire', () => {
  const s = lire('schemas/techniques.schema.json').items;
  for (const champ of ['etapes', 'trajectoire']) assert.ok(s.required.includes(champ), `${champ} doit être requis par le schéma`);
  const etapes = s.properties.etapes;
  assert.equal(etapes?.type, 'array', 'etapes est un tableau');
  assert.ok(etapes.minItems >= 1, 'etapes ne peut pas être vide (minItems >= 1)');
  assert.deepEqual([...etapes.items.required].sort(), ['detail', 'titre'], 'chaque étape exige titre et detail');
  assert.equal(etapes.items.additionalProperties, false, "une étape n'a pas d'autre champ");
  for (const champ of ['titre', 'detail']) {
    assert.equal(etapes.items.properties[champ].type, 'string');
    assert.ok(etapes.items.properties[champ].minLength >= 1, `${champ} ne peut pas être vide`);
  }
  assert.equal(s.properties.trajectoire?.type, 'string', 'trajectoire est un chemin');
});

test('US 297 critère 3 : given une technique sans étapes, when on lance la validation du contenu, then la validation échoue en nommant la technique', () => {
  preconditionEtapes();
  const r = valider((liste) => delete parId(liste, 'verticale').etapes);
  assert.notEqual(r.status, 0, `la validation aurait dû échouer :\n${r.output}`);
  assert.match(r.output, /techniques\.json/, r.output);
  assert.match(r.output, /verticale/, r.output);
  assert.match(r.output, /etapes/, r.output);
});

test('US 297 critère 3 : given une technique dont la liste d\'étapes est vide, when on lance la validation du contenu, then la validation échoue en nommant la technique', () => {
  preconditionEtapes();
  const r = valider((liste) => (parId(liste, 'gratte').etapes = []));
  assert.notEqual(r.status, 0, `la validation aurait dû échouer :\n${r.output}`);
  assert.match(r.output, /gratte/, r.output);
  assert.match(r.output, /etapes/, r.output);
});

for (const [cas, mutation, champ] of [
  ['sans titre', (e) => delete e.titre, 'titre'],
  ['avec un titre vide', (e) => (e.titre = ''), 'titre'],
  ['sans detail', (e) => delete e.detail, 'detail'],
  ['avec un detail vide', (e) => (e.detail = ''), 'detail'],
]) {
  test(`US 297 critère 3 : given une étape ${cas}, when on lance la validation du contenu, then la validation échoue en nommant la technique et ${champ}`, () => {
    preconditionEtapes();
    const r = valider((liste) => mutation(parId(liste, 'twitching').etapes[0]));
    assert.notEqual(r.status, 0, `la validation aurait dû échouer :\n${r.output}`);
    assert.match(r.output, /twitching/, r.output);
    assert.match(r.output, new RegExp(champ), r.output);
  });
}

test('US 297 critère 2 : given une technique sans trajectoire, when on lance la validation du contenu, then la validation échoue en nommant la technique', () => {
  preconditionTrajectoires();
  const r = valider((liste) => delete parId(liste, 'lineaire').trajectoire);
  assert.notEqual(r.status, 0, `la validation aurait dû échouer :\n${r.output}`);
  assert.match(r.output, /lineaire/, r.output);
  assert.match(r.output, /trajectoire/, r.output);
});

test('US 297 critère 2 : given une trajectoire dont le fichier est absent, when on lance la validation du contenu, then la validation échoue en nommant la technique et le fichier', () => {
  preconditionTrajectoires();
  const r = valider((liste) => (parId(liste, 'drop-shot').trajectoire = 'trajectoires/inexistant-us297.svg'));
  assert.notEqual(r.status, 0, `la validation aurait dû échouer :\n${r.output}`);
  assert.match(r.output, /drop-shot/, r.output);
  assert.match(r.output, /inexistant-us297\.svg/, r.output);
});

test('US 297 critère 2 : given une trajectoire qui est un dossier ou un fichier sans <svg, when on lance la validation du contenu, then la validation échoue en nommant la technique et le fichier', () => {
  preconditionTrajectoires();
  for (const [id, fichier, ecrire] of [
    ['verticale', 'trajectoires/dossier-us297.svg', (chemin) => mkdirSync(chemin, { recursive: true })],
    ['gratte', 'trajectoires/texte-us297.svg', (chemin) => (mkdirSync(dirname(chemin), { recursive: true }), writeFileSync(chemin, 'pas un dessin'))],
  ]) {
    const r = valider((liste, racine) => {
      parId(liste, id).trajectoire = fichier;
      ecrire(join(racine, 'assets', fichier));
    });
    assert.notEqual(r.status, 0, `la validation aurait dû échouer :\n${r.output}`);
    assert.match(r.output, new RegExp(`${id}.*${fichier.replace('.', '\\.')}.*SVG`, 'is'), r.output);
  }
});

test('US 297 critère 3 : given le contenu réel avec ses étapes et ses trajectoires, when on lance la validation du contenu, then elle réussit', () => {
  preconditionEtapes();
  preconditionTrajectoires();
  const r = valider();
  assert.equal(r.status, 0, r.output);
  assert.ok(statSync(join(ASSETS, techniques()[0].trajectoire)).isFile());
});
