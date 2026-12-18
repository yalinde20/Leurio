import { afterNextRender, Component, computed, effect, ElementRef, inject, Injector, signal, viewChild } from '@angular/core';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';
import { Capacitor } from '@capacitor/core';
import { BoutonRetourComponent } from '../../shared/bouton-retour/bouton-retour.component';
import { PrisesService } from '../../core/data/prises.service';
import { ExportAnnule, ExportService } from '../../core/data/export.service';
import { CompteLie, FournisseurLiaison, SOURCE_LIAISON } from '../../core/data/liaison-compte';
import { SOURCE_SUPPRESSION, SuppressionCompteService } from '../../core/data/suppression-compte.service';
import { ConseilChoixStore } from '../conseil/conseil-choix.store';
import { PortailDirective } from '../../shared/portail/portail.directive';
import { CHOIX_THEME, ThemeService } from '../../shared/theme.service';
import { libelleNombrePrises } from './carnet-format';

type MessageLiaison = 'deja-associe' | 'hors-ligne' | 'echec' | 'email-invalide' | 'mot-de-passe-court' | 'adresse-utilisee';

const MOT_DE_PASSE_MIN = 6;
const FORMAT_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const ANNULATIONS = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'];

/** Le message à montrer pour une erreur de liaison ; `null` quand l'utilisateur a simplement fermé la fenêtre. */
function messagePourErreur(code: string | undefined): MessageLiaison | null {
  if (code === 'auth/credential-already-in-use' || code === 'auth/email-already-in-use') return 'deja-associe';
  if (code === 'auth/network-request-failed') return 'hors-ligne';
  if (code && ANNULATIONS.includes(code)) return null;
  return 'echec';
}

/** Le message à montrer pour une erreur de liaison par e-mail (US 96). */
function messagePourErreurEmail(code: string | undefined): MessageLiaison {
  if (code === 'auth/email-already-in-use') return 'adresse-utilisee';
  if (code === 'auth/invalid-email') return 'email-invalide';
  if (code === 'auth/weak-password') return 'mot-de-passe-court';
  if (code === 'auth/network-request-failed') return 'hors-ligne';
  return 'echec';
}

type MessageSuppression = 'hors-ligne' | 'mot-de-passe' | 'echec';

/** Le message à montrer pour une erreur de suppression ou de reconnexion ; `null` quand l'utilisateur a simplement fermé la fenêtre. */
function messagePourErreurSuppression(code: string | undefined): MessageSuppression | null {
  if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') return 'mot-de-passe';
  if (code && ANNULATIONS.includes(code)) return null;
  return 'echec';
}

/** La reconnexion demandée : avant toute suppression (`avant`), ou après l'effacement des données quand Firebase refuse de supprimer le compte (`apres`). */
interface Reconnexion {
  fournisseur: FournisseurLiaison;
  email: string | null;
  etape: 'avant' | 'apres';
}

