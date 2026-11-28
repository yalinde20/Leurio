/*
 * US 295 : « Maintenant » avance avec l'horloge. L'état réglementaire est recalculé chaque minute, à la reprise de l'app
 * (visibilitychange) et au retour du détail ; franchir la fin des heures légales remplace les coups par l'avertissement.
 * Heures légales du double AstroService : 7 h 02 – 18 h 31 à Paris (6 h 02 – 17 h 31 UTC).
 */
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { AstroService, LuneDuMoment, SoleilDuJour } from '../../core/data/astro.service';
import { Animation, CatalogService, Couleur, TypeLeurre } from '../../core/data/catalog.service';
import { ConditionsService, ReleveActuel } from '../../core/data/conditions.service';
import { MoteurService } from '../../core/data/moteur.service';
import { PositionService, ResultatPosition } from '../../core/data/position.service';
import { SOURCE_TACKLE_BOX } from '../../core/data/tackle-box.service';
import { Conditions } from '../../core/engine/conditions';
import { Conseil } from '../../core/engine/scorer';
import { ConseilPage } from './conseil.page';
import { ConseilChoixStore } from './conseil-choix.store';
import { ConseilDetailStore } from './conseil-detail.store';
import { compact, ecranDe, momentAffiche, ouvrirConditions, reglette, stabiliser } from './conseil.page.aides';

const ANGERS: ResultatPosition = { disponible: true, source: 'gps', latitude: 47.47, longitude: -0.55, precisionM: 10, departement: '49' };
const SOLEIL: SoleilDuJour = { lever: new Date('2026-11-09T06:32:00Z'), coucher: new Date('2026-11-09T17:01:00Z') };
const CONDITIONS: Conditions = {
  tempEau: 11.5, sourceTempEau: 'capteur', debitTendance: 'normal', pressionTendance48h: -8, nuages: 80, vent: 12,
  moment: 'jour', saison: 'automne', categorie: null, departement: '49', niveau: 'debutant',
};
const RELEVE: ReleveActuel = { conditions: CONDITIONS, pressionHpa: 1012, moinsPrecis: false };
const conseil: Conseil = { typeId: 'shad', techniqueId: 'tiree', especeCode: 'SAN', score: 9, pourquoi: [], couleur: 'gardon', taille: { valeur: 8, unite: 'cm' } };

const MINUTE = 60_000;
const heure = (hhmm: string) => new Date(`2026-11-09T${hhmm}${hhmm.length === 5 ? ':00' : ''}Z`);

