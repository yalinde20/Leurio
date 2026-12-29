import { afterNextRender, Component, computed, DestroyRef, effect, ElementRef, inject, input, linkedSignal, OnInit, output, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { IonContent, IonHeader, IonToolbar } from '@ionic/angular';
import { Animation, CatalogService, FamilleLeurre, TypeLeurre } from '../../core/data/catalog.service';
import { ConsentementsService } from '../../core/data/consentements.service';
import { Leurre } from '../../core/data/tackle-box.service';
import { PictogrammeFamilleComponent } from '../../shared/pictogramme-famille/pictogramme-famille.component';
import { formaterLongueur, formaterPoids } from '../../shared/unites';
import { UnitesService } from '../../shared/unites.service';
import { VideoAnimationComponent } from '../../shared/video-player/video-animation.component';

/** « chargement » tant que le contenu n'est pas lu ; une liste vide : illisible ou aucune animation pour ce type. */
type Contenu = 'chargement' | { types: TypeLeurre[]; animations: Animation[] };

/**
 * La fiche d'un leurre de la boîte (US 124) : ce qu'il est, puis les animations de son type, dans l'ordre du contenu, avec leurs vidéos.
 * Une seule vidéo à la fois. Ce n'est pas une boîte de dialogue : un écran de la Boîte, que la page ouvre et ferme selon l'adresse.
 * Maquette : docs/maquettes/us-124-videos-animations-leurre.html.
 */
@Component({
  selector: 'app-fiche-leurre',
  imports: [IonHeader, IonToolbar, IonContent, PictogrammeFamilleComponent, VideoAnimationComponent],
  host: { class: 'ion-page', tabindex: '-1' },
  styles: `
    :host.ion-page {
      z-index: 15;
      background: var(--lr-fond);
      color: var(--lr-texte);
      outline: none;
    }
    ion-toolbar {
      --background: var(--lr-fond);
      --border-width: 0;
      --padding-start: 0;
      --padding-end: 0;
    }
    ion-content {
      --background: var(--lr-fond);
    }
    h1,
    h2,
    p {
      margin: 0;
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
    .lbl {
      font: 600 12px var(--lr-police-titre);
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: var(--lr-texte-secondaire);
    }
    .bar {
      display: flex;
      align-items: center;
      gap: 12px;
      min-height: 64px;
      padding: 4px 20px 8px;
    }
    .bar .lbl {
      flex: 1;
      min-width: 0;
    }
    .rond {
      flex: none;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 48px;
      height: 48px;
      padding: 0;
      border: 1.5px solid var(--lr-bordure);
      border-radius: 24px;
      background: transparent;
      color: var(--lr-texte);
    }
    .modifier {
      flex: none;
      display: flex;
      align-items: center;
      gap: 6px;
      height: 48px;
      padding: 0 14px;
      border: 1.5px solid var(--lr-primaire);
      border-radius: 14px;
      background: transparent;
      color: var(--lr-primaire);
      font: 700 15px var(--lr-police-texte);
    }
    .defile {
      padding: 8px 20px max(40px, env(safe-area-inset-bottom));
      color: var(--lr-texte);
    }
    .ident {
      display: flex;
      align-items: center;
      gap: 16px;
    }
    .vign {
      flex: none;
      display: grid;
      place-items: center;
      box-sizing: border-box;
      width: 80px;
      height: 80px;
      overflow: hidden;
      border: 1px solid var(--lr-bordure);
      border-radius: 18px;
      background: var(--lr-surface);
    }
    .vign app-pictogramme-famille {
      width: 62px;
      height: 62px;
    }
    .vign img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    h1 {
      font: 700 38px/38px var(--lr-police-titre);
    }
    .det {
      font: 500 15px/20px var(--lr-police-texte);
      color: var(--lr-texte-secondaire);
    }
    .sec {
      padding-top: 22px;
    }
    .anim {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 14px 0 20px;
      border-bottom: 1px solid var(--lr-bordure);
    }
    .anim:last-child {
      border-bottom: 0;
    }
    h2 {
      font: 700 28px/30px var(--lr-police-titre);
    }
    .geste {
      font: 500 15px/21px var(--lr-police-texte);
    }
    .refus {
      padding: 10px 0;
      font: 500 16px/23px var(--lr-police-texte);
      color: var(--lr-texte-secondaire);
    }
    .refus a {
      display: inline-flex;
      align-items: center;
      min-height: 48px;
      font-weight: 600;
      color: var(--lr-primaire);
    }
    .attente {
      padding-top: 10px;
      font: 600 15px var(--lr-police-texte);
      color: var(--lr-texte-secondaire);
    }
    .sq {
      display: block;
      border-radius: 8px;
      background-color: var(--lr-sable);
      background-image: repeating-linear-gradient(135deg, var(--lr-bordure) 0 2px, transparent 2px 7px);
    }
  `,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <div class="bar">
          <button type="button" class="rond" aria-label="Retour à ma boîte" (click)="retour.emit()">
            <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
          </button>
          <p class="lbl">Ma boîte</p>
          <button type="button" class="modifier" (click)="ouvrirModification($event)">
            <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4L16.5 4.5l3 3L8 19z" /></svg>
            Modifier
          </button>
        </div>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="defile">
        <div class="ident">
          @if (leurre().photoUrl; as photo) {
            <div class="vign"><img [src]="photo" alt="Photo du leurre" /></div>
          } @else if (famille(); as f) {
            <div class="vign"><app-pictogramme-famille [famille]="f" /></div>
          }
          <div>
            <h1>{{ nom() }}</h1>
            @if (famille(); as f) {
              <p class="lbl">{{ f.nom }}</p>
            }
            <p class="det">{{ details() }}</p>
          </div>
        </div>

        <p class="lbl sec">Comment l'animer</p>
        @if (animations(); as liste) {
          @if (liste.length === 0) {
            <p class="refus">Les animations de ce leurre ne sont pas disponibles pour le moment.</p>
          } @else {
            @if (refus()) {
              <p class="refus">
                La vidéo complète est désactivée. Tu peux l'activer dans
                <a href="/compte/consentements" (click)="allerAuxConsentements($event)">Compte › Consentements</a>.
              </p>
            }
            @for (animation of liste; track animation.id) {
              <article class="anim">
                <h2>{{ animation.nom }}</h2>
                <p class="geste">{{ animation.geste }}</p>
                <app-video-animation
                  [animation]="animation"
                  [joue]="enLecture() === animation.id"
                  [horsLigne]="horsLigne()"
                  [consentementsLus]="consentementsLus()"
                  (lancer)="enLecture.set(animation.id)"
                />
              </article>
            }
          }
        } @else {
          <p class="attente" role="status">Chargement des animations…</p>
          @for (bloc of [1, 2]; track bloc) {
            <div class="anim" aria-hidden="true">
              <span class="sq" style="width: 45%; height: 28px"></span>
              <span class="sq" style="height: 40px"></span>
              <span class="sq" style="height: 150px"></span>
            </div>
          }
        }
      </div>
    </ion-content>
  `,
})
export class FicheLeurreComponent implements OnInit {
  private readonly catalogue = inject(CatalogService);
  private readonly consentements = inject(ConsentementsService);
  private readonly unites = inject(UnitesService);
  private readonly router = inject(Router);

  readonly leurre = input.required<Leurre>();
  /** Nom du type du leurre. */
  readonly nom = input.required<string>();
  readonly famille = input<FamilleLeurre>();
  readonly retour = output<void>();
  /** Porte le bouton « Modifier », à qui rendre le focus à la fermeture du formulaire. */
  readonly modifier = output<HTMLElement>();

  private readonly contenu = signal<Contenu>('chargement');
  /** Les animations du type du leurre, dans l'ordre de ses `techniques` ; null au chargement. */
  protected readonly animations = computed(() => {
    const contenu = this.contenu();
    if (contenu === 'chargement') return null;
    const techniques = contenu.types.find((t) => t.id === this.leurre().typeId)?.techniques ?? [];
    return techniques.map((id) => contenu.animations.find((a) => a.id === id)).filter((a): a is Animation => a !== undefined);
  });

  protected readonly details = computed(() => {
    const { tailleCm, poidsG, couleur, marque } = this.leurre();
    const unites = this.unites.choix();
    return [formaterLongueur(tailleCm, unites), formaterPoids(poidsG, unites), couleur, marque].filter(Boolean).join(' · ');
  });

  protected readonly horsLigne = signal(navigator.onLine === false);
  /** Vrai quand la lecture des consentements est finie, même en échec (la question est alors posée). */
  protected readonly consentementsLus = signal(false);
  /** L'animation dont la vidéo est lancée (une seule). Changer de leurre, de type ou de réseau arrête tout. */
  protected readonly enLecture = linkedSignal<string, string | null>({
    source: () => `${this.leurre().id} ${this.leurre().typeId} ${this.horsLigne()}`,
    computation: () => null,
  });

  /** Vidéos refusées : une seule ligne le dit (hors ligne, c'est le réseau qui manque d'abord). */
  protected readonly refus = computed(
    () =>
      !this.horsLigne() &&
      this.consentementsLus() &&
      this.consentements.reponseVideo() === false &&
      this.videoTierce(),
  );
  /** Une animation de la fiche a une vidéo d'une plateforme : sans elle, les consentements ne sont pas lus. */
  private readonly videoTierce = computed(() => (this.animations() ?? []).some((a) => a.videos.some((v) => v.provider !== 'self')));

  constructor() {
    const majReseau = () => {
      this.horsLigne.set(navigator.onLine === false);
      // Une lecture des consentements en échec est retentée au retour du réseau.
      if (!this.horsLigne() && this.videoTierce() && !this.consentements.charge()) this.lireLesConsentements();
    };
    window.addEventListener('online', majReseau);
    window.addEventListener('offline', majReseau);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('online', majReseau);
      window.removeEventListener('offline', majReseau);
    });
    effect(() => {
      if (this.videoTierce()) untracked(() => this.lireLesConsentements());
    });
    // La boîte derrière devient inerte : le focus passe à la fiche.
    const hote = inject<ElementRef<HTMLElement>>(ElementRef);
    afterNextRender(() => hote.nativeElement.focus({ preventScroll: true }));
  }

  async ngOnInit(): Promise<void> {
    try {
      const [types, animations] = await Promise.all([this.catalogue.typesDeLeurres(), this.catalogue.animations()]);
      this.contenu.set({ types, animations });
    } catch {
      this.contenu.set({ types: [], animations: [] });
    }
  }

  private lireLesConsentements(): void {
    this.consentements.charger().then(
      () => this.consentementsLus.set(true),
      (erreur) => {
        console.warn("Les consentements n'ont pas pu être lus.", erreur);
        this.consentementsLus.set(true);
      },
    );
  }

  protected ouvrirModification(evenement: Event): void {
    // La vidéo ne continue pas sous le formulaire.
    this.enLecture.set(null);
    this.modifier.emit(evenement.currentTarget as HTMLElement);
  }

  protected allerAuxConsentements(evenement: MouseEvent): void {
    // Un clic avec Ctrl, Cmd, Maj, Alt ou un bouton autre que le principal garde le comportement du lien.
    if (evenement.button !== 0 || evenement.ctrlKey || evenement.metaKey || evenement.shiftKey || evenement.altKey) return;
    evenement.preventDefault();
    void this.router.navigateByUrl('/compte/consentements');
  }
}
