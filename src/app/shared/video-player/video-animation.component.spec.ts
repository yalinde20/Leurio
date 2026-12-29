/*
 * US 124 : la sonde de l'hôte vidéo de app-video-animation, pour les cas que les tests de la fiche ne couvrent pas.
 */
import { TestBed } from '@angular/core/testing';
import { CatalogService } from '../../core/data/catalog.service';
import { Animation } from '../../core/data/catalog.types';
import { ConsentementsService } from '../../core/data/consentements.service';
import { VideoAnimationComponent } from './video-animation.component';

const ANIMATION = { id: 'lineaire', nom: 'Linéaire', trajectoire: 't.svg', videos: [{ provider: 'youtube', id: 'abc' }] } as unknown as Animation;

function afficher() {
  TestBed.configureTestingModule({
    providers: [
      { provide: ConsentementsService, useValue: { reponseVideo: () => true } },
      // La trajectoire de l'aperçu ne passe pas par le `fetch` doublé.
      { provide: CatalogService, useValue: { pictogramme: async () => '<svg xmlns="http://www.w3.org/2000/svg"/>' } },
    ],
  });
  const fixture = TestBed.createComponent(VideoAnimationComponent);
  fixture.componentRef.setInput('animation', ANIMATION);
  fixture.componentRef.setInput('consentementsLus', true);
  const stabiliser = async (joue: boolean) => {
    fixture.componentRef.setInput('joue', joue);
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await new Promise((r) => setTimeout(r));
    }
  };
  return { page: fixture.nativeElement as HTMLElement, stabiliser };
}

afterEach(() => vi.unstubAllGlobals());

describe('app-video-animation : la sonde de l\'hôte vidéo', () => {
  it('given le service worker répond 504 à la place d\'un échec réseau, when la vidéo est lancée, then le message de panne s\'affiche', async () => {
    vi.stubGlobal('fetch', async () => new Response(null, { status: 504 }));
    const env = afficher();
    await env.stabiliser(true);

    expect(env.page.querySelector('.panne')).not.toBeNull();
    expect(env.page.querySelector('iframe')).toBeNull();
  });

  it('given la réponse opaque d\'une vraie plateforme, when la vidéo est lancée, then le lecteur reste', async () => {
    vi.stubGlobal('fetch', async () => ({ type: 'opaque', ok: false, status: 0 }));
    const env = afficher();
    await env.stabiliser(true);

    expect(env.page.querySelector('iframe')).not.toBeNull();
  });

  it('given une tentative abandonnée, when sa sonde échoue après le début d\'une nouvelle, then la nouvelle n\'est pas mise en panne', async () => {
    const echecs: ((raison: Error) => void)[] = [];
    vi.stubGlobal('fetch', () => new Promise((_ok, echec) => echecs.push(echec)));
    const env = afficher();
    await env.stabiliser(true);
    await env.stabiliser(false);
    await env.stabiliser(true);
    expect(echecs).toHaveLength(2);

    echecs[0](new TypeError('en retard'));
    await env.stabiliser(true);

    expect(env.page.querySelector('.panne')).toBeNull();
    expect(env.page.querySelector('iframe')).not.toBeNull();
  });

  it('given le focus sur « Réessayer », when je le touche, then le focus reste sur la zone vidéo', async () => {
    vi.stubGlobal('fetch', async () => new Response(null, { status: 504 }));
    const env = afficher();
    document.body.appendChild(env.page);
    await env.stabiliser(true);
    const reessayer = env.page.querySelector<HTMLElement>('.panne button')!;
    reessayer.focus();
    reessayer.click();
    await env.stabiliser(true);

    expect(document.activeElement).toBe(env.page);
  });
});
