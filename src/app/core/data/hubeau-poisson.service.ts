import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { CatalogService } from './catalog.service';
import { avecDelai, INDEXED_DB, MAGASIN_PRESENCE, ouvrirBase } from './conditions-cache';
import { PresenceEspecesProvider, ResultatPresenceEspeces } from './presence-especes-provider';
import { Lieu } from './weather-provider';

const URL_OBSERVATIONS = 'https://hubeau.eaufrance.fr/api/v1/etat_piscicole/observations';
/** Rayon de recherche autour du lieu, en km. */
const DISTANCE_KM = 10;
/** Lignes par page : une ligne par lot observé, seul le code du taxon est demandé. */
const TAILLE_PAGE = 5000;
/** Garde-fou : Hub'Eau limite la profondeur de pagination ; au-delà, on dit « indisponible » plutôt que de répondre à moitié. */
const PAGES_MAX = 4;
/** Au-delà, la requête est abandonnée : un réseau faible ne bloque jamais le conseil (PLAN §4). */
const DELAI_MAX_MS = 10_000;

interface EntreeCache {
  codes: string[];
  obtenuesA: string;
}

function estEntree(valeur: unknown): valeur is EntreeCache {
  if (typeof valeur !== 'object' || valeur === null) return false;
  const { codes, obtenuesA } = valeur as Partial<Record<keyof EntreeCache, unknown>>;
  return (
    Array.isArray(codes) &&
    codes.every((c) => typeof c === 'string') &&
    typeof obtenuesA === 'string' &&
    !Number.isNaN(new Date(obtenuesA).getTime())
  );
}

/** Un lieu au km près : un autre coin du pays ne reprend pas les observations d'ici. */
const cleDuLieu = (lieu: Lieu): string => `${lieu.latitude.toFixed(2)},${lieu.longitude.toFixed(2)}`;

/**
 * Espèces observées près d'un lieu d'après Hub'Eau, API « État piscicole » (PLAN §2, §4).
 * Les codes des observations sont ceux du référentiel Sandre, lus dans `codesSandre` de chaque espèce du contenu.
 * La dernière réponse obtenue par lieu est gardée dans IndexedDB ; elle ne sert que hors ligne.
 */
@Injectable({ providedIn: 'root' })
export class HubeauPoissonService extends PresenceEspecesProvider {
  private readonly http = inject(HttpClient);
  private readonly catalogue = inject(CatalogService);
  private readonly indexedDb = inject(INDEXED_DB);
  /** Dernière réponse obtenue en ligne par lieu, pour la durée de la session. */
  private readonly memoire = new Map<string, ResultatPresenceEspeces>();

  async observees(lieu: Lieu): Promise<ResultatPresenceEspeces> {
    // La date est celle de la demande : la réponse décrit les observations connues à cet instant.
    const obtenuesA = new Date().toISOString();
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return await this.depuisLeCache(lieu);
      }
      // Déjà obtenue pendant cette session : pas de nouvel appel à chaque ouverture du choix de l'espèce.
      const connue = this.memoire.get(cleDuLieu(lieu));
      if (connue) return connue;
      const especes = await this.catalogue.especes();
      const codesSandre = especes.flatMap((e) => e.codesSandre ?? []);
      const observes = await this.lireObservations(lieu, codesSandre);
      if (observes === null) return { statut: 'indisponible' };
      const codes = especes.filter((e) => (e.codesSandre ?? []).some((c) => observes.has(c))).map((e) => e.code);
      await this.ecrire(lieu, { codes, obtenuesA });
      const resultat: ResultatPresenceEspeces = { statut: 'observees', codes, obtenuesA, enCache: false };
      this.memoire.set(cleDuLieu(lieu), resultat);
      return resultat;
    } catch {
      return { statut: 'indisponible' };
    }
  }

  /**
   * Les codes observés, en lisant toutes les pages tant que Hub'Eau en annonce une suivante (une ligne par lot observé :
   * une seule page peut ne pas contenir une espèce rare). `null` si une page échoue, est illisible ou si les pages sont trop nombreuses :
   * jamais de réponse partielle présentée comme complète.
   */
  private async lireObservations(lieu: Lieu, codesSandre: string[]): Promise<Set<string> | null> {
    const observes = new Set<string>();
    for (let page = 1; page <= PAGES_MAX; page++) {
      const reponse = await firstValueFrom(
        this.http
          .get<unknown>(URL_OBSERVATIONS, {
            params: {
              latitude: lieu.latitude,
              longitude: lieu.longitude,
              distance: DISTANCE_KM,
              code_alternatif_taxon: codesSandre.join(','),
              fields: 'code_alternatif_taxon',
              size: TAILLE_PAGE,
              page,
            },
          })
          .pipe(timeout(DELAI_MAX_MS)),
      );
      const codes = lireCodes(reponse);
      if (codes === null) return null;
      codes.forEach((c) => observes.add(c));
      const suivante = (reponse as { next?: unknown }).next;
      if (typeof suivante !== 'string' || suivante === '') return observes;
    }
    return null;
  }

  private async depuisLeCache(lieu: Lieu): Promise<ResultatPresenceEspeces> {
    const entree = await avecDelai(this.lire(lieu), null);
    return entree ? { statut: 'observees', codes: entree.codes, obtenuesA: entree.obtenuesA, enCache: true } : { statut: 'indisponible' };
  }

  private async lire(lieu: Lieu): Promise<EntreeCache | null> {
    const base = await ouvrirBase(this.indexedDb);
    if (!base) return null;
    return new Promise<EntreeCache | null>((resolve) => {
      try {
        const requete = base.transaction(MAGASIN_PRESENCE, 'readonly').objectStore(MAGASIN_PRESENCE).get(cleDuLieu(lieu));
        requete.onsuccess = () => {
          base.close();
          resolve(estEntree(requete.result) ? requete.result : null);
        };
        requete.onerror = () => {
          base.close();
          resolve(null);
        };
      } catch {
        base.close();
        resolve(null);
      }
    });
  }

  private ecrire(lieu: Lieu, entree: EntreeCache): Promise<void> {
    return avecDelai(this.ecrireSansDelai(lieu, entree), undefined);
  }

  private async ecrireSansDelai(lieu: Lieu, entree: EntreeCache): Promise<void> {
    const base = await ouvrirBase(this.indexedDb);
    if (!base) return;
    await new Promise<void>((resolve) => {
      try {
        const transaction = base.transaction(MAGASIN_PRESENCE, 'readwrite');
        transaction.oncomplete = transaction.onerror = transaction.onabort = () => {
          base.close();
          resolve();
        };
        transaction.objectStore(MAGASIN_PRESENCE).put(entree, cleDuLieu(lieu));
      } catch {
        base.close();
        resolve();
      }
    });
  }
}

/** Les codes de taxon des lignes de la réponse, ou `null` si la réponse n'a pas la forme attendue. */
function lireCodes(reponse: unknown): Set<string> | null {
  const data = (reponse as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return null;
  const codes = new Set<string>();
  for (const ligne of data as unknown[]) {
    const code = (ligne as { code_alternatif_taxon?: unknown } | null)?.code_alternatif_taxon;
    if (typeof code === 'string') codes.add(code);
  }
  return codes;
}
