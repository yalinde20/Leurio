import { inject, Injectable, Injector } from '@angular/core';
import type { HeurePrevue } from '../engine/moment-ideal';
import { finDesPrevisions } from '../engine/prochains-jours';
import { avecDelai, INDEXED_DB, MAGASIN_PREVISIONS, ouvrirBase } from './conditions-cache';
import { jourParis } from './date-paris';
import { ouNull } from './ou-null';
import { SortieService } from './sortie.service';
import { ResultatTempEau, TemperatureEauService } from './temperature-eau.service';
import { Lieu, WeatherProvider } from './weather-provider';

const HEURE_MS = 3_600_000;

/** Les prévisions d'un lieu, fraîches ou reprises du téléphone. */
export interface PrevisionsSpot {
  heures: HeurePrevue[];
  tempEau: number | null;
  obtenuesA: Date;
  enCache: boolean;
}

/** Ce qui est gardé dans IndexedDB : des textes et des nombres, jamais de `Date`. */
interface Entree {
  obtenuesA: string;
  tempEau: number | null;
  heures: { heure: string; nuages: number; vent: number; pressionTendance48h: number | null }[];
}

const estUnNombre = (valeur: unknown): valeur is number => typeof valeur === 'number' && Number.isFinite(valeur);
const estUneDate = (valeur: unknown): valeur is string => typeof valeur === 'string' && !Number.isNaN(new Date(valeur).getTime());

function estEntree(valeur: unknown): valeur is Entree {
  if (typeof valeur !== 'object' || valeur === null) return false;
  const { obtenuesA, tempEau, heures } = valeur as Partial<Record<keyof Entree, unknown>>;
  return (
    estUneDate(obtenuesA) &&
    (tempEau === null || estUnNombre(tempEau)) &&
    Array.isArray(heures) &&
    heures.every(
      (h: Record<string, unknown> | null) =>
        estUneDate(h?.['heure']) &&
        estUnNombre(h?.['nuages']) &&
        estUnNombre(h?.['vent']) &&
        (h?.['pressionTendance48h'] === null || estUnNombre(h?.['pressionTendance48h'])),
    )
  );
}

const cleDuLieu = (lieu: Lieu): string => `${lieu.latitude.toFixed(4)},${lieu.longitude.toFixed(4)}`;
const temperatureDe = (eau: ResultatTempEau | null): number | null => (eau?.statut === 'connue' ? eau.tempEauC : null);

/**
 * Les prévisions d'un spot pour le « moment idéal » et les « prochains jours » (US 125 et 126, PLAN §4) : lues en ligne et gardées par lieu dans IndexedDB ;
 * hors ligne ou en cas de panne, reprises de celles-ci ou de la sortie préparée. Ne rejette jamais.
 */
@Injectable({ providedIn: 'root' })
export class PrevisionsSpotService {
  private readonly indexedDb = inject(INDEXED_DB);
  private readonly sortie = inject(SortieService);
  private readonly injector = inject(Injector);

  /** `null` quand il n'y a rien, ni en ligne ni sur le téléphone. */
  async lire(lieu: Lieu, maintenant: Date): Promise<PrevisionsSpot | null> {
    return (await this.enLigne(lieu, maintenant)) ?? (await this.depuisLeTelephone(lieu, maintenant));
  }

