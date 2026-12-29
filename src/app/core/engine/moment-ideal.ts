// « Moment idéal » d'un spot (US 125, PLAN §6, §8) : le niveau de chaque heure légale qui reste dans un jour et le meilleur créneau.
// TypeScript pur : les prévisions, le soleil, la fiche de l'espèce et les réglages sont reçus en entrée.
import type { Espece, ReglagesMomentIdeal } from '../data/catalog.types';
import type { HeuresLegales } from '../regulation/legal-hours';
import { bandeDe } from './rules/temperature';
import type { PoidsMoteur } from './scorer';

export type NiveauHeure = 'faible' | 'moyen' | 'bon';
export type NiveauLumiere = 'forte' | 'moyenne' | 'faible';

/** Les prévisions d'une heure pleine. */
export interface HeurePrevue {
  heure: Date;
  nuages: number;
  vent: number;
  pressionTendance48h: number | null;
}

export interface EntreeMomentIdeal {
  maintenant: Date;
  heuresLegales: HeuresLegales;
  soleil: { lever: Date; coucher: Date };
  previsions: HeurePrevue[];
  tempEau: number | null;
  espece: Espece;
  reglages: ReglagesMomentIdeal;
  seuils: Pick<PoidsMoteur, 'seuilPression' | 'seuilCielCouvert'>;
}

export interface TrancheHoraire {
  debut: Date;
  fin: Date;
  score: number;
  niveau: NiveauHeure;
  lumiere: NiveauLumiere;
  cielCouvert: boolean;
  vent: number;
  nuages: number;
  pressionTendance48h: number | null;
}

export interface Creneau {
  debut: Date;
  fin: Date;
  /** La meilleure tranche du créneau : ses conditions en donnent les raisons. */
  pointe: TrancheHoraire;
}

export type DonneeManquante = 'temperature' | 'pression' | 'lumiere';
/** Ce qui pèse le plus contre la meilleure heure, quand aucune n'est « bon ». */
export type Frein = 'temperature' | 'lumiere' | 'vent' | 'pression';

export type ResultatMomentIdeal =
  | { statut: 'termine' }
  | { statut: 'previsions insuffisantes' }
  | { statut: 'creneau'; creneau: Creneau; tranches: TrancheHoraire[]; manquantes: DonneeManquante[] }
  | { statut: 'aucun'; frein: Frein; tranches: TrancheHoraire[]; manquantes: DonneeManquante[] };

export type BandeEau = 'active' | 'ralentie' | 'quasiNulle' | 'tropChaude';
export type AllureVent = 'modere' | 'neutre' | 'fort';
export type SensPression = 'baisse' | 'stable' | 'hausse';

const MINUTE_MS = 60_000;
const HEURE_MS = 3_600_000;

/** L'activité de l'espèce dans une eau à cette température ; hors de ses plages : trop chaude au-dessus, quasi nulle en dessous. */
export function bandeEau(espece: Espece, tempEau: number): BandeEau {
  return bandeDe(espece, tempEau) ?? (tempEau > espece.tempEauC.active[1] ? 'tropChaude' : 'quasiNulle');
}

export function allureVent(vent: number, reglages: ReglagesMomentIdeal): AllureVent {
  const { modereMinKmh, modereMaxKmh, fortKmh } = reglages.vent;
  if (vent > fortKmh) return 'fort';
  return vent >= modereMinKmh && vent <= modereMaxKmh ? 'modere' : 'neutre';
}

export function sensPression(ecartHpa: number, seuilPression: number): SensPression {
  if (Math.abs(ecartHpa) <= seuilPression) return 'stable';
  return ecartHpa < 0 ? 'baisse' : 'hausse';
}

/** Faible hors du jour et près du lever ou du coucher, moyenne un peu plus loin, forte ensuite ; un ciel couvert assombrit d'un cran. */
function lumiereA(instant: number, soleil: EntreeMomentIdeal['soleil'], reglages: ReglagesMomentIdeal, cielCouvert: boolean): NiveauLumiere {
  const ecart = Math.min(instant - soleil.lever.getTime(), soleil.coucher.getTime() - instant) / MINUTE_MS;
  const { faibleMinutes, moyenneMinutes } = reglages.lumiere;
  // Un écart négatif est la nuit : faible.
  const claire: NiveauLumiere = ecart <= faibleMinutes ? 'faible' : ecart <= moyenneMinutes ? 'moyenne' : 'forte';
  if (!cielCouvert) return claire;
  return claire === 'forte' ? 'moyenne' : 'faible';
}

/** Une tranche, avec ce que chaque facteur lui coûte (la somme des coûts vaut 1 − score). */
interface TrancheEvaluee {
  tranche: TrancheHoraire;
  couts: Record<Frein, number>;
}

