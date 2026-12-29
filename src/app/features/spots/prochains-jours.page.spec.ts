/*
 * US 126 : comparer les meilleurs créneaux des prochains jours. Maquette validée : docs/maquettes/us-126-prochains-jours.html
 * (vues A à J). PLAN §3, §4, §6, §7, §8.
 *
 * Les tests passent par l'app réelle (App + routes), comme ceux de l'US 125 : /spots/:id/moment, /spots/:id/jours et
 * /spots/:id/jours/AAAA-MM-JJ. Mêmes doubles aux frontières que moment-ideal.page.spec.ts ; le double de WeatherProvider rend
 * 49 heures sans `jusqua`, et les heures de l'heure en cours à `jusqua` sinon, sans les heures incomplètes.
 *
 * Contrat du DOM : la liste est `app-prochains-jours` (h1 « Prochains jours », radiogroup « Espèce », un `li` par jour et aucun autre,
 * une carte consultable est un `a[href]`, un jour sans prévisions n'en a pas, le meilleur porte le texte « Meilleur jour ») ;
 * le jour ouvert est `app-moment-ideal`, seul dans la page. Lien d'entrée « Prochains jours » ; retours « Retour à Moment idéal »
 * et « Retour à Prochains jours ». Les textes sont comparés sans aucun espace.
 *
 * Temps : faux timers sur `Date`. Créneaux attendus : calculés avec les règles réelles (soleil de Pont de Cé, contenu publié),
 * pas avec les horaires d'exemple de la maquette. Le 25/10/2026 passe à l'heure d'hiver.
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

const HEURE_MS = 3_600_000;
const A_14H20 = new Date('2026-10-24T12:20:00Z');
const A_7H = new Date('2026-10-24T05:00:00Z');
/** Le 23/01/2027 à 14 h 20 : la fermeture du brochet commence le lundi 25. */
const LE_23_JANVIER = new Date('2027-01-23T13:20:00Z');

const spot = (id: string, nom: string, lat: number, lng: number, categorie: 1 | 2 = 2): DocumentSpot => ({
  id,
  data: { nom, lat, lng, categorie, milieu: 'riviere', departement: '49', prive: true },
});
const PONT = spot('s1', 'Pont de Cé', 47.43, -0.52);
const LAC = spot('s2', 'Lac de Maine', 47.46, -0.58);
const GUE = spot('s3', 'Gué de la Sarthe', 47.8, -0.3, 1);

interface Meteo {
  vent: number;
  nuages: number;
  pression: number | null;
}
/** Les conditions de la maquette : le sandre est « bon » quand la lumière est faible. */
const BELLE: Meteo = { vent: 15, nuages: 0, pression: -7 };
/** « Bon » aussi à lumière faible, mais de justesse. */
const NEUTRE: Meteo = { vent: 5, nuages: 0, pression: 0 };
/** Vent fort et pression en hausse : le sandre ne dépasse jamais « moyen ». */
const MEDIOCRE: Meteo = { vent: 35, nuages: 0, pression: 8 };

/** Le jour (UTC, celui de Paris aux heures de pêche) d'une heure. */
const jourDe = (heure: Date) => heure.toISOString().slice(0, 10);
/** Des conditions par jour ; `BELLE` pour les jours non cités. */
const parJour = (jours: Record<string, Meteo>) => (heure: Date) => jours[jourDe(heure)] ?? BELLE;
/** Des heures sans prévisions. */
const sauf =
  (...absentes: string[]) =>
  (heure: Date) =>
    absentes.some((a) => new Date(a).getTime() === heure.getTime()) ? null : BELLE;

interface Options {
  url?: string;
  maintenant?: Date;
  enLigne?: boolean;
  fabrique?: IDBFactory;
  favorites?: string[];
  /** Les conditions d'une heure ; `null` : heure incomplète chez le fournisseur. */
  meteo?: (heure: Date) => Meteo | null;
  etat?: 'panne' | 'attente';
  eau?: number | null;
}

