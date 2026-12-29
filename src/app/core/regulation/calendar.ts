import type { Espece } from '../data/catalog.types';

/** Catégorie piscicole d'un cours d'eau ou d'un plan d'eau : 1re (salmonidés) ou 2e (cyprinidés). */
export type Categorie = 1 | 2;

/** État général d'ouverture de la pêche à une date. */
export type EtatOuverture = 'ouvert' | 'ferme';

/** Période d'ouverture : `debut` et `fin` sont des jours locaux, tous deux inclus. */
export interface PeriodeOuverture {
  debut: Date;
  fin: Date;
}

const MARS = 2;
const JANVIER = 0;
const AVRIL = 3;
const SEPTEMBRE = 8;
const LUNDI = 1;
const SAMEDI = 6;
const DIMANCHE = 0;

/** Date du n-ième jour de la semaine (`jourSemaine`, 0 = dimanche) d'un mois, à minuit local. */
function ennieme(annee: number, mois: number, jourSemaine: number, n: number): Date {
  const premier = new Date(annee, mois, 1);
  const decalage = (jourSemaine - premier.getDay() + 7) % 7;
  return new Date(annee, mois, 1 + decalage + (n - 1) * 7);
}

/** Date du dernier jour de la semaine (`jourSemaine`, 0 = dimanche) d'un mois, à minuit local. */
function dernier(annee: number, mois: number, jourSemaine: number): Date {
  const dernierJour = new Date(annee, mois + 1, 0);
  const decalage = (dernierJour.getDay() - jourSemaine + 7) % 7;
  return new Date(annee, mois, dernierJour.getDate() - decalage);
}

/** Période d'ouverture de la 1re catégorie : du 2e samedi de mars au 3e dimanche de septembre inclus (PLAN §6). */
export function periodeOuverture1reCategorie(annee: number): PeriodeOuverture {
  return {
    debut: ennieme(annee, MARS, SAMEDI, 2),
    fin: ennieme(annee, SEPTEMBRE, DIMANCHE, 3),
  };
}

/**
 * État général d'ouverture à une date, comparé par jour local (la journée entière compte).
 * La 2e catégorie est toujours « ouvert » : les fermetures par espèce (brochet…) sont traitées à part (PLAN §6).
 */
export function etatOuverture(categorie: Categorie, date: Date): EtatOuverture {
  if (categorie === 2) return 'ouvert';
  const { debut, fin } = periodeOuverture1reCategorie(date.getFullYear());
  const jour = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return jour >= debut && jour <= fin ? 'ouvert' : 'ferme';
}

/** Période de fermeture : `debut` et `fin` sont des jours locaux, tous deux inclus. */
export interface PeriodeFermeture {
  debut: Date;
  fin: Date;
}

/** État du brochet : `non-applicable` quand la règle de fermeture ne concerne pas la catégorie. */
export type EtatBrochet = 'ouvert' | 'ferme' | 'non-applicable';

/** Période de fermeture du brochet en 2e catégorie : du dernier lundi de janvier au vendredi avant le dernier samedi d'avril, inclus (PLAN §6). */
export function periodeFermetureBrochet(annee: number): PeriodeFermeture {
  const dernierSamediAvril = dernier(annee, AVRIL, SAMEDI);
  return {
    debut: dernier(annee, JANVIER, LUNDI),
    fin: new Date(annee, AVRIL, dernierSamediAvril.getDate() - 1),
  };
}

/**
 * État du brochet à une date, comparé par jour local (la journée entière compte).
 * La fermeture ne vaut qu'en 2e catégorie ; en 1re catégorie la règle ne s'applique pas.
 * Catégorie inconnue (`null`) : l'état est donné pour chacune des deux catégories (PLAN §6).
 */
export function etatBrochet(categorie: Categorie, date: Date): EtatBrochet;
export function etatBrochet(categorie: null, date: Date): { 1: EtatBrochet; 2: EtatBrochet };
export function etatBrochet(
  categorie: Categorie | null,
  date: Date,
): EtatBrochet | { 1: EtatBrochet; 2: EtatBrochet };
export function etatBrochet(categorie: Categorie | null, date: Date): EtatBrochet | { 1: EtatBrochet; 2: EtatBrochet } {
  if (categorie === null) {
    return { 1: etatBrochet(1, date), 2: etatBrochet(2, date) };
  }
  if (categorie === 1) return 'non-applicable';
  const { debut, fin } = periodeFermetureBrochet(date.getFullYear());
  const jour = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return jour >= debut && jour <= fin ? 'ferme' : 'ouvert';
}

