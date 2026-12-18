/*
 * US 70 (US 333) : choisir de partager mes prises et mes 👍 / 👎 sans mon identité (PLAN §4, §7, §11, amendement du 14/12/2026).
 * Maquette validée : docs/maquettes/us-333-partager-anonymement.html.
 *
 * CONTRAT (la couture que l'implémentation doit fournir) :
 *  - src/app/core/data/consentements.service.ts : `Consentement` gagne 'partageAnonyme' ; `ConsentementsService` expose le signal
 *    `partageAnonyme(): boolean` (faux tant que rien n'est accepté ou lu) ; `modifier('partageAnonyme', accepte)` écrit
 *    `consentements.partageAnonyme` dans users/{uid} (avec les deux autres valeurs) via SOURCE_PROFIL.mettreAJour ;
 *    `charger()` lit `partageAnonyme` dans SOURCE_PROFIL.lireConsentements (absent : faux).
 *  - src/app/core/data/prises-anonymes.ts (à créer) exporte
 *      interface SourcePrisesAnonymes { envoyer(prise: Record<string, unknown>): Promise<void> }   // crée UN document `prisesAnonymes`
 *      SOURCE_PRISES_ANONYMES (InjectionToken<SourcePrisesAnonymes>, providedIn root, fabrique Firebase comme SOURCE_FEEDBACK).
 *  - PrisesService.noter(saisie, contexte) : après l'écriture de la prise, envoie UN document à SOURCE_PRISES_ANONYMES si
 *    et seulement si ConsentementsService.partageAnonyme() est vrai (le service attend `charger()` avant de décider) ;
 *    le document vaut exactement { espece, tailleCm, typeId? (si connu), conditions, date } :
 *      conditions = null si inconnues, sinon { tempEau, vent arrondis à l'entier ; pression, nuages, lune ; departement } sans rien d'autre
 *      (ni lat/lng, ni lieu, ni uid, ni photo, ni spotId, ni lureId) ; date = le jour de la prise, chaîne « AAAA-MM-JJ ».
 *  - FeedbackService.donnerAvis(...) : n'envoie à SOURCE_FEEDBACK que si partageAnonyme() est vrai (même attente de `charger()`).
 * Doubles : SOURCE_PRISES, SOURCE_PHOTO, SOURCE_FEEDBACK, SOURCE_PRISES_ANONYMES, SOURCE_COMPTE, SOURCE_PROFIL ; aucun accès réseau.
 */
import { TestBed } from '@angular/core/testing';
import { SOURCE_COMPTE } from './compte.service';
import { ConsentementsService } from './consentements.service';
import { FeedbackService, SOURCE_FEEDBACK } from './feedback.service';
import { SOURCE_PHOTO } from './photo-leurre';
import { SOURCE_PRISES_ANONYMES } from './prises-anonymes';
import { ContextePrise, PrisesService, SOURCE_PRISES } from './prises.service';
import { SOURCE_PROFIL } from './profil.service';
import { Conditions } from '../engine/conditions';

const attendre = () => new Promise<void>((r) => setTimeout(r, 20));
const MAINTENANT = new Date('2026-11-09T14:20:00Z');

const CONTEXTE: ContextePrise = {
  date: MAINTENANT,
  lieu: 'Pont de Cé',
  lat: 47.43,
  lng: -0.52,
  spotId: 's1',
  departement: '49',
  conditions: {
    tempEau: 11.5,
    sourceTempEau: 'capteur',
    pression: 1018,
    nuages: 80,
    vent: 12.4,
    lune: 'Premier croissant',
  },
};
const CONDITIONS: Conditions = {
  tempEau: 11.6,
  sourceTempEau: 'capteur',
  debitTendance: 'normal',
  pressionTendance48h: -8,
  nuages: 80,
  vent: 14.4,
  moment: 'jour',
  saison: 'automne',
  categorie: null,
  departement: '49',
  niveau: 'debutant',
};

interface Options {
  /** Ce que contient users/{uid}.consentements.partageAnonyme (absent du document : `undefined`). */
  partage?: boolean;
}