async function ouvrir(options: Options = {}) {
  const { url = '/spots/s1/jours', maintenant = A_14H20, enLigne = true, fabrique = new IDBFactory(), favorites = ['SAN'], meteo = () => BELLE, eau = 14 } = options;
  localStorage.setItem('leurio.onboarding', JSON.stringify({ niveau: 'debutant', especesFavorites: favorites }));
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(maintenant);
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(enLigne);
  const previsions48h = vi.fn(async (lieu: Lieu, jusqua?: Date) => {
    void lieu;
    if (options.etat === 'attente') return new Promise<never>(() => undefined);
    if (options.etat === 'panne' || !navigator.onLine) return { disponible: false as const };
    const debut = Math.floor(Date.now() / HEURE_MS) * HEURE_MS;
    const nombre = jusqua ? Math.floor((jusqua.getTime() - debut) / HEURE_MS) + 1 : 49;
    const heures = Array.from({ length: nombre }, (_, i) => new Date(debut + i * HEURE_MS)).flatMap((heure) => {
      const m = meteo(heure);
      if (!m) return [];
      return [
        {
          disponible: true as const,
          heure,
          pressionHpa: 1010,
          pressionTendance48h: m.pression === null ? { disponible: false as const } : { disponible: true as const, ecartHpa: m.pression },
          couvertureNuageusePct: m.nuages,
          ventKmh: m.vent,
          temperatureAirC: 12,
        },
      ];
    });
    // Sans `jusqua`, une heure incomplète rend tout indisponible.
    return !jusqua && heures.length < nombre ? { disponible: false as const } : { disponible: true as const, heures };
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
  return { fixture, racine, router, stabiliser, aller, previsions48h };
}
type Env = Awaited<ReturnType<typeof ouvrir>>;

const compact = (t: string | null | undefined): string => (t ?? '').replace(/[\s\u00a0\u202f]/g, '');
const compacts = (...t: string[]) => t.map(compact);
/** L'adresse sans ses paramètres. */
const chemin = (env: Env): string => env.router.url.split('?')[0];

function element(env: Env, selecteur: 'app-prochains-jours' | 'app-moment-ideal'): HTMLElement {
  const e = env.racine.querySelector<HTMLElement>(selecteur);
  if (!e) throw new Error(`« ${selecteur} » n'est pas affiché (adresse : ${env.router.url})`);
  return e;
}
const liste = (env: Env) => element(env, 'app-prochains-jours');
const jourOuvert = (env: Env) => element(env, 'app-moment-ideal');

async function attendreDans(env: Env, ecran: (env: Env) => HTMLElement, attendu: string): Promise<void> {
  await vi.waitFor(async () => {
    await env.stabiliser();
    expect(compact(ecran(env).textContent)).toContain(compact(attendu));
  });
}
const contient = (e: HTMLElement, ...attendus: string[]) => attendus.forEach((a) => expect(compact(e.textContent)).toContain(compact(a)));
const neContientPas = (e: HTMLElement, ...absents: string[]) => absents.forEach((a) => expect(compact(e.textContent)).not.toContain(compact(a)));

/** Les trois cartes, une fois la lecture terminée. */
async function cartes(env: Env): Promise<HTMLElement[]> {
  await vi.waitFor(async () => {
    await env.stabiliser();
    expect(liste(env).querySelectorAll('li')).toHaveLength(3);
    expect(compact(liste(env).textContent)).not.toContain(compact('Lecture des prévisions'));
  });
  return [...liste(env).querySelectorAll<HTMLElement>('li')];
}
/** Les numéros (0 = aujourd'hui) des cartes mises en évidence. */
const meilleurs = (jours: HTMLElement[]): number[] => jours.flatMap((c, i) => (compact(c.textContent).includes(compact('Meilleur jour')) ? [i] : []));

async function toucher(env: Env, carte: HTMLElement): Promise<void> {
  const lien = carte.querySelector<HTMLElement>('a[href]');
  if (!lien) throw new Error(`carte sans lien : ${carte.textContent}`);
  lien.click();
  await env.stabiliser();
}
async function retour(env: Env, ecran: HTMLElement, nom: string): Promise<void> {
  const bouton = ecran.querySelector<HTMLElement>(`[aria-label="${nom}"]`);
  if (!bouton) throw new Error(`pas de « ${nom} »`);
  bouton.click();
  await env.stabiliser();
}

function lignes(env: Env, titre: string): string[] {
  const h2 = [...jourOuvert(env).querySelectorAll('h2')].find((h) => compact(h.textContent) === compact(titre));
  if (!h2) throw new Error(`pas de titre « ${titre} »`);
  return [...h2.parentElement!.querySelectorAll('li')].map((li) => compact(li.textContent));
}

const radios = (e: HTMLElement) => [...e.querySelectorAll<HTMLElement>('[role="radiogroup"][aria-label="Espèce"] [role="radio"]')];
const cochee = (e: HTMLElement) => radios(e).filter((r) => r.getAttribute('aria-checked') === 'true').map((r) => compact(r.textContent));
async function choisir(env: Env, e: HTMLElement, nom: string): Promise<void> {
  const radio = radios(e).find((r) => compact(r.textContent) === compact(nom));
  if (!radio) throw new Error(`pas d'espèce « ${nom} »`);
  radio.click();
  await env.stabiliser();
}
const statut = (e: HTMLElement): string => compact([...e.querySelectorAll('[role="status"]')].map((x) => x.textContent).join(' '));

function fermer(env: Env): void {
  env.fixture.destroy();
  TestBed.resetTestingModule();
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
}

/** Une ouverture de « Moment idéal » en ligne à 7 h le 24/10 : sa lecture des prévisions est gardée sur le téléphone. */
async function consulterA7h(fabrique: IDBFactory): Promise<void> {
  const env = await ouvrir({ url: '/spots/s1/moment', fabrique, maintenant: A_7H });
  await attendreDans(env, jourOuvert, 'Prévisions du 24/10 à 7 h');
  fermer(env);
}

afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
});

