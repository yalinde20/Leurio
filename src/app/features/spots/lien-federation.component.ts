import { Component, input } from '@angular/core';

/** « Site de la fédération » au pied des écrans d'un spot (US 125 et 126) ; rien sans lien pour le département. */
@Component({
  selector: 'app-lien-federation',
  styles: `
    :host {
      display: flex;
    }
    :host:empty {
      display: none;
    }
    a {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 48px;
      color: var(--lr-primaire);
      font-weight: 600;
      text-decoration: underline;
      text-underline-offset: 3px;
    }
    svg {
      flex: none;
      width: 16px;
      height: 16px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.6;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  `,
  template: `@if (url(); as u) {<a class="lien-federation" [href]="u" target="_blank" rel="noopener">
    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9 2h5v5M14 2 7.5 8.5M12 9.5V13a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3.5" /></svg>
    Site de la fédération
  </a>}`,
})
export class LienFederationComponent {
  readonly url = input<string>();
}
