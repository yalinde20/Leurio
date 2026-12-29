/*
 * US 125 : « Moment idéal » d'un spot, moteur pur (PLAN §4, §6, §8). Maquette : docs/maquettes/us-125-moment-ideal.html.
 * Contrat : `calculerMomentIdeal(entree)` (moment-ideal.ts, TypeScript pur) et `fermetureDuJour(espece, categorie, date)` (regulation/calendar.ts).
 * Les réglages et les fiches sont écrits ici : le test ne dépend pas du contenu (vérifié par tests/acceptance/moment-ideal-contenu.test.mjs).
 *
 * Exemple de la maquette : Pont de Cé, 24/10/2026. Lever 8 h 33 et coucher 18 h 58 à Paris, heures légales 8 h 03 – 19 h 28.
 */
import type { Espece } from '../data/catalog.types';
import { fermetureDuJour } from '../regulation/calendar';
import { heuresLegales } from '../regulation/legal-hours';
import { calculerMomentIdeal, EntreeMomentIdeal, HeurePrevue, ResultatMomentIdeal } from './moment-ideal';

const HEURE_MS = 3_600_000;
const SOLEIL = { lever: new Date('2026-10-24T06:33:37Z'), coucher: new Date('2026-10-24T16:58:14Z') };
const LEGALES = heuresLegales(SOLEIL)!;
const A_14H20 = new Date('2026-10-24T12:20:00Z');
const A_5H = new Date('2026-10-24T03:00:00Z');

const REGLAGES = {
  poids: { lumiere: 3, vent: 1, pression: 1 },
  vent: { modereMinKmh: 10, modereMaxKmh: 20, fortKmh: 30, points: { modere: 1, neutre: 0.5, fort: 0.2 } },
  pression: { points: { baisse: 1, stable: 0.5, hausse: 0.2 } },
  temperature: { facteurs: { active: 1, ralentie: 0.85, quasiNulle: 0.3, tropChaude: 0.85 } },
  lumiere: { faibleMinutes: 120, moyenneMinutes: 180 },
  niveaux: { bon: 0.75, moyen: 0.5 },
  sources: ['test'],
  dateVerif: '2026-12-29',
};

const fiche = (code: string, active: [number, number], ralentie: [number, number], quasiNulle: [number, number], points?: [number, number, number]): Espece =>
  ({
    code,
    nom: code,
    tempEauC: { active, ralentie, quasiNulle },
    postes: [],
    proies: [],
    tailleMinCm: null,
    fermetureAvecBrochet: false,
    verifDepartementPrintemps: false,
    genre: 'm',
    ...(points && { lumiere: { points: { forte: points[0], moyenne: points[1], faible: points[2] }, habitude: 'chasse' } }),
    sources: ['test'],
    dateVerif: '2026-12-29',
  }) as Espece;

const SANDRE = fiche('SAN', [12, 24], [6, 12], [0, 6], [0.1, 0.5, 1]);
const PERCHE = fiche('PER', [12, 24], [6, 12], [0, 6], [1, 0.7, 0.3]);
const SILURE = fiche('SIL', [18, 28], [12, 18], [0, 12], [0.2, 0.6, 1]);

/** Les heures pleines du 24/10 (00:00Z à 23:00Z) : ciel dégagé, vent 15 km/h, pression −7 hPa en 48 h, sauf surcharge. */
function previsions(surcharge: Partial<HeurePrevue> | ((heure: Date) => Partial<HeurePrevue>) = {}): HeurePrevue[] {
  return Array.from({ length: 24 }, (_, i) => {
    const heure = new Date(Date.UTC(2026, 9, 24) + i * HEURE_MS);
    return { heure, nuages: 0, vent: 15, pressionTendance48h: -7, ...(typeof surcharge === 'function' ? surcharge(heure) : surcharge) };
  });
}

