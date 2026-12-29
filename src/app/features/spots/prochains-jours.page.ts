import { Component, computed } from '@angular/core';
import { IonContent, IonHeader, IonToolbar } from '@ionic/angular';
import { jourParis } from '../../core/data/date-paris';
import { dateDesHeures } from '../../core/data/previsions-spot.service';
import { meilleurCreneau } from '../../core/engine/moment-ideal';
import { JourCompare, joursConsultes, meilleurJour } from '../../core/engine/prochains-jours';
import { avertissementEspece } from '../../core/regulation/calendar';
import { alerteEspece } from '../conseil/bandeau-reglementation-format';
import { EcranSpot } from './ecran-spot';
import { STYLES_ECRAN_SPOT } from './ecran-spot.styles';
import { evaluerJour } from './jour-spot';
import { LienFederationComponent } from './lien-federation.component';
import {
  explicationFermeture,
  heureParis,
  jourReglementaire,
  LIBELLES_NIVEAU,
  mentionPrevisions,
  midiDuJour,
  NIVEAUX_JAUGE,
  nomDuJour,
  titreDuJour,
} from './moment-ideal-format';
import { PucesEspecesComponent } from './puces-especes.component';

/** La carte d'un jour. */
interface Carte {
  jour: string;
  titre: string;
  /** Les heures du créneau, ou ce qui les remplace. */
  texte: string;
  creneau: { niveau: string; jauge: number } | null;
  interdit: string | null;
  alerte: string | null;
  consultable: boolean;
  meilleur: boolean;
}

type Vue =
  | { type: 'chargement' }
  | { type: 'indisponible' }
  | { type: 'jours'; maj: string | null; enCache: boolean; cartes: Carte[]; annonce: string };

/** Ce que disent les cartes quand aucun jour n'est le plus favorable : une fois pour les trois, ou jour par jour. */
function sansMeilleurJour(cartes: Carte[], jours: string[]): string {
  const dit = (carte: Carte) => carte.texte.charAt(0).toLocaleLowerCase('fr-FR') + carte.texte.slice(1);
  if (cartes.every((c) => c.texte === cartes[0].texte)) return `${dit(cartes[0])} sur ces trois jours`;
  return cartes.map((c) => `${nomDuJour(c.jour, jours)}, ${dit(c)}`).join(' ; ');
}

/**
 * « Prochains jours » d'un spot (US 126, PLAN §3, §4, §6) : le meilleur créneau d'aujourd'hui et des deux jours suivants pour une
 * espèce, chacun jugé à sa date, et le jour le plus favorable. Maquette : docs/maquettes/us-126-prochains-jours.html.
 */
