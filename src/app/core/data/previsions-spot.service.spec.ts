/* US 125 : ce que PrevisionsSpotService garde dans IndexedDB et la source qu'il reprend hors ligne. */
import { TestBed } from '@angular/core/testing';
import { IDBFactory } from 'fake-indexeddb';
import { INDEXED_DB, ouvrirBase } from './conditions-cache';
import { PrevisionsSpotService } from './previsions-spot.service';
import { SortiePreparee, SortieService } from './sortie.service';
import { TemperatureEauService } from './temperature-eau.service';
import { Lieu, WeatherProvider } from './weather-provider';

const HEURE_MS = 3_600_000;
const PONT: Lieu = { latitude: 47.43, longitude: -0.52 };
const LAC: Lieu = { latitude: 47.46, longitude: -0.58 };
const A_7H = new Date('2026-10-24T05:00:00Z');

/** Des prévisions de 49 heures à partir de `maintenant`. */
const reponse = (maintenant: Date) => ({
  disponible: true as const,
  heures: Array.from({ length: 49 }, (_, i) => ({
    disponible: true as const,
    heure: new Date(maintenant.getTime() + i * HEURE_MS),
    pressionHpa: 1010,
    pressionTendance48h: { disponible: false as const },
    couvertureNuageusePct: 20,
    ventKmh: 12,
    temperatureAirC: 12,
  })),
});

function preparer(fabrique = new IDBFactory(), sortie: SortiePreparee | null = null) {
  const previsions48h = vi.fn(async () => reponse(A_7H));
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: INDEXED_DB, useValue: fabrique },
      { provide: WeatherProvider, useValue: { previsions48h } },
      { provide: TemperatureEauService, useValue: { temperatureEauProche: async () => ({ statut: "température de l'eau inconnue" }) } },
      { provide: SortieService, useValue: { pour: async () => sortie } },
    ],
  });
  return { service: TestBed.inject(PrevisionsSpotService), fabrique, previsions48h };
}

const horsLigne = () => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

async function cles(fabrique: IDBFactory, magasin: string): Promise<IDBValidKey[]> {
  const base = (await ouvrirBase(fabrique))!;
  return new Promise((resolve) => {
    const requete = base.transaction(magasin).objectStore(magasin).getAllKeys();
    requete.onsuccess = () => {
      base.close();
      resolve(requete.result);
    };
  });
}

const sortiePreparee = (prepareeA: Date): SortiePreparee => ({
  lieu: PONT,
  prepareeA,
  heures: [{ heure: prepareeA, pressionHpa: 1010, pressionTendance48h: -3, nuages: 90, vent: 30 }],
  eau: null,
  debit: null,
});

afterEach(() => vi.restoreAllMocks());

describe('PrevisionsSpotService (US 125)', () => {
  it('given des prévisions lues en ligne, when on est hors ligne, then elles reviennent sans requête météo, comme « en cache »', async () => {
    const { service, previsions48h } = preparer();
    await service.lire(PONT, A_7H);
    horsLigne();

    const lues = await service.lire(PONT, new Date('2026-10-24T12:00:00Z'));

    expect(lues).toMatchObject({ enCache: true, tempEau: null, obtenuesA: A_7H });
    expect(lues!.heures[0]).toEqual({ heure: A_7H, nuages: 20, vent: 12, pressionTendance48h: null });
    expect(previsions48h).toHaveBeenCalledTimes(1);
  });

  it('given une entrée dont toutes les heures sont passées, when un autre lieu est écrit, then elle est supprimée et les autres restent', async () => {
    const { service, fabrique, previsions48h } = preparer();
    await service.lire(PONT, A_7H);
    const troisJoursPlusTard = new Date(A_7H.getTime() + 72 * HEURE_MS);
    previsions48h.mockImplementation(async () => reponse(troisJoursPlusTard));

    await service.lire(LAC, troisJoursPlusTard);

    expect(await cles(fabrique, 'previsions')).toEqual(['47.4600,-0.5800']);
    await service.lire(PONT, troisJoursPlusTard);
    expect(await cles(fabrique, 'previsions')).toEqual(['47.4300,-0.5200', '47.4600,-0.5800']);
  });

  it('given une base de version 3, when elle monte en version 4, then ses magasins et leurs données sont conservés', async () => {
    const fabrique = new IDBFactory();
    await new Promise<void>((resolve) => {
      const requete = fabrique.open('leurio', 3);
      requete.onupgradeneeded = () => {
        for (const nom of ['conditions', 'sortie', 'presence']) requete.result.createObjectStore(nom).put('gardé', 'cle');
      };
      requete.onsuccess = () => {
        requete.result.close();
        resolve();
      };
    });

    const base = (await ouvrirBase(fabrique))!;
    expect(base.version).toBe(4);
    base.close();
    for (const magasin of ['conditions', 'sortie', 'presence']) expect(await cles(fabrique, magasin)).toEqual(['cle']);
    expect(await cles(fabrique, 'previsions')).toEqual([]);
  });

  it.each([
    ['plus récente que la dernière lecture', 1, 90],
    ['plus ancienne que la dernière lecture', -1, 20],
  ])('given une sortie préparée %s, when on est hors ligne, then la source la plus récente sert', async (_cas, decalageH, nuages) => {
    const sortie = sortiePreparee(new Date(A_7H.getTime() + decalageH * HEURE_MS));
    const { service } = preparer(new IDBFactory(), sortie);
    await service.lire(PONT, A_7H);
    horsLigne();

    expect((await service.lire(PONT, A_7H))!.heures[0].nuages).toBe(nuages);
  });

  it.each([
    ['va au-delà d’aujourd’hui, when la sortie d’un voisin est plus récente, then les données du spot servent', 0, 20],
    ['s’arrête aujourd’hui, when la sortie d’un voisin est plus récente, then la sortie du voisin sert', 44, 90],
  ])('given une lecture du spot qui %s', async (_cas, heuresPlusTard, nuages) => {
    const maintenant = new Date(A_7H.getTime() + heuresPlusTard * HEURE_MS);
    const voisin = { latitude: PONT.latitude + 0.005, longitude: PONT.longitude };
    const { service } = preparer(new IDBFactory(), { ...sortiePreparee(new Date(maintenant.getTime() - HEURE_MS / 2)), lieu: voisin });
    await service.lire(PONT, A_7H);
    horsLigne();

    expect((await service.lire(PONT, maintenant))!.heures[0].nuages).toBe(nuages);
  });

  it('given une météo en panne et une température de l’eau qui ne répond pas, when on lit, then le cache sert sans l’attendre', async () => {
    const { service, previsions48h } = preparer();
    await service.lire(PONT, A_7H);
    previsions48h.mockImplementation(async () => {
      throw new Error('panne');
    });
    vi.spyOn(TestBed.inject(TemperatureEauService), 'temperatureEauProche').mockReturnValue(new Promise(() => undefined));

    expect(await service.lire(PONT, A_7H)).toMatchObject({ enCache: true, obtenuesA: A_7H });
  });

  it('given ni réseau ni rien sur le téléphone, when on lit, then `null`', async () => {
    const { service } = preparer();
    horsLigne();

    expect(await service.lire(PONT, A_7H)).toBeNull();
  });
});

