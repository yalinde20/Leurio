/*
 * US 297 : « Le combo », détail du conseil et geste pas à pas (PLAN §3, §7, §9, §9 bis, §11).
 * Maquette VALIDÉE : docs/maquettes/us-297-le-combo-detail-du-conseil.html. Un seul écran remplace le détail (US 86)
 * et la fiche animation (US 8) : le bouton « Voir l'animation » disparaît.
 *
 * Les tests passent par l'app réelle (App + routes) : écran « Conseil », tap sur un coup, détail. Doubles du projet seulement :
 * CatalogService, ConditionsService, MoteurService, PositionService, AstroService, SOURCE_TACKLE_BOX, SOURCE_COMPTE, SOURCE_PROFIL.
 *
 * Contrat du DOM (pris dans la maquette) ; tout se lit DANS l'écran de détail, dont l'hôte reste `app-conseil-detail`
 * (l'écran « Conseil » reste vivant derrière lui) :
 *  - barre du haut : le texte « Coup 01 · sandre » (rang sur 2 chiffres, nom de l'espèce du conseil en minuscules) ;
 *  - identité : `app-pictogramme-famille` (`svg[role="img"]` nommé par la famille), un `h1` avec le nom du type,
 *    puis la ligne « Famille · taille · couleur » (« Souples · 8 cm · gardon ») ;
 *  - ligne de la boîte : `app-ligne-boite` (US 105), juste sous l'identité, sans bouton ni lien ;
 *  - fiche : des lignes `.rj` « Profondeur », « Vitesse », « Poids de tête », « Où le lancer » ; « Profondeur » et « Vitesse » portent une
 *    jauge `[role="img"]` dont l'`aria-label` vaut « n sur 3 », suivie de la valeur en texte ;
 *  - « Le geste » : un `h2` avec le nom de la technique, le libellé « Le geste », la trajectoire (`svg[role="img"]` dont l'`aria-label`
 *    commence par « Trajectoire », formes lues dans le SVG que nomme le champ `trajectoire` de la technique, par
 *    `CatalogService.pictogramme(chemin)`, le lecteur de SVG de assets/ déjà utilisé pour les familles), puis une liste `ol` d'étapes :
 *    un `li` par étape, « n », titre en gras, détail ;
 *  - « Erreur à éviter : » (libellé en gras) puis le texte du contenu ; « Pourquoi ce conseil » puis une liste `ul` d'un `li` par règle ;
 *  - bouton « Voir le geste en vidéo » (texte exact) ; il ouvre un dialogue `[role="dialog"]` nommé « Le geste en vidéo », où se trouve
 *    le `<video>` de la boucle courte (et, en ligne, la rubrique « Vidéo complète » de `app-video-player`, US 10 et 11) ;
 *  - chargement : le détail lit `CatalogService.animations()` à son ouverture ; tant qu'elle n'a pas répondu, le leurre, la profondeur,
 *    le poids de tête, les postes et le pourquoi sont là, un `role="status"` dit « Chargement du geste… », la vitesse, le geste et l'erreur
 *    à éviter manquent et le bouton vidéo est désactivé.
 * Temps : faux timers sur `Date`. Maintenant = lundi 9 novembre 2026, 14 h à Paris.
 */
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { App } from '../../app';
import { routes } from '../../app.routes';
import { AstroService, LuneDuMoment, SoleilDuJour } from '../../core/data/astro.service';
import { Animation, CatalogService, Couleur, Espece, FamilleLeurre, TypeLeurre } from '../../core/data/catalog.service';
import { SOURCE_COMPTE, SourceCompte } from '../../core/data/compte.service';
import { ConditionsService, ReleveActuel } from '../../core/data/conditions.service';
import { MoteurService } from '../../core/data/moteur.service';
import { PositionService, ResultatPosition } from '../../core/data/position.service';
import { SOURCE_PROFIL } from '../../core/data/profil.service';
import { DocumentLeurre, SOURCE_TACKLE_BOX } from '../../core/data/tackle-box.service';
import { Conditions } from '../../core/engine/conditions';
import { Conseil, ResultatConseil } from '../../core/engine/scorer';
import { compact, liensDesCoups, ouvrirAutresCoups } from './conseil.page.aides';

