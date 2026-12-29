import { finDesPrevisions, JourCompare, joursConsultes, meilleurJour } from './prochains-jours';

describe('joursConsultes (US 126)', () => {
  it('given un passage de mois et d’année, when on liste les jours, then les trois jours civils se suivent', () => {
    expect(joursConsultes('2026-12-30')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
  });
});

describe('finDesPrevisions (US 126)', () => {
  it.each([
    ['à l’heure d’hiver', '2026-12-29T10:00:00Z', '2026-12-31T22:00:00.000Z'],
    ['au retour à l’heure d’hiver', '2026-10-24T12:20:00Z', '2026-10-26T22:00:00.000Z'],
    ['au passage à l’heure d’été', '2027-03-26T13:20:00Z', '2027-03-28T21:00:00.000Z'],
    ['juste après minuit à Paris', '2026-10-23T22:30:00Z', '2026-10-26T22:00:00.000Z'],
  ])('given un moment %s, when on demande la fin, then c’est la dernière heure pleine du 3e jour à Paris', (_cas, maintenant, fin) => {
    expect(finDesPrevisions(new Date(maintenant)).toISOString()).toBe(fin);
  });
});

describe('meilleurJour (US 126)', () => {
  const jour = (niveau: JourCompare['niveau'], surplus: number, probablementFerme = false): JourCompare => ({ niveau, surplus, probablementFerme });

  it.each<[string, (JourCompare | null)[], number | null]>([
    ['le niveau l’emporte sur le surplus', [jour('moyen', 900), jour('bon', 1)], 1],
    ['un jour sûr passe avant un jour probablement fermé', [jour('bon', 900, true), jour('bon', 1)], 1],
    ['le niveau l’emporte sur la sûreté', [jour('moyen', 1), jour('bon', 1, true)], 1],
    ['puis le plus grand surplus', [jour('bon', 1), jour('bon', 2)], 1],
    ['à égalité, le plus proche', [jour('bon', 2), jour('bon', 2)], 0],
    ['les jours sans créneau sont ignorés', [null, null, jour('moyen', 0)], 2],
    ['aucun créneau : aucun jour', [null, null, null], null],
  ])('given des jours, when on les compare, then %s', (_cas, jours, attendu) => {
    expect(meilleurJour(jours)).toBe(attendu);
  });
});
