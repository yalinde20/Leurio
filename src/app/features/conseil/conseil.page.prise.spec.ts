/*
 * US 68 (US 331) : noter une prise depuis l'écran Conseil (PLAN §2, §4, §7).
 * Maquette validée : docs/maquettes/us-331-noter-une-prise.html (écrans A à J).
 *
 * CONTRAT DE L'ÉCRAN (ce que l'implémentation doit fournir) :
 *  - Un bouton « J'ai pris un poisson » (hors de toute feuille) sur l'écran Conseil, toujours présent.
 *  - Il ouvre un dialogue `role="dialog"` d'`aria-label` « J'ai pris un poisson » contenant :
 *      · un groupe `role="radiogroup"` « Espèce » : un `role="radio"` (aria-checked) par espèce du contenu, texte = nom ;
 *      · un `input` « Taille (cm) » (aria-label ou <label>) ;
 *      · un `select` « Leurre » dont les `option` ont pour value l'id d'un leurre de la boîte (SOURCE_TACKLE_BOX) ;
 *      · un bouton « Ajouter une photo » (la photo vient de SOURCE_PHOTO.choisir) et le bloc « Ajouté automatiquement »
 *        (date, lieu, conditions du moment) ; « Conditions : inconnues pour l'instant. » quand elles sont indisponibles ;
 *      · un bouton « Enregistrer la prise » qui appelle PrisesService.noter (SOURCE_PRISES), puis ferme le dialogue.
 *  - Une confirmation `role="status"` : « Prise enregistrée » + « Sandre · 52 cm » + « Voir le carnet » ;
 *    hors ligne (navigator.onLine === false) : « Prise gardée sur ton téléphone » + « En attente de synchronisation ».
 *  - Les conditions d'une prise sont celles du relevé de l'écran (eau, pression, nuages, vent) et la phase de lune d'AstroService ;
 *    indisponibles (eau, pression, nuages et vent tous à null) : `conditions: null`.
 * Doubles : comme conseil.page.avis.spec.ts ; aucun accès réseau.
 */
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { AstroService, LuneDuMoment, SoleilDuJour } from '../../core/data/astro.service';
import { CatalogService } from '../../core/data/catalog.service';
import { ConditionsService, ReleveActuel } from '../../core/data/conditions.service';
import { SOURCE_PHOTO } from '../../core/data/photo-leurre';
import { MoteurService } from '../../core/data/moteur.service';
import { PositionService, ResultatPosition } from '../../core/data/position.service';
import { SOURCE_PRISES } from '../../core/data/prises.service';
import { SOURCE_TACKLE_BOX } from '../../core/data/tackle-box.service';
import { Conditions } from '../../core/engine/conditions';
import { FEATURE_FLAGS } from '../../core/firebase/feature-flags';
import { ResultatConseil } from '../../core/engine/scorer';
import { choisirMoment, compact, ecranDe, stabiliser } from './conseil.page.aides';
import { ConseilPage } from './conseil.page';

const ANGERS: ResultatPosition = { disponible: true, source: 'gps', latitude: 47.47, longitude: -0.55, precisionM: 10, departement: '49' };
const SOLEIL: SoleilDuJour = { lever: new Date('2026-11-09T06:32:00Z'), coucher: new Date('2026-11-09T17:01:00Z') };
const MAINTENANT = new Date('2026-11-09T12:34:56.789Z');
const URL_PHOTO = 'https://stockage.test/users/u1/prises/p.jpg';

const CONDITIONS: Conditions = {
  tempEau: 11.6, sourceTempEau: 'capteur', debitTendance: 'normal', pressionTendance48h: -8, nuages: 80, vent: 14.4,
  moment: 'jour', saison: 'automne', categorie: null, departement: '49', niveau: 'debutant',
};
const RELEVE: ReleveActuel = { conditions: CONDITIONS, pressionHpa: 1012, moinsPrecis: false };
const RELEVE_INCONNU: ReleveActuel = {
  conditions: { ...CONDITIONS, tempEau: null, sourceTempEau: null, nuages: null, vent: null, pressionTendance48h: null },
  pressionHpa: null,
  moinsPrecis: true,
};
const ESPECES = [
  { code: 'BRO', nom: 'Brochet' },
  { code: 'SAN', nom: 'Sandre' },
];
const LEURRE = { id: 'l1', enAttente: false, data: { typeId: 'shad', tailleCm: 10, poidsG: 14, couleur: 'gardon', createdAt: 1 } };
const TOP3: ResultatConseil = {
  conseils: [{ typeId: 'shad', techniqueId: 'tiree', especeCode: 'SAN', score: 9, pourquoi: ['Une phrase.'], couleur: 'gardon', taille: { valeur: 8, unite: 'cm' } }],
  explications: [],
};

