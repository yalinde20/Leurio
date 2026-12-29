// US 124 : voir les vidéos des animations d'un leurre de ma boîte, sur les émulateurs (PLAN §3, §4, §7, §9 bis).
// Maquette validée : docs/maquettes/us-124-videos-animations-leurre.html. Contrat du DOM : voir
// src/app/features/boite/boite.page.fiche-leurre.spec.ts. Contenu réel. Aucune plateforme réelle : YouTube reçoit une page vide
// (ou est coupé pour simuler la panne), tout autre hôte non local est coupé.
import { test, expect, type Locator, type Page } from '@playwright/test';
import { EMULATEURS, PROJET, attendreFirebase, estLocal } from './firebase-helpers';
import { onboardingTermine } from './onboarding-helpers';
import { ouvrirEcran, titreVisible } from './dock-helpers';

/* eslint-disable @typescript-eslint/no-explicit-any */

test.use({ viewport: { width: 390, height: 844 } });

const YOUTUBE = /^https:\/\/www\.youtube-nocookie\.com\//;

test.beforeEach(async ({ page }) => {
  await onboardingTermine(page);
  await page.route((url) => !estLocal(url.toString()), (route) => route.abort());
  await page.route(YOUTUBE, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>faux lecteur</title>' }));
});

/** Écrit un leurre directement sur l'émulateur (jeton « owner ») : la boîte ouverte le reçoit aussitôt. */
async function ecrireLeurre(uid: string, typeId: string, createdAt: number): Promise<void> {
  const r = await fetch(`http://127.0.0.1:${EMULATEURS.firestore}/v1/projects/${PROJET}/databases/(default)/documents/users/${uid}/tackleBox`, {
    method: 'POST',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fields: {
        typeId: { stringValue: typeId },
        tailleCm: { integerValue: '7' },
        poidsG: { integerValue: '10' },
        couleur: { stringValue: 'gardon' },
        marque: { stringValue: 'Sakura' },
        createdAt: { integerValue: String(createdAt) },
      },
    }),
  });
  expect(r.status).toBe(200);
}

/** Ouvre la boîte avec ces leurres (le premier de la liste est le premier affiché). */
async function ouvrirBoite(page: Page, types: string[] = ['shad', 'popper']): Promise<void> {
  await page.goto('/');
  await attendreFirebase(page);
  const lireUid = () => page.evaluate(() => ((window as any).leurioFirebase.auth.currentUser?.uid ?? null) as string | null);
  await expect.poll(lireUid, { timeout: 20_000 }).not.toBeNull();
  const uid = (await lireUid())!;
  for (const [i, type] of types.entries()) await ecrireLeurre(uid, type, 1_000_000 - i);
  await ouvrirEcran(page, 'Boîte');
  await expect(titreVisible(page)).toHaveText('Ma boîte');
  await expect(page.locator('button.tuile')).toHaveCount(types.length);
}

const fiche = (page: Page) => page.locator('app-fiche-leurre');
const tuile = (page: Page, nom: string) => page.locator('button.tuile').filter({ hasText: nom }).first();
const animation = (page: Page, nom: string) => fiche(page).locator('article.anim').filter({ has: page.getByRole('heading', { name: nom, exact: true }) });
const lire = (page: Page, nom: string) => fiche(page).getByRole('button', { name: `Lire la vidéo : ${nom}`, exact: true });
const retour = (page: Page) => fiche(page).getByRole('button', { name: 'Retour à ma boîte', exact: true });

async function ouvrirFiche(page: Page, nom = 'Shad'): Promise<void> {
  await tuile(page, nom).click();
  await expect(fiche(page).getByRole('heading', { level: 1, name: nom, exact: true })).toBeVisible();
}

async function accepterEtLire(page: Page, nom: string): Promise<void> {
  await lire(page, nom).click();
  await animation(page, nom).getByRole('button', { name: 'Charger la vidéo', exact: true }).click();
  await expect(animation(page, nom).locator('iframe')).toHaveCount(1);
}

