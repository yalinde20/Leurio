// US 299 : les spots sur une carte sobre, sur les émulateurs (PLAN §3, §4, §6, §7).
// Maquette validée : docs/maquettes/us-299-les-spots-sur-une-carte-sobre.html.
// Contrat du DOM : voir src/app/features/spots/spots.page.carte-sobre.spec.ts (`h1` « Mes spots », `.leaflet-marker-icon[title]` avec
// `.nom`, `.point` ou `svg.reticule` (avec `.centre`), `[aria-label="Spot choisi"]`, boutons « Pêcher ici » et « Ma sortie »,
// bouton « Ajouter » d'`aria-label` « Ajouter un spot », retour « Conseil »). Le filtre de couleur des tuiles est posé sur
// `.leaflet-tile-pane` : clair = tuiles désaturées (`grayscale(…)`), sombre = le filtre inversé (`invert(…)`).
// Aucun service réel : les tuiles OpenStreetMap et tout hôte non local sont coupés, Hub'Eau répond par un faux relevé, Open-Meteo
// par une prévision fabriquée ici. Le moment est fixé au 20 juin 2026 à 12 h (Paris) : la 1re catégorie est ouverte.
import { test, expect, type Locator, type Page } from '@playwright/test';
import { lireThemes } from './tokens';
import { attendreFirebase, estLocal } from './firebase-helpers';
import { onboardingTermine } from './onboarding-helpers';
import { dock } from './dock-helpers';

test.use({
  viewport: { width: 390, height: 844 },
  geolocation: { latitude: 47.47, longitude: -0.55 },
  permissions: ['geolocation'],
});
test.beforeEach(async ({ page }) => onboardingTermine(page));

const JUIN = new Date('2026-06-20T10:00:00Z');
const FEVRIER = new Date('2026-02-15T11:00:00Z');
const HEURE_MS = 3_600_000;

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};

interface FenetreFirebase {
  leurioFirebase: {
    auth: { currentUser: { uid: string } | null };
    db: unknown;
    sdk: { firestore: { doc: (...a: unknown[]) => unknown; setDoc: (...a: unknown[]) => Promise<void>; waitForPendingWrites: (db: unknown) => Promise<void> } };
  };
}

// Bien espacés : à l'échelle qui cadre les trois, les zones tactiles de 48 px ne se recouvrent pas.
const SPOTS = {
  gue: { nom: 'Gué de la Sarthe', lat: 47.95, lng: -0.2, categorie: 1, milieu: 'riviere', departement: '72', prive: true },
  lac: { nom: 'Lac de Maine', lat: 47.1, lng: -0.1, categorie: 2, milieu: 'lac', departement: '49', prive: true },
  pont: { nom: 'Pont de Cé', lat: 47.43, lng: -0.52, categorie: 2, milieu: 'riviere', departement: '49', prive: true },
};

function reponseOpenMeteo(url: URL, maintenant: Date) {
  const heures = Array.from({ length: 193 }, (_, i) => new Date(maintenant.getTime() + (i - 96) * HEURE_MS));
  const gmt = (h: Date) => h.toISOString().slice(0, 13) + ':00';
  if (url.searchParams.has('current')) return { current: { temperature_2m: 8, cloud_cover: 60, wind_speed_10m: 9, pressure_msl: 1014 } };
  return {
    hourly: {
      time: heures.map(gmt),
      temperature_2m: heures.map(() => 8),
      cloud_cover: heures.map(() => 60),
      wind_speed_10m: heures.map(() => 9),
      pressure_msl: heures.map((_, i) => 1000 + (i % 30)),
    },
  };
}

