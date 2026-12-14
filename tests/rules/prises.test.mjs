// US 68 (US 331) : règles d'accès des prises (PLAN §7) : Firestore users/{uid}/prises et Storage users/{uid}/prises/**.
// Lancer avec : npm run test:rules (les émulateurs Firestore et Storage sont démarrés par firebase emulators:exec).
import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc } from 'firebase/firestore';
import { ref, uploadBytes, getBytes, deleteObject } from 'firebase/storage';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { ROOT } from '../helpers/run.mjs';

const PROJECT_ID = 'demo-leurio';
const FIRESTORE_RULES = join(ROOT, 'firestore.rules');
const STORAGE_RULES = join(ROOT, 'storage.rules');

let env;

before(async () => {
  assert.ok(existsSync(FIRESTORE_RULES) && existsSync(STORAGE_RULES), 'firestore.rules ou storage.rules est absent');
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST, 'FIRESTORE_EMULATOR_HOST absent : lancer via npm run test:rules');
  assert.ok(process.env.FIREBASE_STORAGE_EMULATOR_HOST, 'FIREBASE_STORAGE_EMULATOR_HOST absent : lancer via npm run test:rules');
  env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: readFileSync(FIRESTORE_RULES, 'utf8') },
    storage: { rules: readFileSync(STORAGE_RULES, 'utf8') },
  });
});

beforeEach(async () => {
  await env?.clearFirestore();
  await env?.clearStorage();
});
after(async () => { await env?.cleanup(); });

const A = 'alice';
const B = 'bob';
const db = (uid) => (uid ? env.authenticatedContext(uid).firestore() : env.unauthenticatedContext().firestore());
const store = (uid) => (uid ? env.authenticatedContext(uid).storage() : env.unauthenticatedContext().storage());
const octets = () => new Uint8Array([1, 2, 3, 4]);

const prise = {
  espece: 'SAN', tailleCm: 52, lureId: 'l1', typeId: 'shad', date: 1700000000000, lieu: 'Pont de Cé', lat: 47.43, lng: -0.52,
  conditions: { tempEau: 11.5, sourceTempEau: 'capteur', pression: 1018, nuages: 80, vent: 12, lune: 'Premier croissant' },
  createdAt: 1700000000000,
};
const priseSansConditions = { ...prise, conditions: null };
const seedPrise = (uid, id = 'p1', data = prise) => env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), 'users', uid, 'prises', id), data); });
const seedPhoto = (chemin) => env.withSecurityRulesDisabled(async (ctx) => { await uploadBytes(ref(ctx.storage(), chemin), octets()); });
const photoDeA = `users/${A}/prises/p1.jpg`;

test("critère 5 : given un utilisateur d'uid A, when il écrit, lit, liste et supprime users/A/prises/p1, then toutes les opérations sont acceptées", async () => {
  const d = db(A);
  const r = doc(d, 'users', A, 'prises', 'p1');
  await assertSucceeds(setDoc(r, prise));
  await assertSucceeds(getDoc(r));
  await assertSucceeds(getDocs(collection(d, 'users', A, 'prises')));
  await assertSucceeds(setDoc(r, { ...prise, tailleCm: 55 }));
  await assertSucceeds(deleteDoc(r));
});

test("critère 5 : given un utilisateur d'uid A, when il écrit une prise dont conditions vaut null, then l'écriture est acceptée", async () => {
  await assertSucceeds(setDoc(doc(db(A), 'users', A, 'prises', 'p2'), priseSansConditions));
});

test("critère 5 : given la prise p1 de A, when un utilisateur d'uid B la lit, la liste, l'écrit, la modifie ou la supprime, then chaque opération est refusée", async () => {
  await seedPrise(A);
  const d = db(B);
  const r = doc(d, 'users', A, 'prises', 'p1');
  await assertFails(getDoc(r));
  await assertFails(getDocs(collection(d, 'users', A, 'prises')));
  await assertFails(setDoc(r, prise));
  await assertFails(setDoc(doc(d, 'users', A, 'prises', 'nouvelle'), prise));
  await assertFails(updateDoc(r, { tailleCm: 99 }));
  await assertFails(deleteDoc(r));
});

test("critère 5 : given la prise p1 de A, when un visiteur non connecté la lit, la liste ou l'écrit, then chaque opération est refusée", async () => {
  await seedPrise(A);
  const d = db(null);
  const r = doc(d, 'users', A, 'prises', 'p1');
  await assertFails(getDoc(r));
  await assertFails(getDocs(collection(d, 'users', A, 'prises')));
  await assertFails(setDoc(r, prise));
  await assertFails(deleteDoc(r));
});

test("critère 5 : given un utilisateur d'uid A, when il écrit dans prises de B, then l'écriture est refusée", async () => {
  await assertFails(setDoc(doc(db(A), 'users', B, 'prises', 'p1'), prise));
});

test("critère 5 : given un utilisateur d'uid A, when il envoie puis lit et supprime une photo dans users/A/prises, then les opérations sont acceptées (Storage)", async () => {
  const r = ref(store(A), photoDeA);
  await assertSucceeds(uploadBytes(r, octets()));
  await assertSucceeds(getBytes(r));
  await assertSucceeds(deleteObject(r));
});

test("critère 5 : given la photo de prise de A, when un utilisateur d'uid B la lit, l'écrase ou la supprime, then chaque opération est refusée (Storage)", async () => {
  await seedPhoto(photoDeA);
  const r = ref(store(B), photoDeA);
  await assertFails(getBytes(r));
  await assertFails(uploadBytes(r, octets()));
  await assertFails(deleteObject(r));
  await assertFails(uploadBytes(ref(store(B), `users/${A}/prises/autre.jpg`), octets()));
});

test("critère 5 : given la photo de prise de A, when un visiteur non connecté la lit ou en envoie une, then chaque opération est refusée (Storage)", async () => {
  await seedPhoto(photoDeA);
  const r = ref(store(null), photoDeA);
  await assertFails(getBytes(r));
  await assertFails(uploadBytes(r, octets()));
});
