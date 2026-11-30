/*
 * US 3 : écran « Spots », carte de mes spots (la liste « Mes spots » a été remplacée par la carte plein écran et son panneau en US 299 :
 * maquette docs/maquettes/us-299-les-spots-sur-une-carte-sobre.html). Maquette d'origine : docs/maquettes/us-3-onglet-spots.html.
 * Critères 1 à 5 et 7 ici (Vitest, jsdom, doubles) ; critère 6 (couleurs du thème) dans e2e/spots-carte.spec.ts.
 *
 * Contrat que l'implémentation doit fournir (le reste du DOM est libre) :
 *  - la carte est un `[role="region"][aria-label="Carte des spots"]` (Leaflet + tuiles OpenStreetMap) ; elle porte l'attribution
 *    « © contributeurs OpenStreetMap » dans un `.leaflet-control-attribution` ;
 *  - un marqueur par spot : un `.leaflet-marker-icon` dont l'attribut `title` est le nom du spot (option `title` de L.marker) ;
 *  - LA COUTURE POUR LE CENTRAGE : la région de la carte reflète l'état de la carte Leaflet dans trois attributs, remis à jour après
 *    chaque déplacement (événement `moveend`, et une première fois à l'initialisation) : `data-centre-lat`, `data-centre-lng`
 *    (centre, degrés décimaux) et `data-zoom` (niveau de zoom). Les tests ne lisent jamais Leaflet lui-même ;
 *  - le panneau du spot choisi (`[aria-label="Spot choisi"]`) dit « 2e catégorie · Lac · Maine-et-Loire (49) » (catégorie · type d'eau en
 *    capitale initiale · nom du département (49)) ; plus de liste ni de tri alphabétique ;
 *  - sans spot : le texte « Aucun spot pour l'instant » et un `button` « Ajouter un spot » ;
 *  - un tap sur le marqueur d'un spot centre la carte sur lui (`data-centre-*` égaux à lat/lng du spot).
 * Doubles : SOURCE_SPOTS (Firestore) et GEOLOCALISATION (GPS). Aucun appel réseau : jsdom ne charge pas les tuiles.
 * `milieu` est lu par SpotsService (PLAN §7) : 'riviere' | 'lac' | 'canal'.
 */
import { TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { Geolocalisation, GEOLOCALISATION } from '../../core/data/position.service';
import { DocumentSpot, SOURCE_SPOTS } from '../../core/data/spots.service';
import { TemperatureEauService } from '../../core/data/temperature-eau.service';
import { SpotsPage } from './spots.page';

const doc = (id: string, nom: string, lat: number, lng: number, categorie: 1 | 2, milieu: string, departement: string): DocumentSpot => ({
  id,
  data: { nom, lat, lng, categorie, milieu, departement, prive: true },
});
const ETANG = doc('s1', 'Étang du moulin', 47.5, -0.9, 2, 'lac', '49');
const SEVRE = doc('s2', 'La Sèvre à Clisson', 47.09, -1.28, 1, 'riviere', '44');
const CANAL_B = doc('b1', 'Canal de Nantes à Brest', 47.7, -1.8, 2, 'canal', '44');
const ROCHE_B = doc('b2', 'Roche secrète', 45.1, 5.7, 1, 'riviere', '38');

const GPS_ANGERS = { latitude: 47.47, longitude: -0.55 };

interface Reglages {
  uid?: string | null;
  /** Documents par utilisateur : la source ne rend que ceux de l'uid demandé, comme Firestore. */
  parUid?: Record<string, DocumentSpot[]>;
  gps?: 'autorise' | 'refuse';
  documents?: (uid: string) => Promise<DocumentSpot[]>;
}

async function ouvrir({ uid = 'A', parUid = {}, gps = 'refuse', documents }: Reglages = {}) {
  const lectures: string[] = [];
  const geolocalisation: Geolocalisation = {
    checkPermissions: async () => ({ location: gps === 'autorise' ? 'granted' : 'denied' }),
    requestPermissions: async () => ({ location: gps === 'autorise' ? 'granted' : 'denied' }),
    getCurrentPosition: async () => {
      if (gps !== 'autorise') throw Object.assign(new Error('refusée'), { code: 1 });
      return { coords: { ...GPS_ANGERS, accuracy: 10 } };
    },
  };
  await TestBed.configureTestingModule({
    imports: [SpotsPage],
    providers: [
      provideIonicAngular(),
      { provide: TemperatureEauService, useValue: { temperatureEauProche: async () => ({ statut: "température de l'eau inconnue" }) } },
      { provide: GEOLOCALISATION, useValue: geolocalisation },
      {
        provide: SOURCE_SPOTS,
        useValue: {
          uid: async () => uid,
          documents:
            documents ??
            (async (u: string) => {
              lectures.push(u);
              return parUid[u] ?? [];
            }),
        },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(SpotsPage);
  fixture.autoDetectChanges();
  await fixture.whenStable();
  return { page: fixture.nativeElement as HTMLElement, lectures, fixture };
}

const carte = (page: HTMLElement) => page.querySelector<HTMLElement>('[role="region"][aria-label="Carte des spots"]');
const marqueurs = (page: HTMLElement) => [...page.querySelectorAll<HTMLElement>('.leaflet-marker-icon')];
const marqueur = (page: HTMLElement, nom: string) => {
  const m = marqueurs(page).find((x) => x.getAttribute('title') === nom);
  if (!m) throw new Error(`aucun marqueur « ${nom} »`);
  return m;
};
const panneau = (page: HTMLElement) => page.querySelector<HTMLElement>('[aria-label="Spot choisi"]');
const centre = (page: HTMLElement) => {
  const c = carte(page);
  return { lat: Number(c?.dataset['centreLat']), lng: Number(c?.dataset['centreLng']), zoom: Number(c?.dataset['zoom']) };
};
const texte = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
const attendre = (verifie: () => void) => vi.waitFor(verifie, { timeout: 2000 });

describe('SpotsPage : carte de mes spots (US 3, US 299)', () => {
  it('critère 1 : given un utilisateur qui a deux spots enregistrés, when il ouvre l\'écran « Spots », then une carte OpenStreetMap affiche un marqueur par spot', async () => {
    const { page } = await ouvrir({ parUid: { A: [SEVRE, ETANG] } });

    await attendre(() => expect(marqueurs(page)).toHaveLength(2));
    expect(carte(page)).not.toBeNull();
    expect(marqueurs(page).map((m) => m.getAttribute('title')).sort()).toEqual(['La Sèvre à Clisson', 'Étang du moulin']);
    expect(page.querySelector('.leaflet-control-attribution')?.textContent).toContain('© contributeurs OpenStreetMap');
  });

  it('critère 1 : given un utilisateur qui a deux spots enregistrés, when il touche chaque spot, then le panneau sous la carte affiche le nom, la catégorie, le type d\'eau et le département du spot', async () => {
    const { page } = await ouvrir({ parUid: { A: [SEVRE, ETANG] } });
    await attendre(() => expect(marqueurs(page)).toHaveLength(2));

    marqueur(page, 'Étang du moulin').click();
    await attendre(() => expect(texte(panneau(page)!)).toContain('Étang du moulin'));
    expect(texte(panneau(page)!)).toContain('2e catégorie · Lac · Maine-et-Loire (49)');
    marqueur(page, 'La Sèvre à Clisson').click();
    await attendre(() => expect(texte(panneau(page)!)).toContain('La Sèvre à Clisson'));
    expect(texte(panneau(page)!)).toContain('1re catégorie · Rivière · Loire-Atlantique (44)');
    // Le panneau est sous la carte.
    expect(carte(page)!.compareDocumentPosition(panneau(page)!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('critère 1 : given un spot de type canal, when il le touche, then le panneau écrit « Canal »', async () => {
    const { page } = await ouvrir({ parUid: { A: [doc('c1', 'Canal du Midi', 43.6, 1.5, 2, 'canal', '31')] } });
    await attendre(() => expect(marqueurs(page)).toHaveLength(1));

    marqueur(page, 'Canal du Midi').click();
    await attendre(() => expect(panneau(page)).not.toBeNull());
    expect(texte(panneau(page)!)).toContain('2e catégorie · Canal · Haute-Garonne (31)');
  });

  it('critère 2 : given un utilisateur sans aucun spot, when il ouvre l\'écran « Spots », then la carte s\'affiche et le panneau montre « Aucun spot pour l\'instant » avec le bouton « Ajouter un spot »', async () => {
    const { page } = await ouvrir({ parUid: { A: [] } });

    await attendre(() => expect(texte(page)).toContain('Aucun spot pour l\'instant'));
    expect(carte(page)).not.toBeNull();
    expect(marqueurs(page)).toHaveLength(0);
    expect(page.querySelector('ul li')).toBeNull();
    const ajouter = [...page.querySelectorAll('button')].find((b) => texte(b) === 'Ajouter un spot');
    expect(ajouter).toBeDefined();
  });

  it('critère 2 : given la lecture des spots en cours puis en échec, when il ouvre l\'écran « Spots », then le panneau dit « Chargement des spots… » puis « Tes spots ne sont pas disponibles pour le moment. » et la carte reste affichée', async () => {
    let echouer!: (e: Error) => void;
    const { page, fixture } = await ouvrir({
      documents: () => new Promise<DocumentSpot[]>((_, rejette) => (echouer = rejette)),
    });
    expect(texte(page)).toContain('Chargement des spots…');
    expect(carte(page)).not.toBeNull();

    echouer(new Error('hors service'));
    await fixture.whenStable();
    await attendre(() => expect(texte(page)).toContain('Tes spots ne sont pas disponibles pour le moment.'));
    expect(carte(page)).not.toBeNull();
  });

  it('critère 3 : given l\'écran « Spots » ouvert, when l\'utilisateur touche le marqueur d\'un spot, then la carte se centre sur le marqueur de ce spot', async () => {
    const { page } = await ouvrir({ parUid: { A: [SEVRE, ETANG] } });
    await attendre(() => expect(marqueurs(page)).toHaveLength(2));

    marqueur(page, 'La Sèvre à Clisson').click();
    await attendre(() => {
      expect(centre(page).lat).toBeCloseTo(47.09, 3);
      expect(centre(page).lng).toBeCloseTo(-1.28, 3);
    });

    marqueur(page, 'Étang du moulin').click();
    await attendre(() => {
      expect(centre(page).lat).toBeCloseTo(47.5, 3);
      expect(centre(page).lng).toBeCloseTo(-0.9, 3);
    });
  });

  it('critère 4 : given l\'utilisateur a autorisé la géolocalisation, when il ouvre l\'écran « Spots » sans spot enregistré, then la carte est centrée sur sa position', async () => {
    const { page } = await ouvrir({ gps: 'autorise', parUid: { A: [] } });

    await attendre(() => {
      expect(centre(page).lat).toBeCloseTo(GPS_ANGERS.latitude, 3);
      expect(centre(page).lng).toBeCloseTo(GPS_ANGERS.longitude, 3);
    });
    expect(centre(page).zoom).toBeGreaterThanOrEqual(10); // échelle d'une commune, pas d'un pays
  });

  it('critère 5 : given l\'utilisateur a refusé la géolocalisation et n\'a aucun spot, when il ouvre l\'écran « Spots », then la carte montre la France entière', async () => {
    const { page } = await ouvrir({ gps: 'refuse', parUid: { A: [] } });

    await attendre(() => expect(texte(page)).toContain('Aucun spot pour l\'instant'));
    const { lat, lng, zoom } = centre(page);
    // Centre quelque part au milieu de la France métropolitaine (Corse comprise) et zoom d'un pays entier.
    expect(lat).toBeGreaterThan(42);
    expect(lat).toBeLessThan(50);
    expect(lng).toBeGreaterThan(-2);
    expect(lng).toBeLessThan(6);
    expect(zoom).toBeLessThanOrEqual(6);
    expect(zoom).toBeGreaterThanOrEqual(4);
  });

  it('critère 7 : given des spots appartenant à un autre utilisateur, when l\'utilisateur ouvre l\'écran « Spots », then aucun de ces spots n\'apparaît, ni sur la carte ni dans le panneau', async () => {
    const { page, lectures } = await ouvrir({ uid: 'A', parUid: { A: [ETANG], B: [CANAL_B, ROCHE_B] } });

    await attendre(() => expect(marqueurs(page)).toHaveLength(1));
    expect(lectures).toEqual(['A']);
    expect(marqueurs(page).map((m) => m.getAttribute('title'))).toEqual(['Étang du moulin']);
    expect(texte(page)).not.toContain('Canal de Nantes à Brest');
    expect(texte(page)).not.toContain('Roche secrète');
  });
});
