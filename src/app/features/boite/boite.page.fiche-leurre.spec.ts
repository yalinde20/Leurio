/*
 * US 124 : voir les vidéos des animations d'un leurre de ma boîte (PLAN §3, §4, §7, §9 bis).
 * Maquette validée : docs/maquettes/us-124-videos-animations-leurre.html (états A à J).
 *
 * Contrat du DOM :
 *  - un tap sur `button.tuile` ouvre la fiche `app-fiche-leurre` (état d'URL `?leurre=<id>`), plus le formulaire : il s'ouvre par « Modifier » ;
 *  - fiche : bouton `aria-label="Retour à ma boîte"`, `h1` nom du type, famille, `.det`, « Comment l'animer », une `article.anim` par animation
 *    du type (`h2` nom, `p.geste`), dans l'ordre de `techniques` du type ;
 *  - vidéo : `button.apercu` « Lire la vidéo : <nom> » -> `iframe.lecteur` + `p.credit` ; boucle « self » disponible : « Lire la boucle : <nom> » -> `<video>` ;
 *    « Vidéo à venir », « Vidéo indisponible hors ligne », `div.panne[role=alert]` + « Réessayer », question de consentement, `p.refus`, `p.attente[role=status]`.
 * Doubles : SOURCE_TACKLE_BOX, CatalogService, SOURCE_COMPTE et SOURCE_PROFIL (ConsentementsService) et `fetch` global (aucun réseau réel).
 */
import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { CatalogService } from '../../core/data/catalog.service';
import { SOURCE_COMPTE } from '../../core/data/compte.service';
import { SOURCE_PROFIL } from '../../core/data/profil.service';
import { DocumentLeurre, SOURCE_TACKLE_BOX } from '../../core/data/tackle-box.service';
import { BoitePage } from './boite.page';

const TYPES = [
  { id: 'shad', nom: 'Shad', famille: 'souples', techniques: ['lineaire', 'tiree-relachee', 'verticale'] },
  // Ordre volontairement différent de celui des animations du contenu.
  { id: 'jerk', nom: 'Minnow', famille: 'durs', techniques: ['twitching', 'lineaire'] },
];
const FAMILLES = [
  { id: 'souples', nom: 'Souples', pictogramme: 'pictogrammes/souples.svg' },
  { id: 'durs', nom: 'Durs', pictogramme: 'pictogrammes/durs.svg' },
];

interface Video {
  provider: string;
  id?: string;
  fichier?: string;
  auteur?: string;
  boucle?: boolean;
  horsLigne?: boolean;
}
const youtube = (id: string, auteur: string): Video => ({ provider: 'youtube', id, auteur });
const boucle = (nom: string): Video => ({ provider: 'self', fichier: `videos/${nom}.mp4`, boucle: true, horsLigne: true });
const animation = (id: string, nom: string, videos: Video[]) => ({
  id,
  nom,
  geste: `Geste de l'animation ${nom}.`,
  trajectoire: `trajectoires/${id}.svg`,
  videos,
});
const ANIMATIONS = () => [
  animation('lineaire', 'Linéaire', [youtube('idLineaire', 'Auteur Un'), boucle('lineaire')]),
  animation('tiree-relachee', 'Tirée-relâchée', [youtube('idTiree', 'Auteur Deux'), boucle('tiree-relachee')]),
  animation('verticale', 'Verticale', [youtube('idVerticale', 'Auteur Trois'), boucle('verticale')]),
  animation('twitching', 'Twitching', [youtube('idTwitch', 'Auteur Quatre')]),
];

const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 350 132"><path data-role="trajet" d="M0 0L10 10"/><circle data-role="repere" cx="5" cy="5" r="9"/><text data-role="legende" x="1" y="1">Légende</text></svg>';

const QUESTION = 'Cette vidéo est hébergée par YouTube. La charger ?';
const HORS_LIGNE = 'Vidéo indisponible hors ligne';
const A_VENIR = 'Vidéo à venir';
const INDISPONIBLES = 'Les animations de ce leurre ne sont pas disponibles pour le moment.';

const compact = (t: string | null | undefined): string => (t ?? '').replace(/[\s\u00a0\u202f]/g, '');
const attendre = () => new Promise<void>((r) => setTimeout(r));

const doc = (id: string, createdAt: number, extra: Record<string, unknown> = {}): DocumentLeurre => ({
  id,
  enAttente: false,
  data: { typeId: 'shad', tailleCm: 7, poidsG: 10, couleur: 'gardon', marque: 'Sakura', createdAt, ...extra },
});

