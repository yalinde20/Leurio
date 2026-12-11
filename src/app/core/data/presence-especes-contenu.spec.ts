// US 72 : le contenu dit à quels codes du référentiel Sandre correspond chaque espèce (PLAN §2, §7, §9).
// Aucune liste d'espèces en dur dans le code : le lien « espèce de l'app -> code des observations » vit dans species.json.
import { Ajv } from 'ajv';
import addFormats from 'ajv-formats';
import species from '../../../assets/data/species.json';
import schema from '../../../../schemas/species.schema.json';

type Fiche = Record<string, unknown> & { code: string };
const validateur = () => {
  const ajv = new Ajv({ allErrors: true });
  addFormats(ajv);
  return ajv.compile(schema);
};
const FICHES = species as unknown as Fiche[];

describe('species.json : codes Sandre des espèces (US 72)', () => {
  it('critère 1 : given chaque espèce du contenu, when on lit codesSandre, then c\'est une liste non vide de codes texte non vides', () => {
    expect(FICHES).toHaveLength(7);
    for (const fiche of FICHES) {
      const codes = fiche['codesSandre'];
      expect(Array.isArray(codes), `${fiche.code} : codesSandre absent`).toBe(true);
      expect((codes as unknown[]).length, `${fiche.code} : codesSandre vide`).toBeGreaterThanOrEqual(1);
      for (const c of codes as unknown[]) expect(typeof c === 'string' && c.trim() !== '', `${fiche.code} : code invalide`).toBe(true);
    }
  });

  it('critère 1 : given les espèces du contenu, when on compare leurs codesSandre, then aucun code n\'est partagé par deux espèces', () => {
    const tous = FICHES.flatMap((f) => (f['codesSandre'] as string[] | undefined) ?? []);
    expect(tous.length).toBeGreaterThanOrEqual(FICHES.length);
    expect(new Set(tous).size).toBe(tous.length);
  });

  it('critère 1 : given le schéma des espèces, when on valide species.json, then il est conforme', () => {
    const validate = validateur();
    expect(validate(species), JSON.stringify(validate.errors)).toBe(true);
  });

  it('critère 1 : given une fiche sans codesSandre, when on la valide avec le schéma, then elle est refusée', () => {
    const validate = validateur();
    const { codesSandre: _retire, ...sans } = FICHES[0] as Fiche & { codesSandre?: unknown };
    expect(validate([sans])).toBe(false);
    expect(JSON.stringify(validate.errors)).toContain('codesSandre');
  });

  it('critère 1 : given une fiche dont codesSandre est vide ou contient un texte vide, when on la valide, then elle est refusée', () => {
    const validate = validateur();
    expect(validate([{ ...FICHES[0], codesSandre: [] }])).toBe(false);
    expect(validate([{ ...FICHES[0], codesSandre: [''] }])).toBe(false);
  });
});
