// Nouveaux types de leurres du catalogue : twister, buzzbait, leurre à hélices, glide bait.
// Plan §7 (le contenu vit dans des JSON) et §9 (chaque fiche porte sources et dateVerif).
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { CatalogService } from './catalog.service';
import lureTypes from '../../../assets/data/lure-types.json';
import lureFamilies from '../../../assets/data/lure-families.json';
import species from '../../../assets/data/species.json';
import techniques from '../../../assets/data/techniques.json';

const NOUVEAUX = [
  { id: 'twister', nom: 'Twister', article: 'un', famille: 'souples', zoneNage: 'mi-eau' },
  { id: 'buzzbait', nom: 'Buzzbait', article: 'un', famille: 'surface', zoneNage: 'surface' },
  { id: 'prop-bait', nom: 'Leurre à hélices', article: 'un', famille: 'surface', zoneNage: 'surface' },
  { id: 'glide-bait', nom: 'Glide bait', article: 'un', famille: 'durs', zoneNage: 'mi-eau' },
] as const;

describe('Nouveaux types de leurres du catalogue', () => {
  async function types() {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const resultat = TestBed.inject(CatalogService).typesDeLeurres();
    TestBed.inject(HttpTestingController).expectOne('assets/data/lure-types.json').flush(lureTypes);
    const rendus = await resultat;
    TestBed.inject(HttpTestingController).verify();
    return rendus;
  }

  for (const attendu of NOUVEAUX) {
    it(`given lure-types.json, when on demande les types au CatalogService, then « ${attendu.nom} » est proposé`, async () => {
      const type = (await types()).find((t) => t.id === attendu.id);
      expect(type).toBeDefined();
      expect(type?.nom).toBe(attendu.nom);
      expect(type?.article).toBe(attendu.article);
      expect(type?.famille).toBe(attendu.famille);
      expect(type?.zoneNage).toBe(attendu.zoneNage);
    });

    it(`given « ${attendu.nom} », when on lit sa fiche, then elle a sources, dateVerif, espèces et animations connues`, () => {
      const fiche = lureTypes.find((t) => t.id === attendu.id) as unknown as Record<string, unknown>;
      expect((fiche['sources'] as string[]).length).toBeGreaterThan(0);
      expect(fiche['dateVerif']).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const codes = species.map((e) => e.code);
      const animations = techniques.map((t) => t.id);
      expect((fiche['especes'] as string[]).length).toBeGreaterThan(0);
      for (const code of fiche['especes'] as string[]) expect(codes).toContain(code);
      expect((fiche['techniques'] as string[]).length).toBeGreaterThan(0);
      for (const id of fiche['techniques'] as string[]) expect(animations).toContain(id);
      expect(lureFamilies.map((f) => f.id)).toContain(fiche['famille']);
    });
  }

  it('given les types déjà présents, when on ajoute les nouveaux, then la grenouille et les 26 types existants restent (22 + 4 ; les 3 cuillères de la US 73 s’y ajoutent)', async () => {
    const ids = (await types()).map((t) => t.id);
    expect(ids).toContain('frog');
    expect(ids).toHaveLength(new Set(ids).size);
    expect(ids.length).toBe(22 + NOUVEAUX.length + 3); // 26 existants + 3 cuillères de la US 73 (cf. lure-types-cuilleres-us73.spec.ts)
  });
});
