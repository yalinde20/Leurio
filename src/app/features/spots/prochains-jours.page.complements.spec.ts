/* US 126 : ce que les tests d'acceptation ne couvrent pas (date des heures utilisées, historique, annonce sans meilleur jour). */
import { Location } from '@angular/common';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, RouterOutlet } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import poids from '../../../assets/data/engine-weights.json';
import reglages from '../../../assets/data/moment-ideal.json';
import especes from '../../../assets/data/species.json';
import { CatalogService } from '../../core/data/catalog.service';
import { PoidsPubliesService } from '../../core/data/poids-publies.service';
import { PrevisionsSpot, PrevisionsSpotService } from '../../core/data/previsions-spot.service';
import { SpotsService } from '../../core/data/spots.service';
import { MomentIdealPage } from './moment-ideal.page';
import { ProchainsJoursPage } from './prochains-jours.page';

const HEURE_MS = 3_600_000;
const A_14H20 = new Date('2026-10-24T12:20:00Z');
/** 12 h et 11 h à Paris. */
const RECENTE = new Date('2026-10-24T10:00:00Z');
const ANCIENNE = new Date('2026-10-24T09:00:00Z');

/** 72 heures à partir du 24/10 à 0 h UTC ; à partir du 3e jour, elles viennent d'une lecture plus ancienne. */
const previsions = (enCache = true, anciennesDes = 48): PrevisionsSpot => ({
  heures: Array.from({ length: 72 }, (_, i) => ({
    heure: new Date(Date.UTC(2026, 9, 24) + i * HEURE_MS),
    nuages: 0,
    vent: 15,
    pressionTendance48h: -7,
    ...(i >= anciennesDes && { obtenuesA: ANCIENNE }),
  })),
  tempEau: 14,
  obtenuesA: RECENTE,
  enCache,
});

@Component({ imports: [RouterOutlet], template: '<router-outlet />' })
class Racine {}
@Component({ template: '' })
class Vide {}

async function ouvrir(options: { url?: string; lues?: PrevisionsSpot; categorie?: 1 | 2; maintenant?: Date } = {}) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(options.maintenant ?? A_14H20);
  localStorage.setItem('leurio.onboarding', JSON.stringify({ niveau: 'debutant', especesFavorites: ['SAN'] }));
  TestBed.configureTestingModule({
    providers: [
      provideIonicAngular(),
      provideRouter([
        {
          path: 'spots',
          children: [
            { path: '', component: Vide },
            { path: ':id/moment', component: MomentIdealPage },
            { path: ':id/jours', component: ProchainsJoursPage },
            { path: ':id/jours/:jour', component: MomentIdealPage },
          ],
        },
      ]),
      { provide: SpotsService, useValue: { mesSpots: async () => [{ id: 's1', nom: 'Pont de Cé', lat: 47.43, lng: -0.52, categorie: options.categorie ?? 2, departement: '49' }] } },
      { provide: PrevisionsSpotService, useValue: { lire: async () => options.lues ?? previsions() } },
      {
        provide: CatalogService,
        useValue: { especes: async () => especes, reglagesMomentIdeal: async () => reglages, poidsMoteur: async () => poids, urlFederation: async () => undefined },
      },
      { provide: PoidsPubliesService, useValue: { poids: async () => poids } },
    ],
  });
  const fixture = TestBed.createComponent(Racine);
  const racine = fixture.nativeElement as HTMLElement;
  const router = TestBed.inject(Router);
  router.setUpLocationChangeListener();
  const stabiliser = async () => {
    for (let i = 0; i < 8; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
      await new Promise((r) => setTimeout(r, 0));
    }
  };
  const aller = async (url: string) => {
    await router.navigateByUrl(url);
    await stabiliser();
  };
  const toucher = async (selecteur: string, texte = '') => {
    [...racine.querySelectorAll<HTMLElement>(selecteur)].find((e) => e.textContent!.includes(texte))!.click();
    await stabiliser();
  };
  await aller(options.url ?? '/spots/s1/jours');
  return { racine, router, aller, toucher, stabiliser, texte: () => racine.textContent!.replace(/\s+/g, ' ') };
}

afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
  localStorage.clear();
});