/** État réglementaire à une date, lu par le moteur pour filtrer les conseils (PLAN §6, §8.4). */
export interface EtatReglementaire {
  /** Vrai quand le brochet est fermé : certains types de leurres sont alors interdits. */
  brochetFerme: boolean;
  /** Dernier jour (inclus, jour local) de la fermeture du brochet ; `null` si le brochet n'est pas fermé. */
  finFermetureBrochet: Date | null;
  /** Présent (vrai) quand la catégorie est inconnue et que la fermeture est appliquée par prudence (US 78). */
  categorieIncertaine?: true;
}

/**
 * État réglementaire d'un lieu à une date (PLAN §6) : réutilise `etatBrochet` et `periodeFermetureBrochet`.
 * La fermeture du brochet ne vaut qu'en 2e catégorie.
 */
export function etatReglementaire(categorie: Categorie | null, date: Date): EtatReglementaire {
  // Catégorie inconnue (position GPS sans spot) : la règle de la 2e catégorie s'applique par prudence (décision du propriétaire, US 78).
  const ferme = etatBrochet(categorie ?? 2, date) === 'ferme';
  if (!ferme) return { brochetFerme: false, finFermetureBrochet: null };
  const etat: EtatReglementaire = { brochetFerme: true, finFermetureBrochet: periodeFermetureBrochet(date.getFullYear()).fin };
  if (categorie === null) etat.categorieIncertaine = true;
  return etat;
}

/**
 * Avertissement propre à une espèce (PLAN §6) :
 * - `probablement-ferme` : l'espèce se ferme avec le brochet (sandre…) et on est dans la fermeture du brochet en 2e catégorie ;
 * - `verifie-departement` : la fermeture dépend du département au printemps (black-bass…).
 */
export type AvertissementEspece = 'probablement-ferme' | 'verifie-departement';

/** Libellés affichés pour chaque avertissement d'espèce (PLAN §6). */
export const LIBELLES_AVERTISSEMENT: Record<AvertissementEspece, string> = {
  'probablement-ferme': 'probablement fermé, vérifie',
  'verifie-departement': 'vérifie ton département',
};

/** Champs de la fiche espèce qui pilotent les avertissements : lus dans le contenu, aucune espèce en dur. */
export type EspeceAvertissable = Pick<Espece, 'fermetureAvecBrochet' | 'verifDepartementPrintemps'>;

const MAI = 4;

/**
 * Avertissement d'une espèce à une date, comparé par jour local, ou `null` s'il n'y en a pas (PLAN §6).
 * La catégorie piscicole n'est pas demandée : la fermeture du brochet est évaluée en 2e catégorie, la seule où elle vaut.
 * Le printemps va du 1er mars au 31 mai inclus. « Probablement fermé » l'emporte sur « vérifie ton département ».
 */
export function avertissementEspece(espece: EspeceAvertissable, date: Date): AvertissementEspece | null {
  if (espece.fermetureAvecBrochet && etatBrochet(2, date) === 'ferme') return 'probablement-ferme';
  if (espece.verifDepartementPrintemps) {
    const jour = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const debut = new Date(date.getFullYear(), MARS, 1);
    const fin = new Date(date.getFullYear(), MAI, 31);
    if (jour >= debut && jour <= fin) return 'verifie-departement';
  }
  return null;
}

/**
 * Prochain jour d'ouverture de la 1re catégorie à partir d'une date : le 2e samedi de mars de l'année,
 * ou celui de l'année suivante une fois la saison commencée (PLAN §6). Utile pour dire « fermé jusqu'au… ».
 */
export function prochaineOuverture1reCategorie(date: Date): Date {
  const jour = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const { debut } = periodeOuverture1reCategorie(date.getFullYear());
  return jour <= debut ? debut : periodeOuverture1reCategorie(date.getFullYear() + 1).debut;
}

/** Ce qui ferme la pêche d'une espèce pour toute la journée : la 1re catégorie hors saison, ou la fermeture nationale de 2e catégorie. */
export type FermetureDuJour = { type: 'categorie'; reouverture: Date } | { type: 'espece'; fin: Date };

/**
 * Fermeture certaine d'une espèce à une date, ou `null` (PLAN §6). Une espèce seulement « probablement fermée » n'en a pas :
 * voir `avertissementEspece`. `fin` est le dernier jour fermé, `reouverture` le premier jour ouvert.
 */
export function fermetureDuJour(espece: Pick<Espece, 'fermetureNationale2e'>, categorie: Categorie, date: Date): FermetureDuJour | null {
  if (etatOuverture(categorie, date) === 'ferme') return { type: 'categorie', reouverture: prochaineOuverture1reCategorie(date) };
  if (espece.fermetureNationale2e && etatBrochet(categorie, date) === 'ferme') {
    return { type: 'espece', fin: periodeFermetureBrochet(date.getFullYear()).fin };
  }
  return null;
}
