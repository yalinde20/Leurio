import { test, expect, type Page } from '@playwright/test';
import { attendreFirebase, estLocal } from './firebase-helpers';
import { onboardingTermine } from './onboarding-helpers';
import { ouvrirEcran } from './dock-helpers';
import { top3Affiche } from './conseil-helpers';
import { ajouterSpot, choisirSpot, modeAvion, panneauSpot } from './hors-ligne-donnees-helpers';

// US 126 : comparer les prochains jours (PLAN §3, §4). Maquette : docs/maquettes/us-126-prochains-jours.html.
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

const moment = (page: Page) => page.locator('app-moment-ideal');
const liste = (page: Page) => page.locator('app-prochains-jours');

test('critères 1, 2, 3 et 6 : given un spot, when j’ouvre les prochains jours, un jour, puis la liste hors ligne, then les trois jours, le meilleur et le détail sont affichés', async ({ page }) => {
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

  await panneauSpot(page).getByRole('link', { name: 'Moment idéal aujourd’hui' }).click();
  await moment(page).getByRole('radio', { name: 'Sandre' }).click();
  await moment(page).getByRole('link', { name: 'Prochains jours' }).click();

  await expect(liste(page).getByRole('heading', { name: 'Prochains jours', exact: true })).toBeVisible();
  await expect(liste(page).getByRole('radio', { name: 'Sandre' })).toHaveAttribute('aria-checked', 'true');
  const jours = liste(page).getByRole('listitem');
  await expect(jours).toHaveCount(3);
  await expect(jours.nth(0)).toContainText('Aujourd’hui · sam. 24 octobre');
  await expect(jours.nth(1)).toContainText('Demain · dim. 25 octobre');
  await expect(jours.nth(2)).toContainText('Lun. 26 octobre');
  await expect(liste(page).getByText('Meilleur jour')).toHaveCount(1);

  // Cible tactile de la carte (PLAN §3).
  const boite = await jours.nth(1).getByRole('link').boundingBox();
  expect(boite!.height).toBeGreaterThanOrEqual(48);

  await jours.nth(1).getByRole('link').click();
  await expect(moment(page).getByText('Meilleur créneau demain')).toBeVisible();
  await expect(moment(page).getByRole('heading', { name: 'Pourquoi ce créneau' })).toBeVisible();
  await expect(moment(page).getByRole('heading', { name: 'Les heures de la journée' })).toBeVisible();

  const retour = (nom: string) => page.getByRole('button', { name: nom }).or(page.getByRole('link', { name: nom }));
  await retour('Retour à Prochains jours').click();
  await expect(jours).toHaveCount(3);
  await retour('Retour à Moment idéal').click();
  await modeAvion(page, true);
  await moment(page).getByRole('link', { name: 'Prochains jours' }).click();

  await expect(liste(page).getByText(/Hors ligne : prévisions mises à jour le 24\/10 à 14 h/)).toBeVisible();
  await expect(jours).toHaveCount(3);
});
