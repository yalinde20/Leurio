import { Component, inject, OnInit, signal } from '@angular/core';
import { Consentement, ConsentementsService } from '../../core/data/consentements.service';

/**
 * Les trois interrupteurs de consentement (US 94, US 333, PLAN §4, §7, §9 bis) : mesure d'audience, lecteurs vidéo tiers et partage anonyme (« Améliorer les conseils »). Chaque choix s'applique
 * tout de suite (`ConsentementsService`) et s'écrit dans `users/{uid}` ; hors ligne, l'écriture attend le retour du réseau et le composant le dit.
 * Affichés en haut de « Confidentialité » (US 300) et dans la page « Consentements ».
 */
@Component({
  selector: 'app-consentements-interrupteurs',
  styles: `
    .aide {
      margin: 0 4px 16px;
      font-size: 14px;
      line-height: 1.4;
      color: var(--lr-texte-secondaire);
    }
    .groupe {
      margin: 0 0 16px;
      border: 1px solid var(--lr-bordure);
      border-radius: 16px;
      background: var(--lr-surface);
      color: var(--lr-texte);
      overflow: hidden;
    }
    .rangee {
      display: flex;
      align-items: center;
      gap: 12px;
      min-height: 64px;
      padding: 10px 16px;
      border-top: 1px solid var(--lr-bordure);
      font-size: 17px;
    }
    .rangee:first-child {
      border-top: none;
    }
    .texte {
      flex: 1;
      min-width: 0;
    }
    .sous {
      display: block;
      margin-top: 2px;
      font-size: 14px;
      line-height: 1.35;
      color: var(--lr-texte-secondaire);
    }
    /* Interrupteur natif (role="switch") : un seul élément porte le nom accessible, la rangée entière se touche. */
    .info {
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin: 0 0 16px;
      padding: 14px 16px;
      border: 1px solid var(--lr-bordure);
      border-radius: 16px;
      background: var(--lr-surface);
      color: var(--lr-texte);
    }
    .info h4 {
      margin: 0;
      font: 700 19px var(--lr-police-titre);
      letter-spacing: 0.02em;
    }
    .info ul {
      margin: 0;
      padding: 0 0 0 18px;
      font: 500 14px/20px var(--lr-police-texte);
    }
    .info li + li {
      margin-top: 2px;
    }
    .info .envoye li::marker {
      color: var(--lr-ok);
    }
    .info .jamais li::marker {
      color: var(--lr-danger);
    }
    .interrupteur {
      appearance: none;
      position: relative;
      flex: none;
      width: 52px;
      height: 32px;
      margin: 0;
      border-radius: 16px;
      background: var(--lr-bordure);
      cursor: pointer;
      transition: background-color 0.15s;
    }
    .interrupteur::after {
      content: '';
      position: absolute;
      top: 3px;
      left: 3px;
      width: 26px;
      height: 26px;
      border-radius: 13px;
      background: var(--lr-surface);
      transition: transform 0.15s;
    }
    .interrupteur:checked {
      background: var(--lr-primaire);
    }
    .interrupteur:checked::after {
      background: var(--lr-sur-primaire);
      transform: translateX(20px);
    }
    .interrupteur:focus-visible {
      outline: 2px solid var(--lr-primaire);
      outline-offset: 2px;
    }
  `,
  template: `
    <p class="aide">Rien n’est chargé sans ton accord. Tu peux changer d’avis à tout moment ; ton choix vaut sur tous tes appareils.</p>
    <div class="groupe">
      <label class="rangee">
        <span class="texte">
          Mesure d’audience (Analytics)
          <span class="sous">Des statistiques d’usage, envoyées à Google Analytics, pour améliorer l’app. Jamais ta position exacte.</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          class="interrupteur"
          aria-label="Mesure d’audience (Analytics)"
          [checked]="consentements.analytics()"
          (change)="changer('analytics', $any($event.target).checked)"
        />
      </label>
      <label class="rangee">
        <span class="texte">
          Lecteurs vidéo tiers
          <span class="sous">
            Les vidéos complètes de YouTube, Vimeo ou Dailymotion. Ces plateformes voient ton adresse IP et peuvent déposer des cookies. Les
            boucles courtes marchent sans.
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          class="interrupteur"
          aria-label="Lecteurs vidéo tiers"
          [checked]="consentements.video()"
          (change)="changer('video', $any($event.target).checked)"
        />
      </label>
      <label class="rangee">
        <span class="texte">
          Améliorer les conseils
          <span class="sous">Partage tes prises et tes 👍/👎, sans ton identité, pour ajuster les conseils de tous.</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          class="interrupteur"
          aria-label="Améliorer les conseils"
          [checked]="consentements.partageAnonyme()"
          (change)="changer('partageAnonyme', $any($event.target).checked)"
        />
      </label>
    </div>
    @if (enAttente() > 0) {
      <p class="aide">Pas encore synchronisé : ce sera fait au retour du réseau.</p>
    }
    @if (consentements.partageAnonyme()) {
      <div class="info">
        <h4>Ce qui est envoyé</h4>
        <ul class="envoye">
          <li>L’espèce, la taille et le type de leurre</li>
          <li>Des conditions arrondies : eau, pression, ciel, vent, lune</li>
          <li>Ton avis 👍 ou 👎 sur un conseil</li>
        </ul>
        <h4>Ce qui ne l’est jamais</h4>
        <ul class="jamais">
          <li>Ton identité ou ton compte</li>
          <li>Ta position exacte</li>
          <li>Tes photos</li>
        </ul>
      </div>
    } @else if (partageRetire()) {
      <p class="aide" role="status">Plus rien n’est envoyé. Ce qui l’a déjà été est anonyme : on ne peut pas le retrouver pour le supprimer.</p>
    }
  `,
})
export class ConsentementsInterrupteursComponent implements OnInit {
  protected readonly consentements = inject(ConsentementsService);
  /** Nombre d'écritures dans `users/{uid}` pas encore acquittées par le serveur. */
  protected readonly enAttente = signal(0);
  /** Vrai quand le partage anonyme vient d'être désactivé depuis cet écran : on dit que ce qui est déjà parti ne se retrouve pas. */
  protected readonly partageRetire = signal(false);

  ngOnInit(): void {
    this.consentements.charger().catch((erreur) => console.warn("Les consentements n'ont pas pu être lus.", erreur));
  }

  protected async changer(consentement: Consentement, accepte: boolean): Promise<void> {
    // Un événement qui ne change pas la valeur déjà appliquée n'a rien à écrire.
    if (this.consentements[consentement]() === accepte) return;
    if (consentement === 'partageAnonyme') this.partageRetire.set(!accepte);
    this.enAttente.update((n) => n + 1);
    try {
      await this.consentements.modifier(consentement, accepte);
    } catch (erreur) {
      console.warn("Le consentement n'a pas pu être envoyé au profil.", erreur);
    } finally {
      this.enAttente.update((n) => n - 1);
    }
  }
}
