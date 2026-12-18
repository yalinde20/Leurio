/*
 * US 69 : hors ligne, Storage ne répond pas. Modifier ou supprimer une prise avec photo ne doit jamais attendre la suppression de la photo.
 */
import { TestBed } from '@angular/core/testing';
import { SOURCE_PHOTO } from './photo-leurre';
import { DocumentPrise, PrisesService, SOURCE_PRISES } from './prises.service';

const attendre = () => new Promise<void>((r) => setTimeout(r));
const PHOTO = 'https://stockage.test/users/u1/prises/p1.jpg';
const doc: DocumentPrise = {
  id: 'p1',
  enAttente: false,
  data: { espece: 'SAN', tailleCm: 52, date: 1, lieu: 'Pont de Cé', lat: 47.4, lng: -0.5, conditions: null, createdAt: 1, photoUrl: PHOTO },
};

function creer() {
  const ecrit: string[] = [];
  TestBed.configureTestingModule({
    providers: [
      {
        provide: SOURCE_PRISES,
        useValue: {
          uid: async () => 'u1',
          ecouter: (_u: string, ok: (d: DocumentPrise[]) => void) => (ok([doc]), () => undefined),
          ajouter: async () => undefined,
          envoyerPhoto: async () => 'x',
          modifier: async () => void ecrit.push('modifier'),
          supprimer: async () => void ecrit.push('supprimer'),
          supprimerPhoto: () => new Promise<void>(() => undefined), // ne répond jamais
        },
      },
      { provide: SOURCE_PHOTO, useValue: { choisir: async () => null, enLigne: () => false } },
    ],
  });
  return { service: TestBed.inject(PrisesService), ecrit };
}

describe('PrisesService hors ligne (US 69)', () => {
  it('given une prise avec photo et Storage muet, when je la supprime, then la suppression se termine', async () => {
    const { service, ecrit } = creer();
    service.prises();
    await attendre();
    await service.supprimer('p1');
    expect(ecrit).toEqual(['supprimer']);
  });

  it('given une prise avec photo et Storage muet, when je retire la photo, then la modification se termine', async () => {
    const { service, ecrit } = creer();
    service.prises();
    await attendre();
    await service.modifier('p1', { espece: 'SAN', tailleCm: 52, photo: null });
    expect(ecrit).toEqual(['modifier']);
  });
});
