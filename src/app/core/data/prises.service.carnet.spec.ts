/*
 * US 69 (US 332) : relire, modifier et supprimer mes prises (PLAN §4, §7). Maquette : docs/maquettes/us-332-carnet-de-prises.html.
 *
 * CONTRAT (ajouté à celui de prises.service.spec.ts) :
 *  - SourcePrises gagne
 *      modifier(uid, id, data: Record<string, unknown>): Promise<void>   // fusionne `data` dans users/{uid}/prises/{id}
 *      supprimer(uid, id): Promise<void>
 *      supprimerPhoto(url: string): Promise<void>                        // Storage ; l'échec n'empêche rien
 *  - PrisesService gagne
 *      modifier(id, saisie: { espece, tailleCm, lureId?, typeId?, techniqueId?, photo?: Blob | null }): Promise<void>
 *        (`photo` : undefined = garder, Blob = nouvelle photo, null = retirer). Seuls espece, tailleCm, lureId, typeId, techniqueId et photoUrl
 *        changent : date, lieu, lat, lng, conditions et createdAt ne sont jamais écrits.
 *      supprimer(id): Promise<void>  : supprime le document puis sa photo (si elle existe).
 *    Les deux rejettent sans utilisateur connecté.
 */
import { TestBed } from '@angular/core/testing';
import { SOURCE_PHOTO } from './photo-leurre';
import { DocumentPrise, PrisesService, SOURCE_PRISES } from './prises.service';

/** L'API à créer (US 69) ; le cast laisse les tests échouer à l'exécution, faute de la méthode, plutôt qu'à la compilation. */
interface ApiCarnet {
  modifier(id: string, saisie: { espece: string; tailleCm: number; lureId?: string; typeId?: string; techniqueId?: string; photo?: Blob | null }): Promise<void>;
  supprimer(id: string): Promise<void>;
}
const cible = (service: PrisesService) => service as unknown as ApiCarnet;
const attendre = () => new Promise<void>((r) => setTimeout(r));
const PHOTO = 'https://stockage.test/users/u1/prises/p1.jpg';
const NOUVELLE_PHOTO = 'https://stockage.test/users/u1/prises/neuve.jpg';
const CONDITIONS = { tempEau: 11.5, sourceTempEau: 'capteur', pression: 1018, nuages: 80, vent: 12, lune: 'Premier croissant' };
const doc = (id: string, createdAt: number, extra: Record<string, unknown> = {}): DocumentPrise => ({
  id,
  enAttente: false,
  data: { espece: 'Sandre', tailleCm: 52, date: createdAt, lieu: 'Pont de Cé', lat: 47.4, lng: -0.5, conditions: CONDITIONS, createdAt, ...extra },
});

function creer({ uid = 'u1' as string | null, docs = [doc('p1', 100, { photoUrl: PHOTO, lureId: 'l1', typeId: 'shad' }), doc('p2', 200)] } = {}) {
  const modifications: { uid: string; id: string; data: Record<string, unknown> }[] = [];
  const suppressions: { uid: string; id: string }[] = [];
  const photosSupprimees: string[] = [];
  const journal: string[] = [];
  let courants = [...docs];
  let rappel: ((d: DocumentPrise[]) => void) | null = null;
  TestBed.configureTestingModule({
    providers: [
      {
        provide: SOURCE_PRISES,
        useValue: {
          uid: async () => uid,
          ecouter: (_u: string, ok: (d: DocumentPrise[]) => void) => {
            rappel = ok;
            ok([...courants]);
            return () => undefined;
          },
          ajouter: async () => undefined,
          envoyerPhoto: async () => NOUVELLE_PHOTO,
          modifier: async (u: string, id: string, data: Record<string, unknown>) => {
            journal.push('modifier');
            modifications.push({ uid: u, id, data });
            courants = courants.map((d) => (d.id === id ? { ...d, data: { ...(d.data as object), ...data } } : d));
            rappel?.([...courants]);
          },
          supprimer: async (u: string, id: string) => {
            journal.push('supprimer');
            suppressions.push({ uid: u, id });
            courants = courants.filter((d) => d.id !== id);
            rappel?.([...courants]);
          },
          supprimerPhoto: async (url: string) => {
            journal.push('supprimerPhoto');
            photosSupprimees.push(url);
          },
        },
      },
      { provide: SOURCE_PHOTO, useValue: { choisir: async () => null, enLigne: () => true } },
    ],
  });
  return { service: TestBed.inject(PrisesService), modifications, suppressions, photosSupprimees, journal };
}

