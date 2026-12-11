// US 72 : espèces observées près d'un lieu (Hub'Eau, API « État piscicole »), avec cache daté (PLAN §2, §4).
// Doubles : HttpTestingController (aucun appel réel), CatalogService, IndexedDB en mémoire (fake-indexeddb), date figée.
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { IDBFactory } from 'fake-indexeddb';
import { CatalogService } from './catalog.service';
import { INDEXED_DB } from './conditions-cache';
import { HubeauPoissonService } from './hubeau-poisson.service';
import { PresenceEspecesProvider } from './presence-especes-provider';

const ANGERS = { latitude: 47.47, longitude: -0.55 };
const LE_27_OCTOBRE = new Date('2026-10-27T17:00:00.000Z');
const LE_28_OCTOBRE = new Date('2026-10-28T09:00:00.000Z');

// Contenu de test : des codes Sandre volontairement différents de ceux du lancement (rien n'est en dur dans le service).
const ESPECES = [
  { code: 'BRO', nom: 'Brochet', codesSandre: ['X01'] },
  { code: 'SAN', nom: 'Sandre', codesSandre: ['X02', 'X02B'] },
  { code: 'BBG', nom: 'Black-bass', codesSandre: ['X03'] },
];

function installer(especes: unknown[] = ESPECES, fabrique: IDBFactory = new IDBFactory()) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: INDEXED_DB, useValue: fabrique },
      { provide: CatalogService, useValue: { especes: async () => especes } },
      { provide: PresenceEspecesProvider, useClass: HubeauPoissonService },
    ],
  });
  return { service: TestBed.inject(PresenceEspecesProvider), http: TestBed.inject(HttpTestingController) };
}

const estPoisson = (r: { url: string }) => r.url.startsWith('https://hubeau.eaufrance.fr/api/v1/etat_piscicole/');

async function requeteHubeau(http: HttpTestingController): Promise<TestRequest> {
  let requete: TestRequest | undefined;
  await vi.waitFor(() => {
    const trouvees = http.match(estPoisson);
    expect(trouvees.length, 'aucune requête vers l\'API etat_piscicole de Hub\'Eau').toBeGreaterThan(0);
    requete = trouvees[0];
  });
  return requete!;
}

