import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';
import { BoutonRetourComponent } from '../../shared/bouton-retour/bouton-retour.component';
import { ConsentementsInterrupteursComponent } from './consentements-interrupteurs.component';

/**
 * « Consentements » (US 94) : la page autonome, encore ouverte par les messages du lecteur vidéo et du détail du conseil. Les interrupteurs
 * sont ceux de `ConsentementsInterrupteursComponent`, aussi affichés en haut de « Confidentialité » (US 300).
 */
@Component({
  selector: 'app-consentements',
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, BoutonRetourComponent, RouterLink, ConsentementsInterrupteursComponent],
  host: { class: 'ion-page' },
  styles: `
    .aide {
      margin: 0 4px 16px;
      font-size: 14px;
      line-height: 1.4;
      color: var(--lr-texte-secondaire);
    }
    .aide a {
      color: var(--lr-primaire);
    }
  `,
  template: `
    <ion-header>
      <ion-toolbar>
        <app-bouton-retour slot="start" libelle="Compte" />
        <ion-title>Consentements</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <app-consentements-interrupteurs />
      <p class="aide">Le détail est dans <a [routerLink]="['/compte', 'confidentialite']">Confidentialité</a>.</p>
    </ion-content>
  `,
})
export class ConsentementsPage {}
