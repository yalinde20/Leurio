/*
 * US 298 : la boîte en tuiles, avec les coups conseillés repérés. Maquette validée : docs/maquettes/us-298-la-boite-en-tuiles.html
 * (référence de tous les textes). Restyle : l'ajout, la modification, la suppression, la photo et le kit gardent leur comportement
 * (voir les specs des US 99 à 105) ; le formulaire et la feuille du kit ne changent pas.
 *
 * CONTRAT DU DOM (neutre sur les balises autres que celles-ci)
 *  - Titre : un `h1` « Ma boîte » ; son parent contient aussi le nombre de leurres, « 6 leurres » (« 1 leurre » au singulier,
 *    « Aucun leurre » si la boîte est vide). Le total ne change pas quand un filtre est actif. Pas de `ion-title`.
 *  - Tuiles : une `button.tuile` par leurre (le plus récent d'abord, comme avant), dans `.grille` (3 par ligne). Dans la tuile :
 *      `.nom` = nom du type, `.fam` = nom de la famille (rien d'autre : ni taille, ni poids, ni couleur, ni marque),
 *      le pictogramme de la famille (`[role="img"]` dont `aria-label` = nom de la famille, voir PictogrammeFamilleComponent) ou, quand le
 *      leurre a une photo, `img[alt="Photo du leurre"]` à sa place (jamais les deux). Un tap ouvre la fiche (US 124), dont « Modifier » ouvre le formulaire « Modifier le leurre ».
 *  - Conseils repérés : `.rang` dans la tuile, texte « 01 », « 02 » ou « 03 », `role="img"` et `aria-label="Conseil numéro N"`,
 *    couleur calculée = token `--lr-primaire`. Légende « 01 02 03 : conseillés en ce moment. » seulement s'il y a au moins un
 *    `.rang` dans la boîte entière.
 *    SOURCE DU RANG : `ConseilDetailStore` (le top 3 de l'écran Conseil, même source que le détail) : `pourLaBoite().conseils` est
 *    dans l'ordre du rang (index 0 = n°1). La page confronte ce top 3 à la boîte avec `trouverDansLaBoite` (le matcher de l'US 104) ;
 *    seul le leurre d'une correspondance « dans-ta-boite » porte le rang de son conseil (donc un seul leurre par conseil, le plus proche
 *    de la taille conseillée) ; une substitution ou « il-te-manque » ne porte aucun rang. `pourLaBoite() === null` (aucun conseil
 *    calculé) : aucun rang, aucune légende. Les rangs suivent le store à chaque changement (jamais de liste en dur).
 *  - Filtres : `[role="radiogroup"][aria-label="Famille"]` contenant des `[role="radio"]` (des `button`) : « Toutes » puis les familles de
 *    lure-families.json dans l'ordre du fichier. Le filtre actif porte `aria-checked="true"`, les autres `aria-checked="false"`.
 *    Famille sans leurre : « Aucun leurre de cette famille. » et le filtre reste.
 *  - Ajouter : un `button` d'`aria-label` « Ajouter un leurre » dont le texte visible est « Ajouter », en haut ; absent quand la boîte est vide.
 *  - Ligne Kit : un `a` ou `button` (hors `[role="dialog"]`) dont le texte est « Kit de départ · Il te manque N leurres »
 *    (« 1 leurre » au singulier) ou « Kit de départ · T sur T dans ta boîte » (T = taille du kit du contenu, un type est possédé quand
 *    la boîte contient un leurre du même `typeId`). Au tap : la feuille du kit existante (`[role="dialog"]`, « Kit de départ conseillé »).
 *    Absente à l'état vide, au chargement et en erreur.
 *  - État vide : « Ta boîte est vide. », un `button` « Ajouter un leurre » (principal, c'est le seul de la page), un `button`
 *    « Kit de départ conseillé » qui ouvre la feuille du kit SANS ajouter le kit ; ni filtres, ni ligne Kit, ni « Ajouter » en haut.
 *  - Chargement : « Chargement de ta boîte… » ; erreur : `[role="alert"]` « Impossible de lire ta boîte. Réessaie plus tard. ».
 *  - En attente de synchronisation : la tuile porte `.sync` et un `[role="img"]` « Pas encore synchronisé » ; la phrase
 *    « Pas encore synchronisé : il le sera au retour du réseau. » apparaît une fois sur l'écran.
 * Doubles : SOURCE_TACKLE_BOX (aucun appel Firebase) et CatalogService.
 */
import { TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { CatalogService, ElementKit, FamilleLeurre, TypeLeurre } from '../../core/data/catalog.service';
import { DocumentLeurre, SOURCE_TACKLE_BOX } from '../../core/data/tackle-box.service';
import { Conseil } from '../../core/engine/scorer';
import { ConseilDetailStore } from '../conseil/conseil-detail.store';
import { BoitePage } from './boite.page';

const TYPES = [
  { id: 'shad', nom: 'Shad', famille: 'souples', zoneNage: 'mi-eau' },
  { id: 'ver', nom: 'Ver souple finesse', famille: 'souples', zoneNage: 'fond' },
  { id: 'jig', nom: 'Jig à jupe', famille: 'a-jupe', zoneNage: 'fond' },
  { id: 'cuiller', nom: 'Cuillère ondulante', famille: 'metalliques', zoneNage: 'mi-eau' },
  { id: 'popper', nom: 'Popper', famille: 'surface', zoneNage: 'surface' },
  { id: 'crankbait', nom: 'Crankbait', famille: 'durs', zoneNage: 'mi-eau' },
  { id: 'minnow', nom: 'Minnow (jerkbait)', famille: 'durs', zoneNage: 'mi-eau' },
  { id: 'stick', nom: 'Stickbait', famille: 'surface', zoneNage: 'surface' },
] as unknown as TypeLeurre[];

// Dans un autre ordre que les types : l'ordre des filtres vient de lure-families.json.
const FAMILLES = ['souples', 'durs', 'surface', 'metalliques', 'a-jupe'].map((id) => ({
  id,
  nom: { souples: 'Souples', durs: 'Durs', surface: 'Surface', metalliques: 'Métalliques', 'a-jupe': 'À jupe' }[id],
  pictogramme: `pictogrammes/${id}.svg`,
  sources: ['test'],
  dateVerif: '2026-11-29',
})) as FamilleLeurre[];

const element = (typeId: string): ElementKit => ({ typeId, raison: `Raison ${typeId}.`, sources: ['s'], dateVerif: '2026-11-04' }) as ElementKit;
const KIT5 = ['shad', 'cuiller-tournante', 'ver', 'minnow', 'stick'].map(element);

const doc = (id: string, typeId: string, createdAt: number, extra: Record<string, unknown> = {}, enAttente = false): DocumentLeurre => ({
  id,
  enAttente,
  data: { typeId, tailleCm: 10, poidsG: 12, couleur: 'gardon', marque: 'Sakura', createdAt, ...extra },
});
// Maquette, état A : 6 leurres.
const SIX = [
  doc('a', 'shad', 6),
  doc('b', 'jig', 5),
  doc('c', 'ver', 4),
  doc('d', 'cuiller', 3),
  doc('e', 'popper', 2),
  doc('f', 'crankbait', 1),
];

const conseil = (typeId: string, surcharge: Partial<Conseil> = {}): Conseil => ({
  typeId,
  techniqueId: 'tiree',
  especeCode: 'SAN',
  score: 10,
  pourquoi: ['Phrase.'],
  couleur: 'gardon',
  taille: null,
  ...surcharge,
});

const compact = (t: string | null | undefined): string => (t ?? '').replace(/[\s  ]/g, '');
const attendre = () => new Promise<void>((r) => setTimeout(r));

interface Options {
  boite?: DocumentLeurre[] | 'attente' | 'erreur';
  kit?: ElementKit[];
  top3?: Conseil[] | null;
}

async function afficher({ boite = SIX, kit = KIT5, top3 = null }: Options = {}) {
  const ajouts: Record<string, unknown>[] = [];
  const source = {
    uid: async () => 'u1',
    ecouter: (_u: string, ok: (d: DocumentLeurre[]) => void, ko: (e: unknown) => void) => {
      if (boite === 'erreur') ko(new Error('lecture refusée'));
      else if (boite !== 'attente') ok([...boite]);
      return () => undefined;
    },
    ajouter: async (_u: string, data: Record<string, unknown>) => void ajouts.push(data),
  };
  const catalogue = {
    typesDeLeurres: async () => TYPES,
    famillesDeLeurres: async () => FAMILLES,
    kitDeDepart: async () => kit,
    pictogramme: async () => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="M1 1h2"/></svg>',
  };
  await TestBed.configureTestingModule({
    imports: [BoitePage],
    providers: [provideIonicAngular(), { provide: SOURCE_TACKLE_BOX, useValue: source }, { provide: CatalogService, useValue: catalogue }],
  }).compileComponents();
  const store = TestBed.inject(ConseilDetailStore);
  const donnerLeTop3 = (conseils: Conseil[] | null) => store.pourLaBoite.set(conseils === null ? null : { conseils, types: TYPES, couleurs: [] });
  donnerLeTop3(top3);
  const fixture = TestBed.createComponent(BoitePage);
  document.body.appendChild(fixture.nativeElement);
  const stabiliser = async () => {
    for (let i = 0; i < 4; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
      await attendre();
    }
  };
  await stabiliser();
  return {
    page: fixture.nativeElement as HTMLElement,
    stabiliser,
    ajouts,
    changerLeTop3: async (conseils: Conseil[] | null) => {
      donnerLeTop3(conseils);
      await stabiliser();
    },
  };
}

afterEach(() => {
  document.body.innerHTML = '';
  TestBed.resetTestingModule();
});

const boutons = (racine: ParentNode) => [...racine.querySelectorAll<HTMLElement>('button, a')];
const nomDe = (e: HTMLElement) => compact(e.getAttribute('aria-label') ?? e.textContent);
const dialogue = (page: HTMLElement) => page.querySelector<HTMLElement>('[role="dialog"]');
const horsFeuille = (page: HTMLElement) => boutons(page).filter((b) => !b.closest('[role="dialog"]'));
const tuiles = (page: HTMLElement) => [...page.querySelectorAll<HTMLElement>('button.tuile')];
const nomsDesTuiles = (page: HTMLElement) => tuiles(page).map((t) => t.querySelector('.nom')?.textContent?.trim());
const rangDe = (tuile: HTMLElement) => tuile.querySelector('.rang')?.textContent?.trim() ?? null;
/** Le rang porté par chaque tuile, par nom de type. */
const rangs = (page: HTMLElement) => Object.fromEntries(tuiles(page).map((t) => [t.querySelector('.nom')?.textContent?.trim(), rangDe(t)]));
const tuileDe = (page: HTMLElement, nom: string) => {
  const t = tuiles(page).find((x) => x.querySelector('.nom')?.textContent?.trim() === nom);
  if (!t) throw new Error(`Aucune tuile « ${nom} »`);
  return t;
};
const radios = (page: HTMLElement) => [...(page.querySelector('[role="radiogroup"][aria-label="Famille"]')?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [])];
const radio = (page: HTMLElement, nom: string) => {
  const r = radios(page).find((x) => nomDe(x) === compact(nom));
  if (!r) throw new Error(`Aucun filtre « ${nom} »`);
  return r;
};
const ajouterEnHaut = (page: HTMLElement) =>
  horsFeuille(page).find((b) => b.getAttribute('aria-label') === 'Ajouter un leurre' && compact(b.textContent) === 'Ajouter');
const ligneKit = (page: HTMLElement) => horsFeuille(page).find((b) => compact(b.textContent).startsWith(compact('Kit de départ ·')));
const titre = (page: HTMLElement) => page.querySelector<HTMLElement>('h1');
const legende = (page: HTMLElement) => compact(page.textContent).includes(compact('01 02 03 : conseillés en ce moment.'));

describe('US 298 : la boîte en tuiles', () => {
  describe('critère 1 : une tuile par leurre, avec son pictogramme (ou sa photo), son nom et sa famille', () => {
    it('given une boîte de 6 leurres, when on ouvre la boîte, then chaque leurre est une tuile avec son pictogramme, son nom et sa famille', async () => {
      const { page } = await afficher();

      expect(tuiles(page)).toHaveLength(6);
      expect(nomsDesTuiles(page)).toEqual(['Shad', 'Jig à jupe', 'Ver souple finesse', 'Cuillère ondulante', 'Popper', 'Crankbait']);
      const familles = ['Souples', 'À jupe', 'Souples', 'Métalliques', 'Surface', 'Durs'];
      tuiles(page).forEach((t, i) => {
        expect(t.querySelector('.fam')?.textContent?.trim(), `famille de la tuile ${i + 1}`).toBe(familles[i]);
        expect(t.querySelector(`[role="img"][aria-label="${familles[i]}"]`), `pictogramme de la tuile ${i + 1}`).not.toBeNull();
        expect(t.querySelector('img[alt="Photo du leurre"]')).toBeNull();
      });
    });

    it('given une boîte de 6 leurres, when on ouvre la boîte, then le titre « Ma boîte » indique « 6 leurres »', async () => {
      const { page } = await afficher();

      expect(titre(page)?.textContent?.trim()).toBe('Ma boîte');
      expect(compact(titre(page)?.parentElement?.textContent)).toBe(compact('Ma boîte 6 leurres'));
      expect(page.querySelector('ion-title')).toBeNull();
    });

    it('given une boîte, when on regarde une tuile, then elle ne porte ni la taille, ni le poids, ni la couleur, ni la marque du leurre', async () => {
      const { page } = await afficher({ boite: [doc('a', 'shad', 1, { tailleCm: 7.5, poidsG: 9, couleur: 'Noir Pailleté', marque: 'Sakura' })] });

      const texte = compact(tuileDe(page, 'Shad').textContent);
      for (const absent of ['7,5', '9g', 'Noir', 'Sakura']) expect(texte).not.toContain(compact(absent));
    });

    it('given un leurre avec une photo, when on ouvre la boîte, then la photo remplace le pictogramme dans sa tuile et les autres gardent leur pictogramme', async () => {
      const { page } = await afficher({
        boite: [doc('a', 'shad', 2, { photoUrl: 'https://stockage.test/shad.jpg' }), doc('b', 'popper', 1)],
      });

      const photo = tuileDe(page, 'Shad').querySelector<HTMLImageElement>('img[alt="Photo du leurre"]');
      expect(photo?.getAttribute('src')).toBe('https://stockage.test/shad.jpg');
      expect(tuileDe(page, 'Shad').querySelector('[role="img"][aria-label="Souples"]')).toBeNull();
      expect(compact(tuileDe(page, 'Shad').textContent)).toContain('Souples');
      expect(tuileDe(page, 'Popper').querySelector('img[alt="Photo du leurre"]')).toBeNull();
      expect(tuileDe(page, 'Popper').querySelector('[role="img"][aria-label="Surface"]')).not.toBeNull();
    });

    it('given un seul leurre, when on ouvre la boîte, then le titre indique « 1 leurre » (singulier)', async () => {
      const { page } = await afficher({ boite: [doc('a', 'shad', 1)] });

      expect(compact(titre(page)?.parentElement?.textContent)).toBe(compact('Ma boîte 1 leurre'));
    });

    it('given une tuile, when on la touche puis « Modifier », then le formulaire « Modifier le leurre » de l\'US 101 s\'ouvre, prérempli', async () => {
      const env = await afficher();
      expect(dialogue(env.page)).toBeNull();

      tuileDe(env.page, 'Shad').click();
      await env.stabiliser();
      // US 124 : la tuile ouvre la fiche, le formulaire s'ouvre par « Modifier ».
      expect(dialogue(env.page)).toBeNull();
      const modifier = [...env.page.querySelectorAll<HTMLElement>('app-fiche-leurre button')].find((b) => b.textContent?.trim() === 'Modifier');
      expect(modifier, 'bouton « Modifier » de la fiche').toBeDefined();
      modifier!.click();
      await env.stabiliser();

      const f = dialogue(env.page);
      expect(compact(f?.textContent)).toContain(compact('Modifier le leurre'));
      const type = [...(f?.querySelectorAll('select') ?? [])][0] as HTMLSelectElement;
      expect(type.options[type.selectedIndex]?.textContent?.trim()).toBe('Shad');
    });

    it('given la boîte, when on touche le bouton « Ajouter » du haut, then le formulaire d\'ajout de l\'US 99 s\'ouvre', async () => {
      const env = await afficher();

      ajouterEnHaut(env.page)?.click();
      await env.stabiliser();

      expect(compact(dialogue(env.page)?.textContent)).toContain(compact('Ajouter un leurre'));
      expect(compact(dialogue(env.page)?.textContent)).not.toContain(compact('Modifier le leurre'));
    });
  });

  describe('critère 2 : les conseils n°1 à n°3 du moment sont repérés dans la couleur d\'action', () => {
    const TOP3 = () => [conseil('shad'), conseil('jig'), conseil('ver')];

    it('given les conseils n°1 à n°3 du moment présents dans la boîte, when on ouvre la boîte, then leurs tuiles portent « 01 », « 02 » et « 03 »', async () => {
      const { page } = await afficher({ top3: TOP3() });

      expect(rangs(page)).toEqual({
        Shad: '01',
        'Jig à jupe': '02',
        'Ver souple finesse': '03',
        'Cuillère ondulante': null,
        Popper: null,
        Crankbait: null,
      });
      expect(tuileDe(page, 'Shad').querySelector('.rang')?.getAttribute('aria-label')).toBe('Conseil numéro 1');
      expect(tuileDe(page, 'Jig à jupe').querySelector('.rang')?.getAttribute('aria-label')).toBe('Conseil numéro 2');
      expect(tuileDe(page, 'Ver souple finesse').querySelector('.rang')?.getAttribute('aria-label')).toBe('Conseil numéro 3');
      expect(tuileDe(page, 'Shad').querySelector('.rang')?.getAttribute('role')).toBe('img');
    });

    it('given les conseils présents dans la boîte, when on ouvre la boîte, then les numéros sont dans la couleur d\'action (token --lr-primaire)', async () => {
      const { page } = await afficher({ top3: TOP3() });

      for (const nom of ['Shad', 'Jig à jupe', 'Ver souple finesse']) {
        const rang = tuileDe(page, nom).querySelector<HTMLElement>('.rang');
        expect(rang, `rang de ${nom}`).not.toBeNull();
        expect(getComputedStyle(rang!).color, `couleur du rang de ${nom}`).toContain('--lr-primaire');
      }
    });

    it('given au moins un conseil dans la boîte, when on ouvre la boîte, then la légende « 01 02 03 : conseillés en ce moment. » s\'affiche', async () => {
      const { page } = await afficher({ top3: TOP3() });

      expect(legende(page)).toBe(true);
    });

    it('given un top 3 dans un autre ordre et un conseil absent de la boîte, when on ouvre la boîte, then les rangs suivent le top 3 du moment (rien en dur)', async () => {
      const { page } = await afficher({ top3: [conseil('crankbait'), conseil('minnow'), conseil('popper')] });

      expect(rangs(page)).toEqual({
        Shad: null,
        'Jig à jupe': null,
        'Ver souple finesse': null,
        'Cuillère ondulante': null,
        Popper: '03',
        Crankbait: '01',
      });
      expect(page.querySelectorAll('.rang')).toHaveLength(2);
    });

    it('given la boîte ouverte, when le top 3 du moment change, then les numéros se déplacent sur les nouvelles tuiles', async () => {
      const env = await afficher({ top3: TOP3() });
      expect(rangDe(tuileDe(env.page, 'Shad'))).toBe('01');

      await env.changerLeTop3([conseil('popper'), conseil('shad')]);

      expect(rangs(env.page)).toMatchObject({ Popper: '01', Shad: '02', 'Jig à jupe': null, 'Ver souple finesse': null });
    });

    it('given aucun conseil calculé (écran Conseil pas encore ouvert), when on ouvre la boîte, then aucune tuile n\'a de numéro et la légende est absente', async () => {
      const { page } = await afficher({ top3: null });

      expect(tuiles(page)).toHaveLength(6);
      expect(page.querySelectorAll('.rang')).toHaveLength(0);
      expect(legende(page)).toBe(false);
    });

    it('given aucun des 3 conseils dans la boîte, when on ouvre la boîte, then aucune tuile n\'a de numéro et la légende est absente', async () => {
      const { page } = await afficher({ top3: [conseil('minnow'), conseil('stick'), conseil('minnow')] });

      expect(tuiles(page)).toHaveLength(6);
      expect(page.querySelectorAll('.rang')).toHaveLength(0);
      expect(legende(page)).toBe(false);
    });

    it('given un conseil dont le type manque mais dont un leurre de la même zone de nage est dans la boîte, when on ouvre la boîte, then cette substitution ne porte pas de numéro', async () => {
      // Minnow (mi-eau) absent : le matcher rend le shad (mi-eau) en substitution. Seul « dans-ta-boite » est repéré.
      const { page } = await afficher({ boite: [doc('a', 'shad', 1)], top3: [conseil('minnow')] });

      expect(tuiles(page)).toHaveLength(1);
      expect(page.querySelectorAll('.rang')).toHaveLength(0);
      expect(legende(page)).toBe(false);
    });

    it('given deux leurres du type conseillé, when on ouvre la boîte, then seul le plus proche de la taille conseillée porte le numéro (comme « Dans ta boîte » du détail)', async () => {
      const { page } = await afficher({
        boite: [doc('a', 'shad', 2, { tailleCm: 6 }), doc('b', 'shad', 1, { tailleCm: 10 })],
        top3: [conseil('shad', { taille: { valeur: 10, unite: 'cm' } })],
      });

      const [petit, moyen] = tuiles(page);
      expect(rangDe(petit)).toBeNull();
      expect(rangDe(moyen)).toBe('01');
    });

    it('given un leurre conseillé en attente de synchronisation (hors ligne, conditions en cache), when on ouvre la boîte, then son numéro est conservé', async () => {
      const { page } = await afficher({ boite: [doc('a', 'shad', 2, {}, true), doc('b', 'popper', 1)], top3: [conseil('shad')] });

      expect(rangDe(tuileDe(page, 'Shad'))).toBe('01');
    });

    it('given un leurre conseillé et un filtre actif, when on filtre sur une autre famille, then le numéro reste sur la tuile de la famille affichée', async () => {
      const env = await afficher({ top3: [conseil('popper'), conseil('shad')] });

      radio(env.page, 'Souples').click();
      await env.stabiliser();

      expect(rangs(env.page)).toEqual({ Shad: '02', 'Ver souple finesse': null });
    });
  });

  describe('critère 3 : filtrer par famille', () => {
    it('given la boîte, when on ouvre l\'écran, then les filtres sont « Toutes » puis les familles du contenu dans l\'ordre, « Toutes » étant actif', async () => {
      const { page } = await afficher();

      expect(radios(page).map(nomDe)).toEqual(['Toutes', 'Souples', 'Durs', 'Surface', 'Métalliques', 'À jupe'].map(compact));
      expect(radios(page).map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false', 'false', 'false', 'false']);
      expect(radios(page).every((r) => r.tagName === 'BUTTON')).toBe(true);
    });

    it('given la boîte, when on touche le filtre « Souples », then seules les tuiles de la famille souples restent affichées et le filtre est marqué actif', async () => {
      const env = await afficher();

      radio(env.page, 'Souples').click();
      await env.stabiliser();

      expect(nomsDesTuiles(env.page)).toEqual(['Shad', 'Ver souple finesse']);
      expect(radios(env.page).filter((r) => r.getAttribute('aria-checked') === 'true').map(nomDe)).toEqual(['Souples']);
      expect(radio(env.page, 'Toutes').getAttribute('aria-checked')).toBe('false');
    });

    it('given le filtre « Souples » actif, when on regarde le titre, then le total de la boîte reste « 6 leurres »', async () => {
      const env = await afficher();

      radio(env.page, 'Souples').click();
      await env.stabiliser();

      expect(compact(titre(env.page)?.parentElement?.textContent)).toBe(compact('Ma boîte 6 leurres'));
    });

    it('given le filtre « Souples » actif, when on touche « Toutes », then toutes les tuiles reviennent', async () => {
      const env = await afficher();
      radio(env.page, 'Souples').click();
      await env.stabiliser();

      radio(env.page, 'Toutes').click();
      await env.stabiliser();

      expect(tuiles(env.page)).toHaveLength(6);
      expect(radio(env.page, 'Toutes').getAttribute('aria-checked')).toBe('true');
    });

    it('given une famille dont on n\'a aucun leurre, when on touche son filtre, then « Aucun leurre de cette famille. » s\'affiche et les filtres restent', async () => {
      const env = await afficher({ boite: [doc('a', 'shad', 2), doc('b', 'crankbait', 1)] });

      radio(env.page, 'À jupe').click();
      await env.stabiliser();

      expect(compact(env.page.textContent)).toContain(compact('Aucun leurre de cette famille.'));
      expect(tuiles(env.page)).toHaveLength(0);
      expect(radios(env.page)).toHaveLength(6);
      expect(radio(env.page, 'À jupe').getAttribute('aria-checked')).toBe('true');
    });
  });

  describe('critère 4 : la ligne Kit de départ', () => {
    it('given une boîte à laquelle il manque 3 leurres du kit de départ, when on ouvre la boîte, then la ligne « Kit de départ · Il te manque 3 leurres » s\'affiche', async () => {
      // Le kit compte 5 types ; la boîte a un shad et un ver : 2 possédés.
      const { page } = await afficher();

      expect(compact(ligneKit(page)?.textContent)).toBe(compact('Kit de départ · Il te manque 3 leurres'));
    });

    it('given la ligne Kit, when on la touche, then la feuille du kit de l\'US 103 s\'ouvre', async () => {
      const env = await afficher();

      ligneKit(env.page)?.click();
      await env.stabiliser();

      const f = dialogue(env.page);
      expect(f?.getAttribute('aria-modal')).toBe('true');
      expect(compact(f?.textContent)).toContain(compact('Kit de départ conseillé'));
      expect(compact(f?.textContent)).toContain(compact('2 sur 5 dans ta boîte'));
      expect(f?.querySelectorAll('li')).toHaveLength(5);
    });

    it('given un leurre du kit manquant, when on ouvre la boîte, then la ligne dit « Il te manque 1 leurre » (singulier)', async () => {
      const boite = [doc('a', 'shad', 5), doc('b', 'cuiller-tournante', 4), doc('c', 'ver', 3), doc('d', 'minnow', 2)];
      const { page } = await afficher({ boite });

      expect(compact(ligneKit(page)?.textContent)).toBe(compact('Kit de départ · Il te manque 1 leurre'));
    });

    it('given les 5 leurres du kit dans la boîte, when on ouvre la boîte, then la ligne reste et dit « Kit de départ · 5 sur 5 dans ta boîte »', async () => {
      const boite = KIT5.map((k, i) => doc(`k${i}`, k.typeId, 10 - i));
      const { page } = await afficher({ boite });

      expect(compact(ligneKit(page)?.textContent)).toBe(compact('Kit de départ · 5 sur 5 dans ta boîte'));
    });

    it('given un kit de 3 leurres dans le contenu, when on ouvre la boîte, then le total vient du contenu (« 3 sur 3 », jamais « sur 5 » en dur)', async () => {
      const kit = ['shad', 'jig', 'popper'].map(element);
      const { page } = await afficher({ boite: [doc('a', 'shad', 3), doc('b', 'jig', 2), doc('c', 'popper', 1)], kit });

      expect(compact(ligneKit(page)?.textContent)).toBe(compact('Kit de départ · 3 sur 3 dans ta boîte'));
    });

    it('given un filtre actif, when on regarde le bas de l\'écran, then la ligne Kit reste affichée', async () => {
      const env = await afficher();
      radio(env.page, 'Surface').click();
      await env.stabiliser();

      expect(compact(ligneKit(env.page)?.textContent)).toBe(compact('Kit de départ · Il te manque 3 leurres'));
    });

    it('given la boîte, when on ouvre l\'écran, then il n\'y a plus de bouton « Kit de départ conseillé » en haut de la liste', async () => {
      const { page } = await afficher();

      expect(horsFeuille(page).filter((b) => nomDe(b) === compact('Kit de départ conseillé'))).toHaveLength(0);
    });
  });

  describe('critère 5 : la boîte vide', () => {
    it('given une boîte vide, when on ouvre la boîte, then un état vide propose d\'ajouter le kit de départ ou un leurre', async () => {
      const { page } = await afficher({ boite: [] });

      expect(compact(page.textContent)).toContain(compact('Ta boîte est vide.'));
      expect(compact(titre(page)?.parentElement?.textContent)).toBe(compact('Ma boîte Aucun leurre'));
      const ajouter = horsFeuille(page).filter((b) => nomDe(b) === compact('Ajouter un leurre'));
      expect(ajouter).toHaveLength(1);
      expect(compact(ajouter[0].textContent)).toBe(compact('Ajouter un leurre'));
      expect(horsFeuille(page).filter((b) => nomDe(b) === compact('Kit de départ conseillé'))).toHaveLength(1);
    });

    it('given une boîte vide, when on regarde l\'écran, then il n\'y a ni filtre, ni tuile, ni ligne Kit, ni bouton « Ajouter » en haut', async () => {
      const { page } = await afficher({ boite: [] });

      expect(titre(page)?.textContent?.trim()).toBe('Ma boîte');
      expect(radios(page)).toHaveLength(0);
      expect(tuiles(page)).toHaveLength(0);
      expect(ligneKit(page)).toBeUndefined();
      expect(ajouterEnHaut(page)).toBeUndefined();
    });

    it('given l\'état vide, when on touche « Ajouter un leurre », then le formulaire d\'ajout s\'ouvre', async () => {
      const env = await afficher({ boite: [] });
      expect(titre(env.page)?.textContent?.trim()).toBe('Ma boîte');

      horsFeuille(env.page).find((b) => nomDe(b) === compact('Ajouter un leurre'))?.click();
      await env.stabiliser();

      expect(compact(dialogue(env.page)?.textContent)).toContain(compact('Ajouter un leurre'));
    });

    it('given l\'état vide, when on touche « Kit de départ conseillé », then la feuille du kit s\'ouvre et le kit n\'est PAS ajouté à la boîte', async () => {
      const env = await afficher({ boite: [] });
      expect(titre(env.page)?.textContent?.trim()).toBe('Ma boîte');

      horsFeuille(env.page).find((b) => nomDe(b) === compact('Kit de départ conseillé'))?.click();
      await env.stabiliser();

      const f = dialogue(env.page);
      expect(compact(f?.textContent)).toContain(compact('Kit de départ conseillé'));
      expect(f?.querySelectorAll('li')).toHaveLength(5);
      expect(env.ajouts).toEqual([]);
    });
  });

  describe('états conservés du restyle (chargement, erreur, en attente)', () => {
    it('given la boîte pas encore lue, when on ouvre l\'écran, then « Chargement de ta boîte… » s\'affiche, sans filtre, sans « Ajouter » ni ligne Kit', async () => {
      const { page } = await afficher({ boite: 'attente' });

      expect(compact(page.textContent)).toContain(compact('Chargement de ta boîte…'));
      expect(titre(page)?.textContent?.trim()).toBe('Ma boîte');
      expect(radios(page)).toHaveLength(0);
      expect(ajouterEnHaut(page)).toBeUndefined();
      expect(ligneKit(page)).toBeUndefined();
    });

    it('given la boîte illisible, when on ouvre l\'écran, then « Impossible de lire ta boîte. Réessaie plus tard. » s\'affiche en alerte, sans ligne Kit', async () => {
      const { page } = await afficher({ boite: 'erreur' });

      expect(titre(page)?.textContent?.trim()).toBe('Ma boîte');
      expect(compact(page.querySelector('[role="alert"]')?.textContent)).toBe(compact('Impossible de lire ta boîte. Réessaie plus tard.'));
      expect(ligneKit(page)).toBeUndefined();
      expect(tuiles(page)).toHaveLength(0);
    });

    it('given un leurre en attente de synchronisation, when on ouvre la boîte, then sa tuile le signale et la phrase de l\'US 99 est affichée', async () => {
      const { page } = await afficher({ boite: [doc('a', 'shad', 2, {}, true), doc('b', 'popper', 1)] });

      expect(tuileDe(page, 'Shad').classList.contains('sync')).toBe(true);
      expect(tuileDe(page, 'Shad').querySelector('[role="img"][aria-label="Pas encore synchronisé"]')).not.toBeNull();
      expect(tuileDe(page, 'Popper').classList.contains('sync')).toBe(false);
      const phrase = 'Pas encore synchronisé : il le sera au retour du réseau.';
      expect(compact(page.textContent).split(compact(phrase))).toHaveLength(2);
    });
  });

  describe('critère 6 : zones tactiles d\'au moins 48 × 48 px (jsdom : CSS calculé ; la mesure à 390 px est dans e2e/boite-tuiles.spec.ts)', () => {
    const mesure = (e: HTMLElement, ...proprietes: string[]): number => {
      const style = getComputedStyle(e);
      return Math.max(...proprietes.map((p) => parseFloat(style.getPropertyValue(p)) || 0));
    };

    it('given un téléphone de 390 px, when on mesure les filtres, then chaque filtre fait au moins 48 × 48 px', async () => {
      const { page } = await afficher();

      expect(radios(page)).toHaveLength(6);
      for (const r of radios(page)) {
        expect(mesure(r, 'width', 'min-width'), `largeur de « ${r.textContent?.trim()} »`).toBeGreaterThanOrEqual(48);
        expect(mesure(r, 'height', 'min-height'), `hauteur de « ${r.textContent?.trim()} »`).toBeGreaterThanOrEqual(48);
      }
    });

    it('given un téléphone de 390 px, when on mesure les tuiles, then chaque tuile fait au moins 48 px de haut (la largeur du tiers de la grille est mesurée en e2e)', async () => {
      const { page } = await afficher();

      expect(tuiles(page)).toHaveLength(6);
      for (const t of tuiles(page)) expect(mesure(t, 'height', 'min-height')).toBeGreaterThanOrEqual(48);
    });

    it('given un téléphone de 390 px, when on mesure le bouton « Ajouter », then il fait au moins 48 × 48 px', async () => {
      const { page } = await afficher();

      const b = ajouterEnHaut(page);
      expect(b, 'bouton « Ajouter » en haut').toBeDefined();
      expect(mesure(b!, 'width', 'min-width')).toBeGreaterThanOrEqual(48);
      expect(mesure(b!, 'height', 'min-height')).toBeGreaterThanOrEqual(48);
    });

    it('given un téléphone de 390 px, when on mesure la ligne Kit, then elle fait au moins 48 px de haut', async () => {
      const { page } = await afficher();

      expect(mesure(ligneKit(page)!, 'height', 'min-height')).toBeGreaterThanOrEqual(48);
    });
  });
});
