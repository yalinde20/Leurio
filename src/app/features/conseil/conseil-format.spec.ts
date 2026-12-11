import type { Animation, Couleur, Espece, FamilleLeurre, TypeLeurre } from '../../core/data/catalog.types';
import type { Correspondance, LeurreDeBoite, PlageTaille } from '../../core/engine/matcher';
import type { Conseil } from '../../core/engine/scorer';
import {
  AUCUNE_REGLE,
  cransDeVitesse,
  detailDuConseil,
  formaterPoidsTete,
  formaterTaille,
  identiteDuLeurre,
  libelleTaille,
  libelleTrajectoire,
  ligneDeLaBoite,
  lireTempSaisie,
  premierePhrase,
  profondeurDe,
} from './conseil-format';

describe('premierePhrase', () => {
  it('given plusieurs phrases, when on extrait, then seule la première reste', () => {
    expect(premierePhrase('À 11,5 °C, elle est lente. Autre phrase.')).toBe(
      'À 11,5 °C, elle est lente.',
    );
  });
  it('given une seule phrase, when on extrait, then elle est rendue entière', () => {
    expect(premierePhrase('Une seule phrase.')).toBe('Une seule phrase.');
    expect(premierePhrase('Sans point final')).toBe('Sans point final');
  });
});

describe('taille du leurre', () => {
  it('given des cm, when on formate, then « Taille » et « 8 cm »', () => {
    expect(libelleTaille({ valeur: 8, unite: 'cm' })).toBe('Taille');
    expect(formaterTaille({ valeur: 8, unite: 'cm' })).toBe('8 cm');
  });
  it('given des grammes, when on formate, then « Poids » et « 10 g »', () => {
    expect(libelleTaille({ valeur: 10, unite: 'g' })).toBe('Poids');
    expect(formaterTaille({ valeur: 10, unite: 'g' })).toBe('10 g');
  });
});

describe('lireTempSaisie', () => {
  it.each([
    ['9', 9],
    ['12,5', 12.5],
    ['12.5', 12.5],
    [' 7 ', 7],
    ['0', 0],
    ['35', 35],
    ['-0', 0],
    ['+9', 9],
  ])('given « %s », then %s', (texte, attendu) => {
    expect(lireTempSaisie(texte)).toBe(attendu);
  });

  it.each([[''], ['   '], ['abc'], ['12abc'], ['1,2,3'], ['-0,5'], ['35,1'], ['42'], ['Infinity'], ['1e1'], ['0x10'], ['12.'], [',5']])(
    'given « %s », then null',
    (texte) => {
      expect(lireTempSaisie(texte)).toBeNull();
    },
  );
});

describe('formaterPoidsTete (US 86)', () => {
  it('given une gamme [5, 10], when on la formate, then « 5 à 10 g » avec une espace insécable avant l\'unité', () => {
    expect(formaterPoidsTete([5, 10])).toBe('5 à 10 g');
  });

  it('given une gamme décimale, when on la formate, then la virgule française est utilisée', () => {
    expect(formaterPoidsTete([1.5, 3.5])).toBe('1,5 à 3,5 g');
  });
});

