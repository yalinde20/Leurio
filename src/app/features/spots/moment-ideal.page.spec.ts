/*
 * US 125 : « Moment idéal » d'un spot. Maquette validée : docs/maquettes/us-125-moment-ideal.html (états A à L). PLAN §3, §4, §5, §6, §8.
 *
 * Les tests passent par l'app réelle (App + routes) : route /spots/:id/moment, ou panneau du spot sur « Spots ».
 * Les vrais services tournent (SpotsService, CatalogService avec le contenu réel, PrevisionsSpotService, SortieService, AstroService,
 * PoidsPubliesService). Sont doublés, aux frontières seulement : SOURCE_SPOTS, INDEXED_DB (fake-indexeddb), HttpClient (assets/data),
 * WeatherProvider, TemperatureEauService, HubeauService, GEOLOCALISATION, TuilesService, SOURCE_TACKLE_BOX. Le réseau est `navigator.onLine`.
 *
 * Contrat du DOM : l'écran est `app-moment-ideal` ; h1 « Moment idéal » ; radiogroup « Espèce » (role=radio, aria-checked) ;
 * les messages (états G à L) sont des [role="status"], l'avertissement d'espèce un [role="note"] ; les raisons et les heures sont des listes
 * dans la section de leur h2 ; retour « Retour à Mes spots » ; lien d'entrée « Moment idéal aujourd’hui ».
 * Les textes sont comparés sans aucun espace (espaces fines et insécables comprises).
 *
 * Temps : faux timers sur `Date`. Exemple de la maquette : Pont de Cé, 24/10/2026 à 14 h 20 (12:20Z).
 */
import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { IDBFactory } from 'fake-indexeddb';
import { of, throwError } from 'rxjs';
import departements from '../../../assets/data/departements.json';
import poidsReels from '../../../assets/data/engine-weights.json';
import federations from '../../../assets/data/federations.json';
import reglagesReels from '../../../assets/data/moment-ideal.json';
import especesReelles from '../../../assets/data/species.json';
import { App } from '../../app';
import { routes } from '../../app.routes';
import { INDEXED_DB } from '../../core/data/conditions-cache';
import { HubeauService } from '../../core/data/hubeau.service';
import { GEOLOCALISATION } from '../../core/data/position.service';
import { SortieService } from '../../core/data/sortie.service';
import { DocumentSpot, SOURCE_SPOTS } from '../../core/data/spots.service';
import { SOURCE_TACKLE_BOX } from '../../core/data/tackle-box.service';
import { TemperatureEauService } from '../../core/data/temperature-eau.service';
import { TuilesService } from '../../core/data/tuiles.service';
import { Lieu, WeatherProvider } from '../../core/data/weather-provider';
import { UnitesService } from '../../shared/unites.service';
import { ConseilChoixStore } from '../conseil/conseil-choix.store';

const HEURE_MS = 3_600_000;
const A_14H20 = new Date('2026-10-24T12:20:00Z');
const A_7H = new Date('2026-10-24T05:00:00Z');

const spot = (id: string, nom: string, lat: number, lng: number, categorie: 1 | 2 = 2): DocumentSpot => ({
  id,
  data: { nom, lat, lng, categorie, milieu: 'riviere', departement: '49', prive: true },
});
const PONT = spot('s1', 'Pont de Cé', 47.43, -0.52);
const LAC = spot('s2', 'Lac de Maine', 47.46, -0.58);
const GUE = spot('s3', 'Gué de la Sarthe', 47.8, -0.3, 1);

/** Les conditions d'un lieu, les mêmes à toutes les heures. */
interface Meteo {
  vent: number;
  nuages: number;
  pression: number | null;
}
const METEO_MAQUETTE: Meteo = { vent: 15, nuages: 0, pression: -7 };

interface Options {
  url?: string;
  maintenant?: Date;
  enLigne?: boolean;
  fabrique?: IDBFactory;
  favorites?: string[];
  meteo?: (lieu: Lieu) => Meteo;
  /** `panne` : previsions48h rend « indisponible » ; `attente` : elle ne répond jamais. Modifiable après l'ouverture par `etat.meteo`. */
  etat?: 'panne' | 'attente';
  eau?: number | null;
}

