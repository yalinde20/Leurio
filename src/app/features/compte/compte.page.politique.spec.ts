/*
 * US 23 : « Politique de confidentialité » (critères 4 et 5). Maquette : docs/maquettes/us-23-politique-confidentialite.html.
 * US 300 : le lien quitte l'écran Compte et vit en haut de la page Confidentialité (ouverte par la ligne « Confidentialité et consentements »).
 * Contrat du DOM : sur la page Confidentialité, un lien `a`
 * href https://leurio.app/confidentialite, target _blank, rel noopener, sous-titre « La version publique, en ligne », valeur « leurio.app ↗ ».
 * Sans réseau (navigator.onLine === false), le toucher est empêché (preventDefault) et un `[role="status"]` affiche le message.
 */
import { TestBed } from '@angular/core/testing';
import { compact, lien, ouvrirCompte, toucher, trouver } from './compte-informations.doubles';

const MESSAGE = 'Pas de réseau : la politique est sur leurio.app/confidentialite';

function reseau(valeur: boolean | undefined): void {
  if (valeur === undefined) delete (navigator as unknown as Record<string, unknown>)['onLine'];
  else Object.defineProperty(navigator, 'onLine', { value: valeur, configurable: true });
}

/** US 300 : le lien est sur la page Confidentialité, ouverte depuis la ligne « Confidentialité et consentements ». */
async function ouvrirConfidentialite() {
  const env = await ouvrirCompte();
  await toucher(env.page, 'Confidentialité et consentements', env.stabiliser);
  return env;
}

afterEach(() => {
  reseau(undefined);
  TestBed.resetTestingModule();
  localStorage.clear();
});
beforeEach(() => localStorage.setItem('leurio.onboarding', JSON.stringify({ niveau: 'debutant', especesFavorites: [] })));

describe('US 23 : « Politique de confidentialité » dans Confidentialité', () => {
  it('critère 4 : given l\'onglet « Compte », when je regarde « Informations », then « Politique de confidentialité » n\'est plus sur l\'écran Compte ; elle est, sur la page Confidentialité, un lien https://leurio.app/confidentialite (nouvel onglet, noopener)', async () => {
    const { page, stabiliser } = await ouvrirCompte();
    expect(compact(page.querySelector('ion-content')!.textContent)).not.toContain(compact('Politique de confidentialité'));
    await toucher(page, 'Confidentialité et consentements', stabiliser);
    const contenu = page.querySelector('ion-content') as HTMLElement;
    const politique = lien(contenu, 'Politique de confidentialité');

    expect(politique, 'lien « Politique de confidentialité »').toBeTruthy();
    expect(politique!.getAttribute('href')).toMatch(/^https:\/\/leurio\.app\/confidentialite\/?$/);
    expect(politique!.getAttribute('target')).toBe('_blank');
    expect(politique!.getAttribute('rel')).toContain('noopener');
    expect(politique!.hasAttribute('routerlink')).toBe(false);
    expect(compact(politique!.textContent)).toContain(compact('La version publique, en ligne'));
    expect(compact(politique!.textContent)).toContain(compact('leurio.app'));
  });

  it('critère 4 : given la page Confidentialité et le réseau, when je touche « Politique de confidentialité », then la navigation vers la page n\'est pas empêchée et aucun message n\'apparaît', async () => {
    reseau(true);
    const { page, stabiliser } = await ouvrirConfidentialite();
    const politique = lien(page, 'Politique de confidentialité');
    expect(politique, 'lien « Politique de confidentialité »').toBeTruthy();
    const evenement = new MouseEvent('click', { bubbles: true, cancelable: true });
    politique!.dispatchEvent(evenement);
    await stabiliser();

    expect(evenement.defaultPrevented).toBe(false);
    expect(compact(page.textContent)).not.toContain(compact(MESSAGE));
  });

  it('critère 5 : given la page Confidentialité et un appareil sans réseau, when je touche « Politique de confidentialité », then la navigation est empêchée et le message « Pas de réseau : la politique est sur leurio.app/confidentialite » s\'affiche en role="status"', async () => {
    reseau(false);
    const { page, stabiliser } = await ouvrirConfidentialite();
    const politique = lien(page, 'Politique de confidentialité');
    expect(politique, 'lien « Politique de confidentialité »').toBeTruthy();
    const evenement = new MouseEvent('click', { bubbles: true, cancelable: true });
    politique!.dispatchEvent(evenement);
    await stabiliser();

    expect(evenement.defaultPrevented).toBe(true);
    const statut = Array.from(page.querySelectorAll('[role="status"]')).find((e) => compact(e.textContent) === compact(MESSAGE));
    expect(statut, 'message hors ligne').toBeTruthy();
    expect(trouver(page, MESSAGE)).toBeTruthy();
  });

  it('critère 5 : given la page Confidentialité et un premier toucher sans réseau, when je touche à nouveau avec le réseau, then le message disparaît', async () => {
    reseau(false);
    const { page, stabiliser } = await ouvrirConfidentialite();
    const politique = lien(page, 'Politique de confidentialité');
    politique!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await stabiliser();
    expect(trouver(page, MESSAGE)).toBeTruthy();

    reseau(true);
    politique!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await stabiliser();
    expect(compact(page.textContent)).not.toContain(compact(MESSAGE));
  });
});
