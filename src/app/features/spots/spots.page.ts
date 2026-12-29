import { NgTemplateOutlet } from '@angular/common';
import { afterNextRender, Component, computed, DestroyRef, effect, ElementRef, HostListener, inject, Injector, signal, untracked, viewChild } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { IonContent, IonHeader, IonToolbar } from '@ionic/angular';
import * as L from 'leaflet';
import { CatalogService } from '../../core/data/catalog.service';
import type { Federation } from '../../core/data/catalog.types';
import { etatOuverture, prochaineOuverture1reCategorie } from '../../core/regulation/calendar';
import { GeoService } from '../../core/data/geo.service';
import { LieuDemandeService } from '../../core/data/lieu-demande.service';
import { PositionService } from '../../core/data/position.service';
import { Milieu, SaisieSpot, SpotEnregistre, SpotsService } from '../../core/data/spots.service';
import { messagePreparation, SortieService } from '../../core/data/sortie.service';
import { ResultatTempEau, TemperatureEauService } from '../../core/data/temperature-eau.service';
import { UnitesService } from '../../shared/unites.service';
import { formaterSourceEau, formaterTempEau } from '../conseil/conditions-format';
import { ATTRIBUTION, iconeSpot, TUILES } from './carte-spots';
import { SpotFormulaireComponent } from './spot-formulaire.component';

/** France métropolitaine entière (Corse comprise), à l'échelle d'un pays. */
const BORNES_FRANCE: L.LatLngBoundsLiteral = [
  [41.3, -5.2],
  [51.1, 9.6],
];
/** Repli sans taille de carte (page pas encore affichée) : le centre de ces bornes et un zoom de pays. */
const CENTRE_FRANCE: L.LatLngTuple = [46.6, 2.5];
const ZOOM_FRANCE = 5;
/** Marges du cadrage des spots : un spot ne se range jamais sous les zooms (en haut à gauche, 48 px) ni sous la mention hors ligne (en haut), et son nom, à droite du point, reste lisible. */
const MARGE_HAUT_GAUCHE: L.PointTuple = [84, 120];
const MARGE_BAS_DROITE: L.PointTuple = [120, 48];
/** Échelle d'une commune, pour la position de l'utilisateur ou un spot seul. */
const ZOOM_COMMUNE = 13;
/** Zoom d'un ensemble de spots quand la carte n'a pas encore de taille (page pas encore affichée). */
const ZOOM_SANS_TAILLE = 8;

const LIBELLES_MILIEU: Record<Milieu, string> = { riviere: 'Rivière', lac: 'Lac', canal: 'Canal' };

type Etat = { type: 'chargement' } | { type: 'erreur' } | { type: 'pret'; spots: SpotEnregistre[] };

