import { afterNextRender, Component, computed, effect, ElementRef, inject, Injector, OnInit, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';
import { CatalogService, Couleur, Espece, TypeLeurre } from '../../core/data/catalog.service';
import { Prise, PrisesService } from '../../core/data/prises.service';
import { TackleBoxService } from '../../core/data/tackle-box.service';
import { PriseFeuilleComponent } from '../conseil/prise-feuille.component';
import { libelleLeurre, quandPrise, resumerConditions } from '../conseil/prise-format';
import { BoutonRetourComponent } from '../../shared/bouton-retour/bouton-retour.component';
import { PortailDirective } from '../../shared/portail/portail.directive';
import { UnitesService } from '../../shared/unites.service';
import { libelleNombrePrises } from './carnet-format';

/** Une prise prête à afficher. */
interface CartePrise {
  prise: Prise;
  titre: string;
  leurre: string;
  quand: string;
  conditions: string;
}

const nombreTaille = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

/**
 * « Carnet de prises » (US 69, maquette us-332-carnet-de-prises.html, écrans B à H) : les prises du pêcheur, la plus récente d'abord ;
 * toucher une carte ouvre la feuille de saisie en modification (espèce, taille, leurre, photo), d'où l'on peut supprimer la prise après
 * confirmation. Le moment, le lieu et les conditions enregistrés ne changent jamais. Hors ligne, le carnet reste lisible (cache Firestore, PLAN §4).
 */
@Component({
  selector: 'app-carnet',
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, BoutonRetourComponent, PriseFeuilleComponent, PortailDirective],
  host: { class: 'ion-page' },
  styles: `
    ion-title small {
      display: block;
      color: var(--lr-texte-secondaire);
      font-size: 13px;
      font-weight: 500;
      line-height: 15px;
    }
    .liste {
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .prise {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      box-sizing: border-box;
      width: 100%;
      min-height: 96px;
      padding: 12px;
      border: 1px solid var(--lr-bordure);
      border-radius: 16px;
      background: var(--lr-surface);
      color: var(--lr-texte);
      font-family: inherit;
      text-align: left;
    }
    .prise.sync {
      border-style: dashed;
      border-color: var(--lr-texte-secondaire);
    }
    .image {
      display: flex;
      align-items: center;
      justify-content: center;
      flex: none;
      width: 64px;
      height: 64px;
      border: 1px solid var(--lr-bordure);
      border-radius: 12px;
      color: var(--lr-trait);
      object-fit: cover;
    }
    .ico {
      flex: none;
      width: 30px;
      height: 30px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.5;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .ico.petit {
      width: 15px;
      height: 15px;
      stroke-width: 1.75;
    }
    .ico.dim {
      width: 20px;
      height: 20px;
      align-self: center;
      color: var(--lr-texte-secondaire);
      stroke-width: 1.75;
    }
    .corps {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .t1 {
      font: 700 21px/23px var(--lr-police-titre);
    }
    .t2 {
      font: 600 14px/18px var(--lr-police-texte);
    }
    .t3,
    .t4,
    .attente {
      color: var(--lr-texte-secondaire);
    }
    .t3 {
      font: 500 13px/17px var(--lr-police-texte);
    }
    .t4 {
      margin-top: 3px;
      font: 500 12.5px/16px var(--lr-police-texte);
    }
    .attente {
      display: flex;
      align-items: center;
      gap: 5px;
      margin-top: 3px;
      font: 600 13px/17px var(--lr-police-texte);
    }
    .squelette {
      display: flex;
      gap: 12px;
      min-height: 96px;
      box-sizing: border-box;
      padding: 12px;
      border: 1px solid var(--lr-bordure);
      border-radius: 16px;
      background: var(--lr-surface);
    }
    .squelette i {
      display: block;
      border-radius: 6px;
      background-color: var(--lr-sable);
      background-image: repeating-linear-gradient(135deg, var(--lr-bordure) 0 2px, transparent 2px 7px);
    }
    .squelette .vignette {
      flex: none;
      width: 64px;
      height: 64px;
      border-radius: 12px;
    }
    .squelette .lignes {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .chargement {
      margin: 6px 0 0;
      text-align: center;
      font: 500 15px var(--lr-police-texte);
      color: var(--lr-texte-secondaire);
    }
    .vide {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 12px;
      padding: 64px 24px;
      text-align: center;
    }
    .vide .ico {
      width: 72px;
      height: 72px;
      stroke-width: 1.4;
      color: var(--lr-trait);
    }
    .vide .titre {
      margin: 0 0 6px;
      font: 700 28px/30px var(--lr-police-titre);
    }
    .vide .titre.erreur {
      font-size: 24px;
      line-height: 26px;
      color: var(--lr-danger);
    }
    .vide .aide {
      margin: -6px 0 0;
      font: 500 15px/21px var(--lr-police-texte);
      color: var(--lr-texte-secondaire);
    }
    .principal,
    .secondaire {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      min-height: 56px;
      border-radius: 14px;
      font: 700 17px var(--lr-police-texte);
    }
    .principal {
      margin-top: 14px;
      border: 0;
      background: var(--lr-primaire);
      color: var(--lr-sur-primaire);
    }
    .secondaire {
      margin-top: 8px;
      border: 1.5px solid var(--lr-primaire);
      background: transparent;
      color: var(--lr-primaire);
    }
    .message {
      margin: 12px 0 0;
      color: var(--lr-danger);
      font: 600 15px var(--lr-police-texte);
    }
    .voile {
      position: fixed;
      inset: 0;
      z-index: 30;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      background: var(--lr-voile);
    }
    .alerte {
      display: flex;
      flex-direction: column;
      gap: 10px;
      width: 310px;
      max-width: 100%;
      box-sizing: border-box;
      padding: 18px 16px 16px;
      border: 1px solid var(--lr-bordure);
      border-radius: 16px;
      background: var(--lr-surface);
      color: var(--lr-texte);
      outline: none;
    }
    .alerte h3 {
      margin: 0;
      font: 700 24px/26px var(--lr-police-titre);
    }
    .alerte p {
      margin: 0;
      font: 500 15px/20px var(--lr-police-texte);
      color: var(--lr-texte-secondaire);
    }
    .alerte b {
      color: var(--lr-texte);
    }
    .alerte .principal {
      margin-top: 6px;
    }
    .alerte .principal.danger {
      background: var(--lr-danger);
    }
    .alerte .secondaire {
      margin-top: 0;
    }
  `,
  template: `
    <ion-header>
      <ion-toolbar>
        <app-bouton-retour slot="start" libelle="Compte" destination="/compte" />
        <ion-title>
          Carnet de prises
          @if (nombre(); as texte) {
            <small>{{ texte }}</small>
          }
        </ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      @if (cartes(); as liste) {
        @if (liste.length === 0) {
          <div class="vide">
            <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h11a1.5 1.5 0 0 1 1.5 1.5v14A1.5 1.5 0 0 1 17 21H6z" /><path d="M6 4v17M10 9h5M10 13h5" /></svg>
            <p class="titre">Pas encore de prise</p>
            <p class="aide">Note ta première prise depuis l’écran Conseil, en un geste.</p>
            <button type="button" class="principal" (click)="allerAuConseil()">Aller au Conseil</button>
          </div>
        } @else {
          <ul class="liste">
            @for (carte of liste; track carte.prise.id) {
              <li>
                <button type="button" class="prise" [class.sync]="carte.prise.enAttente" (click)="ouvrir(carte.prise)">
                  @if (carte.prise.photoUrl) {
                    <img class="image" [src]="carte.prise.photoUrl" alt="Photo de la prise" />
                  } @else {
                    <span class="image">
                      <svg class="ico" viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M2.5 12c3-4.5 7-6 11-6 2.6 0 4.5 1.4 5.5 3.2L22 6.5v11l-3-2.7c-1 1.8-2.9 3.2-5.5 3.2-4 0-8-1.5-11-6z" />
                        <circle cx="8.5" cy="11" r=".9" fill="currentColor" stroke="none" />
                      </svg>
                    </span>
                  }
                  <span class="corps">
                    <span class="t1">{{ carte.titre }}</span>
                    <span class="t2">{{ carte.leurre }}</span>
                    <span class="t3">{{ carte.quand }}</span>
                    <span class="t4">{{ carte.conditions }}</span>
                    @if (carte.prise.enAttente) {
                      <span class="attente">
                        <svg class="ico petit" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
                        En attente de synchronisation
                      </span>
                    }
                  </span>
                  <svg class="ico dim" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
                </button>
              </li>
            }
          </ul>
        }
      } @else if (prises.erreurLecture()) {
        <div class="vide" role="alert">
          <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg>
          <p class="titre erreur">Impossible de charger ton carnet.</p>
          <button type="button" class="secondaire" (click)="prises.reessayer()">Réessayer</button>
        </div>
      } @else {
        <div class="liste" aria-hidden="true">
          @for (rang of [1, 2, 3]; track rang) {
            <div class="squelette">
              <i class="vignette"></i>
              <span class="lignes"><i style="height: 20px; width: 60%"></i><i style="height: 14px; width: 80%"></i><i style="height: 14px; width: 50%"></i></span>
            </div>
          }
        </div>
        <p class="chargement" role="status">Chargement du carnet…</p>
      }
    </ion-content>
    @if (ouverte(); as prise) {
      <app-prise-feuille [prise]="prise" (ferme)="ouverte.set(null)" (enregistree)="ouverte.set(null)" (supprimer)="confirmation.set(prise)" />
    }
    @if (confirmation(); as prise) {
      <div class="voile" role="presentation" appPortail (click)="$event.target === $event.currentTarget && garder()">
        <div
          #alerte
          class="alerte"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="titre-suppression-prise"
          aria-describedby="texte-suppression-prise"
          tabindex="-1"
          (keydown.escape)="$event.stopPropagation(); garder()"
        >
          <h3 id="titre-suppression-prise">Supprimer cette prise ?</h3>
          <p id="texte-suppression-prise">
            <b>{{ titreDe(prise) }}</b
            >, {{ quandEnPhrase(prise) }}.@if (prise.photoUrl) {
              Sa photo sera supprimée aussi.
            }
            Tu ne pourras pas l’annuler.
          </p>
          <button type="button" class="principal danger" [disabled]="suppressionEnCours()" (click)="supprimer(prise)">Supprimer</button>
          <button type="button" class="secondaire" data-focus (click)="garder()">Garder</button>
          @if (echecSuppression()) {
            <p class="message" role="alert">La suppression n’a pas abouti. Réessaie.</p>
          }
        </div>
      </div>
    }
  `,
})
export class CarnetPage implements OnInit {
  protected readonly prises = inject(PrisesService);
  private readonly catalogue = inject(CatalogService);
  private readonly unites = inject(UnitesService);
  private readonly router = inject(Router);
  private readonly injecteur = inject(Injector);

