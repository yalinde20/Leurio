// Les phrases du « moment idéal » (US 125) et des « prochains jours » (US 126). Textes des maquettes
// docs/maquettes/us-125-moment-ideal.html et us-126-prochains-jours.html. Sans Angular.
import type { Espece, ReglagesMomentIdeal } from '../../core/data/catalog.types';
import { dateEtHeureParis, jourParis } from '../../core/data/date-paris';
import {
  allureVent,
  bandeEau,
  Creneau,
  DonneeManquante,
  Frein,
  NiveauHeure,
  sensPression,
  TrancheHoraire,
} from '../../core/engine/moment-ideal';
import { FermetureDuJour, periodeFermetureBrochet } from '../../core/regulation/calendar';
import type { Unites } from '../../shared/unites';
import { formaterTemperature } from '../../shared/unites';

const HEURE_MS = 3_600_000;

export const LIBELLES_NIVEAU: Record<NiveauHeure, string> = { faible: 'Faible', moyen: 'Moyen', bon: 'Bon' };
export const NIVEAUX_JAUGE: Record<NiveauHeure, number> = { faible: 1, moyen: 2, bon: 3 };

const FORMAT_HEURE = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const FORMAT_JOUR = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'short', day: 'numeric', month: 'long' });
const FORMAT_JOUR_LONG = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long' });
const FORMAT_JOUR_MOIS = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' });
// Les jours de fermeture sont des jours locaux (calendar.ts) : pas de fuseau ici.
const FORMAT_JOUR_COMPLET = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const FORMAT_NOMBRE = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

/** « 17 h » ou « 19 h 28 », à l'heure de Paris. */
export function heureParis(date: Date): string {
  const parties = FORMAT_HEURE.formatToParts(date);
  const valeur = (type: string) => parties.find((p) => p.type === type)?.value ?? '';
  const minutes = valeur('minute');
  return `${Number(valeur('hour'))} h${minutes === '00' ? '' : ` ${minutes}`}`;
}

/** « sam. 24 octobre ». */
export const jourCourt = (date: Date): string => FORMAT_JOUR.format(date);

/** Midi UTC d'un jour « AAAA-MM-JJ » : un instant de ce jour-là à Paris, quelle que soit la saison. */
export const midiDuJour = (jour: string): Date => new Date(`${jour}T12:00:00Z`);

/** « aujourd’hui », « demain », sinon « lundi 26 octobre ». `jours` commence à aujourd'hui. */
export function nomDuJour(jour: string, jours: string[]): string {
  return jour === jours[0] ? 'aujourd’hui' : jour === jours[1] ? 'demain' : FORMAT_JOUR_LONG.format(midiDuJour(jour));
}

/** Le titre d'une carte : « Aujourd’hui · sam. 24 octobre », « Demain · dim. 25 octobre », « Lun. 26 octobre ». */
export function titreDuJour(jour: string, jours: string[]): string {
  const date = jourCourt(midiDuJour(jour));
  if (jour === jours[0]) return `Aujourd’hui · ${date}`;
  if (jour === jours[1]) return `Demain · ${date}`;
  return date.charAt(0).toLocaleUpperCase('fr-FR') + date.slice(1);
}

/** Le jour de Paris d'un instant, en date locale à midi : ce qu'attendent les règles de `calendar.ts`. */
export function jourReglementaire(instant: Date): Date {
  const [annee, mois, jour] = jourParis(instant).split('-').map(Number);
  return new Date(annee, mois - 1, jour, 12);
}

const nomDe = (espece: Espece): string => espece.nom.toLocaleLowerCase('fr-FR');
const feminin = (espece: Espece): boolean => espece.genre === 'f';
const elide = (espece: Espece): boolean => /^[aàâeéèêiîoôuûœ]/.test(nomDe(espece));

/** « le sandre », « la perche », « l’aspe ». */
export function leNom(espece: Espece): string {
  return elide(espece) ? `l’${nomDe(espece)}` : `${feminin(espece) ? 'la' : 'le'} ${nomDe(espece)}`;
}

/** « du sandre », « de la perche », « de l’aspe ». */
export function duNom(espece: Espece): string {
  if (elide(espece)) return `de l’${nomDe(espece)}`;
  return feminin(espece) ? `de la ${nomDe(espece)}` : `du ${nomDe(espece)}`;
}

/** « au sandre », « à la perche », « à l’aspe ». */
export function auNom(espece: Espece): string {
  if (elide(espece)) return `à l’${nomDe(espece)}`;
  return feminin(espece) ? `à la ${nomDe(espece)}` : `au ${nomDe(espece)}`;
}

/** « dans 40 min », « dans 2 h », « dans 2 h 40 ». */
function delai(ms: number): string {
  const total = Math.round(ms / 60_000);
  const heures = Math.floor(total / 60);
  const minutes = total % 60;
  if (heures === 0) return `dans ${minutes} min`;
  return `dans ${heures} h${minutes === 0 ? '' : ` ${String(minutes).padStart(2, '0')}`}`;
}

