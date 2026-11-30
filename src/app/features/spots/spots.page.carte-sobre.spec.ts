/*
 * US 299 : les spots sur une carte sobre. Maquette VALIDÉE (référence de tous les textes et de tous les états A à J) :
 * docs/maquettes/us-299-les-spots-sur-une-carte-sobre.html. PLAN §3 (Spots), §4 (Leaflet, OpenStreetMap, tuiles en cache),
 * §6 (mention et lien de la fédération), §7 (spots privés). Restyle des US 3, 4, 7, 15 : ajouter, la position GPS, les zooms, la
 * fédération et « Préparer ma sortie » gardent leur comportement ; le formulaire d'ajout n'est pas redessiné.
 * Critères 1 à 4 ici (Vitest, jsdom, doubles) ; critère 5 (thèmes) en partie ici (jsdom ne charge pas la feuille globale et ne
 * résout pas `var()`), et surtout dans e2e/spots-carte-sobre.spec.ts (couleurs rendues à 390 px, clair puis sombre).
 *
 * CONTRAT DU DOM (neutre sur les balises autres que celles-ci)
 *  - Haut : un `h1` « Mes spots » (pas de `ion-title`) ; son parent contient « 3 spots privés » (« 1 spot privé » au singulier,
 *    « Aucun spot » sans spot ; RIEN pendant le chargement ni en erreur). Retour : un `button` ou `a` dont le nom accessible est
 *    « Conseil » ou « Retour à Conseil » (la maquette dit « Retour à Conseil », la Boîte « Conseil ») ; il ramène à `/conseil`.
 *    Pas de dock (`nav`) dans `app-spots`.
 *  - Bouton du haut : un `button` d'`aria-label` « Ajouter un spot » dont le texte visible est « Ajouter » ; absent quand il n'y a
 *    aucun spot, pendant le chargement, et (comme avant) il ouvre le formulaire `[role="dialog"]` inchangé. En erreur de lecture il
 *    reste proposé (maquette J). Il n'y a plus de liste : ni `ul`, ni `li`, ni `h2` « Mes spots », ni ligne qui se déplie.
 *  - Carte : `[role="region"][aria-label="Carte des spots"]` plein écran (Leaflet, tuiles OpenStreetMap), avec les attributs
 *    `data-centre-lat`, `data-centre-lng`, `data-zoom` et `data-bornes` de l'US 3, `.leaflet-control-zoom` (« Zoom avant »,
 *    « Zoom arrière ») et `.leaflet-control-attribution` « © contributeurs OpenStreetMap ».
 *  - Un marqueur par spot : un `.leaflet-marker-icon` d'attribut `title` = nom du spot (role « button », tabindex), qui contient
 *    `.nom` (le nom du spot, texte tel quel : les capitales sont un `text-transform` CSS) et, SI LE SPOT N'EST PAS CHOISI, `.point`
 *    (16 px) ; un spot ajouté hors ligne (`enAttente`) a `.point.attente` (pointillés). Le spot CHOISI porte `aria-current="true"`
 *    sur son `.leaflet-marker-icon` et, à la place de `.point`, un `svg.reticule` (aria-hidden, `width="48"` `height="48"`) qui
 *    contient un `.centre` (le centre plein). Aucun autre marqueur n'a `aria-current` ni `.reticule`. Toucher le marqueur
 *    (clic) choisit le spot et centre la carte sur lui (`data-centre-*`).
 *  - « Mention hors ligne » : un `[role="status"]` « Hors ligne : carte incomplète » quand `navigator.onLine` est faux.
 *  - Panneau du bas, sous la carte (hors de la carte) :
 *      · aucun spot choisi et au moins un spot : `[aria-label="Choisir un spot"]` avec « Touche un spot sur la carte pour le choisir. » ;
 *      · un spot choisi : `[aria-label="Spot choisi"]` avec, dans cet ordre, un `h2` = nom, la température de l'eau dans le même parent
 *        que le `h2` (« 11,5 °C » ou « Inconnue »), la source (« Station Hub'Eau Angers, à 9 km » ; « Estimée depuis l'air des
 *        derniers jours » ; rien si inconnue), « 2e catégorie · Rivière · Maine-et-Loire (49) », le statut (« Pêche ouverte » avec
 *        « À vérifier dans l'arrêté de ton département », ou le bandeau `[role="note"]` « Fermé : la 1re catégorie est hors saison »,
 *        « Réouverture le samedi 14 mars 2026 », la mention), le lien « Site de la fédération » (`a[href]`, `target="_blank"`,
 *        `rel` avec `noopener`), puis les boutons « Pêcher ici » (`a` ou `button`) et « Ma sortie » (`button`), puis le message
 *        de sortie (`[role="status"]` « Sortie prête : conditions jusqu'au 02/12 à 9 h », ou `[role="alert"]` « Pas de réseau :
 *        prépare ta sortie avant de partir » / « La préparation a échoué, réessaie »), effacé quand un autre spot est choisi ;
 *        pendant la préparation « Ma sortie » devient « Préparation… » et se désactive, « Pêcher ici » reste actif ;
 *        spot `enAttente` : « Pas encore synchronisé : il le sera au retour du réseau. » dans le panneau ;
 *      · chargement : `[aria-label="Chargement"]` avec un `[role="status"]` « Chargement des spots… » ;
 *      · erreur : `[aria-label="Erreur"]` avec un `[role="alert"]` « Tes spots ne sont pas disponibles pour le moment. » et un
 *        `button` « Ajouter un spot » ;
 *      · aucun spot : `[aria-label="Aucun spot"]` avec « Aucun spot pour l'instant » et un `button` « Ajouter un spot ».
 *  - Données du panneau : la température vient de `TemperatureEauService.temperatureEauProche({ latitude, longitude })` du spot
 *    (même service que « Conseil »), le lien de `CatalogService.federation(departement)`, « Ma sortie » de
 *    `SortieService.preparer({ latitude, longitude })`, « Pêcher ici » de `LieuDemandeService` puis `/conseil`.
 * Doubles : SOURCE_SPOTS, PositionService, CatalogService, TemperatureEauService, SortieService, TuilesService, ConditionsService,
 * AstroService, MoteurService. Aucun appel réseau : jsdom ne charge pas les tuiles.
 */
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { App } from '../../app';
import { routes } from '../../app.routes';
import { AstroService, LuneDuMoment, SoleilDuJour } from '../../core/data/astro.service';
import { Animation, CatalogService, Couleur, Espece, Federation, TypeLeurre } from '../../core/data/catalog.service';
import { ConditionsService, DemandeConditions, ReleveActuel } from '../../core/data/conditions.service';
import { MoteurService } from '../../core/data/moteur.service';
import { PositionService, ResultatPosition, Spot } from '../../core/data/position.service';
import { ResultatPreparation, SortieService } from '../../core/data/sortie.service';
import { DocumentSpot, SOURCE_SPOTS } from '../../core/data/spots.service';
import { SOURCE_TACKLE_BOX } from '../../core/data/tackle-box.service';
import { ResultatTempEau, TemperatureEauService } from '../../core/data/temperature-eau.service';
import { TuilesService } from '../../core/data/tuiles.service';
import { Conditions } from '../../core/engine/conditions';
import { Conseil, ResultatConseil } from '../../core/engine/scorer';

