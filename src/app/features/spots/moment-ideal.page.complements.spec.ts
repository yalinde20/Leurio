/* US 125 : ce que les tests d'acceptation de l'écran ne couvrent pas (horloge, réponse tardive, seuils des poids publiés). */
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { BehaviorSubject } from 'rxjs';
import poids from '../../../assets/data/engine-weights.json';
import reglages from '../../../assets/data/moment-ideal.json';
import especes from '../../../assets/data/species.json';
import { CatalogService } from '../../core/data/catalog.service';
import { PoidsPubliesService } from '../../core/data/poids-publies.service';
import { PrevisionsSpot, PrevisionsSpotService } from '../../core/data/previsions-spot.service';
import { SpotsService } from '../../core/data/spots.service';
import { Lieu } from '../../core/data/weather-provider';
import { ConseilChoixStore } from '../conseil/conseil-choix.store';
import { MomentIdealPage } from './moment-ideal.page';

const HEURE_MS = 3_600_000;
const A_14H20 = new Date('2026-10-24T12:20:00Z');
const spot = (id: string, nom: string, lat: number) => ({ id, nom, lat, lng: -0.52, categorie: 2 as const, departement: '49' });

const previsions = (nuages = 0): PrevisionsSpot => ({
  heures: Array.from({ length: 24 }, (_, i) => ({ heure: new Date(Date.UTC(2026, 9, 24) + i * HEURE_MS), nuages, vent: 15, pressionTendance48h: -7 })),
  tempEau: 14,
  obtenuesA: A_14H20,
  enCache: false,
});

async function ouvrir(options: { lire?: (lieu: Lieu) => Promise<PrevisionsSpot | null>; seuils?: Partial<typeof poids> } = {}) {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(A_14H20);
  const lire = vi.fn(options.lire ?? (async () => previsions()));
  const adresse = new BehaviorSubject(convertToParamMap({ id: 's1' }));
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideIonicAngular(),
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { paramMap: adresse } },
      { provide: SpotsService, useValue: { mesSpots: async () => [spot('s1', 'Pont de Cé', 47.43), spot('s2', 'Lac de Maine', 47.46)] } },
      { provide: PrevisionsSpotService, useValue: { lire } },
      {
        provide: CatalogService,
        useValue: {
          especes: async () => especes,
          reglagesMomentIdeal: async () => reglages,
          poidsMoteur: async () => poids,
          urlFederation: async () => undefined,
        },
      },
      { provide: PoidsPubliesService, useValue: { poids: async () => ({ ...poids, ...options.seuils }) } },
    ],
  });
  TestBed.inject(ConseilChoixStore).espece.set(especes.find((e) => e.code === 'SAN') as never);
  const fixture = TestBed.createComponent(MomentIdealPage);
  const stabiliser = async () => {
    for (let i = 0; i < 4; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
      await new Promise((r) => setTimeout(r, 0));
    }
  };
  await stabiliser();
  const racine = fixture.nativeElement as HTMLElement;
  return { racine, texte: () => racine.textContent!.replace(/\s+/g, ' '), stabiliser, lire, adresse, fixture };
}

afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('MomentIdealPage : horloge et lectures (US 125)', () => {
  it('given l’écran ouvert, when les minutes passent, then l’attente suit sans relecture, puis une nouvelle heure relit les prévisions', async () => {
    const env = await ouvrir();
    expect(env.texte()).toContain('dans 2 h 40');

    await vi.advanceTimersByTimeAsync(60_000);
    await env.stabiliser();
    expect(env.texte()).toContain('dans 2 h 39');
    expect(env.lire).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(39 * 60_000);
    await env.stabiliser();
    expect(env.lire).toHaveBeenCalledTimes(2);
  });

  it('given une lecture lente, when un autre spot est ouvert, then sa réponse tardive est ignorée', async () => {
    let repondre!: (lues: PrevisionsSpot | null) => void;
    const env = await ouvrir({
      lire: (lieu) => (lieu.latitude === 47.43 ? new Promise((resolve) => (repondre = resolve)) : Promise.resolve(previsions(90))),
    });

    env.adresse.next(convertToParamMap({ id: 's2' }));
    await env.stabiliser();
    repondre(previsions());
    await env.stabiliser();

    expect(env.texte()).toContain('Lac de Maine');
    expect(env.texte()).toContain('le ciel est couvert');
  });

  it('given un écran fermé, when les minutes passent, then plus rien n’est relu', async () => {
    const env = await ouvrir();
    env.fixture.destroy();

    await vi.advanceTimersByTimeAsync(2 * HEURE_MS);

    expect(env.lire).toHaveBeenCalledTimes(1);
  });
});