@Component({
  selector: 'app-compte',
  imports: [BoutonRetourComponent, IonHeader, IonToolbar, IonTitle, IonContent, RouterLink, RouterOutlet, PortailDirective],
  host: { class: 'ion-page' },
  styles: `
    /* Dès que la page enfant est dans le DOM (avant le prochain passage de détection de changements), l'écran « Compte » lui laisse la place. */
    :host:has(> router-outlet + *) > ion-header,
    :host:has(> router-outlet + *) > ion-content {
      display: none;
    }
    .titre-groupe {
      margin: 0 0 4px;
      font: 600 12px var(--lr-police-titre);
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: var(--lr-texte-secondaire);
    }
    .section {
      margin: 0 0 18px;
    }
    .liste {
      border: 1px solid var(--lr-bordure);
      border-radius: 16px;
      background: var(--lr-surface);
      overflow: hidden;
    }
    .ligne {
      display: flex;
      align-items: center;
      gap: 10px;
      box-sizing: border-box;
      width: 100%;
      min-height: 56px;
      margin: 0;
      padding: 8px 16px;
      border: none;
      border-top: 1px solid var(--lr-bordure);
      border-radius: 0;
      background: none;
      color: var(--lr-texte);
      font: inherit;
      text-align: left;
      text-decoration: none;
      cursor: pointer;
    }
    .ligne:first-child {
      border-top: none;
    }
    .ligne:disabled {
      opacity: 0.5;
    }
    .ligne .texte {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 1px;
    }
    .ligne b {
      font-size: 16px;
      font-weight: 600;
      line-height: 21px;
    }
    .ligne .sous {
      font-size: 13px;
      line-height: 17px;
      color: var(--lr-texte-secondaire);
    }
    .ligne .valeur {
      flex: none;
      font-size: 15px;
      color: var(--lr-texte-secondaire);
    }
    .ligne.danger,
    .ligne.danger .sous {
      color: var(--lr-danger);
    }
    .ico {
      flex: none;
      width: 20px;
      height: 20px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.75;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .ico.discret {
      color: var(--lr-texte-secondaire);
    }
    .ico.accent {
      color: var(--lr-primaire);
    }
    .externe {
      flex: none;
      display: flex;
      align-items: center;
      gap: 4px;
      white-space: nowrap;
      font-size: 14px;
      font-weight: 600;
      color: var(--lr-primaire);
    }
    .voile {
      position: fixed;
      inset: 0;
      z-index: 20;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      background: var(--lr-voile);
    }
    .alerte {
      width: 290px;
      max-width: 100%;
      overflow: hidden;
      border: 1px solid var(--lr-bordure);
      border-radius: 16px;
      background: var(--lr-surface);
      color: var(--lr-texte);
      text-align: center;
      outline: none;
    }
    .alerte .corps {
      padding: 18px 16px 14px;
    }
    .alerte h3 {
      margin: 0 0 6px;
      font-size: 17px;
      font-weight: 700;
      line-height: 1.3;
    }
    .alerte p {
      margin: 0;
      font-size: 14px;
      line-height: 1.35;
      color: var(--lr-texte-secondaire);
    }
    .alerte input {
      box-sizing: border-box;
      width: 100%;
      min-height: 48px;
      margin-top: 12px;
      padding: 0 12px;
      border: 1px solid var(--lr-bordure);
      border-radius: 10px;
      background: var(--lr-fond);
      color: var(--lr-texte);
      font-family: inherit;
      font-size: 17px;
    }
    .alerte .actions button {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      min-height: 48px;
      border: none;
      border-top: 1px solid var(--lr-bordure);
      background: transparent;
      color: var(--lr-primaire);
      font-family: inherit;
      font-size: 17px;
    }
    .alerte .actions .detruire[aria-disabled='true'] {
      opacity: 0.5;
    }
    .alerte .actions .detruire {
      color: var(--lr-danger);
      font-weight: 600;
    }
    .alerte .actions .gras {
      font-weight: 600;
    }
    .sr-seulement {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: -1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    .message {
      margin: 10px 0 0;
      font-size: 15px;
    }
    .message.erreur {
      font-weight: 600;
      color: var(--lr-danger);
    }
    .message.info {
      padding: 10px 12px;
      border-radius: 12px;
      background: var(--lr-sable);
      color: var(--lr-texte);
    }
    .carte {
      display: flex;
      flex-direction: column;
      gap: 12px;
      margin: 0 0 18px;
      padding: 14px;
      border: 1px solid var(--lr-bordure);
      border-radius: 16px;
      background: var(--lr-surface);
    }
    .carte .entete {
      display: flex;
      align-items: flex-start;
      gap: 14px;
    }
    .carte .avatar {
      display: flex;
      align-items: center;
      justify-content: center;
      flex: none;
      width: 52px;
      height: 52px;
      border: 1.5px solid var(--lr-bordure);
      border-radius: 26px;
    }
    .carte .avatar .ico {
      width: 26px;
      height: 26px;
    }
    .carte .textes {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .carte p {
      margin: 0;
    }
    .carte .nom {
      font-size: 17px;
      font-weight: 700;
      line-height: 22px;
    }
    .carte .aide {
      font-size: 14px;
      line-height: 19px;
      color: var(--lr-texte-secondaire);
    }
    .carte .adresse {
      font-size: 16px;
      line-height: 20px;
      overflow-wrap: anywhere;
    }
    .carte .squelette {
      display: block;
      height: 14px;
      border-radius: 6px;
      background-color: var(--lr-sable);
      background-image: repeating-linear-gradient(135deg, var(--lr-bordure) 0 2px, transparent 2px 7px);
    }
    .carte .squelette.court {
      width: 60%;
      height: 18px;
    }
    .carte .squelette.long {
      width: 90%;
    }
    .carte .en-cours {
      font-size: 14px;
      font-weight: 600;
      color: var(--lr-texte-secondaire);
    }
    .carte .erreur {
      font-size: 14px;
      line-height: 19px;
      font-weight: 600;
      color: var(--lr-danger);
    }
    .carte .info {
      padding: 10px 12px;
      border-radius: 12px;
      background: var(--lr-sable);
      color: var(--lr-texte);
      font-size: 14px;
      line-height: 19px;
    }
    .fournisseur {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      min-height: 48px;
      border-radius: 12px;
      font-size: 16px;
      font-weight: 600;
      font-family: inherit;
    }
    .fournisseur.connexion {
      border: 1.5px solid var(--lr-primaire);
      border-radius: 14px;
      background: transparent;
      color: var(--lr-primaire);
      font-weight: 700;
    }
    .fournisseur.apple {
      background: var(--lr-texte);
      color: var(--lr-fond);
      border: 1px solid var(--lr-texte);
    }
    .fournisseur.google {
      background: var(--lr-surface);
      color: var(--lr-texte);
      border: 1px solid var(--lr-bordure);
    }
    .fournisseur.email {
      background: var(--lr-surface);
      color: var(--lr-texte);
      border: 1px solid var(--lr-bordure);
    }
    .champ {
      display: block;
    }
    .champ .libelle {
      display: block;
      margin: 0 0 4px 2px;
      font-size: 15px;
      font-weight: 600;
      color: var(--lr-texte);
    }
    .champ input {
      box-sizing: border-box;
      width: 100%;
      min-height: 48px;
      padding: 0 12px;
      border: 1px solid var(--lr-bordure);
      border-radius: 12px;
      background: var(--lr-fond);
      color: var(--lr-texte);
      font-size: 17px;
      font-family: inherit;
    }
    .champ input::placeholder {
      color: var(--lr-texte-secondaire);
    }
    .champ input.en-erreur {
      border-color: var(--lr-danger);
    }
    .champ .aide {
      display: block;
      margin: 4px 0 0 2px;
      font-size: 14px;
      color: var(--lr-texte-secondaire);
    }
    .fournisseur.principal {
      border: none;
      background: var(--lr-primaire);
      color: var(--lr-sur-primaire);
    }
    .fournisseur:disabled {
      opacity: 0.5;
    }
  `,
  template: `
    @if (!enfantOuvert()) {
      <ion-header>
        <ion-toolbar>
          <app-bouton-retour slot="start" libelle="Conseil" destination="/conseil" />
          <ion-title>Compte</ion-title>
        </ion-toolbar>
      </ion-header>
      <ion-content class="ion-padding">
        @if (!natif) {
          <section class="carte">
            <div class="entete">
              <span class="avatar">
                <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4.5 20c.8-4 3.8-6 7.5-6s6.7 2 7.5 6" /></svg>
              </span>
              <div class="textes">
                @if (compteLie(); as lie) {
                  <p class="nom">Connecté avec {{ libelleFournisseur[lie.fournisseur] }}</p>
                  @if (lie.email) {
                    <p class="adresse">{{ lie.email }}</p>
                  }
                  <p class="aide">Ta boîte et tes spots sont liés à ce compte.</p>
                } @else if (lectureFaite()) {
                  <p class="nom">Compte anonyme</p>
                  <p class="aide">Lie-le à Google, à Apple ou à ton e-mail pour garder ta boîte et tes spots si tu changes de téléphone.</p>
                } @else {
                  <span class="squelette court"></span>
                  <span class="squelette long"></span>
                }
              </div>
            </div>
            @if (!compteLie() && lectureFaite()) {
              @if (!connexionOuverte()) {
                <button type="button" class="fournisseur connexion" [disabled]="enCours()" (click)="connexionOuverte.set(true)">Se connecter</button>
              } @else {
                <button type="button" class="fournisseur apple" [disabled]="enCours()" (click)="lier('apple')">Continuer avec Apple</button>
                <button type="button" class="fournisseur google" [disabled]="enCours()" (click)="lier('google')">Continuer avec Google</button>
                @if (formulaireEmail()) {
                  <label class="champ">
                    <span class="libelle">E-mail</span>
                    <input
                      type="email"
                      autocomplete="email"
                      inputmode="email"
                      placeholder="toi@exemple.fr"
                      [class.en-erreur]="message() === 'email-invalide' || message() === 'adresse-utilisee'"
                      [value]="email()"
                      (input)="email.set($any($event.target).value)"
                    />
                  </label>
                  <label class="champ">
                    <span class="libelle">Mot de passe</span>
                    <input
                      type="password"
                      autocomplete="new-password"
                      [class.en-erreur]="message() === 'mot-de-passe-court'"
                      [value]="motDePasse()"
                      (input)="motDePasse.set($any($event.target).value)"
                    />
                    <span class="aide">Au moins 6 caractères.</span>
                  </label>
                  <button type="button" class="fournisseur principal" [disabled]="enCours()" (click)="lierEmail()">Créer mon compte</button>
                } @else {
                  <button type="button" class="fournisseur email" [disabled]="enCours()" (click)="ouvrirFormulaireEmail()">Continuer avec l’e-mail</button>
                }
              }
              <div aria-live="polite">
                @if (enCours()) {
                  <p class="en-cours">Connexion en cours…</p>
                }
                @if (message() === 'hors-ligne') {
                  <p class="info" role="status">Connecte-toi à internet pour te connecter.</p>
                }
              </div>
              @switch (message()) {
                @case ('deja-associe') {
                  <p class="erreur" role="alert">Ce compte est déjà associé à un autre profil Leurio.</p>
                }
                @case ('email-invalide') {
                  <p class="erreur" role="alert">Adresse e-mail invalide.</p>
                }
                @case ('mot-de-passe-court') {
                  <p class="erreur" role="alert">Le mot de passe doit contenir au moins 6 caractères.</p>
                }
                @case ('adresse-utilisee') {
                  <p class="erreur" role="alert">Cette adresse est déjà utilisée.</p>
                }
                @case ('echec') {
                  <p class="erreur" role="alert">La connexion n’a pas abouti. Réessaie.</p>
                }
              }
            }
          </section>
        }
        <div class="section">
          <h2 class="titre-groupe">Ma pêche</h2>
          <div class="liste">
            <a class="ligne" [routerLink]="['/compte', 'carnet']">
              <span class="texte">
                <b>Carnet de prises</b>
                @if (nombrePrises(); as texte) {
                  <span class="sous">{{ texte }}</span>
                }
              </span>
              <svg class="ico discret" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            </a>
          </div>
        </div>
        <div class="section">
          <h2 class="titre-groupe">Réglages</h2>
          <div class="liste">
            <a class="ligne" [routerLink]="['/compte', 'preferences']">
              <span class="texte">
                <b>Préférences</b>
                <span class="sous">Espèces, niveau, unités</span>
              </span>
              <svg class="ico discret" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            </a>
            <a class="ligne" [routerLink]="['/compte', 'theme']">
              <span class="texte"><b>Thème</b></span>
              <span class="valeur">{{ libelleTheme() }}</span>
              <svg class="ico discret" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            </a>
          </div>
        </div>
        <div class="section">
          <h2 class="titre-groupe">Informations</h2>
          <div class="liste">
            <a class="ligne" [routerLink]="['/compte', 'a-propos']">
              <span class="texte"><b>À propos et sources</b></span>
              <svg class="ico discret" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            </a>
            <a class="ligne" [routerLink]="['/compte', 'confidentialite']">
              <span class="texte">
                <b>Confidentialité et consentements</b>
                <span class="sous">Mesure d’audience, vidéos, partage anonyme, ton identifiant</span>
              </span>
              <svg class="ico discret" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            </a>
            <a class="ligne" href="https://www.cartedepeche.fr" target="_blank" rel="noopener">
              <span class="texte">
                <b>Carte de pêche</b>
                <span class="sous">Achète ta carte sur le site officiel</span>
              </span>
              <span class="externe">
                cartedepeche.fr <span aria-hidden="true">↗</span>
              </span>
            </a>
          </div>
        </div>
        <div class="section">
          <h2 class="titre-groupe">Mes données</h2>
          <div class="liste">
            <button type="button" class="ligne" [disabled]="exportEnCours()" (click)="exporter()">
              <span class="texte">
                <b>Exporter mes données</b>
                <span class="sous">{{ exportEnCours() ? 'Préparation du fichier…' : 'Profil, boîte, spots et prises dans un fichier' }}</span>
              </span>
              <svg class="ico accent" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19h14" /></svg>
            </button>
            <button #boutonSuppression type="button" class="ligne danger" [disabled]="suppressionEnCours()" (click)="demanderSuppression()">
              <span class="texte">
                <b>Supprimer mon compte</b>
                <span class="sous">{{ suppressionEnCours() ? 'Suppression en cours…' : 'Compte, boîte, spots, prises et photos' }}</span>
              </span>
              <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 12.5h9l1-12.5M10 11v5M14 11v5" /></svg>
            </button>
          </div>
          <div aria-live="polite">
            @if (fichierExporte(); as nom) {
              <p class="message info" role="status">
                Fichier « {{ nom }} » téléchargé.
                @if (exportHorsLigne()) {
                  Hors ligne : il reprend les données gardées sur ce téléphone.
                }
              </p>
            }
          </div>
          @if (exportEchec()) {
            <p class="message erreur" role="alert">L’export n’a pas abouti. Réessaie.</p>
          }
          <div aria-live="polite">
            @if (suppressionEnCours()) {
              <p class="sr-seulement" role="status">Suppression en cours…</p>
            }
            @if (messageSuppression() === 'hors-ligne') {
              <p class="message info" role="status">Connecte-toi à internet pour supprimer ton compte.</p>
            }
          </div>
          @switch (messageSuppression()) {
            @case ('mot-de-passe') {
              <p class="message erreur" role="alert">Mot de passe incorrect.</p>
            }
            @case ('echec') {
              <p class="message erreur" role="alert">La suppression n’a pas abouti. Réessaie.</p>
            }
          }
        </div>
      </ion-content>
    }
    @if (confirmation()) {
      <div class="voile" role="presentation" appPortail (click)="$event.target === $event.currentTarget && fermerConfirmation()">
        <div
          #alerte
          class="alerte"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="titre-suppression"
          aria-describedby="texte-suppression"
          tabindex="-1"
          (keydown.escape)="$event.stopPropagation(); fermerConfirmation()"
          (keydown.tab)="pieger($event)"
        >
          <div class="corps">
            <h3 id="titre-suppression">Supprimer définitivement ton compte, ta boîte et tes spots ?</h3>
            <p id="texte-suppression">Tes leurres, leurs photos et tes spots seront effacés. Cette action est irréversible.</p>
          </div>
          <div class="actions">
            <button type="button" class="detruire" (click)="confirmerSuppression()">Supprimer définitivement</button>
            <button type="button" class="gras" data-focus (click)="fermerConfirmation()">Annuler</button>
          </div>
        </div>
      </div>
    }
    @if (reconnexion(); as reco) {
      <div class="voile" role="presentation" appPortail (click)="$event.target === $event.currentTarget && annulerReconnexion()">
        <div
          #alerte
          class="alerte"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="titre-reconnexion"
          aria-describedby="texte-reconnexion"
          tabindex="-1"
          (keydown.escape)="$event.stopPropagation(); annulerReconnexion()"
          (keydown.tab)="pieger($event)"
        >
          <div class="corps">
            <h3 id="titre-reconnexion">Reconnecte-toi pour supprimer ton compte</h3>
            @if (reco.fournisseur === 'email') {
              <p id="texte-reconnexion">Saisis le mot de passe de {{ reco.email }}.</p>
              <input
                type="password"
                autocomplete="current-password"
                aria-label="Mot de passe"
                placeholder="Mot de passe"
                data-focus
                [value]="motDePasseSuppression()"
                (input)="motDePasseSuppression.set($any($event.target).value)"
                (keydown.enter)="reconnecter(reco)"
              />
            } @else {
              <p id="texte-reconnexion">Par sécurité, confirme que c’est bien toi.</p>
            }
          </div>
          <div class="actions">
            @if (reco.fournisseur === 'email') {
              <button type="button" class="detruire" [attr.aria-disabled]="motDePasseSuppression() === '' ? 'true' : null" (click)="reconnecter(reco)">Supprimer définitivement</button>
            } @else {
              <button type="button" class="gras" data-focus (click)="reconnecter(reco)">Continuer avec {{ libelleFournisseur[reco.fournisseur] }}</button>
            }
            <button type="button" [class.gras]="reco.fournisseur === 'email'" (click)="annulerReconnexion()">Annuler</button>
          </div>
        </div>
      </div>
    }
    <router-outlet (activate)="enfantOuvert.set(true)" (deactivate)="enfantOuvert.set(false)" />
  `,
})
export class ComptePage {
  private readonly router = inject(Router);
  private readonly theme = inject(ThemeService);