const entree = (surcharge: Partial<EntreeMomentIdeal> = {}): EntreeMomentIdeal => ({
  maintenant: A_14H20,
  heuresLegales: LEGALES,
  soleil: SOLEIL,
  previsions: previsions(),
  tempEau: 14,
  espece: SANDRE,
  reglages: REGLAGES,
  seuils: { seuilPression: 5, seuilCielCouvert: 70 },
  ...surcharge,
});

function creneau(r: ResultatMomentIdeal) {
  if (r.statut !== 'creneau') throw new Error(`statut « creneau » attendu, reçu « ${r.statut} »`);
  return r;
}
function aucun(r: ResultatMomentIdeal) {
  if (r.statut !== 'aucun') throw new Error(`statut « aucun » attendu, reçu « ${r.statut} »`);
  return r;
}
const iso = (d: Date) => d.toISOString();

describe('calculerMomentIdeal : fenêtre et niveaux', () => {
  it('critère 1 : given l’exemple de la maquette à 14 h 20, when on calcule pour le sandre, then le créneau va de 17 h à la fin des heures légales', () => {
    const r = creneau(calculerMomentIdeal(entree()));

    expect(iso(r.creneau.debut)).toBe('2026-10-24T15:00:00.000Z');
    expect(r.creneau.fin.getTime()).toBe(LEGALES.fin.getTime());
    expect(iso(r.creneau.pointe.debut)).toBe('2026-10-24T15:00:00.000Z');
    expect(r.manquantes).toEqual([]);
  });

  it('critère 1 : given 14 h 20, when on calcule, then la première tranche commence à 14 h 20, les suivantes sont des heures pleines et la dernière finit à la fin légale', () => {
    const { tranches } = creneau(calculerMomentIdeal(entree()));

    expect(tranches.map((t) => iso(t.debut))).toEqual(['12:20', '13:00', '14:00', '15:00', '16:00', '17:00'].map((h) => `2026-10-24T${h}:00.000Z`));
    expect(tranches.slice(0, -1).map((t) => t.fin.getTime())).toEqual(tranches.slice(1).map((t) => t.debut.getTime()));
    expect(tranches.at(-1)!.fin.getTime()).toBe(LEGALES.fin.getTime());
    expect(tranches.map((t) => t.niveau)).toEqual(['faible', 'faible', 'moyen', 'bon', 'bon', 'bon']);
    expect(tranches.map((t) => t.lumiere)).toEqual(['forte', 'forte', 'moyenne', 'faible', 'faible', 'faible']);
  });

  it('critère 5 : given 5 h du matin, when on calcule, then aucune tranche ne commence avant le début des heures légales', () => {
    const r = creneau(calculerMomentIdeal(entree({ maintenant: A_5H })));

    expect(r.tranches[0].debut.getTime()).toBe(LEGALES.debut.getTime());
    expect(r.tranches.every((t) => t.debut >= LEGALES.debut && t.fin <= LEGALES.fin && t.fin > t.debut)).toBe(true);
  });

  it('critère 1 : given deux suites d’heures « Bon » de même score, when on choisit, then la plus longue est retenue (8 h 03 – 11 h)', () => {
    const r = creneau(calculerMomentIdeal(entree({ maintenant: A_5H })));

    expect(r.creneau.debut.getTime()).toBe(LEGALES.debut.getTime());
    expect(iso(r.creneau.fin)).toBe('2026-10-24T09:00:00.000Z');
  });

  it('critère 1 : given une suite du matin plus longue mais moins bonne que celle du soir, when on choisit, then celle du soir est retenue', () => {
    const ventCalmeLeMatin = previsions((h) => (h.getUTCHours() < 10 ? { vent: 5 } : {}));

    const r = creneau(calculerMomentIdeal(entree({ maintenant: A_5H, previsions: ventCalmeLeMatin })));

    expect(iso(r.creneau.debut)).toBe('2026-10-24T15:00:00.000Z');
  });

  it('critère 4 : given les mêmes prévisions, when l’espèce est la perche, then le créneau est de jour (14 h 20 – 17 h) et 17 h est « moyen »', () => {
    const r = creneau(calculerMomentIdeal(entree({ espece: PERCHE })));

    expect(r.creneau.debut.getTime()).toBe(A_14H20.getTime());
    expect(iso(r.creneau.fin)).toBe('2026-10-24T15:00:00.000Z');
    expect(r.tranches.find((t) => iso(t.debut) === '2026-10-24T15:00:00.000Z')!.niveau).toBe('moyen');
  });

  it('critère 2 : given un ciel couvert, when on calcule, then la lumière est assombrie d’un cran et le créneau commence à 16 h', () => {
    const r = creneau(calculerMomentIdeal(entree({ previsions: previsions({ nuages: 70 }) })));

    expect(iso(r.creneau.debut)).toBe('2026-10-24T14:00:00.000Z');
    expect(r.creneau.pointe).toMatchObject({ lumiere: 'faible', cielCouvert: true, nuages: 70 });
    expect(r.tranches[0].lumiere).toBe('moyenne');
  });

  it('critère 2 : given la tranche de pointe, when on la lit, then elle porte les conditions de l’heure utilisée par le calcul', () => {
    const r = creneau(calculerMomentIdeal(entree({ previsions: previsions((h) => (h.getUTCHours() === 15 ? { vent: 18, pressionTendance48h: -9 } : {})) })));

    expect(r.creneau.pointe).toMatchObject({ vent: 18, pressionTendance48h: -9, nuages: 0 });
  });

  it.each([
    [0.25, 'bon'],
    [0.2499, 'moyen'],
  ])('critère 1 : given un score au seuil (lumière %s), when on le classe, then le niveau est « %s »', (lumiere, niveau) => {
    const r = calculerMomentIdeal(
      entree({ espece: fiche('X', [12, 24], [6, 12], [0, 6], [lumiere, lumiere, lumiere]), reglages: { ...REGLAGES, poids: { lumiere: 1, vent: 1, pression: 1 } } }),
    );
    if (r.statut !== 'creneau' && r.statut !== 'aucun') throw new Error(r.statut);

    expect(r.tranches[0].niveau).toBe(niveau);
  });

  it.each([
    ['ralentie', 8, 0.85],
    ['presque nulle', 3, 0.3],
    ['au-dessus de la plage active', 25, 0.85],
  ])('critère 4 : given une eau qui rend l’activité « %s » (%s °C), when on calcule, then le score est multiplié par %s', (_bande, tempEau, facteur) => {
    const r = calculerMomentIdeal(entree({ tempEau }));
    if (r.statut !== 'creneau' && r.statut !== 'aucun') throw new Error(r.statut);

    expect(r.tranches.at(-1)!.score).toBeCloseTo(facteur, 6);
  });
});

