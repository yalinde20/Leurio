// Valide la structure des fichiers de contenu (PLAN §9) avec les schémas de `schemas/`, puis
// leurs références croisées (codes d'espèce, animations, types de leurre cités) et les doublons.
// Usage : node scripts/validate-data.ts [dossier]   (par défaut : src/assets/data)
// Code de sortie : 0 si tout est conforme, 1 sinon. Syntaxe TypeScript effaçable seulement
// (Node la exécute directement, sans compilation).
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Ajv } from 'ajv';
import addFormats from 'ajv-formats';
import type { ErrorObject } from 'ajv';

interface Fichier {
  nom: string;
  /** Nom de l'élément d'une liste dans les messages (« espèce », « animation »…). */
  element?: string;
  /** Champs qui identifient un élément, par ordre de préférence. */
  identifiants?: string[];
  /** Fichier validé s'il est présent dans le dossier, sans être exigé (jeux de données partiels). */
  facultatif?: boolean;
}

const FICHIERS: Fichier[] = [
  { nom: 'species', element: 'espèce', identifiants: ['code', 'nom'] },
  { nom: 'lure-types', element: 'type de leurre', identifiants: ['id', 'nom'] },
  { nom: 'lure-families', element: 'famille de leurres', identifiants: ['id', 'nom'] },
  { nom: 'techniques', element: 'animation', identifiants: ['id', 'nom'] },
  { nom: 'starter-kit', element: 'kit de départ', identifiants: ['typeId'] },
  { nom: 'federations', element: 'fédération', identifiants: ['departement', 'nom'] },
  { nom: 'couleurs', element: 'couleur', identifiants: ['id', 'nom'] },
  { nom: 'engine-weights' },
  { nom: 'departements', facultatif: true },
  { nom: 'moment-ideal', facultatif: true },
];

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const dossier = resolve(process.argv[2] ?? join(racine, 'src/assets/data'));

const ajv = new Ajv({ allErrors: true });
addFormats(ajv);

/** « /0/videos/1/provider » -> ['0', 'videos', '1', 'provider'] */
const segments = (chemin: string): string[] => chemin.split('/').slice(1).map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'));

/** « videos[1].provider » */
const nommer = (parts: string[]): string =>
  parts.reduce((acc, p) => (/^\d+$/.test(p) ? `${acc}[${p}]` : acc ? `${acc}.${p}` : p), '');

function decrire(e: ErrorObject): string {
  const parts = segments(e.instancePath);
  if (e.keyword === 'required') return `champ manquant « ${nommer([...parts, String(e.params['missingProperty'])])} »`;
  if (e.keyword === 'additionalProperties') return `champ inconnu « ${nommer([...parts, String(e.params['additionalProperty'])])} »`;
  const champ = nommer(parts);
  const attendu = e.keyword === 'enum' ? ` (valeurs permises : ${(e.params['allowedValues'] as unknown[]).join(', ')})` : '';
  return `champ « ${champ || 'contenu'} » invalide : ${e.message ?? 'non conforme'}${attendu}`;
}

function valider(fichier: Fichier): string[] {
  const nomFichier = `${fichier.nom}.json`;
  const chemin = join(dossier, nomFichier);
  if (!existsSync(chemin)) return fichier.facultatif ? [] : [`${nomFichier} : fichier absent (${chemin})`];
  let donnees: unknown;
  try {
    donnees = JSON.parse(readFileSync(chemin, 'utf8'));
  } catch (erreur) {
    return [`${nomFichier} : JSON invalide (${(erreur as Error).message})`];
  }
  const schema = JSON.parse(readFileSync(join(racine, 'schemas', `${fichier.nom}.schema.json`), 'utf8'));
  const verifier = ajv.compile(schema);
  if (verifier(donnees)) return [];
  const messages = (verifier.errors ?? [])
    // « if » n'ajoute que du bruit : l'erreur utile est celle de la branche « then ».
    .filter((e) => e.keyword !== 'if')
    .map((e) => {
      const [indice] = segments(e.instancePath);
      let lieu = nomFichier;
      if (fichier.element && indice !== undefined && Array.isArray(donnees)) {
        const entree = donnees[Number(indice)] as Record<string, unknown> | undefined;
        const cle = fichier.identifiants?.map((c) => entree?.[c]).find((v) => typeof v === 'string' && v !== '');
        lieu += `, ${fichier.element} ${cle ?? `n° ${Number(indice) + 1}`}`;
      }
      return `${lieu} : ${decrire(e)}`;
    });
  return [...new Set(messages)];
}

type Entrees = Record<string, unknown>[];

/** Doublons d'un champ : « species.json : doublon « SAN » (code présent 2 fois) ». */
function doublons(nomFichier: string, entrees: Entrees, champ: string): string[] {
  const compte = new Map<string, number>();
  for (const e of entrees) {
    const valeur = e[champ];
    if (typeof valeur === 'string') compte.set(valeur, (compte.get(valeur) ?? 0) + 1);
  }
  return [...compte]
    .filter(([, n]) => n > 1)
    .map(([valeur, n]) => `${nomFichier} : doublon « ${valeur} » (${champ} présent ${n} fois)`);
}

