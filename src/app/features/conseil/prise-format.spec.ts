import { quandPrise, resumerConditions } from './prise-format';

const MAINTENANT = new Date('2026-12-18T13:20:00Z');
const COND = { tempEau: 11.5, sourceTempEau: 'capteur' as const, pression: 1018, nuages: 80, vent: 12, lune: 'Premier croissant' };

describe('quandPrise', () => {
  it("given une prise du jour, when je la formate, then « Aujourd'hui, 9 h 05 »", () => {
    expect(quandPrise(new Date('2026-12-18T08:05:00Z'), MAINTENANT)).toBe("Aujourd'hui, 9 h 05");
  });
  it('given une prise de la veille, when je la formate, then « Hier, 7 h 30 »', () => {
    expect(quandPrise(new Date('2026-12-17T06:30:00Z'), MAINTENANT)).toBe('Hier, 7 h 30');
  });
  it('given une prise plus ancienne, when je la formate, then le jour est écrit', () => {
    expect(quandPrise(new Date('2026-12-06T15:10:00Z'), MAINTENANT)).toBe('Dimanche 6 déc., 16 h 10');
  });
  it("given une prise à 23 h 30 à Paris, when il est minuit passé, then c'est hier (jour de Paris, pas UTC)", () => {
    expect(quandPrise(new Date('2026-12-17T22:30:00Z'), new Date('2026-12-17T23:30:00Z'))).toBe('Hier, 23 h 30');
  });
});

describe('resumerConditions', () => {
  it('given des conditions complètes, when je les résume, then toutes les parties sont là', () => {
    const t = resumerConditions(COND)!.replace(/[\s\u00a0\u202f]/g, '');
    expect(t).toContain('Eau11,5°C·1018hPa');
    expect(t).toContain('vent12km/h·lunepremiercroissant');
  });
  it('given des conditions inconnues ou vides, when je les résume, then rien', () => {
    expect(resumerConditions(null)).toBeNull();
    expect(resumerConditions({ tempEau: null, sourceTempEau: null, pression: null, nuages: null, vent: null, lune: '' })).toBeNull();
  });
});