describe('calculerMomentIdeal : données manquantes', () => {
  it('critère 2 : given une température de l’eau inconnue, when on calcule, then elle est ignorée et listée dans « manquantes »', () => {
    const r = creneau(calculerMomentIdeal(entree({ tempEau: null })));

    expect(r.manquantes).toEqual(['temperature']);
    expect(iso(r.creneau.debut)).toBe('2026-10-24T15:00:00.000Z');
    expect(r.creneau.pointe.score).toBeCloseTo(1, 6);
  });

  it('critère 2 : given une tendance de pression absente sur une heure, when on calcule, then « pression » est listée et retirée de la moyenne de cette heure', () => {
    const r = creneau(calculerMomentIdeal(entree({ previsions: previsions((h) => (h.getUTCHours() === 14 ? { pressionTendance48h: null } : {})) })));

    expect(r.manquantes).toEqual(['pression']);
    expect(r.tranches[2].score).toBeCloseTo((3 * 0.5 + 1) / 4, 6);
  });

  it('critère 4 : given une espèce sans préférence de lumière, when on calcule, then « lumiere » est listée', () => {
    const r = calculerMomentIdeal(entree({ espece: fiche('X', [12, 24], [6, 12], [0, 6]) }));
    if (r.statut !== 'creneau' && r.statut !== 'aucun') throw new Error(r.statut);

    expect(r.manquantes).toContain('lumiere');
  });
});

