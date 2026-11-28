/** Le moment du conseil : jour et heure de Paris (Europe/Paris), quel que soit le fuseau de la machine. */

export type JourMoment = 'aujourdhui' | 'demain' | 'apres-demain';

export const JOURS_MOMENT: readonly { id: JourMoment; libelle: string }[] = [
  { id: 'aujourdhui', libelle: "Aujourd'hui" },
  { id: 'demain', libelle: 'Demain' },
  { id: 'apres-demain', libelle: 'Après-demain' },
];

/** Le conseil porte sur les 48 h à venir. */
export const FENETRE_MS = 48 * 3600 * 1000;

/** La réglette avance par pas de 30 min : une journée en compte 48 (0 h, 0 h 30 … 23 h 30). */
export const PAS_PAR_JOUR = 48;
export const MINUTES_PAR_PAS = 30;
export const MINUTES_PAR_JOUR = PAS_PAR_JOUR * MINUTES_PAR_PAS;

const JOUR_MS = 24 * 3600 * 1000;
const MINUTE_MS = 60 * 1000;
const MOT_DU_JOUR: Record<JourMoment, string> = {
  aujourdhui: "aujourd'hui",
  demain: 'demain',
  'apres-demain': 'après-demain',
};

/** Frontières de la journée d'aujourd'hui : avant 12 h « Ce matin », jusqu'à 18 h « Cet après-midi », puis « Ce soir ». */
const HEURE_APRES_MIDI = 12;
const HEURE_SOIR = 18;

const murParis = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Paris',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  hourCycle: 'h23',
});

/** Année, mois, jour, heure et minute lus sur l'horloge de Paris. */
function murDeParis(date: Date): { jour: number; heure: number; minute: number } {
  const parties = murParis.formatToParts(date);
  const valeur = (type: string) => Number(parties.find((p) => p.type === type)?.value);
  return {
    jour: Date.UTC(valeur('year'), valeur('month') - 1, valeur('day')) / JOUR_MS,
    heure: valeur('hour'),
    minute: valeur('minute'),
  };
}

/** Écart entre l'horloge de Paris et UTC à cet instant (3 600 000 ou 7 200 000 ms). */
function decalageParis(date: Date): number {
  const { jour, heure } = murDeParis(date);
  const reste = ((date.getTime() % 3600000) + 3600000) % 3600000;
  return jour * JOUR_MS + heure * 3600000 + reste - date.getTime();
}

/** L'instant « jour choisi, pas × 30 min après minuit » lu sur l'horloge de Paris, le jour étant compté depuis le jour de Paris de `maintenant`. */
export function momentDePas(jour: JourMoment, pas: number, maintenant: Date): Date {
  const decalageJours = JOURS_MOMENT.findIndex((j) => j.id === jour);
  const mur = (murDeParis(maintenant).jour + decalageJours) * JOUR_MS + pas * MINUTES_PAR_PAS * MINUTE_MS;
  const premier = mur - decalageParis(new Date(mur - 3600000));
  return new Date(mur - decalageParis(new Date(premier)));
}

/** Valide : strictement après `maintenant` et au plus 48 h après. */
export function momentValide(moment: Date, maintenant: Date): boolean {
  const ecart = moment.getTime() - maintenant.getTime();
  return ecart > 0 && ecart <= FENETRE_MS;
}

/** Les pas d'un jour qu'on peut choisir : strictement après `maintenant` et au plus 48 h après. */
export function pasValidesDuJour(jour: JourMoment, maintenant: Date): number[] {
  const valides: number[] = [];
  for (let pas = 0; pas < PAS_PAR_JOUR; pas++) {
    if (momentValide(momentDePas(jour, pas, maintenant), maintenant)) valides.push(pas);
  }
  return valides;
}

/** Les minutes écoulées depuis minuit sur l'horloge de Paris (0 à 1 439). */
export function minutesDuJour(moment: Date): number {
  const { heure, minute } = murDeParis(moment);
  return heure * 60 + minute;
}

/** Le jour et l'heure de Paris du moment, ou `null` si le jour n'est ni aujourd'hui, ni demain, ni après-demain. */
export function jourEtHeure(moment: Date, maintenant: Date): { jour: JourMoment; heure: number } | null {
  const mur = murDeParis(moment);
  const jour = JOURS_MOMENT[mur.jour - murDeParis(maintenant).jour];
  return jour ? { jour: jour.id, heure: mur.heure } : null;
}

/** « 7 h », « 7 h 30 » : les minutes à zéro ne s'écrivent pas. */
function heureLisible(heure: number, minute: number): string {
  return minute === 0 ? `${heure} h` : `${heure} h ${String(minute).padStart(2, '0')}`;
}

/**
 * Le libellé de la réglette en deux parties, le jour et l'heure : « Ce soir » et « 18 h 30 ».
 * `moment === null` est « Maintenant » : l'heure est celle de `maintenant`.
 */
export function partiesReglette(moment: Date | null, maintenant: Date): { jour: string; heure: string } {
  if (moment === null) {
    const { heure, minute } = murDeParis(maintenant);
    return { jour: 'Maintenant', heure: heureLisible(heure, minute) };
  }
  const { heure, minute } = murDeParis(moment);
  const lisible = heureLisible(heure, minute);
  const jh = jourEtHeure(moment, maintenant);
  if (!jh) return { jour: moment.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long' }), heure: lisible };
  if (jh.jour === 'aujourdhui') {
    if (heure < HEURE_APRES_MIDI) return { jour: 'Ce matin', heure: lisible };
    return { jour: heure < HEURE_SOIR ? 'Cet après-midi' : 'Ce soir', heure: lisible };
  }
  return { jour: JOURS_MOMENT.find((j) => j.id === jh.jour)?.libelle ?? '', heure: lisible };
}

/** « Maintenant 14 h 20 », « Ce soir 18 h 30 », « Demain 7 h 30 » : ce que la réglette affiche et que VoiceOver lit. */
export function libelleReglette(moment: Date | null, maintenant: Date): string {
  const { jour, heure } = partiesReglette(moment, maintenant);
  return `${jour} ${heure}`;
}

/** « demain 7 h 30 » (jour en minuscules). */
export function mentionMoment(moment: Date, maintenant: Date): string {
  const { heure, minute } = murDeParis(moment);
  return `${motDuJour(moment, maintenant)} ${heureLisible(heure, minute)}`;
}

/** « aujourd'hui », « demain » ou « après-demain ». */
export function motDuJour(moment: Date, maintenant: Date): string {
  const jh = jourEtHeure(moment, maintenant);
  return jh ? MOT_DU_JOUR[jh.jour] : "aujourd'hui";
}
