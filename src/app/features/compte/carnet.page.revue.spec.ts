/*
 * US 69 : cas de la revue. Espèce stockée en code (SAN) et leurre conservé quand la boîte n'est pas lue ou que le sélecteur n'est pas touché.
 */
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { CatalogService } from '../../core/data/catalog.service';
import { SOURCE_PHOTO } from '../../core/data/photo-leurre';
import { DocumentPrise, SOURCE_PRISES } from '../../core/data/prises.service';
import { SOURCE_TACKLE_BOX } from '../../core/data/tackle-box.service';
import { compact, ouvrirCompte, trouver } from './compte-informations.doubles';

beforeEach(() => localStorage.setItem('leurio.onboarding', JSON.stringify({ niveau: 'debutant', especesFavorites: [] })));
afterEach(() => {
  TestBed.resetTestingModule();
  localStorage.clear();
});

const PRISE: DocumentPrise = {
  id: 'p1',
  enAttente: false,
  data: { espece: 'SAN', tailleCm: 52, lureId: 'l1', typeId: 'shad', techniqueId: 'tiree', date: 1, lieu: 'Pont de Cé', lat: 47.4, lng: -0.5, conditions: null, createdAt: 1 },
};

async function ouvrir(boiteLue: boolean) {
  const modifications: Record<string, unknown>[] = [];
  const { page, stabiliser } = await ouvrirCompte({
    providers: [
      {
        provide: SOURCE_PRISES,
        useValue: {
          uid: async () => 'uid-test-123',
          ecouter: (_u: string, ok: (d: DocumentPrise[]) => void) => (ok([PRISE]), () => undefined),
          ajouter: async () => undefined,
          envoyerPhoto: async () => 'x',
          modifier: async (_u: string, _id: string, data: Record<string, unknown>) => void modifications.push(data),
          supprimer: async () => undefined,
          supprimerPhoto: async () => undefined,
        },
      },
      { provide: SOURCE_PHOTO, useValue: { choisir: async () => null, enLigne: () => true } },
      {
        provide: SOURCE_TACKLE_BOX,
        useValue: {
          uid: async () => 'uid-test-123',
          ecouter: (_u: string, ok: (d: unknown[]) => void) => {
            if (boiteLue) ok([{ id: 'l1', enAttente: false, data: { typeId: 'shad', tailleCm: 10, poidsG: 14, couleur: 'gardon', createdAt: 1 } }]);
            return () => undefined;
          },
        },
      },
      {
        provide: CatalogService,
        useValue: {
          typesDeLeurres: async () => [{ id: 'shad', nom: 'Shad' }],
          especes: async () => [
            { code: 'BRO', nom: 'Brochet' },
            { code: 'SAN', nom: 'Sandre' },
          ],
          couleurs: async () => [],
          animations: async () => [],
        },
      },
    ],
  });
  await TestBed.inject(Router).navigateByUrl('/compte/carnet');
  await stabiliser();
  trouver(page, 'Sandre · 52 cm')!.click();
  await stabiliser();
  const d = Array.from(page.querySelectorAll<HTMLElement>('[role="dialog"]')).find((x) => x.getAttribute('aria-label') === 'Modifier la prise')!;
  return { d, stabiliser, modifications };
}

const enregistrer = async (d: HTMLElement, stabiliser: () => Promise<void>) => {
  Array.from(d.querySelectorAll<HTMLElement>('button')).find((b) => compact(b.textContent) === compact('Enregistrer les changements'))!.click();
  await stabiliser();
};

describe('US 69 : modification d’une prise (revue)', () => {
  it('given une espèce stockée en code (SAN), when je choisis Brochet et j’enregistre, then le code BRO est écrit', async () => {
    const { d, stabiliser, modifications } = await ouvrir(true);
    const sandre = Array.from(d.querySelectorAll<HTMLElement>('[role="radio"]')).find((r) => r.getAttribute('aria-checked') === 'true');
    expect(compact(sandre?.textContent)).toBe('Sandre');

    Array.from(d.querySelectorAll<HTMLElement>('[role="radio"]')).find((r) => compact(r.textContent) === 'Brochet')!.click();
    await stabiliser();
    await enregistrer(d, stabiliser);

    expect(modifications).toHaveLength(1);
    expect(modifications[0]).toMatchObject({ espece: 'BRO', tailleCm: 52 });
  });

  it('given la boîte pas encore lue et le leurre non touché, when j’enregistre, then lureId, typeId et techniqueId de la prise sont conservés', async () => {
    const { d, stabiliser, modifications } = await ouvrir(false);

    await enregistrer(d, stabiliser);

    expect(modifications[0]).toMatchObject({ lureId: 'l1', typeId: 'shad', techniqueId: 'tiree' });
  });

  it('given le leurre non touché dans une boîte lue, when j’enregistre, then lureId, typeId et techniqueId sont conservés', async () => {
    const { d, stabiliser, modifications } = await ouvrir(true);

    await enregistrer(d, stabiliser);

    expect(modifications[0]).toMatchObject({ lureId: 'l1', typeId: 'shad', techniqueId: 'tiree' });
  });
});