interface Options {
  leurres?: DocumentLeurre[];
  animations?: ReturnType<typeof animation>[] | 'attente' | 'echec';
  /** Consentement vidéo stocké ; « attente » : jamais lu ; « echec » : lecture en échec. */
  consentement?: boolean | null | 'attente' | 'echec';
  /** Boucles « self » réellement livrées ; les autres fichiers reçoivent index.html, comme le serveur. */
  boucles?: string[];
  /** Ce que fait la sonde de l'hôte vidéo. */
  hote?: 'ok' | 'panne' | 'muet';
  horsLigne?: boolean;
  url?: string;
}

let enLigne: ReturnType<typeof vi.spyOn>;

async function afficher({ leurres = [doc('a', 2000), doc('b', 1000, { typeId: 'jerk' })], animations = ANIMATIONS(), consentement = true, boucles = [], hote = 'ok', horsLigne = false, url }: Options = {}) {
  enLigne.mockReturnValue(!horsLigne);
  const reseau = { hote };
  const sondes: { url: string; init?: RequestInit }[] = [];
  vi.stubGlobal('fetch', async (entree: RequestInfo | URL, init?: RequestInit) => {
    const adresse = entree instanceof Request ? entree.url : String(entree);
    if (adresse.includes('youtube')) {
      sondes.push({ url: adresse, init });
      if (reseau.hote === 'panne') throw new TypeError('Failed to fetch');
      if (reseau.hote === 'muet') return new Promise<Response>(() => undefined);
      return new Response(null, { status: 200 });
    }
    const livree = boucles.some((b) => adresse.includes(`videos/${b}.mp4`));
    return new Response('x', { status: 200, headers: { 'content-type': livree ? 'video/mp4' : 'text/html' } });
  });

  let docs = [...leurres];
  let rappel: ((d: DocumentLeurre[]) => void) | null = null;
  const source = {
    uid: async () => 'u1',
    ecouter: (_u: string, ok: (d: DocumentLeurre[]) => void) => {
      rappel = ok;
      ok([...docs]);
      return () => undefined;
    },
    ajouter: async () => undefined,
    modifier: async (_u: string, id: string, data: Record<string, unknown>) => {
      docs = docs.map((d) => (d.id === id ? { ...d, data: { ...(d.data as object), ...data } } : d));
      rappel?.([...docs]);
    },
    supprimer: async (_u: string, id: string) => {
      docs = docs.filter((d) => d.id !== id);
      rappel?.([...docs]);
    },
  };
  const catalogue = {
    typesDeLeurres: async () => TYPES,
    famillesDeLeurres: async () => FAMILLES,
    animations: () => {
      if (animations === 'attente') return new Promise(() => undefined);
      if (animations === 'echec') return Promise.reject(new Error('illisible'));
      return Promise.resolve(animations);
    },
    kitDeDepart: async () => [],
    couleurs: async () => [],
    pictogramme: async () => SVG,
  };
  const ecrituresProfil: unknown[] = [];
  const profil = {
    lireConsentements: () => {
      if (consentement === 'attente') return new Promise(() => undefined);
      if (consentement === 'echec') return Promise.reject(new Error('hors ligne'));
      return Promise.resolve({ analytics: false, video: consentement });
    },
    mettreAJour: async (_u: string, donnees: unknown) => {
      ecrituresProfil.push(donnees);
    },
  };
  TestBed.configureTestingModule({
    imports: [BoitePage],
    providers: [
      provideIonicAngular(),
      { provide: SOURCE_TACKLE_BOX, useValue: source },
      { provide: CatalogService, useValue: catalogue },
      { provide: SOURCE_COMPTE, useValue: { uidCourant: async () => 'u1', connecterAnonymement: async () => 'u1', profilExiste: async () => true, ecrireProfil: async () => undefined } },
      { provide: SOURCE_PROFIL, useValue: profil },
    ],
  });
  const router = TestBed.inject(Router);
  // Le routeur écoute l'historique, comme dans l'app.
  router.initialNavigation();
  if (url) await router.navigateByUrl(url);
  const fixture = TestBed.createComponent(BoitePage);
  document.body.appendChild(fixture.nativeElement);
  const stabiliser = async () => {
    for (let i = 0; i < 5; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
      await attendre();
    }
  };
  await stabiliser();
  return {
    page: fixture.nativeElement as HTMLElement,
    fixture,
    stabiliser,
    router,
    location: TestBed.inject(Location),
    sondes,
    reseau,
    ecrituresProfil,
    supprimerAilleurs: (id: string) => {
      docs = docs.filter((d) => d.id !== id);
      rappel?.([...docs]);
    },
  };
}
type Env = Awaited<ReturnType<typeof afficher>>;

