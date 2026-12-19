// US 73, critère 2 : les 3 nouvelles cuillères figurent dans la liste « Type » du formulaire d'ajout (contenu réel).
import { TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { CatalogService, TypeLeurre } from '../../core/data/catalog.service';
import { DocumentLeurre, SOURCE_TACKLE_BOX } from '../../core/data/tackle-box.service';
import typesReels from '../../../assets/data/lure-types.json';
import { BoitePage } from './boite.page';

const attendre = () => new Promise<void>((r) => setTimeout(r));
const NOMS = ['Cuillère tournante à plume', 'Cuillère lourde de lancer', 'Cuillère ondulante lestée de verticale'];

describe('BoitePage : nouvelles cuillères (US 73)', () => {
  it('given les nouveaux types, when j\'ajoute un leurre à ma boîte, then ils figurent dans la liste « Type »', async () => {
    const source = {
      uid: async () => 'u1',
      ecouter: (_u: string, ok: (d: DocumentLeurre[]) => void) => {
        ok([]);
        return () => undefined;
      },
      ajouter: async () => undefined,
    };
    await TestBed.configureTestingModule({
      imports: [BoitePage],
      providers: [
        provideIonicAngular(),
        { provide: SOURCE_TACKLE_BOX, useValue: source },
        { provide: CatalogService, useValue: { typesDeLeurres: async () => typesReels as unknown as TypeLeurre[] } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(BoitePage);
    const stabiliser = async () => {
      for (let i = 0; i < 3; i++) {
        await fixture.whenStable();
        fixture.detectChanges();
        await attendre();
      }
    };
    await stabiliser();
    const page = fixture.nativeElement as HTMLElement;
    const ajout = [...page.querySelectorAll<HTMLElement>('button, ion-button')].find(
      (b) => !b.closest('[role="dialog"]') && (b.getAttribute('aria-label') ?? b.textContent ?? '').replace(/\s/g, '') === 'Ajouterunleurre',
    );
    ajout!.click();
    await stabiliser();
    const select = [...page.querySelectorAll<HTMLSelectElement>('[role="dialog"] select')].find((s) =>
      (s.getAttribute('aria-label') ?? (s.id ? page.querySelector(`label[for="${s.id}"]`)?.textContent : null) ?? s.closest('label')?.textContent ?? '').trim().startsWith('Type'),
    );
    expect(select, 'champ Type introuvable').toBeDefined();
    const noms = [...select!.options].map((o) => o.textContent!.trim());
    for (const nom of NOMS) expect(noms, nom).toContain(nom);
  });
});