const lignes = (...codes: string[]) => ({ data: codes.map((c) => ({ code_alternatif_taxon: c })) });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(LE_27_OCTOBRE);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('HubeauPoissonService : espèces observées près du lieu (US 72)', () => {
  it('critère 1 : given un lieu, when on demande les espèces observées, then Hub\'Eau est interrogé autour de ce lieu', async () => {
    const { service, http } = installer();
    const resultat = service.observees(ANGERS);
    const requete = await requeteHubeau(http);
    expect(requete.request.method).toBe('GET');
    expect(requete.request.params.get('latitude')).toBe('47.47');
    expect(requete.request.params.get('longitude')).toBe('-0.55');
    expect(Number(requete.request.params.get('distance'))).toBeGreaterThan(0);
    requete.flush(lignes());
    await resultat;
  });

  it('critère 1 : given des observations de X01 et X02B, when on demande, then les codes rendus sont ceux des espèces du contenu (BRO, SAN) dans l\'ordre du contenu, avec la date', async () => {
    const { service, http } = installer();
    const resultat = service.observees(ANGERS);
    (await requeteHubeau(http)).flush(lignes('X02B', 'X01', 'X01'));
    expect(await resultat).toEqual({ statut: 'observees', codes: ['BRO', 'SAN'], obtenuesA: LE_27_OCTOBRE.toISOString(), enCache: false });
  });

  it('critère 1 : given un code observé que le contenu ne connaît pas, when on demande, then il est ignoré', async () => {
    const { service, http } = installer();
    const resultat = service.observees(ANGERS);
    (await requeteHubeau(http)).flush(lignes('X01', 'ZZZ'));
    expect(await resultat).toMatchObject({ statut: 'observees', codes: ['BRO'] });
  });

  it('critère 1 : given une espèce ajoutée au contenu avec ses codesSandre, when Hub\'Eau l\'a observée, then elle est rendue sans modification du code', async () => {
    const { service, http } = installer([...ESPECES, { code: 'TRF', nom: 'Truite fario', codesSandre: ['TRUITE-77'] }]);
    const resultat = service.observees(ANGERS);
    (await requeteHubeau(http)).flush(lignes('TRUITE-77'));
    expect(await resultat).toMatchObject({ statut: 'observees', codes: ['TRF'] });
  });

  it('critère 2 : given des espèces du contenu absentes des observations, when on demande, then elles ne figurent pas dans les codes et la réponse reste « observees »', async () => {
    const { service, http } = installer();
    const resultat = service.observees(ANGERS);
    (await requeteHubeau(http)).flush(lignes('X03'));
    const r = await resultat;
    expect(r).toMatchObject({ statut: 'observees', codes: ['BBG'] });
    expect((r as { codes: string[] }).codes).not.toContain('BRO');
  });

  it('critère 2 : given aucune observation près du lieu, when on demande, then la réponse est « observees » avec aucun code (et non « indisponible »)', async () => {
    const { service, http } = installer();
    const resultat = service.observees(ANGERS);
    (await requeteHubeau(http)).flush(lignes());
    expect(await resultat).toMatchObject({ statut: 'observees', codes: [] });
  });

  it('critère 3 : given que Hub\'Eau répond par une erreur 500, when on demande, then la réponse est « indisponible », sans exception', async () => {
    const { service, http } = installer();
    const resultat = service.observees(ANGERS);
    (await requeteHubeau(http)).flush('panne', { status: 500, statusText: 'Server Error' });
    expect(await resultat).toEqual({ statut: 'indisponible' });
  });

  it('critère 3 : given que le réseau échoue en ligne, when on demande, then la réponse est « indisponible »', async () => {
    const { service, http } = installer();
    const resultat = service.observees(ANGERS);
    (await requeteHubeau(http)).error(new ProgressEvent('error'));
    expect(await resultat).toEqual({ statut: 'indisponible' });
  });

  it('critère 3 : given une réponse illisible de Hub\'Eau, when on demande, then la réponse est « indisponible »', async () => {
    const { service, http } = installer();
    const resultat = service.observees(ANGERS);
    (await requeteHubeau(http)).flush({ pas: 'de data' });
    expect(await resultat).toEqual({ statut: 'indisponible' });
  });

  it('critère 3 : given que Hub\'Eau ne répond pas dans le délai, when on demande, then la réponse est « indisponible »', async () => {
    vi.useRealTimers();
    vi.useFakeTimers();
    vi.setSystemTime(LE_27_OCTOBRE);
    const { service, http } = installer();
    const resultat = service.observees(ANGERS);
    await vi.advanceTimersByTimeAsync(0);
    await requeteHubeau(http);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await resultat).toEqual({ statut: 'indisponible' });
  });

  it('critère 3 : given une réponse en cache et un Hub\'Eau qui tombe en panne alors que le réseau est là, when on demande, then la réponse est « indisponible » (le cache ne sert qu\'hors ligne)', async () => {
    const fabrique = new IDBFactory();
    const premiere = installer(ESPECES, fabrique);
    const r1 = premiere.service.observees(ANGERS);
    (await requeteHubeau(premiere.http)).flush(lignes('X01'));
    await r1;

    const seconde = installer(ESPECES, fabrique);
    const r2 = seconde.service.observees(ANGERS);
    (await requeteHubeau(seconde.http)).flush('panne', { status: 503, statusText: 'Unavailable' });
    expect(await r2).toEqual({ statut: 'indisponible' });
  });

  it('critère 4 : given une réponse obtenue le 27/10 puis le téléphone hors ligne, when on demande, then on obtient cette réponse en cache, datée du 27/10, sans appeler Hub\'Eau', async () => {
    const fabrique = new IDBFactory();
    const enLigne = installer(ESPECES, fabrique);
    const r1 = enLigne.service.observees(ANGERS);
    (await requeteHubeau(enLigne.http)).flush(lignes('X01', 'X03'));
    await r1;

    vi.setSystemTime(LE_28_OCTOBRE);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const horsLigne = installer(ESPECES, fabrique);
    const r2 = await horsLigne.service.observees(ANGERS);
    expect(r2).toEqual({ statut: 'observees', codes: ['BRO', 'BBG'], obtenuesA: LE_27_OCTOBRE.toISOString(), enCache: true });
    horsLigne.http.expectNone(estPoisson);
  });

  it('critère 4 : given hors ligne et aucune réponse en cache (autre téléphone, base neuve), when on demande, then la réponse est « indisponible », sans appeler Hub\'Eau', async () => {
    const enLigne = installer();
    const r1 = enLigne.service.observees(ANGERS);
    (await requeteHubeau(enLigne.http)).flush(lignes('X01'));
    expect(await r1, 'en ligne, le service répond').toMatchObject({ statut: 'observees', codes: ['BRO'] });

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const { service, http } = installer();
    expect(await service.observees(ANGERS)).toEqual({ statut: 'indisponible' });
    http.expectNone(estPoisson);
  });

  it('critère 4 : given IndexedDB absent et hors ligne, when on demande, then la réponse est « indisponible », sans exception', async () => {
    const configurer = () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          { provide: INDEXED_DB, useValue: undefined },
          { provide: CatalogService, useValue: { especes: async () => ESPECES } },
          { provide: PresenceEspecesProvider, useClass: HubeauPoissonService },
        ],
      });
      return { service: TestBed.inject(PresenceEspecesProvider), http: TestBed.inject(HttpTestingController) };
    };
    const enLigne = configurer();
    const r1 = enLigne.service.observees(ANGERS);
    (await requeteHubeau(enLigne.http)).flush(lignes('X01'));
    expect(await r1, 'sans IndexedDB, le service répond quand même en ligne').toMatchObject({ statut: 'observees', codes: ['BRO'] });

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(await configurer().service.observees(ANGERS)).toEqual({ statut: 'indisponible' });
  });
});

