// US 298 : la boîte en tuiles, avec les coups conseillés repérés, sur les émulateurs (PLAN §3, §7).
// Maquette validée : docs/maquettes/us-298-la-boite-en-tuiles.html.
// Contrat du DOM : voir src/app/features/boite/boite.page.tuiles.spec.ts (titre `h1` « Ma boîte », `button.tuile` avec `.nom`, `.fam` et
// `.rang`, filtres `[role="radiogroup"][aria-label="Famille"] [role="radio"]`, bouton « Ajouter un leurre », ligne « Kit de départ · … »).
// Aucun service réel : position simulée, Hub'Eau répond par un faux relevé, Open-Meteo et tout hôte non local sont coupés.
// Le moment est fixé au 9 novembre 2026 à 13 h (Paris), dans les heures légales d'Angers.
import { test, expect, type Locator, type Page } from '@playwright/test';
import { attendreFirebase, estLocal } from './firebase-helpers';
import { onboardingTermine } from './onboarding-helpers';
import { dock } from './dock-helpers';
import { conseilAffiche, coupUn } from './conseil-helpers';

test.use({
  viewport: { width: 390, height: 844 },
  geolocation: { latitude: 47.47, longitude: -0.55 },
  permissions: ['geolocation'],
});

test.beforeEach(async ({ page }) => onboardingTermine(page));

const MAINTENANT = new Date('2026-11-09T12:00:00Z');

async function ouvrirConseil(page: Page): Promise<void> {
  await page.clock.setFixedTime(MAINTENANT);
  await page.route(
    (url) => !estLocal(url.toString()),
    (route) => {
      if (route.request().url().startsWith('https://hubeau.eaufrance.fr/') && route.request().url().includes('/temperature/chronique')) {
        return route.fulfill({
          json: {
            data: [
              {
                code_station: '04101000',
                libelle_station: 'La Maine à Angers',
                longitude: -0.5,
                latitude: 47.5,
                date_mesure_temp: MAINTENANT.toISOString().slice(0, 10),
                heure_mesure_temp: '06:00:00',
                resultat: 11.5,
              },
            ],
          },
        });
      }
      return route.abort();
    },
  );
  await page.goto('/');
  await attendreFirebase(page);
  // Le compte anonyme est créé par l'app (US 90) : on attend son uid pour que la boîte soit lisible.
  await expect
    .poll(
      () =>
        page.evaluate(
          () => (window as unknown as { leurioFirebase: { auth: { currentUser?: { uid: string } | null } } }).leurioFirebase.auth.currentUser?.uid ?? null,
        ),
      { timeout: 20_000 },
    )
    .not.toBeNull();
  await conseilAffiche(page);
}

/** Le type du coup 01 : son nom, avant l'animation (« Shad · tirée-relâchée »). */
const nomDuType = async (page: Page): Promise<string> => (((await coupUn(page).locator('.nom').textContent()) ?? '').split('·')[0] ?? '').trim();

/** Ouvre l'onglet Boîte depuis le dock de l'écran Conseil. */
async function ouvrirLaBoite(page: Page): Promise<void> {
  await dock(page).getByRole('link', { name: 'Boîte', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ma boîte', exact: true })).toBeVisible();
}

const formulaire = (page: Page) => page.locator('[role="dialog"]');
const tuiles = (page: Page) => page.locator('button.tuile');
const filtres = (page: Page) => page.getByRole('radiogroup', { name: 'Famille' }).getByRole('radio');

/** Ajoute un leurre du type donné (10 cm, 12 g, perche) depuis l'écran Boîte. */
async function ajouterUnLeurre(page: Page, nomType: string): Promise<void> {
  await page.getByRole('button', { name: 'Ajouter un leurre', exact: true }).click();
  const f = formulaire(page);
  await f.getByLabel('Type').selectOption({ label: nomType });
  await f.getByLabel('Taille (cm)').fill('10');
  await f.getByLabel('Poids (g)').fill('12');
  await f.getByLabel('Couleur').fill('perche');
  await f.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(f).toHaveCount(0);
  await expect(tuiles(page).filter({ hasText: nomType })).toHaveCount(1);
}

async function zoneTactile(cible: Locator, nom: string): Promise<void> {
  const boite = await cible.boundingBox();
  expect(boite, `${nom} visible`).not.toBeNull();
  expect(boite!.width, `largeur de ${nom}`).toBeGreaterThanOrEqual(48);
  expect(boite!.height, `hauteur de ${nom}`).toBeGreaterThanOrEqual(48);
}

test("critère 2 : given le coup 01 du moment est dans ma boîte, when j'ouvre la boîte, then sa tuile porte « 01 » (le même top 3 que l'écran Conseil)", async ({ page }) => {
  await ouvrirConseil(page);
  const type = await nomDuType(page);
  await ouvrirLaBoite(page);
  await expect(tuiles(page)).toHaveCount(0);

  await ajouterUnLeurre(page, type);

  const tuile = tuiles(page).filter({ hasText: type });
  await expect(tuile.locator('.rang')).toHaveText('01');
  await expect(page.getByText('01 02 03 : conseillés en ce moment.')).toBeVisible();
});

test('critère 6 : given un téléphone de 390 px, when je mesure les filtres, les tuiles et le bouton « Ajouter », then chaque zone tactile fait au moins 48 × 48 px', async ({ page }) => {
  await ouvrirConseil(page);
  await ouvrirLaBoite(page);
  await ajouterUnLeurre(page, 'Shad');
  await ajouterUnLeurre(page, 'Popper');
  await ajouterUnLeurre(page, 'Crankbait');

  // Les filtres défilent à l'horizontale : on fait défiler chaque filtre dans la vue avant de le mesurer.
  const nombreDeFiltres = await filtres(page).count();
  expect(nombreDeFiltres).toBeGreaterThanOrEqual(2);
  for (let i = 0; i < nombreDeFiltres; i++) {
    const filtre = filtres(page).nth(i);
    await filtre.scrollIntoViewIfNeeded();
    await zoneTactile(filtre, `filtre n°${i + 1}`);
  }
  await expect(tuiles(page)).toHaveCount(3);
  for (let i = 0; i < 3; i++) await zoneTactile(tuiles(page).nth(i), `tuile n°${i + 1}`);
  await zoneTactile(page.getByRole('button', { name: 'Ajouter un leurre', exact: true }), 'bouton « Ajouter »');
  await zoneTactile(page.getByRole('link', { name: /^Kit de départ/ }).or(page.getByRole('button', { name: /^Kit de départ ·/ })), 'ligne Kit');
  // La grille a 3 tuiles par ligne : elles sont alignées sur la même ligne.
  const hauts = await Promise.all([0, 1, 2].map(async (i) => (await tuiles(page).nth(i).boundingBox())?.y));
  expect(new Set(hauts).size).toBe(1);
});

test('critère 3 : given ma boîte avec un Shad et un Popper, when je touche le filtre « Souples », then seule la tuile du Shad reste et le filtre est marqué actif', async ({ page }) => {
  await ouvrirConseil(page);
  await ouvrirLaBoite(page);
  await ajouterUnLeurre(page, 'Shad');
  await ajouterUnLeurre(page, 'Popper');
  await expect(tuiles(page)).toHaveCount(2);

  await page.getByRole('radio', { name: 'Souples', exact: true }).click();

  await expect(tuiles(page)).toHaveCount(1);
  await expect(tuiles(page).first()).toContainText('Shad');
  await expect(page.getByRole('radio', { name: 'Souples', exact: true })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('radio', { name: 'Toutes', exact: true })).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByText('2 leurres', { exact: true })).toBeVisible();
});
