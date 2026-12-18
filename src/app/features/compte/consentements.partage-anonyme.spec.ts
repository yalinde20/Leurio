/*
 * US 70 (US 333) : l'interrupteur « Améliorer les conseils » dans Compte (PLAN §4, §7, §9 bis, amendement du 14/12/2026).
 * Maquette validée : docs/maquettes/us-333-partager-anonymement.html (écran E : sous-titre de la ligne Compte ; interrupteur 52 x 32 px).
 *  - « Améliorer les conseils » rejoint les deux interrupteurs en haut de « Confidentialité » (/compte/confidentialite) et dans « Consentements » ;
 *    sous-titre « Partage tes prises et tes 👍/👎, sans ton identité, pour ajuster les conseils de tous. » ; refusé par défaut.
 *  - Un changement s'applique tout de suite et écrit consentements.partageAnonyme (avec analytics et video) dans users/{uid}.
 *  - La ligne « Confidentialité et consentements » de Compte a pour sous-titre « Mesure d’audience, vidéos, partage anonyme, ton identifiant ».
 */
import { HttpInterceptorFn, provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';
import { throwError } from 'rxjs';
import { App } from '../../app';
import { routes } from '../../app.routes';
import { SOURCE_COMPTE, SourceCompte } from '../../core/data/compte.service';
import { ConsentementsService } from '../../core/data/consentements.service';
import { SOURCE_LIAISON } from '../../core/data/liaison-compte';
import { SOURCE_PROFIL } from '../../core/data/profil.service';
import { SOURCE_SPOTS } from '../../core/data/spots.service';
import { SOURCE_TACKLE_BOX } from '../../core/data/tackle-box.service';
import { compact } from './compte-informations.doubles';

const NOM = 'Améliorer les conseils';
const SELECTEUR = 'ion-toggle, [role="switch"], input[type="checkbox"]';
const sansReseau: HttpInterceptorFn = (req) =>
  throwError(() => new Error(`requête non prévue : ${req.url}`));

interface Stocke {
  analytics: boolean;
  video: boolean | null;
  partageAnonyme?: boolean;
}

async function ouvrir(url: string, stocke: Stocke = { analytics: false, video: false }) {
  localStorage.clear();
  localStorage.setItem(
    'leurio.onboarding',
    JSON.stringify({ niveau: 'debutant', especesFavorites: [] }),
  );
  const ecritures: unknown[] = [];
  const compte: SourceCompte = {
    uidCourant: async () => 'u1',
    connecterAnonymement: async () => 'u1',
    profilExiste: async () => true,
    ecrireProfil: async () => undefined,
  };
  await TestBed.configureTestingModule({
    imports: [App],
    providers: [
      provideIonicAngular(),
      provideRouter(routes),
      {
        provide: SOURCE_LIAISON,
        useValue: {
          compteLie: async () => null,
          lier: async () => Promise.reject(new Error('non prévu')),
        },
      },
      provideHttpClient(withInterceptors([sansReseau])),
      { provide: SOURCE_COMPTE, useValue: compte },
      {
        provide: SOURCE_PROFIL,
        useValue: {
          lireConsentements: async () => ({ ...stocke }),
          mettreAJour: async (_u: string, champs: unknown) => void ecritures.push(champs),
        },
      },
      {
        provide: SOURCE_TACKLE_BOX,
        useValue: { uid: async () => null, ecouter: () => () => undefined },
      },
      { provide: SOURCE_SPOTS, useValue: { uid: async () => null, documents: async () => [] } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(App);
  const page = fixture.nativeElement as HTMLElement;
  const stabiliser = async () => {
    for (let i = 0; i < 5; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
      await new Promise((r) => setTimeout(r, 0));
    }
  };
  const router = TestBed.inject(Router);
  router.setUpLocationChangeListener();
  await router.navigateByUrl(url);
  await stabiliser();
  return { page, stabiliser, ecritures, service: TestBed.inject(ConsentementsService) };
}

function interrupteur(page: HTMLElement): HTMLElement {
  const trouve = Array.from(page.querySelectorAll<HTMLElement>(SELECTEUR)).find((el) => {
    const propre = el.getAttribute('aria-label');
    if (propre) return compact(propre).includes(compact(NOM));
    const rangee = el.closest('label') ?? el.parentElement;
    return !!rangee && compact(rangee.textContent ?? '').includes(compact(NOM));
  });
  if (!trouve) throw new Error(`pas d'interrupteur « ${NOM} »`);
  return trouve;
}
const estActif = (el: HTMLElement): boolean =>
  'checked' in el && typeof (el as HTMLInputElement).checked === 'boolean'
    ? (el as HTMLInputElement).checked
    : el.getAttribute('aria-checked') === 'true';
async function basculer(page: HTMLElement, stabiliser: () => Promise<void>) {
  const el = interrupteur(page);
  if (el.tagName === 'ION-TOGGLE') {
    const suivant = !estActif(el);
    (el as HTMLElement & { checked: boolean }).checked = suivant;
    el.dispatchEvent(new CustomEvent('ionChange', { detail: { checked: suivant }, bubbles: true }));
  } else {
    el.click();
  }
  await stabiliser();
}

afterEach(() => {
  TestBed.resetTestingModule();
  localStorage.clear();
});

describe('US 70 : interrupteur « Améliorer les conseils » (partage anonyme)', () => {
  it("given un compte qui n'a rien choisi, when j'ouvre Confidentialité, then « Améliorer les conseils » est désactivé et son sous-titre dit ce qui est partagé", async () => {
    const { page, service } = await ouvrir('/compte/confidentialite', {
      analytics: false,
      video: null,
    });

    expect(page.querySelectorAll(SELECTEUR)).toHaveLength(3);
    expect(estActif(interrupteur(page))).toBe(false);
    expect(compact(page.textContent)).toContain(
      compact(
        'Partage tes prises et tes 👍/👎, sans ton identité, pour ajuster les conseils de tous.',
      ),
    );
    expect(service.partageAnonyme()).toBe(false);
  });

  it("given le partage anonyme accepté dans users/{uid}, when j'ouvre Consentements, then « Améliorer les conseils » est activé", async () => {
    const { page } = await ouvrir('/compte/consentements', {
      analytics: false,
      video: false,
      partageAnonyme: true,
    });

    expect(estActif(interrupteur(page))).toBe(true);
  });

  it("given le partage refusé, when j'active « Améliorer les conseils », then users/{uid} reçoit consentements.partageAnonyme vrai et le service le lit", async () => {
    const { page, stabiliser, ecritures, service } = await ouvrir('/compte/confidentialite', {
      analytics: false,
      video: false,
      partageAnonyme: false,
    });

    await basculer(page, stabiliser);

    expect(estActif(interrupteur(page))).toBe(true);
    expect(ecritures).toEqual([
      { consentements: { analytics: false, video: false, partageAnonyme: true } },
    ]);
    expect(service.partageAnonyme()).toBe(true);
  });

  it('critère 3 : given le partage accepté, when je reviens dans Compte et je désactive « Améliorer les conseils », then users/{uid} reçoit partageAnonyme faux et le service ne partage plus', async () => {
    const { page, stabiliser, ecritures, service } = await ouvrir('/compte/confidentialite', {
      analytics: true,
      video: true,
      partageAnonyme: true,
    });

    await basculer(page, stabiliser);

    expect(estActif(interrupteur(page))).toBe(false);
    expect(ecritures).toEqual([
      { consentements: { analytics: true, video: true, partageAnonyme: false } },
    ]);
    expect(service.partageAnonyme()).toBe(false);
  });

  it("état B : given le partage accepté, when j'ouvre Confidentialité, then la carte « Ce qui est envoyé » et « Ce qui ne l’est jamais » (dont les photos) s'affiche", async () => {
    const { page } = await ouvrir('/compte/confidentialite', { analytics: false, video: false, partageAnonyme: true });

    const texte = compact(page.textContent);
    expect(texte).toContain(compact('Ce qui est envoyé'));
    expect(texte).toContain(compact('Ce qui ne l’est jamais'));
    expect(texte).toContain(compact('Tes photos'));
  });

  it("état B : given le partage refusé, when je l'active, then la carte apparaît sans phrase de retrait", async () => {
    const { page, stabiliser } = await ouvrir('/compte/confidentialite', { analytics: false, video: false, partageAnonyme: false });
    expect(compact(page.textContent)).not.toContain(compact('Ce qui est envoyé'));

    await basculer(page, stabiliser);

    expect(compact(page.textContent)).toContain(compact('Ce qui est envoyé'));
    expect(compact(page.textContent)).not.toContain(compact('Plus rien n’est envoyé'));
  });

  it("état C : given le partage accepté, when je le retire, then la carte disparaît et une phrase role=status dit que ce qui est déjà parti ne peut pas être supprimé", async () => {
    const { page, stabiliser } = await ouvrir('/compte/confidentialite', { analytics: false, video: false, partageAnonyme: true });

    await basculer(page, stabiliser);

    expect(compact(page.textContent)).not.toContain(compact('Ce qui est envoyé'));
    const statuts = Array.from(page.querySelectorAll('[role="status"]')).map((e) => compact(e.textContent));
    expect(statuts).toContain(compact('Plus rien n’est envoyé. Ce qui l’a déjà été est anonyme : on ne peut pas le retrouver pour le supprimer.'));
  });

  it("given l'onglet Compte, when je le regarde, then la ligne « Confidentialité et consentements » a pour sous-titre « Mesure d’audience, vidéos, partage anonyme, ton identifiant »", async () => {
    const { page } = await ouvrir('/compte');

    expect(compact(page.querySelector('ion-content')?.textContent)).toContain(
      compact('Mesure d’audience, vidéos, partage anonyme, ton identifiant'),
    );
  });
});
