import { HttpClient } from '@angular/common/http';
import { inject, Injectable, InjectionToken } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { validerPoidsPublies } from '../engine/poids-publies';
import type { PoidsMoteur } from '../engine/scorer';

/** Où le dernier fichier de poids valide est gardé pour le hors ligne. */
export interface StockagePoids {
  lire(): string | null;
  ecrire(valeur: string): void;
}

const CLE_CACHE = 'leurio.poids-publies';

export const STOCKAGE_POIDS = new InjectionToken<StockagePoids>('STOCKAGE_POIDS', {
  providedIn: 'root',
  factory: () => ({
    lire: () => {
      try {
        return localStorage.getItem(CLE_CACHE);
      } catch {
        return null;
      }
    },
    ecrire: (valeur) => {
      try {
        localStorage.setItem(CLE_CACHE, valeur);
      } catch {
        // Stockage plein ou indisponible : le cache est facultatif.
      }
    },
  }),
});

/** Au-delà, hors ligne ou réseau lent : on ne retarde pas le conseil. */
/** Plus long que le timeout (3 s) du service worker (ngsw-config.json) : il répond d'abord avec son cache. */
const DELAI_MAX_MS = 6000;

/**
 * Les poids publiés chaque mois (PLAN §4, §8) : `poids-publies.json` s'il est lisible et valide (puis gardé en cache),
 * sinon le dernier cache valide, sinon les poids embarqués. Ne rejette jamais.
 */
@Injectable({ providedIn: 'root' })
export class PoidsPubliesService {
  private readonly http = inject(HttpClient);
  private readonly stockage = inject(STOCKAGE_POIDS);

  private lecture: Promise<PoidsMoteur> | null = null;

  /** Lu une seule fois par session : les appels suivants rendent la même promesse. */
  poids(embarques: PoidsMoteur): Promise<PoidsMoteur> {
    this.lecture ??= this.lire(embarques);
    return this.lecture;
  }

  private async lire(embarques: PoidsMoteur): Promise<PoidsMoteur> {
    try {
      const brut = await firstValueFrom(this.http.get<unknown>('poids-publies.json').pipe(timeout(DELAI_MAX_MS)));
      const publie = validerPoidsPublies(brut, embarques);
      if (publie) {
        this.garder(publie);
        return publie;
      }
    } catch {
      // Hors ligne, absent, illisible ou trop lent : on retombe sur le cache.
    }
    return this.depuisCache(embarques) ?? embarques;
  }

  private depuisCache(embarques: PoidsMoteur): PoidsMoteur | null {
    try {
      const texte = this.stockage.lire();
      return texte === null ? null : validerPoidsPublies(JSON.parse(texte), embarques);
    } catch {
      return null;
    }
  }

  private garder(poids: PoidsMoteur): void {
    try {
      this.stockage.ecrire(JSON.stringify(poids));
    } catch {
      // Cache facultatif.
    }
  }
}
