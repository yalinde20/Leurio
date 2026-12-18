// Poids du moteur recalculés à partir des retours anonymes (PLAN §4, §7, §8). TypeScript pur, sans import :
// ce fichier est aussi exécuté directement par scripts/agreger-poids.ts.

/** Les facteurs dont le poids est recalculé ; les autres champs des poids sont recopiés de l'embarqué. */
export const FACTEURS_RECALCULES = ['temperature', 'saison', 'clarte', 'luminosite', 'pression', 'lune'] as const;
export type FacteurRecalcule = (typeof FACTEURS_RECALCULES)[number];

/** Nombre minimal de retours pour qu'un facteur soit recalculé. */
export const SEUIL_RETOURS = 30;

/** Les champs des poids du moteur dont ce module a besoin (PoidsMoteur les satisfait). */
export interface PoidsStructure {
  temperature: number;
  saison: number;
  clarte: number;
  luminosite: number;
  pression: number;
  lune: number;
  penaliteDifficulte: number;
  seuilPression: number;
  phasesLuneBonus: readonly string[];
  seuilCielCouvert: number;
}

/** Un avis ou une prise anonyme : utile ou non, et les facteurs qui étaient actifs. */
export interface Retour {
  utile: boolean;
  facteurs: readonly string[];
}

const arrondir3 = (valeur: number): number => Math.round(valeur * 1000) / 1000;
const estObjet = (valeur: unknown): valeur is Record<string, unknown> =>
  typeof valeur === 'object' && valeur !== null && !Array.isArray(valeur);
const estNombre = (valeur: unknown): valeur is number => typeof valeur === 'number' && Number.isFinite(valeur);
const dateValide = (valeur: unknown): boolean => typeof valeur === 'string' && !Number.isNaN(Date.parse(valeur));

/**
 * Recalcule les poids : pour chaque facteur avec au moins `seuil` retours,
 * embarqué × 2 × (utiles + 1) / (total + 2), borné à [embarqué / 2, embarqué × 2] et arrondi à 3 décimales.
 * Les autres poids, les seuils et les phases de lune sont ceux de l'embarqué.
 */
export function recalculerPoids<T extends PoidsStructure>(embarques: T, retours: readonly Retour[], seuil: number = SEUIL_RETOURS): T {
  const poids: T = { ...embarques };
  for (const facteur of FACTEURS_RECALCULES) {
    const concernes = retours.filter((r) => r.facteurs.includes(facteur));
    if (concernes.length < seuil) continue;
    const utiles = concernes.filter((r) => r.utile).length;
    const base = embarques[facteur];
    const calcule = base * 2 * ((utiles + 1) / (concernes.length + 2));
    poids[facteur] = arrondir3(Math.min(base * 2, Math.max(base / 2, calcule))) as T[FacteurRecalcule];
  }
  return poids;
}

/** Le retour d'un document `feedback` (PLAN §7) ; `null` s'il est mal formé. */
export function retourDepuisFeedback(document: unknown, seuilPression: number): Retour | null {
  if (!estObjet(document) || typeof document['utile'] !== 'boolean' || !dateValide(document['date'])) return null;
  const conditions = document['conditions'];
  if (!estObjet(conditions)) return null;
  const facteurs: string[] = ['saison'];
  if (estNombre(conditions['tempEau'])) facteurs.push('temperature');
  const debit = conditions['debitTendance'];
  if (typeof debit === 'string' && debit !== 'inconnu') facteurs.push('clarte');
  const pression = conditions['pressionTendance48h'];
  if (estNombre(pression) && Math.abs(pression) >= seuilPression) facteurs.push('pression');
  return { utile: document['utile'], facteurs };
}

/**
 * Le retour d'un document `prisesAnonymes` : une prise est un retour utile. Le document ne porte ni débit ni
 * tendance de pression : clarté et pression ne sont pas actives.
 */
export function retourDepuisPriseAnonyme(document: unknown, _seuilPression: number): Retour | null {
  if (!estObjet(document) || typeof document['espece'] !== 'string' || !dateValide(document['date'])) return null;
  const facteurs: string[] = ['saison'];
  const conditions = document['conditions'];
  if (estObjet(conditions) && estNombre(conditions['tempEau'])) facteurs.push('temperature');
  return { utile: true, facteurs };
}

/**
 * Valide un fichier de poids publié : chaque facteur est un nombre fini dans [embarqué / 2, embarqué × 2], la pénalité
 * est négative dans les mêmes bornes. Seuils et phases de lune viennent toujours de l'embarqué. `null` si invalide.
 */
export function validerPoidsPublies<T extends PoidsStructure>(brut: unknown, embarques: T): T | null {
  if (!estObjet(brut)) return null;
  const poids: T = { ...embarques };
  for (const facteur of FACTEURS_RECALCULES) {
    const valeur = brut[facteur];
    const base = embarques[facteur];
    if (!estNombre(valeur) || valeur <= 0 || valeur < base / 2 || valeur > base * 2) return null;
    poids[facteur] = valeur as T[FacteurRecalcule];
  }
  const penalite = brut['penaliteDifficulte'];
  const base = embarques.penaliteDifficulte;
  if (!estNombre(penalite) || penalite >= 0 || penalite > base / 2 || penalite < base * 2) return null;
  poids.penaliteDifficulte = penalite as T['penaliteDifficulte'];
  return poids;
}