function creer({ partage }: Options = {}) {
  const anonymes: Record<string, unknown>[] = [];
  const avis: Record<string, unknown>[] = [];
  const prises: Record<string, unknown>[] = [];
  const ecritures: unknown[] = [];
  let stocke = {
    analytics: false,
    video: null as boolean | null,
    ...(partage === undefined ? {} : { partageAnonyme: partage }),
  };
  TestBed.configureTestingModule({
    providers: [
      {
        provide: SOURCE_COMPTE,
        useValue: {
          uidCourant: async () => 'u1',
          connecterAnonymement: async () => 'u1',
          profilExiste: async () => true,
          ecrireProfil: async () => undefined,
        },
      },
      {
        provide: SOURCE_PROFIL,
        useValue: {
          lireConsentements: async () => ({ ...stocke }),
          mettreAJour: async (_u: string, champs: { consentements?: typeof stocke }) => {
            ecritures.push(champs);
            if (champs.consentements) stocke = { ...stocke, ...champs.consentements };
          },
        },
      },
      {
        provide: SOURCE_PRISES,
        useValue: {
          uid: async () => 'u1',
          ecouter: () => () => undefined,
          ajouter: async (_u: string, d: Record<string, unknown>) => void prises.push(d),
          envoyerPhoto: async () => 'https://photo.test/p.jpg',
        },
      },
      { provide: SOURCE_PHOTO, useValue: { choisir: async () => null, enLigne: () => true } },
      {
        provide: SOURCE_PRISES_ANONYMES,
        useValue: { envoyer: async (d: Record<string, unknown>) => void anonymes.push(d) },
      },
      {
        provide: SOURCE_FEEDBACK,
        useValue: { envoyer: async (d: Record<string, unknown>) => void avis.push(d) },
      },
    ],
  });
  return {
    prisesService: TestBed.inject(PrisesService),
    feedback: TestBed.inject(FeedbackService),
    consentements: TestBed.inject(ConsentementsService),
    anonymes,
    avis,
    prises,
    ecritures,
  };
}

const noter = async (c: ReturnType<typeof creer>) => {
  await c.prisesService.noter(
    { espece: 'SAN', tailleCm: 52, lureId: 'l1', typeId: 'shad', techniqueId: 'tiree' },
    CONTEXTE,
  );
  await attendre();
};
const donnerAvis = async (c: ReturnType<typeof creer>) => {
  c.feedback.donnerAvis({ typeId: 'shad', techniqueId: 'tiree' }, true, CONDITIONS, MAINTENANT);
  await attendre();
};

afterEach(() => TestBed.resetTestingModule());

describe("US 70 critère 1 : sans consentement, rien ne part vers le serveur d'apprentissage", () => {
  it("given que je n'ai pas consenti (partageAnonyme faux), when je note une prise, then la prise est écrite chez moi mais aucun document prisesAnonymes n'est créé", async () => {
    const c = creer({ partage: false });

    await noter(c);

    expect(c.prises).toHaveLength(1);
    expect(c.anonymes).toEqual([]);
  });

  it("given que je n'ai jamais répondu (partageAnonyme absent de users/{uid}), when je note une prise, then aucun document prisesAnonymes n'est créé", async () => {
    const c = creer();

    await noter(c);

    expect(c.anonymes).toEqual([]);
  });

  it("given que je n'ai pas consenti, when je donne un avis 👍, then aucun document feedback n'est créé", async () => {
    const c = creer({ partage: false });

    await donnerAvis(c);

    expect(c.avis).toEqual([]);
  });

  it("given que je n'ai jamais répondu, when je donne un avis 👎, then aucun document feedback n'est créé", async () => {
    const c = creer();

    c.feedback.donnerAvis({ typeId: 'shad', techniqueId: 'tiree' }, false, CONDITIONS, MAINTENANT);
    await attendre();

    expect(c.avis).toEqual([]);
  });

  it('given un compte neuf, when je lis les consentements, then partageAnonyme() est faux (refusé par défaut)', async () => {
    const c = creer();

    await c.consentements.charger();

    expect(c.consentements.partageAnonyme()).toBe(false);
  });
});