const MENTION = 'Heures légales et fermetures : à vérifier dans l’arrêté de ton département.';
const FIABILITE = 'Plus le jour est loin, moins la prévision est fiable.';
const NOTE_SANDRE = 'Sandre probablement fermé, vérifie';
const PRESSION_BAISSE = 'Pression : elle baisse (−7 hPa en 48 h), le poisson est souvent plus actif avant une perturbation. C’est un indice.';
const VENT_MODERE = 'Vent : modéré (15 km/h), il ride la surface et rend le poisson moins méfiant.';
const EAU = 'Eau à 14 °C : le sandre est en pleine activité.';

describe('Prochains jours : entrée, liste et retour (US 126, critère 1)', () => {
  it('critère 1 : given le moment idéal d’un spot, when je touche « Prochains jours », then la liste des jours s’ouvre, puis « Retour à Moment idéal » y ramène', async () => {
    const env = await ouvrir({ url: '/spots/s1/moment' });
    await attendreDans(env, jourOuvert, '17 h – 19 h 28');

    const lien = [...jourOuvert(env).querySelectorAll<HTMLElement>('a[href]')].find((a) => compact(a.textContent) === compact('Prochains jours'));
    expect(lien, 'lien « Prochains jours » absent du moment idéal').toBeDefined();
    lien!.click();
    await cartes(env);

    expect(chemin(env)).toBe('/spots/s1/jours');
    expect(compact(liste(env).querySelector('h1')?.textContent)).toBe(compact('Prochains jours'));
    contient(liste(env), 'Pont de Cé');

    await retour(env, liste(env), 'Retour à Moment idéal');
    await attendreDans(env, jourOuvert, '17 h – 19 h 28');
    expect(chemin(env)).toBe('/spots/s1/moment');
  });

  // Placement validé par le propriétaire après la maquette : le lien reste là quand aucun créneau n'est à montrer aujourd'hui.
  const SANS_CRENEAU: [string, Options, string][] = [
    ['les heures légales terminées', { maintenant: new Date('2026-10-24T18:30:00Z') }, 'C’est fini pour aujourd’hui'],
    ['le brochet fermé aujourd’hui', { maintenant: new Date('2027-01-25T13:20:00Z'), favorites: ['BRO'] }, 'Pêche du brochet fermée aujourd’hui'],
    ['des prévisions indisponibles', { etat: 'panne' }, 'Prévisions indisponibles'],
  ];
  for (const [cas, options, message] of SANS_CRENEAU) {
    it(`critère 1 : given ${cas}, when j’ouvre le moment idéal, then « Prochains jours » suit le message et ouvre la liste`, async () => {
      const env = await ouvrir({ ...options, url: '/spots/s1/moment' });
      await attendreDans(env, jourOuvert, message);

      const liens = [...jourOuvert(env).querySelectorAll<HTMLElement>('a[href]')].filter((a) => compact(a.textContent) === compact('Prochains jours'));
      expect(liens).toHaveLength(1);
      expect(liens[0].closest('[role="status"]')).toBeNull();
      liens[0].click();
      await env.stabiliser();
      expect(chemin(env)).toBe('/spots/s1/jours');
    });
  }

  it('critère 1 : given un jour ouvert depuis la liste sans prévisions, when il s’affiche, then il ne propose pas « Prochains jours »', async () => {
    const env = await ouvrir({ url: '/spots/s1/jours/2026-10-25', etat: 'panne' });
    await attendreDans(env, jourOuvert, 'Prévisions indisponibles');

    const textes = [...jourOuvert(env).querySelectorAll('a[href]')].map((a) => compact(a.textContent));
    expect(textes).not.toContain(compact('Prochains jours'));
  });

  it('critère 1 : given des prévisions sur trois jours, when j’ouvre la liste, then aujourd’hui, demain et le jour d’après ont chacun leur meilleur créneau et son niveau', async () => {
    const env = await ouvrir({ meteo: parJour({ '2026-10-26': MEDIOCRE }) });
    const [aujourdhui, demain, apres] = await cartes(env);

    contient(aujourdhui, 'Aujourd’hui · sam. 24 octobre', '17 h – 19 h 28', 'Bon');
    contient(demain, 'Demain · dim. 25 octobre', '7 h 05 – 10 h', 'Bon');
    contient(apres, 'Lun. 26 octobre', '7 h 06 – 10 h', 'Moyen');
    neContientPas(apres, 'Bon');
    contient(liste(env), 'Prévisions du 24/10 à 14 h', FIABILITE, MENTION, 'Site de la fédération');
    expect(cochee(liste(env))).toEqual(['Sandre']);
  });

  it('critère 1 : given 14 h 20, when la liste lit les prévisions, then elle les demande jusqu’à la fin du 3e jour à Paris, changement d’heure compris', async () => {
    const env = await ouvrir();
    await cartes(env);

    const jusqua = env.previsions48h.mock.calls.at(-1)![1];
    // Le 26/10 à Paris : sa dernière heure pleine est 22:00Z, il finit à 23:00Z.
    expect(jusqua?.getTime()).toBeGreaterThanOrEqual(Date.parse('2026-10-26T22:00:00Z'));
    expect(jusqua?.getTime()).toBeLessThanOrEqual(Date.parse('2026-10-26T23:00:00Z'));
  });

  it('critère 1 : given le passage à l’heure d’été dans la période, when la liste lit les prévisions, then elle s’arrête à la fin du 3e jour à Paris', async () => {
    const env = await ouvrir({ maintenant: new Date('2027-03-26T13:20:00Z'), favorites: ['PER'] });
    const jours = await cartes(env);

    contient(jours[2], 'Dim. 28 mars');
    const jusqua = env.previsions48h.mock.calls.at(-1)![1];
    expect(jusqua?.getTime()).toBeGreaterThanOrEqual(Date.parse('2027-03-28T21:00:00Z'));
    expect(jusqua?.getTime()).toBeLessThanOrEqual(Date.parse('2027-03-28T22:00:00Z'));
  });

  it('critère 1 : given les heures légales d’aujourd’hui terminées, when j’ouvre la liste, then aujourd’hui dit « C’est fini pour aujourd’hui » et les autres jours restent', async () => {
    const env = await ouvrir({ maintenant: new Date('2026-10-24T18:30:00Z') });
    const [aujourdhui, demain, apres] = await cartes(env);

    contient(aujourdhui, 'Aujourd’hui · sam. 24 octobre', 'C’est fini pour aujourd’hui');
    neContientPas(aujourdhui, 'Bon', 'Meilleur jour');
    contient(demain, '7 h 05 – 10 h', 'Meilleur jour');
    contient(apres, '7 h 06 – 10 h');
  });

  it('critère 1 : given la perche choisie sur le moment idéal, when j’ouvre les prochains jours, then l’espèce choisie me suit, et au retour aussi', async () => {
    const env = await ouvrir({ url: '/spots/s1/moment' });
    await attendreDans(env, jourOuvert, '17 h – 19 h 28');
    await choisir(env, jourOuvert(env), 'Perche');

    [...jourOuvert(env).querySelectorAll<HTMLElement>('a[href]')].find((a) => compact(a.textContent) === compact('Prochains jours'))?.click();
    const [, demain] = await cartes(env);

    expect(env.router.url).toBe('/spots/s1/jours?espece=PER');
    expect(cochee(liste(env))).toEqual(['Perche']);
    contient(demain, '10 h – 16 h');

    await retour(env, liste(env), 'Retour à Moment idéal');
    await attendreDans(env, jourOuvert, '14 h 20 – 17 h');
    expect(cochee(jourOuvert(env))).toEqual(['Perche']);
  });

  it('critère 1 : given la liste du sandre, when je choisis la perche, then les créneaux des jours sont recalculés', async () => {
    const env = await ouvrir();
    await cartes(env);

    await choisir(env, liste(env), 'Perche');
    const [aujourdhui, demain] = await cartes(env);

    expect(cochee(liste(env))).toEqual(['Perche']);
    expect(env.router.url).toContain('espece=PER');
    contient(aujourdhui, '14 h 20 – 17 h');
    contient(demain, '10 h – 16 h');
  });
});

