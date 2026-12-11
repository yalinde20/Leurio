/// <reference types="node" />
// US 72, critère 5 : seule l'implémentation du service de présence connaît Hub'Eau (PLAN §4).
// Lecture des sources : l'interface (`presence-especes-provider.ts`) ne dit jamais « Hub'Eau » ; le fichier qui l'implémente
// (`hubeau-poisson.service.ts`) est le seul à le faire parmi ceux qui parlent de présence des espèces.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PresenceEspecesProvider } from './presence-especes-provider';

const DOSSIER = join(process.cwd(), 'src/app');
const lire = (chemin: string): string => readFileSync(join(DOSSIER, chemin), 'utf8');
const fichiersTs = (dossier: string): string[] =>
  readdirSync(join(DOSSIER, dossier), { withFileTypes: true }).flatMap((e: import("node:fs").Dirent) =>
    e.isDirectory() ? fichiersTs(join(dossier, e.name)) : e.name.endsWith('.ts') && !e.name.endsWith('.spec.ts') ? [join(dossier, e.name)] : [],
  );
const MENTION_HUBEAU = /hub['’]?eau|hubeau/i;

describe('Service de présence des espèces : seule son implémentation connaît Hub\'Eau (US 72)', () => {
  it('critère 5 : given le code du service, when on lit l\'interface PresenceEspecesProvider, then elle ne mentionne pas Hub\'Eau', () => {
    expect(existsSync(join(DOSSIER, 'core/data/presence-especes-provider.ts'))).toBe(true);
    expect(lire('core/data/presence-especes-provider.ts')).not.toMatch(MENTION_HUBEAU);
    expect(typeof PresenceEspecesProvider).toBe('function');
  });

  it('critère 5 : given le code du service, when on lit l\'implémentation, then HubeauPoissonService étend PresenceEspecesProvider et appelle l\'API etat_piscicole de Hub\'Eau', () => {
    const source = lire('core/data/hubeau-poisson.service.ts');
    expect(source).toMatch(/class HubeauPoissonService extends PresenceEspecesProvider/);
    expect(source).toContain('hubeau.eaufrance.fr/api/v1/etat_piscicole/');
  });

  it('critère 5 : given le code de l\'app, when on cherche l\'API de poissons de Hub\'Eau, then seul hubeau-poisson.service.ts la nomme', () => {
    const nommants = fichiersTs('.').filter((f) => lire(f).includes('etat_piscicole'));
    expect(nommants.map((f) => f.replace(/\\/g, '/'))).toEqual(['core/data/hubeau-poisson.service.ts']);
  });

  it('critère 5 : given les écrans, le moteur et la réglementation, when on les lit, then aucun ne mentionne l\'implémentation HubeauPoissonService', () => {
    const intrus = fichiersTs('.').filter(
      (f) => lire(f).includes('HubeauPoissonService') && !['core/data/hubeau-poisson.service.ts', 'app.config.ts'].includes(f.replace(/\\/g, '/')),
    );
    expect(intrus).toEqual([]);
  });

  it('critère 5 : given la configuration de l\'app, when on la lit, then PresenceEspecesProvider est relié à HubeauPoissonService', () => {
    expect(lire('app.config.ts')).toMatch(/provide:\s*PresenceEspecesProvider,\s*useClass:\s*HubeauPoissonService/);
  });
});
