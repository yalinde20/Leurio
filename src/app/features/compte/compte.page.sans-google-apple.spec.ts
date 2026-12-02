/*
 * Retrait des boutons « Continuer avec Apple » et « Continuer avec Google » de l'écran Compte (demande du propriétaire).
 * « Se connecter » garde son interaction et ne déplie plus que « Continuer avec l’e-mail ».
 * Le code de liaison Google/Apple (source, service) reste en place, inutilisé, pour être rebranché plus tard.
 */
import { TestBed } from '@angular/core/testing';
import { compact, ouvrirCompte } from './compte-informations.doubles';

beforeEach(() => localStorage.setItem('leurio.onboarding', JSON.stringify({ niveau: 'debutant', especesFavorites: [] })));
afterEach(() => {
  TestBed.resetTestingModule();
  localStorage.clear();
});

const AIDE = 'Lie-le à ton e-mail pour garder ta boîte et tes spots si tu changes de téléphone.';
const carte = (page: HTMLElement) => page.querySelector('ion-content section.carte') as HTMLElement;
const boutonDans = (racine: ParentNode, libelle: string) =>
  Array.from(racine.querySelectorAll('button')).find((b) => compact(b.textContent) === compact(libelle));

describe('Compte sans connexion Google ni Apple', () => {
  it('given un compte anonyme, when on touche « Se connecter », then seul « Continuer avec l’e-mail » est proposé et ni Apple ni Google n’apparaissent sur l’écran', async () => {
    const { page, stabiliser } = await ouvrirCompte({ compteLie: null });
    expect(compact(page.textContent)).not.toMatch(/Apple|Google/);

    boutonDans(carte(page), 'Se connecter')!.click();
    await stabiliser();

    const choix = Array.from(carte(page).querySelectorAll('button'))
      .map((b) => compact(b.textContent))
      .filter((t) => t.startsWith(compact('Continuer avec')));
    expect(choix).toEqual([compact('Continuer avec l’e-mail')]);
    expect(compact(page.textContent)).not.toMatch(/Apple|Google/);
  });

  it('given l’écran Compte anonyme, when on lit la phrase d’aide, then elle est exactement « Lie-le à ton e-mail pour garder ta boîte et tes spots si tu changes de téléphone. »', async () => {
    const { page } = await ouvrirCompte({ compteLie: null });

    expect(carte(page).querySelector('.aide')?.textContent?.trim()).toBe(AIDE);
  });

  it('given le dépliage, when on choisit « Continuer avec l’e-mail », then le formulaire e-mail s’ouvre comme avant', async () => {
    const { page, stabiliser } = await ouvrirCompte({ compteLie: null });
    boutonDans(carte(page), 'Se connecter')!.click();
    await stabiliser();

    boutonDans(carte(page), 'Continuer avec l’e-mail')!.click();
    await stabiliser();

    expect(carte(page).querySelector('input[type="email"]')).toBeTruthy();
    expect(carte(page).querySelector('input[type="password"]')).toBeTruthy();
    expect(boutonDans(carte(page), 'Créer mon compte')).toBeTruthy();
    expect(boutonDans(carte(page), 'Continuer avec l’e-mail')).toBeUndefined();
  });
});