describe('Prochains jours : le meilleur jour (US 126, critère 2)', () => {
  it('critère 2 : given les mêmes conditions chaque jour, when je consulte la liste, then un seul jour porte « Meilleur jour » en toutes lettres : celui qui dépasse le plus le seuil', async () => {
    const env = await ouvrir();

    // Demain : 7 h 05 – 10 h dépasse plus le seuil que le reste d'aujourd'hui et que le 26.
    expect(meilleurs(await cartes(env))).toEqual([1]);
  });

  it('critère 2 : given un 3e jour bien meilleur au même niveau, when je consulte la liste, then il est le meilleur, pas le plus proche', async () => {
    const env = await ouvrir({ meteo: parJour({ '2026-10-24': NEUTRE, '2026-10-25': NEUTRE }) });

    expect(meilleurs(await cartes(env))).toEqual([2]);
  });

  it('critère 2 : given deux jours exactement à égalité, when je consulte la liste, then le plus proche est mis en évidence', async () => {
    // La perche, à midi : 10 h – 16 h le 25 comme le 26, au même score.
    const env = await ouvrir({ favorites: ['PER'] });
    const jours = await cartes(env);

    contient(jours[1], '10 h – 16 h');
    contient(jours[2], '10 h – 16 h');
    expect(meilleurs(jours)).toEqual([1]);
  });

  it('critère 2 : given un seul jour « Bon » parmi des jours « Moyen » plus longs, when je consulte la liste, then le niveau l’emporte', async () => {
    const env = await ouvrir({ meteo: parJour({ '2026-10-24': MEDIOCRE, '2026-10-25': NEUTRE, '2026-10-26': MEDIOCRE }) });
    const jours = await cartes(env);

    contient(jours[0], '17 h – 19 h 28', 'Moyen');
    contient(jours[1], 'Bon');
    contient(jours[2], 'Moyen');
    expect(meilleurs(jours)).toEqual([1]);
  });

  it('critère 2 : given des jours « Moyen » seulement, when je consulte la liste puis le moment idéal, then un jour « Moyen » est le meilleur et le moment idéal reste sans bon créneau', async () => {
    const env = await ouvrir({ meteo: () => MEDIOCRE });
    const jours = await cartes(env);

    jours.forEach((c) => contient(c, 'Moyen'));
    expect(meilleurs(jours)).toHaveLength(1);

    await env.aller('/spots/s1/moment');
    await attendreDans(env, jourOuvert, 'Pas de bon créneau aujourd’hui');
    neContientPas(jourOuvert(env), 'Meilleur créneau');
  });

  it('critère 2 : given aucune heure favorable au silure sur les trois jours, when je consulte la liste, then chaque jour le dit et aucun n’est mis en évidence', async () => {
    const env = await ouvrir({ url: '/spots/s2/jours', favorites: ['SIL'], eau: 11 });
    const jours = await cartes(env);

    jours.forEach((c) => {
      contient(c, 'Pas de bon créneau');
      neContientPas(c, 'Bon ·', 'Moyen');
    });
    expect(meilleurs(jours)).toEqual([]);
  });

  it('critère 2 : given un jour « probablement fermé » au même niveau que des jours sûrs, when je consulte la liste, then un jour sûr est préféré et l’avertissement reste sur le jour concerné', async () => {
    // Le 25 dépasse le plus le seuil, mais le sandre y est probablement fermé : le 24 vient ensuite.
    const env = await ouvrir({ maintenant: LE_23_JANVIER });
    const jours = await cartes(env);

    expect(meilleurs(jours)).toEqual([1]);
    contient(jours[2], '8 h 06 – 11 h', 'Bon', NOTE_SANDRE);
    neContientPas(jours[0], NOTE_SANDRE);
    neContientPas(jours[1], NOTE_SANDRE);
  });

  it('critère 2 : given seul un jour « probablement fermé » au meilleur niveau, when je consulte la liste, then il peut être le meilleur', async () => {
    const env = await ouvrir({ maintenant: LE_23_JANVIER, meteo: parJour({ '2027-01-23': MEDIOCRE, '2027-01-24': MEDIOCRE }) });
    const jours = await cartes(env);

    expect(meilleurs(jours)).toEqual([2]);
    contient(jours[2], NOTE_SANDRE);
  });
});

