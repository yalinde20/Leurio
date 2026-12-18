import { libelleNombrePrises } from './carnet-format';

describe('libelleNombrePrises', () => {
  it.each([
    [0, 'Aucune prise'],
    [1, '1 prise'],
    [2, '2 prises'],
    [12, '12 prises'],
  ])('given %i prise(s), when je les compte, then « %s »', (nombre, attendu) => {
    expect(libelleNombrePrises(nombre)).toBe(attendu);
  });
});