function evaluer(debut: number, fin: number, prevue: HeurePrevue, e: EntreeMomentIdeal): TrancheEvaluee {
  const { espece, reglages, seuils } = e;
  const cielCouvert = prevue.nuages >= seuils.seuilCielCouvert;
  const lumiere = lumiereA((debut + fin) / 2, e.soleil, reglages, cielCouvert);
  const ecart = prevue.pressionTendance48h;
  // Une donnée inconnue est retirée de la moyenne.
  const points: { frein: Frein; poids: number; points: number }[] = [
    { frein: 'vent', poids: reglages.poids.vent, points: reglages.vent.points[allureVent(prevue.vent, reglages)] },
  ];
  if (espece.lumiere) points.push({ frein: 'lumiere', poids: reglages.poids.lumiere, points: espece.lumiere.points[lumiere] });
  if (ecart !== null) {
    points.push({ frein: 'pression', poids: reglages.poids.pression, points: reglages.pression.points[sensPression(ecart, seuils.seuilPression)] });
  }
  const total = points.reduce((somme, p) => somme + p.poids, 0);
  const moyenne = total === 0 ? 0 : points.reduce((somme, p) => somme + p.poids * p.points, 0) / total;
  const facteur = e.tempEau === null ? 1 : reglages.temperature.facteurs[bandeEau(espece, e.tempEau)];
  const score = moyenne * facteur;
  // Arrondi à 1e-9 : un score pile au seuil ne doit pas tomber d'un cran à cause des nombres à virgule flottante.
  const arrondi = Math.round(score * 1e9) / 1e9;
  const niveau: NiveauHeure = arrondi >= reglages.niveaux.bon ? 'bon' : arrondi >= reglages.niveaux.moyen ? 'moyen' : 'faible';
  const couts: Record<Frein, number> = { temperature: moyenne * (1 - facteur), lumiere: 0, vent: 0, pression: 0 };
  for (const p of points) couts[p.frein] = total === 0 ? 0 : (p.poids * (1 - p.points)) / total;
  return {
    tranche: {
      debut: new Date(debut),
      fin: new Date(fin),
      score,
      niveau,
      lumiere,
      cielCouvert,
      vent: prevue.vent,
      nuages: prevue.nuages,
      pressionTendance48h: ecart,
    },
    couts,
  };
}

/** La première des meilleures tranches. */
const meilleure = <T>(elements: T[], score: (element: T) => number): T =>
  elements.reduce((retenue, element) => (score(element) > score(retenue) + 1e-9 ? element : retenue));

/** Le créneau retenu à un niveau, avec ce qu'il dépasse du seuil (points au-dessus × minutes). */
export interface CreneauClasse {
  creneau: Creneau;
  niveau: 'bon' | 'moyen';
  surplus: number;
}

/**
 * Parmi les suites de tranches de ce niveau, celle qui dépasse le plus son seuil (points au-dessus × minutes), puis la plus longue,
 * puis la plus tôt ; `null` sans aucune tranche de ce niveau.
 */
function choisirCreneau(tranches: TrancheHoraire[], niveau: CreneauClasse['niveau'], seuil: number): CreneauClasse | null {
  const suites: TrancheHoraire[][] = [];
  tranches.forEach((t, i) => {
    if (t.niveau !== niveau) return;
    if (i > 0 && tranches[i - 1].niveau === niveau) suites[suites.length - 1].push(t);
    else suites.push([t]);
  });
  const duree = (t: TrancheHoraire) => (t.fin.getTime() - t.debut.getTime()) / MINUTE_MS;
  const candidats = suites.map((suite) => ({
    suite,
    valeur: Math.round(suite.reduce((somme, t) => somme + (t.score - seuil) * duree(t), 0) * 1e6),
    longueur: suite.reduce((somme, t) => somme + duree(t), 0),
  }));
  // Le tri est stable : à égalité, la plus tôt reste devant.
  candidats.sort((a, b) => b.valeur - a.valeur || b.longueur - a.longueur);
  if (!candidats[0]) return null;
  const { suite, valeur } = candidats[0];
  return { creneau: { debut: suite[0].debut, fin: suite[suite.length - 1].fin, pointe: meilleure(suite, (t) => t.score) }, niveau, surplus: valeur };
}

/** Le créneau d'un jour comparé à d'autres (US 126) : le meilleur « bon », sinon le meilleur « moyen », sinon `null`. */
export function meilleurCreneau(tranches: TrancheHoraire[], niveaux: ReglagesMomentIdeal['niveaux']): CreneauClasse | null {
  return choisirCreneau(tranches, 'bon', niveaux.bon) ?? choisirCreneau(tranches, 'moyen', niveaux.moyen);
}

export function calculerMomentIdeal(e: EntreeMomentIdeal): ResultatMomentIdeal {
  const maintenant = Math.floor(e.maintenant.getTime() / MINUTE_MS) * MINUTE_MS;
  const finLegale = e.heuresLegales.fin.getTime();
  let debut = Math.max(maintenant, e.heuresLegales.debut.getTime());
  if (e.maintenant.getTime() >= finLegale || debut >= finLegale) return { statut: 'termine' };

  const parHeure = new Map(e.previsions.map((h) => [h.heure.getTime(), h]));
  const evaluees: TrancheEvaluee[] = [];
  while (debut < finLegale) {
    const heurePleine = Math.floor(debut / HEURE_MS) * HEURE_MS;
    const prevue = parHeure.get(heurePleine);
    if (!prevue) return { statut: 'previsions insuffisantes' };
    const fin = Math.min(heurePleine + HEURE_MS, finLegale);
    evaluees.push(evaluer(debut, fin, prevue, e));
    debut = fin;
  }

  const tranches = evaluees.map((v) => v.tranche);
  const manquantes: DonneeManquante[] = [];
  if (e.tempEau === null) manquantes.push('temperature');
  if (tranches.some((t) => t.pressionTendance48h === null)) manquantes.push('pression');
  if (!e.espece.lumiere) manquantes.push('lumiere');

  const creneau = choisirCreneau(tranches, 'bon', e.reglages.niveaux.bon)?.creneau;
  if (creneau) return { statut: 'creneau', creneau, tranches, manquantes };
  const { couts } = meilleure(evaluees, (v) => v.tranche.score);
  const frein = meilleure<Frein>(['temperature', 'lumiere', 'vent', 'pression'], (f) => couts[f]);
  return { statut: 'aucun', frein, tranches, manquantes };
}
