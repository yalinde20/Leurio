/*
 * US 298 (compléments aux tests d'acceptation de boite.page.tuiles.spec.ts) : cas limites de la ligne Kit et des rangs.
 * Doubles : SOURCE_TACKLE_BOX (aucun appel Firebase) et CatalogService.
 */
import { TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { CatalogService, ElementKit, TypeLeurre } from '../../core/data/catalog.service';
import { DocumentLeurre, SOURCE_TACKLE_BOX } from '../../core/data/tackle-box.service';
import { Conseil } from '../../core/engine/scorer';
import { ConseilDetailStore } from '../conseil/conseil-detail.store';
import { BoitePage } from './boite.page';

const TYPES = [
  { id: 'shad', nom: 'Shad', famille: 'souples', zoneNage: 'mi-eau' },
  { id: 'jig', nom: 'Jig à jupe', famille: 'a-jupe', zoneNage: 'fond' },
] as unknown as TypeLeurre[];
const compact = (t: string | null | undefined): string => (t ?? '').replace(/[\s\u00a0\u202f]/g, '');
const attendre = () => new Promise<void>((r) => setTimeout(r));
const doc = (id: string, typeId: string, createdAt: number): DocumentLeurre => ({
  id,
  enAttente: false,
  data: { typeId, tailleCm: 10, poidsG: 12, couleur: 'gardon', createdAt },
});
const conseil = (typeId: string): Conseil =>
  ({ typeId, techniqueId: 'tiree', especeCode: 'SAN', score: 10, pourquoi: [], couleur: 'gardon', taille: null }) as Conseil;

async function afficher(kit: ElementKit[] | 'illisible', top3: Conseil[]) {
  const source = {
    uid: async () => 'u1',
    ecouter: (_u: string, ok: (d: DocumentLeurre[]) => void) => (ok([doc('a', 'shad', 2), doc('b', 'jig', 1)]), () => undefined),
  };
  const catalogue = {
    typesDeLeurres: async () => TYPES,
    famillesDeLeurres: async () => [],
    kitDeDepart: () => (kit === 'illisible' ? Promise.reject(new Error('kit')) : Promise.resolve(kit)),
  };
  await TestBed.configureTestingModule({
    imports: [BoitePage],
    providers: [provideIonicAngular(), { provide: SOURCE_TACKLE_BOX, useValue: source }, { provide: CatalogService, useValue: catalogue }],
  }).compileComponents();
  TestBed.inject(ConseilDetailStore).pourLaBoite.set({ conseils: top3, types: TYPES, couleurs: [] });
  const fixture = TestBed.createComponent(BoitePage);
  document.body.appendChild(fixture.nativeElement);
  for (let i = 0; i < 4; i++) {
    await fixture.whenStable();
    fixture.detectChanges();
    await attendre();
  }
  return fixture.nativeElement as HTMLElement;
}

afterEach(() => {
  document.body.innerHTML = '';
  TestBed.resetTestingModule();
});

const ligneKit = (page: HTMLElement) => [...page.querySelectorAll<HTMLElement>('button')].find((b) => compact(b.textContent).startsWith(compact('Kit de départ')));

describe('US 298 : cas limites', () => {
  it('given le kit de départ illisible, when on ouvre la boîte, then la ligne Kit reste, sans bilan, et ouvre la feuille du kit', async () => {
    const page = await afficher('illisible', []);

    expect(compact(ligneKit(page)?.textContent)).toBe(compact('Kit de départ'));
    ligneKit(page)?.click();
    await attendre();
    expect(page.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it('given un kit vide dans le contenu, when on ouvre la boîte, then la ligne Kit n\'affiche pas de bilan', async () => {
    const page = await afficher([], []);

    expect(compact(ligneKit(page)?.textContent)).toBe(compact('Kit de départ'));
  });

  it('given un même leurre qui répond à deux conseils, when on ouvre la boîte, then il porte le rang du premier conseil', async () => {
    const page = await afficher([], [conseil('jig'), conseil('shad'), conseil('shad')]);

    const rangs = [...page.querySelectorAll('button.tuile')].map((t) => [t.querySelector('.nom')?.textContent?.trim(), t.querySelector('.rang')?.textContent?.trim() ?? null]);
    expect(rangs).toEqual([
      ['Shad', '02'],
      ['Jig à jupe', '01'],
    ]);
  });
});
