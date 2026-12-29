// « Prochains jours » (US 126, PLAN §3, §6) : les jours comparés, la fin des prévisions à lire et le jour le plus favorable.
// TypeScript pur.
import { jourParis } from '../data/date-paris';

/** Aujourd'hui compris. */
export const NOMBRE_JOURS = 3;

const HEURE_MS = 3_600_000;

/** Les jours comparés, « AAAA-MM-JJ », à partir d'aujourd'hui. Calcul sur des dates civiles : un changement d'heure ne décale rien. */
export function joursConsultes(aujourdhui: string): string[] {
  const [annee, mois, jour] = aujourdhui.split('-').map(Number);
  return Array.from({ length: NOMBRE_JOURS }, (_, i) => new Date(Date.UTC(annee, mois - 1, jour + i)).toISOString().slice(0, 10));
}

/** La dernière heure pleine du dernier jour comparé, à Paris. */
export function finDesPrevisions(maintenant: Date): Date {
  const dernier = joursConsultes(jourParis(maintenant))[NOMBRE_JOURS - 1];
  // Paris est en avance sur UTC : 23 h UTC est déjà le lendemain, on recule jusqu'au jour voulu.
  let heure = Date.parse(`${dernier}T23:00:00Z`);
  while (jourParis(new Date(heure)) > dernier) heure -= HEURE_MS;
  return new Date(heure);
}

/** Ce qui départage le créneau d'un jour de celui d'un autre. */
export interface JourCompare {
  niveau: 'bon' | 'moyen';
  probablementFerme: boolean;
  /** Ce que le créneau dépasse du seuil de son niveau (points × minutes, mesure du choix d'un créneau). */
  surplus: number;
}

const RANGS = { moyen: 1, bon: 2 };

/**
 * L'indice du jour le plus favorable : le meilleur niveau, puis un jour sûr avant un « probablement fermé », puis le plus grand
 * surplus, puis le plus proche. `null` pour un jour sans créneau (interdit, sans prévisions…), qui n'est jamais retenu.
 */
export function meilleurJour(jours: (JourCompare | null)[]): number | null {
  const comparer = (a: JourCompare, b: JourCompare) =>
    RANGS[a.niveau] - RANGS[b.niveau] || Number(b.probablementFerme) - Number(a.probablementFerme) || a.surplus - b.surplus;
  let retenu: number | null = null;
  jours.forEach((jour, i) => {
    // À égalité, le plus proche reste devant.
    if (jour && (retenu === null || comparer(jour, jours[retenu]!) > 0)) retenu = i;
  });
  return retenu;
}
