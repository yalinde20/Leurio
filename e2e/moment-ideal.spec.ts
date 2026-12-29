import { test, expect, type Page } from '@playwright/test';
import { attendreFirebase, estLocal } from './firebase-helpers';
import { onboardingTermine } from './onboarding-helpers';
import { ouvrirEcran } from './dock-helpers';
import { top3Affiche } from './conseil-helpers';
import { ajouterSpot, choisirSpot, modeAvion, panneauSpot } from './hors-ligne-donnees-helpers';

// US 125 : « Moment idéal » d'un spot (PLAN §3, §4). Maquette : docs/maquettes/us-125-moment-ideal.html.
// Spot créé par l'interface (émulateurs). Aucun service réel : Open-Meteo répond par une prévision fabriquée ici (ciel dégagé,
// vent 15 km/h, pression en baisse de 7 hPa en 48 h), tout autre hôte non local est coupé. Temps fixé au 24/10/2026 à 14 h 20 (Paris).

test.beforeEach(async ({ page }) => onboardingTermine(page));
test.use({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 47.47, longitude: -0.55 }, permissions: ['geolocation'], timezoneId: 'Europe/Paris' });

const MAINTENANT = new Date('2026-10-24T12:20:00Z');
const HEURE_MS = 3_600_000;

/** Prévision horaire GMT de maintenant − 192 h à maintenant + 96 h. */
function reponseOpenMeteo(url: URL) {
  const debut = Math.floor(MAINTENANT.getTime() / HEURE_MS) * HEURE_MS;
  const heures = Array.from({ length: 289 }, (_, i) => new Date(debut + (i - 192) * HEURE_MS));
  const serie = (f: (i: number) => number) => heures.map((_, i) => f(i));
  if (url.searchParams.has('current')) return { current: { temperature_2m: 14, cloud_cover: 0, wind_speed_10m: 15, pressure_msl: 1014 } };
  return {
    hourly: {
      time: heures.map((h) => h.toISOString().slice(0, 13) + ':00'),
      temperature_2m: serie(() => 14),
      cloud_cover: serie(() => 0),
      wind_speed_10m: serie(() => 15),
      pressure_msl: serie((i) => 1040 - (i * 7) / 48),
    },
  };
}

const ecran = (page: Page) => page.locator('app-moment-ideal');
const entree = (page: Page) => panneauSpot(page).getByRole('link', { name: 'Moment idéal aujourd’hui' });

test('critères 1, 4 et 7 : given un spot, when j’ouvre son moment idéal, change d’espèce puis le rouvre hors ligne, then le créneau est affiché à chaque fois', async ({ page }) => {
  await page.clock.setFixedTime(MAINTENANT);
  await page.route(
    (url) => !estLocal(url.toString()),
    (route) => {
      const url = new URL(route.request().url());
      return url.hostname === 'api.open-meteo.com' ? route.fulfill({ json: reponseOpenMeteo(url) }) : route.abort();
    },
  );
  await page.goto('/');
  await attendreFirebase(page);
  await top3Affiche(page);
  await ouvrirEcran(page, 'Spots');
  await ajouterSpot(page, 'Pont de Cé');
  await choisirSpot(page, 'Pont de Cé');

  await entree(page).click();
  await expect(ecran(page).getByRole('heading', { name: 'Moment idéal', exact: true })).toBeVisible();
  await expect(ecran(page).getByText('Meilleur créneau aujourd’hui')).toBeVisible();
  // Sans espèce choisie ni favorite : le brochet.
  await expect(ecran(page).getByRole('radio', { name: 'Brochet' })).toHaveAttribute('aria-checked', 'true');
  await expect(ecran(page).getByText(/16 h – 19 h 2\d/)).toBeVisible();

  await ecran(page).getByRole('radio', { name: 'Sandre' }).click();
  await expect(ecran(page).getByText(/17 h – 19 h 2\d/)).toBeVisible();

  await modeAvion(page, true);
  await ecran(page).getByRole('button', { name: 'Retour à Mes spots' }).or(ecran(page).getByRole('link', { name: 'Retour à Mes spots' })).click();
  await expect(ecran(page)).toHaveCount(0);
  await entree(page).click();

  await expect(ecran(page).getByText(/Hors ligne : prévisions mises à jour le 24\/10 à 14 h/)).toBeVisible();
  await expect(ecran(page).getByText('Meilleur créneau aujourd’hui')).toBeVisible();
});