describe('HubeauPoissonService : réponses paginées et mémoire de session (US 72)', () => {
  const page = (suivante: boolean, ...codes: string[]) => ({ ...lignes(...codes), count: 8527, next: suivante ? 'https://hubeau.eaufrance.fr/api/v1/etat_piscicole/observations?page=2' : null });

  it('critère 1 : given une réponse dont count dépasse les lignes reçues (next présent), when l\'espèce rare est sur la page 2, then elle est marquée observée', async () => {
    const { service, http } = installer();
    const resultat = service.observees(ANGERS);
    const premiere = await requeteHubeau(http);
    expect(premiere.request.params.get('page')).toBe('1');
    premiere.flush(page(true, 'X01', 'X01'));
    const seconde = await requeteHubeau(http);
    expect(seconde.request.params.get('page')).toBe('2');
    seconde.flush(page(false, 'X03'));
    expect(await resultat).toMatchObject({ statut: 'observees', codes: ['BRO', 'BBG'], enCache: false });
  });

  it('critère 3 : given que la page 2 échoue, when on demande, then la réponse est « indisponible » et non une réponse partielle', async () => {
    const { service, http } = installer();
    const resultat = service.observees(ANGERS);
    (await requeteHubeau(http)).flush(page(true, 'X01'));
    (await requeteHubeau(http)).flush('panne', { status: 500, statusText: 'Server Error' });
    expect(await resultat).toEqual({ statut: 'indisponible' });
  });

  it('given une réponse déjà obtenue pour ce lieu pendant la session, when on redemande en ligne, then Hub\'Eau n\'est pas rappelé', async () => {
    const { service, http } = installer();
    const r1 = service.observees(ANGERS);
    (await requeteHubeau(http)).flush(lignes('X01'));
    const premiere = await r1;
    expect(await service.observees(ANGERS)).toEqual(premiere);
    http.expectNone(estPoisson);
  });
});