async function zoneTactile(cible: Locator, nom: string): Promise<void> {
  await cible.scrollIntoViewIfNeeded();
  const boite = await cible.boundingBox();
  expect(boite, `${nom} visible`).not.toBeNull();
  expect(boite!.width, `largeur de ${nom}`).toBeGreaterThanOrEqual(48);
  expect(boite!.height, `hauteur de ${nom}`).toBeGreaterThanOrEqual(48);
}

test('critère 1 : given un shad et un popper dans ma boîte, when je touche leur tuile, then je vois les animations de ce type et seulement les siennes, avec leur vidéo', async ({ page }) => {
  await ouvrirBoite(page);
  await ouvrirFiche(page);

  await expect(fiche(page).locator('article.anim h2')).toHaveText(['Linéaire', 'Tirée-relâchée', 'Verticale']);
  await expect(page.locator('[role="dialog"]')).toHaveCount(0);
  for (const nom of ['Linéaire', 'Tirée-relâchée', 'Verticale']) await expect(lire(page, nom)).toBeVisible();
  // L'aperçu est un décor : ni repères ni légendes de la trajectoire.
  await expect(fiche(page).locator('.apercu path').first()).toBeAttached();
  for (const element of await fiche(page).locator('.apercu [data-role="repere"], .apercu text').all()) await expect(element).toBeHidden();
  await expect(page.locator('iframe')).toHaveCount(0);

  await retour(page).click();
  await ouvrirFiche(page, 'Popper');
  await expect(fiche(page).locator('article.anim h2')).toHaveText(['Stop and go', 'Twitching']);
});

test('critère 2 : given une fiche avec vidéo, when je la lance et j\'accepte YouTube, then elle se lit dans la fiche, sans plein écran automatique', async ({ page }) => {
  await ouvrirBoite(page);
  await ouvrirFiche(page);
  await accepterEtLire(page, 'Linéaire');

  const lecteur = animation(page, 'Linéaire').locator('iframe');
  await expect(lecteur).toBeVisible();
  const url = new URL((await lecteur.getAttribute('src'))!);
  expect(url.host).toBe('www.youtube-nocookie.com');
  expect(url.searchParams.get('autoplay')).toBe('1');
  expect(url.searchParams.get('playsinline')).toBe('1');
  expect(url.searchParams.get('controls')).not.toBe('0');
  expect(await page.evaluate(() => document.fullscreenElement === null)).toBe(true);
  await expect(animation(page, 'Linéaire').locator('p.credit')).toContainText('La Pêche et les poissons');
});

test('critère 3 : given une vidéo en lecture, when j\'en lance une autre puis je quitte la fiche, then la première s\'arrête, puis la seconde', async ({ page }) => {
  await ouvrirBoite(page);
  await ouvrirFiche(page);
  await accepterEtLire(page, 'Linéaire');

  await lire(page, 'Verticale').click();

  await expect(page.locator('iframe')).toHaveCount(1);
  await expect(animation(page, 'Verticale').locator('iframe')).toHaveCount(1);
  await expect(lire(page, 'Linéaire')).toBeVisible();

  await retour(page).click();
  await expect(fiche(page)).toHaveCount(0);
  await expect(page.locator('iframe')).toHaveCount(0);
});

test('critère 5 : given le réseau coupé et aucune vidéo sur l\'appareil, when j\'ouvre la fiche, then noms et explications restent lisibles avec « Vidéo indisponible hors ligne »', async ({ page, context }) => {
  await ouvrirBoite(page);
  // Une première ouverture en ligne charge le contenu (en production, le service worker l'a déjà).
  await ouvrirFiche(page);
  await expect(fiche(page).locator('article.anim')).toHaveCount(3);
  await retour(page).click();

  await context.setOffline(true);
  await ouvrirFiche(page);

  await expect(fiche(page).getByText('Vidéo indisponible hors ligne')).toHaveCount(3);
  await expect(fiche(page).locator('article.anim h2')).toHaveText(['Linéaire', 'Tirée-relâchée', 'Verticale']);
  await expect(animation(page, 'Linéaire').locator('p.geste')).toBeVisible();
  await expect(fiche(page).locator('button.apercu, iframe, video')).toHaveCount(0);

  await context.setOffline(false);
  await expect(lire(page, 'Linéaire')).toBeVisible();
});