describe('US 70 critère 2 : avec mon consentement, un document anonyme est créé', () => {
  it('given mon consentement, when je note une prise, then un seul document prisesAnonymes est créé avec exactement espece, tailleCm, typeId, conditions et date', async () => {
    const c = creer({ partage: true });

    await noter(c);

    expect(c.anonymes).toHaveLength(1);
    expect(Object.keys(c.anonymes[0]).sort()).toEqual([
      'conditions',
      'date',
      'espece',
      'tailleCm',
      'typeId',
    ]);
    expect(c.anonymes[0]).toMatchObject({ espece: 'SAN', tailleCm: 52, typeId: 'shad' });
  });

  it('given mon consentement, when je note une prise, then le document ne contient ni uid, ni lieu, ni coordonnées, ni photo, ni spot, ni leurre', async () => {
    const c = creer({ partage: true });

    await c.prisesService.noter(
      {
        espece: 'SAN',
        tailleCm: 52,
        lureId: 'l1',
        typeId: 'shad',
        photo: new Blob(['x'], { type: 'image/jpeg' }),
      },
      CONTEXTE,
    );
    await attendre();

    const texte = JSON.stringify(c.anonymes[0]);
    expect(c.anonymes).toHaveLength(1);
    for (const interdit of [
      'uid',
      'u1',
      'lieu',
      'Pont de Cé',
      'lat',
      'lng',
      'latitude',
      'longitude',
      'photo',
      'spotId',
      'lureId',
      '47.43',
      '-0.52',
    ]) {
      expect(texte, interdit).not.toContain(interdit);
    }
  });

  it("given mon consentement, when je note une prise à 11,5 °C d'eau avec un vent de 12,4, then les conditions sont arrondies à l'entier et portent le département, sans la source de la température", async () => {
    const c = creer({ partage: true });

    await noter(c);

    expect(c.anonymes[0]['conditions']).toEqual({
      tempEau: 12,
      vent: 12,
      pression: 1018,
      nuages: 80,
      lune: 'Premier croissant',
      departement: '49',
    });
  });

  it('given mon consentement et une pression de 1013,4 hPa avec 79,6 % de nuages, when je note une prise, then pression et nuages sont arrondis à l\'entier', async () => {
    const c = creer({ partage: true });

    await c.prisesService.noter({ espece: 'SAN', tailleCm: 52 }, { ...CONTEXTE, conditions: { ...CONTEXTE.conditions!, pression: 1013.4, nuages: 79.6 } });
    await attendre();

    expect(c.anonymes[0]['conditions']).toMatchObject({ pression: 1013, nuages: 80 });
  });

  it('given mon consentement et des conditions inconnues, when je note une prise, then conditions vaut null', async () => {
    const c = creer({ partage: true });

    await c.prisesService.noter({ espece: 'BRO', tailleCm: 71 }, { ...CONTEXTE, conditions: null });
    await attendre();

    expect(c.anonymes).toHaveLength(1);
    expect(c.anonymes[0]['conditions']).toBeNull();
  });

  it("given mon consentement et une prise sans leurre, when je la note, then le document n'a pas de typeId", async () => {
    const c = creer({ partage: true });

    await c.prisesService.noter({ espece: 'BRO', tailleCm: 71 }, CONTEXTE);
    await attendre();

    expect(c.anonymes).toHaveLength(1);
    expect(c.anonymes[0]).not.toHaveProperty('typeId');
  });

  it('given mon consentement, when je note une prise à 14 h 20, then la date du document est le jour seul « 2026-11-09 »', async () => {
    const c = creer({ partage: true });

    await noter(c);

    expect(c.anonymes[0]['date']).toBe('2026-11-09');
  });

  it('given mon consentement, when je donne un avis 👍, then un document feedback est créé, sans uid ni coordonnées, avec conditions arrondies', async () => {
    const c = creer({ partage: true });

    await donnerAvis(c);

    expect(c.avis).toHaveLength(1);
    expect(c.avis[0]).toMatchObject({
      conseilId: 'shad:tiree',
      utile: true,
      conditions: { tempEau: 12, vent: 14 },
    });
    expect(JSON.stringify(c.avis[0])).not.toMatch(/uid|lat|lng|latitude|longitude/);
  });
});

describe("US 70 critère 3 : je retire mon consentement, plus rien n'est envoyé", () => {
  it("given que j'avais consenti, when je retire mon consentement puis je note une prise, then aucun document prisesAnonymes n'est créé", async () => {
    const c = creer({ partage: true });
    await c.consentements.charger();

    await c.consentements.modifier('partageAnonyme', false);
    await noter(c);

    expect(c.consentements.partageAnonyme()).toBe(false);
    expect(c.ecritures).toContainEqual({
      consentements: expect.objectContaining({ partageAnonyme: false }),
    });
    expect(c.prises).toHaveLength(1);
    expect(c.anonymes).toEqual([]);
  });

  it("given que j'avais consenti, when je retire mon consentement puis je donne un avis, then aucun document feedback n'est créé", async () => {
    const c = creer({ partage: true });
    await c.consentements.charger();

    await c.consentements.modifier('partageAnonyme', false);
    await donnerAvis(c);

    expect(c.avis).toEqual([]);
  });

  it("given que je n'avais pas consenti, when j'accepte puis je retire dans la même session, then les prises suivantes ne partent pas", async () => {
    const c = creer({ partage: false });

    await c.consentements.modifier('partageAnonyme', true);
    await noter(c);
    await c.consentements.modifier('partageAnonyme', false);
    await noter(c);

    expect(c.anonymes).toHaveLength(1);
    expect(c.prises).toHaveLength(2);
  });

  it('given que je consens depuis Compte, when je note une prise, then le document part et users/{uid} garde les deux autres consentements', async () => {
    const c = creer({ partage: false });

    await c.consentements.modifier('partageAnonyme', true);
    await noter(c);

    expect(c.consentements.partageAnonyme()).toBe(true);
    expect(c.ecritures).toContainEqual({
      consentements: { analytics: false, video: null, partageAnonyme: true },
    });
    expect(c.anonymes).toHaveLength(1);
  });
});