describe('Prochains jours : un jour ouvert (US 126, critère 3)', () => {
  /** Demain : matinée médiocre, puis les conditions de la maquette à partir de midi. */
  const soirDeDemain = (heure: Date) => (jourDe(heure) === '2026-10-25' && heure.getUTCHours() < 11 ? MEDIOCRE : BELLE);

  it('critère 3 : given la liste, when je sélectionne demain, then je vois son meilleur créneau, ses raisons et le niveau de toutes ses heures légales', async () => {
    const env = await ouvrir({ meteo: soirDeDemain });
    const [, demain] = await cartes(env);
    contient(demain, '16 h – 18 h 26', 'Bon');

    await toucher(env, demain);
    await attendreDans(env, jourOuvert, '16 h – 18 h 26');

    expect(chemin(env)).toBe('/spots/s1/jours/2026-10-25');
    expect(env.racine.querySelectorAll('app-moment-ideal')).toHaveLength(1);
    contient(jourOuvert(env), 'Pont de Cé · dim. 25 octobre', 'Meilleur créneau demain', 'Bon · jusqu’à la fin des heures légales', 'Prévisions du 24/10 à 14 h', MENTION);
    expect(lignes(env, 'Pourquoi ce créneau')).toEqual(
      compacts('Lumière : elle baisse à partir de 16 h, et le sandre chasse surtout quand il fait sombre.', PRESSION_BAISSE, VENT_MODERE, EAU),
    );
    expect(lignes(env, 'Les heures de la journée')).toEqual(
      compacts(
        '7 h 05 Moyen', '8 h Moyen', '9 h Moyen', '10 h Faible', '11 h Faible', '12 h Faible',
        '13 h Faible', '14 h Faible', '15 h Moyen', '16 h Bon', '17 h Bon', '18 h Bon',
      ),
    );
  });

  it('critère 3 : given un jour ouvert, when je touche « Retour à Prochains jours », then la liste revient', async () => {
    const env = await ouvrir();
    await toucher(env, (await cartes(env))[2]);
    await attendreDans(env, jourOuvert, '7 h 06 – 10 h');
    contient(jourOuvert(env), 'Pont de Cé · lun. 26 octobre', 'Meilleur créneau');
    neContientPas(jourOuvert(env), 'aujourd’hui', 'Bon · dans');

    await retour(env, jourOuvert(env), 'Retour à Prochains jours');

    await cartes(env);
    expect(chemin(env)).toBe('/spots/s1/jours');
  });

  it('critère 3 : given un jour « Moyen » dans la liste, when je l’ouvre, then il montre le même créneau et le même niveau, avec ses raisons', async () => {
    const env = await ouvrir({ meteo: () => MEDIOCRE });
    await toucher(env, (await cartes(env))[1]);
    await attendreDans(env, jourOuvert, '7 h 05 – 10 h');

    contient(jourOuvert(env), 'Moyen');
    neContientPas(jourOuvert(env), 'Pas de bon créneau');
    expect(lignes(env, 'Pourquoi ce créneau')).toEqual(
      compacts(
        'Lumière : elle est encore douce, et le sandre chasse surtout quand il fait sombre.',
        'Pression : elle monte (+8 hPa en 48 h), le poisson est souvent plus méfiant. C’est un indice.',
        'Vent : fort (35 km/h), il gêne la pêche.',
        EAU,
      ),
    );
  });

  it('critère 3 : given aujourd’hui « Moyen » dans la liste, when je l’ouvre, then il montre ce créneau « Moyen »', async () => {
    const env = await ouvrir({ meteo: () => MEDIOCRE });
    await toucher(env, (await cartes(env))[0]);
    await attendreDans(env, jourOuvert, '17 h – 19 h 28');

    expect(chemin(env)).toBe('/spots/s1/jours/2026-10-24');
    contient(jourOuvert(env), 'Meilleur créneau aujourd’hui', 'Moyen');
    neContientPas(jourOuvert(env), 'Pas de bon créneau');
  });

  it('critère 3 : given un jour sans heure favorable, when je l’ouvre, then ses heures et la raison sont affichées', async () => {
    const env = await ouvrir({ url: '/spots/s2/jours', favorites: ['SIL'], eau: 11 });
    await toucher(env, (await cartes(env))[1]);
    await attendreDans(env, jourOuvert, 'Pas de bon créneau');

    contient(jourOuvert(env), 'Pourquoi : l’eau à 11 °C est trop froide pour lui, il ne mange presque plus.');
    neContientPas(jourOuvert(env), 'Pas de bon créneau aujourd’hui', 'Meilleur créneau');
    expect(lignes(env, 'Les heures de la journée')).toHaveLength(12);
  });

  it('critère 3 : given la perche choisie dans la liste, when j’ouvre un jour, change d’espèce puis reviens, then l’espèce me suit à chaque écran', async () => {
    const env = await ouvrir();
    await cartes(env);
    await choisir(env, liste(env), 'Perche');

    await toucher(env, (await cartes(env))[1]);
    await attendreDans(env, jourOuvert, '10 h – 16 h');
    expect(env.router.url).toBe('/spots/s1/jours/2026-10-25?espece=PER');
    expect(cochee(jourOuvert(env))).toEqual(['Perche']);

    await choisir(env, jourOuvert(env), 'Sandre');
    await attendreDans(env, jourOuvert, '7 h 05 – 10 h');
    await retour(env, jourOuvert(env), 'Retour à Prochains jours');

    await cartes(env);
    expect(env.router.url).toBe('/spots/s1/jours?espece=SAN');
    expect(cochee(liste(env))).toEqual(['Sandre']);
  });

  it.each(['abc', '2026-02-30', '2026-10-23', '2026-10-27'])(
    'critère 3 : given le jour « %s » dans l’adresse (invalide ou hors des trois jours), when je l’ouvre, then je reviens à la liste',
    async (jour) => {
      const env = await ouvrir({ url: `/spots/s1/jours/${jour}` });

      await cartes(env);
      expect(chemin(env)).toBe('/spots/s1/jours');
      expect(env.racine.querySelector('app-moment-ideal')).toBeNull();
    },
  );
});