const ANGERS: ResultatPosition = { disponible: true, source: 'gps', latitude: 47.47, longitude: -0.55, precisionM: 10, departement: '49' };
const SOLEIL: SoleilDuJour = { lever: new Date('2026-11-09T06:32:00Z'), coucher: new Date('2026-11-09T17:01:00Z') };
const MAINTENANT = new Date('2026-11-09T13:00:00Z');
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

// Coup 1 : shad (mi-eau), tirée-relâchée (lent) ; coup 2 : minnow (surface), twitching (rapide) ; coup 3 : cuiller (fond), linéaire (moyen).
const TYPES = [
  { id: 'shad', nom: 'Shad', article: 'un', famille: 'souples', zoneNage: 'mi-eau', tailleCm: [7, 12], poidsTeteG: [5, 10] },
  { id: 'minnow', nom: 'Minnow (jerkbait)', article: 'un', famille: 'durs', zoneNage: 'surface', tailleCm: [7, 13] },
  { id: 'cuiller', nom: 'Cuillère tournante', article: 'une', famille: 'metalliques', zoneNage: 'fond', poidsG: [3, 10] },
] as unknown as TypeLeurre[];
const FAMILLES = [
  { id: 'souples', nom: 'Souples', pictogramme: 'pictogrammes/souples.svg' },
  { id: 'durs', nom: 'Durs', pictogramme: 'pictogrammes/durs.svg' },
  { id: 'metalliques', nom: 'Métalliques', pictogramme: 'pictogrammes/metalliques.svg' },
] as unknown as FamilleLeurre[];

const SVG_FAMILLE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle data-point="" cx="13" cy="30" r="5"/><path d="M1 1h2"/></svg>';
const TRAJET_TIREE = 'M20 24Q24 80 40 108Q56 50 80 50';
const TRAJET_TWITCHING = 'M10 20L50 60L90 20';
const SVGS: Record<string, string> = {
  'pictogrammes/souples.svg': SVG_FAMILLE,
  'pictogrammes/durs.svg': SVG_FAMILLE,
  'pictogrammes/metalliques.svg': SVG_FAMILLE,
  'trajectoires/tiree-relachee.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 350 132"><path d="${TRAJET_TIREE}"/></svg>`,
  'trajectoires/twitching.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 350 132"><path d="${TRAJET_TWITCHING}"/></svg>`,
  'trajectoires/lineaire.svg': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 350 132"><path d="M0 60H350"/></svg>',
};

const BOUCLE = { provider: 'self', fichier: 'videos/animation-video-test.mp4', boucle: true, horsLigne: true, licence: 'propre' };
const YOUTUBE = { provider: 'youtube', id: 'yt123', start: 42, auteur: 'La Minute Carna', lienAuteur: 'https://www.youtube.com/@laminutecarna' };

const ETAPES_TIREE = [
  { titre: 'Lance', detail: 'Envoie le shad vers le large, au-delà du poste que tu vises.' },
  { titre: 'Laisse couler', detail: "Garde le fil tendu jusqu'à ce que le leurre touche le fond." },
  { titre: 'Tire', detail: "Lève la canne d'un coup souple pour décoller le leurre." },
  { titre: 'Relâche', detail: 'Redescends la canne en reprenant le mou, puis recommence.' },
];
// Ordre volontairement ni alphabétique ni logique : l'écran suit l'ordre du contenu.
const ETAPES_TWITCHING = [
  { titre: 'Jette', detail: 'Lance au-delà du poste.' },
  { titre: 'Abaisse la canne', detail: 'Pointe-la vers l’eau.' },
  { titre: 'Donne un coup sec', detail: 'Du poignet, sans bouger le bras.' },
];
const ERREUR_TIREE = 'Laisser le fil détendu pendant la descente : tu ne sens pas la touche, qui vient souvent à la chute.';
const VITESSE_TIREE = 'Lente, avec une pause au fond à chaque tirée';
const VITESSE_TWITCHING = 'Rapide et saccadée, plus lente en eau froide';
const VITESSE_LINEAIRE = 'Lente à moyenne, régulière';
const GESTE_TIREE = "Laisse le leurre toucher le fond puis lève la canne. C'est l'ancien paragraphe.";