/** `minutesParJour` : de combien de minutes les heures légales glissent d'un jour au suivant (0 : les mêmes chaque jour). */
async function afficher(maintenant: Date, choisi?: Date, minutesParJour = 0) {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(maintenant);
  const appelsSoleil: Date[] = [];
  const appelsMoteur: Date[] = [];
  await TestBed.configureTestingModule({
    imports: [ConseilPage],
    providers: [
      provideIonicAngular(),
      provideRouter([{ path: '**', children: [] }]),
      { provide: SOURCE_TACKLE_BOX, useValue: { uid: async () => null, ecouter: () => () => undefined } },
      { provide: PositionService, useValue: { positionGps: async () => ANGERS } },
      {
        provide: CatalogService,
        useValue: {
          federation: async () => undefined,
          typesDeLeurres: async () => [{ id: 'shad', nom: 'Shad' }] as TypeLeurre[],
          animations: async () => [{ id: 'tiree', nom: 'Tirée-relâchée' }] as Animation[],
          couleurs: async () => [{ id: 'gardon', nom: 'Gardon' }] as Couleur[],
        },
      },
      { provide: ConditionsService, useValue: { releve: async () => RELEVE } },
      {
        provide: AstroService,
        useValue: {
          soleil: (_l: unknown, jour: Date): SoleilDuJour => {
            appelsSoleil.push(jour);
            // Les mêmes heures chaque jour civil de Paris, décalées du nombre de jours écoulés depuis le 9 novembre.
            const civil = Date.parse(jour.toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' }));
            const jours = Math.round((civil - Date.parse('2026-11-09')) / 86_400_000);
            const decalage = jours * 86_400_000 + jours * minutesParJour * MINUTE;
            return { lever: new Date(SOLEIL.lever!.getTime() + decalage), coucher: new Date(SOLEIL.coucher!.getTime() + decalage) };
          },
          lune: (): LuneDuMoment => ({ phase: 'Premier croissant', fractionEclairee: 0.3 }),
        },
      },
      {
        provide: MoteurService,
        useValue: {
          conseiller: async () => {
            appelsMoteur.push(new Date());
            return { conseils: [conseil], explications: [] };
          },
        },
      },
    ],
  }).compileComponents();
  if (choisi) TestBed.inject(ConseilChoixStore).moment.set({ date: choisi, libelle: 'Aujourd\'hui', mention: 'aujourd\'hui' });
  const fixture = TestBed.createComponent(ConseilPage);
  await stabiliser(fixture);
  const page = fixture.nativeElement as HTMLElement;
  const avancer = async (ms: number) => {
    vi.advanceTimersByTime(ms);
    await stabiliser(fixture);
  };
  const etat = () => compact(page.querySelector('button.etat')?.textContent);
  return { fixture, page, avancer, etat, appelsSoleil, appelsMoteur };
}

afterEach(() => vi.useRealTimers());

describe('ConseilPage : « Maintenant » suit l\'horloge (US 295)', () => {
  it('given « Pêche ouverte », when les minutes passent, then la ligne passe à « Fermeture à 18 h 31, dans N min » sous les 30 min', async () => {
    const env = await afficher(heure('16:50'));
    expect(env.etat()).toBe(compact("Pêche ouverte jusqu'à 18 h 31"));

    await env.avancer(30 * MINUTE); // 17 h 20 UTC : fin 17 h 31, dans 11 min

    expect(env.etat()).toBe(compact('Fermeture à 18 h 31, dans 11 min'));
    expect(env.page.querySelector('button.etat [data-icone="alerte"]')).not.toBeNull();
    expect(env.page.querySelector('a.coup')).not.toBeNull();
  });

  it('given la dernière minute, when elle approche de zéro, then la ligne dit « dans moins d\'1 min »', async () => {
    const env = await afficher(heure('17:29:40'));

    await env.avancer(MINUTE); // 17 h 30 min 40 s : 20 s avant la fin

    expect(env.etat()).toBe(compact("Fermeture à 18 h 31, dans moins d'1 min"));
  });

  it('given « Maintenant » dans les heures légales, when la fin est franchie, then les coups disparaissent, la ligne dit « Pêche fermée » et l\'alerte donne les heures de demain', async () => {
    const env = await afficher(heure('17:25'));
    expect(env.page.querySelector('a.coup')).not.toBeNull();

    await env.avancer(10 * MINUTE); // 17 h 35 UTC, après la fin (17 h 31)

    expect(env.page.querySelector('a.coup')).toBeNull();
    expect(env.etat()).toContain(compact("Pêche fermée jusqu'à 7 h 02"));
    expect(env.page.querySelector('button.etat [data-icone="lune"]')).not.toBeNull();
    const alerte = compact(env.page.querySelector('[role="alert"]')?.textContent);
    expect(alerte).toContain(compact('Hors des heures légales'));
    expect(alerte).toContain(compact('Heures légales demain : 7 h 02 – 18 h 31'));
  });

  it('given l\'app en veille, when elle revient au premier plan (visibilitychange), then l\'état est recalculé sans attendre la minute', async () => {
    const env = await afficher(heure('17:25'));
    vi.setSystemTime(heure('17:40')); // l'horloge a avancé pendant la veille, sans que le minuteur ne tourne

    document.dispatchEvent(new Event('visibilitychange'));
    await stabiliser(env.fixture);

    expect(env.page.querySelector('a.coup')).toBeNull();
    expect(compact(env.page.querySelector('[role="alert"]')?.textContent)).toContain(compact('Hors des heures légales'));
  });

  it('given « Maintenant » avant l\'ouverture, when l\'ouverture est franchie, then le conseil est calculé et les coups apparaissent', async () => {
    const env = await afficher(heure('05:50'));
    expect(env.page.querySelector('a.coup')).toBeNull();
    expect(env.etat()).toContain(compact("Pêche fermée jusqu'à 7 h 02"));
    const avant = env.appelsMoteur.length;

    await env.avancer(20 * MINUTE); // 6 h 10 UTC, après l'ouverture (6 h 02)

    expect(env.appelsMoteur.length).toBeGreaterThan(avant);
    expect(env.page.querySelector('a.coup')).not.toBeNull();
    expect(env.etat()).toContain(compact("Pêche ouverte jusqu'à 18 h 31"));
  });

  it('given un moment choisi, when les minutes passent, then rien n\'est recalculé', async () => {
    const env = await afficher(heure('16:50'), heure('17:10'));
    const appels = env.appelsSoleil.length;

    await env.avancer(45 * MINUTE);

    expect(env.appelsSoleil.length).toBe(appels);
  });

  it('given un moment choisi avant l\'ouverture mais dans son heure (5 h 30 UTC), when l\'écran s\'affiche, then la ligne dit « Ouverture à 7 h 02, fermeture à 18 h 31 » avec l\'icône d\'attention et les coups', async () => {
    const env = await afficher(heure('04:00'), heure('05:30'));

    expect(env.etat()).toBe(compact('Ouverture à 7 h 02, fermeture à 18 h 31'));
    expect(env.page.querySelector('button.etat [data-icone="alerte"]')).not.toBeNull();
    expect(env.page.querySelector('a.coup')).not.toBeNull();
  });

  it('given un moment choisi à moins de 30 min de la fin (17 h 10 UTC), when l\'écran s\'affiche, then la ligne dit « Fermeture à 18 h 31 » sans « dans N min », avec l\'icône d\'attention', async () => {
    const env = await afficher(heure('12:00'), heure('17:10'));

    expect(env.etat()).toBe(compact('Fermeture à 18 h 31'));
    expect(env.page.querySelector('button.etat [data-icone="alerte"]')).not.toBeNull();
  });

  it('given un moment choisi à plus de 30 min de la fin, when l\'écran s\'affiche, then la ligne dit « Pêche ouverte jusqu\'à 18 h 31 »', async () => {
    const env = await afficher(heure('12:00'), heure('13:00'));

    expect(env.etat()).toBe(compact("Pêche ouverte jusqu'à 18 h 31"));
  });

  it('given l\'écran détruit, when les minutes passent, then le minuteur est arrêté', async () => {
    const env = await afficher(heure('16:50'));
    env.fixture.destroy();
    const appels = env.appelsSoleil.length;

    vi.advanceTimersByTime(10 * MINUTE);
    document.dispatchEvent(new Event('visibilitychange'));

    expect(env.appelsSoleil.length).toBe(appels);
  });
});

describe('ConseilPage : « Maintenant » hors des heures légales, passé minuit (US 295)', () => {
  it('given « Heures légales demain » à 23 h 50 (Paris), when minuit passe, then l\'alerte dit « Heures légales aujourd\'hui » avec les heures du nouveau jour', async () => {
    const env = await afficher(new Date('2026-11-09T22:50:00Z')); // 23 h 50 à Paris
    expect(compact(env.page.querySelector('[role="alert"]')?.textContent)).toContain(compact('Heures légales demain'));

    await env.avancer(20 * MINUTE); // 0 h 10 à Paris

    const alerte = compact(env.page.querySelector('[role="alert"]')?.textContent);
    expect(alerte).toContain(compact("Heures légales aujourd'hui"));
    expect(alerte).not.toContain(compact('Heures légales demain'));
  });

  it('given un détail ouvert, when la minute passe, then le conseil et la boîte du détail ne sont pas modifiés ; au retour sur l\'écran, l\'état est recalculé', async () => {
    const env = await afficher(heure('17:25'));
    const store = TestBed.inject(ConseilDetailStore);
    const avant = store.pourLaBoite();
    expect(avant).not.toBeNull();
    await TestBed.inject(Router).navigateByUrl('/conseil/detail/1');
    await stabiliser(env.fixture);

    vi.setSystemTime(heure('17:40')); // après la fin
    vi.advanceTimersByTime(MINUTE);
    await stabiliser(env.fixture);
    expect(store.pourLaBoite()).toBe(avant);

    await TestBed.inject(Router).navigateByUrl('/conseil');
    await stabiliser(env.fixture);
    expect(env.page.querySelector('a.coup')).toBeNull();
    expect(compact(env.page.querySelector('[role="alert"]')?.textContent)).toContain(compact('Hors des heures légales'));
  });
  it('given la réglette sur « Maintenant » à 23 h 50, when minuit passe, then la bande et les repères sont ceux des heures légales du nouveau jour', async () => {
    const env = await afficher(new Date('2026-11-09T22:50:00Z'), undefined, 10); // 23 h 50 ; les heures glissent de 10 min par jour
    expect(compact(reglette(env.page).querySelector('.reperes')?.textContent)).toBe(compact('7 h 02' + '18 h 31'));
    const gaucheAvant = reglette(env.page).querySelector<HTMLElement>('.legal')!.style.left;

    await env.avancer(20 * MINUTE); // 0 h 10 le 10

    expect(compact(reglette(env.page).querySelector('.reperes')?.textContent)).toBe(compact('7 h 12' + '18 h 41'));
    expect(reglette(env.page).querySelector<HTMLElement>('.legal')!.style.left).not.toBe(gaucheAvant);
  });
});

describe('ConseilPage : moment choisi quand l\'heure passe (US 296)', () => {
  it('given « Demain 7 h 30 » choisi à 23 h 50, when minuit passe, then la réglette dit « Ce matin 7 h 30 » et la carte « Prévisions pour aujourd\'hui 7 h 30 », sans recalcul', async () => {
    const env = await afficher(new Date('2026-11-09T22:50:00Z'), new Date('2026-11-10T06:30:00Z')); // demain 7 h 30
    expect(momentAffiche(env.page)).toBe(compact('Demain 7 h 30'));
    const calculs = env.appelsMoteur.length;
    const soleils = env.appelsSoleil.length;

    await env.avancer(20 * MINUTE); // 0 h 10 le 10 : le 7 h 30 est aujourd'hui

    expect(momentAffiche(env.page)).toBe(compact('Ce matin 7 h 30'));
    expect(compact((await ouvrirConditions(ecranDe(env.fixture))).textContent)).toContain(compact("Prévisions pour aujourd'hui 7 h 30"));
    expect(env.appelsMoteur.length).toBe(calculs);
    expect(env.appelsSoleil.length).toBe(soleils);
  });

  it('given un moment choisi devenu passé, when l\'heure passe, then le curseur est sur « Maintenant » et reste dans ses bornes', async () => {
    const env = await afficher(heure('16:50'), heure('17:10'));

    await env.avancer(45 * MINUTE); // 18 h 35 à Paris : le 18 h 10 est passé

    expect(momentAffiche(env.page)).toBe(compact('Maintenant 18 h 35'));
    const piste = reglette(env.page).querySelector('[role="slider"]')!;
    expect(Number(piste.getAttribute('aria-valuenow'))).toBeGreaterThanOrEqual(Number(piste.getAttribute('aria-valuemin')));
  });
  it('given un moment choisi devenu passé, when j\'appuie sur Début, then l\'écran recalcule pour « Maintenant » et la prévision du moment passé disparaît', async () => {
    const env = await afficher(heure('16:20'), heure('16:40')); // 17 h 20, choisi 17 h 40
    await env.avancer(30 * MINUTE); // 17 h 50 : le 17 h 40 est passé, son conseil est resté
    const calculs = env.appelsMoteur.length;
    expect(compact((await ouvrirConditions(ecranDe(env.fixture))).textContent)).toContain(compact("Prévisions pour aujourd'hui 17 h 40"));

    reglette(env.page).querySelector('[role="slider"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
    await stabiliser(env.fixture);

    expect(env.appelsMoteur.length).toBeGreaterThan(calculs);
    expect(compact(env.page.textContent)).not.toContain(compact('Prévisions pour'));
    expect(momentAffiche(env.page)).toBe(compact('Maintenant 17 h 50'));
  });

  it('given « Demain 21 h » choisi à 23 h 50 (hors heures), when minuit passe, then « Ce soir 21 h », la ligne d\'état et l\'avertissement disent « demain », sans recalcul', async () => {
    const env = await afficher(new Date('2026-11-09T22:50:00Z'), new Date('2026-11-10T20:00:00Z'), 10); // demain 21 h
    expect(momentAffiche(env.page)).toBe(compact('Demain 21 h'));
    expect(env.etat()).toBe(compact("Pêche fermée jusqu'à après-demain 7 h 22"));
    expect(compact(env.page.querySelector('[role="alert"]')?.textContent)).toContain(compact('Heures légales après-demain : 7 h 22 – 18 h 51'));
    const calculs = env.appelsMoteur.length;
    const soleils = env.appelsSoleil.length;

    await env.avancer(20 * MINUTE); // 0 h 10 le 10 : le 21 h est ce soir

    expect(momentAffiche(env.page)).toBe(compact('Ce soir 21 h'));
    expect(env.etat()).toBe(compact("Pêche fermée jusqu'à demain 7 h 22"));
    const alerte = compact(env.page.querySelector('[role="alert"]')?.textContent);
    expect(alerte).toContain(compact('Heures légales demain : 7 h 22 – 18 h 51'));
    expect(alerte).not.toContain(compact('après-demain'));
    expect(env.appelsMoteur.length).toBe(calculs);
    expect(env.appelsSoleil.length).toBe(soleils);
  });
});
