import type { Espece } from '../../core/data/catalog.types';
import { attenteCreneau, auNom, duNom, leNom, messageFermeture, mentionPrevisions } from './moment-ideal-format';

const espece = (nom: string, genre: 'm' | 'f') => ({ nom, genre }) as Espece;
const a = (heure: string) => new Date(`2026-10-24T${heure}:00Z`);

describe('articles et élisions (US 125)', () => {
  it.each([
    ['Sandre', 'm', 'le sandre', 'du sandre', 'au sandre'],
    ['Perche', 'f', 'la perche', 'de la perche', 'à la perche'],
    ['Aspe', 'm', 'l’aspe', 'de l’aspe', 'à l’aspe'],
  ] as const)('%s', (nom, genre, le, du, au) => {
    const e = espece(nom, genre);
    expect([leNom(e), duNom(e), auNom(e)]).toEqual([le, du, au]);
  });

  it('accorde la fermeture au féminin', () => {
    const message = messageFermeture({ type: 'espece', fin: new Date(2027, 3, 23) }, espece('Perche', 'f'));
    expect(message.titre).toBe('Pêche de la perche fermée aujourd’hui');
    expect(message.texte).toContain('la perche est fermée jusqu’au vendredi 23 avril 2027');
  });
});

describe('attenteCreneau', () => {
  const creneau = (debut: string, fin: string) => ({ debut: a(debut), fin: a(fin), pointe: null as never });

  it.each([
    ['13:00', 'dans 40 min'],
    ['14:20', 'dans 2 h'],
    ['14:25', 'dans 2 h 05'],
    ['12:20', 'en ce moment'],
  ])('un début à %s vu à 12:20 : « %s »', (debut, attendu) => {
    expect(attenteCreneau(creneau(debut, '15:00'), a('12:20'), a('17:28'))).toBe(attendu);
  });
});

describe('mentionPrevisions', () => {
  it('dit l’heure pleine de la lecture, et d’où viennent les prévisions', () => {
    expect(mentionPrevisions(a('05:47'), false, false)).toBe('Prévisions du 24/10 à 7 h');
    expect(mentionPrevisions(a('05:47'), true, false)).toBe('Prévisions mises à jour le 24/10 à 7 h');
    expect(mentionPrevisions(a('05:47'), true, true)).toBe('Hors ligne : prévisions mises à jour le 24/10 à 7 h');
  });
});