/** La suite de « Bon · » sous les heures du créneau. */
export function attenteCreneau(creneau: Creneau, maintenant: Date, finLegale: Date): string {
  const attente = creneau.debut.getTime() - maintenant.getTime();
  const quand = attente <= 0 ? 'en ce moment' : delai(attente);
  return creneau.fin.getTime() === finLegale.getTime() ? `${quand}, jusqu’à la fin des heures légales` : quand;
}

/** D'où viennent les prévisions affichées : l'heure pleine de leur lecture. */
export function mentionPrevisions(obtenuesA: Date, enCache: boolean, horsLigne: boolean): string {
  const quand = dateEtHeureParis(new Date(Math.floor(obtenuesA.getTime() / HEURE_MS) * HEURE_MS));
  if (!enCache) return `Prévisions du ${quand}`;
  return horsLigne ? `Hors ligne : prévisions mises à jour le ${quand}` : `Prévisions mises à jour le ${quand}`;
}

const INCONNUES: Record<DonneeManquante, string> = {
  temperature: 'Température de l’eau inconnue',
  pression: 'Tendance de la pression inconnue',
  lumiere: 'Préférence de lumière inconnue',
};

export function mentionManquante(donnee: DonneeManquante, avecCreneau: boolean): string {
  const suite = avecCreneau ? 'le créneau est calculé sans elle' : 'le calcul est fait sans elle';
  return `${INCONNUES[donnee]} : ${suite}, il est moins précis.`;
}

export interface Raison {
  icone: 'lune' | 'soleil' | 'baisse' | 'hausse' | 'vent' | 'eau';
  titre: string;
  texte: string;
}

/** Ce que les phrases ont besoin de savoir en plus de la tranche. */
export interface ContexteRaisons {
  espece: Espece;
  reglages: ReglagesMomentIdeal;
  seuilPression: number;
  /** L'instant affiché, au début de sa minute, comme les tranches : une pointe déjà commencée ne s'annonce plus. */
  maintenant: Date;
  soleil: { lever: Date; coucher: Date };
  tempEau: number | null;
  unites: Unites;
  /** Un jour à venir : il n'y a pas d'heures « qui restent ». */
  autreJour?: boolean;
}

/** Ce qu'on dit de la lumière pendant la pointe : jamais qu'elle va baisser quand c'est déjà fait. */
function constatLumiere(t: TrancheHoraire, c: ContexteRaisons): string {
  if (t.cielCouvert) return 'le ciel est couvert';
  const midiSolaire = (c.soleil.lever.getTime() + c.soleil.coucher.getTime()) / 2;
  const matin = (t.debut.getTime() + t.fin.getTime()) / 2 < midiSolaire;
  if (t.lumiere === 'forte') return matin ? 'il fait bien jour' : 'il fait encore bien jour';
  if (matin) return 'elle est encore douce';
  if (t.lumiere === 'moyenne') return 'elle est déjà plus douce';
  if (t.debut >= c.soleil.coucher) return 'elle est faible';
  return t.debut <= c.maintenant ? 'elle baisse' : `elle baisse à partir de ${heureParis(t.debut)}`;
}

function raisonLumiere(t: TrancheHoraire, c: ContexteRaisons, { points, habitude }: NonNullable<Espece['lumiere']>): Raison {
  // Une lumière qui convient mal à l'espèce (la moins bonne pour elle, ou moins que le plein jour) s'oppose à son habitude au lieu de l'appuyer.
  const lien = points[t.lumiere] < points.forte || points[t.lumiere] === Math.min(...Object.values(points)) ? 'mais' : 'et';
  return { icone: t.lumiere === 'forte' ? 'soleil' : 'lune', titre: 'Lumière :', texte: `${constatLumiere(t, c)}, ${lien} ${leNom(c.espece)} ${habitude}.` };
}

/** « −7 hPa en 48 h » : le signe moins typographique. */
const ecartPression = (ecart: number): string => `${ecart < 0 ? '−' : '+'}${FORMAT_NOMBRE.format(Math.abs(ecart))} hPa en 48 h`;

const ventEnKmh = (vent: number): string => `${Math.round(vent)} km/h`;

function phraseEau(espece: Espece, tempEau: number): string {
  const e = feminin(espece) ? 'e' : '';
  const sujet = leNom(espece);
  const pronom = feminin(espece) ? 'elle' : 'il';
  switch (bandeEau(espece, tempEau)) {
    case 'active':
      return `${sujet} est en pleine activité.`;
    case 'ralentie':
      return `${sujet} est ralenti${e}, ${pronom} mange moins.`;
    case 'quasiNulle':
      return `${sujet} ne mange presque plus.`;
    case 'tropChaude':
      return `${sujet} est moins ${feminin(espece) ? 'active' : 'actif'} : l’eau est chaude pour ${feminin(espece) ? 'elle' : 'lui'}.`;
  }
}