/** Écrit des spots dans `users/{uid}/spots` du compte anonyme de l'app, puis ouvre Spots depuis le dock du Conseil. */
async function ouvrirSpots(page: Page, spots: Record<string, unknown>, maintenant = JUIN, tuilesDemandees: string[] = []): Promise<void> {
  await page.clock.setFixedTime(maintenant);
  await page.route(
    (url) => !estLocal(url.toString()),
    (route) => {
      const url = new URL(route.request().url());
      if (url.hostname === 'hubeau.eaufrance.fr' && url.pathname.includes('/temperature/chronique')) {
        return route.fulfill({
          json: {
            data: [
              {
                code_station: '04101000',
                libelle_station: 'La Maine à Angers',
                longitude: -0.5,
                latitude: 47.5,
                date_mesure_temp: maintenant.toISOString().slice(0, 10),
                heure_mesure_temp: '06:00:00',
                resultat: 11.5,
              },
            ],
          },
        });
      }
      if (url.hostname === 'api.open-meteo.com') return route.fulfill({ json: reponseOpenMeteo(url, maintenant) });
      tuilesDemandees.push(url.toString());
      return route.abort();
    },
  );
  await page.goto('/');
  await attendreFirebase(page);
  await expect
    .poll(() => page.evaluate(() => (window as unknown as FenetreFirebase).leurioFirebase.auth.currentUser?.uid ?? null), { timeout: 20_000 })
    .not.toBeNull();
  await page.evaluate(async (docs) => {
    const f = (window as unknown as FenetreFirebase).leurioFirebase;
    const { doc, setDoc, waitForPendingWrites } = f.sdk.firestore;
    const uid = f.auth.currentUser?.uid;
    if (!uid) throw new Error('compte anonyme absent');
    for (const [id, data] of Object.entries(docs)) await setDoc(doc(f.db, 'users', uid, 'spots', id), data);
    await waitForPendingWrites(f.db);
  }, spots);
  await expect(dock(page)).toBeVisible();
  await dock(page).getByRole('link', { name: 'Spots', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Mes spots', exact: true, level: 1 })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Carte des spots' })).toBeVisible();
}

const carte = (page: Page) => page.getByRole('region', { name: 'Carte des spots' });
const marqueur = (page: Page, nom: string) => page.locator(`.leaflet-marker-icon[title="${nom}"]`);
const panneau = (page: Page) => page.locator('[aria-label="Spot choisi"]');
const retour = (page: Page) => page.getByRole('button', { name: /^(Retour à )?Conseil$/ }).or(page.getByRole('link', { name: /^(Retour à )?Conseil$/ }));
const pecherIci = (page: Page) => panneau(page).getByRole('button', { name: 'Pêcher ici', exact: true }).or(panneau(page).getByRole('link', { name: 'Pêcher ici', exact: true }));
const maSortie = (page: Page) => panneau(page).getByRole('button', { name: /^Ma sortie$|^Préparation…$/ });

/** On touche le point d'un spot (la zone de 48 px à gauche du nom). */
async function choisir(page: Page, nom: string): Promise<void> {
  await marqueur(page, nom).click({ position: { x: 24, y: 24 } });
  await expect(panneau(page)).toBeVisible();
  await expect(panneau(page).getByRole('heading', { name: nom, exact: true })).toBeVisible();
}

const style = (cible: Locator, prop: string) => cible.first().evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);
const boite = async (cible: Locator) => {
  const b = await cible.first().boundingBox();
  if (!b) throw new Error('élément sans boîte (non affiché)');
  return b;
};

test("critère 1 : given trois spots enregistrés, when on ouvre Spots, then chaque spot est un point sur la carte avec son nom, le titre indique « 3 spots privés » et la carte occupe l'écran au-dessus du panneau", async ({ page }) => {
  const externes: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('openstreetmap.org')) externes.push(r.url());
  });
  await ouvrirSpots(page, SPOTS);

  await expect(page.getByRole('heading', { name: 'Mes spots', exact: true })).toHaveCount(1);
  await expect(page.getByText('3 spots privés', { exact: true })).toBeVisible();
  await expect(page.locator('.leaflet-marker-icon')).toHaveCount(3);
  for (const nom of ['Gué de la Sarthe', 'Lac de Maine', 'Pont de Cé']) {
    await expect(marqueur(page, nom).locator('.nom')).toHaveText(nom);
    await expect(marqueur(page, nom).locator('.nom')).toBeVisible();
    await expect(marqueur(page, nom).locator('.point')).toBeVisible();
    await expect(marqueur(page, nom).locator('.reticule')).toHaveCount(0);
  }
  // La liste « Mes spots » a disparu ; on choisit en touchant la carte.
  await expect(page.locator('ul li button')).toHaveCount(0);
  await expect(page.getByText('Touche un spot sur la carte pour le choisir.')).toBeVisible();
  await expect(panneau(page)).toHaveCount(0);
  // Les tuiles restent celles d'OpenStreetMap, avec leur mention.
  await expect(page.locator('.leaflet-control-attribution')).toContainText('© contributeurs OpenStreetMap');
  await expect(page.locator('.leaflet-control-attribution')).toBeVisible();
  await expect.poll(() => externes.length).toBeGreaterThan(0);
  expect(externes.every((u) => /^https:\/\/([abc]\.)?tile\.openstreetmap\.org\//.test(u))).toBe(true);
  // Pas de dock ; la carte prend la hauteur disponible, le panneau est sous elle et entier dans l'écran.
  await expect(dock(page)).toBeHidden();
  const c = await boite(carte(page));
  const p = await boite(page.getByText('Touche un spot sur la carte pour le choisir.'));
  expect(c.height).toBeGreaterThanOrEqual(300);
  expect(c.y + c.height).toBeLessThanOrEqual(p.y + 1);
  expect(p.y + p.height).toBeLessThanOrEqual(844);
});