const ANIMATIONS = [
  {
    id: 'tiree',
    nom: 'Tirée-relâchée',
    geste: GESTE_TIREE,
    vitesse: VITESSE_TIREE,
    rythme: 'lent',
    erreurAEviter: ERREUR_TIREE,
    difficulte: 2,
    etapes: ETAPES_TIREE,
    trajectoire: 'trajectoires/tiree-relachee.svg',
    videos: [YOUTUBE, BOUCLE],
  },
  {
    id: 'twitching',
    nom: 'Twitching',
    geste: 'Donne de petits coups de canne secs.',
    vitesse: VITESSE_TWITCHING,
    rythme: 'rapide',
    erreurAEviter: 'Trop de pauses.',
    difficulte: 3,
    etapes: ETAPES_TWITCHING,
    trajectoire: 'trajectoires/twitching.svg',
    videos: [BOUCLE],
  },
  {
    id: 'lineaire',
    nom: 'Linéaire',
    geste: 'Mouline.',
    vitesse: VITESSE_LINEAIRE,
    rythme: 'moyen',
    erreurAEviter: 'Mouliner trop vite.',
    difficulte: 1,
    etapes: [{ titre: 'Mouline', detail: 'À vitesse régulière.' }],
    trajectoire: 'trajectoires/lineaire.svg',
    videos: [BOUCLE],
  },
] as unknown as Animation[];
const COULEURS = [{ id: 'gardon', nom: 'Gardon' }] as Couleur[];
const ESPECES = [{ code: 'SAN', nom: 'Sandre', postes: ['cassures', 'fond', 'piles de pont'] }] as unknown as Espece[];

const POURQUOI = [
  "À 11,5 °C, l'activité du poisson (sandre) est ralentie : une animation lente lui convient.",
  "En automne, c'est un leurre et une animation de saison (shad, tirée-relâchée).",
  'Par eau froide, prends un modèle plutôt petit, autour de 8 cm.',
];

const conseil = (surcharge: Partial<Conseil>): Conseil => ({
  typeId: 'shad',
  techniqueId: 'tiree',
  especeCode: 'SAN',
  score: 10,
  pourquoi: POURQUOI,
  couleur: 'gardon',
  taille: { valeur: 8, unite: 'cm' },
  ...surcharge,
});
const TOP3: ResultatConseil = {
  conseils: [
    conseil({ score: 9 }),
    conseil({ typeId: 'minnow', techniqueId: 'twitching', score: 7, pourquoi: ['Une animation vive convient.'], taille: { valeur: 9, unite: 'cm' } }),
    conseil({ typeId: 'cuiller', techniqueId: 'lineaire', score: 5, pourquoi: [], taille: { valeur: 5, unite: 'g' } }),
  ],
  explications: [],
};

const doc = (id: string, typeId: string, tailleCm: number, poidsG: number, couleur: string): DocumentLeurre => ({
  id,
  data: { typeId, tailleCm, poidsG, couleur, marque: '', createdAt: 1000 },
  enAttente: false,
});
/** Le shad est dans la boîte ; le minnow et la cuillère n'y sont pas. */
const BOITE = [doc('a1', 'shad', 10, 12, 'gardon')];

interface Options {
  /** Ce que `animations()` rend une fois le détail ouvert : `null` = jamais de réponse (chargement). */
  animationsDuDetail?: 'normal' | 'en-attente';
  consentementVideo?: boolean | null;
}

/** Les chemins lus par le lecteur de SVG du contenu, pour vérifier que la trajectoire vient du champ du contenu. */
let svgLus: string[] = [];
/** Libère la réponse retardée de `animations()` (état de chargement). */
let libererAnimations: (() => void) | null = null;
let detailOuvertAuProchainAppel = false;