  private readonly liaison = inject(SOURCE_LIAISON);
  private readonly export = inject(ExportService);
  private readonly suppression = inject(SOURCE_SUPPRESSION);
  private readonly etatLocal = inject(SuppressionCompteService);
  private readonly choixConseil = inject(ConseilChoixStore);
  private readonly prisesService = inject(PrisesService);

  /** « 2 prises », « 1 prise » ou « Aucune prise » ; `null` tant que les prises ne sont pas lues. */
  protected readonly nombrePrises = computed(() => {
    const prises = this.prisesService.prises();
    return prises === null ? null : libelleNombrePrises(prises.length);
  });

  protected readonly confirmation = signal(false);
  protected readonly reconnexion = signal<Reconnexion | null>(null);
  protected readonly suppressionEnCours = signal(false);

  protected readonly messageSuppression = signal<MessageSuppression | null>(null);
  protected readonly motDePasseSuppression = signal('');
  private readonly injecteur = inject(Injector);
  private readonly boutonSuppression = viewChild<ElementRef<HTMLElement>>('boutonSuppression');
  private readonly alerte = viewChild<ElementRef<HTMLElement>>('alerte');

  protected readonly exportEnCours = signal(false);
  /** Nom du dernier fichier exporté, `null` tant qu'aucun export n'a abouti. */
  protected readonly fichierExporte = signal<string | null>(null);
  protected readonly exportHorsLigne = signal(false);
  protected readonly exportEchec = signal(false);