const norm = (t: string | null | undefined) => compact((t ?? '').replace(/[’]/g, "'"));
interface Options {
  enLigne?: boolean;
  releve?: ReleveActuel;
  echecEcriture?: boolean;
  boiteVide?: boolean;
  /** Valeur du flag `photosLeurres` (Storage disponible) ; vraie par défaut : les critères de la photo en ont besoin. */
  photos?: boolean;
  /** Relevé rendu pour un moment à venir (prévision) ; sert à vérifier que la prise garde celui de « Maintenant ». */
  relevePrevision?: ReleveActuel;
}

async function afficher({ enLigne = true, releve = RELEVE, echecEcriture = false, boiteVide = false, photos = true, relevePrevision }: Options = {}) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(MAINTENANT);
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(enLigne);
  const ajouts: Record<string, unknown>[] = [];
  const envois: Blob[] = [];
  await TestBed.configureTestingModule({
    imports: [ConseilPage],
    providers: [
      provideIonicAngular(),
      { provide: FEATURE_FLAGS, useValue: { initialiser: async () => undefined, estActif: (nom: string) => nom === 'photosLeurres' && photos } },
      {
        provide: SOURCE_PRISES,
        useValue: {
          uid: async () => 'u1',
          ecouter: () => () => undefined,
          ajouter: async (_u: string, data: Record<string, unknown>) => {
            if (echecEcriture) throw new Error('plein');
            ajouts.push(data);
          },
          envoyerPhoto: async (_u: string, photo: Blob) => (envois.push(photo), URL_PHOTO),
        },
      },
      { provide: SOURCE_PHOTO, useValue: { choisir: async () => new Blob([new Uint8Array(1024)], { type: 'image/jpeg' }), enLigne: () => enLigne } },
      {
        provide: SOURCE_TACKLE_BOX,
        useValue: { uid: async () => 'u1', ecouter: (_u: string, ok: (d: unknown[]) => void) => (ok(boiteVide ? [] : [LEURRE]), () => undefined) },
      },
      { provide: PositionService, useValue: { positionGps: async () => ANGERS } },
      {
        provide: CatalogService,
        useValue: {
          federation: async () => undefined,
          typesDeLeurres: async () => [{ id: 'shad', nom: 'Shad' }],
          animations: async () => [{ id: 'tiree', nom: 'Tirée-relâchée' }],
          couleurs: async () => [{ id: 'gardon', nom: 'Gardon' }],
          especes: async () => ESPECES,
        },
      },
      { provide: ConditionsService, useValue: { releve: async ({ moment }: { moment: Date }) => (relevePrevision && moment.getTime() > MAINTENANT.getTime() ? relevePrevision : releve) } },
      { provide: AstroService, useValue: { soleil: (): SoleilDuJour => SOLEIL, lune: (): LuneDuMoment => ({ phase: 'Premier croissant', fractionEclairee: 0.3 }) } },
      { provide: MoteurService, useValue: { conseiller: async () => TOP3 } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(ConseilPage);
  await stabiliser(fixture);
  const page = fixture.nativeElement as HTMLElement;
  const attendre = () => stabiliser(fixture);
  return { page, ecran: ecranDe(fixture), ajouts, envois, attendre };
}

afterEach(() => vi.useRealTimers());

const boutonPrise = (page: HTMLElement) =>
  [...page.querySelectorAll<HTMLElement>('button, ion-button')].find((b) => !b.closest('[role="dialog"]') && norm(b.textContent).includes(norm("J'ai pris un poisson")));
const dialogue = (page: HTMLElement) =>
  [...page.querySelectorAll<HTMLElement>('[role="dialog"]')].find((d) => norm(d.getAttribute('aria-label')) === norm("J'ai pris un poisson")) ?? null;

async function ouvrir(page: HTMLElement, attendre: () => Promise<void>): Promise<HTMLElement> {
  const b = boutonPrise(page);
  if (!b) throw new Error("Aucun bouton « J'ai pris un poisson »");
  b.click();
  await attendre();
  const d = dialogue(page);
  if (!d) throw new Error("Le dialogue « J'ai pris un poisson » ne s'est pas ouvert");
  return d;
}

const champ = <T extends HTMLElement>(d: HTMLElement, balise: string, nom: string): T | undefined =>
  [...d.querySelectorAll<T>(balise)].find((c) => {
    const etiquette = c.getAttribute('aria-label') ?? (c.id ? d.querySelector(`label[for="${c.id}"]`)?.textContent : null) ?? c.closest('label')?.textContent;
    return norm(etiquette).startsWith(norm(nom));
  });
const boutonDe = (d: HTMLElement, texte: string) => [...d.querySelectorAll<HTMLElement>('button, ion-button')].find((b) => norm(b.textContent).includes(norm(texte)));

async function remplir(d: HTMLElement, attendre: () => Promise<void>, { espece = 'Sandre', taille = '52', leurre = false, photo = false } = {}) {
  [...d.querySelectorAll<HTMLElement>('[role="radio"]')].find((r) => norm(r.textContent) === norm(espece))?.click();
  const t = champ<HTMLInputElement>(d, 'input', 'Taille (cm)');
  if (t) {
    t.value = taille;
    t.dispatchEvent(new Event('input', { bubbles: true }));
  }
  if (leurre) {
    const s = champ<HTMLSelectElement>(d, 'select', 'Leurre');
    if (s) {
      s.value = 'l1';
      s.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }
  if (photo) boutonDe(d, 'Ajouter une photo')?.click();
  await attendre();
}
async function enregistrer(page: HTMLElement, attendre: () => Promise<void>) {
  const d = dialogue(page);
  const b = d ? boutonDe(d, 'Enregistrer la prise') : undefined;
  if (!b) throw new Error("Aucun bouton « Enregistrer la prise »");
  b.click();
  await attendre();
  await attendre();
}
const confirmation = (page: HTMLElement) => [...page.querySelectorAll<HTMLElement>('[role="status"]')].find((s) => norm(s.textContent).includes(norm('Prise')));

describe('ConseilPage : noter une prise (US 68)', () => {
  it("critère 1 : given l'écran Conseil, when je le regarde, then le bouton « J'ai pris un poisson » est présent, hors de toute feuille", async () => {
    const { page } = await afficher();

    expect(boutonPrise(page)).toBeDefined();
    expect(dialogue(page)).toBeNull();
  });

  it("critère 1 : given une position, when j'ouvre la saisie, then elle propose l'espèce, la taille, le leurre de ma boîte, la photo facultative et le bloc « Ajouté automatiquement » avec le lieu et les conditions du moment", async () => {
    const { page, attendre } = await afficher();

    const d = await ouvrir(page, attendre);

    const radios = [...d.querySelectorAll<HTMLElement>('[role="radio"]')].map((r) => norm(r.textContent));
    expect(radios).toEqual(expect.arrayContaining([norm('Brochet'), norm('Sandre')]));
    expect(champ(d, 'input', 'Taille (cm)')).toBeDefined();
    expect(champ<HTMLSelectElement>(d, 'select', 'Leurre')?.querySelector('option[value="l1"]')).not.toBeNull();
    expect(boutonDe(d, 'Ajouter une photo')).toBeDefined();
    const auto = norm(d.textContent);
    expect(auto).toContain(norm('Ajouté automatiquement'));
    expect(auto).toContain(norm('Ma position'));
    expect(auto).toContain(norm('11,6'));
    expect(auto).toContain(norm('1012'));
  });

  it("critère 1 : given une position, when je note un sandre de 52 cm pris avec un leurre de ma boîte, then la prise est enregistrée avec la date, le lieu, la position et les conditions du moment sans autre saisie", async () => {
    const { page, ajouts, attendre } = await afficher();
    const d = await ouvrir(page, attendre);

    await remplir(d, attendre, { leurre: true });
    await enregistrer(page, attendre);

    expect(ajouts).toHaveLength(1);
    expect(ajouts[0]).toMatchObject({
      espece: 'SAN',
      tailleCm: 52,
      lureId: 'l1',
      typeId: 'shad',
      lat: 47.47,
      lng: -0.55,
      departement: '49',
      conditions: { tempEau: 11.6, sourceTempEau: 'capteur', pression: 1012, nuages: 80, lune: 'Premier croissant' },
    });
    expect(new Date(ajouts[0]['date'] as string | number).getTime()).toBe(MAINTENANT.getTime());
    expect(typeof ajouts[0]['lieu']).toBe('string');
    expect(dialogue(page), 'la feuille se ferme').toBeNull();
  });

  it("critère 1 : given une prise enregistrée en ligne, when la feuille se ferme, then un message « Prise enregistrée », « Sandre · 52 cm » et « Voir le carnet » confirme", async () => {
    const { page, attendre } = await afficher();
    const d = await ouvrir(page, attendre);

    await remplir(d, attendre);
    await enregistrer(page, attendre);

    const texte = norm(confirmation(page)?.textContent);
    expect(texte).toContain(norm('Prise enregistrée'));
    expect(texte).toContain(norm('Sandre · 52 cm'));
    expect(texte).toContain(norm('Voir le carnet'));
    expect(texte).not.toContain(norm('En attente de synchronisation'));
  });

  it("critère 1 : given la saisie sans espèce ni taille, when j'enregistre, then « Choisis l'espèce. » et « Indique la taille en cm. » s'affichent et rien n'est enregistré", async () => {
    const { page, ajouts, attendre } = await afficher();
    const d = await ouvrir(page, attendre);

    await enregistrer(page, attendre);

    expect(ajouts).toHaveLength(0);
    expect(norm(dialogue(page)?.textContent)).toContain(norm("Choisis l'espèce."));
    expect(norm(dialogue(page)?.textContent)).toContain(norm('Indique la taille en cm.'));
    expect(d.isConnected).toBe(true);
  });

  it("critère 1 : given l'écriture impossible sur l'appareil, when j'enregistre, then « Impossible d'enregistrer la prise. Réessaie. » s'affiche et la saisie est conservée", async () => {
    const { page, ajouts, attendre } = await afficher({ echecEcriture: true });
    const d = await ouvrir(page, attendre);

    await remplir(d, attendre);
    await enregistrer(page, attendre);

    expect(ajouts).toHaveLength(0);
    expect(norm(dialogue(page)?.textContent)).toContain(norm("Impossible d'enregistrer la prise. Réessaie."));
    expect(champ<HTMLInputElement>(dialogue(page) as HTMLElement, 'input', 'Taille (cm)')?.value).toBe('52');
  });

  it("critère 1 : given une boîte vide, when j'ouvre la saisie, then le champ Leurre est grisé « Ta boîte est vide » et la prise s'enregistre sans leurre", async () => {
    const { page, ajouts, attendre } = await afficher({ boiteVide: true });
    const d = await ouvrir(page, attendre);

    expect(norm(d.textContent)).toContain(norm('Ta boîte est vide'));
    await remplir(d, attendre);
    await enregistrer(page, attendre);

    expect(ajouts).toHaveLength(1);
    expect(ajouts[0]).not.toHaveProperty('lureId');
  });

  it("critère 2 : given hors ligne, when j'ouvre la saisie, then elle prévient « Pas de réseau : ta prise sera gardée sur ton téléphone et envoyée plus tard. »", async () => {
    const { page, attendre } = await afficher({ enLigne: false });

    const d = await ouvrir(page, attendre);

    expect(norm(d.textContent)).toContain(norm('Pas de réseau : ta prise sera gardée sur ton téléphone et envoyée plus tard.'));
  });

  it("critère 2 : given hors ligne, when j'enregistre une prise, then elle est écrite sur l'appareil et le message dit « Prise gardée sur ton téléphone » et « En attente de synchronisation »", async () => {
    const { page, ajouts, attendre } = await afficher({ enLigne: false });
    const d = await ouvrir(page, attendre);

    await remplir(d, attendre);
    await enregistrer(page, attendre);

    expect(ajouts).toHaveLength(1);
    const texte = norm(confirmation(page)?.textContent);
    expect(texte).toContain(norm('Prise gardée sur ton téléphone'));
    expect(texte).toContain(norm('En attente de synchronisation'));
  });

  it("critère 3 : given des conditions indisponibles, when j'ouvre la saisie, then le bloc dit « Conditions : inconnues pour l'instant. » et la saisie n'est pas bloquée", async () => {
    const { page, attendre } = await afficher({ releve: RELEVE_INCONNU });

    const d = await ouvrir(page, attendre);

    expect(norm(d.textContent)).toContain(norm("Conditions : inconnues pour l'instant."));
    expect(boutonDe(d, 'Enregistrer la prise')?.hasAttribute('disabled')).toBe(false);
  });

  it("critère 3 : given des conditions indisponibles, when j'enregistre une prise, then elle est enregistrée avec conditions à null", async () => {
    const { page, ajouts, attendre } = await afficher({ releve: RELEVE_INCONNU });
    const d = await ouvrir(page, attendre);

    await remplir(d, attendre);
    await enregistrer(page, attendre);

    expect(ajouts).toHaveLength(1);
    expect(ajouts[0]).toHaveProperty('conditions', null);
    expect(ajouts[0]).toMatchObject({ espece: 'SAN', tailleCm: 52, lat: 47.47, lng: -0.55 });
  });

  it("critère 4 : given une photo ajoutée, when j'enregistre, then la photo est envoyée (au plus ~200 Ko) et son adresse est dans la prise", async () => {
    const { page, ajouts, envois, attendre } = await afficher();
    const d = await ouvrir(page, attendre);

    await remplir(d, attendre, { photo: true });
    expect(norm(dialogue(page)?.textContent)).toContain(norm('Retirer la photo'));
    await enregistrer(page, attendre);

    expect(envois).toHaveLength(1);
    expect(envois[0].size).toBeLessThanOrEqual(200 * 1024);
    expect(ajouts[0]).toMatchObject({ photoUrl: URL_PHOTO });
  });

  it("critère 4 : given aucune photo choisie, when je regarde la saisie, then « Elle est allégée avant l'envoi. » est affiché sous « Ajouter une photo »", async () => {
    const { page, attendre } = await afficher();

    const d = await ouvrir(page, attendre);

    expect(norm(d.textContent)).toContain(norm("Elle est allégée avant l'envoi."));
  });

  it("critère 1 : given un moment à venir choisi sur la réglette, when je note une prise, then les conditions enregistrées sont celles de « Maintenant », pas la prévision", async () => {
    const prevision: ReleveActuel = { conditions: { ...CONDITIONS, tempEau: 7.2, nuages: 10, vent: 30 }, pressionHpa: 1030, moinsPrecis: false };
    const env = await afficher({ relevePrevision: prevision });
    const ecran = { page: env.page, stabiliser: env.attendre };
    await choisirMoment(ecran, 'demain', 7);

    const d = await ouvrir(env.page, env.attendre);
    expect(norm(d.textContent)).toContain(norm('11,6'));
    expect(norm(d.textContent)).not.toContain(norm('7,2'));
    await remplir(d, env.attendre);
    await enregistrer(env.page, env.attendre);

    expect(env.ajouts[0]).toMatchObject({ conditions: { tempEau: 11.6, pression: 1012, nuages: 80 } });
    expect(new Date(env.ajouts[0]['date'] as number).getTime()).toBe(MAINTENANT.getTime());
  });

  it("critère 1 : given des conditions connues, when j'ouvre la saisie, then le bloc automatique les écrit « Eau 11,6 °C · 1 012 hPa · nuageux · vent 14 km/h · lune premier croissant »", async () => {
    const { page, attendre } = await afficher();

    const d = await ouvrir(page, attendre);

    expect(norm(d.querySelector('.auto')?.textContent)).toContain(norm('Eau 11,6 °C · 1 012 hPa · nuageux · vent 14 km/h · lune premier croissant'));
  });

  it("écran J : given le stockage des photos indisponible (flag photosLeurres désactivé), when j'ouvre la saisie, then la ligne Photo n'est pas proposée et la prise s'enregistre", async () => {
    const { page, ajouts, attendre } = await afficher({ photos: false });
    const d = await ouvrir(page, attendre);

    expect(boutonDe(d, 'Ajouter une photo')).toBeUndefined();
    expect(norm(d.textContent)).not.toContain(norm('Photo (facultatif)'));
    expect(norm(d.textContent)).not.toContain(norm("Elle est allégée avant l'envoi."));
    await remplir(d, attendre);
    await enregistrer(page, attendre);

    expect(ajouts).toHaveLength(1);
    expect(ajouts[0]).not.toHaveProperty('photoUrl');
  });

  it("écran F : given hors ligne, when j'ouvre la saisie, then la note « Pas de réseau » vient après le bouton « Enregistrer la prise »", async () => {
    const { page, attendre } = await afficher({ enLigne: false });
    const d = await ouvrir(page, attendre);

    const bouton = boutonDe(d, 'Enregistrer la prise') as HTMLElement;
    const note = [...d.querySelectorAll<HTMLElement>('p')].find((p) => norm(p.textContent).includes(norm('Pas de réseau')));
    expect(note).toBeDefined();
    expect(bouton.compareDocumentPosition(note as HTMLElement) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(note?.querySelector('svg')).not.toBeNull();
  });
});

describe('ConseilPage : « Voir le carnet » (US 69)', () => {
  it('given une prise enregistrée, when je touche « Voir le carnet », then le carnet s’ouvre dans le Compte (/compte/carnet)', async () => {
    const { page, attendre } = await afficher();
    const naviguer = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const d = await ouvrir(page, attendre);
    await remplir(d, attendre);
    await enregistrer(page, attendre);

    [...confirmation(page)!.querySelectorAll<HTMLElement>('button')].find((b) => norm(b.textContent).includes(norm('Voir le carnet')))!.click();
    await attendre();

    expect(naviguer).toHaveBeenCalledWith('/compte/carnet');
  });
});