const tuiles = (page: HTMLElement) => [...page.querySelectorAll<HTMLElement>('button.tuile')];
const laFiche = (env: Env) => env.page.querySelector<HTMLElement>('app-fiche-leurre');
function fiche(env: Env): HTMLElement {
  const f = laFiche(env);
  if (!f) throw new Error("La fiche du leurre (app-fiche-leurre) n'est pas ouverte");
  return f;
}
const texte = (e: Element) => compact(e.textContent);
const nomDe = (e: Element) => compact(e.getAttribute('aria-label') ?? e.textContent);
const bouton = (racine: ParentNode, nom: string) => [...racine.querySelectorAll<HTMLElement>('button, ion-button')].find((b) => nomDe(b) === compact(nom));
const articles = (env: Env) => [...fiche(env).querySelectorAll<HTMLElement>('article.anim')];
function article(env: Env, nom: string): HTMLElement {
  const a = articles(env).find((x) => compact(x.querySelector('h2')?.textContent) === compact(nom));
  if (!a) throw new Error(`Aucune animation « ${nom} » dans la fiche`);
  return a;
}
const lecteurs = (env: Env) => [...env.page.querySelectorAll('iframe')];

async function cliquer(env: Env, b: HTMLElement | undefined | null, nom: string): Promise<void> {
  if (!b) throw new Error(`Aucun bouton « ${nom} »`);
  b.click();
  await env.stabiliser();
}
async function ouvrir(env: Env, index = 0): Promise<void> {
  await cliquer(env, tuiles(env.page)[index], `tuile n°${index + 1}`);
}
const lire = (env: Env, nom: string) => cliquer(env, bouton(article(env, nom), `Lire la vidéo : ${nom}`), `Lire la vidéo : ${nom}`);
const retour = (env: Env) => cliquer(env, bouton(fiche(env), 'Retour à ma boîte'), 'Retour à ma boîte');
const modifier = (env: Env) => cliquer(env, bouton(fiche(env), 'Modifier'), 'Modifier');
const formulaire = (env: Env) => env.page.querySelector<HTMLElement>('[role="dialog"]');

function saisirTaille(env: Env, valeur: string): void {
  const c = env.page.querySelector<HTMLInputElement>('#leurre-taille')!;
  c.value = valeur;
  c.dispatchEvent(new Event('input', { bubbles: true }));
}

function passerReseau(connecte: boolean): void {
  enLigne.mockReturnValue(connecte);
  window.dispatchEvent(new Event(connecte ? 'online' : 'offline'));
}

beforeEach(() => {
  enLigne = vi.spyOn(navigator, 'onLine', 'get');
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  TestBed.resetTestingModule();
  document.body.innerHTML = '';
});