  protected readonly compteLie = signal<CompteLie | null>(null);
  /** Faux tant que le compte courant n'est pas lu : l'écran n'affiche alors aucun bouton (pas de flash pour un compte déjà lié). */
  protected readonly lectureFaite = signal(false);
  protected readonly enCours = signal(false);
  protected readonly message = signal<MessageLiaison | null>(null);
  /** Faux tant que « Se connecter » n'a pas été touché : les choix Apple, Google et e-mail sont alors repliés. */
  protected readonly connexionOuverte = signal(false);
  protected readonly formulaireEmail = signal(false);
  protected readonly email = signal('');
  protected readonly motDePasse = signal('');
  protected readonly libelleFournisseur: Record<FournisseurLiaison, string> = { google: 'Google', apple: 'Apple', email: 'l’e-mail' };

  /**
   * Décision du propriétaire (US 95, réponse B) : la connexion se fait dans une fenêtre web ; la connexion native
   * (plugin Capacitor) n'existe pas encore, donc le bloc du compte est masqué dans les apps iOS et Android.
   */
  protected readonly natif = Capacitor.isNativePlatform();

  constructor() {
    // Le focus passe à la boîte de dialogue quand elle s'ouvre : sur « Annuler » (confirmation, Google, Apple) ou sur le mot de passe.
    effect(() => {
      const alerte = this.alerte()?.nativeElement;
      if (alerte) (alerte.querySelector<HTMLElement>('[data-focus]') ?? alerte).focus();
    });
    if (this.natif) return;
    // Lecture seule : une erreur de lecture laisse l'écran à l'état anonyme.
    this.liaison
      .compteLie()
      .catch(() => null)
      .then((lie) => {
        this.compteLie.set(lie);
        this.lectureFaite.set(true);
      });
  }

