/**
 * Aides des specs de l'écran Conseil « rivière en coupe » (US 295) : ouvrir les feuilles, lire les coups.
 * Les specs gardent leurs propres doubles ; ces aides ne lisent que le DOM de la page.
 */
import type { ComponentFixture } from '@angular/core/testing';

export const compact = (texte: string | null | undefined): string => (texte ?? '').replace(/[\s\u00a0\u202f]/g, '');

/** Laisse la page finir ses lectures asynchrones et son rendu. */
export async function stabiliser(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await fixture.whenStable();
    fixture.detectChanges();
  }
}

/** Ce que les aides ont besoin d'une spec : la page et de quoi attendre son rendu. */
export interface Ecran {
  page: HTMLElement;
  stabiliser(): Promise<void>;
}

export const ecranDe = (fixture: ComponentFixture<unknown>): Ecran => ({
  page: fixture.nativeElement as HTMLElement,
  stabiliser: () => stabiliser(fixture),
});

/** La feuille ouverte (dialogue de `app-feuille-conseil`) de ce nom, ou `null`. */
export function feuille(page: HTMLElement, nom: string): HTMLElement | null {
  return [...page.querySelectorAll<HTMLElement>('app-feuille-conseil [role="dialog"]')].find((d) => d.getAttribute('aria-label') === nom) ?? null;
}

async function toucher(ecran: Ecran, cible: HTMLElement | null | undefined, nom: string): Promise<void> {
  if (!cible) throw new Error(`Aucun bouton « ${nom} »`);
  cible.click();
  await ecran.stabiliser();
}

/** Touche « 2 autres coups » et rend sa feuille. */
export async function ouvrirAutresCoups(ecran: Ecran): Promise<HTMLElement> {
  const { page } = ecran;
  await toucher(ecran, page.querySelector<HTMLElement>('#autres-coups'), '2 autres coups');
  const f = [...page.querySelectorAll<HTMLElement>('app-feuille-conseil [role="dialog"]')][0];
  if (!f) throw new Error('La feuille « 2 autres coups » ne s\'est pas ouverte');
  return f;
}

/** Touche la ligne météo et rend la feuille « Conditions ». */
export async function ouvrirConditions(ecran: Ecran): Promise<HTMLElement> {
  const { page } = ecran;
  await toucher(ecran, page.querySelector<HTMLElement>('.meteo'), 'ligne météo');
  const f = feuille(page, 'Conditions');
  if (!f) throw new Error('La feuille « Conditions » ne s\'est pas ouverte');
  return f;
}

/** Touche la ligne d'état réglementaire et rend la feuille « Réglementation ». */
export async function ouvrirReglementation(ecran: Ecran): Promise<HTMLElement> {
  const { page } = ecran;
  await toucher(ecran, page.querySelector<HTMLElement>('button.etat'), "ligne d'état");
  const f = feuille(page, 'Réglementation');
  if (!f) throw new Error('La feuille « Réglementation » ne s\'est pas ouverte');
  return f;
}

/** Les coups de la rivière : le « 01 » est le lien de la rivière, les autres sont ceux de la feuille « 2 autres coups » si elle est ouverte. */
export function liensDesCoups(page: HTMLElement): HTMLElement[] {
  return [...page.querySelectorAll<HTMLElement>('app-riviere-en-coupe a.coup')];
}

/** Le texte compact des trois coups (01, puis 02 et 03 par la feuille) ; la feuille reste ouverte. */
export async function textesDesCoups(ecran: Ecran): Promise<string[]> {
  const { page } = ecran;
  const un = liensDesCoups(page).map((l) => compact(l.textContent));
  if (un.length === 0 || !page.querySelector('#autres-coups')) return un;
  await ouvrirAutresCoups(ecran);
  return liensDesCoups(page).map((l) => compact(l.textContent));
}

/** La température de l'eau affichée en gros (texte exact de l'élément), sans les autres chiffres de l'écran. */
export const temperatureAffichee = (page: HTMLElement): string => compact(page.querySelector('.temp')?.textContent);

/* La réglette du temps (US 296) : les specs choisissent le moment comme le pêcheur, au doigt et aux boutons de jour. */

export type JourReglette = 'aujourdhui' | 'demain' | 'apres-demain';
const JOURS_REGLETTE: readonly JourReglette[] = ['aujourdhui', 'demain', 'apres-demain'];
const LIBELLE_JOUR: Record<JourReglette, string> = { aujourdhui: "Aujourd'hui", demain: 'Demain', 'apres-demain': 'Après-demain' };
/** Largeur donnée à la piste sous jsdom (qui n'a pas de mise en page) : 10 px par pas de 30 min. */
const LARGEUR_PISTE = 480;