const ANGERS: ResultatPosition = { disponible: true, source: 'gps', latitude: 47.47, longitude: -0.55, precisionM: 10, departement: '49' };
const JUIN = new Date('2026-06-20T10:00:00Z');
const FEVRIER = new Date('2026-02-15T10:00:00Z');

const spot = (id: string, nom: string, lat: number, lng: number, categorie: 1 | 2, milieu: string, departement: string, enAttente = false): DocumentSpot => ({
  id,
  enAttente,
  data: { nom, lat, lng, categorie, milieu, departement, prive: true },
});
const GUE = spot('s1', 'Gué de la Sarthe', 47.8, -0.3, 1, 'riviere', '72');
const LAC = spot('s3', 'Lac de Maine', 47.45, -0.6, 2, 'lac', '49');
const PONT_DE_CE = spot('s2', 'Pont de Cé', 47.43, -0.52, 2, 'riviere', '49');
const TROIS = [GUE, LAC, PONT_DE_CE];

const FEDERATIONS: Record<string, Pick<Federation, 'departement' | 'nom' | 'url'>> = {
  '49': { departement: '49', nom: 'Fédération de pêche du Maine-et-Loire', url: 'https://federation-49.example.test/' },
  '72': { departement: '72', nom: 'Fédération de pêche de la Sarthe', url: 'https://federation-72.example.test/' },
};

const TYPES = [
  { id: 'shad', nom: 'Shad' },
  { id: 'lame', nom: 'Lame vibrante' },
] as TypeLeurre[];
const ANIMATIONS = [
  { id: 'tiree', nom: 'Tirée-relâchée' },
  { id: 'dandine', nom: 'Dandine' },
] as Animation[];
const COULEURS = [{ id: 'gardon', nom: 'Gardon' }] as Couleur[];
const ESPECES = [{ code: 'SAN', nom: 'Sandre', postes: ['fond'] }] as unknown as Espece[];
const conseil = (surcharge: Partial<Conseil>): Conseil => ({
  typeId: 'lame',
  techniqueId: 'dandine',
  especeCode: 'SAN',
  score: 10,
  pourquoi: ['Phrase. Autre phrase.'],
  couleur: 'gardon',
  taille: { valeur: 8, unite: 'cm' },
  ...surcharge,
});
const TOP3: ResultatConseil = { conseils: [conseil({}), conseil({ score: 8 }), conseil({ score: 7 })], explications: [] };

/** Ce que le double de TemperatureEauService rend selon le réseau, comme le vrai (sans réseau : « inconnue »). */
const CAPTEUR: ResultatTempEau = {
  statut: 'connue',
  tempEauC: 11.5,
  source: 'capteur',
  station: { code: '04101000', nom: 'Angers' },
  distanceKm: 9,
  date: '2026-06-20',
  heure: '06:00:00',
};
const ESTIMEE: ResultatTempEau = { statut: 'connue', tempEauC: 9, source: 'estimation', moyenneAirC: 11, joursUtilises: 7 };
const INCONNUE: ResultatTempEau = { statut: "température de l'eau inconnue" };

const PRETE = new Date('2026-12-02T08:00:00Z'); // 9 h à Paris

interface Reglages {
  date?: Date;
  spots?: DocumentSpot[];
  enLigne?: boolean;
  eau?: ResultatTempEau;
  /** Comportement de l'écoute des spots : par défaut les documents arrivent tout de suite. */
  ecoute?: 'chargement' | 'erreur';
  preparer?: (lieu: unknown) => Promise<ResultatPreparation>;
  depart?: string;
}