describe('MomentIdealPage : réseau retrouvé (US 125)', () => {
  it.each([
    ['absentes', null],
    ['reprises du téléphone', { ...previsions(), enCache: true }],
  ])('given des prévisions %s, when le réseau revient, then elles sont relues', async (_cas, avant) => {
    const env = await ouvrir({ lire: vi.fn().mockResolvedValueOnce(avant).mockResolvedValue(previsions()) });

    window.dispatchEvent(new Event('online'));
    await env.stabiliser();

    expect(env.lire).toHaveBeenCalledTimes(2);
    expect(env.texte()).toContain('Prévisions du 24/10 à 14 h');
  });

  it('given des prévisions fraîches, when le réseau revient, then rien n’est relu', async () => {
    const env = await ouvrir();

    window.dispatchEvent(new Event('online'));
    await env.stabiliser();

    expect(env.lire).toHaveBeenCalledTimes(1);
  });
});

describe('MomentIdealPage : annonce et puce cochée (US 125)', () => {
  it('given un créneau en cours, when une minute passe, then la zone annoncée ne change pas', async () => {
    const env = await ouvrir();
    [...env.racine.querySelectorAll<HTMLElement>('[role="radio"]')].find((p) => p.textContent?.trim() === 'Perche')!.click();
    await env.stabiliser();
    const zone = env.racine.querySelector<HTMLElement>('.annonce[role="status"]')!;
    expect(zone.textContent).toContain('Perche : bon créneau en ce moment, jusqu’à 17 h');
    const avant = zone.textContent;

    await vi.advanceTimersByTimeAsync(60_000);
    await env.stabiliser();

    expect(env.racine.querySelector('.heures')?.textContent).toContain('14 h 21');
    expect(zone.textContent).toBe(avant);
  });

  it('given le créneau affiché, when l’espèce change, then la même zone « status » porte le nouveau créneau', async () => {
    const env = await ouvrir();
    const zone = env.racine.querySelector<HTMLElement>('.annonce[role="status"]')!;
    expect(zone.textContent).toContain('Sandre : créneau de 17 h à 19 h 28');

    [...env.racine.querySelectorAll<HTMLElement>('[role="radio"]')].find((r) => r.textContent!.trim() === 'Perche')!.click();
    await env.stabiliser();

    expect(env.racine.querySelector('.annonce[role="status"]')).toBe(zone);
    expect(zone.textContent).toContain('Perche : bon créneau en ce moment, jusqu’à 17 h');
  });

  it('given une espèce cochée, when l’écran s’ouvre, then sa puce est amenée dans la vue sans défilement vertical forcé', async () => {
    const amener = vi.fn();
    const prototype = HTMLElement.prototype as { scrollIntoView?: unknown };
    const original = prototype.scrollIntoView;
    prototype.scrollIntoView = amener;
    try {
      await ouvrir();

      expect(amener).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
      expect((amener.mock.contexts[0] as HTMLElement).textContent!.trim()).toBe('Sandre');
    } finally {
      prototype.scrollIntoView = original;
    }
  });
});

describe('MomentIdealPage : seuils des poids publiés (US 125)', () => {
  it('given un seuil de pression publié de 10 hPa, when la baisse est de 7 hPa, then la pression n’est pas citée', async () => {
    const env = await ouvrir({ seuils: { seuilPression: 10 } });

    expect(env.texte()).toContain('Pourquoi ce créneau');
    expect(env.texte()).not.toContain('Pression :');
  });

  it('given un seuil de ciel couvert publié de 50 %, when les nuages sont à 60 %, then le ciel est dit couvert', async () => {
    const env = await ouvrir({ lire: async () => previsions(60), seuils: { seuilCielCouvert: 50 } });

    expect(env.texte()).toContain('le ciel est couvert');
  });
});