describe('US 124 : les vidéos des animations d\'un leurre de ma boîte', () => {
  describe('critère 1 : seulement les animations du type du leurre, avec nom et vidéo si elle existe', () => {
    it('given un leurre dont le type a plusieurs animations, when je le sélectionne, then je vois ses animations et seulement les siennes, avec nom, geste et vidéo', async () => {
      const env = await afficher();
      await ouvrir(env);

      const f = fiche(env);
      expect(formulaire(env), 'le tap ouvre la fiche, pas le formulaire').toBeNull();
      expect(env.router.url).toContain('leurre=a');
      expect(f.querySelector('h1')?.textContent?.trim()).toBe('Shad');
      expect(texte(f)).toContain('Souples');
      expect(compact(f.querySelector('.det')?.textContent)).toBe(compact('7 cm · 10 g · gardon · Sakura'));
      expect(texte(f)).toContain(compact('Comment l\'animer'));
      expect(articles(env).map((a) => a.querySelector('h2')?.textContent?.trim())).toEqual(['Linéaire', 'Tirée-relâchée', 'Verticale']);
      for (const a of articles(env)) {
        const nom = a.querySelector('h2')!.textContent!.trim();
        expect(a.querySelector('p.geste')?.textContent?.trim()).toBe(`Geste de l'animation ${nom}.`);
        const apercu = a.querySelector('button.apercu');
        expect(apercu?.getAttribute('aria-label')).toBe(`Lire la vidéo : ${nom}`);
        expect(apercu?.querySelector('[aria-hidden="true"] svg, svg[aria-hidden="true"]'), `trajectoire en décor de ${nom}`).not.toBeNull();
      }
      expect(lecteurs(env), 'rien ne se lit ni ne se charge avant le tap').toHaveLength(0);
      expect(env.sondes).toEqual([]);
    });

    it('given un leurre d\'un autre type, when je le sélectionne, then je vois ses animations dans l\'ordre de son type', async () => {
      const env = await afficher();
      await ouvrir(env, 1);

      expect(fiche(env).querySelector('h1')?.textContent?.trim()).toBe('Minnow');
      expect(articles(env).map((a) => a.querySelector('h2')?.textContent?.trim())).toEqual(['Twitching', 'Linéaire']);
    });

    it('given un leurre aux dimensions décimales, sans marque et avec une photo, when je le sélectionne, then la fiche montre les nombres à la virgule, sans marque, et la photo', async () => {
      const env = await afficher({ leurres: [doc('a', 1, { tailleCm: 7.5, poidsG: 12.5, marque: '', photoUrl: 'https://exemple.fr/photo.jpg' })] });
      await ouvrir(env);

      expect(compact(fiche(env).querySelector('.det')?.textContent)).toBe(compact('7,5 cm · 12,5 g · gardon'));
      expect(fiche(env).querySelector('img[alt="Photo du leurre"]')?.getAttribute('src')).toBe('https://exemple.fr/photo.jpg');
    });

    it('given la fiche, when je touche « Modifier », then le formulaire prérempli s\'ouvre par-dessus, et « Annuler » revient à la fiche avec le focus sur « Modifier »', async () => {
      const env = await afficher();
      await ouvrir(env);
      await modifier(env);

      expect(formulaire(env)?.textContent).toContain('Modifier le leurre');
      expect(env.page.querySelector<HTMLInputElement>('#leurre-taille')?.value).toBe('7');
      expect(fiche(env).closest('[inert]') ?? fiche(env).querySelector('[inert]'), 'la fiche est inerte sous le formulaire').not.toBeNull();

      await cliquer(env, bouton(formulaire(env)!, 'Annuler'), 'Annuler');
      expect(formulaire(env)).toBeNull();
      expect(laFiche(env)).not.toBeNull();
      expect(document.activeElement && nomDe(document.activeElement)).toBe('Modifier');
    });

    it('given la fiche, when j\'enregistre une modification, then je reviens à la fiche à jour', async () => {
      const env = await afficher();
      await ouvrir(env);
      await modifier(env);
      saisirTaille(env, '12');
      await env.stabiliser();
      await cliquer(env, bouton(formulaire(env)!, 'Enregistrer'), 'Enregistrer');

      expect(formulaire(env)).toBeNull();
      expect(compact(fiche(env).querySelector('.det')?.textContent)).toBe(compact('12 cm · 10 g · gardon · Sakura'));
    });

    it('given la fiche, when je supprime le leurre depuis son formulaire, then je reviens à la boîte avec le focus sur « Ajouter un leurre »', async () => {
      const env = await afficher();
      await ouvrir(env);
      await modifier(env);
      await cliquer(env, bouton(formulaire(env)!, 'Supprimer'), 'Supprimer');
      await cliquer(env, bouton(document.querySelector('[role="alertdialog"]')!, 'Supprimer'), 'Supprimer (confirmation)');

      expect(formulaire(env)).toBeNull();
      expect(laFiche(env)).toBeNull();
      expect(tuiles(env.page)).toHaveLength(1);
      expect(env.router.url).not.toContain('leurre=');
      expect(document.activeElement?.getAttribute('aria-label')).toBe('Ajouter un leurre');
    });

    it('given la fiche ouverte, when le leurre est supprimé ailleurs, then la fiche se ferme et la boîte revient', async () => {
      const env = await afficher();
      await ouvrir(env);
      expect(laFiche(env)).not.toBeNull();

      env.supprimerAilleurs('a');
      await env.stabiliser();

      expect(laFiche(env)).toBeNull();
      expect(env.router.url).not.toContain('leurre=');
      expect(tuiles(env.page)).toHaveLength(1);
    });

    it('given une adresse qui désigne un leurre inconnu, when la boîte est lue, then la boîte s\'affiche sans fiche', async () => {
      const env = await afficher({ url: '/?leurre=inconnu' });

      expect(laFiche(env)).toBeNull();
      expect(env.router.url).not.toContain('leurre=');
      expect(tuiles(env.page)).toHaveLength(2);
    });
  });

  describe('critère 2 : la vidéo se lit dans l\'app', () => {
    it('given une fiche avec vidéo et le consentement accepté, when je la lance, then le lecteur YouTube est dans la fiche, en ligne (playsinline), avec ses commandes et le crédit', async () => {
      const env = await afficher();
      await ouvrir(env);
      await lire(env, 'Linéaire');

      const iframe = article(env, 'Linéaire').querySelector('iframe.lecteur');
      expect(iframe, 'lecteur dans l\'animation').not.toBeNull();
      const url = new URL(iframe!.getAttribute('src')!);
      expect(url.host).toBe('www.youtube-nocookie.com');
      expect(url.pathname).toBe('/embed/idLineaire');
      expect(url.searchParams.get('autoplay')).toBe('1');
      expect(url.searchParams.get('playsinline'), 'pas de plein écran automatique sur iPhone').toBe('1');
      expect(url.searchParams.get('controls'), 'pause et relecture possibles').not.toBe('0');
      expect(iframe!.getAttribute('allow')).toContain('autoplay');
      expect(iframe!.getAttribute('title')).toBe('Vidéo YouTube : Linéaire');
      expect(compact(article(env, 'Linéaire').querySelector('p.credit')?.textContent)).toBe(compact('Vidéo : Auteur Un'));
      expect(env.sondes).toHaveLength(1);
      expect(env.sondes[0].init?.mode).toBe('no-cors');
    });

    it('given un pêcheur qui n\'a jamais répondu, when il lance une vidéo, then la question s\'affiche dans cette animation, sans lecteur ni appel à YouTube', async () => {
      const env = await afficher({ consentement: null });
      await ouvrir(env);
      expect(texte(fiche(env))).not.toContain(compact(QUESTION));
      await lire(env, 'Tirée-relâchée');

      const a = article(env, 'Tirée-relâchée');
      expect(texte(a)).toContain(compact(QUESTION));
      expect(bouton(a, 'Non merci')).toBeTruthy();
      expect(bouton(a, 'Charger la vidéo')).toBeTruthy();
      expect(texte(article(env, 'Linéaire'))).not.toContain(compact(QUESTION));
      expect(lecteurs(env)).toHaveLength(0);
      expect(env.sondes).toEqual([]);
    });

    it('given la question affichée, when je touche « Charger la vidéo », then le choix est enregistré et cette vidéo démarre', async () => {
      const env = await afficher({ consentement: null });
      await ouvrir(env);
      await lire(env, 'Tirée-relâchée');
      await cliquer(env, bouton(article(env, 'Tirée-relâchée'), 'Charger la vidéo'), 'Charger la vidéo');

      expect(article(env, 'Tirée-relâchée').querySelector('iframe')?.getAttribute('src')).toContain('idTiree');
      expect(lecteurs(env)).toHaveLength(1);
      expect(env.ecrituresProfil).toMatchObject([{ consentements: { video: true } }]);
    });

    it('given la question affichée, when je touche « Non merci », then le refus est enregistré, une seule ligne renvoie vers Compte › Consentements et ni aperçu ni lecteur ne restent', async () => {
      const env = await afficher({ consentement: null });
      await ouvrir(env);
      await lire(env, 'Linéaire');
      await cliquer(env, bouton(article(env, 'Linéaire'), 'Non merci'), 'Non merci');

      expect(env.ecrituresProfil).toMatchObject([{ consentements: { video: false } }]);
      const refus = fiche(env).querySelectorAll('p.refus');
      expect(refus).toHaveLength(1);
      expect(refus[0].querySelector('a')?.getAttribute('href')).toBe('/compte/consentements');
      expect(fiche(env).querySelectorAll('button.apercu, iframe')).toHaveLength(0);
      expect(env.sondes).toEqual([]);
    });

    it('given la vidéo déjà refusée, when j\'ouvre la fiche, then les noms et explications restent, avec la ligne de refus avant la liste et sans aperçu', async () => {
      const env = await afficher({ consentement: false });
      await ouvrir(env);

      const refus = fiche(env).querySelector('p.refus')!;
      expect(compact(refus.textContent)).toContain(compact('Compte › Consentements'));
      expect(refus.compareDocumentPosition(articles(env)[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(articles(env)).toHaveLength(3);
      expect(article(env, 'Verticale').querySelector('p.geste')).not.toBeNull();
      expect(fiche(env).querySelectorAll('button.apercu, iframe')).toHaveLength(0);
    });

    it('given les consentements pas encore lus, when j\'ouvre la fiche, then les textes s\'affichent sans aperçu, lecteur, question ni refus', async () => {
      const env = await afficher({ consentement: 'attente' });
      await ouvrir(env);

      expect(articles(env)).toHaveLength(3);
      expect(article(env, 'Linéaire').querySelector('p.geste')).not.toBeNull();
      expect(fiche(env).querySelectorAll('button.apercu, iframe, p.refus')).toHaveLength(0);
      expect(texte(fiche(env))).not.toContain(compact(QUESTION));
      expect(env.sondes).toEqual([]);
    });

    it('given la lecture des consentements en échec, when je lance une vidéo, then la question est posée comme si je n\'avais jamais répondu', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const env = await afficher({ consentement: 'echec' });
      await ouvrir(env);
      await lire(env, 'Linéaire');

      expect(texte(article(env, 'Linéaire'))).toContain(compact(QUESTION));
      expect(lecteurs(env)).toHaveLength(0);
    });
  });

  describe('critère 3 : une seule vidéo à la fois', () => {
    it('given une vidéo en lecture, when j\'en lance une autre, then la première s\'arrête et reprend son aperçu', async () => {
      const env = await afficher();
      await ouvrir(env);
      await lire(env, 'Linéaire');
      await lire(env, 'Verticale');

      expect(lecteurs(env)).toHaveLength(1);
      expect(article(env, 'Verticale').querySelector('iframe')?.getAttribute('src')).toContain('idVerticale');
      expect(article(env, 'Linéaire').querySelector('iframe')).toBeNull();
      expect(bouton(article(env, 'Linéaire'), 'Lire la vidéo : Linéaire')).toBeTruthy();
    });

    it('given une vidéo en lecture, when je quitte la fiche, then elle s\'arrête', async () => {
      const env = await afficher();
      await ouvrir(env);
      await lire(env, 'Linéaire');
      expect(lecteurs(env)).toHaveLength(1);

      await retour(env);

      expect(laFiche(env)).toBeNull();
      expect(lecteurs(env)).toHaveLength(0);
    });

    it('given une boucle en lecture hors ligne, when j\'en lance une autre, then une seule <video> reste', async () => {
      const env = await afficher({ horsLigne: true, boucles: ['lineaire', 'verticale'] });
      await ouvrir(env);
      await cliquer(env, bouton(article(env, 'Linéaire'), 'Lire la boucle : Linéaire'), 'Lire la boucle : Linéaire');
      await cliquer(env, bouton(article(env, 'Verticale'), 'Lire la boucle : Verticale'), 'Lire la boucle : Verticale');

      expect(env.page.querySelectorAll('video')).toHaveLength(1);
      expect(article(env, 'Verticale').querySelector('video')).not.toBeNull();
    });
  });

  describe('critère 4 : animation sans vidéo', () => {
    it('given une animation sans vidéo dans le contenu, when j\'ouvre la fiche, then son nom et son explication restent avec « Vidéo à venir », sans lecteur vide', async () => {
      const animations = ANIMATIONS().map((a) => (a.id === 'verticale' ? { ...a, videos: [] } : a));
      const env = await afficher({ animations });
      await ouvrir(env);

      const a = article(env, 'Verticale');
      expect(a.querySelector('p.geste')?.textContent).toContain('Verticale');
      expect(texte(a)).toContain(compact(A_VENIR));
      expect(a.querySelectorAll('button.apercu, iframe, video')).toHaveLength(0);
      expect(bouton(article(env, 'Linéaire'), 'Lire la vidéo : Linéaire')).toBeTruthy();
    });

    it('given une animation avec une seule boucle déclarée mais non livrée, when j\'ouvre la fiche, then elle affiche « Vidéo à venir »', async () => {
      const animations = ANIMATIONS().map((a) => (a.id === 'verticale' ? { ...a, videos: [boucle('verticale')] } : a));
      const env = await afficher({ animations, boucles: [] });
      await ouvrir(env);

      const a = article(env, 'Verticale');
      expect(texte(a)).toContain(compact(A_VENIR));
      expect(a.querySelectorAll('button.apercu, iframe, video')).toHaveLength(0);
    });

    it('given une animation avec une seule boucle livrée, when je suis en ligne, then elle propose « Lire la boucle »', async () => {
      const animations = ANIMATIONS().map((a) => (a.id === 'verticale' ? { ...a, videos: [boucle('verticale')] } : a));
      const env = await afficher({ animations, boucles: ['verticale'] });
      await ouvrir(env);

      expect(bouton(article(env, 'Verticale'), 'Lire la boucle : Verticale')).toBeTruthy();
      expect(texte(article(env, 'Verticale'))).not.toContain(compact(A_VENIR));
    });
  });

  describe('critère 5 : hors ligne', () => {
    it('given hors ligne et aucune vidéo sur l\'appareil, when j\'ouvre la fiche, then noms et explications sont lisibles avec « Vidéo indisponible hors ligne »', async () => {
      const env = await afficher({ horsLigne: true });
      await ouvrir(env);

      expect(articles(env)).toHaveLength(3);
      for (const a of articles(env)) {
        expect(a.querySelector('h2')?.textContent?.trim()).toBeTruthy();
        expect(a.querySelector('p.geste')?.textContent?.trim()).toBeTruthy();
        expect(texte(a)).toContain(compact(HORS_LIGNE));
      }
      expect(fiche(env).querySelectorAll('button.apercu, iframe, video')).toHaveLength(0);
      expect(env.sondes).toEqual([]);
    });

    it('given hors ligne et la vidéo refusée, when j\'ouvre la fiche, then « Vidéo indisponible hors ligne » s\'affiche et la ligne de refus est masquée', async () => {
      const env = await afficher({ horsLigne: true, consentement: false });
      await ouvrir(env);

      expect(texte(article(env, 'Linéaire'))).toContain(compact(HORS_LIGNE));
      expect(fiche(env).querySelector('p.refus')).toBeNull();
    });

    it('given hors ligne et une boucle présente sur l\'appareil, when je la lance, then elle se lit dans la fiche (playsinline, commandes, muette, en boucle) et les autres animations restent indisponibles', async () => {
      const env = await afficher({ horsLigne: true, boucles: ['tiree-relachee'] });
      await ouvrir(env);
      const a = article(env, 'Tirée-relâchée');
      expect(texte(a)).not.toContain(compact(HORS_LIGNE));
      await cliquer(env, bouton(a, 'Lire la boucle : Tirée-relâchée'), 'Lire la boucle : Tirée-relâchée');

      const video = article(env, 'Tirée-relâchée').querySelector('video');
      expect(video).not.toBeNull();
      expect(video!.getAttribute('src')).toContain('assets/videos/tiree-relachee.mp4');
      expect(video!.hasAttribute('playsinline')).toBe(true);
      expect(video!.hasAttribute('controls') || video!.controls).toBe(true);
      expect(video!.hasAttribute('loop') || video!.loop).toBe(true);
      expect(video!.hasAttribute('muted') || video!.muted).toBe(true);
      expect(texte(article(env, 'Linéaire'))).toContain(compact(HORS_LIGNE));
    });

    it('given la fiche ouverte en ligne, when le réseau tombe puis revient, then les zones vidéo suivent sans recharger', async () => {
      const env = await afficher();
      await ouvrir(env);
      expect(fiche(env).querySelectorAll('button.apercu')).toHaveLength(3);

      passerReseau(false);
      await env.stabiliser();
      expect(fiche(env).querySelectorAll('button.apercu')).toHaveLength(0);
      expect(texte(article(env, 'Linéaire'))).toContain(compact(HORS_LIGNE));

      passerReseau(true);
      await env.stabiliser();
      expect(fiche(env).querySelectorAll('button.apercu')).toHaveLength(3);
      expect(texte(fiche(env))).not.toContain(compact(HORS_LIGNE));
    });
  });

  describe('critère 6 : une vidéo ne se charge pas', () => {
    it('given en ligne et un hôte vidéo en panne, when je lance la vidéo, then un message d\'erreur et « Réessayer » remplacent le lecteur de cette animation, le reste restant utilisable', async () => {
      const env = await afficher({ hote: 'panne' });
      await ouvrir(env);
      await lire(env, 'Linéaire');

      const panne = article(env, 'Linéaire').querySelector('div.panne[role="alert"]');
      expect(panne).not.toBeNull();
      expect(texte(panne!)).toContain(compact('La vidéo ne se charge pas.'));
      expect(bouton(panne!, 'Réessayer')).toBeTruthy();
      expect(article(env, 'Linéaire').querySelector('iframe')).toBeNull();
      expect(fiche(env).querySelectorAll('.panne')).toHaveLength(1);
      expect(bouton(article(env, 'Verticale'), 'Lire la vidéo : Verticale')).toBeTruthy();
      await modifier(env);
      expect(formulaire(env)).not.toBeNull();
    });

    it('given le message d\'erreur, when le réseau répond de nouveau et je touche « Réessayer », then la vidéo se charge', async () => {
      const env = await afficher({ hote: 'panne' });
      await ouvrir(env);
      await lire(env, 'Linéaire');
      env.reseau.hote = 'ok';
      await cliquer(env, bouton(article(env, 'Linéaire'), 'Réessayer'), 'Réessayer');

      expect(article(env, 'Linéaire').querySelector('iframe')?.getAttribute('src')).toContain('idLineaire');
      expect(fiche(env).querySelector('.panne')).toBeNull();
      expect(env.sondes).toHaveLength(2);
    });

    /** Lance « Linéaire » avec de faux minuteurs ; `avancer` fait passer le temps et redessine. */
    async function lancerSansReponse() {
      const env = await afficher({ hote: 'muet' });
      await ouvrir(env);
      const b = bouton(article(env, 'Linéaire'), 'Lire la vidéo : Linéaire');
      expect(b).toBeTruthy();
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const avancer = async (ms: number) => {
        await vi.advanceTimersByTimeAsync(ms);
        env.fixture.detectChanges();
        await vi.advanceTimersByTimeAsync(0);
        env.fixture.detectChanges();
      };
      b!.click();
      await avancer(0);
      await avancer(0);
      return { env, avancer };
    }

    it('given une vidéo sans aucune réponse, when 15 secondes passent, then le message d\'erreur et « Réessayer » s\'affichent', async () => {
      const { env, avancer } = await lancerSansReponse();
      expect(lecteurs(env)).toHaveLength(1);

      await avancer(14_000);
      expect(fiche(env).querySelector('.panne')).toBeNull();
      await avancer(1_100);

      expect(article(env, 'Linéaire').querySelector('div.panne[role="alert"]')).not.toBeNull();
      expect(lecteurs(env)).toHaveLength(0);
    });

    it('given un lecteur qui se charge avant 15 secondes, when le délai passe, then aucune erreur ne s\'affiche', async () => {
      const { env, avancer } = await lancerSansReponse();
      lecteurs(env)[0].dispatchEvent(new Event('load'));
      await avancer(20_000);

      expect(fiche(env).querySelector('.panne')).toBeNull();
      expect(lecteurs(env)).toHaveLength(1);
    });
  });

  describe('critère 7 : retour à la boîte', () => {
    it('given la fiche ouverte depuis la boîte, when je touche « Ma boîte », then je retrouve la même boîte et le focus revient sur la tuile', async () => {
      const env = await afficher();
      const tuile = tuiles(env.page)[1];
      await ouvrir(env, 1);
      expect(laFiche(env)).not.toBeNull();
      expect(tuile.closest('[inert]'), 'la boîte est inerte sous la fiche').not.toBeNull();

      await retour(env);

      expect(laFiche(env)).toBeNull();
      expect(env.router.url).not.toContain('leurre=');
      expect(tuiles(env.page)[1], 'la boîte n\'a pas été recréée').toBe(tuile);
      expect(tuile.closest('[inert]')).toBeNull();
      expect(document.activeElement).toBe(tuile);
    });

    it('given la fiche ouverte depuis la boîte, when je reviens par le navigateur (bouton, geste), then la fiche se ferme sur la même boîte', async () => {
      const env = await afficher();
      const tuile = tuiles(env.page)[0];
      await ouvrir(env);
      expect(laFiche(env)).not.toBeNull();

      env.location.back();
      await env.stabiliser();

      expect(laFiche(env)).toBeNull();
      expect(tuiles(env.page)[0]).toBe(tuile);
      expect(document.activeElement).toBe(tuile);
    });

    it('given un filtre choisi dans la boîte, when j\'ouvre une fiche puis je reviens, then le filtre est toujours là', async () => {
      const env = await afficher();
      const filtre = () => bouton(env.page.querySelector('[role="radiogroup"][aria-label="Famille"]')!, 'Durs')!;
      await cliquer(env, filtre(), 'Durs');
      expect(tuiles(env.page)).toHaveLength(1);
      await ouvrir(env);
      expect(fiche(env).querySelector('h1')?.textContent?.trim()).toBe('Minnow');

      await retour(env);

      expect(filtre().getAttribute('aria-checked')).toBe('true');
      expect(tuiles(env.page)).toHaveLength(1);
    });

    it('given une fiche ouverte directement par son adresse, when je touche « Ma boîte », then la boîte s\'affiche', async () => {
      const env = await afficher({ url: '/?leurre=a' });
      expect(fiche(env).querySelector('h1')?.textContent?.trim()).toBe('Shad');

      await retour(env);

      expect(laFiche(env)).toBeNull();
      expect(env.router.url).not.toContain('leurre=');
      expect(tuiles(env.page)).toHaveLength(2);
    });
  });

  describe('chargement et contenu illisible', () => {
    it('given les animations pas encore lues, when j\'ouvre la fiche, then « Chargement des animations… » s\'affiche', async () => {
      const env = await afficher({ animations: 'attente' });
      await ouvrir(env);

      expect(compact(fiche(env).querySelector('p.attente[role="status"]')?.textContent)).toBe(compact('Chargement des animations…'));
      expect(articles(env)).toHaveLength(0);
    });

    it.each([
      ['un contenu illisible', 'echec' as const],
      ['aucune animation dans le contenu', [] as ReturnType<typeof animation>[]],
    ])('given %s, when j\'ouvre la fiche, then un message le dit et « Modifier » reste utilisable', async (_cas, animations) => {
      const env = await afficher({ animations });
      await ouvrir(env);

      expect(texte(fiche(env))).toContain(compact(INDISPONIBLES));
      expect(articles(env)).toHaveLength(0);
      await modifier(env);
      expect(formulaire(env)?.textContent).toContain('Modifier le leurre');
    });
  });
});
