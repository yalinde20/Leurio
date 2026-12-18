/*
 * US 71 : les poids du moteur sont recalculés à partir des retours anonymes.
 * Contrat : src/app/core/engine/poids-publies.ts (TypeScript pur) exporte FACTEURS_RECALCULES, SEUIL_RETOURS,
 * Retour, recalculerPoids, retourDepuisFeedback, retourDepuisPriseAnonyme et validerPoidsPublies.
 */
import { FACTEURS_RECALCULES, Retour, recalculerPoids, retourDepuisFeedback, retourDepuisPriseAnonyme, SEUIL_RETOURS, validerPoidsPublies } from './poids-publies';
import embarques from '../../../assets/data/engine-weights.json';
import type { PoidsMoteur } from './scorer';

const EMB = embarques as never as PoidsMoteur;

/** `total` retours où `facteur` est actif, dont `utiles` utiles. */
function retours(facteur: string, total: number, utiles: number): Retour[] {
  return Array.from({ length: total }, (_, i) => ({ utile: i < utiles, facteurs: [facteur] }));
}

describe('poids publiés : recalcul (US 71)', () => {
  it('le contrat expose les six facteurs recalculés et un seuil de 30 retours', () => {
    expect([...FACTEURS_RECALCULES]).toEqual(['temperature', 'saison', 'clarte', 'luminosite', 'pression', 'lune']);
    expect(SEUIL_RETOURS).toBe(30);
  });

  it('critère 1 : given assez de retours utiles pour la température, when on recalcule, then le poids vaut embarqué × 2 × (utiles+1)/(total+2), arrondi à 3 décimales', () => {
    const p = recalculerPoids(EMB, retours('temperature', 40, 30));
    expect(p.temperature).toBe(Math.round(3 * 2 * (31 / 42) * 1000) / 1000);
  });

  it('critère 1 : given assez de retours, when on recalcule, then le poids reste dans [embarqué/2, embarqué×2]', () => {
    expect(recalculerPoids(EMB, retours('saison', 40, 0)).saison).toBe(1);
    expect(recalculerPoids(EMB, retours('saison', 40, 40)).saison).toBeLessThanOrEqual(4);
    expect(recalculerPoids(EMB, retours('saison', 40, 40)).saison).toBeGreaterThan(2);
  });

  it('critère 1 : given assez de retours pour un seul facteur, when on recalcule, then seuils, phases de lune et pénalité sont recopiés de l\'embarqué', () => {
    const p = recalculerPoids(EMB, retours('clarte', 35, 35));
    expect(p.seuilPression).toBe(EMB.seuilPression);
    expect(p.seuilCielCouvert).toBe(EMB.seuilCielCouvert);
    expect(p.phasesLuneBonus).toEqual(EMB.phasesLuneBonus);
    expect(p.penaliteDifficulte).toBe(EMB.penaliteDifficulte);
  });

  it('critère 2 : given moins de 30 retours pour une règle, when on recalcule, then le poids d\'origine est conservé', () => {
    const p = recalculerPoids(EMB, [...retours('temperature', 29, 29), ...retours('pression', 5, 0)]);
    expect(p.temperature).toBe(EMB.temperature);
    expect(p.pression).toBe(EMB.pression);
  });

  it('critère 2 : given aucun retour, when on recalcule, then tous les poids sont ceux de l\'embarqué', () => {
    expect(recalculerPoids(EMB, [])).toEqual(EMB);
  });

  it('critère 2 : given un seuil personnalisé, when il est atteint, then le facteur est recalculé', () => {
    const p = recalculerPoids(EMB, retours('lune', 10, 10), 10);
    expect(p.lune).not.toBe(EMB.lune);
  });
});

