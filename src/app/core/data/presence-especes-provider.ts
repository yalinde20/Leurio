import { Lieu } from './weather-provider';

/**
 * Espèces du contenu observées près d'un lieu, ou source indisponible.
 * `obtenuesA` est la date d'obtention (ISO 8601) ; `enCache` vaut vrai quand la réponse vient du cache local (hors ligne).
 * Une réponse « observees » avec `codes` vide est une réponse valide : rien n'a été observé, ce n'est pas une panne.
 */
export type ResultatPresenceEspeces =
  | { statut: 'observees'; codes: string[]; obtenuesA: string; enCache: boolean }
  | { statut: 'indisponible' };

/** Source de la présence des espèces près d'un lieu (PLAN §2, §4) : l'app ne connaît pas le service derrière. */
export abstract class PresenceEspecesProvider {
  /**
   * Codes des espèces du contenu observées près du lieu, dans l'ordre du contenu.
   * Ne rejette jamais : toute panne, tout délai dépassé ou toute réponse illisible donne `{ statut: 'indisponible' }`.
   */
  abstract observees(lieu: Lieu): Promise<ResultatPresenceEspeces>;
}