const FORMAT_REOUVERTURE = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/** Minuit local du jour d'une date, en millisecondes. */
function debutDuJour(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Le spot choisi, avec ce que le panneau en dit. */
interface SpotChoisi {
  spot: SpotEnregistre;
  detail: string;
  /** Date de réouverture, en toutes lettres, d'un spot de 1re catégorie fermé ; `null` sinon (PLAN §6). */
  reouverture: string | null;
}

/** La température de l'eau du panneau : la valeur et son unité (« 11,5 » « °C »), ou « Inconnue » sans unité. */
interface EauAffichee {
  valeur: string;
  unite: string | null;
  source: string | null;
  inconnue: boolean;
}

/**
 * Les spots sur une carte sobre (US 299, restyle des US 3, 4, 7 et 15) : la carte occupe l'écran, on choisit un spot en touchant
 * son point, et le panneau du bas le décrit et propose « Pêcher ici » et « Ma sortie ».
 * Maquette : docs/maquettes/us-299-les-spots-sur-une-carte-sobre.html.
 */
@Component({
  selector: 'app-spots',
  imports: [NgTemplateOutlet, IonHeader, IonToolbar, IonContent, RouterOutlet, SpotFormulaireComponent],
  host: { class: 'ion-page' },
  styles: `
    /* Dès que la page enfant est dans le DOM, l'écran « Mes spots » lui laisse la place (il reste vivant : carte et spot choisi). */
    :host:has(> router-outlet + *) > ion-header,
    :host:has(> router-outlet + *) > ion-content {
      display: none;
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
    svg {
      flex: none;
      fill: none;
      stroke: currentColor;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .ic {
      width: 20px;
      height: 20px;
      stroke-width: 1.75;
    }
    .ic.plein {
      fill: currentColor;
      stroke: none;
    }
    .lbl {
      display: flex;
      align-items: center;
      gap: 4px;
      margin: 0;
      font: 600 12px var(--lr-police-titre);
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: var(--lr-texte-secondaire);
    }
    .lbl .ic {
      width: 13px;
      height: 13px;
    }

    /* Haut : retour, titre et nombre de spots, bouton Ajouter. */
    .bar {
      display: flex;
      align-items: center;
      gap: 12px;
      min-height: 64px;
      padding: 4px 20px 8px;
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
    .titre {
      flex: 1;
      min-width: 0;
      min-height: 32px;
    }
    h1 {
      margin: 0;
      font: 700 30px/32px var(--lr-police-titre);
    }
    .ajout {
      flex: none;
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 48px;
      height: 48px;
      padding: 0 14px;
      border: 1.5px solid var(--lr-primaire);
      border-radius: 14px;
      background: transparent;
      color: var(--lr-primaire);
      font: 700 15px var(--lr-police-texte);
    }

    /* Le corps : la carte prend la hauteur disponible, le panneau est fixé dessous. */
    .corps {
      display: flex;
      flex-direction: column;
      height: 100%;
    }
    .bloc-carte {
      position: relative;
      /* Les contrôles de Leaflet (z-index jusqu'à 1000) restent sous le formulaire d'ajout. */
      isolation: isolate;
      flex: 1 1 0;
      min-height: 0;
      border-top: 1px solid var(--lr-bordure);
    }
    .carte {
      position: absolute;
      inset: 0;
    }
    .hors-ligne {
      position: absolute;
      top: 10px;
      right: 10px;
      z-index: 1000;
      margin: 0;
      padding: 6px 10px;
      border: 1px solid var(--lr-bordure);
      border-radius: 8px;
      background: var(--lr-surface);
      color: var(--lr-texte);
      font-size: 14px;
      font-weight: 600;
    }

    /* Le panneau du bas. */
    .panneau {
      flex: none;
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 14px 20px max(16px, env(safe-area-inset-bottom));
      border-top: 1px solid var(--lr-bordure);
      background: var(--lr-surface);
      color: var(--lr-texte);
    }
    .panneau.bas {
      padding-top: 10px;
    }
    .panneau p {
      margin: 0;
    }
    .l1 {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
    }
    h2 {
      margin: 0;
      min-width: 0;
      font: 700 28px/30px var(--lr-police-titre);
    }
    .temp {
      flex: none;
      font: 700 26px/1 var(--lr-police-titre);
    }
    .temp small {
      font-size: 15px;
    }
    .temp.inconnue {
      font-size: 20px;
      color: var(--lr-texte-secondaire);
    }
    .source,
    .detail,
    .attente {
      font: 500 14px/19px var(--lr-police-texte);
      color: var(--lr-texte-secondaire);
    }
    .source {
      margin-top: -2px;
      text-align: right;
    }
    .statut {
      margin-top: 4px;
      font: 500 14px/19px var(--lr-police-texte);
      color: var(--lr-texte-secondaire);
    }
    .ok {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--lr-ok);
      font-weight: 700;
    }
    .pastille {
      width: 8px;
      height: 8px;
      border-radius: 4px;
      background: var(--lr-ok);
    }
    .ferme {
      display: flex;
      flex-direction: column;
      margin-top: 6px;
      padding: 8px 12px;
      border: 1px solid var(--lr-danger);
      border-left-width: 4px;
      border-radius: 12px;
      background: var(--lr-fond);
    }
    .ferme .t {
      font-size: 15px;
      font-weight: 700;
      color: var(--lr-danger);
    }
    .ferme .d {
      margin-top: 2px;
      font-size: 15px;
      color: var(--lr-texte);
    }
    .ferme .mention {
      margin-top: 4px;
      font-size: 14px;
      color: var(--lr-texte-secondaire);
    }
    .sans-lien {
      font: 500 14px/19px var(--lr-police-texte);
      color: var(--lr-texte-secondaire);
    }
    .lien-federation {
      display: flex;
      align-items: center;
      gap: 6px;
      min-height: 48px;
      color: var(--lr-primaire);
      font-size: 16px;
      font-weight: 600;
      text-decoration: underline;
      text-underline-offset: 3px;
    }
    .lien-federation svg {
      width: 16px;
      height: 16px;
      stroke-width: 1.6;
    }
    .moment {
      display: flex;
      align-items: center;
      gap: 12px;
      min-height: 52px;
      margin-bottom: 8px;
      border-block: 1px solid var(--lr-bordure);
      color: var(--lr-texte);
      font: 700 16px var(--lr-police-texte);
      text-decoration: none;
    }
    .moment span {
      flex: 1;
    }
    .moment .ic {
      color: var(--lr-primaire);
    }
    .actions {
      display: grid;
      grid-template-columns: 1.2fr 1fr;
      gap: 8px;
    }
    .actions.seul {
      grid-template-columns: 1fr;
    }
    .btn {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      height: 56px;
      border-radius: 14px;
      font: 700 17px var(--lr-police-texte);
    }
    .btn.pri {
      border: 0;
      background: var(--lr-primaire);
      color: var(--lr-sur-primaire);
    }
    .btn.sec {
      border: 1.5px solid var(--lr-primaire);
      background: transparent;
      color: var(--lr-primaire);
    }
    .btn[disabled] {
      opacity: 0.5;
    }
    .panneau .message-sortie {
      margin-top: 8px;
      font: 600 16px/21px var(--lr-police-texte);
    }
    .message-sortie.prete {
      color: var(--lr-primaire);
    }
    .message-sortie.echec {
      color: var(--lr-danger);
    }
    .message,
    .indice {
      display: flex;
      align-items: center;
      min-height: 48px;
      font-size: 16px;
      color: var(--lr-texte-secondaire);
    }
  `,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <div class="bar">
          <button type="button" class="rond" aria-label="Conseil" (click)="retour()">
            <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
          </button>
          <div class="titre">
            <h1>Mes spots</h1>
            @if (nombre(); as n) {
              <p class="lbl">
                <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
                {{ n }}
              </p>
            }
          </div>
          @if (avecSpots() || etat().type === 'erreur') {
            <button #ajouterHaut type="button" class="ajout" aria-label="Ajouter un spot" (click)="ouvrirFormulaire()">
              <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
              Ajouter
            </button>
          }
        </div>
      </ion-toolbar>
    </ion-header>
    <ion-content [scrollY]="false">
      <div class="corps">
        <div class="bloc-carte">
          <div #carte class="carte" role="region" aria-label="Carte des spots"></div>
          @if (horsLigne()) {
            <p class="hors-ligne" role="status">Hors ligne : carte incomplète</p>
          }
        </div>
        @switch (etat().type) {
          @case ('chargement') {
            <section class="panneau bas" aria-label="Chargement">
              <p class="message" role="status">Chargement des spots…</p>
            </section>
          }
          @case ('erreur') {
            <section class="panneau" aria-label="Erreur">
              <p class="message" role="alert">Tes spots ne sont pas disponibles pour le moment.</p>
              <ng-container [ngTemplateOutlet]="ajouterDuPanneau" />
            </section>
          }
          @default {
            @if (!avecSpots()) {
              <section class="panneau" aria-label="Aucun spot">
                <p class="message">Aucun spot pour l'instant</p>
                <ng-container [ngTemplateOutlet]="ajouterDuPanneau" />
              </section>
            } @else if (spotChoisi(); as choisi) {
              <section class="panneau" aria-label="Spot choisi">
                <div class="l1">
                  <h2>{{ choisi.spot.nom }}</h2>
                  @if (eau(); as e) {
                    <p class="temp" [class.inconnue]="e.inconnue">
                      {{ e.valeur }}@if (e.unite) {<small> {{ e.unite }}</small>}
                    </p>
                  } @else {
                    <p class="temp inconnue" aria-busy="true">…</p>
                  }
                </div>
                @if (eau()?.source; as source) {
                  <p class="source">{{ source }}</p>
                }
                <p class="detail">{{ choisi.detail }}</p>
                @if (choisi.spot.enAttente) {
                  <p class="attente">Pas encore synchronisé : il le sera au retour du réseau.</p>
                }
                @if (choisi.reouverture; as reouverture) {
                  <div class="ferme" role="note">
                    <span class="t">Fermé : la 1re catégorie est hors saison</span>
                    <span class="d">Réouverture le {{ reouverture }}</span>
                    <span class="mention">À vérifier dans l'arrêté de ton département</span>
                  </div>
                } @else {
                  <p class="statut">
                    <span class="ok"><span class="pastille"></span>Pêche ouverte</span>
                    <span class="mention"> · À vérifier dans l'arrêté de ton département</span>
                  </p>
                }
                @if (federations()[choisi.spot.departement]; as f) {
                  <a class="lien-federation" [href]="f.url" target="_blank" rel="noopener">
                    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9 2h5v5M14 2 7.5 8.5M12 9.5V13a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3.5" /></svg>
                    Site de la fédération
                  </a>
                } @else if (choisi.reouverture && federations()[choisi.spot.departement] === null) {
                  <p class="sans-lien">Pas de lien pour ce département : cherche ta fédération départementale de pêche</p>
                }
                <a class="moment" href="/spots/{{ choisi.spot.id }}/moment" (click)="ouvrirMoment($event, choisi.spot)">
                  <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></svg>
                  <span>Moment idéal aujourd’hui</span>
                  <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
                </a>
                <div class="actions">
                  <button type="button" class="btn pri" (click)="pecherIci(choisi.spot)">
                    <svg class="ic plein" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>
                    Pêcher ici
                  </button>
                  <button type="button" class="btn sec" [disabled]="preparation() !== null" (click)="preparerLaSortie(choisi.spot)">
                    <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 7V5.5A2.5 2.5 0 0 1 11 3h2a2.5 2.5 0 0 1 2.5 2.5V7" /><rect x="4.5" y="7" width="15" height="14" rx="4" /><path d="M8.5 13.5h7M12 13.5v3" /></svg>
                    {{ preparation() === choisi.spot.id ? 'Préparation…' : 'Ma sortie' }}
                  </button>
                </div>
                @if (messageSortie(); as m) {
                  <p class="message-sortie" [class.prete]="m.type === 'prete'" [class.echec]="m.type !== 'prete'" [attr.role]="m.type === 'prete' ? 'status' : 'alert'">{{ m.texte }}</p>
                }
              </section>
            } @else {
              <section class="panneau bas" aria-label="Choisir un spot">
                <p class="indice">Touche un spot sur la carte pour le choisir.</p>
              </section>
            }
          }
        }
      </div>
    </ion-content>
    <ng-template #ajouterDuPanneau>
      <div class="actions seul">
        <button #ajouterBas type="button" class="btn pri" (click)="ouvrirFormulaire()">
          <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          Ajouter un spot
        </button>
      </div>
    </ng-template>
    @if (formulaireOuvert()) {
      <app-spot-formulaire [echec]="echec()" [enCours]="enCours()" (valide)="enregistrer($event)" (annuler)="fermerFormulaire()" />
    }
    <router-outlet />
  `,
})
export class SpotsPage {
  private readonly spots = inject(SpotsService);
  private readonly position = inject(PositionService);
  private readonly geo = inject(GeoService);
  private readonly catalogue = inject(CatalogService);
  private readonly lieuDemande = inject(LieuDemandeService);
  private readonly sortie = inject(SortieService);
  private readonly temperatureEau = inject(TemperatureEauService);
  private readonly unites = inject(UnitesService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly conteneur = viewChild.required<ElementRef<HTMLElement>>('carte');
  private readonly boutonAjouterHaut = viewChild<ElementRef<HTMLElement>>('ajouterHaut');
  private readonly boutonAjouterBas = viewChild<ElementRef<HTMLElement>>('ajouterBas');

  protected readonly etat = signal<Etat>({ type: 'chargement' });
  protected readonly choisi = signal<string | null>(null);
  /** Fédération par département, lue dans le contenu : absent tant que la recherche court, `null` si le contenu n'en a pas. */
  protected readonly federations = signal<Record<string, Federation | null>>({});
  protected readonly horsLigne = signal(navigator.onLine === false);
  /** Le spot dont la sortie se prépare, `null` sinon. */
  protected readonly preparation = signal<string | null>(null);
  /** Température de l'eau des spots choisis, par identifiant de spot ; une température inconnue est redemandée au prochain choix. */
  private readonly eaux = signal<Record<string, ResultatTempEau>>({});
  private readonly eauxEnCours = new Set<string>();
  /** Résultat de « Ma sortie » sur le spot choisi ; effacé quand un autre spot est choisi. */
  protected readonly messageSortie = signal<{ type: 'prete' | 'hors ligne' | 'echec'; texte: string } | null>(null);
  protected readonly formulaireOuvert = signal(false);
  protected readonly echec = signal(false);
  protected readonly enCours = signal(false);
  /** Le jour local (minuit, en millisecondes) : relu quand l'app revient au premier plan, pour qu'un bandeau « Fermé » suive le changement de saison. */
  private readonly jour = signal(debutDuJour(new Date()));
  protected readonly avecSpots = computed(() => {
    const etat = this.etat();
    return etat.type === 'pret' && etat.spots.length > 0;
  });
  /** « 3 spots privés », « 1 spot privé » ou « Aucun spot » ; `null` tant que les spots ne sont pas lus (chargement, erreur). */
  protected readonly nombre = computed(() => {
    const etat = this.etat();
    if (etat.type !== 'pret') return null;
    const n = etat.spots.length;
    return n === 0 ? 'Aucun spot' : `${n} ${n === 1 ? 'spot privé' : 'spots privés'}`;
  });
  protected readonly spotChoisi = computed<SpotChoisi | null>(() => {
    const etat = this.etat();
    const id = this.choisi();
    if (etat.type !== 'pret' || id === null) return null;
    const spot = etat.spots.find((s) => s.id === id);
    if (!spot) return null;
    return { spot, detail: this.detail(spot), reouverture: this.reouverture(spot, new Date(this.jour())) };
  });
  /** La température de l'eau du spot choisi ; `null` tant qu'elle se cherche. */
  protected readonly eau = computed<EauAffichee | null>(() => {
    const id = this.choisi();
    const resultat = id === null ? undefined : this.eaux()[id];
    if (!resultat) return null;
    const texte = formaterTempEau(resultat.statut === 'connue' ? resultat.tempEauC : null, this.unites.choix());
    const [valeur, unite] = texte.split(' ');
    return { valeur, unite: unite ?? null, source: formaterSourceEau(resultat), inconnue: resultat.statut !== 'connue' };
  });

  /** Départements dont la fédération a déjà été demandée au contenu. */
  private readonly federationsDemandees = new Set<string>();
  private readonly carte = signal<L.Map | null>(null);
  private readonly marqueurs = new Map<string, L.Marker>();
  /** Les spots de la carte, par identifiant : de quoi dessiner chaque marqueur (nom, en attente de synchronisation). */
  private spotsParId = new Map<string, SpotEnregistre>();
  /** L'apparence dessinée de chaque marqueur (choisi, en attente) : de quoi ne redessiner que ce qui change. */
  private readonly apparences = new Map<string, string>();
  private calque: L.LayerGroup | null = null;
  /** Vrai quand le cadrage des spots a été fait sur une carte sans taille (page pas encore affichée) : à refaire à l'affichage. */
  private cadrageAReprendre = false;
  /** Vrai quand la vue France entière a été posée sur une carte sans taille : à refaire à l'affichage. */
  private franceAReprendre = false;
  /** Vrai dès que l'utilisateur déplace ou zoome la carte : une position GPS tardive ne la recentre plus. */
  private utilisateurABouge = false;
  /** Les spots dont la carte montre les marqueurs et le cadrage (identité, nom, position) : `null` tant que rien n'est affiché. */
  private spotsAffiches: string | null = null;
  private detruit = false;

  constructor() {
    afterNextRender(() => this.creerCarte());
    const arreterEcoute = this.spots.ecouter(
      (spots) => {
        // Le spot choisi a été supprimé ailleurs : plus rien n'est choisi, et la carte se cadre de nouveau sur les spots.
        const choisi = untracked(this.choisi);
        if (choisi !== null && !spots.some((s) => s.id === choisi)) {
          this.choisi.set(null);
          this.messageSortie.set(null);
        }
        this.etat.set({ type: 'pret', spots });
      },
      () => this.etat.set({ type: 'erreur' }),
    );
    this.destroyRef.onDestroy(() => {
      this.detruit = true;
      arreterEcoute();
      this.carte()?.remove();
    });
    effect(() => {
      const carte = this.carte();
      const etat = this.etat();
      if (carte && etat.type !== 'chargement') untracked(() => this.afficher(carte, etat.type === 'pret' ? etat.spots : []));
    });
  }

  @HostListener('document:visibilitychange')
  protected majJour(): void {
    if (document.visibilityState === 'visible') this.jour.set(debutDuJour(new Date()));
  }

  @HostListener('window:online')
  @HostListener('window:offline')
  protected majConnexion(): void {
    this.horsLigne.set(navigator.onLine === false);
  }

  /** Appelé par Ionic quand l'écran devient visible : la carte a pu être créée sans taille. */
  ionViewDidEnter(): void {
    const carte = this.carte();
    if (carte) this.redimensionner(carte);
  }

  private redimensionner(carte: L.Map): void {
    carte.invalidateSize();
    const etat = this.etat();
    if (this.cadrageAReprendre && etat.type === 'pret') this.cadrer(carte, etat.spots);
    else if (this.franceAReprendre && !this.utilisateurABouge) this.cadrerFrance(carte);
  }

  protected retour(): void {
    void this.router.navigateByUrl('/conseil');
  }

  /** Toucher le point d'un spot le choisit : réticule sur la carte, description dans le panneau. */
  protected choisir(spot: SpotEnregistre): void {
    // Un département déjà cherché n'est pas redemandé : le lien d'un spot déjà choisi ne clignote pas.
    void this.chercherFederation(spot.departement);
    void this.chercherEau(spot);
    if (spot.id !== this.choisi()) this.messageSortie.set(null);
    this.choisi.set(spot.id);
    // Le choix de l'utilisateur l'emporte sur un cadrage différé (l'écran peut finir de s'afficher après le tap).
    this.cadrageAReprendre = false;
    this.majMarqueurs();
    // La carte se centre sur le spot sans changer d'échelle : les autres spots restent à portée du doigt (maquette, état B).
    // Sans animation : le panneau qui s'ouvre redimensionne la carte, et un déplacement animé en cours s'en trouverait décalé.
    const carte = this.carte();
    carte?.setView([spot.lat, spot.lng], carte.getZoom(), { animate: false });
  }

  /** « Pêcher ici » : l'écran « Conseil » prend ce spot comme lieu. */
  protected pecherIci(spot: SpotEnregistre): void {
    this.lieuDemande.demander(spot);
    void this.router.navigateByUrl('/conseil');
  }

  /** « Moment idéal aujourd’hui » : la navigation reste dans l'app (un vrai lien, sans recharger la page). */
  protected ouvrirMoment(evenement: Event, spot: SpotEnregistre): void {
    evenement.preventDefault();
    void this.router.navigate(['/spots', spot.id, 'moment']);
  }

  /** « Ma sortie » : garde les conditions des 48 h à venir du spot pour le conseil sans réseau (US 14). */
  protected async preparerLaSortie(spot: SpotEnregistre): Promise<void> {
    // Une seule sortie est gardée (la dernière écrite l'emporte) : pas de seconde préparation tant qu'une court.
    if (this.preparation() !== null) return;
    this.preparation.set(spot.id);
    this.messageSortie.set(null);
    const resultat = await this.sortie.preparer({ latitude: spot.lat, longitude: spot.lng });
    this.preparation.set(null);
    // Un autre spot s'est ouvert pendant la préparation : son résultat ne concerne plus l'écran.
    if (this.choisi() !== spot.id) return;
    this.messageSortie.set(messagePreparation(resultat));
  }

  /** La température de l'eau du spot, comme sur « Conseil » ; une mesure déjà connue n'est pas redemandée. */
  private async chercherEau(spot: SpotEnregistre): Promise<void> {
    if (this.eaux()[spot.id]?.statut === 'connue' || this.eauxEnCours.has(spot.id)) return;
    this.eauxEnCours.add(spot.id);
    // Sans réseau, rien n'est demandé : la température est « Inconnue » (ni station ni estimation depuis l'air), redemandée au prochain toucher.
    const resultat: ResultatTempEau =
      navigator.onLine === false ? { statut: "température de l'eau inconnue" } : await this.temperatureEau.temperatureEauProche({ latitude: spot.lat, longitude: spot.lng });
    this.eauxEnCours.delete(spot.id);
    if (!this.detruit) this.eaux.update((e) => ({ ...e, [spot.id]: resultat }));
  }

  private async chercherFederation(departement: string): Promise<void> {
    if (this.federationsDemandees.has(departement)) return;
    this.federationsDemandees.add(departement);
    const federation = await this.catalogue.federation(departement);
    // `undefined` peut venir d'un contenu qui ne s'est pas chargé : le département sera redemandé à la prochaine occasion.
    if (federation === undefined) this.federationsDemandees.delete(departement);
    if (!this.detruit) this.federations.update((f) => ({ ...f, [departement]: federation ?? null }));
  }

  /** Réouverture d'un spot de 1re catégorie fermé aujourd'hui, en toutes lettres ; `null` quand il n'y a pas de bandeau. */
  private reouverture(spot: SpotEnregistre, aujourdhui: Date): string | null {
    if (etatOuverture(spot.categorie, aujourdhui) === 'ouvert') return null;
    return FORMAT_REOUVERTURE.format(prochaineOuverture1reCategorie(aujourdhui));
  }

  private detail(spot: SpotEnregistre): string {
    const nom = this.geo.nomDepartement(spot.departement);
    return [
      spot.categorie === 1 ? '1re catégorie' : '2e catégorie',
      spot.milieu ? LIBELLES_MILIEU[spot.milieu] : null,
      nom ? `${nom} (${spot.departement})` : `Département ${spot.departement}`,
    ]
      .filter((p) => p !== null)
      .join(' · ');
  }

  protected ouvrirFormulaire(): void {
    this.echec.set(false);
    this.formulaireOuvert.set(true);
  }

  protected fermerFormulaire(): void {
    this.formulaireOuvert.set(false);
    // La feuille emporte le focus en se fermant : « Ajouter un spot » le reprend, une fois la vue à jour. Le premier spot enregistré remplace
    // le bouton du panneau par celui du haut : on vise donc le bouton qui existe après le rendu.
    afterNextRender(() => (this.boutonAjouterHaut() ?? this.boutonAjouterBas())?.nativeElement.focus(), { injector: this.injector });
  }

  /** Résout dès l'écriture locale : la liste et la carte se mettent à jour par l'écoute, pas par un état local. */
  protected async enregistrer(saisie: SaisieSpot): Promise<void> {
    if (this.enCours()) return;
    this.enCours.set(true);
    this.echec.set(false);
    try {
      await this.spots.ajouter(saisie);
      this.fermerFormulaire();
    } catch {
      this.echec.set(true);
    } finally {
      this.enCours.set(false);
    }
  }

  private creerCarte(): void {
    if (this.detruit) return;
    const element = this.conteneur().nativeElement;
    const carte = L.map(element, { zoomControl: false, attributionControl: false, zoomSnap: 0.5 });
    this.cadrerFrance(carte);
    L.control.zoom({ zoomInTitle: 'Zoom avant', zoomOutTitle: 'Zoom arrière' }).addTo(carte);
    L.control.attribution({ prefix: false }).addTo(carte);
    L.tileLayer(TUILES, {
      maxZoom: 19,
      crossOrigin: true,
      attribution: ATTRIBUTION,
    }).addTo(carte);
    // La région reflète l'état de la carte (lu par les tests, qui ne touchent pas à Leaflet).
    const reporter = () => {
      const centre = carte.getCenter();
      element.dataset['centreLat'] = String(centre.lat);
      element.dataset['centreLng'] = String(centre.lng);
      element.dataset['zoom'] = String(carte.getZoom());
      const b = carte.getBounds();
      element.dataset['bornes'] = [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].join(',');
    };
    carte.on('moveend', reporter);
    reporter();
    // Toute action de l'utilisateur sur la carte (glisser, boutons de zoom, molette, clavier) la lui laisse.
    for (const evenement of ['pointerdown', 'wheel', 'keydown']) element.addEventListener(evenement, () => (this.utilisateurABouge = true), { passive: true });
    this.calque = L.layerGroup().addTo(carte);
    // La page peut être créée avant d'être affichée (onglet en transition) : Leaflet garde alors une taille nulle.
    if (typeof ResizeObserver !== 'undefined') {
      const observateur = new ResizeObserver(() => this.redimensionner(carte));
      observateur.observe(element);
      this.destroyRef.onDestroy(() => observateur.disconnect());
    }
    this.carte.set(carte);
  }

  /** Pose un marqueur par spot et cadre la carte ; sans spot, centre sur la position de l'utilisateur si elle est connue. */
  private afficher(carte: L.Map, spots: SpotEnregistre[]): void {
    this.spotsParId = new Map(spots.map((s) => [s.id, s]));
    // L'écoute renvoie la liste à chaque confirmation du serveur : sans changement de spot, les marqueurs et le cadrage restent tels quels
    // (seul un spot qui passe de « en attente » à synchronisé change de point).
    const cle = JSON.stringify(spots.map((s) => [s.id, s.nom, s.lat, s.lng]));
    if (cle === this.spotsAffiches) {
      this.majMarqueurs();
      return;
    }
    this.spotsAffiches = cle;
    this.calque?.clearLayers();
    this.marqueurs.clear();
    this.apparences.clear();
    for (const spot of spots) {
      const marqueur = L.marker([spot.lat, spot.lng], { icon: iconeSpot(spot.nom, false, false), title: spot.nom });
      marqueur.on('click', () => this.choisir(spot));
      this.marqueurs.set(spot.id, marqueur);
      this.calque?.addLayer(marqueur);
    }
    this.majMarqueurs();
    // Un spot déjà touché (avant la pose des marqueurs) garde le centrage demandé.
    if (spots.length > 0) {
      if (this.choisi() === null) this.cadrer(carte, spots);
    } else void this.centrerSurPosition(carte);
  }

  /**
   * Dessine chaque marqueur : le point (pointillés si le spot n'est pas encore synchronisé) ou, pour le spot choisi, le réticule.
   * Un marqueur n'est redessiné que si son apparence change : un toucher en cours ne perd pas son élément à chaque confirmation du serveur.
   */
  private majMarqueurs(): void {
    for (const [id, marqueur] of this.marqueurs) {
      const spot = this.spotsParId.get(id);
      if (!spot) continue;
      const choisi = id === this.choisi();
      const apparence = `${choisi}|${spot.enAttente === true}`;
      if (this.apparences.get(id) === apparence) continue;
      this.apparences.set(id, apparence);
      marqueur.setIcon(iconeSpot(spot.nom, choisi, spot.enAttente === true));
      const element = marqueur.getElement();
      if (choisi) element?.setAttribute('aria-current', 'true');
      else element?.removeAttribute('aria-current');
    }
  }

  private cadrer(carte: L.Map, spots: SpotEnregistre[]): void {
    const points = spots.map((s): L.LatLngTuple => [s.lat, s.lng]);
    const bornes = L.latLngBounds(points);
    this.franceAReprendre = false;
    this.cadrageAReprendre = carte.getSize().x === 0;
    // Cadrage initial sans animation : un zoom animé en cours ignorerait le centrage demandé par un tap sur un spot.
    const sansAnimation = { animate: false };
    if (this.cadrageAReprendre) carte.setView(bornes.getCenter(), points.length === 1 ? ZOOM_COMMUNE : ZOOM_SANS_TAILLE, sansAnimation);
    else if (points.length === 1) carte.setView(points[0], ZOOM_COMMUNE, sansAnimation);
    else carte.fitBounds(bornes, { paddingTopLeft: MARGE_HAUT_GAUCHE, paddingBottomRight: MARGE_BAS_DROITE, maxZoom: ZOOM_COMMUNE, ...sansAnimation });
  }

  /** France métropolitaine entière (Corse comprise) ; sans taille de carte, repli sur un centre et un zoom de pays. */
  private cadrerFrance(carte: L.Map): void {
    this.franceAReprendre = carte.getSize().x === 0;
    if (this.franceAReprendre) carte.setView(CENTRE_FRANCE, ZOOM_FRANCE, { animate: false });
    else carte.fitBounds(BORNES_FRANCE, { animate: false });
  }

  private async centrerSurPosition(carte: L.Map): Promise<void> {
    const resultat = await this.position.positionGps();
    if (this.detruit || !resultat.disponible || this.utilisateurABouge) return;
    this.franceAReprendre = false;
    const lieu: L.LatLngTuple = [resultat.latitude, resultat.longitude];
    L.circleMarker(lieu, { radius: 9, className: 'ma-position', interactive: false }).addTo(this.calque ?? carte);
    carte.setView(lieu, ZOOM_COMMUNE, { animate: false });
  }
}
