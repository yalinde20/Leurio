/*
 * US 297 : états du combo que les critères d'acceptation (conseil-detail.page.combo.spec.ts) ne couvrent pas : la ligne de la boîte en attente,
 * la feuille « Le geste en vidéo » qui se referme. Mêmes doubles et même parcours (App + routes), avec un seul coup : le shad conseillé.
 */
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { App } from '../../app';
import { routes } from '../../app.routes';
import { AstroService, LuneDuMoment, SoleilDuJour } from '../../core/data/astro.service';
import { Animation, CatalogService, Couleur, Espece, TypeLeurre } from '../../core/data/catalog.service';
import { ConditionsService, ReleveActuel } from '../../core/data/conditions.service';
import { MoteurService } from '../../core/data/moteur.service';
import { PositionService, ResultatPosition } from '../../core/data/position.service';
import { DocumentLeurre, SOURCE_TACKLE_BOX } from '../../core/data/tackle-box.service';
import { Conditions } from '../../core/engine/conditions';
import { Conseil, ResultatConseil } from '../../core/engine/scorer';
import { compact } from './conseil.page.aides';

const ANGERS: ResultatPosition = { disponible: true, source: 'gps', latitude: 47.47, longitude: -0.55, precisionM: 10, departement: '49' };
const SOLEIL: SoleilDuJour = { lever: new Date('2026-11-09T06:32:00Z'), coucher: new Date('2026-11-09T17:01:00Z') };
const CONDITIONS: Conditions = {
  tempEau: 11.5,
  sourceTempEau: 'capteur',
  debitTendance: 'normal',
  pressionTendance48h: -8,
  nuages: 80,
  vent: 12,
  moment: 'jour',
  saison: 'automne',
  categorie: null,
  departement: '49',
  niveau: 'debutant',
};
const RELEVE: ReleveActuel = { conditions: CONDITIONS, pressionHpa: 1012, moinsPrecis: false };
const TYPES = [{ id: 'shad', nom: 'Shad', article: 'un', famille: 'souples', zoneNage: 'mi-eau', tailleCm: [7, 12] }] as unknown as TypeLeurre[];
const ANIMATIONS = [
  {
    id: 'tiree',
    nom: 'Tirée-relâchée',
    geste: 'g',
    vitesse: 'Lente',
    rythme: 'lent',
    erreurAEviter: 'e',
    etapes: [{ titre: 'Lance', detail: 'Envoie le shad.' }],
    trajectoire: 'trajectoires/tiree-relachee.svg',
    videos: [{ provider: 'self', fichier: 'videos/animation-video-test.mp4', boucle: true, horsLigne: true, licence: 'propre' }],
  },
] as unknown as Animation[];
const conseil: Conseil = {
  typeId: 'shad',
  techniqueId: 'tiree',
  especeCode: 'SAN',
  score: 9,
  pourquoi: ['Par eau froide, prends un modèle plutôt petit.'],
  couleur: 'gardon',
  taille: { valeur: 8, unite: 'cm' },
};
const TOP3: ResultatConseil = { conseils: [conseil], explications: [] };
const BOITE: DocumentLeurre[] = [{ id: 'a1', data: { typeId: 'shad', tailleCm: 10, poidsG: 12, couleur: 'gardon', marque: '', createdAt: 1000 }, enAttente: false }];

/** La boîte ne répond qu'à `libererLaBoite()` : tant que ce n'est pas fait, elle est « en lecture ». */
let libererLaBoite: () => void;

async function ouvrirLeDetail() {
  const source = {
    uid: async () => 'u1',
    ecouter: (_u: string, ok: (d: DocumentLeurre[]) => void) => {
      libererLaBoite = () => ok([...BOITE]);
      return () => undefined;
    },
  };
  await TestBed.configureTestingModule({
    imports: [App],
    providers: [
      provideIonicAngular(),
      provideRouter(routes),
      { provide: SOURCE_TACKLE_BOX, useValue: source },
      { provide: PositionService, useValue: { positionGps: async () => ANGERS } },
      {
        provide: CatalogService,
        useValue: {
          federation: async () => undefined,
          especes: async () => [{ code: 'SAN', nom: 'Sandre', postes: ['cassures'] }] as unknown as Espece[],
          typesDeLeurres: async () => TYPES,
          animations: async () => ANIMATIONS,
          couleurs: async () => [{ id: 'gardon', nom: 'Gardon' }] as Couleur[],
        },
      },
      { provide: ConditionsService, useValue: { releve: async () => RELEVE } },
      { provide: AstroService, useValue: { soleil: (): SoleilDuJour => SOLEIL, lune: (): LuneDuMoment => ({ phase: 'Premier croissant', fractionEclairee: 0.3 }) } },
      { provide: MoteurService, useValue: { conseiller: async () => TOP3 } },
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
  await router.navigateByUrl('/conseil');
  await stabiliser();
  page.querySelector<HTMLElement>('app-riviere-en-coupe a.coup')!.click();
  await stabiliser();
  return { page, stabiliser, detail: page.querySelector<HTMLElement>('app-conseil-detail')! };
}

beforeEach(() => {
  localStorage.setItem('leurio.onboarding', JSON.stringify({ niveau: 'debutant', especesFavorites: [] }));
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-09T13:00:00Z'));
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
  TestBed.resetTestingModule();
});

const bouton = (e: Element, texte: string): HTMLButtonElement | undefined =>
  [...e.querySelectorAll<HTMLButtonElement>('button')].find((b) => compact(b.textContent) === compact(texte));

describe('Le combo : états (US 297)', () => {
  it("given la boîte pas encore lue, when j'ouvre le détail, then un bloc en attente tient la place de la ligne de la boîte, puis la ligne « Dans ta boîte » arrive", async () => {
    const env = await ouvrirLeDetail();
    expect(env.detail.querySelector('app-ligne-boite')).toBeNull();
    expect(env.detail.querySelector('.defile > .sq[aria-hidden="true"]'), 'bloc en attente').not.toBeNull();

    libererLaBoite();
    await env.stabiliser();

    expect(compact(env.detail.querySelector('app-ligne-boite')?.textContent)).toContain(compact('Dans ta boîte : Shad 10 cm gardon'));
    expect(env.detail.querySelector('.defile > .sq[aria-hidden="true"]')).toBeNull();
  });

  it("given la feuille « Le geste en vidéo » ouverte, when je touche « Fermer », then la feuille et la vidéo disparaissent et le focus revient au bouton « Voir le geste en vidéo »", async () => {
    const env = await ouvrirLeDetail();
    const ouvrir = bouton(env.detail, 'Voir le geste en vidéo')!;
    ouvrir.click();
    await env.stabiliser();
    const feuille = env.detail.querySelector('[role="dialog"][aria-label="Le geste en vidéo"]');
    expect(feuille?.querySelector('video'), 'la boucle est dans la feuille').not.toBeNull();

    bouton(feuille!, 'Fermer')!.click();
    await env.stabiliser();
    await new Promise((r) => setTimeout(r, 0));

    expect(env.detail.querySelector('[role="dialog"]')).toBeNull();
    expect(env.detail.querySelector('video')).toBeNull();
    expect(document.activeElement).toBe(ouvrir);
  });

  it("given la feuille « Le geste en vidéo » ouverte, when j'appuie sur Échap, then elle se referme", async () => {
    const env = await ouvrirLeDetail();
    bouton(env.detail, 'Voir le geste en vidéo')!.click();
    await env.stabiliser();

    env.detail.querySelector('[role="dialog"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await env.stabiliser();

    expect(env.detail.querySelector('[role="dialog"]')).toBeNull();
  });
});