describe('detailDuConseil (US 86)', () => {
  const contenu = {
    types: [
      { id: 'shad', nom: 'Shad', poidsTeteG: [5, 10] },
      { id: 'lipless', nom: 'Lipless' },
    ] as unknown as TypeLeurre[],
    animations: [{ id: 'tiree', nom: 'Tirée-relâchée' }] as unknown as Animation[],
    couleurs: [{ id: 'gardon', nom: 'Gardon' }] as Couleur[],
    especes: [{ code: 'SAN', nom: 'Sandre', postes: ['cassures', 'fond'] }] as unknown as Espece[],
  };
  const conseil: Conseil = {
    typeId: 'shad',
    techniqueId: 'tiree',
    especeCode: 'SAN',
    score: 1,
    pourquoi: ['Une phrase.', 'Une autre.'],
    couleur: 'gardon',
    taille: { valeur: 8, unite: 'cm' },
  };

  it('given un type avec poidsTeteG, when on compose le détail, then noms, poids de tête, postes et phrases sont renseignés', () => {
    expect(detailDuConseil(1, conseil, contenu)).toEqual({
      rang: 1,
      type: 'Shad',
      animationId: 'tiree',
      animation: 'Tirée-relâchée',
      famille: null,
      zone: 'mi-eau',
      espece: 'Sandre',
      couleur: 'Gardon',
      taille: { libelle: 'Taille', valeur: '8 cm' },
      poidsTete: '5 à 10 g',
      postes: 'cassures, fond',
      pourquoi: ['Une phrase.', 'Une autre.'],
    });
  });

  it('given une famille et une zone de nage dans le contenu, when on compose le détail, then la famille du type et sa zone sont reprises (US 297)', () => {
    const souples = { id: 'souples', nom: 'Souples', pictogramme: 'pictogrammes/souples.svg' } as FamilleLeurre;
    const types = [{ id: 'shad', nom: 'Shad', famille: 'souples', zoneNage: 'fond' }] as unknown as TypeLeurre[];
    const d = detailDuConseil(1, conseil, { ...contenu, types, familles: [souples, { ...souples, id: 'durs' }] });
    expect(d.famille).toBe(souples);
    expect(d.zone).toBe('fond');
  });

  it('given un type absent du contenu, when on compose le détail, then pas de famille et la zone du milieu (US 297)', () => {
    const d = detailDuConseil(1, { ...conseil, typeId: 'inconnu' }, { ...contenu, familles: [] });
    expect(d.famille).toBeNull();
    expect(d.zone).toBe('mi-eau');
  });

  it('given un type sans poidsTeteG et aucune règle, when on compose le détail, then pas de poids de tête et la phrase par défaut', () => {
    const d = detailDuConseil(2, { ...conseil, typeId: 'lipless', pourquoi: [] }, contenu);
    expect(d.poidsTete).toBeNull();
    expect(d.pourquoi).toEqual([AUCUNE_REGLE]);
  });

  it('given une espèce absente du contenu, when on compose le détail, then ni espèce ni postes', () => {
    const d = detailDuConseil(1, { ...conseil, especeCode: 'XXX' }, contenu);
    expect(d.espece).toBeNull();
    expect(d.postes).toBeNull();
  });
});

describe('ligneDeLaBoite', () => {
  const types = [
    { id: 'shad', nom: 'Shad', article: 'un', tailleCm: [7, 12] },
    { id: 'cuiller', nom: 'Cuillère tournante', article: 'une', poidsG: [3, 10] },
    { id: 'lipless', nom: 'Lipless (vibrant sans bavette)', article: 'un', poidsG: [7, 21] },
    { id: 'ver', nom: 'Ver souple finesse', article: 'un' },
  ] as unknown as TypeLeurre[];
  const couleurs = [{ id: 'gardon', nom: 'Gardon' }] as Couleur[];
  const contenu = { types, couleurs };
  const leurre = (typeId: string, tailleCm: number, poidsG: number, couleur: string): LeurreDeBoite => ({
    id: 'a1',
    typeId,
    tailleCm,
    poidsG,
    couleur,
  });
  const manque = (typeId: string, plage: PlageTaille | null, couleur = 'gardon'): Correspondance => ({
    statut: 'il-te-manque',
    typeId,
    plage,
    couleur,
  });

  it('given un leurre de la boîte du type conseillé, when on formate, then « Dans ta boîte : » et le type, la taille, la couleur saisie', () => {
    expect(ligneDeLaBoite({ statut: 'dans-ta-boite', typeId: 'shad', leurre: leurre('shad', 7.5, 9, 'Noir Pailleté') }, contenu)).toEqual({
      manque: false,
      libelle: 'Dans ta boîte :',
      texte: `Shad 7,5 cm Noir Pailleté`,
    });
  });

  it('given une substitution, when on formate, then « À la place, dans ta boîte : » et le type du leurre de la boîte', () => {
    const ligne = ligneDeLaBoite({ statut: 'substitution', typeId: 'shad', leurre: leurre('cuiller', 6, 7, 'argent') }, contenu);
    expect(ligne.libelle).toBe('À la place, dans ta boîte :');
    expect(ligne.texte).toBe(`Cuillère tournante 7 g argent`);
  });

  it('given un leurre dont le type est inconnu, when on formate, then l’identifiant du type et la taille en cm', () => {
    const ligne = ligneDeLaBoite({ statut: 'dans-ta-boite', typeId: 'x', leurre: leurre('x', 5, 3, 'rouge') }, contenu);
    expect(ligne.texte).toBe(`x 5 cm rouge`);
  });

  it('given un type manquant avec plage, when on formate, then article, nom en minuscule initiale, plage et couleur en minuscules', () => {
    expect(ligneDeLaBoite(manque('shad', { min: 7, max: 12, unite: 'cm' }), contenu)).toEqual({
      manque: true,
      libelle: 'Il te manque :',
      texte: `un shad 7–12 cm couleur gardon`,
    });
    expect(ligneDeLaBoite(manque('cuiller', { min: 3, max: 10, unite: 'g' }), contenu).texte).toBe(`une cuillère tournante 3–10 g couleur gardon`);
  });

  it('given un nom avec parenthèses, when il manque, then seule la première lettre passe en minuscule', () => {
    expect(ligneDeLaBoite(manque('lipless', { min: 7, max: 21, unite: 'g' }), contenu).texte).toBe(
      `un lipless (vibrant sans bavette) 7–21 g couleur gardon`,
    );
  });

  it('given un type sans plage et une couleur inconnue, when il manque, then pas de plage et l’identifiant de la couleur', () => {
    expect(ligneDeLaBoite(manque('ver', null, 'rose-fluo'), contenu).texte).toBe('un ver souple finesse couleur rose-fluo');
  });
});

