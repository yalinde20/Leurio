/*
 * US 124 : le formulaire ouvert par-dessus la fiche ne perd pas une saisie quand la fiche se ferme ou que la boîte ne se lit plus.
 */
import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { CatalogService } from '../../core/data/catalog.service';
import { DocumentLeurre, SOURCE_TACKLE_BOX } from '../../core/data/tackle-box.service';
import { BoitePage } from './boite.page';

const doc = (id: string, createdAt: number): DocumentLeurre => ({
  id,
  enAttente: false,
  data: { typeId: 'shad', tailleCm: 7, poidsG: 10, couleur: 'gardon', createdAt },
});

async function afficher() {
  const ecritures: { reussir: () => void; echouer: () => void }[] = [];
  let erreurDeLecture: (e: unknown) => void = () => undefined;
  TestBed.configureTestingModule({
    imports: [BoitePage],
    providers: [
      provideIonicAngular(),
      {
        provide: SOURCE_TACKLE_BOX,
        useValue: {
          uid: async () => 'u1',
          ecouter: (_u: string, ok: (d: DocumentLeurre[]) => void, ko: (e: unknown) => void) => {
            erreurDeLecture = ko;
            ok([doc('a', 2000), doc('b', 1000)]);
            return () => undefined;
          },
          modifier: () => new Promise<void>((ok, ko) => ecritures.push({ reussir: ok, echouer: () => ko(new Error('refusé')) })),
        },
      },
      {
        provide: CatalogService,
        useValue: { typesDeLeurres: async () => [{ id: 'shad', nom: 'Shad' }], famillesDeLeurres: async () => [], animations: async () => [], kitDeDepart: async () => [] },
      },
    ],
  });
  TestBed.inject(Router).initialNavigation();
  const fixture = TestBed.createComponent(BoitePage);
  const page = fixture.nativeElement as HTMLElement;
  const stabiliser = async () => {
    for (let i = 0; i < 5; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
      await new Promise((r) => setTimeout(r));
    }
  };
  await stabiliser();
  const formulaire = () => page.querySelector<HTMLElement>('[role="dialog"]');
  return {
    page,
    stabiliser,
    ecritures,
    formulaire,
    taille: () => page.querySelector<HTMLInputElement>('#leurre-taille')!,
    casserLaLecture: () => erreurDeLecture(new Error('lecture')),
    ouvrirLeFormulaire: async (index: number) => {
      page.querySelectorAll<HTMLElement>('button.tuile')[index].click();
      await stabiliser();
      page.querySelector<HTMLElement>('app-fiche-leurre .modifier')!.click();
      await stabiliser();
    },
    enregistrer: async () => {
      [...formulaire()!.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Enregistrer')!.click();
      await stabiliser();
    },
    reculer: async () => {
      TestBed.inject(Location).back();
      await stabiliser();
    },
  };
}

function saisir(champ: HTMLInputElement, valeur: string): void {
  champ.value = valeur;
  champ.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('BoitePage : la saisie par-dessus la fiche (US 124)', () => {
  for (const issue of ['reussir', 'echouer'] as const) {
    it(`given un enregistrement en cours et le retour du navigateur, when j'ouvre un autre leurre puis que l'écriture finit (${issue}), then son formulaire et sa saisie restent, sans erreur`, async () => {
      const env = await afficher();
      await env.ouvrirLeFormulaire(0);
      await env.enregistrer();
      expect(env.ecritures).toHaveLength(1);
      await env.reculer();
      expect(env.formulaire()).toBeNull();
      expect(env.page.querySelector('app-fiche-leurre')).toBeNull();

      await env.ouvrirLeFormulaire(1);
      saisir(env.taille(), '15');
      env.ecritures[0][issue]();
      await env.stabiliser();

      expect(env.formulaire()).not.toBeNull();
      expect(env.taille().value).toBe('15');
      expect(env.formulaire()!.querySelector('[role="alert"]')).toBeNull();
    });
  }

  it("given une saisie en cours, when la boîte ne se lit plus, then le formulaire et la saisie restent, et le retour du navigateur les ferme", async () => {
    const env = await afficher();
    await env.ouvrirLeFormulaire(0);
    saisir(env.taille(), '15');

    env.casserLaLecture();
    await env.stabiliser();
    expect(env.formulaire()).not.toBeNull();
    expect(env.taille().value).toBe('15');

    await env.reculer();
    expect(env.formulaire()).toBeNull();
  });
});
