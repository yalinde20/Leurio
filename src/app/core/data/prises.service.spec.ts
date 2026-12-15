/*
 * US 68 (US 331) : noter une prise depuis l'écran Conseil (PLAN §2, §4, §7, §11).
 * Maquette de référence : docs/maquettes/us-331-noter-une-prise.html.
 *
 * CONTRAT (la couture que l'implémentation doit fournir) :
 *  - src/app/core/data/prises.service.ts exporte
 *      interface DocumentPrise { id: string; data: unknown; enAttente: boolean }
 *      interface SourcePrises {
 *        uid(): Promise<string | null>;
 *        ecouter(uid, surChangement: (d: DocumentPrise[]) => void, surErreur): () => void;
 *        ajouter(uid, data: Record<string, unknown>): Promise<void>;   // résout dès l'écriture locale (users/{uid}/prises)
 *        envoyerPhoto(uid, photo: Blob): Promise<string>;               // Storage users/{uid}/prises/{fichier}, rend l'adresse
 *      }
 *      SOURCE_PRISES (InjectionToken<SourcePrises>, providedIn root, fabrique Firebase comme SOURCE_TACKLE_BOX)
 *      PrisesService (providedIn root) :
 *        noter(saisie: SaisiePrise, contexte: ContextePrise): Promise<void>
 *        prises: Signal<Prise[] | null>  (la plus récente d'abord ; Prise = champs du document + id + enAttente)
 *    avec
 *      SaisiePrise   = { espece: string; tailleCm: number; lureId?: string; typeId?: string; techniqueId?: string; photo?: Blob }
 *      ContextePrise = { date: Date; lieu: string; lat: number; lng: number; spotId?: string; departement?: string;
 *                        conditions: { tempEau, sourceTempEau, pression, nuages, vent, lune } | null }
 *    Le document écrit porte espece, tailleCm, lureId?, typeId?, date (instant : nombre de ms ou chaîne ISO), lieu, lat, lng,
 *    conditions (objet ou null), createdAt, photoUrl? ; jamais de champ à undefined.
 *  - La photo passe par `compresserPhoto` (≈ 200 Ko) puis `envoyerPhoto` AVANT l'écriture du document. Hors ligne
 *    (SOURCE_PHOTO.enLigne() === false), la photo n'est pas envoyée (pas de cache Storage hors ligne, PLAN §4) : la prise est
 *    quand même écrite, sans photoUrl, et `noter` ne rejette pas.
 * Doubles : SOURCE_PRISES et SOURCE_PHOTO ; aucun accès réseau.
 */
import { TestBed } from '@angular/core/testing';
import { SOURCE_PHOTO } from './photo-leurre';
import { ContextePrise, DocumentPrise, PrisesService, SOURCE_PRISES } from './prises.service';

const attendre = () => new Promise<void>((r) => setTimeout(r));
const URL_PHOTO = 'https://stockage.test/users/u1/prises/p.jpg';
const MAINTENANT = new Date('2026-11-09T14:20:00Z');

const CONTEXTE: ContextePrise = {
  date: MAINTENANT,
  lieu: 'Pont de Cé',
  lat: 47.43,
  lng: -0.52,
  departement: '49',
  conditions: { tempEau: 11.5, sourceTempEau: 'capteur', pression: 1018, nuages: 80, vent: 12, lune: 'Premier croissant' },
};

interface Options {
  uid?: string | null;
  enLigne?: boolean;
  enAttente?: boolean;
}

