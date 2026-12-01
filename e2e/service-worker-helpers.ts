import { expect, type Page } from '@playwright/test';

/**
 * Attend que le service worker ait mis en cache TOUS les fichiers du groupe « app » de ngsw.json (dont le chunk de chaque écran).
 * Il met index.html en cache d'abord puis préchauffe le reste : passer hors ligne dès qu'index.html est là laissait parfois
 * le chunk d'un écran jamais visité (« Spots », « Boîte »…) absent, et ce écran ne s'affichait pas hors ligne.
 */
export async function attendreCacheDeLApp(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const manifeste = await (await fetch('/ngsw.json', { cache: 'no-store' })).json();
          const attendus: string[] = manifeste.assetGroups.find((g: { name: string }) => g.name === 'app').urls;
          const gardes = new Set<string>();
          for (const nom of await caches.keys()) {
            for (const r of await (await caches.open(nom)).keys()) gardes.add(new URL(r.url).pathname);
          }
          return attendus.filter((u) => !gardes.has(u));
        }),
      { timeout: 60_000 },
    )
    .toEqual([]);
}