describe('Prochains jours : jour interdit (US 126, critère 4)', () => {
  it('critère 4 : given la fermeture du brochet qui commence le 25/01, when je consulte la liste le 23, then le 25 est « Pêche interdite » avec l’explication et n’est pas le meilleur', async () => {
    // Le 25 aurait le meilleur créneau : la fermeture l'écarte.
    const env = await ouvrir({ maintenant: LE_23_JANVIER, favorites: ['BRO'] });
    const [aujourdhui, demain, ferme] = await cartes(env);

    contient(aujourdhui, '15 h – 18 h 19', 'Bon');
    contient(demain, '8 h 07 – 12 h', 'Bon');
    contient(ferme, 'Lun. 25 janvier', 'Pêche interdite', 'En 2e catégorie, le brochet est fermé du 25 janvier au vendredi 23 avril 2027.');
    neContientPas(ferme, 'Bon', 'Moyen', '8 h 06');
    expect(meilleurs([aujourdhui, demain, ferme])).toEqual([1]);
  });

  it('critère 4 : given le jour interdit, when je le touche, then l’explication s’affiche, sans créneau ni heures', async () => {
    const env = await ouvrir({ maintenant: LE_23_JANVIER, favorites: ['BRO'] });
    await toucher(env, (await cartes(env))[2]);
    await attendreDans(env, jourOuvert, 'vendredi 23 avril 2027');

    expect(chemin(env)).toBe('/spots/s1/jours/2027-01-25');
    expect(statut(jourOuvert(env))).toContain(compact('En 2e catégorie, le brochet est fermé'));
    neContientPas(jourOuvert(env), 'Meilleur créneau', 'Les heures de la journée', 'Pourquoi ce créneau');
    expect(jourOuvert(env).querySelectorAll('li')).toHaveLength(0);
  });

  it('critère 4 : given la 1re catégorie qui ferme pendant la période, when je consulte la liste, then seul le jour hors saison est interdit', async () => {
    const env = await ouvrir({ url: '/spots/s3/jours', maintenant: new Date('2027-09-18T12:20:00Z'), favorites: ['PER'] });
    const [aujourdhui, demain, ferme] = await cartes(env);

    neContientPas(aujourdhui, 'Pêche interdite');
    neContientPas(demain, 'Pêche interdite');
    contient(ferme, 'Lun. 20 septembre', 'Pêche interdite', 'La 1re catégorie est hors saison.');
    expect(meilleurs([ferme])).toEqual([]);
  });

  it('critère 4 : given trois jours interdits et aucun réseau, when je consulte la liste, then chaque jour est interdit, aucun n’est le meilleur ni « indisponible »', async () => {
    const env = await ouvrir({ url: '/spots/s3/jours', maintenant: new Date('2027-02-10T13:20:00Z'), enLigne: false });
    const jours = await cartes(env);

    jours.forEach((c) => contient(c, 'Pêche interdite', 'La 1re catégorie est hors saison.'));
    expect(meilleurs(jours)).toEqual([]);
    neContientPas(liste(env), 'Prévisions indisponibles');
  });
});

