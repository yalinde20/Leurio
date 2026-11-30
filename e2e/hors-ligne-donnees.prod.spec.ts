// US 16 : la boîte et les spots restent accessibles hors ligne, même après avoir fermé et rouvert l'app (PLAN §4, §10 phase 5, §11).
// Build de production (service worker) servi sur le port 4300, Firestore sur l'émulateur ; fermer l'app = fermer la page,
// la rouvrir = ouvrir une nouvelle page du même contexte (le cache IndexedDB de Firestore est conservé).
import { test, expect } from '@playwright/test';
import { onboardingTermine } from './onboarding-helpers';
import { ecranConseil } from './conseil-helpers';
import {
  ajouterLeurre, ajouterSpot, attendreCompte, bloquerLeReseauExterne, leurresSurEmulateur, tuileLeurre, phraseEnAttente, pointSpot, pointEnAttente, panneauSpot, choisirSpot, PHRASE_SPOT_EN_ATTENTE, modeAvion, ouvrirUneFoisEnLigne,
  onglet, ouvrirOnglet, spotsSurEmulateur, titreVisible,
} from './hors-ligne-donnees-helpers';

test.use({ viewport: { width: 390, height: 844 } });

test.beforeEach(async ({ page, context }) => {
  await onboardingTermine(page);
  await bloquerLeReseauExterne(context);
});

test('critère 1 : given la boîte et les spots chargés une fois avec du réseau, when l\'utilisateur ouvre « Boîte » puis « Spots » en mode avion, même après avoir fermé et rouvert l\'app, then ses leurres et ses spots s\'affichent', async ({ page, context }) => {
  test.setTimeout(120_000);
  await ouvrirUneFoisEnLigne(page);
  const uid = await attendreCompte(page);
  await ouvrirOnglet(page, 'Boîte');
  await ajouterLeurre(page, 'gardon');
  await ouvrirOnglet(page, 'Spots');
  await ajouterSpot(page, 'Pont de Cé');
  await expect.poll(async () => (await leurresSurEmulateur(uid)).length + (await spotsSurEmulateur(uid)).length, { timeout: 20_000 }).toBe(2);
  // La boîte et les spots ont été chargés avec du réseau ; on revient sur « Conseil » avant de fermer l'app.
  await onglet(page, 'Conseil');

  await page.close();
  await context.setOffline(true);
  const rouverte = await context.newPage();
  await rouverte.goto('/');
  await ecranConseil(rouverte);

  await ouvrirOnglet(rouverte, 'Boîte');
  await expect(tuileLeurre(rouverte)).toHaveCount(1);
  await ouvrirOnglet(rouverte, 'Spots');
  await expect(pointSpot(rouverte, 'Pont de Cé')).toHaveCount(1);
});

test('critère 2 : given l\'appareil en mode avion, when l\'utilisateur ajoute un spot puis ferme et rouvre l\'app, then le spot s\'affiche toujours et au retour du réseau il est enregistré sur son compte', async ({ page, context }) => {
  test.setTimeout(120_000);
  await ouvrirUneFoisEnLigne(page);
  const uid = await attendreCompte(page);
  await ouvrirOnglet(page, 'Spots');

  await modeAvion(page, true);
  await ajouterSpot(page, 'Mode avion');
  await expect(pointEnAttente(page, 'Mode avion')).toHaveCount(1);
  await choisirSpot(page, 'Mode avion');
  await expect(panneauSpot(page)).toContainText(PHRASE_SPOT_EN_ATTENTE);
  await page.close();

  const rouverte = await context.newPage();
  await rouverte.goto('/');
  await ouvrirOnglet(rouverte, 'Spots');
  await expect(pointEnAttente(rouverte, 'Mode avion')).toHaveCount(1);
  await choisirSpot(rouverte, 'Mode avion');
  await expect(panneauSpot(rouverte)).toContainText(PHRASE_SPOT_EN_ATTENTE);
  expect(await spotsSurEmulateur(uid)).toHaveLength(0);

  await modeAvion(rouverte, false);
  await expect.poll(async () => (await spotsSurEmulateur(uid)).length, { timeout: 30_000 }).toBe(1);
  await expect(panneauSpot(rouverte)).not.toContainText('Pas encore synchronisé');
});

test('critère 3 : given l\'appareil en mode avion, when l\'utilisateur ajoute un leurre puis ferme et rouvre l\'app, then le leurre s\'affiche toujours et au retour du réseau il est enregistré sur son compte', async ({ page, context }) => {
  test.setTimeout(120_000);
  await ouvrirUneFoisEnLigne(page);
  const uid = await attendreCompte(page);
  await ouvrirOnglet(page, 'Boîte');

  await modeAvion(page, true);
  await ajouterLeurre(page, 'perche');
  await expect(tuileLeurre(page)).toHaveClass(/\bsync\b/);
  await expect(phraseEnAttente(page)).toBeVisible();
  await page.close();

  const rouverte = await context.newPage();
  await rouverte.goto('/');
  await ouvrirOnglet(rouverte, 'Boîte');
  await expect(tuileLeurre(rouverte)).toHaveClass(/\bsync\b/);
  await expect(phraseEnAttente(rouverte)).toBeVisible();

  await modeAvion(rouverte, false);
  await expect.poll(async () => (await leurresSurEmulateur(uid)).length, { timeout: 30_000 }).toBe(1);
  await expect(tuileLeurre(rouverte)).not.toHaveClass(/\bsync\b/);
});