describe('PrevisionsSpotService : plusieurs sources, heure par heure (US 126)', () => {
  const A_8H = new Date(A_7H.getTime() + HEURE_MS);
  const heureDe = (lues: { heures: { heure: Date }[] } | null, apresH: number) =>
    lues!.heures.find((h) => h.heure.getTime() === A_7H.getTime() + apresH * HEURE_MS);
  /** `nombre` heures à partir de `debut`, sans celles de `trous` (comptées depuis `debut`). */
  const lecture = (debut: Date, nombre: number, trous: number[] = []) => ({
    disponible: true as const,
    heures: Array.from({ length: nombre }, (_, i) => i)
      .filter((i) => !trous.includes(i))
      .map((i) => ({ ...reponse(debut).heures[0], heure: new Date(debut.getTime() + i * HEURE_MS) })),
  });

  it('given une lecture de 3 jours puis une sortie préparée plus récente, when on est hors ligne, then la sortie sert et la lecture complète les heures au-delà', async () => {
    const sortie: SortiePreparee = {
      ...sortiePreparee(A_8H),
      heures: Array.from({ length: 49 }, (_, i) => ({ heure: new Date(A_8H.getTime() + i * HEURE_MS), pressionHpa: 1010, pressionTendance48h: -3, nuages: 90, vent: 30 })),
    };
    const { service, previsions48h } = preparer(new IDBFactory(), sortie);
    previsions48h.mockImplementation(async () => lecture(A_7H, 65));
    await service.lire(PONT, A_7H);
    horsLigne();

    const lues = await service.lire(PONT, A_8H);

    expect(lues).toMatchObject({ enCache: true, obtenuesA: A_8H });
    expect(heureDe(lues, 2)).toMatchObject({ nuages: 90 });
    expect(heureDe(lues, 2)).not.toHaveProperty('obtenuesA');
    expect(heureDe(lues, 60)).toMatchObject({ nuages: 20, obtenuesA: A_7H });
  });

  it('given une réponse en ligne avec une heure manquante, when on lit, then le téléphone la complète et la garde', async () => {
    const { service, previsions48h } = preparer();
    previsions48h.mockImplementation(async () => lecture(A_7H, 65));
    await service.lire(PONT, A_7H);
    previsions48h.mockImplementation(async () => lecture(A_8H, 64, [2]));

    const enLigne = await service.lire(PONT, A_8H);
    horsLigne();
    const horsReseau = await service.lire(PONT, A_8H);

    for (const lues of [enLigne, horsReseau]) {
      expect(lues).toMatchObject({ obtenuesA: A_8H });
      expect(heureDe(lues, 3)).toMatchObject({ obtenuesA: A_7H });
      expect(heureDe(lues, 4)).not.toHaveProperty('obtenuesA');
    }
    expect(enLigne!.enCache).toBe(false);
  });
});