  private async enLigne(lieu: Lieu, maintenant: Date): Promise<PrevisionsSpot | null> {
    if (navigator.onLine === false) return null;
    const weather = this.injector.get(WeatherProvider);
    const temperatureEau = this.injector.get(TemperatureEauService);
    // Demandées ensemble ; sans météo, on passe au téléphone sans attendre la température de l'eau.
    const eau = ouNull(temperatureEau.temperatureEauProche(lieu, maintenant));
    const previsions = await ouNull(weather.previsions48h(lieu, finDesPrevisions(maintenant)));
    if (!previsions?.disponible || previsions.heures.length === 0) return null;
    const heures: HeurePrevue[] = previsions.heures.map((h) => ({
      heure: h.heure,
      nuages: h.couvertureNuageusePct,
      vent: h.ventKmh,
      pressionTendance48h: h.pressionTendance48h.disponible ? h.pressionTendance48h.ecartHpa : null,
    }));
    const tempEau = temperatureDe(await eau);
    await avecDelai(
      this.ecrire(lieu, { obtenuesA: maintenant.toISOString(), tempEau, heures: heures.map((h) => ({ ...h, heure: h.heure.toISOString() })) }, maintenant),
      undefined,
    );
    return { heures, tempEau, obtenuesA: maintenant, enCache: false };
  }

  /**
   * Les données du lieu lui-même (dernière lecture, ou sortie préparée ici) passent avant la sortie d'un voisin (moins de 1 km),
   * qui ne sert que si aucune d'elles ne va au-delà d'aujourd'hui.
   */
  private async depuisLeTelephone(lieu: Lieu, maintenant: Date): Promise<PrevisionsSpot | null> {
    const [entree, sortie] = await Promise.all([avecDelai(this.lireEntree(lieu), null), this.sortie.pour(lieu)]);
    const exactes: PrevisionsSpot[] = [];
    const voisines: PrevisionsSpot[] = [];
    if (entree) {
      exactes.push({
        heures: entree.heures.map((h) => ({ ...h, heure: new Date(h.heure) })),
        tempEau: entree.tempEau,
        obtenuesA: new Date(entree.obtenuesA),
        enCache: true,
      });
    }
    if (sortie) {
      (cleDuLieu(sortie.lieu) === cleDuLieu(lieu) ? exactes : voisines).push({
        heures: sortie.heures.map(({ heure, nuages, vent, pressionTendance48h }) => ({ heure, nuages, vent, pressionTendance48h })),
        tempEau: temperatureDe(sortie.eau),
        obtenuesA: sortie.prepareeA,
        enCache: true,
      });
    }
    const aujourdhui = jourParis(maintenant);
    const auDela = exactes.some((p) => p.heures.some((h) => jourParis(h.heure) > aujourdhui));
    const candidats = auDela ? exactes : [...exactes, ...voisines];
    candidats.sort((a, b) => b.obtenuesA.getTime() - a.obtenuesA.getTime());
    return candidats[0] ?? null;
  }

  private async lireEntree(lieu: Lieu): Promise<Entree | null> {
    const base = await ouvrirBase(this.indexedDb);
    if (!base) return null;
    return new Promise<Entree | null>((resolve) => {
      try {
        const requete = base.transaction(MAGASIN_PREVISIONS, 'readonly').objectStore(MAGASIN_PREVISIONS).get(cleDuLieu(lieu));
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

  /** Écrit l'entrée du lieu et supprime au passage celles dont toutes les heures sont passées : elles ne serviront plus. */
  private async ecrire(lieu: Lieu, entree: Entree, maintenant: Date): Promise<void> {
    const base = await ouvrirBase(this.indexedDb);
    if (!base) return;
    await new Promise<void>((resolve) => {
      try {
        const transaction = base.transaction(MAGASIN_PREVISIONS, 'readwrite');
        transaction.oncomplete = transaction.onerror = transaction.onabort = () => {
          base.close();
          resolve();
        };
        const magasin = transaction.objectStore(MAGASIN_PREVISIONS);
        const parcours = magasin.openCursor();
        parcours.onsuccess = () => {
          const curseur = parcours.result;
          if (!curseur) {
            magasin.put(entree, cleDuLieu(lieu));
            return;
          }
          const valeur: unknown = curseur.value;
          if (!estEntree(valeur) || valeur.heures.every((h) => new Date(h.heure).getTime() + HEURE_MS <= maintenant.getTime())) {
            curseur.delete();
          }
          curseur.continue();
        };
      } catch {
        base.close();
        resolve();
      }
    });
  }
}
