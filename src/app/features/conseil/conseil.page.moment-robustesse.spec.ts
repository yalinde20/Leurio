/*
 * US 82, puis US 296 : robustesse du choix du moment. Réglette inactive sans position, résultat tardif ignoré. La feuille « Moment »
 * (dialogue, focus, Échap) a disparu avec la réglette : son accessibilité (slider focalisable, valeur annoncée, flèches) est testée
 * dans conseil.page.reglette.spec.ts. Maintenant = lundi 9 novembre 2026, 14 h à Paris.
 */
import { TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { AstroService } from '../../core/data/astro.service';
import { CatalogService } from '../../core/data/catalog.service';
import { ConditionsService, ReleveActuel } from '../../core/data/conditions.service';
import { MoteurService } from '../../core/data/moteur.service';
import { PositionService, ResultatPosition } from '../../core/data/position.service';
import { Conditions } from '../../core/engine/conditions';
import { ConseilPage } from './conseil.page';
import { SOURCE_TACKLE_BOX } from '../../core/data/tackle-box.service';
import { choisirMoment, momentAffiche, reglette, temperatureAffichee } from './conseil.page.aides';

const ANGERS: ResultatPosition = {
  disponible: true,
  source: 'gps',
  latitude: 47.47,
  longitude: -0.55,
  precisionM: 10,
  departement: '49',
};
const MAINTENANT = new Date('2026-11-09T13:00:00Z');

const releveAvecEau = (tempEau: number): ReleveActuel => ({
  conditions: {
    tempEau,
    sourceTempEau: 'capteur',
    debitTendance: 'normal',
    pressionTendance48h: 0,
    nuages: 10,
    vent: 5,
    moment: 'jour',
    saison: 'automne',
    categorie: null,
    departement: '49',
    niveau: 'debutant',
  } as Conditions,
  pressionHpa: 1012,
  moinsPrecis: false,
});

const compact = (t: string | null | undefined) => (t ?? '').replace(/[\s\u00a0\u202f]/g, '');

async function afficher(position: Promise<ResultatPosition> | ResultatPosition, releve: (moment: Date) => Promise<ReleveActuel>) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(MAINTENANT);
  await TestBed.configureTestingModule({
    imports: [ConseilPage],
    providers: [
      provideIonicAngular(),
      { provide: SOURCE_TACKLE_BOX, useValue: { uid: async () => null, ecouter: () => () => undefined } },
      { provide: PositionService, useValue: { positionGps: () => Promise.resolve(position) } },
      {
        provide: CatalogService,
        useValue: {
          federation: async () => undefined,
          typesDeLeurres: async () => [],
          animations: async () => [],
          couleurs: async () => [],
        },
      },
      { provide: ConditionsService, useValue: { releve: ({ moment }: { moment: Date }) => releve(moment) } },
      {
        provide: AstroService,
        useValue: {
          soleil: () => ({ lever: new Date('2026-11-09T06:32:00Z'), coucher: new Date('2026-11-09T17:01:00Z') }),
          lune: () => ({ phase: 'Premier croissant', fractionEclairee: 0.3 }),
        },
      },
      { provide: MoteurService, useValue: { conseiller: async () => ({ conseils: [], explications: [] }) } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(ConseilPage);
  const stabiliser = async () => {
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
  };
  fixture.detectChanges();
  return { page: fixture.nativeElement as HTMLElement, stabiliser };
}

const piste = (page: HTMLElement) => reglette(page).querySelector<HTMLElement>('[role="slider"]')!;
const boutonsDeJour = (page: HTMLElement) => [...reglette(page).querySelectorAll<HTMLButtonElement>('.jours button')];

afterEach(() => vi.useRealTimers());

describe('ConseilPage : moment du conseil, robustesse (US 82, réglette de l\'US 296)', () => {
  it('given la position pas encore connue, when je regarde la réglette, then elle est inactive puis active une fois la position connue', async () => {
    let donner!: (p: ResultatPosition) => void;
    const env = await afficher(new Promise<ResultatPosition>((r) => (donner = r)), async () => releveAvecEau(11.5));
    await env.stabiliser();
    expect(piste(env.page).getAttribute('aria-disabled')).toBe('true');
    expect(boutonsDeJour(env.page).every((b) => b.disabled)).toBe(true);

    donner(ANGERS);
    await env.stabiliser();
    expect(piste(env.page).getAttribute('aria-disabled')).toBeNull();
    expect(boutonsDeJour(env.page).every((b) => !b.disabled)).toBe(true);
  });

  it('given « position introuvable », when je regarde la réglette, then elle reste inactive', async () => {
    const env = await afficher({ disponible: false } as ResultatPosition, async () => releveAvecEau(11.5));
    await env.stabiliser();
    expect(compact(env.page.textContent)).toContain(compact('Position introuvable'));
    expect(piste(env.page).getAttribute('aria-disabled')).toBe('true');
    expect(boutonsDeJour(env.page).every((b) => b.disabled)).toBe(true);
  });

  it('given deux choix rapprochés dont le premier relevé répond après le second, when tout est résolu, then le second choix l\'emporte', async () => {
    const attentes = new Map<number, (r: ReleveActuel) => void>();
    const env = await afficher(ANGERS, (moment) =>
      moment.getTime() === MAINTENANT.getTime()
        ? Promise.resolve(releveAvecEau(11.5))
        : new Promise<ReleveActuel>((r) => attentes.set(moment.getTime(), r)),
    );
    await env.stabiliser();

    await choisirMoment(env, 'demain', 7); // relevé en attente
    await choisirMoment(env, 'demain', 8); // relevé en attente aussi
    attentes.get(new Date('2026-11-10T07:00:00Z').getTime())!(releveAvecEau(8)); // demain 8 h : le plus récent
    await env.stabiliser();
    attentes.get(new Date('2026-11-10T06:00:00Z').getTime())!(releveAvecEau(7)); // demain 7 h arrive en retard
    await env.stabiliser();

    expect(momentAffiche(env.page)).toBe(compact('Demain 8 h'));
    expect(temperatureAffichee(env.page)).toBe(compact('8 °C'));
    expect(temperatureAffichee(env.page)).not.toBe(compact('7 °C'));
  });
});