describe('Prochains jours : prévisions absentes ou incomplètes (US 126, critère 5)', () => {
  it('critère 5 : given une heure légale manquante le 3e jour, when je consulte la liste, then ce jour affiche « Prévisions indisponibles » et les autres restent consultables', async () => {
    // La nuit du 25 (hors heures légales) manque aussi : ce jour-là n'en souffre pas.
    const env = await ouvrir({ meteo: sauf('2026-10-25T01:00:00Z', '2026-10-26T11:00:00Z') });
    const [aujourdhui, demain, apres] = await cartes(env);

    contient(apres, 'Lun. 26 octobre', 'Prévisions indisponibles');
    neContientPas(apres, 'Bon', 'Moyen', 'Meilleur jour');
    expect(apres.querySelector('a[href]')).toBeNull();
    contient(aujourdhui, '17 h – 19 h 28');
    contient(demain, '7 h 05 – 10 h', 'Meilleur jour');

    await toucher(env, demain);
    await attendreDans(env, jourOuvert, '7 h 05 – 10 h');
  });

  it('critère 5 : given une heure manquante aujourd’hui, when je consulte la liste, then seul aujourd’hui est indisponible', async () => {
    const env = await ouvrir({ meteo: sauf('2026-10-24T15:00:00Z') });
    const [aujourdhui, demain, apres] = await cartes(env);

    contient(aujourdhui, 'Prévisions indisponibles');
    contient(demain, '7 h 05 – 10 h');
    contient(apres, '7 h 06 – 10 h');
  });

  it('critère 5 : given la météo en panne sans cache, when j’ouvre la liste, then « Prévisions indisponibles » et « Réessayer »', async () => {
    const env = await ouvrir({ etat: 'panne' });
    await attendreDans(env, liste, 'Prévisions indisponibles');

    expect(statut(liste(env))).toContain(compact('Impossible de calculer un créneau sans elles. Vérifie ta connexion, puis réessaie.'));
    expect([...liste(env).querySelectorAll('button')].some((b) => compact(b.textContent) === 'Réessayer')).toBe(true);
    neContientPas(liste(env), 'Meilleur jour');
  });

  it('critère 5 : given des prévisions qui tardent, when j’ouvre la liste, then « Lecture des prévisions… »', async () => {
    const env = await ouvrir({ etat: 'attente' });
    await attendreDans(env, liste, 'Lecture des prévisions…');

    expect(statut(liste(env))).toContain(compact('Lecture des prévisions…'));
    neContientPas(liste(env), 'Meilleur jour', 'Prévisions indisponibles');
  });
});

