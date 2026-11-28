import { Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import { HeuresLegales } from '../../core/regulation/legal-hours';
import { formaterHeure } from './conditions-format';
import {
  JOURS_MOMENT,
  JourMoment,
  MINUTES_PAR_JOUR,
  MINUTES_PAR_PAS,
  PAS_PAR_JOUR,
  jourEtHeure,
  minutesDuJour,
  momentDePas,
  pasValidesDuJour,
  partiesReglette,
} from './moment-format';

/** Le moment sous le doigt : un instant, ou `null` pour « Maintenant ». */
interface Position {
  moment: Date | null;
}

/** Le curseur est un cercle de 24 px dans une zone tactile de 48 px (PLAN §3) : toucher la zone le saisit sans le déplacer. */
const DEMI_ZONE_TACTILE = 24;
/** Un doigt qui tremble de moins de 4 px sur le curseur saisi ne le fait pas glisser. */
const SEUIL_GLISSEMENT_PX = 4;

/**
 * La réglette du temps de l'écran Conseil (US 296, PLAN §3) : une journée de 0 h à 24 h par pas de 30 min, avec les heures légales
 * du jour (PLAN §6). Elle remplace la feuille « Moment » de l'US 82. Le moment n'est rendu au parent qu'au relâchement (ou à chaque
 * appui de flèche) ; pendant le glissement, seul le libellé suit le curseur.
 */
@Component({
  selector: 'app-reglette-temps',
  host: { class: 'reglette' },
  styles: `
    :host {
      display: block;
      flex: none;
      padding: 10px 24px 4px;
      border-top: 1px solid var(--lr-bordure);
      background: var(--lr-fond);
      color: var(--lr-texte);
    }
    .tete {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .valeur {
      flex: none;
      margin: 0;
      font: 700 21px/24px var(--lr-police-titre);
      white-space: nowrap;
    }
    .valeur span {
      color: var(--lr-texte-secondaire);
      font-weight: 600;
    }
    .jours {
      display: flex;
      min-width: 0;
    }
    .jour {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      min-width: 48px;
      min-height: 48px;
      padding: 0 4px;
      white-space: nowrap;
      border: 0;
      background: none;
      color: var(--lr-texte);
      font-family: inherit;
      font-size: 15px;
      font-weight: 600;
    }
    .jour[disabled] {
      opacity: 0.5;
    }
    .jour svg {
      width: 16px;
      height: 16px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.75;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .jour .arriere {
      transform: scaleX(-1);
    }
    .piste {
      position: relative;
      height: 48px;
      /* Le glissement est à nous : le navigateur ne fait ni défiler ni zoomer pendant que le doigt est posé. */
      touch-action: none;
      user-select: none;
      -webkit-user-select: none;
    }
    .piste:focus-visible {
      outline: none;
    }
    .rail {
      position: absolute;
      left: 0;
      right: 0;
      top: 22px;
      height: 4px;
      border-radius: 2px;
      background: var(--lr-bordure);
    }
    .passe {
      position: absolute;
      left: 0;
      top: 16px;
      height: 16px;
      border-radius: 4px;
      background: repeating-linear-gradient(135deg, var(--lr-bordure) 0 2px, transparent 2px 6px);
      opacity: 0.9;
    }
    .legal {
      position: absolute;
      top: 20px;
      height: 8px;
      border-radius: 4px;
      background: var(--lr-trait);
    }
    .maint {
      position: absolute;
      top: 12px;
      width: 2px;
      height: 24px;
      margin-left: -1px;
      border-radius: 1px;
      background: var(--lr-texte-secondaire);
    }
    .curseur {
      position: absolute;
      top: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 48px;
      height: 48px;
      margin-left: -24px;
      border-radius: 24px;
    }
    .curseur::after {
      content: '';
      width: 24px;
      height: 24px;
      border: 3px solid var(--lr-fond);
      border-radius: 12px;
      background: var(--lr-primaire);
      box-shadow: 0 0 0 1.5px var(--lr-primaire);
    }
    .piste:focus-visible .curseur {
      outline: 3px solid var(--lr-primaire);
      outline-offset: -3px;
    }
    .piste[aria-disabled='true'] .curseur {
      opacity: 0.5;
    }
    .reperes {
      position: relative;
      height: 16px;
      color: var(--lr-texte-secondaire);
      font-size: 12px;
      font-weight: 500;
      line-height: 16px;
    }
    .reperes span {
      position: absolute;
      white-space: nowrap;
      transform: translateX(-50%);
    }
    /*
     * Écran court (iPhone SE, 667 px) : la réglette garde ses cibles de 48 px mais se tasse. Elle recouvre le lit de la rivière (décor de 18 px)
     * et le bas de sa dernière zone (vide), et la piste ne fait plus que la hauteur du rond (24 px) : la zone tactile de 48 × 48 px du curseur
     * déborde de 24 px au-dessus, sur la ligne des boutons de jour. Ceux-ci restent touchables (ils passent devant) ; le reste de la ligne
     * laisse passer les touchers. Les deux heures légales ne sont plus dessinées (la ligne d'état dit déjà quand la pêche ferme)
     * mais restent lues par les lecteurs d'écran.
     */
    @media (max-height: 700px) {
      :host {
        position: relative;
        margin-top: -20px;
        padding-top: 0;
        padding-bottom: 0;
        border-top: 0;
      }
      .tete {
        position: relative;
        z-index: 1;
        pointer-events: none;
      }
      .jour {
        pointer-events: auto;
      }
      .piste {
        height: 24px;
      }
      .rail {
        top: 10px;
      }
      .passe {
        top: 4px;
      }
      .legal {
        top: 8px;
      }
      .maint {
        top: 0;
      }
      .curseur {
        top: -24px;
        align-items: flex-end;
      }
      .piste:focus-visible .curseur {
        outline: none;
      }
      .piste:focus-visible .curseur::after {
        outline: 3px solid var(--lr-primaire);
        outline-offset: 2px;
      }
      .reperes {
        position: absolute;
        top: 0;
        left: 0;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
      }
    }
  `,
  template: `
    <div class="tete">
      <!-- VoiceOver lit le libellé par la valeur du curseur : le répéter ici le dirait deux fois. -->
      <p class="valeur" aria-hidden="true">{{ parties().jour }} <span>{{ parties().heure }}</span></p>
      <div class="jours">
        @for (b of boutonsJour(); track b.id) {
          <button type="button" class="jour" [disabled]="!actif()" (click)="jourChoisi.emit(b.id)">
            @if (b.arriere) {
              <svg class="arriere" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            }
            {{ b.libelle }}
            @if (!b.arriere) {
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            }
          </button>
        }
      </div>
    </div>
    <div
      class="piste"
      role="slider"
      aria-label="Moment du conseil"
      [attr.tabindex]="actif() ? 0 : -1"
      [attr.aria-disabled]="actif() ? null : 'true'"
      [attr.aria-valuemin]="valeurMin()"
      [attr.aria-valuemax]="valeurMax()"
      [attr.aria-valuenow]="valeurActuelle()"
      [attr.aria-valuetext]="libelle()"
      (pointerdown)="saisir($event)"
      (pointermove)="glisser($event)"
      (pointerup)="relacher($event)"
      (pointercancel)="annuler()"
      (keydown)="toucheEnfoncee($event)"
    >
      <div class="rail"></div>
      @if (aujourdhui()) {
        <div class="passe" [style.width.%]="pourcent(minutesMaintenant())"></div>
      }
      @if (bande(); as b) {
        <div class="legal" [style.left.%]="b.gauche" [style.width.%]="b.largeur"></div>
      }
      @if (aujourdhui()) {
        <div class="maint" [style.left.%]="pourcent(minutesMaintenant())"></div>
      }
      <div class="curseur" [style.left.%]="pourcent(minutesAffichees())"></div>
    </div>
    @if (bande(); as b) {
      <div class="reperes">
        <span [style.left.%]="b.gauche">{{ b.debut }}</span>
        <span [style.left.%]="b.droite">{{ b.fin }}</span>
      </div>
    }
  `,
})
export class RegletteTempsComponent {
  /** Le moment du conseil ; `null` = « Maintenant ». */
  readonly moment = input<Date | null>(null);
  /** L'heure de l'écran : le « Maintenant » de la réglette, qui fixe aussi le passé et la limite des 48 h. */
  readonly maintenant = input.required<Date>();
  /** Les heures légales du jour affiché (PLAN §6), ou `null` tant qu'elles ne sont pas connues. */
  readonly heures = input<HeuresLegales | null>(null);
  /** Faux tant que le lieu n'est pas connu : aucun moment ne pourrait s'y appliquer. */
  readonly actif = input(true);

  /** Le moment choisi, au relâchement du curseur ou à un appui de flèche ; `null` = « Maintenant ». */
  readonly choisi = output<Date | null>();
  /** Un bouton de jour (« Demain », « Aujourd'hui », « Après-demain »). */
  readonly jourChoisi = output<JourMoment>();

  /** Le moment sous le doigt pendant le glissement ; `null` hors glissement. */
  private readonly glisse = signal<Position | null>(null);
  /** Vrai tant que le doigt n'a pas bougé de plus que le seuil depuis qu'il a saisi le curseur. */
  private curseurSaisi = false;
  private xSaisie = 0;

  /**
   * Le dernier moment choisi, tant que l'écran ne l'a pas rendu : deux appuis de flèche très rapprochés partent du moment de l'appui
   * précédent, pas de celui que l'écran n'a pas encore redessiné.
   */
  private readonly enAttente = signal<Position | null>(null);

  /**
   * Le moment du conseil, avec le choix que l'écran n'a pas encore repris. Un moment devenu passé pendant que l'écran restait ouvert
   * n'est plus choisissable : la réglette est alors sur « Maintenant ».
   */
  private readonly courant = computed<Date | null>(() => {
    const moment = this.momentBrut();
    return moment !== null && moment.getTime() <= this.maintenant().getTime() ? null : moment;
  });

  /** Le moment du conseil tel que l'écran le garde, même passé : c'est lui, et non l'affichage, que « Maintenant » remplace. */
  private readonly momentBrut = computed<Date | null>(() => {
    const attente = this.enAttente();
    return attente ? attente.moment : this.moment();
  });

  /** Le moment montré : celui du doigt pendant le glissement, sinon le moment du conseil. */
  private readonly affiche = computed<Date | null>(() => {
    const doigt = this.glisse();
    return doigt ? doigt.moment : this.courant();
  });

  constructor() {
    // L'écran a rendu un nouveau moment ou une nouvelle heure (même s'il a refusé le choix) : il n'y a plus de choix en attente.
    effect(() => {
      this.moment();
      this.maintenant();
      untracked(() => this.enAttente.set(null));
    });
  }

  protected readonly jour = computed<JourMoment>(() => {
    const moment = this.moment();
    return (moment && jourEtHeure(moment, this.maintenant())?.jour) || 'aujourdhui';
  });
  protected readonly aujourdhui = computed(() => this.jour() === 'aujourdhui');

  protected readonly parties = computed(() => partiesReglette(this.affiche(), this.maintenant()));
  protected readonly libelle = computed(() => `${this.parties().jour} ${this.parties().heure}`);

  /** Les pas du jour affiché qu'on peut choisir : après maintenant et dans les 48 h à venir. */
  private readonly pasValides = computed(() => pasValidesDuJour(this.jour(), this.maintenant()));
  /** Aujourd'hui tard le soir, plus aucun pas n'est à venir : le premier est alors au-delà du dernier. */
  private readonly premierPas = computed(() => this.pasValides()[0] ?? PAS_PAR_JOUR);
  private readonly dernierPas = computed(() => this.pasValides().at(-1) ?? -1);

  protected readonly minutesMaintenant = computed(() => minutesDuJour(this.maintenant()));
  protected readonly minutesAffichees = computed(() => {
    const affiche = this.affiche();
    return minutesDuJour(affiche ?? this.maintenant());
  });
  protected readonly valeurActuelle = this.minutesAffichees;
  protected readonly valeurMin = computed(() => (this.aujourdhui() ? this.minutesMaintenant() : this.premierPas() * MINUTES_PAR_PAS));
  protected readonly valeurMax = computed(() => Math.max(this.dernierPas() * MINUTES_PAR_PAS, this.valeurMin()));

  /** Les boutons de jour de la maquette : depuis aujourd'hui « Demain », depuis demain les deux voisins, depuis après-demain « Demain ». */
  protected readonly boutonsJour = computed(() => {
    const index = JOURS_MOMENT.findIndex((j) => j.id === this.jour());
    const maintenant = this.maintenant();
    const voisins = [
      { jour: JOURS_MOMENT[index - 1], arriere: true },
      { jour: JOURS_MOMENT[index + 1], arriere: false },
    ];
    return voisins.flatMap(({ jour, arriere }) =>
      jour && pasValidesDuJour(jour.id, maintenant).length > 0 ? [{ id: jour.id, libelle: jour.libelle, arriere }] : [],
    );
  });

  /** La bande des heures légales du jour et ses deux heures écrites dessous, en pourcentage de la journée. */
  protected readonly bande = computed(() => {
    const heures = this.heures();
    if (!heures) return null;
    const gauche = this.pourcent(minutesDuJour(heures.debut));
    const droite = this.pourcent(minutesDuJour(heures.fin));
    return { gauche, droite, largeur: Math.max(0, droite - gauche), debut: formaterHeure(heures.debut), fin: formaterHeure(heures.fin) };
  });

  protected pourcent(minutes: number): number {
    return (minutes / MINUTES_PAR_JOUR) * 100;
  }

  /** Le moment d'un pas du jour : « Maintenant » avant le premier pas à venir (le passé n'est pas choisissable), jamais au-delà des 48 h. */
  private momentDuPas(pas: number): Date | null {
    // Tard le soir, plus aucun pas d'aujourd'hui n'est à venir : seul reste « Maintenant ».
    if ((this.aujourdhui() && pas < this.premierPas()) || this.pasValides().length === 0) return null;
    const borne = Math.min(Math.max(pas, this.premierPas()), this.dernierPas());
    return momentDePas(this.jour(), borne, this.maintenant());
  }

  /** Le pas du jour sous un doigt posé à `x`, de 0 h (bord gauche) à 24 h (bord droit). */
  private pasSous(evenement: PointerEvent): number {
    const piste = (evenement.currentTarget as HTMLElement).getBoundingClientRect();
    return Math.round(((evenement.clientX - piste.left) / piste.width) * PAS_PAR_JOUR);
  }

  /** Le doigt est-il sur la zone tactile du curseur ? */
  private surLeCurseur(evenement: PointerEvent): boolean {
    const piste = (evenement.currentTarget as HTMLElement).getBoundingClientRect();
    const xCurseur = piste.left + (this.minutesAffichees() / MINUTES_PAR_JOUR) * piste.width;
    return Math.abs(evenement.clientX - xCurseur) <= DEMI_ZONE_TACTILE;
  }

  protected saisir(evenement: PointerEvent): void {
    if (!this.actif() || (evenement.pointerType === 'mouse' && evenement.button !== 0)) return;
    (evenement.currentTarget as HTMLElement).setPointerCapture?.(evenement.pointerId);
    // Saisir le curseur ne le déplace pas ; toucher la piste ailleurs l'y envoie.
    this.curseurSaisi = this.surLeCurseur(evenement);
    this.xSaisie = evenement.clientX;
    this.glisse.set({ moment: this.curseurSaisi ? this.affiche() : this.momentDuPas(this.pasSous(evenement)) });
  }

  protected glisser(evenement: PointerEvent): void {
    if (this.glisse() === null) return;
    if (this.curseurSaisi && Math.abs(evenement.clientX - this.xSaisie) < SEUIL_GLISSEMENT_PX) return;
    this.curseurSaisi = false;
    this.glisse.set({ moment: this.momentDuPas(this.pasSous(evenement)) });
  }

  protected relacher(evenement: PointerEvent): void {
    const doigt = this.glisse();
    if (doigt === null) return;
    // Un curseur saisi puis relâché sans bouger reste où il est.
    const moment = this.curseurSaisi ? doigt.moment : this.momentDuPas(this.pasSous(evenement));
    this.glisse.set(null);
    this.choisir(moment);
  }

  protected annuler(): void {
    this.glisse.set(null);
  }

  /** Flèches : un pas de 30 min par appui, recalculé tout de suite ; « Début » ramène sur « Maintenant ». */
  protected toucheEnfoncee(evenement: KeyboardEvent): void {
    if (!this.actif()) return;
    const courant = this.courant();
    // Le pas de « Maintenant » est celui qui le précède : un pas à droite donne le premier moment à venir.
    const pas = courant === null ? this.premierPas() - 1 : Math.round(minutesDuJour(courant) / MINUTES_PAR_PAS);
    let suivant: Date | null;
    switch (evenement.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        suivant = this.momentVoisin(courant, pas, 1);
        break;
      case 'ArrowLeft':
      case 'ArrowDown':
        suivant = this.momentVoisin(courant, pas, -1);
        break;
      case 'Home':
        suivant = null;
        break;
      default:
        return;
    }
    evenement.preventDefault();
    this.choisir(suivant);
  }

  /**
   * Le moment du pas voisin dans le sens demandé. Le jour du passage à l'heure d'été, les pas de 2 h et 2 h 30 n'existent pas et
   * `momentDePas` les envoie une heure plus tard : on les saute, pour qu'une flèche ne fasse jamais avancer en reculant.
   */
  private momentVoisin(courant: Date | null, pas: number, sens: 1 | -1): Date | null {
    for (let p = pas + sens; p >= -1 && p <= PAS_PAR_JOUR; p += sens) {
      const moment = this.momentDuPas(p);
      if (courant === null || moment === null || (moment.getTime() - courant.getTime()) * sens > 0) return moment;
    }
    return courant;
  }

  /** Rien à refaire quand le moment ne change pas. */
  private choisir(moment: Date | null): void {
    // Comparé au moment que l'écran garde : revenir sur « Maintenant » depuis un moment passé doit recalculer le conseil.
    const courant = this.momentBrut();
    const identique = moment === null ? courant === null : courant !== null && moment.getTime() === courant.getTime();
    if (identique) return;
    this.enAttente.set({ moment });
    this.choisi.emit(moment);
  }
}