describe('calculerMomentIdeal : pas de créneau', () => {
  it.each([
    ['temperature', { espece: SILURE, tempEau: 11 }],
    ['vent', { previsions: previsions({ vent: 35, pressionTendance48h: 0 }) }],
    ['lumiere', { espece: PERCHE, maintenant: new Date('2026-10-24T15:30:00Z'), previsions: previsions({ vent: 5, pressionTendance48h: 0 }) }],
    ['pression', { previsions: previsions({ pressionTendance48h: 7 }), espece: fiche('X', [12, 24], [6, 12], [0, 6], [0.8, 0.8, 0.8]) }],
  ] satisfies [string, Partial<EntreeMomentIdeal>][])('critère 6 : given aucune heure « Bon », when le frein principal est « %s », then le résultat est « aucun » avec ce frein et les niveaux', (frein, surcharge) => {
    const r = aucun(calculerMomentIdeal(entree(surcharge)));

    expect(r.frein).toBe(frein);
    expect(r.tranches.length).toBeGreaterThan(0);
    expect(r.tranches.every((t) => t.niveau !== 'bon')).toBe(true);
  });

  it.each([
    ['à la fin des heures légales', LEGALES.fin],
    ['après la fin des heures légales', new Date('2026-10-24T18:30:00Z')],
  ])('critère 6 : given %s, when on calcule, then le résultat est « termine », même sans prévisions', (_cas, maintenant) => {
    expect(calculerMomentIdeal(entree({ maintenant, previsions: [] }))).toEqual({ statut: 'termine' });
  });

  it('critère 8 : given une heure restante sans prévision, when on calcule, then le résultat est « previsions insuffisantes », sans créneau inventé', () => {
    const trou = previsions().filter((h) => h.heure.getUTCHours() !== 16);

    expect(calculerMomentIdeal(entree({ previsions: trou }))).toEqual({ statut: 'previsions insuffisantes' });
  });

  it('critère 8 : given aucune prévision, when on calcule, then le résultat est « previsions insuffisantes »', () => {
    expect(calculerMomentIdeal(entree({ previsions: [] }))).toEqual({ statut: 'previsions insuffisantes' });
  });
});

describe('fermetureDuJour (PLAN §6)', () => {
  const BROCHET = { fermetureNationale2e: true, fermetureAvecBrochet: true, verifDepartementPrintemps: false };
  const AUTRE = { fermetureNationale2e: false, fermetureAvecBrochet: true, verifDepartementPrintemps: false };
  const jour = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()];

  it('critère 5 : given un spot de 1re catégorie le 10/02/2027, when on demande la fermeture, then elle est « categorie » jusqu’à la réouverture du 13/03/2027', () => {
    const f = fermetureDuJour(AUTRE, 1, new Date(2027, 1, 10, 14));

    expect(f?.type).toBe('categorie');
    expect(f?.type === 'categorie' && jour(f.reouverture)).toEqual([2027, 3, 13]);
  });

  it('critère 5 : given le brochet en 2e catégorie le 10/02/2027, when on demande la fermeture, then elle est « espece » jusqu’au 23/04/2027', () => {
    const f = fermetureDuJour(BROCHET, 2, new Date(2027, 1, 10, 14));

    expect(f?.type).toBe('espece');
    expect(f?.type === 'espece' && jour(f.fin)).toEqual([2027, 4, 23]);
  });

  it.each([
    ['une espèce seulement « probablement fermée »', AUTRE, 2 as const, new Date(2027, 1, 10)],
    ['le brochet en 2e catégorie hors fermeture', BROCHET, 2 as const, new Date(2026, 9, 24)],
    ['un spot de 1re catégorie en saison', AUTRE, 1 as const, new Date(2027, 3, 6)],
  ])('critère 5 : given %s, when on demande la fermeture, then il n’y en a pas', (_cas, espece, categorie, date) => {
    expect(fermetureDuJour(espece, categorie, date)).toBeNull();
  });
});
