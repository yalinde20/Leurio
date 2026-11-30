/*
 * US 299 : le focus revient sur « Ajouter un spot » quand le formulaire se ferme (Enregistrer ou Annuler), depuis l'état vide comme depuis un
 * état avec spots, et un spot supprimé ailleurs n'est plus le spot choisi. Les textes et le formulaire sont dans spots.page.ajout.spec.ts.
 * Le bouton visé : « Ajouter » du haut quand il existe (au moins un spot), sinon « Ajouter un spot » du panneau (aucun spot).
 */
import { TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import * as L from 'leaflet';
import { Geolocalisation, GEOLOCALISATION } from '../../core/data/position.service';
import { DocumentSpot, SOURCE_SPOTS } from '../../core/data/spots.service';
import { TemperatureEauService } from '../../core/data/temperature-eau.service';
import { TuilesService } from '../../core/data/tuiles.service';
import { SpotsPage } from './spots.page';

const ETANG: DocumentSpot = { id: 's1', data: { nom: 'Étang du moulin', lat: 47.5, lng: -0.9, categorie: 2, milieu: 'lac', departement: '49', prive: true } };
const SEVRE: DocumentSpot = { id: 's2', data: { nom: 'La Sèvre à Clisson', lat: 47.09, lng: -1.28, categorie: 1, milieu: 'riviere', departement: '44', prive: true } };
const PONT_DE_CE = { lat: 47.43, lng: -0.52 };

const texte = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const attendre = () => new Promise<void>((r) => setTimeout(r));

async function ouvrir(initiaux: DocumentSpot[]) {
  let docs = [...initiaux];
  let rappel: ((d: DocumentSpot[]) => void) | null = null;
  const geolocalisation: Geolocalisation = {
    checkPermissions: async () => ({ location: 'denied' }),
    requestPermissions: async () => ({ location: 'denied' }),
    getCurrentPosition: async () => {
      throw Object.assign(new Error('refusée'), { code: 1 });
    },
  };
  await TestBed.configureTestingModule({
    imports: [SpotsPage],
    providers: [
      provideIonicAngular(),
      { provide: TuilesService, useValue: { mettreEnCacheAutour: async () => undefined } },
      { provide: TemperatureEauService, useValue: { temperatureEauProche: async () => ({ statut: "température de l'eau inconnue" }) } },
      { provide: GEOLOCALISATION, useValue: geolocalisation },
      {
        provide: SOURCE_SPOTS,
        useValue: {
          uid: async () => 'A',
          documents: async () => [...docs],
          ecouter: (_uid: string, ok: (d: DocumentSpot[]) => void) => {
            rappel = ok;
            ok([...docs]);
            return () => undefined;
          },
          // Comme Firestore : l'écoute voit l'écriture locale avant que `ajouter` ne se résolve.
          ajouter: async (_uid: string, data: DocumentSpot['data']) => {
            docs = [...docs, { id: `n${docs.length}`, data }];
            rappel?.([...docs]);
          },
        },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(SpotsPage);
  const stabiliser = async () => {
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
      await attendre();
    }
  };
  fixture.autoDetectChanges();
  await stabiliser();
  return { page: fixture.nativeElement as HTMLElement, stabiliser, retirer: (id: string) => ((docs = docs.filter((d) => d.id !== id)), rappel?.([...docs])) };
}
type Env = Awaited<ReturnType<typeof ouvrir>>;

const dialogue = (env: Env) => env.page.querySelector<HTMLElement>('[role="dialog"]');
const boutons = (racine: ParentNode) => [...racine.querySelectorAll<HTMLButtonElement>('button')];
const boutonDuHaut = (env: Env) => boutons(env.page).find((b) => b.getAttribute('aria-label') === 'Ajouter un spot' && texte(b) === 'Ajouter');
const boutonDuPanneau = (env: Env) => boutons(env.page).find((b) => !b.closest('[role="dialog"]') && !b.hasAttribute('aria-label') && texte(b) === 'Ajouter un spot');

async function ouvrirLeFormulaire(env: Env, bouton: HTMLElement | undefined): Promise<void> {
  expect(bouton, 'bouton « Ajouter un spot »').toBeDefined();
  bouton!.click();
  await env.stabiliser();
  expect(dialogue(env)).not.toBeNull();
}

async function remplir(env: Env): Promise<void> {
  const f = dialogue(env)!;
  const nom = f.querySelector<HTMLInputElement>('input[type="text"]')!;
  nom.value = 'Pont de Cé';
  nom.dispatchEvent(new Event('input', { bubbles: true }));
  boutons(f).find((b) => texte(b) === '2e catégorie')!.click();
  boutons(f).find((b) => texte(b) === 'Rivière')!.click();
  await env.stabiliser();
  const espion = vi.spyOn(L.Map.prototype, 'layerPointToLatLng').mockReturnValue(L.latLng(PONT_DE_CE.lat, PONT_DE_CE.lng));
  try {
    f.querySelector('[role="region"][aria-label="Position"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 50, clientY: 50 }));
  } finally {
    espion.mockRestore();
  }
  await env.stabiliser();
}

async function fermer(env: Env, par: 'Enregistrer' | 'Annuler'): Promise<void> {
  if (par === 'Enregistrer') await remplir(env);
  boutons(dialogue(env)!).find((b) => texte(b) === par)!.click();
  await env.stabiliser();
  expect(dialogue(env)).toBeNull();
}

describe('SpotsPage : retour du focus à la fermeture du formulaire (US 299)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('given aucun spot, when j\'enregistre mon premier spot, then le focus va sur « Ajouter » du haut, qui remplace le bouton du panneau', async () => {
    const env = await ouvrir([]);
    expect(boutonDuHaut(env)).toBeUndefined();
    await ouvrirLeFormulaire(env, boutonDuPanneau(env));

    await fermer(env, 'Enregistrer');

    expect(boutonDuPanneau(env)).toBeUndefined();
    expect(boutonDuHaut(env)).toBeDefined();
    expect(document.activeElement).toBe(boutonDuHaut(env));
  });

  it('given aucun spot, when j\'annule le formulaire, then le focus revient sur « Ajouter un spot » du panneau', async () => {
    const env = await ouvrir([]);
    await ouvrirLeFormulaire(env, boutonDuPanneau(env));

    await fermer(env, 'Annuler');

    expect(document.activeElement).toBe(boutonDuPanneau(env));
  });

  it('given des spots, when j\'enregistre un spot, then le focus revient sur « Ajouter » du haut', async () => {
    const env = await ouvrir([ETANG]);
    await ouvrirLeFormulaire(env, boutonDuHaut(env));

    await fermer(env, 'Enregistrer');

    expect(document.activeElement).toBe(boutonDuHaut(env));
  });

  it('given des spots, when j\'annule le formulaire, then le focus revient sur « Ajouter » du haut', async () => {
    const env = await ouvrir([ETANG]);
    await ouvrirLeFormulaire(env, boutonDuHaut(env));

    await fermer(env, 'Annuler');

    expect(document.activeElement).toBe(boutonDuHaut(env));
  });
});

describe('SpotsPage : un spot supprimé ailleurs (US 299)', () => {
  const carte = (env: Env) => env.page.querySelector<HTMLElement>('[role="region"][aria-label="Carte des spots"]')!;
  const marqueur = (env: Env, nom: string) => [...env.page.querySelectorAll<HTMLElement>('.leaflet-marker-icon')].find((m) => m.getAttribute('title') === nom)!;

  it('given un spot choisi, when il disparaît de la liste, then plus aucun spot n\'est choisi et la carte se cadre sur les spots restants', async () => {
    const env = await ouvrir([ETANG, SEVRE]);
    marqueur(env, 'La Sèvre à Clisson').click();
    await env.stabiliser();
    expect(env.page.querySelector('[aria-label="Spot choisi"]')).not.toBeNull();

    env.retirer('s2');
    await env.stabiliser();

    expect(env.page.querySelector('[aria-label="Spot choisi"]')).toBeNull();
    expect(texte(env.page.querySelector('[aria-label="Choisir un spot"]'))).toBe('Touche un spot sur la carte pour le choisir.');
    expect(env.page.querySelector('.leaflet-marker-icon[aria-current]')).toBeNull();
    // Le spot restant est seul : la carte se cadre sur lui, à l'échelle d'une commune.
    expect(Number(carte(env).dataset['centreLat'])).toBeCloseTo(47.5, 3);
    expect(Number(carte(env).dataset['centreLng'])).toBeCloseTo(-0.9, 3);
    expect(Number(carte(env).dataset['zoom'])).toBeGreaterThanOrEqual(12);
  });
});
