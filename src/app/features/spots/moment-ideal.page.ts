import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject } from '@angular/core';
import { IonContent, IonHeader, IonToolbar } from '@ionic/angular';
import { jourParis } from '../../core/data/date-paris';
import { dateDesHeures } from '../../core/data/previsions-spot.service';
import { meilleurCreneau } from '../../core/engine/moment-ideal';
import { joursConsultes } from '../../core/engine/prochains-jours';
import { UnitesService } from '../../shared/unites.service';
import { alerteEspece } from '../conseil/bandeau-reglementation-format';
import { EcranSpot } from './ecran-spot';
import { STYLES_ECRAN_SPOT } from './ecran-spot.styles';
import { evaluerJour } from './jour-spot';
import { LienFederationComponent } from './lien-federation.component';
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
  midiDuJour,
  NIVEAUX_JAUGE,
  nomDuJour,
  phraseFrein,
  Raison,
  raisonsDe,
} from './moment-ideal-format';
import { PucesEspecesComponent } from './puces-especes.component';

/** Une ligne de la liste des heures. */
interface LigneHeure {
  heure: string;
  jauge: number;
  niveau: string;
  dansLeCreneau: boolean;
}

interface Calcul {
  type: 'calcul';
  creneau: { quand: string; heures: string; niveau: string; attente: string; annonce: string } | null;
  aucun: { quand: string; texte: string; pourquoi: string } | null;
  maj: string;
  enCache: boolean;
  manquantes: string[];
  raisons: Raison[];
  titreHeures: string;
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
 * et le niveau de chaque heure. Ouvert depuis « Prochains jours » (US 126), le même écran montre le jour touché, avec le créneau et
 * le niveau annoncés dans la liste. Ouvert dans l'écran « Mes spots », qui reste vivant.
 * Maquettes : docs/maquettes/us-125-moment-ideal.html et us-126-prochains-jours.html (vue C).
 */
@Component({
  selector: 'app-moment-ideal',
  imports: [NgTemplateOutlet, IonHeader, IonToolbar, IonContent, PucesEspecesComponent, LienFederationComponent],
  styles: [
    STYLES_ECRAN_SPOT,
    `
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
    .creneau .moyen {
      color: var(--lr-texte);
    }
    .entree {
      display: flex;
      align-items: center;
      gap: 12px;
      min-height: 52px;
      border-block: 1px solid var(--lr-bordure);
      color: var(--lr-texte);
      font-weight: 700;
      text-decoration: none;
    }
    .entree span {
      flex: 1;
    }
    .entree svg {
      color: var(--lr-primaire);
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
    .creneau-retenu .n3 i {
      background: var(--lr-primaire);
    }
    `,
  ],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <div class="bar">
          <button type="button" class="rond" [attr.aria-label]="libelleRetour()" (click)="retour()">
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
          <app-puces-especes [especes]="especes()" [coche]="espece()?.code" (choix)="choisirEspece($event)" />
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
              <h2>Pas de bon créneau {{ a.quand }}</h2>
              <p>{{ a.texte }}<br /><b>Pourquoi :</b> {{ a.pourquoi }}</p>
            </section>
          }
        </div>
        @if (calcul()?.creneau; as c) {
          <section class="creneau">
            <p class="lbl">Meilleur créneau {{ c.quand }}</p>
            <p class="heures">{{ c.heures }}</p>
            <p>
              <b [class.moyen]="c.niveau !== 'Bon'">{{ c.niveau }}</b>
              @if (c.attente) {
                · {{ c.attente }}
              }
            </p>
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
              @if (!jourDemande()) {
                <ng-container [ngTemplateOutlet]="prochainsJours" />
              }
            }
            @case ('fermeture') {
              <section class="message ferme" role="status">
                <h2>{{ v.titre }}</h2>
                <p>{{ v.texte }}</p>
                <p class="mention">À vérifier dans l’arrêté de ton département.</p>
                <app-lien-federation [url]="urlFederation()" />
              </section>
              @if (!jourDemande()) {
                <ng-container [ngTemplateOutlet]="prochainsJours" />
              }
            }
            @case ('termine') {
              <section class="message" role="status">
                <h2>C’est fini pour aujourd’hui</h2>
                <p>{{ v.texte }}</p>
                <p class="mention">À vérifier dans l’arrêté de ton département.</p>
                <app-lien-federation [url]="urlFederation()" />
              </section>
              @if (!jourDemande()) {
                <ng-container [ngTemplateOutlet]="prochainsJours" />
              }
            }
            @case ('calcul') {
              <p class="maj" [class.attention]="v.enCache">{{ v.maj }}</p>
              @for (m of v.manquantes; track m) {
                <p class="maj attention">{{ m }}</p>
              }
              @if (!jourDemande()) {
                <ng-container [ngTemplateOutlet]="prochainsJours" />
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
                <h2>{{ v.titreHeures }}</h2>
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
              <app-lien-federation [url]="urlFederation()" />
            }
          }
        }
      </div>
    </ion-content>
    <ng-template #prochainsJours>
      <a class="entree" [attr.href]="adresse('jours')" (click)="suivre($event, adresse('jours'))">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></svg>
        <span>Prochains jours</span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
      </a>
    </ng-template>
  `,
})
export class MomentIdealPage extends EcranSpot {
  private readonly unites = inject(UnitesService);

  /** Le jour affiché : celui de l'adresse s'il est comparé, aujourd'hui sans lui, `null` sinon. */
  private readonly jour = computed(() => {
    const aujourdhui = jourParis(this.maintenant());
    const demande = this.jourDemande();
    if (demande === null) return aujourdhui;
    return joursConsultes(aujourdhui).includes(demande) ? demande : null;
  });

  protected readonly libelleRetour = computed(() => (this.jourDemande() === null ? 'Retour à Mes spots' : 'Retour à Prochains jours'));

  protected readonly sousTitre = computed(() => {
    const spot = this.spot();
    const jour = this.jour();
    return spot && jour ? `${spot.nom} · ${jourCourt(midiDuJour(jour))}` : null;
  });

  /** « Sandre probablement fermé, vérifie » : comme sur « Conseil ». Une fermeture certaine a son propre message. */
  protected readonly alerte = computed(() => {
    const espece = this.espece();
    const jour = this.jour();
    if (!espece || !jour || !this.spot() || this.vue().type === 'fermeture') return null;
    return alerteEspece(espece, jourReglementaire(midiDuJour(jour)))?.valeur ?? null;
  });

  protected readonly vue = computed<Vue>(() => {
    const spot = this.spot();
    const espece = this.espece();
    const jour = this.jour();
    if (spot && this.especesAbsentes()) return { type: 'indisponible' };
    if (!spot || !espece || !jour) return { type: 'chargement' };

    const maintenant = this.maintenant();
    const reglages = this.reglages();
    const donnees = this.donnees();
    const jours = joursConsultes(jourParis(maintenant));
    const quand = nomDuJour(jour, jours);
    const evaluation = evaluerJour({ jour, maintenant, spot, espece, astro: this.astro, reglages, donnees });
    if (evaluation.type === 'fermeture') return { type: 'fermeture', ...messageFermeture(evaluation.fermeture, espece, quand) };
    if (evaluation.type === 'termine') {
      return { type: 'termine', texte: `Les heures légales se sont terminées à ${heureParis(evaluation.fin)}. Reviens demain pour le prochain créneau.` };
    }
    if (evaluation.type !== 'calcul') return evaluation;
    const { resultat, legales, soleil } = evaluation;
    const autreJour = jour !== jours[0];

    // Au début d'une minute, comme les tranches : un créneau qui commence maintenant est « en ce moment ».
    const minute = new Date(Math.floor(maintenant.getTime() / 60_000) * 60_000);
    const contexte: ContexteRaisons = {
      maintenant: minute,
      espece,
      reglages: reglages!.reglages,
      seuilPression: reglages!.seuils.seuilPression,
      soleil,
      tempEau: donnees!.tempEau,
      unites: this.unites.choix(),
      autreJour,
    };
    // Un jour ouvert depuis la liste montre le même créneau qu'elle, « Moyen » compris ; « aujourd'hui » seul n'en propose qu'un « Bon ».
    const classe = this.jourDemande() === null ? null : meilleurCreneau(resultat.tranches, reglages!.reglages.niveaux);
    const creneau = classe?.creneau ?? (resultat.statut === 'creneau' ? resultat.creneau : null);
    const moyen = classe?.niveau === 'moyen';
    const meilleure = resultat.tranches.reduce((retenue, t) => (t.score > retenue.score ? t : retenue));
    const nom = moyen ? 'créneau moyen' : 'créneau';
    const obtenuesA = dateDesHeures(donnees!, resultat.tranches);
    const enCache = donnees!.enCache || obtenuesA < donnees!.obtenuesA;
    let attente = '';
    if (creneau && !autreJour) attente = attenteCreneau(creneau, minute, legales.fin);
    else if (creneau && creneau.fin.getTime() === legales.fin.getTime()) attente = 'jusqu’à la fin des heures légales';
    return {
      type: 'calcul',
      creneau: creneau && {
        quand,
        heures: `${heureParis(creneau.debut)} – ${heureParis(creneau.fin)}`,
        niveau: LIBELLES_NIVEAU[moyen ? 'moyen' : 'bon'],
        attente,
        annonce:
          !autreJour && creneau.debut <= minute
            ? `${moyen ? nom : 'bon créneau'} en ce moment, jusqu’à ${heureParis(creneau.fin)}`
            : `${nom} de ${heureParis(creneau.debut)} à ${heureParis(creneau.fin)}`,
      },
      aucun: creneau
        ? null
        : {
            quand,
            texte: `Aucune des heures ${autreJour ? 'de la journée' : 'qui restent'} n’est favorable ${auNom(espece)}.`,
            pourquoi: resultat.statut === 'aucun' ? phraseFrein(resultat.frein, meilleure, contexte) : '',
          },
      maj: mentionPrevisions(obtenuesA, enCache, this.horsLigne()),
      enCache,
      manquantes: resultat.manquantes.map((m) => mentionManquante(m, creneau !== null)),
      raisons: creneau ? raisonsDe(creneau.pointe, contexte) : [],
      titreHeures: autreJour ? 'Les heures de la journée' : 'Les heures à venir',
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
    super();
    // Un jour invalide, passé ou trop loin dans l'adresse : la liste des jours.
    effect(() => {
      if (this.spot() && this.jour() === null) this.remplacerPar(this.adresse('jours'));
    });
  }

  protected retour(): void {
    this.revenirA(this.jourDemande() === null ? '/spots' : this.adresse('jours'));
  }
}
