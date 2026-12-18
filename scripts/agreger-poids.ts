// Agrégation des poids du moteur (US 71, PLAN §4, §8) : lit les collections anonymes `feedback` et `prisesAnonymes`
// de Firestore, recalcule les poids des facteurs qui ont assez de retours, vérifie le résultat avec
// schemas/engine-weights.schema.json et écrit public/poids-publies.json (publié sur Hosting, lu par l'app).
// Usage : node scripts/agreger-poids.ts   (identifiants : GOOGLE_APPLICATION_CREDENTIALS, projet : FIREBASE_PROJECT_ID)
// Code de sortie : 0 si le fichier est écrit, 1 sinon. Syntaxe TypeScript effaçable seulement (Node l'exécute directement).
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Ajv } from 'ajv';
import { recalculerPoids, retourDepuisFeedback, retourDepuisPriseAnonyme } from '../src/app/core/engine/poids-publies.ts';
import type { PoidsStructure, Retour } from '../src/app/core/engine/poids-publies.ts';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');

export interface EntreeAgregation {
  feedback: unknown[];
  prisesAnonymes: unknown[];
  embarques: PoidsStructure;
}

/** Les poids à publier : embarqués, avec les facteurs recalculés par les retours anonymes (documents mal formés ignorés). */
export function agreger({ feedback, prisesAnonymes, embarques }: EntreeAgregation): PoidsStructure {
  const retours = [
    ...feedback.map((d) => retourDepuisFeedback(d, embarques.seuilPression)),
    ...prisesAnonymes.map((d) => retourDepuisPriseAnonyme(d, embarques.seuilPression)),
  ].filter((r): r is Retour => r !== null);
  return recalculerPoids(embarques, retours);
}

/** Les documents des collections anonymes, lus avec les identifiants par défaut (compte de service). */
async function lireFirestore(collections: string[]): Promise<unknown[][]> {
  const { applicationDefault, initializeApp } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  const projectId = process.env['FIREBASE_PROJECT_ID']?.trim() || undefined;
  const base = getFirestore(initializeApp({ credential: applicationDefault(), projectId }));
  return Promise.all(collections.map(async (nom) => (await base.collection(nom).get()).docs.map((doc) => doc.data())));
}

async function principal(): Promise<void> {
  const embarques = JSON.parse(readFileSync(join(racine, 'src/assets/data/engine-weights.json'), 'utf8')) as PoidsStructure;
  const schema = JSON.parse(readFileSync(join(racine, 'schemas/engine-weights.schema.json'), 'utf8'));
  const [feedback = [], prisesAnonymes = []] = await lireFirestore(['feedback', 'prisesAnonymes']);
  const poids = agreger({ feedback, prisesAnonymes, embarques });
  const ajv = new Ajv({ allErrors: true });
  if (!ajv.validate(schema, poids)) {
    console.error(`Poids invalides, rien n'est publié : ${ajv.errorsText()}`);
    process.exit(1);
  }
  writeFileSync(join(racine, 'public/poids-publies.json'), `${JSON.stringify(poids, null, 2)}\n`);
  console.log(`public/poids-publies.json écrit (${feedback.length} avis, ${prisesAnonymes.length} prises anonymes).`);
}

if (import.meta.main) {
  principal().catch((erreur: unknown) => {
    console.error(`Agrégation impossible : ${erreur instanceof Error ? erreur.message : String(erreur)}`);
    process.exit(1);
  });
}
