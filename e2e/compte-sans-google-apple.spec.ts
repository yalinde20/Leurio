// Retrait des boutons « Continuer avec Apple » et « Continuer avec Google » de l'écran Compte (demande du propriétaire).
// « Se connecter » ne déplie plus que « Continuer avec l’e-mail ».
import { test, expect, type Page } from '@playwright/test';
import { onboardingTermine } from './onboarding-helpers';
import { ouvrirEcran } from './dock-helpers';
import { estLocal } from './firebase-helpers';

test.use({ viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ page }) => {
  await onboardingTermine(page);
  await page.route((url) => !estLocal(url.toString()), (route) => route.abort());
});

async function ouvrirCompte(page: Page): Promise<void> {
  await page.goto('/');
  await ouvrirEcran(page, 'Compte');
  await expect(page.locator('ion-toolbar ion-title:visible')).toHaveText('Compte');
}

test('given un compte anonyme, when je touche « Se connecter », then seul « Continuer avec l’e-mail » est proposé, sans Apple ni Google', async ({ page }) => {
  await ouvrirCompte(page);
  const contenu = page.locator('ion-content:visible');
  const carte = contenu.locator('section.carte');

  await expect(carte).toContainText('Lie-le à ton e-mail pour garder ta boîte et tes spots si tu changes de téléphone.');
  await carte.getByRole('button', { name: 'Se connecter', exact: true }).click();

  await expect(carte.getByRole('button', { name: /Continuer avec/ })).toHaveCount(1);
  await expect(carte.getByRole('button', { name: 'Continuer avec l’e-mail' })).toBeVisible();
  await expect(contenu.getByText(/Apple|Google/)).toHaveCount(0);

  await carte.getByRole('button', { name: 'Continuer avec l’e-mail' }).click();
  await expect(carte.getByLabel('E-mail')).toBeVisible();
  await expect(carte.getByLabel('Mot de passe')).toBeVisible();
});