  private readonly especes = signal<Espece[]>([]);
  private readonly types = signal<TypeLeurre[]>([]);
  private readonly couleurs = signal<Couleur[]>([]);
  private readonly boite = inject(TackleBoxService);
  protected readonly ouverte = signal<Prise | null>(null);
  protected readonly confirmation = signal<Prise | null>(null);
  protected readonly suppressionEnCours = signal(false);
  protected readonly echecSuppression = signal(false);
  private readonly alerte = viewChild<ElementRef<HTMLElement>>('alerte');

  /** `null` tant que le premier instantané n'est pas arrivé. */
  protected readonly cartes = computed<CartePrise[] | null>(() => {
    const liste = this.prises.prises();
    if (liste === null) return null;
    return liste.map((prise) => ({
      prise,
      titre: this.titreDe(prise),
      leurre: this.leurreDe(prise),
      quand: `${quandPrise(new Date(prise.date))} · ${prise.lieu}`,
      conditions: resumerConditions(prise.conditions, this.unites.choix()) ?? 'Conditions inconnues',
    }));
  });

  /** « 12 prises » sous le titre, une fois les prises lues. */
  protected readonly nombre = computed(() => {
    const liste = this.prises.prises();
    return liste === null ? null : libelleNombrePrises(liste.length);
  });

