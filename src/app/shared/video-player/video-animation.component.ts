import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, input, linkedSignal, output, signal, untracked } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { Animation, VideoHebergee, VideoPropre } from '../../core/data/catalog.types';
import { ConsentementsService } from '../../core/data/consentements.service';
import { TrajectoireComponent } from '../trajectoire/trajectoire.component';
import { adresseLecteur, PLATEFORMES } from './video-player.component';

/** Sans réponse de l'hôte ni chargement du lecteur après ce délai, la vidéo est en panne. */
const DELAI_PANNE_MS = 15_000;

type Etat = 'a-venir' | 'hors-ligne' | 'attente' | 'refusee' | 'apercu' | 'question' | 'lecteur' | 'panne' | 'boucle';

/**
 * La vidéo d'une animation dans la fiche d'un leurre (US 124, PLAN §4, §9 bis) : un aperçu (la trajectoire en décor), puis, au tap,
 * le lecteur officiel de la plateforme, seulement après consentement. La boucle « self » ne sert que sans réseau, ou sans vidéo hébergée,
 * et seulement si son fichier est réellement là. L'écran dit quelle vidéo joue (`joue`) : il n'y en a qu'une à la fois.
 * L'<iframe> ne signale pas ses échecs : au lancement, l'hôte est sondé en `no-cors`.
 */