async function ouvrirLApp({ date = JUIN, spots = TROIS, enLigne = true, eau = CAPTEUR, ecoute, preparer, depart = '/spots' }: Reglages = {}) {
  localStorage.setItem('leurio.onboarding', JSON.stringify({ niveau: 'debutant', especesFavorites: [] }));
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(date);
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(enLigne);
  const appels = {
    positionSpot: [] as Spot[],
    releves: [] as DemandeConditions[],
    eau: [] as unknown[],
    preparations: [] as unknown[],
    ajouts: 0,
  };
  const jourMs = 24 * 3600 * 1000;
  const soleil = (_lieu: unknown, moment: Date): SoleilDuJour => {
    const minuit = Math.floor(moment.getTime() / jourMs) * jourMs;
    return { lever: new Date(minuit + 3 * 3600 * 1000), coucher: new Date(minuit + 20 * 3600 * 1000) };
  };
  await TestBed.configureTestingModule({
    imports: [App],
    providers: [
      provideIonicAngular(),
      provideRouter(routes),
      { provide: TuilesService, useValue: { mettreEnCacheAutour: async () => undefined } },
      { provide: SOURCE_TACKLE_BOX, useValue: { uid: async () => null, ecouter: () => () => undefined } },
      {
        provide: SOURCE_SPOTS,
        useValue: {
          uid: async () => 'A',
          documents: async () => [...spots],
          ecouter: (_uid: string, ok: (d: DocumentSpot[]) => void, erreur: (e: unknown) => void) => {
            if (ecoute === 'erreur') erreur(new Error('hors service'));
            else if (ecoute !== 'chargement') ok([...spots]);
            return () => undefined;
          },
          ajouter: async () => {
            appels.ajouts++;
          },
        },
      },
      {
        provide: PositionService,
        useValue: {
          positionGps: async () => ANGERS,
          positionSpot: async (s: Spot): Promise<ResultatPosition> => {
            appels.positionSpot.push(s);
            return { disponible: true, source: 'spot', latitude: s.lat, longitude: s.lng, precisionM: null, departement: s.departement };
          },
        },
      },
      {
        provide: CatalogService,
        useValue: {
          federation: async (d: string) => FEDERATIONS[d],
          urlFederation: async (d: string) => FEDERATIONS[d]?.url,
          typesDeLeurres: async () => TYPES,
          animations: async () => ANIMATIONS,
          couleurs: async () => COULEURS,
          especes: async () => ESPECES,
        },
      },
      {
        provide: TemperatureEauService,
        useValue: {
          temperatureEauProche: async (lieu: unknown): Promise<ResultatTempEau> => {
            appels.eau.push(lieu);
            return enLigne ? eau : INCONNUE;
          },
        },
      },
      {
        provide: SortieService,
        useValue: {
          pour: async () => null,
          preparer:
            preparer ??
            (async (lieu: unknown): Promise<ResultatPreparation> => {
              appels.preparations.push(lieu);
              return { statut: 'prete', jusquA: PRETE };
            }),
        },
      },
      {
        provide: ConditionsService,
        useValue: {
          releve: async (demande: DemandeConditions & { especeCible?: string }): Promise<ReleveActuel> => {
            appels.releves.push(demande);
            return {
              conditions: {
                tempEau: 10.5,
                sourceTempEau: 'capteur',
                debitTendance: 'normal',
                pressionTendance48h: -8,
                nuages: 80,
                vent: 12,
                moment: 'jour',
                saison: 'automne',
                categorie: demande.spot?.categorie ?? null,
                departement: demande.spot?.departement ?? '49',
                niveau: 'debutant',
              } as Conditions,
              pressionHpa: 1012,
              moinsPrecis: false,
            };
          },
        },
      },
      { provide: AstroService, useValue: { soleil, lune: (): LuneDuMoment => ({ phase: 'Premier croissant', fractionEclairee: 0.3 }) } },
      { provide: MoteurService, useValue: { conseiller: async (): Promise<ResultatConseil> => TOP3 } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(App);
  const page = fixture.nativeElement as HTMLElement;
  const stabiliser = async () => {
    for (let i = 0; i < 4; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
      await new Promise((r) => setTimeout(r, 0));
    }
  };
  const router = TestBed.inject(Router);
  router.setUpLocationChangeListener();
  await router.navigateByUrl(depart);
  await stabiliser();
  return { page, router, appels, stabiliser };
}
type Env = Awaited<ReturnType<typeof ouvrirLApp>>;

afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
});

const compact = (t: string | null | undefined): string => (t ?? '').replace(/[\s\u00a0\u202f]/g, '');
const texte = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const pageSpots = (env: Env): HTMLElement => {
  const p = env.page.querySelector<HTMLElement>('app-spots');
  if (!p) throw new Error("la page « Spots » n'est pas affichée");
  return p;
};
const pageConseil = (env: Env): HTMLElement => {
  const p = env.page.querySelector<HTMLElement>('app-conseil');
  if (!p) throw new Error("la page « Conseil » n'est pas affichée");
  return p;
};
const carte = (env: Env): HTMLElement => {
  const c = pageSpots(env).querySelector<HTMLElement>('[role="region"][aria-label="Carte des spots"]');
  if (!c) throw new Error('la carte des spots est absente');
  return c;
};
const marqueurs = (env: Env): HTMLElement[] => [...carte(env).querySelectorAll<HTMLElement>('.leaflet-marker-icon')];
function marqueur(env: Env, nom: string): HTMLElement {
  const m = marqueurs(env).find((x) => x.getAttribute('title') === nom);
  if (!m) throw new Error(`aucun marqueur « ${nom} » sur la carte`);
  return m;
}
async function toucher(env: Env, nom: string): Promise<void> {
  marqueur(env, nom).click();
  await env.stabiliser();
}
const centre = (env: Env) => ({ lat: Number(carte(env).dataset['centreLat']), lng: Number(carte(env).dataset['centreLng']) });
const panneau = (env: Env, nom: 'Spot choisi' | 'Choisir un spot' | 'Aucun spot' | 'Chargement' | 'Erreur'): HTMLElement | null =>
  pageSpots(env).querySelector<HTMLElement>(`[aria-label="${nom}"]`);
const panneauChoisi = (env: Env): HTMLElement => {
  const p = panneau(env, 'Spot choisi');
  if (!p) throw new Error('le panneau « Spot choisi » est absent');
  return p;
};
const titre = (env: Env): HTMLElement => {
  const h1 = pageSpots(env).querySelector<HTMLElement>('h1');
  if (!h1) throw new Error('aucun h1 sur la page « Spots »');
  return h1;
};
const boutonsEtLiens = (racine: ParentNode): HTMLElement[] => [...racine.querySelectorAll<HTMLElement>('button, a[href], a[role="button"]')];
function action(env: Env, debut: string): HTMLElement {
  const b = boutonsEtLiens(panneauChoisi(env)).find((x) => compact(x.textContent).startsWith(compact(debut)));
  if (!b) throw new Error(`aucun bouton « ${debut} » dans le panneau`);
  return b;
}
const boutonAjouterDuHaut = (env: Env): HTMLElement | undefined =>
  [...pageSpots(env).querySelectorAll<HTMLElement>('button[aria-label="Ajouter un spot"]')].find((b) => texte(b) === 'Ajouter');
const retour = (env: Env): HTMLElement | undefined =>
  boutonsEtLiens(pageSpots(env)).find((b) => /^(Retour à )?Conseil$/.test(b.getAttribute('aria-label') ?? texte(b)));
const dialogue = (env: Env) => env.page.querySelector<HTMLElement>('[role="dialog"]');

describe('SpotsPage : les spots sur une carte sobre (US 299)', () => {
  describe('critère 1 : trois spots enregistrés', () => {
    it('given trois spots enregistrés, when on ouvre Spots, then chaque spot est un point sur la carte avec son nom', async () => {
      const env = await ouvrirLApp();

      expect(marqueurs(env).map((m) => m.getAttribute('title')).sort()).toEqual(['Gué de la Sarthe', 'Lac de Maine', 'Pont de Cé']);
      for (const m of marqueurs(env)) {
        expect(texte(m.querySelector('.nom')), `nom du marqueur « ${m.getAttribute('title')} »`).toBe(m.getAttribute('title'));
        expect(m.querySelector('.point'), `point de « ${m.getAttribute('title')} »`).not.toBeNull();
        expect(m.querySelector('.reticule'), `aucun réticule tant que rien n'est choisi`).toBeNull();
        expect(m.hasAttribute('aria-current')).toBe(false);
      }
      // La carte garde l'attribution OpenStreetMap et ses zooms (US 3).
      expect(carte(env).querySelector('.leaflet-control-attribution')?.textContent).toContain('© contributeurs OpenStreetMap');
      expect(carte(env).querySelector('.leaflet-control-zoom-in')?.getAttribute('title')).toBe('Zoom avant');
      expect(carte(env).querySelector('.leaflet-control-zoom-out')?.getAttribute('title')).toBe('Zoom arrière');
    });

    it('given trois spots enregistrés, when on ouvre Spots, then le titre « Mes spots » indique « 3 spots privés »', async () => {
      const env = await ouvrirLApp();

      expect(texte(titre(env))).toBe('Mes spots');
      expect(texte(titre(env).parentElement)).toContain('3 spots privés');
      expect(pageSpots(env).querySelector('ion-title')).toBeNull();
    });

    it('given un seul spot, when on ouvre Spots, then le titre indique « 1 spot privé » (singulier)', async () => {
      const env = await ouvrirLApp({ spots: [PONT_DE_CE] });

      expect(texte(titre(env).parentElement)).toContain('1 spot privé');
      expect(texte(titre(env).parentElement)).not.toContain('1 spots');
      expect(marqueurs(env)).toHaveLength(1);
      // La carte se cadre sur ce spot, à l'échelle d'une commune.
      expect(centre(env).lat).toBeCloseTo(47.43, 3);
      expect(centre(env).lng).toBeCloseTo(-0.52, 3);
      expect(Number(carte(env).dataset['zoom'])).toBeGreaterThanOrEqual(12);
    });

    it('given trois spots enregistrés, when on ouvre Spots, then la liste « Mes spots » a disparu : ni liste, ni ligne, ni second titre', async () => {
      const env = await ouvrirLApp();

      expect(pageSpots(env).querySelector('ul')).toBeNull();
      expect(pageSpots(env).querySelector('li')).toBeNull();
      expect(pageSpots(env).querySelector('h2')).toBeNull(); // le h2 n'existe qu'une fois un spot choisi
    });

    it('given trois spots enregistrés et aucun choisi, when on ouvre Spots, then le panneau du bas dit « Touche un spot sur la carte pour le choisir. »', async () => {
      const env = await ouvrirLApp();

      expect(texte(panneau(env, 'Choisir un spot'))).toBe('Touche un spot sur la carte pour le choisir.');
      expect(panneau(env, 'Spot choisi')).toBeNull();
      // Le panneau est sous la carte, pas dedans.
      expect(carte(env).contains(panneau(env, 'Choisir un spot'))).toBe(false);
      expect(carte(env).compareDocumentPosition(panneau(env, 'Choisir un spot')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('given un seul spot et aucun choisi, when on ouvre Spots, then la même invitation est affichée et rien n\'est choisi', async () => {
      const env = await ouvrirLApp({ spots: [PONT_DE_CE] });

      expect(texte(panneau(env, 'Choisir un spot'))).toBe('Touche un spot sur la carte pour le choisir.');
      expect(panneau(env, 'Spot choisi')).toBeNull();
    });

    it('given l\'écran Spots, when on le regarde, then il n\'y a pas de dock et un retour mène à Conseil', async () => {
      const env = await ouvrirLApp();

      expect(pageSpots(env).querySelector('nav')).toBeNull();
      const b = retour(env);
      expect(b, 'retour « Conseil » ou « Retour à Conseil »').toBeDefined();
      b!.click();
      await env.stabiliser();
      expect(env.router.url).toBe('/conseil');
    });

    it('given des spots, when on regarde le haut, then le bouton « Ajouter » (nom « Ajouter un spot ») ouvre le formulaire inchangé', async () => {
      const env = await ouvrirLApp();

      const b = boutonAjouterDuHaut(env);
      expect(b, 'bouton « Ajouter » du haut').toBeDefined();
      expect(texte(b)).toBe('Ajouter');
      b!.click();
      await env.stabiliser();
      expect(dialogue(env)).not.toBeNull();
      expect(texte(dialogue(env))).toContain('Ajouter un spot');
      expect([...dialogue(env)!.querySelectorAll('button')].map(texte)).toEqual(expect.arrayContaining(['Annuler', 'Enregistrer']));
    });
  });

  describe('critère 2 : le spot choisi est repéré par un réticule et décrit dans le panneau', () => {
    it('given la carte des spots, when on touche le spot « Pont de Cé », then il est marqué d\'un réticule (les autres restent des points)', async () => {
      const env = await ouvrirLApp();
      await toucher(env, 'Pont de Cé');

      const choisi = marqueur(env, 'Pont de Cé');
      expect(choisi.getAttribute('aria-current')).toBe('true');
      const reticule = choisi.querySelector('svg.reticule');
      expect(reticule, 'réticule du spot choisi').not.toBeNull();
      expect(reticule!.getAttribute('width')).toBe('48');
      expect(reticule!.getAttribute('height')).toBe('48');
      expect(reticule!.getAttribute('aria-hidden')).toBe('true');
      expect(reticule!.querySelector('.centre'), 'centre plein du réticule').not.toBeNull();
      expect(choisi.querySelector('.point')).toBeNull();
      expect(texte(choisi.querySelector('.nom'))).toBe('Pont de Cé');
      // La carte se centre sur le spot touché.
      expect(centre(env).lat).toBeCloseTo(47.43, 3);
      expect(centre(env).lng).toBeCloseTo(-0.52, 3);
      for (const nom of ['Gué de la Sarthe', 'Lac de Maine']) {
        expect(marqueur(env, nom).querySelector('.reticule'), `pas de réticule sur « ${nom} »`).toBeNull();
        expect(marqueur(env, nom).querySelector('.point'), `« ${nom} » reste un point`).not.toBeNull();
        expect(marqueur(env, nom).hasAttribute('aria-current')).toBe(false);
      }
    });

    it('given la carte des spots, when on touche « Pont de Cé », then le panneau du bas montre son nom, sa température de l\'eau et la source de la mesure', async () => {
      const env = await ouvrirLApp();
      await toucher(env, 'Pont de Cé');

      const p = panneauChoisi(env);
      expect(texte(p.querySelector('h2'))).toBe('Pont de Cé');
      expect(compact(p.querySelector('h2')!.parentElement!.textContent)).toContain(compact('11,5 °C'));
      expect(texte(p)).toContain("Station Hub'Eau Angers, à 9 km");
      expect(env.appels.eau).toContainEqual(expect.objectContaining({ latitude: 47.43, longitude: -0.52 }));
      // L'invitation laisse la place au panneau du spot.
      expect(panneau(env, 'Choisir un spot')).toBeNull();
    });

    it('given la carte des spots, when on touche « Pont de Cé », then le panneau montre sa catégorie, son milieu et son département', async () => {
      const env = await ouvrirLApp();
      await toucher(env, 'Pont de Cé');

      expect(texte(panneauChoisi(env))).toContain('2e catégorie · Rivière · Maine-et-Loire (49)');
    });

    it('given un spot de 2e catégorie, when on touche « Pont de Cé », then le statut est « Pêche ouverte » avec la mention et le lien de la fédération', async () => {
      const env = await ouvrirLApp();
      await toucher(env, 'Pont de Cé');

      const p = panneauChoisi(env);
      expect(texte(p)).toContain('Pêche ouverte');
      expect(texte(p)).toContain("À vérifier dans l'arrêté de ton département");
      expect(p.querySelector('[role="note"]')).toBeNull();
      const lien = [...p.querySelectorAll<HTMLAnchorElement>('a[href]')].find((a) => compact(a.textContent) === compact('Site de la fédération'));
      expect(lien, 'lien « Site de la fédération »').toBeDefined();
      expect(lien!.getAttribute('href')).toBe('https://federation-49.example.test/');
      expect(lien!.getAttribute('target')).toBe('_blank');
      expect(lien!.getAttribute('rel')).toContain('noopener');
      // Ordre : détail, statut, lien, puis les boutons.
      expect(lien!.compareDocumentPosition(action(env, 'Pêcher ici')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(lien!.compareDocumentPosition(action(env, 'Ma sortie')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('given un spot de 1re catégorie le 15 février 2026, when on touche « Gué de la Sarthe », then le statut est le bandeau « Fermé » avec la réouverture, la mention et le lien', async () => {
      const env = await ouvrirLApp({ date: FEVRIER });
      await toucher(env, 'Gué de la Sarthe');

      const p = panneauChoisi(env);
      const bandeau = p.querySelector<HTMLElement>('[role="note"]');
      expect(bandeau, 'bandeau « Fermé »').not.toBeNull();
      expect(texte(bandeau)).toContain('Fermé : la 1re catégorie est hors saison');
      expect(texte(bandeau)).toContain('Réouverture le samedi 14 mars 2026');
      expect(texte(bandeau)).toContain("À vérifier dans l'arrêté de ton département");
      expect(texte(p)).toContain('1re catégorie · Rivière · Sarthe (72)');
      expect(texte(p)).not.toContain('Pêche ouverte');
      const lien = [...p.querySelectorAll<HTMLAnchorElement>('a[href]')].find((a) => compact(a.textContent) === compact('Site de la fédération'));
      expect(lien?.getAttribute('href')).toBe('https://federation-72.example.test/');
      // Les deux actions restent proposées sur un spot fermé.
      expect(action(env, 'Pêcher ici')).toBeDefined();
      expect(action(env, 'Ma sortie')).toBeDefined();
    });

    it('given la température estimée depuis l\'air, when on touche un spot, then le panneau le dit à la place de la station', async () => {
      const env = await ouvrirLApp({ eau: ESTIMEE });
      await toucher(env, 'Pont de Cé');

      expect(compact(panneauChoisi(env).querySelector('h2')!.parentElement!.textContent)).toContain(compact('9 °C'));
      expect(texte(panneauChoisi(env))).toContain("Estimée depuis l'air des derniers jours");
      expect(texte(panneauChoisi(env))).not.toContain("Station Hub'Eau");
    });

    it('given un spot choisi puis un autre, when on touche « Lac de Maine », then le réticule et le panneau passent à ce spot', async () => {
      const env = await ouvrirLApp();
      await toucher(env, 'Pont de Cé');
      await toucher(env, 'Lac de Maine');

      expect(marqueur(env, 'Pont de Cé').querySelector('.reticule')).toBeNull();
      expect(marqueur(env, 'Pont de Cé').querySelector('.point')).not.toBeNull();
      expect(marqueur(env, 'Lac de Maine').querySelector('.reticule')).not.toBeNull();
      expect(marqueurs(env).filter((m) => m.getAttribute('aria-current') === 'true')).toHaveLength(1);
      expect(texte(panneauChoisi(env).querySelector('h2'))).toBe('Lac de Maine');
      expect(texte(panneauChoisi(env))).toContain('2e catégorie · Lac · Maine-et-Loire (49)');
    });

    it('given un spot ajouté hors ligne (en attente), when on regarde la carte puis qu\'on le touche, then son point est en pointillés et le panneau reprend la phrase de synchronisation', async () => {
      const attente = spot('s9', 'Lac de Maine', 47.45, -0.6, 2, 'lac', '49', true);
      const env = await ouvrirLApp({ spots: [GUE, attente, PONT_DE_CE] });

      expect(marqueur(env, 'Lac de Maine').querySelector('.point.attente')).not.toBeNull();
      expect(marqueur(env, 'Pont de Cé').querySelector('.attente')).toBeNull();
      await toucher(env, 'Lac de Maine');
      expect(texte(panneauChoisi(env))).toContain('Pas encore synchronisé : il le sera au retour du réseau.');
      await toucher(env, 'Pont de Cé');
      expect(texte(panneauChoisi(env))).not.toContain('Pas encore synchronisé');
    });

    it('given le téléphone hors ligne, when on touche « Pont de Cé », then la carte dit « Hors ligne : carte incomplète » et la température est « Inconnue »', async () => {
      const env = await ouvrirLApp({ enLigne: false });
      await toucher(env, 'Pont de Cé');

      const mention = [...pageSpots(env).querySelectorAll<HTMLElement>('[role="status"]')].find((e) => texte(e) === 'Hors ligne : carte incomplète');
      expect(mention, 'mention « Hors ligne : carte incomplète »').toBeDefined();
      const p = panneauChoisi(env);
      expect(texte(p.querySelector('h2')!.parentElement)).toContain('Inconnue');
      expect(texte(p)).not.toContain("Station Hub'Eau");
      expect(texte(p)).not.toContain('Estimée');
      // Le conseil local et « Ma sortie » ne changent pas : le panneau reste complet.
      expect(texte(p)).toContain('2e catégorie · Rivière · Maine-et-Loire (49)');
      expect(texte(p)).toContain('Pêche ouverte');
      expect(action(env, 'Pêcher ici')).toBeDefined();
      expect(action(env, 'Ma sortie')).toBeDefined();
    });
  });

  describe('critère 3 : « Pêcher ici »', () => {
    it('given le panneau du spot « Pont de Cé », when on touche « Pêcher ici », then l\'écran Conseil s\'ouvre avec ce spot comme lieu', async () => {
      const env = await ouvrirLApp();
      await toucher(env, 'Pont de Cé');

      action(env, 'Pêcher ici').click();
      await env.stabiliser();

      expect(env.router.url).toBe('/conseil');
      const lieu = [...pageConseil(env).querySelectorAll<HTMLButtonElement>('button')].find((b) => compact(b.textContent).startsWith(compact('Lieu')));
      expect(lieu, 'bouton « Lieu » du Conseil').toBeDefined();
      expect(compact(lieu!.textContent)).toContain(compact('Pont de Cé'));
      expect(compact(lieu!.textContent)).not.toContain(compact('Ma position'));
    });

    it('given le panneau du spot « Pont de Cé », when on touche « Pêcher ici », then le conseil est calculé avec la position, la catégorie et le département du spot', async () => {
      const env = await ouvrirLApp();
      await toucher(env, 'Pont de Cé');

      action(env, 'Pêcher ici').click();
      await env.stabiliser();

      expect(env.appels.positionSpot).toEqual([expect.objectContaining({ nom: 'Pont de Cé', lat: 47.43, lng: -0.52, departement: '49' })]);
      expect(env.appels.releves.at(-1)).toMatchObject({ lieu: { latitude: 47.43, longitude: -0.52 }, spot: { categorie: 2, departement: '49' } });
    });

    it('given un autre spot choisi (« Lac de Maine »), when on touche « Pêcher ici », then c\'est ce spot qui devient le lieu', async () => {
      const env = await ouvrirLApp();
      await toucher(env, 'Pont de Cé');
      await toucher(env, 'Lac de Maine');

      action(env, 'Pêcher ici').click();
      await env.stabiliser();

      expect(env.router.url).toBe('/conseil');
      expect(env.appels.releves.at(-1)).toMatchObject({ lieu: { latitude: 47.45, longitude: -0.6 } });
      const lieu = [...pageConseil(env).querySelectorAll<HTMLButtonElement>('button')].find((b) => compact(b.textContent).startsWith(compact('Lieu')));
      expect(compact(lieu!.textContent)).toContain(compact('Lac de Maine'));
    });

    it('given aucun spot choisi, when on regarde l\'écran, then aucun bouton « Pêcher ici » ni « Ma sortie » n\'est proposé', async () => {
      const env = await ouvrirLApp();

      const actions = () => boutonsEtLiens(pageSpots(env)).filter((b) => /^(Pêcher ici|Ma sortie|Voir le conseil|Préparer ma sortie)/.test(texte(b)));
      expect(actions()).toHaveLength(0);
      // Positive control : une fois un spot choisi, ce sont « Pêcher ici » et « Ma sortie » (plus « Voir le conseil » ni « Préparer ma sortie »).
      await toucher(env, 'Pont de Cé');
      expect(actions().map(texte)).toEqual(['Pêcher ici', 'Ma sortie']);
    });
  });

  describe('critère 4 : « Ma sortie »', () => {
    it('given le panneau du spot « Pont de Cé », when on touche « Ma sortie », then « Préparer ma sortie » démarre pour ce spot', async () => {
      const env = await ouvrirLApp();
      await toucher(env, 'Pont de Cé');

      action(env, 'Ma sortie').click();
      await env.stabiliser();

      expect(env.appels.preparations).toEqual([{ latitude: 47.43, longitude: -0.52 }]);
      expect(env.router.url).toBe('/spots');
    });

    it('given une préparation en cours, when on regarde le panneau, then « Ma sortie » devient « Préparation… » et se désactive, « Pêcher ici » reste actif', async () => {
      let terminer!: (r: ResultatPreparation) => void;
      const env = await ouvrirLApp({ preparer: () => new Promise<ResultatPreparation>((resolve) => (terminer = resolve)) });
      await toucher(env, 'Pont de Cé');

      action(env, 'Ma sortie').click();
      await env.stabiliser();

      const enCours = action(env, 'Préparation');
      expect(texte(enCours)).toBe('Préparation…');
      expect((enCours as HTMLButtonElement).disabled).toBe(true);
      expect((action(env, 'Pêcher ici') as HTMLButtonElement).disabled ?? false).toBe(false);

      terminer({ statut: 'prete', jusquA: PRETE });
      await env.stabiliser();
      expect(texte(action(env, 'Ma sortie'))).toBe('Ma sortie');
      expect((action(env, 'Ma sortie') as HTMLButtonElement).disabled).toBe(false);
    });

    it('given la sortie préparée, when on regarde sous les boutons, then « Sortie prête : conditions jusqu\'au 02/12 à 9 h » s\'affiche en statut', async () => {
      const env = await ouvrirLApp();
      await toucher(env, 'Pont de Cé');
      action(env, 'Ma sortie').click();
      await env.stabiliser();

      const message = [...panneauChoisi(env).querySelectorAll<HTMLElement>('[role="status"]')].find((e) => texte(e) === "Sortie prête : conditions jusqu'au 02/12 à 9 h");
      expect(message, 'message « Sortie prête » (role=status)').toBeDefined();
      expect(action(env, 'Ma sortie').compareDocumentPosition(message!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(panneauChoisi(env).querySelector('[role="alert"]')).toBeNull();
    });

    it('given la sortie préparée pour « Pont de Cé », when on choisit un autre spot, then le message disparaît', async () => {
      const env = await ouvrirLApp();
      await toucher(env, 'Pont de Cé');
      action(env, 'Ma sortie').click();
      await env.stabiliser();
      expect(texte(panneauChoisi(env))).toContain('Sortie prête');

      await toucher(env, 'Lac de Maine');

      expect(texte(panneauChoisi(env))).not.toContain('Sortie prête');
    });

    it('given un téléphone sans réseau ou une préparation en échec, when on touche « Ma sortie », then le message d\'erreur de l\'écran actuel s\'affiche en alerte', async () => {
      const horsLigne = await ouvrirLApp({ preparer: async () => ({ statut: 'hors ligne' }) });
      await toucher(horsLigne, 'Pont de Cé');
      action(horsLigne, 'Ma sortie').click();
      await horsLigne.stabiliser();
      expect(texte(panneauChoisi(horsLigne).querySelector('[role="alert"]'))).toBe('Pas de réseau : prépare ta sortie avant de partir');

      TestBed.resetTestingModule();
      vi.useRealTimers();
      vi.restoreAllMocks();
      const echec = await ouvrirLApp({ preparer: async () => ({ statut: 'echec' }) });
      await toucher(echec, 'Pont de Cé');
      action(echec, 'Ma sortie').click();
      await echec.stabiliser();
      expect(texte(panneauChoisi(echec).querySelector('[role="alert"]'))).toBe('La préparation a échoué, réessaie');
    });
  });

  describe('états : chargement, erreur, aucun spot', () => {
    it('given la lecture des spots en cours, when on ouvre Spots, then le panneau dit « Chargement des spots… », sans compte ni bouton « Ajouter »', async () => {
      const env = await ouvrirLApp({ ecoute: 'chargement' });

      const message = [...pageSpots(env).querySelectorAll<HTMLElement>('[role="status"]')].find((e) => texte(e) === 'Chargement des spots…');
      expect(message, 'message de chargement (role=status)').toBeDefined();
      expect(panneau(env, 'Chargement')?.contains(message!)).toBe(true);
      expect(texte(titre(env).parentElement)).toBe('Mes spots');
      expect(boutonAjouterDuHaut(env)).toBeUndefined();
      expect(carte(env)).not.toBeNull();
      expect(marqueurs(env)).toHaveLength(0);
    });

    it('given la lecture des spots en échec, when on ouvre Spots, then le panneau dit « Tes spots ne sont pas disponibles pour le moment. » et « Ajouter un spot » reste proposé', async () => {
      const env = await ouvrirLApp({ ecoute: 'erreur' });

      expect(texte(panneau(env, 'Erreur')?.querySelector('[role="alert"]'))).toBe('Tes spots ne sont pas disponibles pour le moment.');
      expect(texte(titre(env).parentElement)).toBe('Mes spots');
      expect(boutonAjouterDuHaut(env)).toBeDefined();
      expect(boutonsEtLiens(panneau(env, 'Erreur')!).map(texte)).toContain('Ajouter un spot');
    });

    it('given aucun spot, when on ouvre Spots, then le panneau dit « Aucun spot pour l\'instant » avec « Ajouter un spot », et le bouton « Ajouter » du haut disparaît', async () => {
      const env = await ouvrirLApp({ spots: [] });

      expect(texte(panneau(env, 'Aucun spot'))).toContain("Aucun spot pour l'instant");
      expect(texte(titre(env).parentElement)).toContain('Aucun spot');
      expect(marqueurs(env)).toHaveLength(0);
      expect(boutonAjouterDuHaut(env)).toBeUndefined();
      const ajouter = boutonsEtLiens(panneau(env, 'Aucun spot')!).find((b) => texte(b) === 'Ajouter un spot');
      expect(ajouter, 'bouton « Ajouter un spot » du panneau').toBeDefined();
      ajouter!.click();
      await env.stabiliser();
      expect(dialogue(env)).not.toBeNull();
      expect(texte(dialogue(env))).toContain('Ajouter un spot');
    });
  });

  describe('critère 5 : les couleurs viennent des tokens du thème (jsdom : ce qui s\'y vérifie ; couleurs rendues clair puis sombre dans e2e/spots-carte-sobre.spec.ts)', () => {
    const couleursLitterales = (racine: Element): string[] => {
      const fautes: string[] = [];
      const litterale = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|\bhwb\(|\blab\(|\blch\(|\boklch\(/i;
      for (const e of [racine, ...racine.querySelectorAll('*')]) {
        for (const attribut of ['style', 'fill', 'stroke', 'color', 'stop-color', 'flood-color']) {
          const valeur = e.getAttribute(attribut);
          if (valeur !== null && litterale.test(valeur)) fautes.push(`${e.tagName.toLowerCase()}[${attribut}="${valeur}"]`);
        }
      }
      return fautes;
    };
    /** Les couleurs calculées de l'élément et de ses ancêtres jusqu'au panneau : celle qu'il porte ou hérite de son parent. */
    const couleursJusquAuPanneau = (el: Element, panneauHote: Element): string[] => {
      const out: string[] = [];
      for (let e: Element | null = el; e && panneauHote.contains(e); e = e.parentElement) out.push(getComputedStyle(e).color);
      return out;
    };
    const elementDuTexte = (racine: Element, libelle: string): HTMLElement => {
      const candidats = [...racine.querySelectorAll<HTMLElement>('*')].filter((e) => texte(e).includes(libelle));
      const le = candidats.at(-1);
      if (!le) throw new Error(`aucun élément contenant « ${libelle} »`);
      return le;
    };

    it('given la carte des spots avec un spot choisi, when on l\'affiche, then les marqueurs (points et réticule) et le panneau ne portent aucune couleur littérale', async () => {
      const env = await ouvrirLApp();
      await toucher(env, 'Pont de Cé');

      expect(marqueurs(env)).toHaveLength(3);
      expect(marqueur(env, 'Pont de Cé').querySelector('.reticule')).not.toBeNull();
      expect(marqueur(env, 'Lac de Maine').querySelector('.point')).not.toBeNull();
      expect(panneauChoisi(env)).not.toBeNull();
      expect(couleursLitterales(pageSpots(env))).toEqual([]);
    });

    it('given le panneau d\'un spot, when on l\'affiche, then « Pêcher ici » et « Ma sortie » prennent la couleur d\'action par les tokens --lr-primaire / --lr-sur-primaire', async () => {
      const env = await ouvrirLApp();
      await toucher(env, 'Pont de Cé');

      expect(getComputedStyle(action(env, 'Pêcher ici')).color).toContain('--lr-sur-primaire');
      expect(getComputedStyle(action(env, 'Ma sortie')).color).toContain('--lr-primaire');
      expect(getComputedStyle(action(env, 'Ma sortie')).color).not.toContain('--lr-sur-primaire');
    });

    it('given le statut du spot, when on l\'affiche, then « Pêche ouverte » prend --lr-ok et le bandeau « Fermé » --lr-danger', async () => {
      const ouvert = await ouvrirLApp();
      await toucher(ouvert, 'Pont de Cé');
      const ok = elementDuTexte(panneauChoisi(ouvert), 'Pêche ouverte');
      expect(couleursJusquAuPanneau(ok, panneauChoisi(ouvert)).some((c) => c.includes('--lr-ok'))).toBe(true);

      TestBed.resetTestingModule();
      vi.useRealTimers();
      vi.restoreAllMocks();
      const ferme = await ouvrirLApp({ date: FEVRIER });
      await toucher(ferme, 'Gué de la Sarthe');
      const titreFerme = elementDuTexte(panneauChoisi(ferme), 'Fermé : la 1re catégorie est hors saison');
      expect(couleursJusquAuPanneau(titreFerme, panneauChoisi(ferme)).some((c) => c.includes('--lr-danger'))).toBe(true);
    });

    it('given le lien de la fédération, when on l\'affiche, then il prend la couleur d\'action par le token --lr-primaire', async () => {
      const env = await ouvrirLApp();
      await toucher(env, 'Pont de Cé');

      const lien = [...panneauChoisi(env).querySelectorAll<HTMLAnchorElement>('a[href]')].find((a) => compact(a.textContent) === compact('Site de la fédération'));
      expect(getComputedStyle(lien!).color).toContain('--lr-primaire');
    });
  });
});
