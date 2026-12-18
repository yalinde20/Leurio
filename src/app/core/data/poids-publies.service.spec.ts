/*
 * US 71 : PoidsPubliesService (providedIn root) lit `poids-publies.json` (relatif à la base de l'app), le valide,
 * le garde en cache (STOCKAGE_POIDS) et ne rejette jamais.
 */
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { PoidsPubliesService, STOCKAGE_POIDS } from './poids-publies.service';
import embarques from '../../../assets/data/engine-weights.json';
import type { PoidsMoteur } from '../engine/scorer';

const EMB = embarques as never as PoidsMoteur;
const PUBLIE = { ...embarques, temperature: 4, saison: 2.5 };

function prepare(initial: string | null = null) {
  const donnees = { valeur: initial };
  const stockage = {
    lire: () => donnees.valeur,
    ecrire: (v: string) => {
      donnees.valeur = v;
    },
  };
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), { provide: STOCKAGE_POIDS, useValue: stockage }],
  });
  return { service: TestBed.inject(PoidsPubliesService), http: TestBed.inject(HttpTestingController), donnees };
}

describe('PoidsPubliesService (US 71)', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('critère 3 : given l\'app qui démarre en ligne, when on demande les poids, then elle lit poids-publies.json (relatif) et rend le poids publié', async () => {
    const { service, http } = prepare();
    const p = service.poids(EMB);
    const req = http.expectOne('poids-publies.json');
    expect(req.request.method).toBe('GET');
    req.flush(PUBLIE);
    expect((await p).temperature).toBe(4);
  });

  it('critère 3 : given une publication valide lue, when on la reçoit, then elle est gardée en cache', async () => {
    const { service, http, donnees } = prepare();
    const p = service.poids(EMB);
    http.expectOne('poids-publies.json').flush(PUBLIE);
    await p;
    expect(donnees.valeur).not.toBeNull();
    expect(JSON.parse(donnees.valeur as string).temperature).toBe(4);
  });

  it('critère 4 : given hors ligne et un cache valide, when on demande les poids, then elle rend le dernier cache', async () => {
    const { service, http } = prepare(JSON.stringify({ ...PUBLIE, temperature: 5 }));
    const p = service.poids(EMB);
    http.expectOne('poids-publies.json').error(new ProgressEvent('error'), { status: 0 });
    expect((await p).temperature).toBe(5);
  });

  it('critère 4 : given hors ligne et aucun cache, when on demande les poids, then elle rend le fichier embarqué', async () => {
    const { service, http } = prepare();
    const p = service.poids(EMB);
    http.expectOne('poids-publies.json').error(new ProgressEvent('error'), { status: 0 });
    expect(await p).toEqual(EMB);
  });

  it('critère 4 : given une publication illisible (non JSON) et aucun cache, when on demande les poids, then elle rend l\'embarqué sans rejeter', async () => {
    const { service, http } = prepare();
    const p = service.poids(EMB);
    http.expectOne('poids-publies.json').flush('<html>pas du json', { status: 200, statusText: 'OK' });
    expect(await p).toEqual(EMB);
  });

  it('critère 4 : given une erreur 404 de la publication, when on demande les poids, then elle rend l\'embarqué', async () => {
    const { service, http } = prepare();
    const p = service.poids(EMB);
    http.expectOne('poids-publies.json').flush('absent', { status: 404, statusText: 'Not Found' });
    expect(await p).toEqual(EMB);
  });

  it('critère 5 : given un poids publié hors bornes, when on demande les poids, then il est ignoré et le cache valide est utilisé', async () => {
    const { service, http, donnees } = prepare(JSON.stringify({ ...PUBLIE, temperature: 5 }));
    const p = service.poids(EMB);
    http.expectOne('poids-publies.json').flush({ ...PUBLIE, temperature: 100 });
    expect((await p).temperature).toBe(5);
    expect(JSON.parse(donnees.valeur as string).temperature).toBe(5);
  });

  it('critère 5 : given un poids publié hors bornes et aucun cache, when on demande les poids, then l\'embarqué est rendu et rien n\'est mis en cache', async () => {
    const { service, http, donnees } = prepare();
    const p = service.poids(EMB);
    http.expectOne('poids-publies.json').flush({ ...PUBLIE, saison: -2 });
    expect(await p).toEqual(EMB);
    expect(donnees.valeur).toBeNull();
  });

  it('critère 4 : given un cache corrompu et une erreur réseau, when on demande les poids, then elle rend l\'embarqué', async () => {
    const { service, http } = prepare('{pas du json');
    const p = service.poids(EMB);
    http.expectOne('poids-publies.json').error(new ProgressEvent('error'), { status: 0 });
    expect(await p).toEqual(EMB);
  });

  it('critère 4 : given un stockage qui lève une exception, when on demande les poids, then elle ne rejette jamais', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: STOCKAGE_POIDS, useValue: { lire: () => { throw new Error('plein'); }, ecrire: () => { throw new Error('plein'); } } },
      ],
    });
    const service = TestBed.inject(PoidsPubliesService);
    const p = service.poids(EMB);
    TestBed.inject(HttpTestingController).expectOne('poids-publies.json').flush(PUBLIE);
    expect((await p).temperature).toBe(4);
  });

  it('given deux demandes dans la même session, when on demande les poids, then le fichier n\'est lu qu\'une fois', async () => {
    const { service, http } = prepare();
    const premier = service.poids(EMB);
    http.expectOne('poids-publies.json').flush(PUBLIE);
    const second = service.poids(EMB);
    http.expectNone('poids-publies.json');
    expect((await premier).temperature).toBe(4);
    expect((await second).temperature).toBe(4);
  });
});