@Component({
  selector: 'app-prochains-jours',
  imports: [IonHeader, IonToolbar, IonContent, PucesEspecesComponent, LienFederationComponent],
  styles: [
    STYLES_ECRAN_SPOT,
    `
    .jours {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .jour {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 22px;
      gap: 2px 12px;
      align-items: center;
      padding: 14px 16px;
      border: 1.5px solid var(--lr-bordure);
      border-radius: 18px;
      background: var(--lr-surface);
      color: var(--lr-texte);
      text-decoration: none;
    }
    .jour > * {
      grid-column: 1;
    }
    .jour > .va {
      grid-column: 2;
      grid-row: 1 / span 5;
      color: var(--lr-texte-secondaire);
    }
    .j {
      font: 700 20px/26px var(--lr-police-titre);
    }
    .c {
      font: 700 32px/36px var(--lr-police-titre);
    }
    .nv {
      display: grid;
      grid-template-columns: 96px 1fr;
      gap: 12px;
      align-items: center;
      font-size: 15px;
      font-weight: 700;
    }
    .jour.top {
      border: 3px solid var(--lr-primaire);
    }
    .top .n3 i {
      background: var(--lr-primaire);
    }
    .tag {
      display: flex;
      align-items: center;
      gap: 6px;
      color: var(--lr-primaire);
      font-size: 15px;
      font-weight: 700;
    }
    .tag svg {
      width: 20px;
      height: 20px;
    }
    .non .c {
      font-size: 24px;
      line-height: 28px;
    }
    .jour.ferme {
      border-color: var(--lr-danger);
    }
    .ferme .c {
      display: flex;
      align-items: center;
      gap: 8px;
      color: var(--lr-danger);
    }
    .x {
      font-size: 15px;
      color: var(--lr-texte-secondaire);
    }
    .w {
      font-size: 15px;
      font-weight: 700;
      color: var(--lr-attention);
    }
    `,
  ],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <div class="bar">
          <button type="button" class="rond" aria-label="Retour à Moment idéal" (click)="retour()">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
          </button>
          <div class="titre">
            <h1>Prochains jours</h1>
            @if (spot(); as s) {
              <p class="lbl">{{ s.nom }}</p>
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
            @case ('jours') {
              @if (v.maj) {
                <p class="maj" [class.attention]="v.enCache">{{ v.maj }}</p>
              }
              <ul class="jours">
                @for (c of v.cartes; track c.jour) {
                  <li>
                    @if (c.consultable) {
                      <a
                        class="jour"
                        [class.top]="c.meilleur"
                        [class.non]="!c.creneau"
                        [class.ferme]="c.interdit"
                        [attr.href]="adresse('jours/' + c.jour)"
                        (click)="suivre($event, adresse('jours/' + c.jour))"
                      >
                        @if (c.meilleur) {
                          <p class="tag">
                            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.9l-5.3 2.8 1.1-5.9L3.5 9.7l5.9-.8z" /></svg>
                            Meilleur jour
                          </p>
                        }
                        <p class="j">{{ c.titre }}</p>
                        <p class="c">
                          @if (c.interdit) {
                            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M5.6 5.6l12.8 12.8" /></svg>
                          }
                          {{ c.texte }}
                        </p>
                        @if (c.creneau; as n) {
                          <p class="nv">
                            <span class="jauge n{{ n.jauge }}" aria-hidden="true"><i></i><i></i><i></i></span>
                            <span>{{ n.niveau }}</span>
                          </p>
                        }
                        @if (c.interdit) {
                          <p class="x">{{ c.interdit }}</p>
                        }
                        @if (c.alerte) {
                          <p class="w">{{ c.alerte }}</p>
                        }
                        <span class="va"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg></span>
                      </a>
                    } @else {
                      <div class="jour non">
                        <p class="j">{{ c.titre }}</p>
                        <p class="c">{{ c.texte }}</p>
                        @if (c.alerte) {
                          <p class="w">{{ c.alerte }}</p>
                        }
                      </div>
                    }
                  </li>
                }
              </ul>
              <p class="mention">Plus le jour est loin, moins la prévision est fiable.</p>
              <p class="mention">Heures légales et fermetures : à vérifier dans l’arrêté de ton département.</p>
              <app-lien-federation [url]="urlFederation()" />
            }
          }
        }
        <!-- Toujours en place pour être annoncée : le résultat recalculé au changement d'espèce. -->
        <p class="lecteur-ecran" role="status">{{ annonce() }}</p>
      </div>
    </ion-content>
  `,
})
export class ProchainsJoursPage extends EcranSpot {
  protected readonly vue = computed<Vue>(() => {
    const spot = this.spot();
    const espece = this.espece();
    if (spot && this.especesAbsentes()) return { type: 'indisponible' };
    if (!spot || !espece) return { type: 'chargement' };

    const maintenant = this.maintenant();
    const reglages = this.reglages();
    const donnees = this.donnees();
    const jours = joursConsultes(jourParis(maintenant));
    const evaluations = jours.map((jour) => evaluerJour({ jour, maintenant, spot, espece, astro: this.astro, reglages, donnees }));
    // Les fermetures se disent sans prévisions : quand aucun jour n'est ouvert, rien n'est attendu.
    const interdits = evaluations.filter((e) => e.type === 'fermeture').length;
    if (interdits < jours.length) {
      if (reglages === null || (donnees === null && interdits === 0)) return { type: 'indisponible' };
      if (reglages === undefined || donnees === undefined) return { type: 'chargement' };
    }

    const compares: (JourCompare | null)[] = [];
    const cartes = jours.map((jour, i): Carte => {
      const evaluation = evaluations[i];
      const date = jourReglementaire(midiDuJour(jour));
      const carte: Carte = {
        jour,
        titre: titreDuJour(jour, jours),
        texte: 'Prévisions indisponibles',
        creneau: null,
        interdit: null,
        alerte: null,
        consultable: true,
        meilleur: false,
      };
      compares.push(null);
      if (evaluation.type === 'fermeture') return { ...carte, texte: 'Pêche interdite', interdit: explicationFermeture(evaluation.fermeture, espece) };
      carte.alerte = alerteEspece(espece, date)?.valeur ?? null;
      if (evaluation.type === 'termine') return { ...carte, texte: 'C’est fini pour aujourd’hui' };
      if (evaluation.type !== 'calcul') return { ...carte, consultable: false };
      const classe = meilleurCreneau(evaluation.resultat.tranches, reglages!.reglages.niveaux);
      if (!classe) return { ...carte, texte: 'Pas de bon créneau' };
      const { creneau, niveau, surplus } = classe;
      // Une fermeture certaine a déjà écarté le jour : reste l'espèce seulement « probablement fermée ».
      const probablementFerme = !espece.fermetureNationale2e && avertissementEspece(espece, date) === 'probablement-ferme';
      compares[i] = { niveau, surplus, probablementFerme };
      return {
        ...carte,
        texte: `${heureParis(creneau.debut)} – ${heureParis(creneau.fin)}`,
        creneau: { niveau: LIBELLES_NIVEAU[niveau], jauge: NIVEAUX_JAUGE[niveau] },
      };
    });

    const retenu = meilleurJour(compares);
    if (retenu !== null) cartes[retenu].meilleur = true;
    const annonce = `${espece.nom} : ${retenu === null ? sansMeilleurJour(cartes, jours) : `le plus favorable est ${nomDuJour(jours[retenu], jours)}, ${cartes[retenu].texte}`}`;
    let maj: string | null = null;
    let enCache = false;
    if (donnees) {
      const obtenuesA = dateDesHeures(donnees, evaluations.flatMap((e) => (e.type === 'calcul' ? e.resultat.tranches : [])));
      enCache = donnees.enCache || obtenuesA < donnees.obtenuesA;
      maj = mentionPrevisions(obtenuesA, enCache, this.horsLigne());
    }
    return { type: 'jours', maj, enCache, cartes, annonce };
  });

  protected readonly annonce = computed(() => {
    const vue = this.vue();
    return vue.type === 'jours' ? vue.annonce : null;
  });

  protected retour(): void {
    this.revenirA(this.adresse('moment'));
  }
}