  /** US 97 : exporte le profil, la boîte et les spots ; fonctionne hors ligne depuis les données en cache. */
  protected async exporter(): Promise<void> {
    if (this.exportEnCours()) return;
    this.fichierExporte.set(null);
    this.exportEchec.set(false);
    this.exportEnCours.set(true);
    try {
      const nom = await this.export.exporter();
      this.exportHorsLigne.set(navigator.onLine === false);
      this.fichierExporte.set(nom);
    } catch (erreur) {
      // Feuille de partage fermée sans choix (app native) : aucun message.
      if (!(erreur instanceof ExportAnnule)) this.exportEchec.set(true);
    } finally {
      this.exportEnCours.set(false);
    }
  }

  protected demanderSuppression(): void {
    if (this.suppressionEnCours()) return;
    this.messageSuppression.set(null);
    this.confirmation.set(true);
  }

  protected fermerConfirmation(): void {
    this.confirmation.set(false);
    this.rendreFocus();
  }

  protected fermerReconnexion(): void {
    this.reconnexion.set(null);
    this.motDePasseSuppression.set('');
  }

  /** « Annuler » ou Échap dans la reconnexion : si les données sont déjà effacées, l'abandon est signalé (le compte existe encore). */
  protected annulerReconnexion(): void {
    const etape = this.reconnexion()?.etape;
    this.fermerReconnexion();
    if (etape === 'apres') this.messageSuppression.set('echec');
    this.rendreFocus();
  }