/** Les raisons du créneau, d'après les conditions de sa tranche de pointe (celles du calcul). */
export function raisonsDe(pointe: TrancheHoraire, c: ContexteRaisons): Raison[] {
  const raisons: Raison[] = [];
  if (c.espece.lumiere) raisons.push(raisonLumiere(pointe, c, c.espece.lumiere));
  const ecart = pointe.pressionTendance48h;
  if (ecart !== null) {
    const sens = sensPression(ecart, c.seuilPression);
    if (sens === 'baisse') {
      raisons.push({
        icone: 'baisse',
        titre: 'Pression :',
        texte: `elle baisse (${ecartPression(ecart)}), le poisson est souvent plus actif avant une perturbation. C’est un indice.`,
      });
    } else if (sens === 'hausse') {
      raisons.push({ icone: 'hausse', titre: 'Pression :', texte: `elle monte (${ecartPression(ecart)}), le poisson est souvent plus méfiant. C’est un indice.` });
    }
  }
  const allure = allureVent(pointe.vent, c.reglages);
  if (allure === 'modere') {
    raisons.push({ icone: 'vent', titre: 'Vent :', texte: `modéré (${ventEnKmh(pointe.vent)}), il ride la surface et rend le poisson moins méfiant.` });
  } else if (allure === 'fort') {
    raisons.push({ icone: 'vent', titre: 'Vent :', texte: `fort (${ventEnKmh(pointe.vent)}), il gêne la pêche.` });
  }
  if (c.tempEau !== null) {
    raisons.push({ icone: 'eau', titre: `Eau à ${formaterTemperature(c.tempEau, c.unites)} :`, texte: phraseEau(c.espece, c.tempEau) });
  }
  return raisons;
}

/** La suite de « Pourquoi : » quand aucune heure n'est « bon » : le frein, avec les valeurs de la meilleure tranche. */
export function phraseFrein(frein: Frein, meilleure: TrancheHoraire, c: ContexteRaisons): string {
  const pour = feminin(c.espece) ? 'elle' : 'lui';
  const pronom = feminin(c.espece) ? 'elle' : 'il';
  switch (frein) {
    case 'lumiere':
      return c.autreJour ? 'la lumière de la journée ne lui convient pas.' : 'la lumière qui reste ne lui convient pas.';
    case 'vent':
      return allureVent(meilleure.vent, c.reglages) === 'fort'
        ? `le vent est fort (${ventEnKmh(meilleure.vent)}), il gêne la pêche.`
        : `le vent (${ventEnKmh(meilleure.vent)}) n’aide pas la pêche.`;
    case 'pression': {
      const ecart = meilleure.pressionTendance48h ?? 0;
      return sensPression(ecart, c.seuilPression) === 'hausse'
        ? `la pression monte (${ecartPression(ecart)}), le poisson est souvent plus méfiant. C’est un indice.`
        : 'la pression est stable, elle n’aide pas. C’est un indice.';
    }
    case 'temperature': {
      const tempEau = c.tempEau ?? 0;
      const eau = `l’eau à ${formaterTemperature(tempEau, c.unites)}`;
      switch (bandeEau(c.espece, tempEau)) {
        case 'quasiNulle':
          return `${eau} est trop froide pour ${pour}, ${pronom} ne mange presque plus.`;
        case 'tropChaude':
          return `${eau} est chaude pour ${pour}, ${pronom} est moins ${feminin(c.espece) ? 'active' : 'actif'}.`;
        default:
          return `${eau} est froide pour ${pour}, ${pronom} mange moins.`;
      }
    }
  }
}

/** L'explication d'un jour interdit dans la liste des jours (US 126, vue D). */
export function explicationFermeture(fermeture: FermetureDuJour, espece: Espece): string {
  if (fermeture.type === 'categorie') return messageFermeture(fermeture, espece).texte;
  const e = feminin(espece) ? 'e' : '';
  const { debut } = periodeFermetureBrochet(fermeture.fin.getFullYear());
  return `En 2e catégorie, ${leNom(espece)} est fermé${e} du ${FORMAT_JOUR_MOIS.format(debut)} au ${FORMAT_JOUR_COMPLET.format(fermeture.fin)}.`;
}

/** Les textes d'un jour de fermeture : ils remplacent le créneau (états G et H). `quand` : « aujourd’hui », « demain »… */
export function messageFermeture(fermeture: FermetureDuJour, espece: Espece, quand = 'aujourd’hui'): { titre: string; texte: string } {
  if (fermeture.type === 'categorie') {
    return {
      titre: 'Pêche fermée sur ce spot',
      texte: `La 1re catégorie est hors saison. Réouverture le ${FORMAT_JOUR_COMPLET.format(fermeture.reouverture)}.`,
    };
  }
  const e = feminin(espece) ? 'e' : '';
  return {
    titre: `Pêche ${duNom(espece)} fermée ${quand}`,
    texte: `En 2e catégorie, ${leNom(espece)} est fermé${e} jusqu’au ${FORMAT_JOUR_COMPLET.format(fermeture.fin)}. Aucun créneau n’est proposé.`,
  };
}
