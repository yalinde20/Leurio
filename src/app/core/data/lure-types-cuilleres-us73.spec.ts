// US 73 : plus de types de cuillères dans le catalogue (contenu seul). Plan §7 (contenu en JSON) et §9 (sources, dateVerif).
// Décision du propriétaire : exactement 3 types ajoutés, le catalogue passe de 26 à 29 types.
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { CatalogService } from './catalog.service';
import lureTypes from '../../../assets/data/lure-types.json';
import lureFamilies from '../../../assets/data/lure-families.json';
import species from '../../../assets/data/species.json';
import techniques from '../../../assets/data/techniques.json';

const NOUVEAUX = [
  { id: 'cuillere-tournante-plume', nom: 'Cuillère tournante à plume', article: 'une', famille: 'metalliques', zoneNage: 'mi-eau' },
  { id: 'cuillere-lourde', nom: 'Cuillère lourde de lancer', article: 'une', famille: 'metalliques', zoneNage: 'mi-eau' },
  { id: 'cuillere-ondulante-verticale', nom: 'Cuillère ondulante lestée de verticale', article: 'une', famille: 'metalliques', zoneNage: 'fond' },
] as const;

const ANCIENS_26 = [
  'shad', 'ver-finesse', 'creature', 'jig', 'spinnerbait', 'chatterbait', 'cuillere-tournante', 'cuillere-ondulante',
  'crankbait', 'jerkbait-minnow', 'lipless', 'stickbait', 'popper', 'frog', 'swimbait', 'tailspinner', 'jig-metal',
  'shad-silure', 'micro-leurre-souple', 'micro-cuillere', 'micro-crankbait', 'insecte-surface', 'twister', 'buzzbait',
  'prop-bait', 'glide-bait',
];

describe('US 73 : nouveaux types de cuillères', () => {
  async function types() {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const resultat = TestBed.inject(CatalogService).typesDeLeurres();
    TestBed.inject(HttpTestingController).expectOne('assets/data/lure-types.json').flush(lureTypes);
    const rendus = await resultat;
    TestBed.inject(HttpTestingController).verify();
    return rendus;
  }

  for (const attendu of NOUVEAUX) {
    it(`critère 1 : given lure-types.json, when on valide « ${attendu.nom} », then elle a famille, zone de nage, espèces, animations connues, sources et dateVerif`, () => {
      const fiche = lureTypes.find((t) => t.id === attendu.id) as unknown as Record<string, unknown>;
      expect(fiche, `type ${attendu.id} absent`).toBeDefined();
      expect(fiche['nom']).toBe(attendu.nom);
      expect(fiche['article']).toBe(attendu.article);
      expect(fiche['famille']).toBe(attendu.famille);
      expect(lureFamilies.map((f) => f.id)).toContain(fiche['famille']);
      expect(fiche['zoneNage']).toBe(attendu.zoneNage);
      expect(fiche['interditFermetureBrochet']).toBe(true);
      expect((fiche['sources'] as string[]).length).toBeGreaterThan(0);
      expect(fiche['dateVerif']).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const codes = species.map((e) => e.code);
      const animations = techniques.map((t) => t.id);
      expect((fiche['especes'] as string[]).length).toBeGreaterThan(0);
      for (const code of fiche['especes'] as string[]) expect(codes).toContain(code);
      expect((fiche['techniques'] as string[]).length).toBeGreaterThan(0);
      for (const id of fiche['techniques'] as string[]) expect(animations).toContain(id);
    });

    it(`critère 1 : given lure-types.json, when on demande les types au CatalogService, then « ${attendu.nom} » est proposé`, async () => {
      const type = (await types()).find((t) => t.id === attendu.id);
      expect(type, `type ${attendu.id} absent`).toBeDefined();
      expect(type?.nom).toBe(attendu.nom);
      expect(type?.zoneNage).toBe(attendu.zoneNage);
    });
  }

  it('critère 4 : given le catalogue, when on le compte, then il a exactement 29 types (26 + 3 de la US 73), sans id en double, et les 26 précédents restent', async () => {
    const ids = (await types()).map((t) => t.id);
    expect(ids).toHaveLength(new Set(ids).size);
    expect(ids.length).toBe(29);
    for (const id of [...ANCIENS_26, ...NOUVEAUX.map((n) => n.id)]) expect(ids, id).toContain(id);
  });
});
