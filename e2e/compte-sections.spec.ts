// US 300 : Compte et paramètres dans le nouveau style (PLAN §3, §4). Maquette validée : docs/maquettes/us-300-compte-et-parametres.html.
// Contenu réel ; tout service externe est coupé. Les couleurs attendues viennent de src/theme/tokens.scss (e2e/tokens.ts).
// Contrat : lignes = `.ligne` (a ou button) ; section = `h2` ; carte du haut = `section.carte`.
import { test, expect, type Page } from '@playwright/test';
import { lireThemes } from './tokens';
import { onboardingTermine } from './onboarding-helpers';
import { ouvrirEcran } from './dock-helpers';
import { estLocal } from './firebase-helpers';

test.use({ viewport: { width: 390, height: 844 } });

const CARTE_DE_PECHE = /^https:\/\/www\.cartedepeche\.fr\/?$/;

test.beforeEach(async ({ page }) => {
  await onboardingTermine(page);
  await page.route((url) => !estLocal(url.toString()), (route) => route.abort());
});

async function ouvrirCompte(page: Page): Promise<void> {
  await page.goto('/');
  await ouvrirEcran(page, 'Compte');
  await expect(page.locator('ion-toolbar ion-title:visible')).toHaveText('Compte');
}

const rgb = (hex: string): string => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};

test("critère 1 : given un compte anonyme, when j'ouvre Compte depuis l'avatar, then le haut de l'écran dit « Compte anonyme » et propose « Se connecter »", async ({ page }) => {
  await ouvrirCompte(page);
  const carte = page.locator('ion-content:visible section.carte');

  await expect(carte).toBeVisible();
  await expect(carte).toContainText('Compte anonyme');
  await expect(carte.getByRole('button', { name: 'Se connecter', exact: true })).toBeVisible();
  await expect(carte.getByRole('button', { name: /Continuer avec/ })).toHaveCount(0);

  await carte.getByRole('button', { name: 'Se connecter', exact: true }).click();
  for (const choix of ['Continuer avec Apple', 'Continuer avec Google', 'Continuer avec l’e-mail']) {
    await expect(carte.getByRole('button', { name: choix })).toBeVisible();
  }
});

test('critère 2 : given l’écran Compte, when je le parcours, then il montre dans cet ordre Ma pêche, Réglages, Informations et Mes données avec leurs lignes', async ({ page }) => {
  await ouvrirCompte(page);
  const elements = page.locator('ion-content:visible').locator('h2, .ligne');
  const textes = (await elements.allInnerTexts()).map((t) => t.split('\n')[0].trim());

  expect(textes).toEqual([
    'Ma pêche',
    'Carnet de prises',
    'Réglages',
    'Préférences',
    'Thème',
    'Informations',
    'À propos et sources',
    'Confidentialité et consentements',
    'Carte de pêche',
    'Mes données',
    'Exporter mes données',
    'Supprimer mon compte',
  ].map((t) => (['Ma pêche', 'Réglages', 'Informations', 'Mes données'].includes(t) ? expect.stringMatching(new RegExp(`^${t}$`, 'i')) : t)));
  await expect(page.getByText('Réglementation', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Politique de confidentialité')).toHaveCount(0);
});

test('critère 2 : given l’écran Compte, when je touche « Confidentialité et consentements », then la page Confidentialité montre en haut les consentements puis le lien leurio.app', async ({ page }) => {
  await ouvrirCompte(page);
  await page.locator('.ligne', { hasText: 'Confidentialité et consentements' }).click();

  await expect(page.locator('ion-toolbar ion-title:visible')).toHaveText('Confidentialité');
  await expect(page).toHaveURL(/\/compte\/confidentialite$/);
  await expect(page.getByLabel('Mesure d’audience (Analytics)')).toBeVisible();
  await expect(page.getByLabel('Lecteurs vidéo tiers')).toBeVisible();
  await expect(page.getByRole('link', { name: /leurio\.app/ })).toHaveAttribute('href', /^https:\/\/leurio\.app\/confidentialite\/?$/);
});

for (const schema of ['light', 'dark'] as const) {
  test(`critère 3 : given l’écran Compte en thème ${schema === 'light' ? 'clair' : 'sombre'}, when je regarde « Supprimer mon compte », then la ligne est dans la couleur de danger du thème`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: schema });
    await ouvrirCompte(page);
    const themes = lireThemes();
    const danger = rgb((schema === 'light' ? themes.clair : themes.sombre)['--lr-danger']);

    const ligne = page.locator('.ligne', { hasText: 'Supprimer mon compte' });
    await expect(ligne).toBeVisible();
    await expect(ligne).toHaveCSS('color', danger);
    await expect(page.locator('.ligne', { hasText: 'Exporter mes données' })).not.toHaveCSS('color', danger);
  });
}

test("critère 4 : given l'écran Compte, when je touche « Carte de pêche », then le site https://www.cartedepeche.fr s'ouvre dans un nouvel onglet", async ({ page, context }) => {
  const demandes: string[] = [];
  await context.route(
    (url) => !estLocal(url.toString()),
    (route) => {
      demandes.push(route.request().url());
      return route.abort();
    },
  );
  await ouvrirCompte(page);
  const ligne = page.locator('a.ligne', { hasText: 'Carte de pêche' });
  await expect(ligne).toHaveAttribute('href', CARTE_DE_PECHE);
  await expect(ligne).toHaveAttribute('target', '_blank');
  await expect(ligne).toHaveAttribute('rel', /noopener/);

  const [popup] = await Promise.all([context.waitForEvent('page'), ligne.click()]);
  await expect.poll(() => demandes.find((u) => CARTE_DE_PECHE.test(u)) ?? popup.url()).toMatch(CARTE_DE_PECHE);
});

test('critère 5 : given un téléphone de 390 px, when je mesure chaque ligne, then sa zone tactile fait au moins 48 px de haut', async ({ page }) => {
  await ouvrirCompte(page);
  const lignes = page.locator('ion-content:visible .ligne');

  expect(await lignes.count()).toBe(8);
  for (const ligne of await lignes.all()) {
    await ligne.scrollIntoViewIfNeeded();
    const boite = await ligne.boundingBox();
    expect(boite, await ligne.innerText()).not.toBeNull();
    expect(boite!.height, (await ligne.innerText()).split('\n')[0]).toBeGreaterThanOrEqual(48);
    expect(boite!.width).toBeGreaterThan(300);
  }
});
