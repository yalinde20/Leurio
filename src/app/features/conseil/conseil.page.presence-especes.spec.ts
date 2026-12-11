/*
 * US 72 : espèces observées près du spot, dans la feuille « Espèce visée » (US 83).
 * Maquette de référence : docs/maquettes/us-72-especes-observees-pres-du-spot.html.
 *
 * Contrat du DOM, en plus de celui de conseil.page.espece.spec.ts :
 *  - chaque ligne `[role="radio"]` d'une espèce observée contient « observé près de toi » (pastille) ;
 *  - quand Hub'Eau est indisponible, chaque ligne d'espèce contient « Présence non vérifiée » ; « Toutes les espèces » n'a jamais de repère ;
 *  - sous le titre, dans le dialogue, une mention : « Observations près de « <lieu> ». » / « Hors ligne : observations du 27/10/2026 à 18 h. » /
 *    « Hub'Eau ne répond pas : présence non vérifiée. » / « Recherche des espèces observées… » pendant le chargement ;
 *  - l'ordre des lignes ne change jamais ; une espèce sans repère se choisit normalement.
 * Double : PresenceEspecesProvider (aucun appel réseau). La page appelle `observees({ latitude, longitude })` du lieu affiché.
 */
import { TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { AstroService, LuneDuMoment, SoleilDuJour } from '../../core/data/astro.service';
import { Animation, CatalogService, Couleur, Espece, TypeLeurre } from '../../core/data/catalog.service';
import { ConditionsService, ReleveActuel } from '../../core/data/conditions.service';
import { LieuDemandeService } from '../../core/data/lieu-demande.service';
import { MoteurService } from '../../core/data/moteur.service';
import { PositionService, ResultatPosition } from '../../core/data/position.service';
import { PresenceEspecesProvider, ResultatPresenceEspeces } from '../../core/data/presence-especes-provider';
import { SpotEnregistre, SpotsService } from '../../core/data/spots.service';
import { SOURCE_TACKLE_BOX } from '../../core/data/tackle-box.service';
import { Conditions } from '../../core/engine/conditions';
import { ResultatConseil } from '../../core/engine/scorer';
import especesReelles from '../../../assets/data/species.json';
import { ConseilPage } from './conseil.page';

const ANGERS: ResultatPosition = { disponible: true, source: 'gps', latitude: 47.47, longitude: -0.55, precisionM: 10, departement: '49' };
const MAINE: SpotEnregistre = { id: 's1', nom: 'La Maine à Angers', lat: 47.48, lng: -0.56, categorie: 2, departement: '49' };
const SOLEIL: SoleilDuJour = { lever: new Date('2026-11-09T06:32:00Z'), coucher: new Date('2026-11-09T17:01:00Z') };
const CONDITIONS: Conditions = {
  tempEau: 11.5, sourceTempEau: 'capteur', debitTendance: 'normal', pressionTendance48h: -8, nuages: 80, vent: 12,
  moment: 'jour', saison: 'automne', categorie: null, departement: '49', niveau: 'debutant',
};
const RESULTAT: ResultatConseil = {
  conseils: [{ typeId: 'shad', techniqueId: 'tiree', especeCode: 'BBG', score: 9, pourquoi: ['Phrase.'], couleur: 'gardon', taille: { valeur: 8, unite: 'cm' } }],
  explications: [],
};
const ESPECES = especesReelles as unknown as Espece[];
const ORDRE = ESPECES.map((e) => e.nom);

const OBSERVEES: ResultatPresenceEspeces = { statut: 'observees', codes: ['BRO', 'SAN', 'PER', 'SIL'], obtenuesA: '2026-11-09T11:00:00.000Z', enCache: false };
const EN_CACHE: ResultatPresenceEspeces = { statut: 'observees', codes: ['BRO', 'SAN', 'PER'], obtenuesA: '2026-10-27T17:00:00.000Z', enCache: true };
const PANNE: ResultatPresenceEspeces = { statut: 'indisponible' };

async function afficher(observees: (lieu: { latitude: number; longitude: number }) => Promise<ResultatPresenceEspeces>, spot?: SpotEnregistre) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-09T12:00:00Z'));
  const appelsMoteur: Conditions[] = [];
  const appelsPresence: { latitude: number; longitude: number }[] = [];
  await TestBed.configureTestingModule({
    imports: [ConseilPage],
    providers: [
      provideIonicAngular(),
      { provide: SOURCE_TACKLE_BOX, useValue: { uid: async () => null, ecouter: () => () => undefined } },
      { provide: PositionService, useValue: { positionGps: async () => ANGERS, positionSpot: async (): Promise<ResultatPosition> => ({ disponible: true, source: 'spot', latitude: MAINE.lat, longitude: MAINE.lng, precisionM: null, departement: '49' }) } },
      { provide: SpotsService, useValue: { mesSpots: async () => (spot ? [spot] : []) } },
      {
        provide: CatalogService,
        useValue: {
          federation: async () => undefined,
          typesDeLeurres: async () => [{ id: 'shad', nom: 'Shad' }] as TypeLeurre[],
          animations: async () => [{ id: 'tiree', nom: 'Tirée-relâchée' }] as Animation[],
          couleurs: async () => [{ id: 'gardon', nom: 'Gardon' }] as Couleur[],
          especes: async () => ESPECES,
        },
      },
      {
        provide: ConditionsService,
        useValue: {
          releve: async (demande: { especeCible?: string }): Promise<ReleveActuel> => ({
            conditions: { ...CONDITIONS, ...(demande.especeCible !== undefined && demande.especeCible !== 'toutes' ? { especeCible: demande.especeCible } : {}) },
            pressionHpa: 1012,
            moinsPrecis: false,
          }),
        },
      },
      { provide: AstroService, useValue: { soleil: (): SoleilDuJour => SOLEIL, lune: (): LuneDuMoment => ({ phase: 'Premier croissant', fractionEclairee: 0.3 }) } },
      {
        provide: MoteurService,
        useValue: { conseiller: async (conditions: Conditions) => (appelsMoteur.push(conditions), RESULTAT) },
      },
      {
        provide: PresenceEspecesProvider,
        useValue: { observees: (lieu: { latitude: number; longitude: number }) => (appelsPresence.push(lieu), observees(lieu)) },
      },
    ],
  }).compileComponents();
  if (spot) TestBed.inject(LieuDemandeService).demander(spot);
  const fixture = TestBed.createComponent(ConseilPage);
  const stabiliser = async () => {
    for (let i = 0; i < 4; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
  };
  await stabiliser();
  return { page: fixture.nativeElement as HTMLElement, appelsMoteur, appelsPresence, stabiliser };
}
type Env = Awaited<ReturnType<typeof afficher>>;

afterEach(() => vi.useRealTimers());

const compact = (texte: string | null | undefined): string => (texte ?? '').replace(/[\s\u00a0\u202f]/g, '');
const feuille = (page: HTMLElement): HTMLElement | null => page.querySelector<HTMLElement>('app-espece-feuille [role="dialog"]');
const lignes = (page: HTMLElement): HTMLElement[] => [...(feuille(page)?.querySelectorAll<HTMLElement>('[role="radiogroup"] [role="radio"]') ?? [])];
const ligne = (page: HTMLElement, nom: string): HTMLElement => {
  const l = lignes(page).find((x) => compact(x.textContent).startsWith(compact(nom)));
  if (!l) throw new Error(`aucune ligne « ${nom} »`);
  return l;
};
const nomsDesLignes = (page: HTMLElement): string[] => lignes(page).map((l) => (l.querySelector('.nom')?.textContent ?? '').trim());

async function ouvrir(env: Env) {
  const bouton = [...env.page.querySelectorAll<HTMLElement>('button, ion-button')].find((b) => compact(b.textContent).startsWith(compact('Espèce')));
  if (!bouton) throw new Error('aucun bouton « Espèce »');
  bouton.click();
  await env.stabiliser();
}

const OBSERVE = compact('observé près de toi');
const NON_VERIFIEE = compact('Présence non vérifiée');

describe('ConseilPage : espèces observées près du lieu (US 72)', () => {
  it('critère 1 : given ma position, when j\'ouvre le choix de l\'espèce, then Brochet, Sandre, Perche et Silure sont marqués « observé près de toi » et les autres n\'ont aucun repère', async () => {
    const env = await afficher(async () => OBSERVEES);
    await ouvrir(env);

    for (const nom of ['Brochet', 'Sandre', 'Perche', 'Silure']) expect(compact(ligne(env.page, nom).textContent), nom).toContain(OBSERVE);
    for (const nom of ['Black-bass', 'Chevesne', 'Aspe', 'Toutes les espèces']) {
      const texte = compact(ligne(env.page, nom).textContent);
      expect(texte, nom).not.toContain(OBSERVE);
      expect(texte, nom).not.toContain(NON_VERIFIEE);
    }
    expect(env.appelsPresence).toContainEqual({ latitude: 47.47, longitude: -0.55 });
  });

  it('critère 1 : given un spot « La Maine à Angers », when j\'ouvre le choix, then les observations sont demandées près du spot et la mention dit « Observations près de « La Maine à Angers ». »', async () => {
    const env = await afficher(async () => OBSERVEES, MAINE);
    await ouvrir(env);

    expect(env.appelsPresence).toContainEqual({ latitude: 47.48, longitude: -0.56 });
    expect(compact(feuille(env.page)!.textContent)).toContain(compact('Observations près de « La Maine à Angers ».'));
    expect(compact(ligne(env.page, 'Brochet').textContent)).toContain(OBSERVE);
  });

  it('critère 1 : given des espèces observées, when j\'ouvre le choix, then l\'ordre des lignes reste « Toutes les espèces » puis celui de species.json', async () => {
    const env = await afficher(async () => OBSERVEES);
    await ouvrir(env);
    expect(nomsDesLignes(env.page)).toEqual(['Toutes les espèces', ...ORDRE]);
  });

  it('critère 1 : given la réponse de Hub\'Eau pas encore arrivée, when j\'ouvre le choix, then la liste est là sans repère, avec « Recherche des espèces observées… »', async () => {
    const env = await afficher(() => new Promise<ResultatPresenceEspeces>(() => undefined));
    await ouvrir(env);

    expect(lignes(env.page)).toHaveLength(8);
    expect(compact(feuille(env.page)!.textContent)).toContain(compact('Recherche des espèces observées…'));
    expect(compact(feuille(env.page)!.textContent)).not.toContain(OBSERVE);
    expect(compact(feuille(env.page)!.textContent)).not.toContain(NON_VERIFIEE);
  });

  it('critère 2 : given le Black-bass absent des observations, when je le choisis, then la feuille se ferme, le choix affiche « Black-bass » et le conseil est calculé pour lui', async () => {
    const env = await afficher(async () => OBSERVEES);
    await ouvrir(env);
    expect(compact(ligne(env.page, 'Brochet').textContent), 'les espèces observées sont marquées').toContain(OBSERVE);
    expect(compact(ligne(env.page, 'Black-bass').textContent), 'le Black-bass n\'a pas de repère').not.toContain(OBSERVE);
    ligne(env.page, 'Black-bass').click();
    await env.stabiliser();

    expect(feuille(env.page)).toBeNull();
    expect(env.appelsMoteur.at(-1)?.especeCible).toBe('BBG');
    expect(compact(env.page.textContent)).toContain(compact('Black-bass'));
    expect(env.page.querySelector('a.coup'), 'le conseil reste affiché').not.toBeNull();
    expect(compact(env.page.textContent)).not.toContain(compact('Aucun conseil pour cette espèce'));
  });

  it('critère 3 : given Hub\'Eau indisponible, when j\'ouvre le choix, then les 7 espèces restent proposées, chacune avec « Présence non vérifiée », et la mention dit « Hub\'Eau ne répond pas : présence non vérifiée. »', async () => {
    const env = await afficher(async () => PANNE);
    await ouvrir(env);

    expect(nomsDesLignes(env.page)).toEqual(['Toutes les espèces', ...ORDRE]);
    for (const nom of ORDRE) expect(compact(ligne(env.page, nom).textContent), nom).toContain(NON_VERIFIEE);
    expect(compact(ligne(env.page, 'Toutes les espèces').textContent)).not.toContain(NON_VERIFIEE);
    expect(compact(feuille(env.page)!.textContent)).not.toContain(OBSERVE);
    expect(compact(feuille(env.page)!.textContent)).toContain(compact('Hub\'Eau ne répond pas : présence non vérifiée.'));
  });

  it('critère 3 : given Hub\'Eau indisponible, when je choisis une espèce, then le conseil reste possible', async () => {
    const env = await afficher(async () => PANNE);
    await ouvrir(env);
    expect(compact(ligne(env.page, 'Sandre').textContent), 'présence non vérifiée annoncée').toContain(NON_VERIFIEE);
    ligne(env.page, 'Sandre').click();
    await env.stabiliser();

    expect(feuille(env.page)).toBeNull();
    expect(env.appelsMoteur.at(-1)?.especeCible).toBe('SAN');
    expect(env.page.querySelector('a.coup')).not.toBeNull();
  });

  it('critère 3 : given un fournisseur de présence qui rejette, when j\'ouvre le choix, then la liste reste complète, sans exception', async () => {
    const env = await afficher(() => Promise.reject(new Error('Failed to fetch')));
    await ouvrir(env);
    expect(lignes(env.page)).toHaveLength(8);
    expect(compact(ligne(env.page, 'Brochet').textContent)).not.toContain(OBSERVE);
    expect(compact(ligne(env.page, 'Brochet').textContent)).toContain(NON_VERIFIEE);
  });

  it('critère 4 : given que je suis hors ligne avec une réponse en cache du 27/10/2026 à 18 h, when j\'ouvre le choix, then les espèces du cache sont marquées et la mention dit « Hors ligne : observations du 27/10/2026 à 18 h. »', async () => {
    const env = await afficher(async () => EN_CACHE);
    await ouvrir(env);

    expect(compact(feuille(env.page)!.textContent)).toContain(compact('Hors ligne : observations du 27/10/2026 à 18 h.'));
    for (const nom of ['Brochet', 'Sandre', 'Perche']) expect(compact(ligne(env.page, nom).textContent), nom).toContain(OBSERVE);
    expect(compact(ligne(env.page, 'Silure').textContent)).not.toContain(OBSERVE);
    expect(compact(ligne(env.page, 'Silure').textContent)).not.toContain(NON_VERIFIEE);
    expect(nomsDesLignes(env.page)).toEqual(['Toutes les espèces', ...ORDRE]);
  });

  it('critère 4 : given que je suis hors ligne sans réponse en cache, when j\'ouvre le choix, then on retombe sur « Présence non vérifiée » pour toutes les espèces', async () => {
    const env = await afficher(async () => PANNE);
    await ouvrir(env);
    for (const nom of ORDRE) expect(compact(ligne(env.page, nom).textContent), nom).toContain(NON_VERIFIEE);
    expect(compact(feuille(env.page)!.textContent)).not.toContain(compact('Hors ligne'));
  });
});