test('critère 1 : given les points non choisis, when on les mesure, then le point fait 16 px, le nom est en capitales et la zone tactile fait au moins 48 px', async ({ page }) => {
  await ouvrirSpots(page, SPOTS);

  const point = await boite(marqueur(page, 'Pont de Cé').locator('.point'));
  expect(Math.round(point.width)).toBe(16);
  expect(Math.round(point.height)).toBe(16);
  expect(await style(marqueur(page, 'Pont de Cé').locator('.nom'), 'text-transform')).toBe('uppercase');
  for (const nom of ['Gué de la Sarthe', 'Lac de Maine', 'Pont de Cé']) {
    const m = await boite(marqueur(page, nom));
    expect(m.width, `largeur de la zone de « ${nom} »`).toBeGreaterThanOrEqual(48);
    expect(m.height, `hauteur de la zone de « ${nom} »`).toBeGreaterThanOrEqual(48);
  }
});

for (const theme of ['clair', 'sombre'] as const) {
  test(`critère 2 et 5 : given la carte en thème ${theme}, when on touche « Pont de Cé », then le réticule (couleur d'action), les points, les tuiles et le panneau prennent les couleurs du thème`, async ({ page }) => {
    const t = lireThemes()[theme];
    await page.emulateMedia({ colorScheme: theme === 'clair' ? 'light' : 'dark' });
    await ouvrirSpots(page, SPOTS);

    // Les tuiles : un filtre de couleur (désaturé en clair, inversé en sombre) et le fond de carte du thème.
    const filtre = await style(page.locator('.leaflet-tile-pane'), 'filter');
    if (theme === 'clair') {
      expect(filtre).toContain('grayscale');
      expect(filtre).not.toContain('invert');
    } else expect(filtre).toContain('invert');
    expect(await style(page.locator('.leaflet-container').first(), 'background-color')).toBe(rgb(t['--lr-carte-terre']));
    expect(await style(page.locator('.leaflet-control-attribution'), 'background-color')).toBe(rgb(t['--lr-surface']));
    expect(await style(page.locator('.leaflet-control-zoom a'), 'background-color')).toBe(rgb(t['--lr-surface']));

    // Un point non choisi : surface et trait du thème ; son nom sur une pastille de surface.
    const lac = marqueur(page, 'Lac de Maine');
    expect(await style(lac.locator('.point'), 'background-color')).toBe(rgb(t['--lr-surface']));
    expect(await style(lac.locator('.point'), 'border-top-color')).toBe(rgb(t['--lr-trait']));
    expect(await style(lac.locator('.nom'), 'background-color')).toBe(rgb(t['--lr-surface']));
    expect(await style(lac.locator('.nom'), 'color')).toBe(rgb(t['--lr-texte']));

    await choisir(page, 'Pont de Cé');

    // Le réticule : cercle, repères et centre plein dans la couleur d'action ; 48 px ; les autres restent des points.
    const reticule = marqueur(page, 'Pont de Cé').locator('svg.reticule');
    await expect(reticule).toBeVisible();
    expect(await style(reticule.locator('circle:not(.centre)').first(), 'stroke')).toBe(rgb(t['--lr-primaire']));
    expect(await style(reticule.locator('.centre'), 'fill')).toBe(rgb(t['--lr-primaire']));
    const b = await boite(reticule);
    expect(Math.round(b.width)).toBe(48);
    expect(Math.round(b.height)).toBe(48);
    await expect(marqueur(page, 'Pont de Cé').locator('.point')).toHaveCount(0);
    await expect(marqueur(page, 'Lac de Maine').locator('.point')).toBeVisible();
    await expect(marqueur(page, 'Pont de Cé')).toHaveAttribute('aria-current', 'true');

    // Le panneau du bas : nom, eau, catégorie, statut, mention, lien, boutons.
    const p = panneau(page);
    await expect(p.getByRole('heading', { name: 'Pont de Cé', exact: true })).toBeVisible();
    await expect(p).toContainText(/11,5\s*°C/);
    await expect(p).toContainText("Station Hub'Eau La Maine à Angers");
    await expect(p).toContainText('2e catégorie · Rivière · Maine-et-Loire (49)');
    await expect(p).toContainText('Pêche ouverte');
    await expect(p).toContainText("À vérifier dans l'arrêté de ton département");
    await expect(p.getByRole('link', { name: 'Site de la fédération' })).toHaveAttribute('href', /^https:\/\//);
    expect(await style(p, 'background-color')).toBe(rgb(t['--lr-surface']));
    expect(await style(p.getByRole('heading', { name: 'Pont de Cé', exact: true }), 'color')).toBe(rgb(t['--lr-texte']));
    expect(await style(p.getByText('Pêche ouverte', { exact: true }), 'color')).toBe(rgb(t['--lr-ok']));
    expect(await style(p.getByRole('link', { name: 'Site de la fédération' }), 'color')).toBe(rgb(t['--lr-primaire']));
    expect(await style(pecherIci(page), 'background-color')).toBe(rgb(t['--lr-primaire']));
    expect(await style(pecherIci(page), 'color')).toBe(rgb(t['--lr-sur-primaire']));
    expect(await style(maSortie(page), 'color')).toBe(rgb(t['--lr-primaire']));
    expect(await style(maSortie(page), 'border-top-color')).toBe(rgb(t['--lr-primaire']));
    // Le panneau est sous la carte et entier dans l'écran.
    const cp = await boite(carte(page));
    const pp = await boite(p);
    expect(cp.y + cp.height).toBeLessThanOrEqual(pp.y + 1);
    expect(pp.y + pp.height).toBeLessThanOrEqual(844);
  });
}

test('critère 5 : given un spot choisi en thème clair, when le téléphone passe en mode sombre, then le réticule, le panneau et les tuiles suivent sans recharger', async ({ page }) => {
  const { clair, sombre } = lireThemes();
  await page.emulateMedia({ colorScheme: 'light' });
  await ouvrirSpots(page, SPOTS);
  await choisir(page, 'Pont de Cé');
  const reticule = marqueur(page, 'Pont de Cé').locator('svg.reticule .centre');
  await expect.poll(() => style(reticule, 'fill')).toBe(rgb(clair['--lr-primaire']));
  await expect.poll(() => style(panneau(page), 'background-color')).toBe(rgb(clair['--lr-surface']));
  expect(await style(page.locator('.leaflet-tile-pane'), 'filter')).not.toContain('invert');

  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(() => style(reticule, 'fill')).toBe(rgb(sombre['--lr-primaire']));
  await expect.poll(() => style(panneau(page), 'background-color')).toBe(rgb(sombre['--lr-surface']));
  await expect.poll(() => style(page.locator('.leaflet-tile-pane'), 'filter')).toContain('invert');
});

for (const theme of ['clair', 'sombre'] as const) {
  test(`critère 2 et 5 : given un spot de 1re catégorie fermé en thème ${theme}, when on le touche, then le panneau montre le bandeau « Fermé » et la réouverture dans la couleur de danger du thème`, async ({ page }) => {
    const t = lireThemes()[theme];
    await page.emulateMedia({ colorScheme: theme === 'clair' ? 'light' : 'dark' });
    await ouvrirSpots(page, SPOTS, FEVRIER);
    await choisir(page, 'Gué de la Sarthe');

    const bandeau = panneau(page).locator('[role="note"]');
    await expect(bandeau).toContainText('Fermé : la 1re catégorie est hors saison');
    await expect(bandeau).toContainText('Réouverture le samedi 14 mars 2026');
    await expect(bandeau).toContainText("À vérifier dans l'arrêté de ton département");
    await expect(panneau(page)).not.toContainText('Pêche ouverte');
    expect(await style(bandeau, 'border-top-color')).toBe(rgb(t['--lr-danger']));
    expect(await style(bandeau.getByText('Fermé : la 1re catégorie est hors saison'), 'color')).toBe(rgb(t['--lr-danger']));
    await expect(pecherIci(page)).toBeVisible();
    await expect(maSortie(page)).toBeVisible();
  });
}

test('critère 5 : given la carte et son panneau, when on mesure les contrôles, then les zooms, le retour, « Ajouter », le lien de la fédération et les deux boutons font au moins 48 px', async ({ page }) => {
  await ouvrirSpots(page, SPOTS);
  await choisir(page, 'Pont de Cé');

  const cibles: [string, Locator][] = [
    ['zoom avant', page.locator('.leaflet-control-zoom-in')],
    ['zoom arrière', page.locator('.leaflet-control-zoom-out')],
    ['retour', retour(page)],
    ['Ajouter', page.getByRole('button', { name: 'Ajouter un spot', exact: true })],
    ['Site de la fédération', panneau(page).getByRole('link', { name: 'Site de la fédération' })],
    ['Pêcher ici', pecherIci(page)],
    ['Ma sortie', maSortie(page)],
  ];
  for (const [nom, cible] of cibles) {
    const b = await boite(cible);
    expect(b.height, `hauteur de « ${nom} »`).toBeGreaterThanOrEqual(48);
    expect(b.width, `largeur de « ${nom} »`).toBeGreaterThanOrEqual(48);
  }
  await expect(page.getByRole('button', { name: 'Ajouter un spot', exact: true })).toContainText('Ajouter');
});

test('critère 3 : given le panneau du spot « Pont de Cé », when on touche « Pêcher ici », then l\'écran Conseil s\'ouvre avec ce spot comme lieu', async ({ page }) => {
  await ouvrirSpots(page, SPOTS);
  await choisir(page, 'Pont de Cé');

  await pecherIci(page).click();

  await expect(page).toHaveURL(/\/conseil$/);
  await expect(page.getByRole('button', { name: /^Lieu/ })).toContainText('Pont de Cé');
  await expect(dock(page)).toBeVisible();
});

test('critère 4 : given le panneau du spot « Pont de Cé », when on touche « Ma sortie », then « Préparer ma sortie » démarre pour ce spot et « Sortie prête » s\'affiche sous les boutons', async ({ page }) => {
  const requetesMeteo: URL[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.hostname === 'api.open-meteo.com') requetesMeteo.push(u);
  });
  await ouvrirSpots(page, SPOTS);
  await choisir(page, 'Pont de Cé');
  const avant = requetesMeteo.length;

  await maSortie(page).click();

  await expect(panneau(page).getByRole('status').filter({ hasText: /^Sortie prête : conditions jusqu'au \d\d\/\d\d à \d+ h/ })).toBeVisible();
  const previsions = requetesMeteo.slice(avant).filter((u) => u.searchParams.has('hourly'));
  expect(previsions.length).toBeGreaterThan(0);
  expect(Number(previsions[0].searchParams.get('latitude'))).toBeCloseTo(47.43, 1);
  expect(Number(previsions[0].searchParams.get('longitude'))).toBeCloseTo(-0.52, 1);
  await expect(page).toHaveURL(/\/spots$/);
  // Le message disparaît quand on choisit un autre spot.
  await choisir(page, 'Lac de Maine');
  await expect(panneau(page).getByRole('status').filter({ hasText: 'Sortie prête' })).toHaveCount(0);
});

test('critère 2 : given le téléphone en mode avion, when on touche « Pont de Cé », then la carte dit « Hors ligne : carte incomplète » et la température de l\'eau est « Inconnue »', async ({ page }) => {
  await ouvrirSpots(page, SPOTS);
  await page.context().setOffline(true);
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);

  await choisir(page, 'Pont de Cé');

  await expect(page.getByRole('status').filter({ hasText: 'Hors ligne : carte incomplète' })).toBeVisible();
  await expect(panneau(page)).toContainText('Inconnue');
  await expect(panneau(page)).toContainText('2e catégorie · Rivière · Maine-et-Loire (49)');
  await expect(pecherIci(page)).toBeVisible();
});

test('critère 1 : given aucun spot, when on ouvre Spots, then le panneau dit « Aucun spot pour l\'instant » avec « Ajouter un spot » et le bouton « Ajouter » du haut est masqué', async ({ page }) => {
  await ouvrirSpots(page, {});

  await expect(page.locator('[aria-label="Aucun spot"]')).toContainText("Aucun spot pour l'instant");
  await expect(page.getByRole('button', { name: 'Ajouter un spot', exact: true })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Ajouter un spot', exact: true })).toContainText('Ajouter un spot');
  await expect(page.locator('.leaflet-marker-icon')).toHaveCount(0);
  await page.getByRole('button', { name: 'Ajouter un spot', exact: true }).click();
  await expect(page.locator('[role="dialog"]')).toBeVisible();
});
