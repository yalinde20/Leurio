/*
 * US 70 (US 333) critère 2 : la création d'une prise anonyme dans Firestore (PLAN §7).
 * CONTRAT : creerSourcePrisesAnonymesFirebase(injector) (source-prises-anonymes.ts) rend une SourcePrisesAnonymes (prises-anonymes.ts) :
 *  - envoyer(prise) crée UN document dans la collection racine `prisesAnonymes` (jamais sous users/{uid}) avec exactement les champs reçus ;
 *  - envoyer ne se résout pas à l'accusé du serveur (absent hors ligne) et un refus du serveur n'est qu'une alerte journalisée.
 * Les modules firebase/* sont remplacés par des doubles : aucun réseau.
 */
import type { Injector } from '@angular/core';
import type { SourcePrisesAnonymes } from '../data/prises-anonymes';

const { ecritures, mode } = vi.hoisted(() => ({ ecritures: [] as { chemin: string; data: unknown }[], mode: { refus: false } }));
const chemin = (...parties: unknown[]) => ({ path: parties.filter((p) => typeof p === 'string').join('/') });
const ecrire = (cible: { path: string }, data: unknown) => {
  ecritures.push({ chemin: cible.path, data });
  return mode.refus ? Promise.reject(new Error('permission-denied')) : new Promise<void>(() => undefined);
};
vi.mock('firebase/firestore', () => ({
  collection: (...a: unknown[]) => chemin(...a),
  doc: (...a: unknown[]) => chemin(...a),
  addDoc: (c: { path: string }, d: unknown) => ecrire(c, d),
  setDoc: (r: { path: string }, d: unknown) => ecrire(r, d),
}));

const DOCUMENT = { espece: 'SAN', tailleCm: 52, typeId: 'shad', conditions: { tempEau: 12, vent: 12 }, date: '2026-11-09' };

describe('creerSourcePrisesAnonymesFirebase (US 70)', () => {
  let source: SourcePrisesAnonymes;

  beforeEach(async () => {
    ecritures.length = 0;
    mode.refus = false;
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { creerSourcePrisesAnonymesFirebase } = await import('./source-prises-anonymes');
    source = creerSourcePrisesAnonymesFirebase({ get: () => ({ auth: { authStateReady: async () => undefined, currentUser: { uid: 'u1' } }, db: {} }) } as unknown as Injector);
  });

  it('critère 2 : given une prise anonyme, when elle est envoyée, then un document est créé dans la collection prisesAnonymes (pas sous users) avec exactement ses champs', async () => {
    await source.envoyer(DOCUMENT);

    expect(ecritures).toHaveLength(1);
    expect(ecritures[0].chemin.startsWith('prisesAnonymes')).toBe(true);
    expect(ecritures[0].chemin).not.toContain('users');
    expect(ecritures[0].data).toEqual(DOCUMENT);
  });

  it("critère 2 : given je n'ai pas de réseau, when j'envoie une prise anonyme, then l'envoi se termine sans attendre le serveur", async () => {
    const resultat = await Promise.race([source.envoyer(DOCUMENT).then(() => 'termine'), new Promise((r) => setTimeout(() => r('bloque'), 200))]);

    expect(resultat).toBe('termine');
  });

  it("critère 2 : given le serveur refuse l'écriture, when j'envoie une prise anonyme, then l'appelant ne voit pas d'erreur", async () => {
    mode.refus = true;

    await expect(source.envoyer(DOCUMENT)).resolves.toBeUndefined();
    await new Promise((r) => setTimeout(r, 20));
  });
});