describe('date des prévisions utilisées (US 126)', () => {
  it.each([
    ['moment idéal, couvert par la lecture récente', '/spots/s1/moment', 'à 12 h'],
    ['la liste, dont le 3e jour vient de l’ancienne', '/spots/s1/jours', 'à 11 h'],
    ['le 3e jour ouvert', '/spots/s1/jours/2026-10-26', 'à 11 h'],
  ])('given deux lectures mêlées, when on regarde %s, then la date est la plus ancienne de ses heures', async (_cas, url, quand) => {
    const env = await ouvrir({ url });

    expect(env.texte()).toContain(`Prévisions mises à jour le 24/10 ${quand}`);
  });

  it('given une réponse en ligne complétée par le téléphone, when on consulte la liste, then elle ne dit pas ces heures toutes fraîches', async () => {
    const env = await ouvrir({ lues: previsions(false) });

    expect(env.texte()).toContain('Prévisions mises à jour le 24/10 à 11 h');
  });
});

describe('retours à l’écran et historique (US 126)', () => {
  const retour = (nom: string) => `[aria-label="Retour à ${nom}"]`;

  it('given moment, liste puis jour, when je reviens deux fois à l’écran puis par le geste du système, then aucun écran quitté ne revient', async () => {
    const env = await ouvrir({ url: '/spots' });
    await env.aller('/spots/s1/moment');
    await env.toucher('a.entree');
    await env.toucher('a.jour', 'Demain');

    await env.toucher(retour('Prochains jours'));
    expect(env.router.url).toBe('/spots/s1/jours');
    await env.toucher(retour('Moment idéal'));
    expect(env.router.url).toBe('/spots/s1/moment');
    TestBed.inject(Location).back();
    await env.stabiliser();

    expect(env.router.url).toBe('/spots');
  });

  it('given un jour ouvert, when je touche deux fois de suite le retour, then je ne recule que d’un écran', async () => {
    const env = await ouvrir({ url: '/spots' });
    await env.aller('/spots/s1/moment');
    await env.toucher('a.entree');
    await env.toucher('a.jour', 'Demain');
    const reculer = vi.spyOn(TestBed.inject(Location), 'back');

    const bouton = env.racine.querySelector<HTMLElement>(retour('Prochains jours'))!;
    bouton.click();
    bouton.click();
    await env.stabiliser();

    expect(reculer).toHaveBeenCalledTimes(1);
    expect(env.router.url).toBe('/spots/s1/jours');
  });

  it('given une autre espèce choisie sur le jour, when je reviens à la liste, then elle me suit', async () => {
    const env = await ouvrir();
    await env.toucher('a.jour', 'Demain');
    await env.toucher('[role="radio"]', 'Perche');

    await env.toucher(retour('Prochains jours'));

    expect(env.router.url).toBe('/spots/s1/jours?espece=PER');
    expect(env.racine.querySelector('[aria-checked="true"]')!.textContent!.trim()).toBe('Perche');
  });
});

describe('annonce sans meilleur jour (US 126)', () => {
  const annonce = (env: { racine: HTMLElement }) => env.racine.querySelector('app-prochains-jours .lecteur-ecran[role="status"]')!.textContent!.trim();
  const vides = { ...previsions(), heures: [] };

  it.each([
    ['aucun bon créneau', { url: '/spots/s1/jours?espece=SIL', lues: { ...previsions(), tempEau: 11 } }, 'Silure : pas de bon créneau sur ces trois jours'],
    ['des jours sans prévisions', { lues: vides }, 'Sandre : prévisions indisponibles sur ces trois jours'],
    ['des jours interdits', { categorie: 1 as const, maintenant: new Date('2027-02-10T13:20:00Z') }, 'Sandre : pêche interdite sur ces trois jours'],
    [
      'des jours différents',
      { lues: vides, maintenant: new Date('2026-10-24T18:30:00Z') },
      'Sandre : aujourd’hui, c’est fini pour aujourd’hui ; demain, prévisions indisponibles ; lundi 26 octobre, prévisions indisponibles',
    ],
  ])('given %s, when la liste s’affiche, then le lecteur d’écran entend le résultat', async (_cas, options, attendu) => {
    const env = await ouvrir(options);

    expect(annonce(env)).toBe(attendu);
  });
});