/** La réglette de l'écran Conseil. */
export function reglette(page: HTMLElement): HTMLElement {
  const trouvee = page.querySelector<HTMLElement>('.reglette');
  if (!trouvee) throw new Error('Aucune réglette (`.reglette`) sur l\'écran Conseil');
  return trouvee;
}

/** Le libellé du moment que la réglette affiche, « Demain 7 h 30 » (texte compact). */
export const momentAffiche = (page: HTMLElement): string => compact(reglette(page).querySelector('.valeur')?.textContent);

/** Le jour que la réglette montre : 0 aujourd'hui, 1 demain, 2 après-demain. */
function jourDeLaReglette(page: HTMLElement): number {
  const libelle = momentAffiche(page);
  if (libelle.startsWith(compact('Après-demain'))) return 2;
  return libelle.startsWith(compact('Demain')) ? 1 : 0;
}

async function toucherJour(ecran: Ecran, jour: JourReglette): Promise<void> {
  const bouton = [...reglette(ecran.page).querySelectorAll<HTMLElement>('.jours button')].find((b) => compact(b.textContent) === compact(LIBELLE_JOUR[jour]));
  if (!bouton) throw new Error(`Aucun bouton de jour « ${LIBELLE_JOUR[jour]} » sur la réglette`);
  bouton.click();
  await ecran.stabiliser();
}

/** Va au jour demandé avec les boutons de jour de la réglette (un bouton par jour traversé). */
export async function allerAuJour(ecran: Ecran, jour: JourReglette): Promise<void> {
  const cible = JOURS_REGLETTE.indexOf(jour);
  for (let courant = jourDeLaReglette(ecran.page); courant !== cible; courant = jourDeLaReglette(ecran.page)) {
    await toucherJour(ecran, JOURS_REGLETTE[courant + Math.sign(cible - courant)]);
  }
}

/** Revient sur « Maintenant » : le bouton « Aujourd'hui » depuis un autre jour, la touche « Début » depuis aujourd'hui. */
export async function revenirMaintenant(ecran: Ecran): Promise<void> {
  if (jourDeLaReglette(ecran.page) > 0) {
    await allerAuJour(ecran, 'aujourdhui');
    return;
  }
  const piste = reglette(ecran.page).querySelector<HTMLElement>('[role="slider"]')!;
  piste.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
  await ecran.stabiliser();
}

function evenementPointeur(type: 'pointerdown' | 'pointermove' | 'pointerup', x: number): Event {
  const options = { bubbles: true, cancelable: true, clientX: x, clientY: 24, button: 0, buttons: type === 'pointerup' ? 0 : 1 };
  const e = typeof PointerEvent === 'function' ? new PointerEvent(type, { ...options, pointerId: 1, isPrimary: true }) : new MouseEvent(type, options);
  if (!('pointerId' in e)) Object.defineProperty(e, 'pointerId', { value: 1 });
  return e;
}

/**
 * Pose le curseur sur « heure h minute » du jour demandé, comme au doigt : les boutons de jour, puis un glissement relâché sur l'heure.
 * Le conseil est recalculé au relâchement.
 */
export async function choisirMoment(ecran: Ecran, jour: JourReglette, heure: number, minute = 0): Promise<void> {
  await allerAuJour(ecran, jour);
  const piste = reglette(ecran.page).querySelector<HTMLElement>('[role="slider"]')!;
  piste.getBoundingClientRect = () => ({ left: 0, top: 0, right: LARGEUR_PISTE, bottom: 48, width: LARGEUR_PISTE, height: 48, x: 0, y: 0, toJSON: () => ({}) });
  piste.setPointerCapture = () => undefined;
  const x = ((heure * 60 + minute) / 1440) * LARGEUR_PISTE;
  // Le doigt sort du seuil de glissement (un tremblement de quelques pixels ne déplace pas le curseur), puis revient sur l'heure.
  piste.dispatchEvent(evenementPointeur('pointerdown', x));
  piste.dispatchEvent(evenementPointeur('pointermove', x + 8));
  piste.dispatchEvent(evenementPointeur('pointermove', x));
  piste.dispatchEvent(evenementPointeur('pointerup', x));
  await ecran.stabiliser();
}
