/*
 * US 299 : la température de l'eau du panneau d'un spot vient de TemperatureEauService (comme « Conseil »). Une mesure connue n'est pas
 * redemandée quand on revient sur le spot ; une température inconnue (par exemple hors ligne) l'est au prochain toucher.
 * Les textes et les couleurs du panneau sont dans spots.page.carte-sobre.spec.ts.
 */
import { TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { Geolocalisation, GEOLOCALISATION } from '../../core/data/position.service';
import { DocumentSpot, SOURCE_SPOTS } from '../../core/data/spots.service';
import { ResultatTempEau, TemperatureEauService } from '../../core/data/temperature-eau.service';
import { UnitesService } from '../../shared/unites.service';
import { SpotsPage } from './spots.page';

const doc = (id: string, nom: string, lat: number): DocumentSpot => ({ id, data: { nom, lat, lng: -0.5, categorie: 2, milieu: 'riviere', departement: '49', prive: true } });
const PONT = doc('s1', 'Pont de Cé', 47.4);
const LAC = doc('s2', 'Lac de Maine', 47.5);

const CAPTEUR: ResultatTempEau = { statut: 'connue', tempEauC: 10, source: 'capteur', station: { code: '1', nom: 'Angers' }, distanceKm: 4, date: '2026-06-20', heure: '06:00:00' };
const INCONNUE: ResultatTempEau = { statut: "température de l'eau inconnue" };

async function ouvrir(reponses: ResultatTempEau[]) {
  const lieux: { latitude: number; longitude: number }[] = [];
  const geolocalisation: Geolocalisation = {
    checkPermissions: async () => ({ location: 'denied' }),
    requestPermissions: async () => ({ location: 'denied' }),
    getCurrentPosition: async () => {
      throw Object.assign(new Error('refusée'), { code: 1 });
    },
  };
  const spots = [PONT, LAC];
  await TestBed.configureTestingModule({
    imports: [SpotsPage],
    providers: [
      provideIonicAngular(),
      { provide: GEOLOCALISATION, useValue: geolocalisation },
      {
        provide: SOURCE_SPOTS,
        useValue: { uid: async () => 'A', documents: async () => spots, ecouter: (_u: string, ok: (d: DocumentSpot[]) => void) => (ok([...spots]), () => undefined) },
      },
      {
        provide: TemperatureEauService,
        useValue: {
          temperatureEauProche: async (lieu: { latitude: number; longitude: number }) => {
            lieux.push(lieu);
            return reponses[Math.min(lieux.length, reponses.length) - 1];
          },
        },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(SpotsPage);
  const stabiliser = async () => {
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
      await new Promise((r) => setTimeout(r));
    }
  };
  fixture.autoDetectChanges();
  await stabiliser();
  const page = fixture.nativeElement as HTMLElement;
  const toucher = async (nom: string) => {
    [...page.querySelectorAll<HTMLElement>('.leaflet-marker-icon')].find((m) => m.getAttribute('title') === nom)!.click();
    await stabiliser();
  };
  const eau = () => (page.querySelector('[aria-label="Spot choisi"] .l1')?.textContent ?? '').replace(/[\s\u00a0]+/g, ' ').trim();
  return { lieux, toucher, eau };
}

describe('SpotsPage : température de l\'eau du panneau (US 299)', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('given une mesure connue, when on revient sur le spot, then la température n\'est pas redemandée', async () => {
    const env = await ouvrir([CAPTEUR]);

    await env.toucher('Pont de Cé');
    expect(env.eau()).toBe('Pont de Cé 10 °C');
    await env.toucher('Lac de Maine');
    await env.toucher('Pont de Cé');

    expect(env.lieux).toEqual([
      { latitude: 47.4, longitude: -0.5 },
      { latitude: 47.5, longitude: -0.5 },
    ]);
    expect(env.eau()).toBe('Pont de Cé 10 °C');
  });

  it('given une température inconnue, when on touche de nouveau le spot, then elle est redemandée et la mesure remplace « Inconnue »', async () => {
    const env = await ouvrir([INCONNUE, CAPTEUR]);

    await env.toucher('Pont de Cé');
    expect(env.eau()).toBe('Pont de Cé Inconnue');
    await env.toucher('Pont de Cé');

    expect(env.lieux).toHaveLength(2);
    expect(env.eau()).toBe('Pont de Cé 10 °C');
  });

  it('given les unités impériales choisies dans « Préférences », when on touche le spot, then la température est en °F', async () => {
    const env = await ouvrir([CAPTEUR]);
    TestBed.inject(UnitesService).choisir('imperiales');

    await env.toucher('Pont de Cé');

    expect(env.eau()).toBe('Pont de Cé 50 °F');
  });
});
