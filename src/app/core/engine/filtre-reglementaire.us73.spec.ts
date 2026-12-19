// US 73, critère 3 : pendant la fermeture du brochet, les 3 nouvelles cuillères (interditFermetureBrochet) sont écartées
// du conseil avec l'explication. Contenu réel, aucun double.
import { Conditions } from './conditions';
import { ContenuMoteur, PoidsMoteur, conseiller, recommander } from './scorer';
import { etatReglementaire } from '../regulation/calendar';
import { Animation, Couleur, Espece, TypeLeurre } from '../data/catalog.types';
import poidsReels from '../../../assets/data/engine-weights.json';
import especesReelles from '../../../assets/data/species.json';
import typesReels from '../../../assets/data/lure-types.json';
import animationsReelles from '../../../assets/data/techniques.json';
import couleursReelles from '../../../assets/data/couleurs.json';

const POIDS: PoidsMoteur = poidsReels;
const CONTENU: ContenuMoteur = {
  especes: especesReelles as unknown as Espece[],
  typesLeurres: typesReels as unknown as TypeLeurre[],
  animations: animationsReelles as unknown as Animation[],
  couleurs: couleursReelles as unknown as Couleur[],
};
const NOUVEAUX = ['cuillere-tournante-plume', 'cuillere-lourde', 'cuillere-ondulante-verticale'];
const SEULEMENT_NOUVEAUX: ContenuMoteur = {
  ...CONTENU,
  typesLeurres: CONTENU.typesLeurres.filter((t) => NOUVEAUX.includes(t.id)),
};
const DANS_LA_FERMETURE = new Date(2026, 2, 1);
const EXPLICATION = "Brochet fermé : certains leurres sont interdits jusqu'au 24/04";

const conditions = (categorie: 1 | 2 | null): Conditions => ({
  tempEau: 10,
  sourceTempEau: 'saisie',
  debitTendance: 'normal',
  pressionTendance48h: null,
  nuages: null,
  vent: null,
  moment: 'jour',
  saison: 'printemps',
  categorie,
  departement: '44',
  niveau: 'debutant',
});

describe('US 73 : conseiller, fermeture du brochet et nouvelles cuillères', () => {
  it('précondition : given les types du catalogue, when on les lit, then les 3 nouvelles cuillères existent et sont interdites pendant la fermeture du brochet', () => {
    for (const id of NOUVEAUX) {
      const type = CONTENU.typesLeurres.find((t) => t.id === id);
      expect(type, `type ${id} absent`).toBeDefined();
      expect(type?.interditFermetureBrochet).toBe(true);
    }
  });

  // Le moteur ne garde que 3 conseils : chaque cuillère est vérifiée seule, pour qu'aucune ne soit écartée par le plafond du top 3.
  for (const id of NOUVEAUX) {
    it(`précondition : given un contenu réduit à « ${id} », when le moteur calcule sans filtre, then elle est proposée`, () => {
      const seule = { ...SEULEMENT_NOUVEAUX, typesLeurres: SEULEMENT_NOUVEAUX.typesLeurres.filter((t) => t.id === id) };
      expect(seule.typesLeurres).toHaveLength(1);
      expect(recommander(conditions(2), seule, POIDS).map((c) => c.typeId)).toContain(id);
    });
  }

  for (const categorie of [2, null] as const) {
    it(`critère 3 : given la fermeture du brochet (catégorie ${categorie ?? 'inconnue'}), when je consulte le conseil, then aucune nouvelle cuillère n'est proposée et l'explication le dit`, () => {
      const c = conditions(categorie);
      expect(CONTENU.typesLeurres.map((t) => t.id)).toEqual(expect.arrayContaining(NOUVEAUX));
      const { conseils, explications } = conseiller(c, CONTENU, POIDS, etatReglementaire(c.categorie, DANS_LA_FERMETURE));
      expect(conseils.length).toBeGreaterThan(0);
      for (const id of NOUVEAUX) expect(conseils.map((x) => x.typeId), id).not.toContain(id);
      expect(explications.some((e) => e.startsWith(EXPLICATION))).toBe(true);
    });

    it(`critère 3 : given la fermeture du brochet (catégorie ${categorie ?? 'inconnue'}) et un contenu réduit aux 3 nouvelles cuillères, when je consulte le conseil, then elles sont toutes écartées`, () => {
      const c = conditions(categorie);
      expect(CONTENU.typesLeurres.map((t) => t.id)).toEqual(expect.arrayContaining(NOUVEAUX));
      const { conseils, explications } = conseiller(c, SEULEMENT_NOUVEAUX, POIDS, etatReglementaire(c.categorie, DANS_LA_FERMETURE));
      expect(conseils).toEqual([]);
      expect(explications.some((e) => e.startsWith(EXPLICATION))).toBe(true);
    });
  }
});
