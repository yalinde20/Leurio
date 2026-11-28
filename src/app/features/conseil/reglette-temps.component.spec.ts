/*
 * US 296 : la réglette du temps seule, sans l'écran Conseil. Les critères sont dans conseil.page.reglette.spec.ts ; ici, les cas de
 * bord du composant (curseur saisi sans bouger, geste annulé, réglette inactive, heures inconnues, bornes).
 * Maintenant = lundi 9 novembre 2026, 14 h 20 à Paris (13:20Z, UTC+1).
 */
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HeuresLegales } from '../../core/regulation/legal-hours';
import { compact } from './conseil.page.aides';
import { RegletteTempsComponent } from './reglette-temps.component';

const MAINTENANT = new Date('2026-11-09T13:20:00Z');
const HEURES: HeuresLegales = { debut: new Date('2026-11-09T06:02:00Z'), fin: new Date('2026-11-09T17:31:00Z') }; // 7 h 02 – 18 h 31
const LARGEUR = 480; // 10 px par pas de 30 min
const px = (heures: number): number => (heures / 24) * LARGEUR;

interface Env {
  fixture: ComponentFixture<RegletteTempsComponent>;
  hote: HTMLElement;
  piste: HTMLElement;
  choisis: (Date | null)[];
  jours: string[];
}

function afficher(entrees: { moment?: Date | null; maintenant?: Date; heures?: HeuresLegales | null; actif?: boolean } = {}): Env {
  const fixture = TestBed.createComponent(RegletteTempsComponent);
  fixture.componentRef.setInput('maintenant', entrees.maintenant ?? MAINTENANT);
  fixture.componentRef.setInput('moment', entrees.moment ?? null);
  fixture.componentRef.setInput('heures', entrees.heures === undefined ? HEURES : entrees.heures);
  fixture.componentRef.setInput('actif', entrees.actif ?? true);
  const choisis: (Date | null)[] = [];
  const jours: string[] = [];
  fixture.componentInstance.choisi.subscribe((m) => choisis.push(m));
  fixture.componentInstance.jourChoisi.subscribe((j) => jours.push(j));
  fixture.detectChanges();
  const hote = fixture.nativeElement as HTMLElement;
  const piste = hote.querySelector<HTMLElement>('[role="slider"]')!;
  piste.getBoundingClientRect = () => ({ left: 0, top: 0, right: LARGEUR, bottom: 48, width: LARGEUR, height: 48, x: 0, y: 0, toJSON: () => ({}) });
  piste.setPointerCapture = () => undefined;
  return { fixture, hote, piste, choisis, jours };
}

function pointeur(env: Env, type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel', x: number): void {
  const options = { bubbles: true, cancelable: true, clientX: x, button: 0 };
  const e = typeof PointerEvent === 'function' ? new PointerEvent(type, { ...options, pointerId: 1 }) : new MouseEvent(type, options);
  if (!('pointerId' in e)) Object.defineProperty(e, 'pointerId', { value: 1 });
  env.piste.dispatchEvent(e);
  env.fixture.detectChanges();
}

const touche = (env: Env, key: string): void => {
  env.piste.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  env.fixture.detectChanges();
};
const libelle = (env: Env): string => compact(env.piste.getAttribute('aria-valuetext'));
const boutons = (env: Env): string[] => [...env.hote.querySelectorAll('.jours button')].map((b) => compact(b.textContent));