test('critère 6 : given en ligne et YouTube injoignable, when je lance une vidéo, then un message et « Réessayer » s\'affichent, le reste de la fiche reste utilisable, et « Réessayer » relance', async ({ page }) => {
  await ouvrirBoite(page);
  await ouvrirFiche(page);
  await page.route(YOUTUBE, (route) => route.abort());

  await lire(page, 'Linéaire').click();
  await animation(page, 'Linéaire').getByRole('button', { name: 'Charger la vidéo', exact: true }).click();

  const panne = animation(page, 'Linéaire').getByRole('alert');
  await expect(panne).toContainText('La vidéo ne se charge pas.');
  await expect(animation(page, 'Linéaire').locator('iframe')).toHaveCount(0);
  await expect(lire(page, 'Verticale')).toBeVisible();
  await expect(fiche(page).getByRole('button', { name: 'Modifier', exact: true })).toBeEnabled();
  await zoneTactile(panne.getByRole('button', { name: 'Réessayer', exact: true }), '« Réessayer »');

  await page.route(YOUTUBE, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>faux lecteur</title>' }));
  await panne.getByRole('button', { name: 'Réessayer', exact: true }).click();
  await expect(animation(page, 'Linéaire').locator('iframe')).toHaveCount(1);
  await expect(fiche(page).getByRole('alert')).toHaveCount(0);
});

test('critère 7 : given la boîte filtrée et défilée, when j\'ouvre une fiche puis je reviens (bouton, puis historique), then le filtre et la position sont les mêmes', async ({ page }) => {
  test.setTimeout(90_000);
  await ouvrirBoite(page, [...Array<string>(21).fill('shad'), 'popper', 'popper', 'popper']);
  await page.getByRole('radio', { name: 'Souples', exact: true }).click();
  await expect(page.locator('button.tuile')).toHaveCount(21);

  const contenu = page.locator('ion-content').filter({ has: page.locator('.grille') });
  const position = () => contenu.evaluate(async (el: any) => Math.round((await el.getScrollElement()).scrollTop));
  await contenu.evaluate((el: any) => el.scrollToPoint(0, 400, 0));
  await expect.poll(position).toBeGreaterThan(200);
  const avant = await position();
  // Une tuile entièrement visible : la toucher ne fait pas défiler la boîte.
  const visible = page.locator('button.tuile').nth(12);
  await expect(visible).toBeInViewport({ ratio: 1 });

  for (const revenir of [() => retour(page).click(), () => page.goBack()]) {
    await visible.click();
    await expect(fiche(page)).toBeVisible();
    await revenir();
    await expect(fiche(page)).toHaveCount(0);
    await expect(page.getByRole('radio', { name: 'Souples', exact: true })).toHaveAttribute('aria-checked', 'true');
    expect(await position()).toBe(avant);
    await expect(visible).toBeFocused();
  }
});

test('cibles tactiles : given un téléphone de 390 px, when je mesure la fiche et la question de consentement, then chaque zone fait au moins 48 × 48 px', async ({ page }) => {
  await ouvrirBoite(page);
  await ouvrirFiche(page);

  await zoneTactile(retour(page), '« Ma boîte »');
  await zoneTactile(fiche(page).getByRole('button', { name: 'Modifier', exact: true }), '« Modifier »');
  await zoneTactile(lire(page, 'Linéaire'), '« Lire la vidéo »');
  await lire(page, 'Linéaire').click();
  await zoneTactile(animation(page, 'Linéaire').getByRole('button', { name: 'Charger la vidéo', exact: true }), '« Charger la vidéo »');
  await zoneTactile(animation(page, 'Linéaire').getByRole('button', { name: 'Non merci', exact: true }), '« Non merci »');
  await animation(page, 'Linéaire').getByRole('button', { name: 'Non merci', exact: true }).click();
  await zoneTactile(fiche(page).getByRole('link', { name: /Consentements/ }), 'lien « Compte › Consentements »');
});