async function ouvrir(options: Options = {}) {
  const { url = '/spots/s1/moment', maintenant = A_14H20, enLigne = true, fabrique = new IDBFactory(), favorites = ['SAN'], meteo = () => METEO_MAQUETTE, eau = 14 } = options;
  localStorage.setItem('leurio.onboarding', JSON.stringify({ niveau: 'debutant', especesFavorites: favorites }));
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(maintenant);
  const reseau = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(enLigne);
  const etat: { meteo?: 'panne' | 'attente' } = { meteo: options.etat };
  const previsions48h = vi.fn(async (lieu: Lieu) => {
    if (etat.meteo === 'attente') return new Promise<never>(() => undefined);
    if (etat.meteo === 'panne' || !navigator.onLine) return { disponible: false as const };
    const m = meteo(lieu);
    const debut = Math.floor(Date.now() / HEURE_MS) * HEURE_MS;
    return {
      disponible: true as const,
      heures: Array.from({ length: 49 }, (_, i) => ({
        disponible: true as const,
        heure: new Date(debut + i * HEURE_MS),
        pressionHpa: 1010,
        pressionTendance48h: m.pression === null ? { disponible: false as const } : { disponible: true as const, ecartHpa: m.pression },
        couvertureNuageusePct: m.nuages,
        ventKmh: m.vent,
        temperatureAirC: 12,
      })),
    };
  });
  const temperatureEauProche = vi.fn(async (lieu: Lieu) => {
    void lieu;
    return eau === null || !navigator.onLine
      ? { statut: "température de l'eau inconnue" }
      : { statut: 'connue', tempEauC: eau, source: 'capteur', station: { code: '1', nom: 'Angers' }, distanceKm: 9, date: '2026-10-24', heure: '06:00:00' };
  });
  const contenu: Record<string, unknown> = {
    'assets/data/species.json': especesReelles,
    'assets/data/moment-ideal.json': reglagesReels,
    'assets/data/engine-weights.json': poidsReels,
    'assets/data/federations.json': federations,
    'assets/data/departements.json': departements,
  };
  const spots = [PONT, LAC, GUE];
  await TestBed.configureTestingModule({
    imports: [App],
    providers: [
      provideIonicAngular(),
      provideRouter(routes),
      { provide: HttpClient, useValue: { get: (chemin: string) => (chemin in contenu ? of(structuredClone(contenu[chemin])) : throwError(() => new Error(`absent : ${chemin}`))) } },
      { provide: INDEXED_DB, useValue: fabrique },
      { provide: TuilesService, useValue: { mettreEnCacheAutour: async () => undefined } },
      { provide: SOURCE_TACKLE_BOX, useValue: { uid: async () => null, ecouter: () => () => undefined } },
      {
        provide: SOURCE_SPOTS,
        useValue: { uid: async () => 'A', documents: async () => spots, ecouter: (_u: string, ok: (d: DocumentSpot[]) => void) => (ok([...spots]), () => undefined) },
      },
      {
        provide: GEOLOCALISATION,
        useValue: {
          checkPermissions: async () => ({ location: 'denied' }),
          requestPermissions: async () => ({ location: 'denied' }),
          getCurrentPosition: async () => {
            throw Object.assign(new Error('refusée'), { code: 1 });
          },
        },
      },
      { provide: WeatherProvider, useValue: { previsions48h, meteoActuelle: async () => ({ disponible: false }), meteoPrevue: async () => ({ disponible: false }), moyenneAirDerniersJours: async () => ({ disponible: false }) } },
      { provide: TemperatureEauService, useValue: { temperatureEauProche } },
      { provide: HubeauService, useValue: { tendanceDebitProche: async () => ({ statut: "Hub'Eau indisponible" }) } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(App);
  const racine = fixture.nativeElement as HTMLElement;
  const stabiliser = async () => {
    for (let i = 0; i < 8; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
      await new Promise((r) => setTimeout(r, 0));
    }
  };
  const router = TestBed.inject(Router);
  router.setUpLocationChangeListener();
  const aller = async (chemin: string) => {
    await router.navigateByUrl(chemin);
    await stabiliser();
  };
  await aller(url);
  return { fixture, racine, router, stabiliser, aller, previsions48h, temperatureEauProche, reseau, etat };
}
type Env = Awaited<ReturnType<typeof ouvrir>>;

const compact = (t: string | null | undefined): string => (t ?? '').replace(/[\s\u00a0\u202f]/g, '');
const ecran = (env: Env): HTMLElement => {
  const p = env.racine.querySelector<HTMLElement>('app-moment-ideal');
  if (!p) throw new Error(`l'écran « Moment idéal » n'est pas affiché (adresse : ${env.router.url})`);
  return p;
};
const texte = (env: Env): string => compact(ecran(env).textContent);

/** Attend que l'écran contienne `attendu`. */
async function attendre(env: Env, attendu: string): Promise<void> {
  await vi.waitFor(async () => {
    await env.stabiliser();
    expect(texte(env)).toContain(compact(attendu));
  });
}
const contient = (env: Env, ...attendus: string[]) => attendus.forEach((a) => expect(texte(env)).toContain(compact(a)));
const neContientPas = (env: Env, ...absents: string[]) => absents.forEach((a) => expect(texte(env)).not.toContain(compact(a)));

/** Les lignes de la liste placée sous le titre h2 `titre`. */
function lignes(env: Env, titre: string): string[] {
  const h2 = [...ecran(env).querySelectorAll('h2')].find((h) => compact(h.textContent) === compact(titre));
  if (!h2) throw new Error(`pas de titre « ${titre} »`);
  return [...h2.parentElement!.querySelectorAll('li')].map((li) => compact(li.textContent));
}
const heures = (env: Env) => lignes(env, 'Les heures à venir');
const raisons = (env: Env) => lignes(env, 'Pourquoi ce créneau');
const compacts = (...t: string[]) => t.map(compact);

const radios = (env: Env) => [...ecran(env).querySelectorAll<HTMLElement>('[role="radiogroup"][aria-label="Espèce"] [role="radio"]')];
const cochee = (env: Env) => radios(env).filter((r) => r.getAttribute('aria-checked') === 'true').map((r) => compact(r.textContent));
async function choisir(env: Env, nom: string): Promise<void> {
  const radio = radios(env).find((r) => compact(r.textContent) === compact(nom));
  if (!radio) throw new Error(`pas d'espèce « ${nom} »`);
  radio.click();
  await env.stabiliser();
}
const statut = (env: Env): string => compact([...ecran(env).querySelectorAll('[role="status"]')].map((e) => e.textContent).join(' '));

function fermer(env: Env): void {
  env.fixture.destroy();
  TestBed.resetTestingModule();
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
}

/** Une première ouverture en ligne à 7 h le 24/10, qui lit les prévisions de « Pont de Cé », puis ferme l'app. */
async function consulterA7h(fabrique: IDBFactory): Promise<void> {
  const env = await ouvrir({ fabrique, maintenant: A_7H });
  await attendre(env, 'Prévisions du 24/10 à 7 h');
  fermer(env);
}

afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
});

const LUMIERE_SANDRE = 'Lumière : elle baisse à partir de 17 h, et le sandre chasse surtout quand il fait sombre.';
const PRESSION_BAISSE = 'Pression : elle baisse (−7 hPa en 48 h), le poisson est souvent plus actif avant une perturbation. C’est un indice.';
const VENT_MODERE = 'Vent : modéré (15 km/h), il ride la surface et rend le poisson moins méfiant.';
const MENTION = 'Heures légales et fermetures : à vérifier dans l’arrêté de ton département.';

describe('MomentIdealPage : entrée et retour (US 125)', () => {
  const panneau = (env: Env) => env.racine.querySelector<HTMLElement>('app-spots [aria-label="Spot choisi"]')!;
  async function ouvrirDepuisLePanneau() {
    const env = await ouvrir({ url: '/spots' });
    [...env.racine.querySelectorAll<HTMLElement>('.leaflet-marker-icon')].find((m) => m.getAttribute('title') === 'Pont de Cé')!.click();
    await env.stabiliser();
    const lien = [...panneau(env).querySelectorAll<HTMLElement>('a')].find((a) => compact(a.textContent) === compact('Moment idéal aujourd’hui'));
    return { env, lien };
  }

  it('critère 1 : given le panneau du spot choisi, when je le regarde, then le lien « Moment idéal aujourd’hui » est entre le lien de la fédération et les boutons', async () => {
    const { env, lien } = await ouvrirDepuisLePanneau();

    expect(lien, 'lien « Moment idéal aujourd’hui » absent du panneau').toBeDefined();
    const federation = panneau(env).querySelector('a.lien-federation')!;
    const bouton = panneau(env).querySelector('button')!;
    expect(federation.compareDocumentPosition(lien!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(lien!.compareDocumentPosition(bouton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('critère 1 : given le panneau du spot, when je touche le lien puis « Retour à Mes spots », then l’écran s’ouvre puis le spot est toujours choisi', async () => {
    const { env, lien } = await ouvrirDepuisLePanneau();
    const pageSpots = env.racine.querySelector('app-spots');

    lien!.click();
    await attendre(env, '17 h – 19 h 28');
    expect(env.router.url).toBe('/spots/s1/moment');
    expect(compact(ecran(env).querySelector('h1')?.textContent)).toBe(compact('Moment idéal'));
    contient(env, 'Pont de Cé · sam. 24 octobre');

    ecran(env).querySelector<HTMLElement>('[aria-label="Retour à Mes spots"]')!.click();
    await env.stabiliser();
    expect(env.router.url).toBe('/spots');
    expect(env.racine.querySelector('app-spots')).toBe(pageSpots);
    expect(compact(panneau(env).querySelector('h2')?.textContent)).toBe(compact('Pont de Cé'));
  });

  it('critère 1 : given un identifiant de spot inconnu, when j’ouvre son moment idéal, then je reviens à « Mes spots »', async () => {
    const env = await ouvrir({ url: '/spots/inconnu/moment' });

    await vi.waitFor(async () => {
      await env.stabiliser();
      expect(env.router.url).toBe('/spots');
    });
    expect(env.racine.querySelector('app-moment-ideal')).toBeNull();
  });
});

describe('MomentIdealPage : créneau du jour (US 125)', () => {
  it('critère 1 : given un spot, le sandre et des prévisions, when j’ouvre à 14 h 20, then je vois le créneau 17 h – 19 h 28 et le niveau de chaque heure à venir', async () => {
    const env = await ouvrir();

    await attendre(env, '17 h – 19 h 28');
    contient(env, 'Meilleur créneau aujourd’hui', 'Bon · dans 2 h 40, jusqu’à la fin des heures légales', 'Prévisions du 24/10 à 14 h', MENTION);
    expect(heures(env)).toEqual(compacts('14 h 20 Faible', '15 h Faible', '16 h Moyen', '17 h Bon', '18 h Bon', '19 h Bon'));
    const lien = [...ecran(env).querySelectorAll('a')].find((a) => compact(a.textContent) === compact('Site de la fédération'));
    expect(lien?.getAttribute('href')).toBe(federations.find((f) => f.departement === '49')!.url);
  });

  it('critère 1 : given les espèces du contenu, when j’ouvre, then elles sont proposées dans l’ordre et ma première favorite est cochée', async () => {
    const env = await ouvrir({ favorites: ['PER', 'SAN'] });

    await attendre(env, 'Meilleur créneau');
    expect(radios(env).map((r) => compact(r.textContent))).toEqual(compacts(...especesReelles.map((e) => e.nom)));
    expect(cochee(env)).toEqual(['Perche']);
  });

  it('critère 1 : given ni espèce choisie ni favorite, when j’ouvre, then la première espèce du contenu est cochée', async () => {
    const env = await ouvrir({ favorites: [] });

    await attendre(env, 'Meilleur créneau');
    expect(cochee(env)).toEqual(['Brochet']);
  });

  it('critère 1 : given une espèce choisie dans « Conseil », when j’ouvre, then elle est cochée, avant mes favorites', async () => {
    const env = await ouvrir({ url: '/spots', favorites: ['SAN'] });
    TestBed.inject(ConseilChoixStore).espece.set(especesReelles.find((e) => e.code === 'PER') as never);

    await env.aller('/spots/s1/moment');

    await attendre(env, 'Meilleur créneau');
    expect(cochee(env)).toEqual(['Perche']);
  });

  it('critère 1 : given l’écran ouvert à 14 h 20, when l’app revient au premier plan à 17 h 10, then les prévisions sont relues et le créneau est « en ce moment »', async () => {
    const env = await ouvrir();
    await attendre(env, '17 h – 19 h 28');
    const appels = env.previsions48h.mock.calls.length;

    vi.setSystemTime(new Date('2026-10-24T15:10:00Z'));
    document.dispatchEvent(new Event('visibilitychange'));

    await attendre(env, 'Bon · en ce moment');
    contient(env, 'Prévisions du 24/10 à 17 h');
    expect(heures(env)).toHaveLength(3);
    expect(env.previsions48h.mock.calls.length).toBeGreaterThan(appels);
  });
});

describe('MomentIdealPage : raisons (US 125)', () => {
  it('critère 2 : given le créneau du sandre, when je lis les raisons, then lumière, pression, vent et eau sont écrites comme sur la maquette', async () => {
    const env = await ouvrir();

    await attendre(env, 'Pourquoi ce créneau');
    expect(raisons(env)).toEqual(compacts(LUMIERE_SANDRE, PRESSION_BAISSE, VENT_MODERE, 'Eau à 14 °C : le sandre est en pleine activité.'));
  });

  it('critère 2 : given une pression stable et un vent faible, when je lis les raisons, then ni la pression ni le vent ne sont cités', async () => {
    const env = await ouvrir({ meteo: () => ({ vent: 5, nuages: 0, pression: 5 }) });

    await attendre(env, 'Pourquoi ce créneau');
    expect(raisons(env)).toEqual(compacts(LUMIERE_SANDRE, 'Eau à 14 °C : le sandre est en pleine activité.'));
  });

  it('critère 2 : given un ciel couvert, when je lis la lumière, then la raison parle du ciel couvert', async () => {
    const env = await ouvrir({ meteo: () => ({ ...METEO_MAQUETTE, nuages: 90 }) });

    await attendre(env, 'Pourquoi ce créneau');
    expect(raisons(env)[0]).toBe(compact('Lumière : le ciel est couvert, et le sandre chasse surtout quand il fait sombre.'));
  });

  it('critère 2 : given le matin avant le lever, when je lis la lumière, then la raison dit qu’elle est encore douce', async () => {
    const env = await ouvrir({ maintenant: A_7H });

    await attendre(env, '8 h 03 – 11 h');
    expect(raisons(env)[0]).toBe(compact('Lumière : elle est encore douce, et le sandre chasse surtout quand il fait sombre.'));
  });

  it('critère 2 : given les unités impériales, when je lis la raison de l’eau, then la température est en °F', async () => {
    const env = await ouvrir({ url: '/spots' });
    TestBed.inject(UnitesService).choisir('imperiales');

    await env.aller('/spots/s1/moment');

    await attendre(env, 'Eau à 57,2 °F : le sandre est en pleine activité.');
  });

  it('critère 2 : given une température de l’eau inconnue, when je lis le créneau, then l’écran le dit et aucune raison ne cite l’eau', async () => {
    const env = await ouvrir({ eau: null });

    await attendre(env, '17 h – 19 h 28');
    contient(env, 'Température de l’eau inconnue : le créneau est calculé sans elle, il est moins précis.');
    expect(raisons(env)).toEqual(compacts(LUMIERE_SANDRE, PRESSION_BAISSE, VENT_MODERE));
  });

  it('critère 2 : given une tendance de pression inconnue, when je lis le créneau, then l’écran le dit et ne cite pas la pression', async () => {
    const env = await ouvrir({ meteo: () => ({ ...METEO_MAQUETTE, pression: null }) });

    await attendre(env, '17 h – 19 h 28');
    contient(env, 'Tendance de la pression inconnue : le créneau est calculé sans elle, il est moins précis.');
    neContientPas(env, 'hPa');
  });
});

describe('MomentIdealPage : chaque spot, chaque espèce (US 125)', () => {
  it('critère 3 : given deux spots aux prévisions différentes, when je consulte chacun, then chaque créneau vient de la position et des conditions de son spot', async () => {
    const env = await ouvrir({ meteo: (lieu) => (lieu.latitude === 47.46 ? { ...METEO_MAQUETTE, nuages: 90 } : METEO_MAQUETTE) });
    await attendre(env, '17 h – 19 h 28');

    await env.aller('/spots');
    await env.aller('/spots/s2/moment');

    await attendre(env, '16 h – 19 h 28');
    contient(env, 'Lac de Maine · sam. 24 octobre');
    const lieux = env.previsions48h.mock.calls.map(([l]) => [l.latitude, l.longitude]);
    expect(lieux).toEqual([
      [47.43, -0.52],
      [47.46, -0.58],
    ]);
    expect(env.temperatureEauProche.mock.calls.map(([l]) => l.latitude)).toEqual([47.43, 47.46]);
  });

  it('critère 4 : given les mêmes prévisions, when je passe du sandre à la perche, then créneau, raisons et niveaux sont recalculés sans nouvelle requête', async () => {
    const env = await ouvrir();
    await attendre(env, '17 h – 19 h 28');

    await choisir(env, 'Perche');

    expect(cochee(env)).toEqual(['Perche']);
    contient(env, '14 h 20 – 17 h', 'Bon · en ce moment');
    neContientPas(env, 'jusqu’à la fin des heures légales');
    expect(raisons(env)).toEqual(
      compacts('Lumière : il fait encore bien jour, et la perche chasse à vue.', PRESSION_BAISSE, VENT_MODERE, 'Eau à 14 °C : la perche est en pleine activité.'),
    );
    expect(heures(env)).toEqual(compacts('14 h 20 Bon', '15 h Bon', '16 h Bon', '17 h Moyen', '18 h Moyen', '19 h Moyen'));
    expect(env.previsions48h).toHaveBeenCalledTimes(1);
    expect(env.temperatureEauProche).toHaveBeenCalledTimes(1);
    expect(TestBed.inject(ConseilChoixStore).espece()).toBeNull();
  });

  it('critère 4 : given le choix de l’espèce au clavier, when j’appuie sur la flèche droite, then l’espèce suivante est cochée et le créneau recalculé', async () => {
    const env = await ouvrir();
    await attendre(env, '17 h – 19 h 28');

    radios(env)
      .find((r) => r.getAttribute('aria-checked') === 'true')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await env.stabiliser();

    expect(cochee(env)).toEqual(['Perche']);
    contient(env, '14 h 20 – 17 h');
  });
});

describe('MomentIdealPage : fermetures (US 125)', () => {
  const LE_10_FEVRIER = new Date('2027-02-10T13:20:00Z');
  const LE_6_AVRIL = new Date('2027-04-06T12:20:00Z');
  const sansCreneau = (env: Env) => {
    neContientPas(env, 'Meilleur créneau', 'Les heures à venir', 'Pourquoi ce créneau');
    expect(ecran(env).querySelectorAll('li')).toHaveLength(0);
  };

  it('critère 5 : given le brochet fermé le 10/02/2027, when j’ouvre, then l’explication remplace le créneau', async () => {
    const env = await ouvrir({ maintenant: LE_10_FEVRIER, favorites: ['BRO'] });

    await attendre(env, 'Pêche du brochet fermée aujourd’hui');
    expect(statut(env)).toContain(compact('En 2e catégorie, le brochet est fermé jusqu’au vendredi 23 avril 2027. Aucun créneau n’est proposé.'));
    contient(env, 'Pont de Cé · mer. 10 février', 'À vérifier dans l’arrêté de ton département.', 'Site de la fédération');
    sansCreneau(env);
  });

  it('critère 5 : given un spot de 1re catégorie hors saison, when j’ouvre, then « Pêche fermée sur ce spot » avec la réouverture, quelle que soit l’espèce', async () => {
    const env = await ouvrir({ url: '/spots/s3/moment', maintenant: LE_10_FEVRIER, favorites: ['PER'] });

    await attendre(env, 'Pêche fermée sur ce spot');
    expect(statut(env)).toContain(compact('La 1re catégorie est hors saison. Réouverture le samedi 13 mars 2027.'));
    sansCreneau(env);
    await choisir(env, 'Sandre');
    contient(env, 'Pêche fermée sur ce spot');
    sansCreneau(env);
  });

  it('critère 5 : given une fermeture et aucune prévision (hors ligne), when j’ouvre, then la fermeture est expliquée, pas « Prévisions indisponibles »', async () => {
    const env = await ouvrir({ maintenant: LE_10_FEVRIER, favorites: ['BRO'], enLigne: false });

    await attendre(env, 'Pêche du brochet fermée aujourd’hui');
    neContientPas(env, 'Prévisions indisponibles');
  });

  it('critère 5 : given le sandre probablement fermé le 06/04/2027, when j’ouvre, then le créneau 19 h – 21 h 08 reste affiché avec l’avertissement', async () => {
    const env = await ouvrir({ maintenant: LE_6_AVRIL, meteo: () => ({ vent: 5, nuages: 0, pression: 0 }), eau: 13 });

    await attendre(env, '19 h – 21 h 08');
    const note = compact(ecran(env).querySelector('[role="note"]')?.textContent);
    expect(note).toContain(compact('Sandre probablement fermé, vérifie'));
    expect(note).toContain(compact('Regarde l’arrêté de ton département avant d’y aller.'));
    contient(env, 'mar. 6 avril', 'Bon · dans 4 h 40, jusqu’à la fin des heures légales');
    expect(heures(env)).toEqual(compacts('14 h 20 Faible', '15 h Faible', '16 h Faible', '17 h Faible', '18 h Moyen', '19 h Bon', '20 h Bon', '21 h Bon'));
  });

  it('critère 5 : given le black-bass au printemps, when j’ouvre, then « Black-bass : vérifie ton département » accompagne l’écran', async () => {
    const env = await ouvrir({ maintenant: LE_6_AVRIL, favorites: ['BBG'] });

    await attendre(env, 'Black-bass : vérifie ton département');
    contient(env, 'Regarde l’arrêté de ton département avant d’y aller.');
  });

  it('critère 5 : given 5 h du matin, when j’ouvre, then aucune heure avant le début des heures légales n’est proposée', async () => {
    const env = await ouvrir({ maintenant: new Date('2026-10-24T03:00:00Z') });

    await attendre(env, '8 h 03 – 11 h');
    expect(heures(env)[0].startsWith('8h03')).toBe(true);
    neContientPas(env, '5 h –');
  });
});

describe('MomentIdealPage : aucune heure favorable ou autorisée (US 125)', () => {
  it('critère 6 : given 20 h 30, when j’ouvre, then « C’est fini pour aujourd’hui », sans créneau ni heures', async () => {
    const env = await ouvrir({ maintenant: new Date('2026-10-24T18:30:00Z') });

    await attendre(env, 'C’est fini pour aujourd’hui');
    expect(statut(env)).toContain(compact('Les heures légales se sont terminées à 19 h 28. Reviens demain pour le prochain créneau.'));
    contient(env, 'À vérifier dans l’arrêté de ton département.', 'Site de la fédération');
    neContientPas(env, 'Meilleur créneau', 'Les heures à venir');
  });

  it('critère 6 : given le silure dans une eau à 11 °C, when j’ouvre, then le message dit qu’aucune heure n’est favorable et pourquoi, les niveaux restant visibles', async () => {
    const env = await ouvrir({ url: '/spots/s2/moment', favorites: ['SIL'], eau: 11 });

    await attendre(env, 'Pas de bon créneau aujourd’hui');
    expect(statut(env)).toContain(compact('Aucune des heures qui restent n’est favorable au silure.'));
    expect(statut(env)).toContain(compact('Pourquoi : l’eau à 11 °C est trop froide pour lui, il ne mange presque plus.'));
    expect(heures(env)).toEqual(compacts('14 h 20 Faible', '15 h Faible', '16 h Faible', '17 h Faible', '18 h Faible', '19 h Faible'));
    neContientPas(env, 'Meilleur créneau', 'Pourquoi ce créneau');
  });

  it('critère 6 : given un vent fort toute la journée, when j’ouvre, then aucun créneau n’est présenté comme idéal et le vent est nommé', async () => {
    const env = await ouvrir({ meteo: () => ({ vent: 35, nuages: 0, pression: 0 }) });

    await attendre(env, 'Pas de bon créneau aujourd’hui');
    contient(env, 'favorable au sandre', 'le vent est fort (35 km/h), il gêne la pêche.');
    neContientPas(env, 'Meilleur créneau');
  });
});

describe('MomentIdealPage : hors ligne et panne (US 125)', () => {
  it('critère 7 : given des prévisions lues à 7 h puis le mode avion, when j’ouvre à 14 h 20, then le créneau est calculé avec elles et leur date est affichée', async () => {
    const fabrique = new IDBFactory();
    await consulterA7h(fabrique);

    const env = await ouvrir({ fabrique, enLigne: false });

    await attendre(env, '17 h – 19 h 28');
    contient(env, 'Hors ligne : prévisions mises à jour le 24/10 à 7 h', 'Eau à 14 °C : le sandre est en pleine activité.');
    expect(env.previsions48h).not.toHaveBeenCalled();
  });

  it('critère 7 : given seulement « Ma sortie » préparée à 7 h puis le mode avion, when j’ouvre, then le créneau est calculé avec la sortie préparée', async () => {
    const fabrique = new IDBFactory();
    const avant = await ouvrir({ url: '/spots', fabrique, maintenant: A_7H });
    expect((await TestBed.inject(SortieService).preparer({ latitude: 47.43, longitude: -0.52 })).statut).toBe('prete');
    fermer(avant);

    const env = await ouvrir({ fabrique, enLigne: false });

    await attendre(env, '17 h – 19 h 28');
    contient(env, 'Hors ligne : prévisions mises à jour le 24/10 à 7 h');
  });

  it('critère 7 : given des prévisions en cache et la météo en panne, when j’ouvre en ligne, then elles servent, avec leur date de mise à jour', async () => {
    const fabrique = new IDBFactory();
    await consulterA7h(fabrique);

    const env = await ouvrir({ fabrique, etat: 'panne' });

    await attendre(env, '17 h – 19 h 28');
    contient(env, 'Prévisions mises à jour le 24/10 à 7 h');
    neContientPas(env, 'Hors ligne :', 'Prévisions du 24/10');
  });

  it('critère 8 : given hors ligne sans rien en cache, when j’ouvre, then « Prévisions indisponibles » et « Réessayer », sans créneau', async () => {
    const env = await ouvrir({ enLigne: false });

    await attendre(env, 'Prévisions indisponibles');
    expect(statut(env)).toContain(compact('Impossible de calculer un créneau sans elles. Vérifie ta connexion, puis réessaie.'));
    expect([...ecran(env).querySelectorAll('button')].some((b) => compact(b.textContent) === 'Réessayer')).toBe(true);
    neContientPas(env, 'Meilleur créneau', 'Les heures à venir');
  });

  it('critère 8 : given un cache qui ne couvre plus aujourd’hui, when j’ouvre hors ligne trois jours plus tard, then « Prévisions indisponibles »', async () => {
    const fabrique = new IDBFactory();
    await consulterA7h(fabrique);

    const env = await ouvrir({ fabrique, enLigne: false, maintenant: new Date('2026-10-27T13:20:00Z') });

    await attendre(env, 'Prévisions indisponibles');
    neContientPas(env, 'Meilleur créneau');
  });

  it('critère 8 : given la météo en panne sans cache, when je touche « Réessayer » après le retour de la météo, then le créneau s’affiche', async () => {
    const env = await ouvrir({ etat: 'panne' });
    await attendre(env, 'Prévisions indisponibles');

    env.etat.meteo = undefined;
    [...ecran(env).querySelectorAll('button')].find((b) => compact(b.textContent) === 'Réessayer')!.click();

    await attendre(env, '17 h – 19 h 28');
    neContientPas(env, 'Prévisions indisponibles');
  });

  it('critère 8 : given des prévisions qui tardent, when j’ouvre, then « Lecture des prévisions… » et aucun créneau', async () => {
    const env = await ouvrir({ etat: 'attente' });

    await attendre(env, 'Lecture des prévisions…');
    expect(statut(env)).toContain(compact('Lecture des prévisions…'));
    neContientPas(env, 'Meilleur créneau', 'Prévisions indisponibles');
  });
});