describe('RegletteTempsComponent (US 296)', () => {
  it('given « Maintenant », when je saisis le curseur et le relâche sans bouger, then le moment ne change pas', () => {
    const env = afficher();

    pointeur(env, 'pointerdown', px(14.34));
    pointeur(env, 'pointerup', px(14.34));

    expect(env.choisis).toEqual([]);
    expect(libelle(env)).toBe(compact('Maintenant 14 h 20'));
  });

  it('given la piste, when je la touche loin du curseur et relâche, then le curseur y va (18 h 30)', () => {
    const env = afficher();

    pointeur(env, 'pointerdown', px(18.5));
    expect(libelle(env)).toBe(compact('Ce soir 18 h 30'));
    pointeur(env, 'pointerup', px(18.5));

    expect(env.choisis.map((m) => m?.toISOString())).toEqual(['2026-11-09T17:30:00.000Z']);
  });

  it('given un glissement, when le geste est annulé, then le libellé revient au moment du conseil sans rien choisir', () => {
    const env = afficher();
    pointeur(env, 'pointerdown', px(14.34));
    pointeur(env, 'pointermove', px(20));
    expect(libelle(env)).toBe(compact('Ce soir 20 h'));

    pointeur(env, 'pointercancel', px(20));

    expect(libelle(env)).toBe(compact('Maintenant 14 h 20'));
    expect(env.choisis).toEqual([]);
  });

  it('given un doigt qui bouge sans avoir été posé, when il passe sur la piste, then rien ne bouge', () => {
    const env = afficher();

    pointeur(env, 'pointermove', px(20));

    expect(libelle(env)).toBe(compact('Maintenant 14 h 20'));
  });

  it('given une réglette inactive (lieu inconnu), when je touche la piste, les flèches ou un jour, then rien n\'est choisi', () => {
    const env = afficher({ actif: false });
    expect(env.piste.getAttribute('aria-disabled')).toBe('true');
    expect(env.piste.getAttribute('tabindex')).toBe('-1');

    pointeur(env, 'pointerdown', px(18.5));
    pointeur(env, 'pointerup', px(18.5));
    touche(env, 'ArrowRight');
    env.hote.querySelector<HTMLButtonElement>('.jours button')!.click();

    expect(env.choisis).toEqual([]);
    expect(env.jours).toEqual([]);
    expect(env.hote.querySelector<HTMLButtonElement>('.jours button')!.disabled).toBe(true);
  });

  it('given des heures légales inconnues, when je regarde la réglette, then ni bande ni repères ne sont dessinés', () => {
    const env = afficher({ heures: null });

    expect(env.hote.querySelector('.legal')).toBeNull();
    expect(env.hote.querySelector('.reperes')).toBeNull();
    expect(env.piste).not.toBeNull();
  });

  it('given les flèches haut et bas, when je les presse, then elles règlent le moment comme droite et gauche', () => {
    const env = afficher();

    touche(env, 'ArrowUp');
    expect(env.choisis.at(-1)?.toISOString()).toBe('2026-11-09T13:30:00.000Z');
    env.fixture.componentRef.setInput('moment', env.choisis.at(-1));
    env.fixture.detectChanges();
    touche(env, 'ArrowDown');

    expect(env.choisis.at(-1)).toBeNull();
  });

  it('given une autre touche, when je la presse, then rien ne change', () => {
    const env = afficher();

    touche(env, 'a');

    expect(env.choisis).toEqual([]);
  });

  it('given les trois jours, when je regarde les boutons de jour, then chacun montre ses voisins', () => {
    const aujourdhui = afficher();
    expect(boutons(aujourdhui)).toEqual([compact('Demain')]);

    const demain = afficher({ moment: new Date('2026-11-10T07:00:00Z') });
    expect(boutons(demain)).toEqual([compact("Aujourd'hui"), compact('Après-demain')]);

    const apresDemain = afficher({ moment: new Date('2026-11-11T07:00:00Z') });
    expect(boutons(apresDemain)).toEqual([compact('Demain')]);
  });

  it('given le bouton « Demain », when je le touche, then le jour choisi est rendu au parent', () => {
    const env = afficher();

    env.hote.querySelector<HTMLButtonElement>('.jours button')!.click();

    expect(env.jours).toEqual(['demain']);
  });

  it('given après-demain, when je règle le curseur jusqu\'au bout, then il s\'arrête à 14 h (Maintenant + 48 h)', () => {
    const env = afficher({ moment: new Date('2026-11-11T12:30:00Z') }); // 13 h 30
    touche(env, 'ArrowRight');
    expect(env.choisis.at(-1)?.toISOString()).toBe('2026-11-11T13:00:00.000Z'); // 14 h

    env.fixture.componentRef.setInput('moment', env.choisis.at(-1));
    env.fixture.detectChanges();
    touche(env, 'ArrowRight');

    expect(env.choisis).toHaveLength(1);
    expect(env.piste.getAttribute('aria-valuemax')).toBe(String(14 * 60));
  });

  it('given 23 h 45, when je regarde aujourd\'hui, then aucun pas n\'est à venir et la flèche droite ne choisit rien', () => {
    const env = afficher({ maintenant: new Date('2026-11-09T22:45:00Z') });

    touche(env, 'ArrowRight');

    expect(env.choisis).toEqual([]);
    expect(Number(env.piste.getAttribute('aria-valuemax'))).toBeGreaterThanOrEqual(Number(env.piste.getAttribute('aria-valuemin')));
  });

  it('given demain, when je regarde la réglette, then les bornes vont de 0 h à 23 h 30 et il n\'y a ni passé ni trait « maintenant »', () => {
    const env = afficher({ moment: new Date('2026-11-10T07:00:00Z') });

    expect(env.piste.getAttribute('aria-valuemin')).toBe('0');
    expect(env.piste.getAttribute('aria-valuemax')).toBe(String(23 * 60 + 30));
    expect(env.hote.querySelector('.passe')).toBeNull();
    expect(env.hote.querySelector('.maint')).toBeNull();
  });
});
