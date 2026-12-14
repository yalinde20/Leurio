import { lireTaille } from './prise-feuille.component';

describe('lireTaille', () => {
  it.each([
    ['52', 52],
    [' 52,5 ', 52.5],
    ['52.5', 52.5],
  ])('given « %s », when je lis la taille, then elle vaut %s cm', (texte, attendu) => {
    expect(lireTaille(texte)).toBe(attendu);
  });

  it.each(['', 'abc', '0', '-3', '301', '5 2', '1e2'])('given « %s », when je lis la taille, then elle est refusée', (texte) => {
    expect(lireTaille(texte)).toBeNull();
  });
});