describe('la fiche du combo (US 297)', () => {
  it.each([
    ['surface', 'Surface', 1],
    ['mi-eau', 'Mi-eau', 2],
    ['fond', 'Fond', 3],
  ] as const)('given la zone de nage « %s », when on lit la profondeur, then « %s » à %i cran(s) sur 3', (zone, libelle, crans) => {
    expect(profondeurDe(zone)).toEqual({ libelle, crans });
  });

  it.each([
    ['lent', 1],
    ['moyen', 2],
    ['rapide', 3],
  ] as const)('given le rythme « %s », when on lit la vitesse, then %i cran(s) sur 3', (rythme, crans) => {
    expect(cransDeVitesse(rythme)).toBe(crans);
  });

  const detail = (surcharge: Record<string, unknown>) =>
    ({ famille: { nom: 'Souples' }, taille: { libelle: 'Taille', valeur: '8 cm' }, couleur: 'Gardon', ...surcharge }) as Parameters<typeof identiteDuLeurre>[0];

  it('given une famille, une taille et une couleur, when on lit l\'identité, then « Souples · 8 cm · gardon »', () => {
    expect(identiteDuLeurre(detail({}))).toBe('Souples · 8 cm · gardon');
  });

  it('given une famille ou une taille absente, when on lit l\'identité, then elle est omise sans séparateur en trop', () => {
    expect(identiteDuLeurre(detail({ famille: null }))).toBe('8 cm · gardon');
    expect(identiteDuLeurre(detail({ taille: null }))).toBe('Souples · gardon');
    expect(identiteDuLeurre(detail({ famille: null, taille: null }))).toBe('gardon');
  });

  it('given les étapes d\'une technique, when on nomme la trajectoire, then les titres suivent l\'ordre du contenu', () => {
    expect(
      libelleTrajectoire([
        { titre: 'Lance', detail: 'a' },
        { titre: 'Laisse couler', detail: 'b' },
      ]),
    ).toBe('Trajectoire : 1, lance ; 2, laisse couler');
  });
});

describe('formaterDateObservations (US 72)', () => {
  it('given un instant UTC, when on le formate, then la date et l\'heure de Paris sont rendues avec l\'année', async () => {
    const { formaterDateObservations } = await import('./conseil-format');
    expect(formaterDateObservations(new Date('2026-10-27T17:00:00.000Z'))).toBe('27/10/2026 à 18 h');
    expect(formaterDateObservations(new Date('2026-12-01T08:30:00.000Z'))).toBe('01/12/2026 à 9 h 30');
  });
});