describe('Prochains jours : hors ligne (US 126, critère 6)', () => {
  it('critère 6 : given le moment idéal consulté à 7 h puis le mode avion, when j’ouvre la liste, then les trois jours viennent du cache, avec la date de mise à jour', async () => {
    const fabrique = new IDBFactory();
    await consulterA7h(fabrique);

    const env = await ouvrir({ fabrique, enLigne: false });
    const [aujourdhui, demain, apres] = await cartes(env);

    contient(aujourdhui, '17 h – 19 h 28');
    contient(demain, '7 h 05 – 10 h');
    contient(apres, '7 h 06 – 10 h');
    contient(liste(env), 'Hors ligne : prévisions mises à jour le 24/10 à 7 h');
    expect(env.previsions48h).not.toHaveBeenCalled();
  });

  it('critère 6 : given un cache de la veille, when j’ouvre la liste hors ligne, then seuls les jours qu’il couvre ont un créneau', async () => {
    const fabrique = new IDBFactory();
    await consulterA7h(fabrique);

    const env = await ouvrir({ fabrique, enLigne: false, maintenant: new Date('2026-10-25T13:20:00Z') });
    const [aujourdhui, demain, apres] = await cartes(env);

    contient(aujourdhui, 'dim. 25 octobre', '16 h – 18 h 26');
    contient(demain, '7 h 06 – 10 h');
    contient(apres, 'Mar. 27 octobre', 'Prévisions indisponibles');
    contient(liste(env), 'Hors ligne : prévisions mises à jour le 24/10 à 7 h');
  });

  it('critère 6 : given seulement « Ma sortie » préparée à 7 h (48 h), when j’ouvre la liste hors ligne, then le 3e jour est indisponible et les deux autres ont leur créneau', async () => {
    const fabrique = new IDBFactory();
    const avant = await ouvrir({ url: '/spots', fabrique, maintenant: A_7H });
    expect((await TestBed.inject(SortieService).preparer({ latitude: 47.43, longitude: -0.52 })).statut).toBe('prete');
    fermer(avant);

    const env = await ouvrir({ fabrique, enLigne: false });
    const [aujourdhui, demain, apres] = await cartes(env);

    contient(aujourdhui, '17 h – 19 h 28');
    contient(demain, '7 h 05 – 10 h');
    contient(apres, 'Prévisions indisponibles');
    contient(liste(env), 'Hors ligne : prévisions mises à jour le 24/10 à 7 h');
  });

  it('critère 6 : given hors ligne sans rien en cache, when j’ouvre la liste, then « Prévisions indisponibles », sans aucun créneau', async () => {
    const env = await ouvrir({ enLigne: false });
    await attendreDans(env, liste, 'Prévisions indisponibles');

    neContientPas(liste(env), 'Meilleur jour', '17 h – 19 h 28');
  });
});