@Component({
  selector: 'app-video-animation',
  imports: [TrajectoireComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { tabindex: '-1' },
  styles: `
    :host {
      display: block;
      outline: none;
    }
    p {
      margin: 0;
    }
    button {
      font: inherit;
    }
    .ic {
      flex: none;
      width: 20px;
      height: 20px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.75;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .apercu {
      position: relative;
      display: block;
      width: 100%;
      aspect-ratio: 16 / 9;
      margin-top: 4px;
      padding: 0;
      overflow: hidden;
      border: 1px solid var(--lr-bordure);
      border-radius: 16px;
      background: var(--lr-eau-mi);
      color: var(--lr-texte);
    }
    .apercu app-trajectoire {
      position: absolute;
      inset: 0;
    }
    .go {
      position: absolute;
      left: 12px;
      bottom: 12px;
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 48px;
      padding: 0 18px 0 14px;
      border-radius: 14px;
      background: var(--lr-primaire);
      color: var(--lr-sur-primaire);
      font: 700 16px var(--lr-police-texte);
    }
    .go svg {
      width: 20px;
      height: 20px;
      fill: currentColor;
    }
    .lecteur {
      display: block;
      width: 100%;
      aspect-ratio: 16 / 9;
      margin-top: 4px;
      border: none;
      border-radius: 16px;
      background: var(--lr-sable);
    }
    .credit {
      margin-top: 8px;
      font: 500 14px/20px var(--lr-police-texte);
      color: var(--lr-texte-secondaire);
    }
    .credit b {
      font-weight: 600;
      color: var(--lr-texte);
    }
    .mention {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 32px;
      font: 600 15px var(--lr-police-texte);
      color: var(--lr-texte-secondaire);
    }
    .cons,
    .panne {
      display: flex;
      flex-direction: column;
      gap: 12px;
      margin-top: 4px;
      padding: 16px;
      border: 1px solid var(--lr-bordure);
      border-radius: 16px;
      background: var(--lr-surface);
    }
    .cons p {
      font: 500 16px/22px var(--lr-police-texte);
    }
    .cons div {
      display: flex;
      gap: 8px;
    }
    .panne p {
      display: flex;
      gap: 8px;
      font: 600 16px/21px var(--lr-police-texte);
      color: var(--lr-danger);
    }
    .bp,
    .bs {
      flex: 1;
      min-height: 48px;
      padding: 0 10px;
      border: 1.5px solid var(--lr-primaire);
      border-radius: 14px;
      font: 700 16px var(--lr-police-texte);
    }
    .bp {
      background: var(--lr-primaire);
      color: var(--lr-sur-primaire);
    }
    .bs {
      background: transparent;
      color: var(--lr-primaire);
    }
    .panne .bs {
      flex: none;
    }
    .sq {
      display: block;
      aspect-ratio: 16 / 9;
      margin-top: 4px;
      border-radius: 16px;
      background-color: var(--lr-sable);
      background-image: repeating-linear-gradient(135deg, var(--lr-bordure) 0 2px, transparent 2px 7px);
    }
  `,
  template: `
    @switch (etat()) {
      @case ('a-venir') {
        <p class="mention">
          <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
          Vidéo à venir
        </p>
      }
      @case ('hors-ligne') {
        <p class="mention">
          <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18h10.5a3.5 3.5 0 0 0 .6-6.95A5.5 5.5 0 0 0 7.6 9.1 4.5 4.5 0 0 0 7 18zM4 4l16 16" /></svg>
          Vidéo indisponible hors ligne
        </p>
      }
      @case ('attente') {
        <span class="sq" aria-hidden="true"></span>
      }
      @case ('apercu') {
        <button type="button" class="apercu" [attr.aria-label]="'Lire ' + quoi() + ' : ' + animation().nom" (click)="toucher()">
          <app-trajectoire aria-hidden="true" [decor]="true" [chemin]="animation().trajectoire" [libelle]="animation().nom" />
          <span class="go">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>
            Lire {{ quoi() }}
          </span>
        </button>
      }
      @case ('question') {
        <div class="cons">
          <p>Cette vidéo est hébergée par {{ plateforme() }}. La charger ?</p>
          <div>
            <button type="button" class="bs" (click)="repondre(false)">Non merci</button>
            <button type="button" class="bp" (click)="repondre(true)">Charger la vidéo</button>
          </div>
        </div>
      }
      @case ('lecteur') {
        <iframe
          class="lecteur"
          [src]="adresseSure()"
          [title]="'Vidéo ' + plateforme() + ' : ' + animation().nom"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowfullscreen
          referrerpolicy="strict-origin-when-cross-origin"
          (load)="surChargement($event)"
        ></iframe>
        @if (hebergee()?.auteur; as auteur) {
          <p class="credit">Vidéo : <b>{{ auteur }}</b></p>
        }
      }
      @case ('panne') {
        <div class="panne" role="alert">
          <p>
            <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l9.5 17h-19zM12 10v5M12 18v.2" /></svg>
            La vidéo ne se charge pas.
          </p>
          <button type="button" class="bs" (click)="reessayer()">Réessayer</button>
        </div>
      }
      @case ('boucle') {
        <video
          class="lecteur"
          [src]="'assets/' + boucle()?.fichier"
          [attr.aria-label]="'Boucle : ' + animation().nom"
          [muted]="true"
          muted
          autoplay
          loop
          controls
          playsinline
          (error)="boucleLivree.set(false)"
        ></video>
      }
    }
  `,
})
export class VideoAnimationComponent {
  private readonly sanitizer = inject(DomSanitizer);
  private readonly hote = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly consentements = inject(ConsentementsService);

  readonly animation = input.required<Animation>();
  /** Cette vidéo est celle que le pêcheur a lancée. */
  readonly joue = input(false);
  readonly horsLigne = input(false);
  readonly consentementsLus = input(false);
  readonly lancer = output<void>();

  protected readonly hebergee = computed(() => this.animation().videos.find((v): v is VideoHebergee => v.provider !== 'self'));
  protected readonly boucle = computed(() => this.animation().videos.find((v): v is VideoPropre => v.provider === 'self'));
  protected readonly plateforme = computed(() => {
    const video = this.hebergee();
    return video ? PLATEFORMES[video.provider] : '';
  });
  private readonly adresse = computed(() => {
    const video = this.hebergee();
    if (!video) return '';
    // Le tap sur l'aperçu vaut lancement : le lecteur démarre sans second tap.
    const adresse = new URL(adresseLecteur(video));
    adresse.searchParams.set('autoplay', '1');
    return adresse.toString();
  });
  protected readonly adresseSure = computed(() => this.sanitizer.bypassSecurityTrustResourceUrl(this.adresse()));

  /** Le fichier de la boucle est-il là ? null tant qu'on ne le sait pas. */
  protected readonly boucleLivree = signal<boolean | null>(null);
  private readonly question = signal(false);
  /** L'échec du lancement en cours ; oublié quand la vidéo n'est plus celle lancée. */
  protected readonly panne = linkedSignal({ source: () => this.joue(), computation: () => false });
  private finDuDelai: () => void = () => undefined;

  protected readonly etat = computed<Etat>(() => {
    const hebergee = this.hebergee();
    const boucle = this.boucle();
    if (!hebergee && !boucle) return 'a-venir';
    const livree = this.boucleLivree();
    if (this.horsLigne() || !hebergee) {
      const absente = this.horsLigne() ? 'hors-ligne' : 'a-venir';
      if (!boucle || livree === false) return absente;
      if (livree === null) return 'attente';
      return this.joue() ? 'boucle' : 'apercu';
    }
    if (!this.consentementsLus()) return 'attente';
    const reponse = this.consentements.reponseVideo();
    if (reponse === false) return 'refusee';
    if (reponse === true && this.joue()) return this.panne() ? 'panne' : 'lecteur';
    return reponse === null && this.question() ? 'question' : 'apercu';
  });
  /** Ce que propose l'aperçu : la vidéo hébergée en ligne, sinon la boucle. */
  protected readonly quoi = computed(() => (this.hebergee() && !this.horsLigne() ? 'la vidéo' : 'la boucle'));
  private readonly lecteurAffiche = computed(() => this.etat() === 'lecteur');

  constructor() {
    // La boucle n'est cherchée que lorsqu'elle peut servir. Le serveur rend index.html pour un fichier absent : on vérifie le type.
    effect((onCleanup) => {
      const boucle = this.boucle();
      const utile = this.horsLigne() || !this.hebergee();
      this.boucleLivree.set(null);
      if (!boucle || !utile) return;
      let perime = false;
      onCleanup(() => (perime = true));
      const conclure = (livree: boolean) => {
        if (!perime) this.boucleLivree.set(livree);
      };
      fetch(`assets/${boucle.fichier}`).then(
        (reponse) => {
          // Seul l'en-tête compte : la vidéo n'est pas téléchargée ici.
          void reponse.body?.cancel();
          conclure(reponse.ok && (reponse.headers.get('content-type') ?? '').startsWith('video/'));
        },
        () => conclure(false),
      );
    });

    // Une tentative par apparition du lecteur : sa sonde et son délai sont abandonnés avec lui.
    effect((onCleanup) => {
      if (!this.lecteurAffiche()) return;
      const adresse = untracked(this.adresse);
      const abandon = new AbortController();
      let perime = false;
      const echec = () => {
        if (perime) return;
        // Le lecteur va disparaître : s'il avait le focus, la zone vidéo le garde.
        if (this.hote.contains(document.activeElement)) this.garderLeFocus();
        this.panne.set(true);
      };
      const delai = setTimeout(echec, DELAI_PANNE_MS);
      this.finDuDelai = () => clearTimeout(delai);
      onCleanup(() => {
        perime = true;
        clearTimeout(delai);
        abandon.abort();
      });
      fetch(adresse, { mode: 'no-cors', signal: abandon.signal }).then((reponse) => {
        // Le service worker ne rejette pas un échec réseau : il répond 504. Une vraie réponse d'un autre hôte est « opaque ».
        if (reponse.type !== 'opaque' && !reponse.ok) echec();
        else clearTimeout(delai);
      }, echec);
    });
  }

  /** Le bouton touché va quitter la page : le focus (clavier, VoiceOver) reste sur la zone vidéo, dont le contenu change. */
  private garderLeFocus(): void {
    this.hote.focus({ preventScroll: true });
  }

  protected reessayer(): void {
    this.garderLeFocus();
    this.panne.set(false);
  }

  protected toucher(): void {
    this.garderLeFocus();
    if (this.quoi() === 'la vidéo' && this.consentements.reponseVideo() !== true) this.question.set(true);
    else this.lancer.emit();
  }

  protected repondre(accepte: boolean): void {
    this.garderLeFocus();
    this.question.set(false);
    // Le choix s'applique tout de suite ; l'écriture dans users/{uid} part au retour du serveur (ou du réseau).
    this.consentements.modifier('video', accepte).catch((erreur) => console.warn("Le consentement n'a pas pu être envoyé au profil.", erreur));
    if (accepte) this.lancer.emit();
  }

  protected surChargement(evenement: Event): void {
    // Un <iframe> encore sans adresse « charge » une page vide : ce n'est pas le lecteur.
    if ((evenement.target as HTMLIFrameElement).getAttribute('src')) this.finDuDelai();
  }
}
