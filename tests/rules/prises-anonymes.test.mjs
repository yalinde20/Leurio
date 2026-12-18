// US 70 (US 333) : règles d'accès Firestore de `prisesAnonymes` (PLAN §7) : création seule, sans uid ni coordonnées exactes,
// lecture, modification et suppression refusées à tout client. `feedback` : mêmes garanties (déjà couvert par firestore.test.mjs, rappelé ici).
// Lancer avec : npm run test:rules (l'émulateur est démarré par firebase emulators:exec).
import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { doc, getDoc, getDocs, collection, setDoc, addDoc, updateDoc, deleteDoc } from 'firebase/firestore';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { ROOT } from '../helpers/run.mjs';

const PROJECT_ID = 'demo-leurio';
const RULES = join(ROOT, 'firestore.rules');

let env;

before(async () => {
  assert.ok(existsSync(RULES), 'firestore.rules est absent');
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST, 'FIRESTORE_EMULATOR_HOST absent : lancer via npm run test:rules');
  env = await initializeTestEnvironment({ projectId: PROJECT_ID, firestore: { rules: readFileSync(RULES, 'utf8') } });
});
beforeEach(async () => { await env?.clearFirestore(); });
after(async () => { await env?.cleanup(); });

const A = 'alice';
const B = 'bob';
const db = (uid) => (uid ? env.authenticatedContext(uid).firestore() : env.unauthenticatedContext().firestore());

const conditions = { tempEau: 12, vent: 12, pression: 1018, nuages: 80, lune: 'Premier croissant', departement: '49' };
const prise = { espece: 'SAN', tailleCm: 52, typeId: 'shad', conditions, date: '2026-11-09' };
const feedback = { conseilId: 'shad:tiree', typeId: 'shad', techniqueId: 'tiree', utile: true, conditions: { tempEau: 12, vent: 14 }, date: '2026-11-09T12:00:00.000Z' };

test('critère 4 : given un utilisateur connecté, when il crée prisesAnonymes/p avec espece, tailleCm, typeId, conditions arrondies et date, then la création est acceptée', async () => {
  await assertSucceeds(setDoc(doc(db(A), 'prisesAnonymes', 'p'), prise));
});

test('critère 4 : given un utilisateur connecté, when il crée une prise anonyme sans typeId, then la création est acceptée', async () => {
  const { typeId: _t, ...sansType } = prise;
  await assertSucceeds(setDoc(doc(db(A), 'prisesAnonymes', 'p'), sansType));
});

test('critère 4 : given un utilisateur connecté, when il crée une prise anonyme dont conditions vaut null, then la création est acceptée', async () => {
  await assertSucceeds(setDoc(doc(db(A), 'prisesAnonymes', 'p'), { ...prise, conditions: null }));
});

test('critère 4 : given un utilisateur connecté, when il crée une prise anonyme avec un champ uid, then la création est refusée', async () => {
  await assertFails(setDoc(doc(db(A), 'prisesAnonymes', 'p'), { ...prise, uid: A }));
});

for (const champ of ['lat', 'lng', 'latitude', 'longitude', 'lieu', 'photoUrl', 'spotId', 'lureId', 'createdAt']) {
  test(`critère 4 : given un utilisateur connecté, when il crée une prise anonyme avec le champ ${champ} à la racine, then la création est refusée`, async () => {
    await assertFails(setDoc(doc(db(A), 'prisesAnonymes', 'p'), { ...prise, [champ]: 47.2181 }));
  });
}

for (const champ of ['uid', 'lat', 'lng', 'latitude', 'longitude']) {
  test(`critère 4 : given un utilisateur connecté, when il crée une prise anonyme avec le champ ${champ} dans conditions, then la création est refusée`, async () => {
    await assertFails(setDoc(doc(db(A), 'prisesAnonymes', 'p'), { ...prise, conditions: { ...conditions, [champ]: 47.2181 } }));
  });
}

test('critère 4 : given un utilisateur connecté, when il crée une prise anonyme à laquelle manque espece ou tailleCm ou date, then la création est refusée', async () => {
  for (const champ of ['espece', 'tailleCm', 'date']) {
    const { [champ]: _omis, ...incomplet } = prise;
    await assertFails(setDoc(doc(db(A), 'prisesAnonymes', `sans-${champ}`), incomplet));
  }
});

test('critère 4 : given un utilisateur connecté, when il crée une prise anonyme avec des types faux (tailleCm texte, espece nombre), then la création est refusée', async () => {
  await assertFails(setDoc(doc(db(A), 'prisesAnonymes', 'p1'), { ...prise, tailleCm: '52' }));
  await assertFails(setDoc(doc(db(A), 'prisesAnonymes', 'p2'), { ...prise, espece: 12 }));
});

test('critère 4 : given un visiteur non connecté, when il crée une prise anonyme, then la création est refusée', async () => {
  await assertFails(setDoc(doc(db(null), 'prisesAnonymes', 'p'), prise));
});

test('critère 4 : given une prise anonyme existante, when un utilisateur connecté la lit, la modifie ou la supprime, then chaque opération est refusée', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), 'prisesAnonymes', 'p'), prise); });
  for (const uid of [A, B]) {
    const ref = doc(db(uid), 'prisesAnonymes', 'p');
    await assertFails(getDoc(ref));
    await assertFails(setDoc(ref, { ...prise, tailleCm: 99 }));
    await assertFails(updateDoc(ref, { tailleCm: 99 }));
    await assertFails(deleteDoc(ref));
  }
});

test('critère 4 : given des prises anonymes existantes, when un utilisateur connecté liste la collection, then la lecture est refusée', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), 'prisesAnonymes', 'p'), prise); });
  await assertFails(getDocs(collection(db(A), 'prisesAnonymes')));
  await assertFails(getDocs(collection(db(null), 'prisesAnonymes')));
});

test('critère 4 : given un utilisateur connecté, when il ajoute une prise anonyme avec un identifiant automatique, then la création est acceptée', async () => {
  await assertSucceeds(addDoc(collection(db(A), 'prisesAnonymes'), prise));
});

test('critère 4 : given un feedback existant, when un client le lit, le liste, le modifie ou le supprime, then chaque opération est refusée', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), 'feedback', 'f'), feedback); });
  for (const uid of [A, null]) {
    const ref = doc(db(uid), 'feedback', 'f');
    await assertFails(getDoc(ref));
    await assertFails(getDocs(collection(db(uid), 'feedback')));
    await assertFails(updateDoc(ref, { utile: false }));
    await assertFails(deleteDoc(ref));
  }
});