async function ouvrirLApp(options: Options = {}) {
  svgLus = [];
  libererAnimations = null;
  detailOuvertAuProchainAppel = false;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(MAINTENANT);
  const source = { uid: async () => 'u1', ecouter: (_u: string, ok: (d: DocumentLeurre[]) => void) => (ok([...BOITE]), () => undefined) };
  await TestBed.configureTestingModule({
    imports: [App],
    providers: [
      provideIonicAngular(),
      provideRouter(routes),
      { provide: SOURCE_TACKLE_BOX, useValue: source },
      {
        provide: SOURCE_COMPTE,
        useValue: {
          uidCourant: async () => 'uid-test-123',
          connecterAnonymement: async () => 'uid-test-123',
          profilExiste: async () => true,
          ecrireProfil: async () => undefined,
        } satisfies SourceCompte,
      },
      {
        provide: SOURCE_PROFIL,
        useValue: {
          mettreAJour: async () => undefined,
          lireConsentements: async () => ({ analytics: false, video: options.consentementVideo === undefined ? true : options.consentementVideo }),
        },
      },
      { provide: PositionService, useValue: { positionGps: async () => ANGERS } },
      {
        provide: CatalogService,
        useValue: {
          federation: async () => undefined,
          especes: async () => ESPECES,
          typesDeLeurres: async () => TYPES,
          famillesDeLeurres: async () => FAMILLES,
          animations: async () => {
            if (detailOuvertAuProchainAppel && options.animationsDuDetail === 'en-attente') {
              await new Promise<void>((fini) => (libererAnimations = fini));
            }
            return ANIMATIONS;
          },
          couleurs: async () => COULEURS,
          pictogramme: async (chemin: string) => {
            svgLus.push(chemin);
            const svg = SVGS[chemin];
            if (!svg) throw new Error(`SVG inconnu : ${chemin}`);
            return svg;
          },
        },
      },
      { provide: ConditionsService, useValue: { releve: async () => RELEVE } },
      {
        provide: AstroService,
        useValue: { soleil: (): SoleilDuJour => SOLEIL, lune: (): LuneDuMoment => ({ phase: 'Premier croissant', fractionEclairee: 0.3 }) },
      },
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
  return { page, stabiliser };
}
type Env = Awaited<ReturnType<typeof ouvrirLApp>>;

beforeEach(() => {
  localStorage.setItem('leurio.onboarding', JSON.stringify({ niveau: 'debutant', especesFavorites: [] }));
  // jsdom n'implémente pas la lecture des médias.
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

/** Touche le coup de ce rang : le « 01 » de la rivière, ou le « 02 » et le « 03 » de la feuille « 2 autres coups ». */
async function ouvrirDetail(env: Env, rang: number): Promise<HTMLElement> {
  if (rang > 1) await ouvrirAutresCoups(env);
  const lien = liensDesCoups(env.page).find((l) => compact(l.textContent).startsWith(`0${rang}`));
  if (!lien) throw new Error(`Pas de coup n° ${rang}`);
  detailOuvertAuProchainAppel = true;
  lien.click();
  await env.stabiliser();
  return ecran(env.page);
}

/** L'écran de détail : tout ce que ces tests lisent est dedans. Absent, il fait échouer le test. */
function ecran(page: HTMLElement): HTMLElement {
  const e = page.querySelector<HTMLElement>('app-conseil-detail');
  if (!e) throw new Error("Le détail du conseil (app-conseil-detail) n'est pas ouvert");
  return e;
}

const texte = (e: Element | null | undefined): string => compact(e?.textContent).toLowerCase();
const contient = (e: Element, fragment: string): boolean => texte(e).includes(compact(fragment).toLowerCase());
/** Les positions de chaque fragment dans le texte de l'écran : toutes trouvées, dans cet ordre. */
function dansLOrdre(e: Element, fragments: string[]): void {
  const t = texte(e);
  // Chaque fragment est cherché à partir de la fin du précédent : « Où le lancer » (fiche) ne doit pas passer pour l'étape « Lance ».
  let depuis = 0;
  let precedent = '';
  for (const f of fragments) {
    const position = t.indexOf(compact(f).toLowerCase(), depuis);
    expect(position, precedent ? `« ${f} » est affiché, après « ${precedent} »` : `« ${f} » est affiché`).toBeGreaterThan(-1);
    depuis = position + compact(f).length;
    precedent = f;
  }
}
const lignesFiche = (e: Element): HTMLElement[] => [...e.querySelectorAll<HTMLElement>('.rj')];
function ligneFiche(e: Element, libelle: string): HTMLElement {
  const l = lignesFiche(e).find((r) => compact(r.textContent).startsWith(compact(libelle)));
  if (!l) throw new Error(`Aucune ligne « ${libelle} » dans la fiche (.rj)`);
  return l;
}
const jauge = (ligne: HTMLElement): string | null => ligne.querySelector('[role="img"]')?.getAttribute('aria-label') ?? null;
const boutonVideo = (e: Element): HTMLButtonElement | undefined =>
  [...e.querySelectorAll<HTMLButtonElement>('button')].find((b) => compact(b.textContent) === compact('Voir le geste en vidéo'));
const gras = (e: Element, libelle: string): Element | undefined =>
  [...e.querySelectorAll('b, strong')].find((b) => compact(b.textContent) === compact(libelle));
const dialogueVideo = (): HTMLElement | null =>
  document.body.querySelector<HTMLElement>('[role="dialog"][aria-label="Le geste en vidéo"]');

describe('Le combo : détail du conseil et geste pas à pas (US 297)', () => {
  it("critère 1 : given le conseil n°1 « Shad, tirée-relâchée », when j'ouvre son détail, then je vois le titre « Coup 01 · sandre », le pictogramme de sa famille, le nom, la famille, la taille et la couleur", async () => {
    const env = await ouvrirLApp();
    const detail = await ouvrirDetail(env, 1);

    expect(contient(detail, 'Coup 01 · sandre')).toBe(true);
    const picto = detail.querySelector('app-pictogramme-famille svg[role="img"]');
    expect(picto?.getAttribute('aria-label'), 'pictogramme de la famille « Souples »').toBe('Souples');
    expect(picto?.querySelector('circle[data-point]'), 'dessiné depuis le SVG de la famille').not.toBeNull();
    expect([...detail.querySelectorAll('h1')].map((h) => compact(h.textContent))).toEqual([compact('Shad')]);
    expect(contient(detail, 'Souples · 8 cm · gardon')).toBe(true);
    dansLOrdre(detail, ['Coup 01 · sandre', 'Shad', 'Souples · 8 cm · gardon']);
  });

  it('critère 1 : given le conseil n°1 (shad, tirée-relâchée), when je lis la fiche, then « Profondeur » vaut « Mi-eau » (2 sur 3) et « Vitesse » le texte complet de la technique (1 sur 3), puis « Poids de tête » et « Où le lancer »', async () => {
    const env = await ouvrirLApp();
    const detail = await ouvrirDetail(env, 1);

    const profondeur = ligneFiche(detail, 'Profondeur');
    expect(jauge(profondeur)).toBe('2 sur 3');
    expect(compact(profondeur.textContent)).toBe(compact('Profondeur Mi-eau'));
    const vitesse = ligneFiche(detail, 'Vitesse');
    expect(jauge(vitesse)).toBe('1 sur 3');
    expect(compact(vitesse.textContent)).toBe(compact(`Vitesse ${VITESSE_TIREE}`));
    expect(compact(ligneFiche(detail, 'Poids de tête').textContent)).toBe(compact('Poids de tête 5 à 10 g'));
    expect(compact(ligneFiche(detail, 'Où le lancer').textContent)).toBe(compact('Où le lancer cassures, fond, piles de pont'));
    const libelles = ['Profondeur', 'Vitesse', 'Poids de tête', 'Où le lancer'].map(compact);
    expect(lignesFiche(detail).map((l) => libelles.find((x) => compact(l.textContent).startsWith(x)))).toEqual(libelles);
  });

  it("critère 1 : given un coup en surface et rapide (minnow, twitching), when j'ouvre son détail, then « Profondeur » vaut « Surface » (1 sur 3) et « Vitesse » est à 3 crans", async () => {
    const env = await ouvrirLApp();
    const detail = await ouvrirDetail(env, 2);

    expect(compact(ligneFiche(detail, 'Profondeur').textContent)).toBe(compact('Profondeur Surface'));
    expect(jauge(ligneFiche(detail, 'Profondeur'))).toBe('1 sur 3');
    expect(compact(ligneFiche(detail, 'Vitesse').textContent)).toBe(compact(`Vitesse ${VITESSE_TWITCHING}`));
    expect(jauge(ligneFiche(detail, 'Vitesse'))).toBe('3 sur 3');
  });

  it("critère 1 : given un coup au fond et à rythme moyen (cuillère, linéaire), when j'ouvre son détail, then « Profondeur » vaut « Fond » (3 sur 3) et « Vitesse » est à 2 crans sur 3", async () => {
    const env = await ouvrirLApp();
    const detail = await ouvrirDetail(env, 3);

    expect(compact(ligneFiche(detail, 'Profondeur').textContent)).toBe(compact('Profondeur Fond'));
    expect(jauge(ligneFiche(detail, 'Profondeur'))).toBe('3 sur 3');
    expect(compact(ligneFiche(detail, 'Vitesse').textContent)).toBe(compact(`Vitesse ${VITESSE_LINEAIRE}`));
    expect(jauge(ligneFiche(detail, 'Vitesse'))).toBe('2 sur 3');
  });

  it("critère 1 : given le contenu des techniques qui se charge, when j'ouvre le détail, then le leurre, la profondeur, le poids de tête, les postes et le pourquoi sont déjà là, avec « Chargement du geste… » et le bouton vidéo grisé, puis le geste arrive", async () => {
    const env = await ouvrirLApp({ animationsDuDetail: 'en-attente' });
    const detail = await ouvrirDetail(env, 1);

    expect(compact(detail.querySelector('h1')?.textContent)).toBe(compact('Shad'));
    expect(compact(ligneFiche(detail, 'Profondeur').textContent)).toBe(compact('Profondeur Mi-eau'));
    expect(compact(ligneFiche(detail, 'Poids de tête').textContent)).toBe(compact('Poids de tête 5 à 10 g'));
    expect(compact(ligneFiche(detail, 'Où le lancer').textContent)).toContain(compact('cassures'));
    expect([...detail.querySelectorAll('ul li')].map((l) => compact(l.textContent))).toEqual(POURQUOI.map(compact));
    expect(compact(detail.querySelector('[role="status"]')?.textContent)).toBe(compact('Chargement du geste…'));
    expect(compact(ligneFiche(detail, 'Vitesse').textContent)).toBe(compact('Vitesse'));
    expect(detail.querySelector('ol'), "pas d'étapes en attendant").toBeNull();
    expect(contient(detail, 'Erreur à éviter')).toBe(false);
    const bouton = boutonVideo(detail);
    expect(bouton, 'bouton « Voir le geste en vidéo »').toBeDefined();
    expect(bouton!.disabled).toBe(true);

    libererAnimations?.();
    await env.stabiliser();
    expect(detail.querySelector('[role="status"]')).toBeNull();
    expect(detail.querySelectorAll('ol li')).toHaveLength(ETAPES_TIREE.length);
    expect(boutonVideo(detail)!.disabled).toBe(false);
  });

  it("critère 2 : given le détail du shad, when je regarde la section « Le geste », then le nom de la technique, la trajectoire du contenu et les 4 étapes numérotées s'affichent dans l'ordre du contenu", async () => {
    const env = await ouvrirLApp();
    const detail = await ouvrirDetail(env, 1);

    expect([...detail.querySelectorAll('h2')].map((h) => compact(h.textContent))).toContain(compact('Tirée-relâchée'));
    expect(contient(detail, 'Le geste')).toBe(true);
    const trajectoire = detail.querySelector<SVGElement>('svg[role="img"][aria-label^="Trajectoire"]');
    expect(trajectoire, 'trajectoire dessinée').not.toBeNull();
    expect(trajectoire!.querySelector(`path[d="${TRAJET_TIREE}"]`), 'tracé lu dans le SVG nommé par le champ trajectoire').not.toBeNull();
    expect(svgLus).toContain('trajectoires/tiree-relachee.svg');

    const etapes = [...detail.querySelectorAll('ol li')];
    expect(etapes.map((l) => compact(l.textContent))).toEqual(ETAPES_TIREE.map((e, i) => compact(`${i + 1}${e.titre}${e.detail}`)));
    expect(gras(etapes[0], 'Lance'), 'titre de l\'étape en gras').toBeDefined();
    dansLOrdre(detail, ['Profondeur', 'Tirée-relâchée', 'Le geste', 'Lance', 'Laisse couler', 'Tire', 'Relâche', 'Erreur à éviter']);
  });

  it("critère 2 : given le détail d'un coup dont les étapes ne sont ni alphabétiques ni dans un ordre fixe, when je regarde « Le geste », then les étapes suivent l'ordre du contenu de leur technique", async () => {
    const env = await ouvrirLApp();
    const detail = await ouvrirDetail(env, 2);

    expect([...detail.querySelectorAll('ol li')].map((l) => compact(l.textContent))).toEqual(
      ETAPES_TWITCHING.map((e, i) => compact(`${i + 1}${e.titre}${e.detail}`)),
    );
    expect(detail.querySelector(`svg[role="img"][aria-label^="Trajectoire"] path[d="${TRAJET_TWITCHING}"]`)).not.toBeNull();
  });

  it("critère 2 : given le détail ouvert, when je cherche l'ancien paragraphe du geste et le bouton « Voir l'animation », then ils n'existent plus : les étapes les remplacent", async () => {
    const env = await ouvrirLApp();
    const detail = await ouvrirDetail(env, 1);

    expect(detail.querySelectorAll('ol li').length, 'les étapes sont là').toBeGreaterThan(0);
    expect(contient(detail, GESTE_TIREE)).toBe(false);
    const boutons = [...env.page.querySelectorAll<HTMLElement>('button, ion-button, a')];
    expect(boutons.some((b) => compact(b.textContent).includes(compact("Voir l'animation")))).toBe(false);
  });

  it("critère 4 : given le détail du shad, when je le lis, then « Erreur à éviter » porte le texte du contenu, puis « Pourquoi ce conseil » liste une phrase par règle déclenchée, dans l'ordre du moteur", async () => {
    const env = await ouvrirLApp();
    const detail = await ouvrirDetail(env, 1);

    expect(gras(detail, 'Erreur à éviter :'), 'libellé en gras').toBeDefined();
    expect(contient(detail, `Erreur à éviter : ${ERREUR_TIREE}`)).toBe(true);
    expect(contient(detail, 'Pourquoi ce conseil')).toBe(true);
    expect([...detail.querySelectorAll('ul li')].map((l) => compact(l.textContent))).toEqual(POURQUOI.map(compact));
    dansLOrdre(detail, ['Le geste', 'Relâche', `Erreur à éviter : ${ERREUR_TIREE}`, 'Pourquoi ce conseil', POURQUOI[0]]);
  });

  it("critère 5 : given le shad conseillé est dans ma boîte, when j'ouvre son détail, then « Dans ta boîte : Shad 10 cm gardon » est sous l'identité du leurre et avant la fiche, libellé en gras, sans action", async () => {
    const env = await ouvrirLApp();
    const detail = await ouvrirDetail(env, 1);

    expect(contient(detail, 'Dans ta boîte : Shad 10 cm gardon')).toBe(true);
    expect(gras(detail, 'Dans ta boîte :'), 'libellé en gras').toBeDefined();
    dansLOrdre(detail, ['Souples · 8 cm · gardon', 'Dans ta boîte : Shad 10 cm gardon', 'Profondeur']);
    const ligne = detail.querySelector('app-ligne-boite');
    expect(ligne?.querySelector('button, a, [role="button"]')).toBeNull();
  });

  it("critère 6 : given la cuillère conseillée est absente de ma boîte, when j'ouvre son détail, then « Il te manque : une cuillère tournante 3–10 g couleur gardon » est sous l'identité et avant la fiche, libellé en gras, sans bouton ni lien", async () => {
    const env = await ouvrirLApp();
    const detail = await ouvrirDetail(env, 3);

    expect(contient(detail, 'Il te manque : une cuillère tournante 3–10 g couleur gardon')).toBe(true);
    expect(gras(detail, 'Il te manque :'), 'libellé en gras').toBeDefined();
    expect(contient(detail, 'Dans ta boîte')).toBe(false);
    dansLOrdre(detail, ['Coup 03', 'Cuillère tournante', 'Il te manque :', 'Profondeur']);
    const ligne = detail.querySelector('app-ligne-boite');
    expect(ligne, 'la ligne de la boîte est affichée').not.toBeNull();
    expect(ligne!.querySelector('button, a, [role="button"]'), 'aucune action : « Il te manque » est une simple information').toBeNull();
  });

  it("critère 7 : given le détail du shad sans réseau, when je touche « Voir le geste en vidéo », then une feuille s'ouvre avec la boucle courte lancée, « Hors ligne : la vidéo complète sera disponible avec du réseau », et aucun lecteur tiers", async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const env = await ouvrirLApp();
    const detail = await ouvrirDetail(env, 1);
    expect(document.body.querySelector('video'), 'pas de vidéo avant le tap').toBeNull();
    expect(dialogueVideo()).toBeNull();

    const bouton = boutonVideo(detail);
    expect(bouton, 'bouton « Voir le geste en vidéo »').toBeDefined();
    bouton!.click();
    await env.stabiliser();

    const feuille = dialogueVideo();
    expect(feuille, 'feuille « Le geste en vidéo »').not.toBeNull();
    const v = feuille!.querySelector('video');
    expect(v, 'la boucle courte est dans la feuille').not.toBeNull();
    expect(v!.getAttribute('src') ?? v!.querySelector('source')?.getAttribute('src')).toMatch(/(^|\/)assets\/videos\/animation-video-test\.mp4$/);
    expect(v!.muted || v!.hasAttribute('muted')).toBe(true);
    expect(v!.loop || v!.hasAttribute('loop')).toBe(true);
    expect(v!.autoplay || v!.hasAttribute('autoplay')).toBe(true);
    expect(v!.hasAttribute('controls') || v!.controls).toBe(false);
    const lectures = vi.mocked(HTMLMediaElement.prototype.play).mock.calls.length;
    v!.dispatchEvent(new Event('canplay'));
    await env.stabiliser();
    expect(vi.mocked(HTMLMediaElement.prototype.play).mock.calls.length, 'la boucle est lancée').toBeGreaterThan(lectures);

    expect(contient(feuille!, 'Hors ligne : la vidéo complète sera disponible avec du réseau')).toBe(true);
    expect(document.body.querySelector('iframe')).toBeNull();
    expect(document.body.querySelector('[src*="youtube" i], [src*="vimeo" i], [src*="dailymotion" i]')).toBeNull();
    // Le titre « Vidéo complète » (h3) n'existe pas : la phrase « Hors ligne : la vidéo complète… » ne le remplace pas.
    expect([...feuille!.querySelectorAll('h3')].map((h) => compact(h.textContent))).not.toContain(compact('Vidéo complète'));
    expect(contient(feuille!, 'Charger la vidéo')).toBe(false);
  });

  it("given le détail du shad en ligne et la vidéo acceptée (US 10), when je touche « Voir le geste en vidéo », then la feuille montre la boucle et la vidéo complète dans le lecteur officiel", async () => {
    const env = await ouvrirLApp();
    const detail = await ouvrirDetail(env, 1);
    boutonVideo(detail)!.click();
    await env.stabiliser();

    const feuille = dialogueVideo();
    expect(feuille, 'feuille « Le geste en vidéo »').not.toBeNull();
    expect(feuille!.querySelector('video')).not.toBeNull();
    expect(contient(feuille!, 'Vidéo complète')).toBe(true);
    expect(feuille!.querySelector('iframe')?.getAttribute('src')).toContain('youtube-nocookie.com/embed/yt123');
  });
});
