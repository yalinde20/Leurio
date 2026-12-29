import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { PoidsMoteur } from '../engine/scorer';
import type {
  Animation,
  Couleur,
  ElementKit,
  Espece,
  Federation,
  TypeLeurre,
  FamilleLeurre,
  ReglagesMomentIdeal,
} from './catalog.types';

export type * from './catalog.types';

/** Expose à l'app le contenu embarqué (assets/data/*.json), chargé une seule fois par fichier. */
@Injectable({ providedIn: 'root' })
export class CatalogService {
  private readonly http = inject(HttpClient);
  private readonly cache = new Map<string, Promise<unknown>>();
  private readonly pictogrammes = new Map<string, Promise<string>>();

  especes(): Promise<Espece[]> {
    return this.charger<Espece>('species');
  }

  typesDeLeurres(): Promise<TypeLeurre[]> {
    return this.charger<TypeLeurre>('lure-types');
  }

  famillesDeLeurres(): Promise<FamilleLeurre[]> {
    return this.charger<FamilleLeurre>('lure-families');
  }

  /** Texte d'un SVG de assets/ (pictogramme d'une famille), chargé une seule fois par chemin. */
  pictogramme(chemin: string): Promise<string> {
    let promesse = this.pictogrammes.get(chemin);
    if (!promesse) {
      promesse = firstValueFrom(this.http.get(`assets/${chemin}`, { responseType: 'text' }));
      // Une erreur n'est pas mise en cache : le prochain appel réessaie.
      promesse.catch(() => this.pictogrammes.delete(chemin));
      this.pictogrammes.set(chemin, promesse);
    }
    return promesse;
  }

  animations(): Promise<Animation[]> {
    return this.charger<Animation>('techniques');
  }

  couleurs(): Promise<Couleur[]> {
    return this.charger<Couleur>('couleurs');
  }

  /** Un fichier de assets/data tel quel (liste ou objet), par son nom sans extension : pour lire ses `sources`. */
  contenuBrut(fichier: string): Promise<unknown> {
    return this.chargerFichier<unknown>(fichier);
  }

  /** Poids du moteur (engine-weights.json, un objet et non une liste). */
  poidsMoteur(): Promise<PoidsMoteur> {
    return this.chargerFichier<PoidsMoteur>('engine-weights');
  }

  /** Réglages du « moment idéal » (moment-ideal.json, un objet). */
  reglagesMomentIdeal(): Promise<ReglagesMomentIdeal> {
    return this.chargerFichier<ReglagesMomentIdeal>('moment-ideal');
  }

  kitDeDepart(): Promise<ElementKit[]> {
    return this.charger<ElementKit>('starter-kit');
  }

  /**
   * Fédération du département, ou `undefined` si elle n'est pas dans le contenu
   * ou si federations.json ne se charge pas : une source indisponible ne bloque jamais (PLAN §4).
   */
  async federation(departement: string): Promise<Federation | undefined> {
    try {
      const federations = await this.charger<Federation>('federations');
      return federations.find((f) => f.departement === departement);
    } catch {
      return undefined;
    }
  }

  /** URL de la fédération du département, ou `undefined` (voir `federation`). */
  async urlFederation(departement: string): Promise<string | undefined> {
    return (await this.federation(departement))?.url;
  }

  private charger<T>(fichier: string): Promise<T[]> {
    return this.chargerFichier<T[]>(fichier);
  }

  private chargerFichier<T>(fichier: string): Promise<T> {
    let promesse = this.cache.get(fichier);
    if (!promesse) {
      promesse = firstValueFrom(this.http.get<T>(`assets/data/${fichier}.json`));
      // Une erreur n'est pas mise en cache : le prochain appel réessaie.
      promesse.catch(() => this.cache.delete(fichier));
      this.cache.set(fichier, promesse);
    }
    return promesse as Promise<T>;
  }
}