  /** Quand une boîte de dialogue se ferme sans suite, le focus revient sur la rangée « Supprimer mon compte » (désactivée tant qu'une suppression est en cours). */
  private rendreFocus(): void {
    afterNextRender(() => this.boutonSuppression()?.nativeElement.focus(), { injector: this.injecteur });
  }

  /** Garde le focus clavier dans la boîte de dialogue (dialogue modal). */
  protected pieger(evenement: Event): void {
    const elements = [...(evenement.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('button, input')];
    const premier = elements[0];
    const dernier = elements[elements.length - 1];
    const maj = (evenement as KeyboardEvent).shiftKey;
    if (maj && document.activeElement === premier) {
      evenement.preventDefault();
      dernier?.focus();
    } else if (!maj && document.activeElement === dernier) {
      evenement.preventDefault();
      premier?.focus();
    }
  }

  /**
   * US 98 : hors ligne, rien n'est appelé. Si Firebase veut une connexion récente, la reconnexion est demandée avant d'effacer quoi que ce soit.
   */
  protected async confirmerSuppression(): Promise<void> {
    this.confirmation.set(false);
    if (navigator.onLine === false) {
      this.messageSuppression.set('hors-ligne');
      this.rendreFocus();
      return;
    }
    this.suppressionEnCours.set(true);
    try {
      const fournisseur = await this.suppression.reconnexionRequise();
      if (fournisseur) {
        await this.demanderReconnexion(fournisseur, 'avant');
        return;
      }
      await this.supprimer(false);
    } catch (erreur) {
      this.messageSuppression.set(messagePourErreurSuppression((erreur as { code?: string } | null)?.code));
      this.rendreFocus();
    } finally {
      this.suppressionEnCours.set(false);
    }
  }

  private async demanderReconnexion(fournisseur: FournisseurLiaison, etape: Reconnexion['etape']): Promise<void> {
    const lie = this.compteLie() ?? (await this.liaison.compteLie().catch(() => null));
    this.motDePasseSuppression.set('');
    this.reconnexion.set({ fournisseur, email: lie?.email ?? null, etape });
  }

  /** Efface les données (sauf si c'est déjà fait), puis le compte, puis l'état du téléphone, et revient au début de l'onboarding. */
  private async supprimer(donneesEffacees: boolean): Promise<void> {
    if (!donneesEffacees) {
      await this.suppression.supprimerDonnees();
      this.etatLocal.oublierProfil();
    }
    try {
      await this.suppression.supprimerCompte();
    } catch (erreur) {
      if ((erreur as { code?: string } | null)?.code !== 'auth/requires-recent-login') throw erreur;
      // La connexion a vieilli pendant l'effacement : on reconnecte, puis seul le compte reste à supprimer.
      const lie = await this.liaison.compteLie().catch(() => null);
      if (!lie) throw erreur;
      await this.demanderReconnexion(lie.fournisseur, 'apres');
      return;
    }
    this.etatLocal.effacerEtatLocal();
    this.choixConseil.reinitialiser(); // le spot et la sortie préparée du Conseil appartiennent au compte supprimé
    await this.router.navigateByUrl('/onboarding');
  }

  /**
   * Appelé dans le geste du toucher : aucun `await` avant `reconnecter`, et la source ouvre la fenêtre sans attendre non plus quand
   * `reconnexionRequise` a déjà chargé Firebase (Safari bloque sinon la fenêtre).
   */
  protected async reconnecter(reco: Reconnexion): Promise<void> {
    if (this.suppressionEnCours()) return;
    if (reco.fournisseur === 'email' && this.motDePasseSuppression() === '') return;
    this.suppressionEnCours.set(true);
    const reconnexion =
      reco.fournisseur === 'email' ? this.suppression.reconnecterEmail(this.motDePasseSuppression()) : this.suppression.reconnecter(reco.fournisseur);
    this.fermerReconnexion();
    try {
      await reconnexion;
      await this.supprimer(reco.etape === 'apres');
    } catch (erreur) {
      const message = messagePourErreurSuppression((erreur as { code?: string } | null)?.code);
      // Données déjà effacées : même une fenêtre fermée laisse le compte en place, donc l'échec est signalé.
      this.messageSuppression.set(message ?? (reco.etape === 'apres' ? 'echec' : null));
      this.rendreFocus();
    } finally {
      this.suppressionEnCours.set(false);
    }
  }

  protected ouvrirFormulaireEmail(): void {
    this.message.set(null);
    this.formulaireEmail.set(true);
  }

  /** US 96 : la saisie est vérifiée sur l'appareil avant tout envoi ; le compte courant est lié, jamais remplacé. */
  protected async lierEmail(): Promise<void> {
    if (this.enCours()) return;
    this.message.set(null);
    const adresse = this.email().trim();
    if (!FORMAT_EMAIL.test(adresse)) {
      this.message.set('email-invalide');
      return;
    }
    if (this.motDePasse().length < MOT_DE_PASSE_MIN) {
      this.message.set('mot-de-passe-court');
      return;
    }
    if (navigator.onLine === false) {
      this.message.set('hors-ligne');
      return;
    }
    this.enCours.set(true);
    try {
      this.compteLie.set(await this.liaison.lierEmail(adresse, this.motDePasse()));
    } catch (erreur) {
      this.message.set(messagePourErreurEmail((erreur as { code?: string } | null)?.code));
    } finally {
      this.enCours.set(false);
    }
  }

  protected async lier(fournisseur: 'google' | 'apple'): Promise<void> {
    if (this.enCours()) return;
    this.message.set(null);
    if (navigator.onLine === false) {
      this.message.set('hors-ligne');
      return;
    }
    this.enCours.set(true);
    try {
      this.compteLie.set(await this.liaison.lier(fournisseur));
    } catch (erreur) {
      const code = (erreur as { code?: string } | null)?.code;
      if (code === 'auth/provider-already-linked') {
        // Le compte est déjà lié à ce fournisseur : on montre l'état lié au lieu d'une erreur.
        this.compteLie.set(await this.liaison.compteLie().catch(() => null));
      } else {
        this.message.set(messagePourErreur(code));
      }
    } finally {
      this.enCours.set(false);
    }
  }

  protected readonly libelleTheme = computed(() => CHOIX_THEME.find((c) => c.valeur === this.theme.choix())?.libelle);

  /**
   * Vrai quand une page enfant (Préférences, Thème, À propos et sources, Confidentialité) est ouverte : l'écran « Compte » lui laisse la place.
   * Piloté par l'activation de la sortie, pour masquer l'en-tête dans le même passage que l'apparition de l'enfant.
   */
  protected readonly enfantOuvert = signal(this.router.url.split(/[?#]/)[0].startsWith('/compte/'));
}
