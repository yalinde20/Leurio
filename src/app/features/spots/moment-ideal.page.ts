import { NgTemplateOutlet } from '@angular/common';
import { afterNextRender, Component, computed, DestroyRef, ElementRef, inject, Injector, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { IonContent, IonHeader, IonToolbar } from '@ionic/angular';
import { AstroService } from '../../core/data/astro.service';
import { CatalogService } from '../../core/data/catalog.service';
import type { Espece, ReglagesMomentIdeal } from '../../core/data/catalog.types';
import { jourParis } from '../../core/data/date-paris';
import { OnboardingStore } from '../../core/data/onboarding.store';
import { PoidsPubliesService } from '../../core/data/poids-publies.service';
import { PrevisionsSpot, PrevisionsSpotService } from '../../core/data/previsions-spot.service';
import { SpotEnregistre, SpotsService } from '../../core/data/spots.service';
import { calculerMomentIdeal } from '../../core/engine/moment-ideal';
import type { PoidsMoteur } from '../../core/engine/scorer';
import { fermetureDuJour } from '../../core/regulation/calendar';
import { heuresLegales } from '../../core/regulation/legal-hours';
import { UnitesService } from '../../shared/unites.service';
import { alerteEspece } from '../conseil/bandeau-reglementation-format';
import { ConseilChoixStore } from '../conseil/conseil-choix.store';
import {
  attenteCreneau,
  auNom,
  ContexteRaisons,
  heureParis,
  jourCourt,
  jourReglementaire,
  LIBELLES_NIVEAU,
  mentionManquante,
  mentionPrevisions,
  messageFermeture,
  phraseFrein,
  Raison,
  raisonsDe,
} from './moment-ideal-format';

const HEURE_MS = 3_600_000;
const NIVEAUX_JAUGE = { faible: 1, moyen: 2, bon: 3 };

/** Une ligne de « Les heures à venir ». */
interface LigneHeure {
  heure: string;
  jauge: number;
  niveau: string;
  dansLeCreneau: boolean;
}

interface Calcul {
  type: 'calcul';
  creneau: { heures: string; attente: string; annonce: string } | null;
  aucun: { texte: string; pourquoi: string } | null;
  maj: string;
  enCache: boolean;
  manquantes: string[];
  raisons: Raison[];
  heures: LigneHeure[];
}

type Vue =
  | { type: 'chargement' }
  | { type: 'indisponible' }
  | { type: 'fermeture'; titre: string; texte: string }
  | { type: 'termine'; texte: string }
  | Calcul;

/**
 * « Moment idéal » d'un spot (US 125, PLAN §3, §4, §6, §8) : le meilleur créneau qui reste aujourd'hui pour une espèce, ses raisons
 * et le niveau de chaque heure. Ouvert dans l'écran « Mes spots », qui reste vivant.
 * Maquette : docs/maquettes/us-125-moment-ideal.html.
 */
@Component({
  selector: 'app-moment-ideal',
  imports: [NgTemplateOutlet, IonHeader, IonToolbar, IonContent],
  host: {
    class: 'ion-page',
    '(document:visibilitychange)': 'reprendre()',
    '(window:online)': 'reconnecter()',
    '(window:offline)': 'majConnexion()',
  },
  styles: `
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
    p,
    ul {
      margin: 0;
    }
    ul {
      padding: 0;
      list-style: none;
    }
    svg {
      flex: none;
      width: 22px;
      height: 22px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.75;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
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
    }
    h1 {
      font: 700 30px/32px var(--lr-police-titre);
      color: var(--lr-texte);
    }
    .lbl {
      font: 600 13px/18px var(--lr-police-titre);
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--lr-texte-secondaire);
    }
    .page {
      display: flex;
      flex-direction: column;
      gap: 16px;
      padding: 4px 20px max(34px, env(safe-area-inset-bottom));
      font: 500 16px/1.4 var(--lr-police-texte);
      color: var(--lr-texte);
    }
    .puces {
      display: flex;
      flex: none;
      gap: 8px;
      overflow-x: auto;
      margin: 0 -20px;
      padding: 2px 20px;
      scrollbar-width: none;
    }
    .puces button {
      flex: none;
      height: 48px;
      padding: 0 16px;
      border: 1.5px solid var(--lr-bordure);
      border-radius: 24px;
      background: var(--lr-surface);
      color: var(--lr-texte);
      font: 600 16px var(--lr-police-texte);
    }
    .puces [aria-checked='true'] {
      border-color: var(--lr-texte);
      background: var(--lr-texte);
      color: var(--lr-fond);
    }
    .alerte {
      padding: 12px 14px;
      border: 1.5px solid var(--lr-attention);
      border-radius: 14px;
      background: var(--lr-surface);
    }
    .alerte b {
      display: block;
      color: var(--lr-attention);
    }
    /* Sans message visible, la zone reste dans la page (sinon elle ne serait pas annoncée) sans ajouter d'espace. */
    .annonce:not(:has(.message)) {
      margin-bottom: -16px;
    }
    .lecteur-ecran {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    .creneau {
      padding: 16px 18px;
      border: 2px solid var(--lr-primaire);
      border-radius: 18px;
      background: var(--lr-surface);
    }
    .heures {
      font: 700 46px/52px var(--lr-police-titre);
    }
    .creneau b {
      color: var(--lr-ok);
    }
    .maj {
      margin-top: -6px;
      font-size: 15px;
      color: var(--lr-texte-secondaire);
    }
    .maj.attention {
      color: var(--lr-texte);
      font-weight: 600;
    }
    h2 {
      margin-bottom: 6px;
      font: 700 22px/28px var(--lr-police-titre);
    }
    .raisons li {
      display: flex;
      gap: 12px;
      padding: 8px 0;
    }
    .raisons svg {
      color: var(--lr-texte-secondaire);
    }
    .hs li {
      display: grid;
      grid-template-columns: 72px 1fr 60px;
      align-items: center;
      gap: 12px;
      min-height: 40px;
      margin: 0 -12px;
      padding: 0 12px;
    }
    .hs li + li {
      border-top: 1px solid var(--lr-bordure);
    }
    .hs .h {
      font: 600 19px var(--lr-police-titre);
    }
    .hs .n {
      text-align: right;
      font-size: 15px;
    }
    .hs .creneau-retenu {
      background: var(--lr-surface);
      box-shadow:
        inset 2px 0 var(--lr-primaire),
        inset -2px 0 var(--lr-primaire);
    }
    .creneau-retenu .n {
      font-weight: 700;
    }
    .jauge {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 4px;
    }
    .jauge i {
      height: 8px;
      border-radius: 4px;
      background: var(--lr-bordure);
    }
    .n1 i:nth-child(-n + 1),
    .n2 i:nth-child(-n + 2) {
      background: var(--lr-texte-secondaire);
    }
    .n3 i {
      background: var(--lr-ok);
    }
    .creneau-retenu .n3 i {
      background: var(--lr-primaire);
    }
    .mention {
      font-size: 14px;
      color: var(--lr-texte-secondaire);
    }
    .lien-federation {
      display: inline-flex;
      align-self: flex-start;
      align-items: center;
      gap: 6px;
      min-height: 48px;
      color: var(--lr-primaire);
      font-weight: 600;
      text-decoration: underline;
      text-underline-offset: 3px;
    }
    .page > .lien-federation {
      margin-top: -16px;
    }
    .lien-federation svg {
      width: 16px;
      height: 16px;
      stroke-width: 1.6;
    }
    .message {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 20px 18px;
      border: 1.5px solid var(--lr-bordure);
      border-radius: 18px;
      background: var(--lr-surface);
    }
    .message h2 {
      margin: 0;
      font: 700 28px/32px var(--lr-police-titre);
    }
    .message.ferme {
      border-color: var(--lr-danger);
    }
    .message.ferme h2 {
      color: var(--lr-danger);
    }
    .attente {
      display: flex;
      align-items: center;
      min-height: 48px;
      color: var(--lr-texte-secondaire);
    }
    .reessayer {
      height: 56px;
      margin-top: 8px;
      border: 0;
      border-radius: 14px;
      background: var(--lr-primaire);
      color: var(--lr-sur-primaire);
      font: 700 17px var(--lr-police-texte);
    }
  `,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <div class="bar">
          <button type="button" class="rond" aria-label="Retour à Mes spots" (click)="retour()">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
          </button>
          <div class="titre">
            <h1>Moment idéal</h1>
            @if (sousTitre(); as s) {
              <p class="lbl">{{ s }}</p>
            }
          </div>
        </div>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="page">
        @if (especes().length > 0) {
          <div class="puces" role="radiogroup" aria-label="Espèce">
            @for (e of especes(); track e.code) {
              <button
                type="button"
                role="radio"
                [attr.aria-checked]="e.code === espece()?.code ? 'true' : 'false'"
                [attr.tabindex]="e.code === espece()?.code ? 0 : -1"
                (click)="code.set(e.code)"
                (keydown)="fleche($event)"
              >
                {{ e.nom }}
              </button>
            }
          </div>
        }
        @if (alerte(); as a) {
          <p class="alerte" role="note"><b>{{ a }}</b>Regarde l’arrêté de ton département avant d’y aller.</p>
        }
        <!-- Zone annoncée toujours en place : le créneau recalculé au changement d'espèce est lu (VoiceOver, TalkBack), pas les minutes qui passent. -->
        <div class="annonce" role="status">
          @if (annonce(); as a) {
            <p class="lecteur-ecran">{{ a }}</p>
          }
          @if (calcul()?.aucun; as a) {
            <section class="message">
              <h2>Pas de bon créneau aujourd’hui</h2>
              <p>{{ a.texte }}<br /><b>Pourquoi :</b> {{ a.pourquoi }}</p>
            </section>
          }
        </div>
        @if (calcul()?.creneau; as c) {
          <section class="creneau">
            <p class="lbl">Meilleur créneau aujourd’hui</p>
            <p class="heures">{{ c.heures }}</p>
            <p><b>Bon</b> · {{ c.attente }}</p>
          </section>
        }
        @if (vue(); as v) {
          @switch (v.type) {
            @case ('chargement') {
              <p class="attente" role="status">Lecture des prévisions…</p>
            }
            @case ('indisponible') {
              <section class="message" role="status">
                <h2>Prévisions indisponibles</h2>
                <p>Impossible de calculer un créneau sans elles. Vérifie ta connexion, puis réessaie.</p>
                <button type="button" class="reessayer" (click)="reessayer()">Réessayer</button>
              </section>
            }
            @case ('fermeture') {
              <section class="message ferme" role="status">
                <h2>{{ v.titre }}</h2>
                <p>{{ v.texte }}</p>
                <p class="mention">À vérifier dans l’arrêté de ton département.</p>
                <ng-container [ngTemplateOutlet]="lienFederation" />
              </section>
            }
            @case ('termine') {
              <section class="message" role="status">
                <h2>C’est fini pour aujourd’hui</h2>
                <p>{{ v.texte }}</p>
                <p class="mention">À vérifier dans l’arrêté de ton département.</p>
                <ng-container [ngTemplateOutlet]="lienFederation" />
              </section>
            }
            @case ('calcul') {
              <p class="maj" [class.attention]="v.enCache">{{ v.maj }}</p>
              @for (m of v.manquantes; track m) {
                <p class="maj attention">{{ m }}</p>
              }
              @if (v.raisons.length > 0) {
                <section>
                  <h2>Pourquoi ce créneau</h2>
                  <ul class="raisons">
                    @for (r of v.raisons; track r.titre) {
                      <li>
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          @switch (r.icone) {
                            @case ('lune') {
                              <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z" />
                            }
                            @case ('soleil') {
                              <circle cx="12" cy="12" r="4" />
                              <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" />
                            }
                            @case ('baisse') {
                              <path d="M4 7l6 6 3-3 7 7M20 12v5h-5" />
                            }
                            @case ('hausse') {
                              <path d="M4 17l6-6 3 3 7-7M20 12V7h-5" />
                            }
                            @case ('vent') {
                              <path d="M3 9h11a3 3 0 1 0-3-3M3 14h15a3 3 0 1 1-3 3" />
                            }
                            @case ('eau') {
                              <path d="M12 3s6.5 7 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 10 12 3 12 3z" />
                            }
                          }
                        </svg>
                        <span><b>{{ r.titre }}</b> {{ r.texte }}</span>
                      </li>
                    }
                  </ul>
                </section>
              }
              <section>
                <h2>Les heures à venir</h2>
                <ul class="hs">
                  @for (h of v.heures; track h.heure) {
                    <li [class.creneau-retenu]="h.dansLeCreneau">
                      <span class="h">{{ h.heure }}</span>
                      <span class="jauge n{{ h.jauge }}" aria-hidden="true"><i></i><i></i><i></i></span>
                      <span class="n">{{ h.niveau }}</span>
                    </li>
                  }
                </ul>
              </section>
              <p class="mention">Heures légales et fermetures : à vérifier dans l’arrêté de ton département.</p>
              <ng-container [ngTemplateOutlet]="lienFederation" />
            }
          }
        }
      </div>
    </ion-content>
    <ng-template #lienFederation>
      @if (urlFederation(); as url) {
        <a class="lien-federation" [href]="url" target="_blank" rel="noopener">
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9 2h5v5M14 2 7.5 8.5M12 9.5V13a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3.5" /></svg>
          Site de la fédération
        </a>
      }
    </ng-template>
  `,
})
export class MomentIdealPage {
  private readonly spots = inject(SpotsService);
  private readonly catalogue = inject(CatalogService);
  private readonly poidsPublies = inject(PoidsPubliesService);
  private readonly previsions = inject(PrevisionsSpotService);
  private readonly astro = inject(AstroService);
  private readonly unites = inject(UnitesService);
  private readonly router = inject(Router);
  private readonly conseilChoix = inject(ConseilChoixStore);
  private readonly onboarding = inject(OnboardingStore);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  private readonly maintenant = signal(new Date());
  private readonly spot = signal<SpotEnregistre | null>(null);
  protected readonly especes = signal<Espece[]>([]);
  private readonly especesAbsentes = signal(false);
  /** L'espèce cochée ici : « Conseil » n'en est pas changé. `null` tant que le choix par défaut vaut. */
  protected readonly code = signal<string | null>(null);
  /** Les réglages du calcul et les seuils du moteur ; `null` quand le contenu ne se charge pas. */
  private readonly reglages = signal<{ reglages: ReglagesMomentIdeal; seuils: PoidsMoteur } | null | undefined>(undefined);
  /** `undefined` pendant la lecture, `null` quand il n'y a aucune prévision. */
  private readonly donnees = signal<PrevisionsSpot | null | undefined>(undefined);
  protected readonly urlFederation = signal<string | undefined>(undefined);
  private readonly horsLigne = signal(navigator.onLine === false);

  /** Numéro de la dernière lecture des prévisions : la réponse d'une lecture plus ancienne est ignorée. */
  private lecture = 0;
  /** L'heure pleine de la dernière lecture : au-delà, les prévisions sont relues. */
  private heureLue = 0;
  private detruit = false;

  protected readonly espece = computed<Espece | null>(() => {
    const especes = this.especes();
    const trouver = (code: string | null | undefined) => especes.find((e) => e.code === code);
    const favorite = this.onboarding.lire()?.especesFavorites.map(trouver).find((e) => e !== undefined);
    return trouver(this.code()) ?? trouver(this.conseilChoix.espece()?.code) ?? favorite ?? especes[0] ?? null;
  });

  protected readonly sousTitre = computed(() => {
    const spot = this.spot();
    return spot ? `${spot.nom} · ${jourCourt(this.maintenant())}` : null;
  });

  private readonly fermeture = computed(() => {
    const spot = this.spot();
    const espece = this.espece();
    return spot && espece ? fermetureDuJour(espece, spot.categorie, jourReglementaire(this.maintenant())) : null;
  });

  /** « Sandre probablement fermé, vérifie » : comme sur « Conseil ». Une fermeture certaine a son propre message. */
  protected readonly alerte = computed(() => {
    const espece = this.espece();
    if (!espece || !this.spot() || this.fermeture()) return null;
    return alerteEspece(espece, jourReglementaire(this.maintenant()))?.valeur ?? null;
  });

  /** Dans l'ordre : fermeture du jour, heures légales finies, prévisions, puis le créneau (ou aucun). */
  protected readonly vue = computed<Vue>(() => {
    const spot = this.spot();
    const espece = this.espece();
    if (spot && this.especesAbsentes()) return { type: 'indisponible' };
    if (!spot || !espece) return { type: 'chargement' };
    const fermeture = this.fermeture();
    if (fermeture) return { type: 'fermeture', ...messageFermeture(fermeture, espece) };

    const maintenant = this.maintenant();
    // Midi : suncalc rend bien le soleil de ce jour-là, quelle que soit l'heure.
    const { lever, coucher } = this.astro.soleil({ latitude: spot.lat, longitude: spot.lng }, new Date(`${jourParis(maintenant)}T12:00:00Z`));
    const legales = heuresLegales({ lever, coucher });
    if (!lever || !coucher || !legales) return { type: 'indisponible' };
    if (maintenant >= legales.fin) {
      return { type: 'termine', texte: `Les heures légales se sont terminées à ${heureParis(legales.fin)}. Reviens demain pour le prochain créneau.` };
    }

    const reglages = this.reglages();
    const donnees = this.donnees();
    if (reglages === null || donnees === null) return { type: 'indisponible' };
    if (!reglages || !donnees) return { type: 'chargement' };
    const soleil = { lever, coucher };
    const resultat = calculerMomentIdeal({
      maintenant,
      heuresLegales: legales,
      soleil,
      previsions: donnees.heures,
      tempEau: donnees.tempEau,
      espece,
      reglages: reglages.reglages,
      seuils: reglages.seuils,
    });
    if (resultat.statut === 'termine' || resultat.statut === 'previsions insuffisantes') return { type: 'indisponible' };

    // Au début d'une minute, comme les tranches : un créneau qui commence maintenant est « en ce moment ».
    const minute = new Date(Math.floor(maintenant.getTime() / 60_000) * 60_000);
    const contexte: ContexteRaisons = {
      maintenant: minute,
      espece,
      reglages: reglages.reglages,
      seuilPression: reglages.seuils.seuilPression,
      soleil,
      tempEau: donnees.tempEau,
      unites: this.unites.choix(),
    };
    const creneau = resultat.statut === 'creneau' ? resultat.creneau : null;
    const meilleure = resultat.tranches.reduce((retenue, t) => (t.score > retenue.score ? t : retenue));
    return {
      type: 'calcul',
      creneau: creneau && {
        heures: `${heureParis(creneau.debut)} – ${heureParis(creneau.fin)}`,
        attente: attenteCreneau(creneau, minute, legales.fin),
        annonce:
          creneau.debut <= minute
            ? `bon créneau en ce moment, jusqu’à ${heureParis(creneau.fin)}`
            : `créneau de ${heureParis(creneau.debut)} à ${heureParis(creneau.fin)}`,
      },
      aucun:
        resultat.statut === 'aucun'
          ? {
              texte: `Aucune des heures qui restent n’est favorable ${auNom(espece)}.`,
              pourquoi: phraseFrein(resultat.frein, meilleure, contexte),
            }
          : null,
      maj: mentionPrevisions(donnees.obtenuesA, donnees.enCache, this.horsLigne()),
      enCache: donnees.enCache,
      manquantes: resultat.manquantes.map((m) => mentionManquante(m, creneau !== null)),
      raisons: creneau ? raisonsDe(creneau.pointe, contexte) : [],
      heures: resultat.tranches.map((t) => ({
        heure: heureParis(t.debut),
        jauge: NIVEAUX_JAUGE[t.niveau],
        niveau: LIBELLES_NIVEAU[t.niveau],
        dansLeCreneau: creneau !== null && t.debut >= creneau.debut && t.fin <= creneau.fin,
      })),
    };
  });

  /** La vue quand un calcul est affiché : le créneau, ou son absence, vit dans la zone annoncée. */
  protected readonly calcul = computed(() => {
    const vue = this.vue();
    return vue.type === 'calcul' ? vue : null;
  });

  /** Ce que le lecteur d'écran entend du créneau : le même texte d'une minute à l'autre, même quand le créneau est en cours. */
  protected readonly annonce = computed(() => {
    const creneau = this.calcul()?.creneau;
    return creneau ? `${this.espece()?.nom} : ${creneau.annonce}` : null;
  });

  constructor() {
    const destruction = inject(DestroyRef);
    const minuteur = setInterval(() => this.passerLeTemps(), 60_000);
    destruction.onDestroy(() => {
      this.detruit = true;
      clearInterval(minuteur);
    });
    void this.chargerEspeces();
    void this.chargerReglages();
    inject(ActivatedRoute)
      .paramMap.pipe(takeUntilDestroyed())
      .subscribe((parametres) => void this.ouvrir(parametres.get('id')));
  }

  protected retour(): void {
    // Sans entrée en plus dans l'historique : le retour d'Android ne rouvre pas cet écran.
    void this.router.navigateByUrl('/spots', { replaceUrl: true });
  }

  /** iOS suspend les minuteurs en arrière-plan : l'heure est relue au retour au premier plan. */
  protected reprendre(): void {
    if (document.visibilityState === 'visible') this.passerLeTemps();
  }

  protected majConnexion(): void {
    this.horsLigne.set(navigator.onLine === false);
  }

  /** Le réseau revient : les prévisions absentes ou reprises du téléphone sont relues. */
  protected reconnecter(): void {
    this.majConnexion();
    const donnees = this.donnees();
    if (!donnees || donnees.enCache) void this.lirePrevisions();
  }

  protected reessayer(): void {
    this.maintenant.set(new Date());
    this.donnees.set(undefined);
    if (this.reglages() === null) {
      this.reglages.set(undefined);
      void this.chargerReglages();
    }
    if (this.especesAbsentes()) void this.chargerEspeces();
    void this.lirePrevisions();
  }

  /** Les flèches changent l'espèce cochée et lui donnent le focus. */
  protected fleche(evenement: KeyboardEvent): void {
    const pas = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[evenement.key];
    if (pas === undefined) return;
    evenement.preventDefault();
    const especes = this.especes();
    const index = especes.findIndex((e) => e.code === this.espece()?.code);
    const suivant = (index + pas + especes.length) % especes.length;
    this.code.set(especes[suivant].code);
    (evenement.currentTarget as HTMLElement).parentElement!.querySelectorAll<HTMLElement>('[role="radio"]')[suivant]?.focus();
  }

  private passerLeTemps(): void {
    const maintenant = new Date();
    this.maintenant.set(maintenant);
    if (Math.floor(maintenant.getTime() / HEURE_MS) !== this.heureLue) void this.lirePrevisions();
  }

  /** Le spot de l'adresse, ou retour à « Mes spots » s'il n'existe pas. */
  private async ouvrir(id: string | null): Promise<void> {
    const numero = ++this.lecture;
    this.spot.set(null);
    this.donnees.set(undefined);
    let spot: SpotEnregistre | undefined;
    try {
      spot = (await this.spots.mesSpots()).find((s) => s.id === id);
    } catch {
      spot = undefined;
    }
    if (this.detruit || numero !== this.lecture) return;
    if (!spot) return this.retour();
    this.spot.set(spot);
    void this.chargerFederation(spot.departement);
    await this.lirePrevisions();
  }

  private async lirePrevisions(): Promise<void> {
    const spot = this.spot();
    if (!spot) return;
    const numero = ++this.lecture;
    const maintenant = new Date();
    this.heureLue = Math.floor(maintenant.getTime() / HEURE_MS);
    const lues = await this.previsions.lire({ latitude: spot.lat, longitude: spot.lng }, maintenant);
    if (this.detruit || numero !== this.lecture) return;
    this.maintenant.set(new Date());
    // Une relecture sans résultat garde les prévisions déjà affichées, présentées comme reprises.
    const avant = this.donnees();
    this.donnees.set(lues ?? (avant ? { ...avant, enCache: true } : null));
  }

  private async chargerEspeces(): Promise<void> {
    try {
      this.especes.set(await this.catalogue.especes());
      this.especesAbsentes.set(false);
      afterNextRender(() => this.montrerLaPuceCochee(), { injector: this.injector });
    } catch {
      this.especesAbsentes.set(true);
    }
  }

  /** La rangée des espèces défile jusqu'à la puce cochée (le silure est hors de l'écran), sans déplacer la page. */
  private montrerLaPuceCochee(): void {
    const puce = this.element.nativeElement.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]');
    puce?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }

  private async chargerReglages(): Promise<void> {
    try {
      const [reglages, seuils] = await Promise.all([
        this.catalogue.reglagesMomentIdeal(),
        // Poids publiés valides, sinon cache, sinon embarqués, comme le moteur des conseils (US 71).
        this.catalogue.poidsMoteur().then((embarques) => this.poidsPublies.poids(embarques)),
      ]);
      this.reglages.set({ reglages, seuils });
    } catch {
      this.reglages.set(null);
    }
  }

  private async chargerFederation(departement: string): Promise<void> {
    const url = await this.catalogue.urlFederation(departement);
    if (!this.detruit) this.urlFederation.set(url);
  }
}