describe('poids publiés : retours depuis les documents anonymes (US 71)', () => {
  const feedback = {
    utile: true,
    conditions: { tempEau: 12, vent: 10, debitTendance: 'normal', pressionTendance48h: -8, departement: '49' },
    date: '2026-11-09T10:00:00.000Z',
  };

  it('given un feedback complet, when on le convertit, then saison, température, clarté et pression sont actifs', () => {
    const r = retourDepuisFeedback(feedback, 5);
    expect(r?.utile).toBe(true);
    expect([...(r?.facteurs ?? [])].sort()).toEqual(['clarte', 'pression', 'saison', 'temperature']);
  });

  it('given un feedback sans température, débit inconnu et pression stable, when on le convertit, then seule la saison est active', () => {
    const r = retourDepuisFeedback(
      { ...feedback, utile: false, conditions: { ...feedback.conditions, tempEau: null, debitTendance: 'inconnu', pressionTendance48h: 2 } },
      5,
    );
    expect(r).toEqual({ utile: false, facteurs: ['saison'] });
  });

  it('given une pression exactement au seuil, when on convertit, then la pression est active', () => {
    expect(retourDepuisFeedback({ ...feedback, conditions: { ...feedback.conditions, pressionTendance48h: 5 } }, 5)?.facteurs).toContain('pression');
  });

  it('given un feedback mal formé, when on le convertit, then le résultat est null', () => {
    expect(retourDepuisFeedback({}, 5)).toBeNull();
    expect(retourDepuisFeedback({ utile: 'oui', conditions: null }, 5)).toBeNull();
  });

  // Forme réelle des prisesAnonymes (prises.service.ts) : conditions { tempEau, vent, pression, nuages, lune, departement? } | null, date 'AAAA-MM-JJ'.
  const prise = {
    espece: 'brochet',
    tailleCm: 60,
    conditions: { tempEau: 12, vent: 10, pression: 1012, nuages: 40, lune: 'Pleine lune', departement: '49' },
    date: '2026-11-09',
  };

  it('given une prise anonyme avec température, when on la convertit, then c\'est un retour utile avec saison et température, sans clarté ni pression (champs absents)', () => {
    const r = retourDepuisPriseAnonyme(prise, 5);
    expect(r?.utile).toBe(true);
    expect(r?.facteurs).toEqual(expect.arrayContaining(['saison', 'temperature']));
    expect(r?.facteurs).not.toContain('clarte');
    expect(r?.facteurs).not.toContain('pression');
  });

  it('given une prise anonyme sans conditions, when on la convertit, then seule la saison est active', () => {
    expect(retourDepuisPriseAnonyme({ ...prise, conditions: null }, 5)).toEqual({ utile: true, facteurs: ['saison'] });
  });

  it('given une prise anonyme mal formée, when on la convertit, then le résultat est null', () => {
    expect(retourDepuisPriseAnonyme({}, 5)).toBeNull();
    expect(retourDepuisPriseAnonyme({ espece: 'brochet', date: 'hier' }, 5)).toBeNull();
  });
});

describe('poids publiés : validation (US 71)', () => {
  const valide = () => ({ ...EMB, temperature: 4, saison: 2.5 });

  it('critère 5 : given un poids publié dans les bornes, when on le valide, then il est retenu', () => {
    expect(validerPoidsPublies(valide(), EMB)?.temperature).toBe(4);
  });

  it('critère 5 : given un poids hors bornes (trop haut ou trop bas), when on le valide, then il est ignoré (null)', () => {
    expect(validerPoidsPublies({ ...valide(), temperature: 6.01 }, EMB)).toBeNull();
    expect(validerPoidsPublies({ ...valide(), temperature: 1.49 }, EMB)).toBeNull();
  });

  it('critère 5 : given un poids non fini, nul, négatif ou non numérique, when on le valide, then il est ignoré', () => {
    for (const mauvais of [0, -1, NaN, Infinity, '3', null]) {
      expect(validerPoidsPublies({ ...valide(), saison: mauvais }, EMB)).toBeNull();
    }
  });

  it('critère 5 : given un facteur manquant, when on le valide, then il est ignoré', () => {
    const { lune: _lune, ...sansLune } = valide();
    expect(validerPoidsPublies(sansLune, EMB)).toBeNull();
  });

  it('critère 5 : given une pénalité de difficulté positive ou absente, when on la valide, then elle est ignorée', () => {
    expect(validerPoidsPublies({ ...valide(), penaliteDifficulte: 1 }, EMB)).toBeNull();
    expect(validerPoidsPublies({ ...valide(), penaliteDifficulte: 0 }, EMB)).toBeNull();
    const { penaliteDifficulte: _p, ...sans } = valide();
    expect(validerPoidsPublies(sans, EMB)).toBeNull();
  });

  it('critère 5 : given une valeur qui n\'est pas un objet, when on la valide, then elle est ignorée', () => {
    for (const brut of [null, undefined, 'x', 42, []]) expect(validerPoidsPublies(brut, EMB)).toBeNull();
  });

  it('critère 5 : given un fichier publié qui change les seuils, when on le valide, then seuils et phases de lune viennent de l\'embarqué', () => {
    const p = validerPoidsPublies({ ...valide(), seuilPression: 99, seuilCielCouvert: 1, phasesLuneBonus: ['Premier quartier'] }, EMB);
    expect(p?.seuilPression).toBe(EMB.seuilPression);
    expect(p?.seuilCielCouvert).toBe(EMB.seuilCielCouvert);
    expect(p?.phasesLuneBonus).toEqual(EMB.phasesLuneBonus);
  });
});