/** Le SVG qu'un champ de contenu désigne (chemin relatif à la racine des assets) : il existe, c'est un fichier et il contient `<svg`. */
function verifierSvg(lieu: string, champ: string, fichier: string): string[] {
  const chemin = join(dirname(dossier), fichier);
  if (!existsSync(chemin)) return [`${lieu} : ${champ} « ${fichier} » absent des assets`];
  if (!statSync(chemin).isFile() || !/<svg[\s>]/.test(readFileSync(chemin, 'utf8')))
    return [`${lieu} : ${champ} « ${fichier} » n'est pas un fichier SVG (il doit contenir <svg)`];
  return [];
}

/** Références croisées et doublons ; les entrées doivent déjà être conformes aux schémas. */
function verifierReferences(contenu: Record<string, Entrees>): string[] {
  const codes = (nom: string, champ: string): Set<unknown> => new Set((contenu[nom] ?? []).map((e) => e[champ]));
  const especes = codes('species', 'code');
  const animations = codes('techniques', 'id');
  const types = codes('lure-types', 'id');
  const familles = codes('lure-families', 'id');
  const messages = [
    ...doublons('species.json', contenu['species'] ?? [], 'code'),
    ...doublons('lure-types.json', contenu['lure-types'] ?? [], 'id'),
    ...doublons('lure-families.json', contenu['lure-families'] ?? [], 'id'),
    ...doublons('techniques.json', contenu['techniques'] ?? [], 'id'),
    ...doublons('couleurs.json', contenu['couleurs'] ?? [], 'id'),
    ...doublons(
      'departements.json',
      (contenu['departements'] as unknown as { departements?: Entrees } | undefined)?.departements ?? [],
      'code',
    ),
  ];
  const classes = new Set((contenu['couleurs'] ?? []).map((c) => c['classe']));
  for (const classe of ['vive', 'naturelle'])
    if (!classes.has(classe)) messages.push(`couleurs.json : aucune couleur de classe « ${classe} » (il en faut au moins une vive et une naturelle)`);
  for (const t of contenu['lure-types'] ?? []) {
    const lieu = `lure-types.json, type de leurre ${String(t['id'])}`;
    for (const code of new Set((t['especes'] as string[]) ?? []))
      if (!especes.has(code)) messages.push(`${lieu} : espèce inconnue « ${code} » (absente de species.json)`);
    if (!familles.has(t['famille']))
      messages.push(`${lieu} : famille inconnue « ${String(t['famille'])} » (absente de lure-families.json)`);
    for (const champ of ['tailleCm', 'poidsG', 'poidsTeteG']) {
      const gamme = t[champ] as [number, number] | undefined;
      if (gamme !== undefined && gamme[0] >= gamme[1])
        messages.push(`${lieu} : champ « ${champ} » invalide : le minimum doit être inférieur au maximum`);
    }
    for (const id of new Set((t['techniques'] as string[] | undefined) ?? []))
      if (!animations.has(id)) messages.push(`${lieu} : animation inconnue « ${id} » (absente de techniques.json)`);
  }
  // Les pictogrammes et les trajectoires se résolvent depuis la racine des assets, parent du dossier de données.
  for (const f of contenu['lure-families'] ?? [])
    messages.push(...verifierSvg(`lure-families.json, famille de leurres ${String(f['id'])}`, 'pictogramme', String(f['pictogramme'])));
  for (const t of contenu['techniques'] ?? [])
    messages.push(...verifierSvg(`techniques.json, animation ${String(t['id'])}`, 'trajectoire', String(t['trajectoire'])));
  for (const k of contenu['starter-kit'] ?? []) {
    const id = String(k['typeId']);
    if (!types.has(id))
      messages.push(`starter-kit.json, kit de départ ${id} : type de leurre inconnu « ${id} » (absent de lure-types.json)`);
  }
  return messages;
}

const erreurs = FICHIERS.flatMap(valider);
const structureValide = erreurs.length === 0;
if (structureValide) {
  const lire = (nom: string): Entrees => JSON.parse(readFileSync(join(dossier, `${nom}.json`), 'utf8')) as Entrees;
  erreurs.push(
    ...verifierReferences({
      species: lire('species'),
      'lure-types': lire('lure-types'),
      'lure-families': lire('lure-families'),
      techniques: lire('techniques'),
      couleurs: lire('couleurs'),
      'starter-kit': lire('starter-kit'),
    }),
  );
}
if (erreurs.length > 0) {
  console.error(`Contenu invalide (${erreurs.length} erreur${erreurs.length > 1 ? 's' : ''}) :`);
  for (const message of erreurs) console.error(`- ${message}`);
  if (!structureValide) console.error('Références croisées et doublons non vérifiés : corrige d\'abord la structure.');
  process.exit(1);
}
console.log(`Contenu valide : ${FICHIERS.length} fichiers conformes à leur schéma, références croisées cohérentes (${dossier}).`);