function creer({ uid = 'u1', enLigne = true, enAttente = false }: Options = {}) {
  const ajouts: { uid: string; data: Record<string, unknown> }[] = [];
  const envois: { uid: string; photo: Blob }[] = [];
  const journal: string[] = [];
  let docs: DocumentPrise[] = [];
  let rappel: ((d: DocumentPrise[]) => void) | null = null;
  TestBed.configureTestingModule({
    providers: [
      {
        provide: SOURCE_PRISES,
        useValue: {
          uid: async () => uid,
          ecouter: (_u: string, surChangement: (d: DocumentPrise[]) => void) => {
            rappel = surChangement;
            surChangement([...docs]);
            return () => (rappel = null);
          },
          ajouter: async (u: string, data: Record<string, unknown>) => {
            journal.push('ajouter');
            ajouts.push({ uid: u, data });
            docs = [{ id: `p${docs.length + 1}`, data, enAttente }, ...docs];
            rappel?.([...docs]);
          },
          envoyerPhoto: async (u: string, photo: Blob) => {
            journal.push('envoyerPhoto');
            envois.push({ uid: u, photo });
            return URL_PHOTO;
          },
        },
      },
      { provide: SOURCE_PHOTO, useValue: { choisir: async () => null, enLigne: () => enLigne } },
    ],
  });
  return { service: TestBed.inject(PrisesService), ajouts, envois, journal };
}

describe('PrisesService : noter une prise (US 68)', () => {
  it("critère 1 : given un spot ou une position, when je note une prise (espèce, taille, leurre de ma boîte), then elle est écrite dans users/{uid}/prises avec la date, le lieu et les conditions du moment", async () => {
    const { service, ajouts } = creer();

    await service.noter({ espece: 'SAN', tailleCm: 52, lureId: 'l1', typeId: 'shad' }, { ...CONTEXTE, spotId: 's1' });

    expect(ajouts).toHaveLength(1);
    expect(ajouts[0].uid).toBe('u1');
    const doc = ajouts[0].data;
    expect(doc).toMatchObject({
      espece: 'SAN',
      tailleCm: 52,
      lureId: 'l1',
      typeId: 'shad',
      lieu: 'Pont de Cé',
      lat: 47.43,
      lng: -0.52,
      spotId: 's1',
      departement: '49',
      conditions: { tempEau: 11.5, sourceTempEau: 'capteur', pression: 1018, nuages: 80, vent: 12, lune: 'Premier croissant' },
    });
    expect(new Date(doc['date'] as string | number).getTime()).toBe(MAINTENANT.getTime());
    expect(typeof doc['createdAt']).toBe('number');
    expect(Object.values(doc).includes(undefined), 'aucun champ à undefined').toBe(false);
  });

  it("critère 1 : given une position sans spot et sans leurre, when je note une prise, then seuls l'espèce et la taille sont exigés et le document n'a ni lureId ni spotId", async () => {
    const { service, ajouts } = creer();

    await service.noter({ espece: 'BRO', tailleCm: 71 }, CONTEXTE);

    expect(ajouts).toHaveLength(1);
    expect(ajouts[0].data).toMatchObject({ espece: 'BRO', tailleCm: 71, lieu: 'Pont de Cé' });
    expect(ajouts[0].data).not.toHaveProperty('lureId');
    expect(ajouts[0].data).not.toHaveProperty('spotId');
    expect(ajouts[0].data).not.toHaveProperty('photoUrl');
  });

  it("critère 1 : given une prise écrite, when je lis la liste du service, then elle contient la prise avec son espèce, sa taille et sa date", async () => {
    const { service } = creer();

    await service.noter({ espece: 'SAN', tailleCm: 52 }, CONTEXTE);
    await attendre();

    const prises = service.prises();
    expect(prises).toHaveLength(1);
    expect(prises?.[0]).toMatchObject({ espece: 'SAN', tailleCm: 52, lieu: 'Pont de Cé', enAttente: false });
  });

  it('critère 1 : given aucun utilisateur connecté, when je note une prise, then noter rejette et rien n\'est écrit', async () => {
    const { service, ajouts } = creer({ uid: null });

    await expect(service.noter({ espece: 'SAN', tailleCm: 52 }, CONTEXTE)).rejects.toThrow();
    expect(ajouts).toHaveLength(0);
  });

  it("critère 2 : given hors ligne, when je note une prise, then noter résout sans attendre le serveur et la prise est « en attente de synchronisation » dans la liste", async () => {
    const { service, ajouts } = creer({ enLigne: false, enAttente: true });

    await service.noter({ espece: 'SAN', tailleCm: 52 }, CONTEXTE);
    await attendre();

    expect(ajouts).toHaveLength(1);
    expect(service.prises()?.[0]).toMatchObject({ espece: 'SAN', tailleCm: 52, enAttente: true });
  });

  it("critère 2 : given hors ligne et une photo, when je note une prise, then la photo n'est pas envoyée, la prise est quand même écrite sans photoUrl et noter ne rejette pas", async () => {
    const { service, ajouts, envois } = creer({ enLigne: false, enAttente: true });

    await service.noter({ espece: 'SAN', tailleCm: 52, photo: new Blob([new Uint8Array(1024)], { type: 'image/jpeg' }) }, CONTEXTE);

    expect(envois).toHaveLength(0);
    expect(ajouts).toHaveLength(1);
    expect(ajouts[0].data).not.toHaveProperty('photoUrl');
  });

  it("critère 3 : given des conditions indisponibles, when je note une prise, then elle est écrite avec conditions à null", async () => {
    const { service, ajouts } = creer();

    await service.noter({ espece: 'SAN', tailleCm: 52 }, { ...CONTEXTE, conditions: null });

    expect(ajouts).toHaveLength(1);
    expect(ajouts[0].data).toHaveProperty('conditions', null);
    expect(ajouts[0].data).toMatchObject({ espece: 'SAN', tailleCm: 52, lieu: 'Pont de Cé' });
  });

  it("critère 3 : given une prise sans conditions, when je lis la liste, then sa mention « Conditions inconnues » est portée par conditions === null", async () => {
    const { service } = creer();

    await service.noter({ espece: 'SAN', tailleCm: 52 }, { ...CONTEXTE, conditions: null });
    await attendre();

    expect(service.prises()?.[0].conditions).toBeNull();
  });
});

