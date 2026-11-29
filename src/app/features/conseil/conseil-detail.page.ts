import { afterNextRender, Component, computed, ElementRef, inject, Injector, OnInit, signal, viewChild } from '@angular/core';
import { Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { IonContent, IonFooter, IonHeader, IonToolbar } from '@ionic/angular';
import { Animation, CatalogService } from '../../core/data/catalog.service';
import { PictogrammeFamilleComponent } from '../../shared/pictogramme-famille/pictogramme-famille.component';
import { TrajectoireComponent } from '../../shared/trajectoire/trajectoire.component';
import { VideoPlayerComponent } from '../../shared/video-player/video-player.component';
import { ConseilDetailStore } from './conseil-detail.store';
import { CRANS_MAX, cransDeVitesse, identiteDuLeurre, libelleTrajectoire, profondeurDe } from './conseil-format';
import { FeuilleConseilComponent } from './feuille-conseil.component';
import { LigneBoiteComponent } from './ligne-boite.component';

/** Ce que le contenu des techniques donne du geste : en attente, lu, ou sans fiche pour cette technique (ou illisible). */
type Geste = { statut: 'chargement' } | { statut: 'pret'; animation: Animation } | { statut: 'absente' };

/**
 * Le combo (US 297) : le détail d'un coup du top 3 et le geste pas à pas, sur un seul écran (il remplace le détail de l'US 86 et la fiche animation de l'US 8).
 * Tout vient du top 3 déjà calculé, rien n'est recalculé ; seul le contenu des techniques (vitesse, étapes, trajectoire, erreur à éviter, vidéos)
 * est lu à l'ouverture. Maquette : docs/maquettes/us-297-le-combo-detail-du-conseil.html.
 */
@Component({
  selector: 'app-conseil-detail',
  imports: [
    IonHeader,
    IonToolbar,
    IonContent,
    IonFooter,
    LigneBoiteComponent,
    PictogrammeFamilleComponent,
    TrajectoireComponent,
    VideoPlayerComponent,
    FeuilleConseilComponent,
  ],
  host: { class: 'ion-page' },
  styles: `
    ion-toolbar {
      --background: var(--lr-fond);
      --border-width: 0;
    }
    .bar {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 4px 20px 0;
      min-height: 56px;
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
      margin: 0;
      font: 600 12px var(--lr-police-titre);
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: var(--lr-texte-secondaire);
    }
    .bar .lbl {
      flex: 1;
    }
    .bar b {
      color: var(--lr-primaire);
      font-weight: 700;
    }
    ion-content {
      --background: var(--lr-fond);
    }
    .defile {
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding: 8px 20px 20px;
      color: var(--lr-texte);
    }
    .ident {
      display: flex;
      align-items: center;
      gap: 16px;
    }
    .tuile {
      flex: none;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 80px;
      height: 80px;
      border: 1px solid var(--lr-bordure);
      border-radius: 18px;
      background: var(--lr-surface);
    }
    .tuile app-pictogramme-famille {
      width: 62px;
      height: 62px;
    }
    h1 {
      margin: 0;
      font: 700 42px/42px var(--lr-police-titre);
    }
    .ident p {
      margin: 4px 0 0;
      font: 500 15px/20px var(--lr-police-texte);
      color: var(--lr-texte-secondaire);
    }
    app-ligne-boite {
      margin: 0;
    }
    .fiche {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 12px 0;
      border-top: 1px solid var(--lr-bordure);
      border-bottom: 1px solid var(--lr-bordure);
    }
    .rj {
      display: grid;
      grid-template-columns: 100px 64px 1fr;
      align-items: center;
      column-gap: 12px;
      min-height: 24px;
    }
    .rj.texte {
      align-items: baseline;
    }
    .rj.texte .val {
      grid-column: 3;
    }
    .val {
      font: 600 15px/19px var(--lr-police-texte);
    }
    .seg {
      display: inline-flex;
      gap: 4px;
    }
    .seg i {
      width: 18px;
      height: 5px;
      border-radius: 2px;
      background: var(--lr-bordure);
    }
    .seg i.on {
      background: var(--lr-primaire);
    }
    .geste-tete {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
    }
    h2.technique {
      margin: 0;
      font: 700 28px/30px var(--lr-police-titre);
    }
    .traj {
      height: 132px;
      border: 1px solid var(--lr-bordure);
      border-radius: 16px;
      overflow: hidden;
      background: var(--lr-eau-mi);
    }
    .etapes {
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .etapes li {
      display: flex;
      gap: 12px;
      align-items: baseline;
    }
    .etapes .n {
      flex: none;
      width: 20px;
      font: 700 22px/1 var(--lr-police-titre);
      color: var(--lr-primaire);
    }
    .etapes b {
      display: block;
      font: 700 16px/20px var(--lr-police-texte);
    }
    .etapes .d {
      display: block;
      font: 500 14px/19px var(--lr-police-texte);
      color: var(--lr-texte-secondaire);
    }
    .eviter {
      display: flex;
      gap: 10px;
      align-items: flex-start;
      padding-top: 12px;
      border-top: 1px solid var(--lr-bordure);
    }
    .eviter .ic {
      margin-top: 1px;
      color: var(--lr-attention);
    }
    .eviter p,
    .absente {
      margin: 0;
      font: 500 15px/21px var(--lr-police-texte);
    }
    .absente {
      color: var(--lr-texte-secondaire);
    }
    .eviter b {
      font-weight: 700;
    }
    .pourquoi {
      padding-top: 12px;
      border-top: 1px solid var(--lr-bordure);
    }
    .pourquoi ul {
      margin: 8px 0 0;
      padding-left: 18px;
    }
    .pourquoi li {
      margin: 0 0 6px;
      font: 500 15px/20px var(--lr-police-texte);
    }
    /* Chargement : des blocs à la place des textes en attente. */
    .sq {
      display: block;
      border-radius: 8px;
      background-color: var(--lr-sable);
      background-image: repeating-linear-gradient(135deg, var(--lr-bordure) 0 2px, transparent 2px 7px);
    }
    .attente {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 24px;
      margin: 0;
      font: 600 15px var(--lr-police-texte);
      color: var(--lr-texte-secondaire);
    }
    .etape-attente {
      display: flex;
      gap: 12px;
      align-items: flex-start;
    }
    .colonne {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    ion-footer ion-toolbar {
      --background: var(--lr-fond);
      --border-width: 1px 0 0;
      --border-color: var(--lr-bordure);
    }
    .pied {
      padding: 10px 20px 0;
    }
    .video {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      width: 100%;
      min-height: 56px;
      border: 0;
      border-radius: 14px;
      background: var(--lr-primaire);
      color: var(--lr-sur-primaire);
      font: 700 17px var(--lr-police-texte);
    }
    .video .ic {
      fill: currentColor;
      stroke: none;
    }
    .video:disabled {
      opacity: 0.5;
    }
  `,
  template: `
    <ion-header>
      <ion-toolbar>
        <div class="bar">
          <button type="button" class="rond" aria-label="Retour à l'écran Conseil" (click)="retour()">
            <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
          </button>
          @if (detail(); as d) {
            <p class="lbl">
              Coup <b>{{ rangAffiche }}</b>@if (d.espece; as e) { · {{ e.toLowerCase() }}}@if (toutesEspeces()) { (espèce choisie : toutes)}
            </p>
          }
        </div>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      @if (detail(); as d) {
        <div class="defile">
          <div class="ident">
            <div class="tuile">
              @if (d.famille; as f) {
                <app-pictogramme-famille [famille]="f" />
              }
            </div>
            <div>
              <h1>{{ d.type }}</h1>
              <p>{{ identite() }}</p>
            </div>
          </div>
          @if (ligne(); as l) {
            <app-ligne-boite [ligne]="l" />
          } @else if (boiteEnLecture()) {
            <span class="sq" style="min-height: 44px; border: 1px solid var(--lr-bordure)" aria-hidden="true"></span>
          }
          <div class="fiche">
            <div class="rj">
              <span class="lbl">Profondeur</span>
              <span class="seg" role="img" [attr.aria-label]="profondeur().crans + ' sur ' + cransMax">
                @for (cran of crans; track cran) {
                  <i [class.on]="cran <= profondeur().crans"></i>
                }
              </span>
              <span class="val">{{ profondeur().libelle }}</span>
            </div>
            @if (animation(); as a) {
              <div class="rj">
                <span class="lbl">Vitesse</span>
                <span class="seg" role="img" [attr.aria-label]="cransDeVitesse(a) + ' sur ' + cransMax">
                  @for (cran of crans; track cran) {
                    <i [class.on]="cran <= cransDeVitesse(a)"></i>
                  }
                </span>
                <span class="val">{{ a.vitesse }}</span>
              </div>
            } @else if (geste().statut === 'chargement') {
              <div class="rj">
                <span class="lbl">Vitesse</span>
                <span class="sq" style="height: 5px; width: 62px; border-radius: 2px" aria-hidden="true"></span>
                <span class="sq" style="height: 16px; width: 150px" aria-hidden="true"></span>
              </div>
            }
            @if (d.poidsTete; as p) {
              <div class="rj texte">
                <span class="lbl">Poids de tête</span>
                <span class="val">{{ p }}</span>
              </div>
            }
            @if (d.postes; as p) {
              <div class="rj texte">
                <span class="lbl">Où le lancer</span>
                <span class="val">{{ p }}</span>
              </div>
            }
          </div>
          @switch (geste().statut) {
            @case ('pret') {
              @if (animation(); as a) {
                <div class="geste-tete">
                  <h2 class="technique">{{ a.nom }}</h2>
                  <p class="lbl">Le geste</p>
                </div>
                <div class="traj">
                  <app-trajectoire [chemin]="a.trajectoire" [libelle]="libelleTrajectoire(a)" />
                </div>
                <ol class="etapes">
                  @for (etape of a.etapes; track $index) {
                    <li>
                      <span class="n">{{ $index + 1 }}</span>
                      <span>
                        <b>{{ etape.titre }}</b>
                        <span class="d">{{ etape.detail }}</span>
                      </span>
                    </li>
                  }
                </ol>
                <div class="eviter">
                  <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l9.5 17h-19z" /><path d="M12 10v5M12 18v.2" /></svg>
                  <p>
                    <b>Erreur à éviter :</b> {{ a.erreurAEviter }}
                  </p>
                </div>
              }
            }
            @case ('chargement') {
              <p class="attente" role="status">Chargement du geste…</p>
              <div class="geste-tete">
                <h2 class="technique">{{ d.animation }}</h2>
                <p class="lbl">Le geste</p>
              </div>
              <div class="traj sq" aria-hidden="true"></div>
              <div class="etapes" aria-hidden="true">
                @for (largeur of [250, 230, 240, 220]; track $index) {
                  <div class="etape-attente">
                    <span class="sq" style="width: 20px; height: 22px"></span>
                    <span class="colonne">
                      <span class="sq" style="height: 16px; width: 90px"></span>
                      <span class="sq" style="height: 14px" [style.width.px]="largeur"></span>
                    </span>
                  </div>
                }
              </div>
              <div class="eviter" aria-hidden="true">
                <span class="sq" style="width: 20px; height: 20px"></span>
                <span class="colonne">
                  <span class="sq" style="height: 15px; width: 100%"></span>
                  <span class="sq" style="height: 15px; width: 70%"></span>
                </span>
              </div>
            }
            @case ('absente') {
              <div class="geste-tete">
                <p class="lbl">Le geste</p>
              </div>
              <p class="absente">Cette animation n'est pas encore décrite</p>
            }
          }
          <div class="pourquoi">
            <h2 class="lbl">Pourquoi ce conseil</h2>
            <ul>
              @for (phrase of d.pourquoi; track $index) {
                <li>{{ phrase }}</li>
              }
            </ul>
          </div>
        </div>
      }
    </ion-content>
    <ion-footer>
      <ion-toolbar>
        <div class="pied">
          <button #boutonVideo type="button" class="video" [disabled]="!animation()" (click)="ouvrirVideo()">
            <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>
            Voir le geste en vidéo
          </button>
        </div>
      </ion-toolbar>
    </ion-footer>
    @if (videoOuverte() && animation(); as a) {
      <app-feuille-conseil titre="Le geste en vidéo" (ferme)="fermerVideo()">
        <app-video-player [videos]="a.videos" [titre]="a.nom" (versConsentements)="ouvrirConsentements()" />
      </app-feuille-conseil>
    }
  `,
})
export class ConseilDetailPage implements OnInit {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly injector = inject(Injector);
  private readonly catalogue = inject(CatalogService);
  private readonly store = inject(ConseilDetailStore);
  private readonly boutonVideo = viewChild.required<ElementRef<HTMLButtonElement>>('boutonVideo');

  private readonly rang = Number(this.route.snapshot.paramMap.get('rang'));
  // Figés à l'ouverture : un nouveau calcul de l'écran « Conseil » (onglet quitté puis retour) ne change pas
  // sous les yeux du pêcheur le conseil qu'il est en train de lire.
  protected readonly rangAffiche = String(this.rang).padStart(2, '0');
  protected readonly toutesEspeces = signal(this.store.toutesEspeces()).asReadonly();
  protected readonly detail = signal(this.store.details().find((d) => d.rang === this.rang) ?? null).asReadonly();
  protected readonly identite = computed(() => {
    const d = this.detail();
    return d ? identiteDuLeurre(d) : '';
  });
  protected readonly profondeur = computed(() => profondeurDe(this.detail()?.zone ?? 'mi-eau'));
  /** La ligne de la boîte de ce conseil : suit la boîte, contrairement au reste du détail. */
  // Les lignes suivent l'ordre des conseils : la ligne du rang n est à l'indice n - 1.
  protected readonly ligne = computed(() => this.store.lignes()[this.rang - 1] ?? null);
  protected readonly boiteEnLecture = this.store.boiteEnLecture;

  protected readonly geste = signal<Geste>({ statut: 'chargement' });
  protected readonly animation = computed(() => {
    const g = this.geste();
    return g.statut === 'pret' ? g.animation : null;
  });
  protected readonly videoOuverte = signal(false);

  protected readonly cransMax = CRANS_MAX;
  protected readonly crans = Array.from({ length: CRANS_MAX }, (_, i) => i + 1);
  protected readonly libelleTrajectoire = (a: Animation): string => libelleTrajectoire(a.etapes);
  protected readonly cransDeVitesse = (a: Animation): number => cransDeVitesse(a.rythme);

  constructor() {
    // Rechargement ou lien direct : le top 3 n'existe plus, on retourne à l'écran « Conseil ».
    if (!this.detail()) void this.router.navigateByUrl('/conseil', { replaceUrl: true });
  }

  async ngOnInit(): Promise<void> {
    const id = this.detail()?.animationId;
    if (!id) return;
    try {
      const trouvee = (await this.catalogue.animations()).find((a) => a.id === id);
      if (trouvee) {
        this.geste.set({ statut: 'pret', animation: trouvee });
        return;
      }
    } catch {
      // Contenu illisible : même message que pour une technique absente du contenu.
    }
    this.geste.set({ statut: 'absente' });
  }

  protected retour(): void {
    this.location.back();
  }

  protected ouvrirVideo(): void {
    this.videoOuverte.set(true);
  }

  /** Le message de la feuille sans vidéo renvoie à Compte › Consentements : la feuille se ferme, la page Compte s'ouvre. */
  protected ouvrirConsentements(): void {
    this.videoOuverte.set(false);
    void this.router.navigateByUrl('/compte/consentements');
  }

  protected fermerVideo(): void {
    this.videoOuverte.set(false);
    // Le focus revient au bouton qui a ouvert la feuille.
    afterNextRender(() => this.boutonVideo().nativeElement.focus({ preventScroll: true }), { injector: this.injector });
  }
}