describe('PrisesService : relire, modifier et supprimer (US 69)', () => {
  it('critère 1 : given plusieurs prises, when je lis le carnet, then elles sont de la plus récente à la plus ancienne', async () => {
    const { service } = creer();
    service.prises();
    await attendre();

    expect(service.prises()?.map((p) => p.id)).toEqual(['p2', 'p1']);
  });

  it("critère 3 : given une prise, when je la modifie, then seuls l'espèce, la taille et le leurre sont écrits, jamais la date, le lieu ni les conditions, et le carnet est à jour", async () => {
    const { service, modifications } = creer();
    service.prises();
    await attendre();

    await cible(service).modifier('p1', { espece: 'Brochet', tailleCm: 71, lureId: 'l2', typeId: 'jig' });
    await attendre();

    expect(modifications).toHaveLength(1);
    expect(modifications[0].uid).toBe('u1');
    expect(modifications[0].id).toBe('p1');
    expect(modifications[0].data).toMatchObject({ espece: 'Brochet', tailleCm: 71, lureId: 'l2', typeId: 'jig' });
    for (const interdit of ['date', 'lieu', 'lat', 'lng', 'conditions', 'createdAt']) expect(modifications[0].data).not.toHaveProperty(interdit);
    expect(Object.values(modifications[0].data)).not.toContain(undefined);
    const p1 = service.prises()?.find((p) => p.id === 'p1');
    expect(p1).toMatchObject({ espece: 'Brochet', tailleCm: 71, lieu: 'Pont de Cé' });
  });

  it("critère 3 : given une prise avec photo, when je retire la photo, then photoUrl est effacée du document et la photo est supprimée de Storage", async () => {
    const { service, modifications, photosSupprimees } = creer();
    service.prises();
    await attendre();

    await cible(service).modifier('p1', { espece: 'Sandre', tailleCm: 52, photo: null });
    await attendre();

    expect(modifications[0].data).toHaveProperty('photoUrl');
    expect(modifications[0].data['photoUrl']).toBeFalsy();
    expect(photosSupprimees).toEqual([PHOTO]);
  });

  it("critère 3 : given une prise, when je la supprime, then le document puis sa photo sont supprimés et le carnet est mis à jour", async () => {
    const { service, suppressions, photosSupprimees, journal } = creer();
    service.prises();
    await attendre();

    await cible(service).supprimer('p1');
    await attendre();

    expect(suppressions).toEqual([{ uid: 'u1', id: 'p1' }]);
    expect(photosSupprimees).toEqual([PHOTO]);
    expect(journal.indexOf('supprimer')).toBeLessThan(journal.indexOf('supprimerPhoto'));
    expect(service.prises()?.map((p) => p.id)).toEqual(['p2']);
  });

  it("critère 3 : given une prise sans photo, when je la supprime, then aucune photo n'est supprimée", async () => {
    const { service, photosSupprimees } = creer();
    service.prises();
    await attendre();

    await cible(service).supprimer('p2');

    expect(photosSupprimees).toEqual([]);
  });

  it('critère 3 : given aucun utilisateur connecté, when je modifie ou supprime une prise, then ça rejette sans rien écrire', async () => {
    const { service, modifications, suppressions } = creer({ uid: null });

    await expect(cible(service).modifier('p1', { espece: 'Sandre', tailleCm: 50 })).rejects.toThrow();
    await expect(cible(service).supprimer('p1')).rejects.toThrow();
    expect(modifications).toEqual([]);
    expect(suppressions).toEqual([]);
  });
});