describe('PrisesService : photo d\'une prise (US 68)', () => {
  const GROSSE_PHOTO = new Blob([new Uint8Array(3 * 1024 * 1024)], { type: 'image/jpeg' });

  // jsdom n'a ni createImageBitmap ni canvas : on les simule. Le poids du JPEG « encodé » suit les pixels et la qualité,
  // comme un vrai encodeur, pour que compresserPhoto doive vraiment réduire.
  beforeEach(() => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 4000, height: 3000, close: () => undefined }));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: () => undefined } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, rappel, _type, qualite) {
      rappel(new Blob([new Uint8Array(Math.round(this.width * this.height * (Number(qualite) || 0.92) * 0.5))], { type: 'image/jpeg' }));
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("critère 4 : given une photo de 3 Mo, when je note une prise avec cette photo, then la photo envoyée pèse au plus ~200 Ko et son adresse est dans photoUrl", async () => {
    const { service, ajouts, envois } = creer();

    await service.noter({ espece: 'SAN', tailleCm: 52, photo: GROSSE_PHOTO }, CONTEXTE);

    expect(envois).toHaveLength(1);
    expect(envois[0].uid).toBe('u1');
    expect(envois[0].photo).not.toBe(GROSSE_PHOTO);
    expect(envois[0].photo.size).toBeLessThanOrEqual(200 * 1024);
    expect(envois[0].photo.size).toBeGreaterThan(0);
    expect(ajouts[0].data).toMatchObject({ photoUrl: URL_PHOTO });
  });

  it("critère 4 : given une photo, when je note une prise, then la photo est envoyée avant l'écriture du document", async () => {
    const { service, journal } = creer();

    await service.noter({ espece: 'SAN', tailleCm: 52, photo: GROSSE_PHOTO }, CONTEXTE);

    expect(journal).toEqual(['envoyerPhoto', 'ajouter']);
  });
});
