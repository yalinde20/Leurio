/*
 * US 82 : choisir le moment du conseil dans les 48 h à venir. Depuis l'US 296, le moment se choisit sur la réglette du temps
 * (maquette : docs/maquettes/us-296-reglette-du-temps.html) et non plus dans la feuille « Moment » de l'US 82 : les comportements
 * du conseil restent ceux de l'US 82, seul le geste change (boutons de jour puis curseur relâché sur l'heure, voir `choisirMoment`).
 *
 *  - La réglette affiche le moment (« Maintenant 14 h 20 », « Demain 7 h ») ; la carte « Conditions » porte la mention
 *    « Prévisions pour demain 7 h » (jour en minuscules : « aujourd'hui », « demain », « après-demain »). Pour « Maintenant »,
 *    la mention disparaît.
 *  - Le jour et l'heure sont ceux de Paris (Europe/Paris, comme conditions-format.ts). Un moment est un pas de 30 min.
 *    Valide = strictement après l'instant présent et au plus 48 h après (les refus de l'US 82 sont devenus des butées du curseur,
 *    testées dans conseil.page.reglette.spec.ts).
 *  - Moment choisi : ConditionsService.releve({ lieu, moment }), MoteurService.conseiller(conditions, moment),
 *    AstroService.soleil(lieu, moment) reçoivent ce moment ; « Maintenant » = new Date() à l'instant du choix.
 *  - Hors heures légales pour un jour choisi : « Heures légales <jour de la prochaine ouverture> : … ».
 *  - Le moment n'est pas mémorisé (état du composant, pas de localStorage) : non testable ici, voir le rapport.
 *
 * Temps : faux timers sur `Date`. Maintenant = lundi 9 novembre 2026, 14 h à Paris (13:00Z, UTC+1).
 * Demain 7 h = 2026-11-10T06:00Z ; Demain 22 h = 2026-11-10T21:00Z ; Après-demain 6 h = 2026-11-11T05:00Z (dans les 48 h).
 * Le double AstroService donne les heures légales 7 h 02 – 18 h 31 (Paris) chaque jour.
 */
import { TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { AstroService, LuneDuMoment, SoleilDuJour } from '../../core/data/astro.service';
import { Animation, CatalogService, Couleur, TypeLeurre } from '../../core/data/catalog.service';
import { ConditionsService, ReleveActuel } from '../../core/data/conditions.service';
import { MoteurService } from '../../core/data/moteur.service';
import { PositionService, ResultatPosition } from '../../core/data/position.service';
import { Conditions } from '../../core/engine/conditions';
import { Conseil, ResultatConseil } from '../../core/engine/scorer';
import { ConseilPage } from './conseil.page';
import { allerAuJour, choisirMoment, momentAffiche, ouvrirConditions, revenirMaintenant, temperatureAffichee, textesDesCoups } from './conseil.page.aides';
import { SOURCE_TACKLE_BOX } from '../../core/data/tackle-box.service';

const ANGERS: ResultatPosition = {
  disponible: true,
  source: 'gps',
  latitude: 47.47,
  longitude: -0.55,
  precisionM: 10,
  departement: '49',
};

const JOUR_MS = 24 * 3600 * 1000;
const MAINTENANT = new Date('2026-11-09T13:00:00Z'); // 14 h à Paris
const DEMAIN_7H = new Date('2026-11-10T06:00:00Z');
const DEMAIN_22H = new Date('2026-11-10T21:00:00Z');
const APRES_DEMAIN_6H = new Date('2026-11-11T05:00:00Z');

const LEVER_DU_9 = new Date('2026-11-09T06:32:00Z');
const COUCHER_DU_9 = new Date('2026-11-09T17:01:00Z');
/** Même lever et même coucher chaque jour : heures légales 7 h 02 – 18 h 31 à Paris. */
function soleilDu(moment: Date): SoleilDuJour {
  const jours = Math.floor(moment.getTime() / JOUR_MS) - Math.floor(LEVER_DU_9.getTime() / JOUR_MS);
  return {
    lever: new Date(LEVER_DU_9.getTime() + jours * JOUR_MS),
    coucher: new Date(COUCHER_DU_9.getTime() + jours * JOUR_MS),
  };
}

const conditionsDe = (surcharge: Partial<Conditions>): Conditions => ({
  tempEau: 11.5,
  sourceTempEau: 'capteur',
  debitTendance: 'normal',
  pressionTendance48h: -8,
  nuages: 80,
  vent: 12,
  moment: 'jour',
  saison: 'automne',
  categorie: null,
  departement: '49',
  niveau: 'debutant',
  ...surcharge,
});

/** Les conditions « d'aujourd'hui » : eau 11,5 °C, vent 12 km/h. Celles de demain 7 h : eau 9,2 °C, vent 8 km/h. */
const RELEVE_MAINTENANT: ReleveActuel = { conditions: conditionsDe({}), pressionHpa: 1012, moinsPrecis: false };
const RELEVE_DEMAIN_7H: ReleveActuel = {
  conditions: conditionsDe({ tempEau: 9.2, vent: 8, nuages: 100 }),
  pressionHpa: 1016,
  moinsPrecis: false,
};
const RELEVE_AUTRE: ReleveActuel = { conditions: conditionsDe({ tempEau: 10, vent: 5, nuages: 0 }), pressionHpa: 1014, moinsPrecis: false };

const TYPES = [
  { id: 'shad', nom: 'Shad' },
  { id: 'minnow', nom: 'Leurre dur (minnow)' },
  { id: 'cuillere', nom: 'Cuillère tournante' },
  { id: 'jig', nom: 'Jig à jupe' },
  { id: 'ver', nom: 'Ver souple finesse' },
] as TypeLeurre[];
const ANIMATIONS = [
  { id: 'tiree', nom: 'Tirée-relâchée' },
  { id: 'gratte', nom: 'Gratté' },
  { id: 'dropshot', nom: 'Drop shot' },
  { id: 'lineaire', nom: 'Linéaire' },
  { id: 'twitching', nom: 'Twitching' },
] as Animation[];
const COULEURS = [
  { id: 'gardon', nom: 'Gardon' },
  { id: 'chartreuse', nom: 'Chartreuse' },
  { id: 'nacre', nom: 'Blanc nacré' },
  { id: 'argent', nom: 'Argent' },
] as Couleur[];

const conseil = (surcharge: Partial<Conseil>): Conseil => ({
  typeId: 'shad',
  techniqueId: 'tiree',
  especeCode: 'SAN',
  score: 10,
  pourquoi: ['Première phrase. Deuxième phrase du moteur.'],
  couleur: 'gardon',
  taille: { valeur: 8, unite: 'cm' },
  ...surcharge,
});

const TOP3_MAINTENANT: ResultatConseil = {
  conseils: [
    conseil({ typeId: 'shad', techniqueId: 'tiree', couleur: 'gardon', score: 9 }),
    conseil({ typeId: 'jig', techniqueId: 'gratte', couleur: 'chartreuse', taille: { valeur: 10, unite: 'g' }, score: 7 }),
    conseil({ typeId: 'ver', techniqueId: 'dropshot', couleur: 'gardon', taille: { valeur: 6, unite: 'cm' }, score: 5 }),
  ],
  explications: [],
};
const TOP3_DEMAIN_7H: ResultatConseil = {
  conseils: [
    conseil({ typeId: 'shad', techniqueId: 'lineaire', couleur: 'nacre', taille: { valeur: 10, unite: 'cm' }, score: 9 }),
    conseil({ typeId: 'minnow', techniqueId: 'twitching', couleur: 'nacre', taille: { valeur: 9, unite: 'cm' }, score: 7 }),
    conseil({ typeId: 'cuillere', techniqueId: 'lineaire', couleur: 'argent', taille: { valeur: 6, unite: 'g' }, score: 5 }),
  ],
  explications: [],
};
const TOP3_AUTRE: ResultatConseil = { conseils: [...TOP3_MAINTENANT.conseils].reverse(), explications: [] };

const memeInstant = (a: Date, b: Date): boolean => a.getTime() === b.getTime();

async function afficher() {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(MAINTENANT);
  const appelsReleve: Date[] = [];
  const appelsMoteur: Date[] = [];
  const appelsSoleil: Date[] = [];
  await TestBed.configureTestingModule({
    imports: [ConseilPage],
    providers: [
      provideIonicAngular(),
      { provide: SOURCE_TACKLE_BOX, useValue: { uid: async () => null, ecouter: () => () => undefined } },
      { provide: PositionService, useValue: { positionGps: async () => ANGERS } },
      {
        provide: CatalogService,
        useValue: {
          federation: async () => undefined,
          typesDeLeurres: async () => TYPES,
          animations: async () => ANIMATIONS,
          couleurs: async () => COULEURS,
        },
      },
      {
        provide: ConditionsService,
        useValue: {
          releve: async ({ moment }: { moment: Date }): Promise<ReleveActuel> => {
            appelsReleve.push(moment);
            if (memeInstant(moment, MAINTENANT)) return RELEVE_MAINTENANT;
            return memeInstant(moment, DEMAIN_7H) ? RELEVE_DEMAIN_7H : RELEVE_AUTRE;
          },
        },
      },
      {
        provide: AstroService,
        useValue: {
          soleil: (_lieu: unknown, moment: Date): SoleilDuJour => {
            appelsSoleil.push(moment);
            return soleilDu(moment);
          },
          lune: (): LuneDuMoment => ({ phase: 'Premier croissant', fractionEclairee: 0.3 }),
        },
      },
      {
        provide: MoteurService,
        useValue: {
          conseiller: async (_conditions: Conditions, moment: Date): Promise<ResultatConseil> => {
            appelsMoteur.push(moment);
            if (memeInstant(moment, MAINTENANT)) return TOP3_MAINTENANT;
            return memeInstant(moment, DEMAIN_7H) ? TOP3_DEMAIN_7H : TOP3_AUTRE;
          },
        },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(ConseilPage);
  const stabiliser = async () => {
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
  };
  await stabiliser();
  return { page: fixture.nativeElement as HTMLElement, stabiliser, appelsReleve, appelsMoteur, appelsSoleil };
}

afterEach(() => vi.useRealTimers());

const compact = (texte: string | null | undefined): string => (texte ?? '').replace(/[\s\u00a0\u202f]/g, '');

/** Les coups : le « 01 » de la rivière, puis les « 02 » et « 03 » de la feuille « 2 autres coups » (texte compact). */
const cartesConseil = (env: Awaited<ReturnType<typeof afficher>>): Promise<string[]> => textesDesCoups(env);

describe('ConseilPage : moment du conseil (US 82, choisi à la réglette depuis l\'US 296)', () => {
  it("critère 1 : given j'ouvre l'écran Conseil, when je regarde la réglette, then elle affiche « Maintenant »", async () => {
    const env = await afficher();

    expect(momentAffiche(env.page)).toContain(compact('Maintenant'));
    expect(compact(env.page.textContent)).not.toContain(compact('Prévisions pour'));
    expect(env.appelsReleve.map((d) => d.getTime())).toEqual([MAINTENANT.getTime()]);
  });

  it("critère 2 : given la réglette, when je choisis demain à 7 h, then elle affiche « Demain 7 h »", async () => {
    const env = await afficher();

    await choisirMoment(env, 'demain', 7);

    expect(momentAffiche(env.page)).toBe(compact('Demain 7 h'));
  });

  it("critère 2 : given la réglette, when je choisis demain à 7 h, then la carte « Conditions » porte la mention « Prévisions pour demain 7 h » et les conditions de ce moment", async () => {
    const env = await afficher();
    await choisirMoment(env, 'demain', 7);

    await ouvrirConditions(env); // la mention du moment et le vent sont dans la feuille « Conditions »
    const texte = compact(env.page.textContent);
    expect(texte).toContain(compact('Prévisions pour demain 7 h'));
    expect(temperatureAffichee(env.page)).toBe(compact('9,2 °C'));
    expect(texte).toContain(compact('Vent 8 km/h'));
    expect(temperatureAffichee(env.page)).not.toBe(compact('11,5 °C'));
    expect(env.appelsReleve.at(-1)?.getTime()).toBe(DEMAIN_7H.getTime());
  });

  it('critère 2 : given la réglette, when je choisis demain à 7 h, then les 3 conseils sont ceux que le moteur rend pour ce moment', async () => {
    const env = await afficher();
    await choisirMoment(env, 'demain', 7);

    const cartes = await cartesConseil(env);
    expect(cartes).toHaveLength(3);
    expect(cartes[0]).toContain(compact('Shad'));
    expect(cartes[0]).toContain(compact('Linéaire'));
    expect(cartes[1]).toContain(compact('Leurre dur (minnow)'));
    expect(cartes[2]).toContain(compact('Cuillère tournante'));
    expect(compact(env.page.textContent)).not.toContain(compact('Jig à jupe'));
    expect(env.appelsMoteur.at(-1)?.getTime()).toBe(DEMAIN_7H.getTime());
    expect(env.appelsSoleil.at(-1)?.getTime()).toBe(DEMAIN_7H.getTime());
  });

  it("critère 2 : given la réglette, when je choisis après-demain à 6 h (dans les 48 h), then le choix est accepté et la mention dit « après-demain 6 h »", async () => {
    const env = await afficher();
    await choisirMoment(env, 'apres-demain', 6);

    expect(momentAffiche(env.page)).toBe(compact('Après-demain 6 h'));
    expect(compact((await ouvrirConditions(env)).textContent)).toContain(compact('Prévisions pour après-demain 6 h'));
    expect(env.appelsReleve.at(-1)?.getTime()).toBe(APRES_DEMAIN_6H.getTime());
  });

  it("critère 4 : given j'ai choisi un moment futur hors des heures légales (demain 22 h), when l'écran se met à jour, then l'avertissement remplace les conseils", async () => {
    const env = await afficher();
    await choisirMoment(env, 'demain', 22);

    const texte = compact(env.page.textContent);
    expect(texte).toContain(compact('Hors des heures légales : pas de pêche aux carnassiers la nuit.'));
    // Après la fin de demain, la pêche rouvre après-demain : l'avertissement donne ses heures et son jour.
    expect(texte).toContain(compact('Heures légales après-demain : 7 h 02 – 18 h 31'));
    expect(env.page.querySelector('a.coup')).toBeNull();
    expect(momentAffiche(env.page)).toBe(compact('Demain 22 h'));
    // US 295 : le soleil du moment choisi est calculé, puis celui du lendemain pour dire quand la pêche rouvre.
    expect(env.appelsSoleil.at(-2)?.getTime()).toBe(DEMAIN_22H.getTime());
    expect(env.appelsSoleil.at(-1)?.getTime()).toBe(DEMAIN_22H.getTime() + 24 * 3600 * 1000);
  });

  it("critère 5 : given demain 7 h choisi, when je reviens sur « Maintenant », then la réglette, les conditions et les conseils reviennent à l'instant présent", async () => {
    const env = await afficher();
    await choisirMoment(env, 'demain', 7);
    expect(await cartesConseil(env)).toHaveLength(3);

    await revenirMaintenant(env);

    await ouvrirConditions(env);
    const texte = compact(env.page.textContent);
    expect(momentAffiche(env.page)).toContain(compact('Maintenant'));
    expect(momentAffiche(env.page)).not.toContain(compact('Demain'));
    expect(texte).not.toContain(compact('Prévisions pour'));
    expect(temperatureAffichee(env.page)).toBe(compact('11,5 °C'));
    const cartes = await cartesConseil(env);
    expect(cartes).toHaveLength(3);
    expect(cartes[0]).toContain(compact('Shad'));
    expect(cartes[0]).toContain(compact('Tirée-relâchée'));
    expect(cartes[1]).toContain(compact('Jig à jupe'));
    expect(env.appelsReleve.at(-1)?.getTime()).toBe(MAINTENANT.getTime());
    expect(env.appelsMoteur.at(-1)?.getTime()).toBe(MAINTENANT.getTime());
    expect(env.appelsSoleil.at(-1)?.getTime()).toBe(MAINTENANT.getTime());
  });

  it("critère 5 : given demain 22 h choisi (avertissement affiché), when je reviens sur « Maintenant », then l'avertissement disparaît et les 3 conseils reviennent", async () => {
    const env = await afficher();
    await choisirMoment(env, 'demain', 22);
    expect(env.page.querySelector('a.coup')).toBeNull();

    await revenirMaintenant(env);

    expect(compact(env.page.textContent)).not.toContain(compact('Hors des heures légales'));
    expect(await cartesConseil(env)).toHaveLength(3);
    expect(momentAffiche(env.page)).toContain(compact('Maintenant'));
  });
  it("critère 4 (maquette US 296) : given la réglette relâchée à 21 h aujourd'hui, when l'écran se met à jour, then la ligne dit « Pêche fermée jusqu'à demain 7 h 02 » et l'avertissement « Heures légales demain »", async () => {
    const env = await afficher();
    await choisirMoment(env, 'aujourdhui', 21);

    expect(momentAffiche(env.page)).toBe(compact('Ce soir 21 h'));
    expect(compact(env.page.querySelector('button.etat')?.textContent)).toBe(compact("Pêche fermée jusqu'à demain 7 h 02"));
    expect(compact(env.page.textContent)).toContain(compact('Heures légales demain : 7 h 02 – 18 h 31'));
  });

  it("critère 3 : given la réglette sur aujourd'hui, when je touche « Demain », then le curseur se pose sur le premier pas dans les heures légales (7 h 30 pour une ouverture à 7 h 02)", async () => {
    const env = await afficher();

    await allerAuJour(env, 'demain');

    expect(momentAffiche(env.page)).toBe(compact('Demain 7 h 30'));
    expect(env.appelsReleve.at(-1)?.getTime()).toBe(DEMAIN_7H.getTime() + 30 * 60 * 1000);
  });

  it("critère 3 : given demain affiché, when je touche « Aujourd'hui », then le curseur revient sur « Maintenant » et le conseil à l'instant présent", async () => {
    const env = await afficher();
    await allerAuJour(env, 'demain');

    await allerAuJour(env, 'aujourdhui');

    expect(momentAffiche(env.page)).toBe(compact('Maintenant 14 h'));
    expect(env.appelsReleve.at(-1)?.getTime()).toBe(MAINTENANT.getTime());
  });
});