  constructor() {
    // Le focus passe sur « Garder » à l'ouverture de la confirmation.
    effect(() => {
      const alerte = this.alerte()?.nativeElement;
      if (alerte) (alerte.querySelector<HTMLElement>('[data-focus]') ?? alerte).focus();
    });
  }

  ngOnInit(): void {
    void this.catalogue.especes().then((e) => this.especes.set(e), () => undefined);
    void this.catalogue.couleurs().then((c) => this.couleurs.set(c), () => undefined);
    void this.catalogue.typesDeLeurres().then((t) => this.types.set(t), () => undefined);
  }

  /** « Shad 10 cm gardon » ; le nom du type si le leurre a quitté la boîte ; « Leurre non indiqué » sans leurre. */
  private leurreDe(prise: Prise): string {
    const dansBoite = prise.lureId ? this.boite.leurres()?.find((l) => l.id === prise.lureId) : undefined;
    if (dansBoite) return libelleLeurre(dansBoite, this.types(), this.couleurs(), this.unites.choix());
    return prise.typeId ? (this.types().find((t) => t.id === prise.typeId)?.nom ?? prise.typeId) : 'Leurre non indiqué';
  }

  /** « Sandre · 52 cm » : l'espèce est écrite par son code, ou par son nom pour une ancienne prise. */
  protected titreDe(prise: Prise): string {
    const nom = this.especes().find((e) => e.code === prise.espece)?.nom ?? prise.espece;
    return `${nom} · ${nombreTaille.format(prise.tailleCm)} cm`;
  }

  /** « hier à 7 h 30 » (pour la phrase de confirmation). */
  protected quandEnPhrase(prise: Prise): string {
    const texte = quandPrise(new Date(prise.date)).replace(', ', ' à ');
    return `${texte.charAt(0).toLowerCase()}${texte.slice(1)}`;
  }

  protected ouvrir(prise: Prise): void {
    this.ouverte.set(prise);
  }

  protected allerAuConseil(): void {
    void this.router.navigateByUrl('/conseil');
  }

  /** « Garder » (ou Échap, ou le voile) : rien n'est supprimé et la feuille de modification reste ouverte. */
  protected garder(): void {
    if (this.suppressionEnCours()) return;
    this.echecSuppression.set(false);
    this.confirmation.set(null);
    afterNextRender(() => document.querySelector<HTMLElement>('app-prise-feuille [role="dialog"]')?.focus(), { injector: this.injecteur });
  }

  protected async supprimer(prise: Prise): Promise<void> {
    if (this.suppressionEnCours()) return;
    this.echecSuppression.set(false);
    this.suppressionEnCours.set(true);
    try {
      await this.prises.supprimer(prise.id);
      this.confirmation.set(null);
      this.ouverte.set(null);
    } catch {
      this.echecSuppression.set(true);
    } finally {
      this.suppressionEnCours.set(false);
    }
  }
}
