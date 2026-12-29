// Ce qu'on sait d'un jour sur un spot, pour « Moment idéal » et « Prochains jours » (US 125 et 126). Sans Angular.
import type { AstroService } from '../../core/data/astro.service';
import type { Espece, ReglagesMomentIdeal } from '../../core/data/catalog.types';
import { jourParis } from '../../core/data/date-paris';
import type { PrevisionsSpot } from '../../core/data/previsions-spot.service';
import type { SpotEnregistre } from '../../core/data/spots.service';
import { calculerMomentIdeal, ResultatMomentIdeal } from '../../core/engine/moment-ideal';
import type { PoidsMoteur } from '../../core/engine/scorer';
import { fermetureDuJour, FermetureDuJour } from '../../core/regulation/calendar';
import { HeuresLegales, heuresLegales } from '../../core/regulation/legal-hours';
import { jourReglementaire, midiDuJour } from './moment-ideal-format';

export interface DemandeJour {
  /** « AAAA-MM-JJ », aujourd'hui ou un jour à venir. */
  jour: string;
  maintenant: Date;
  spot: SpotEnregistre;
  espece: Espece;
  astro: AstroService;
  /** `undefined` pendant la lecture, `null` quand ils ne se chargent pas. */
  reglages: { reglages: ReglagesMomentIdeal; seuils: PoidsMoteur } | null | undefined;
  donnees: PrevisionsSpot | null | undefined;
}

export type EvaluationJour =
  | { type: 'fermeture'; fermeture: FermetureDuJour }
  | { type: 'termine'; fin: Date }
  | { type: 'indisponible' }
  | { type: 'chargement' }
  | {
      type: 'calcul';
      resultat: Extract<ResultatMomentIdeal, { statut: 'creneau' | 'aucun' }>;
      legales: HeuresLegales;
      soleil: { lever: Date; coucher: Date };
    };

/** Dans l'ordre : fermeture à la date du jour, heures légales finies, prévisions, puis le calcul. */
export function evaluerJour({ jour, maintenant, spot, espece, astro, reglages, donnees }: DemandeJour): EvaluationJour {
  const midi = midiDuJour(jour);
  const fermeture = fermetureDuJour(espece, spot.categorie, jourReglementaire(midi));
  if (fermeture) return { type: 'fermeture', fermeture };

  // Midi : suncalc rend bien le soleil de ce jour-là, quelle que soit l'heure.
  const { lever, coucher } = astro.soleil({ latitude: spot.lat, longitude: spot.lng }, midi);
  const legales = heuresLegales({ lever, coucher });
  if (!lever || !coucher || !legales) return { type: 'indisponible' };
  const aujourdhui = jour === jourParis(maintenant);
  if (aujourdhui && maintenant >= legales.fin) return { type: 'termine', fin: legales.fin };

  if (reglages === null || donnees === null) return { type: 'indisponible' };
  if (!reglages || !donnees) return { type: 'chargement' };
  const soleil = { lever, coucher };
  const resultat = calculerMomentIdeal({
    // Un jour à venir se calcule sur toutes ses heures légales.
    maintenant: aujourdhui ? maintenant : legales.debut,
    heuresLegales: legales,
    soleil,
    previsions: donnees.heures,
    tempEau: donnees.tempEau,
    espece,
    reglages: reglages.reglages,
    seuils: reglages.seuils,
  });
  if (resultat.statut === 'termine' || resultat.statut === 'previsions insuffisantes') return { type: 'indisponible' };
  return { type: 'calcul', resultat, legales, soleil };
}
