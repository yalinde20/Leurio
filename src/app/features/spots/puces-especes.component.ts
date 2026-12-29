import { afterNextRender, Component, ElementRef, inject, input, output } from '@angular/core';
import type { Espece } from '../../core/data/catalog.types';

/** La rangée des espèces d'un écran de spot (US 125 et 126) : un groupe de boutons radio. */
@Component({
  selector: 'app-puces-especes',
  host: { role: 'radiogroup', 'aria-label': 'Espèce' },
  styles: `
    :host {
      display: flex;
      flex: none;
      gap: 8px;
      overflow-x: auto;
      margin: 0 -20px;
      padding: 2px 20px;
      scrollbar-width: none;
    }
    button {
      flex: none;
      height: 48px;
      padding: 0 16px;
      border: 1.5px solid var(--lr-bordure);
      border-radius: 24px;
      background: var(--lr-surface);
      color: var(--lr-texte);
      font: 600 16px var(--lr-police-texte);
    }
    [aria-checked='true'] {
      border-color: var(--lr-texte);
      background: var(--lr-texte);
      color: var(--lr-fond);
    }
  `,
  template: `
    @for (e of especes(); track e.code) {
      <button
        type="button"
        role="radio"
        [attr.aria-checked]="e.code === coche() ? 'true' : 'false'"
        [attr.tabindex]="e.code === coche() ? 0 : -1"
        (click)="choix.emit(e.code)"
        (keydown)="fleche($event)"
      >
        {{ e.nom }}
      </button>
    }
  `,
})
export class PucesEspecesComponent {
  readonly especes = input.required<Espece[]>();
  readonly coche = input<string>();
  readonly choix = output<string>();
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    // La rangée défile jusqu'à la puce cochée (le silure est hors de l'écran), sans déplacer la page.
    afterNextRender(() => {
      const puce = this.element.nativeElement.querySelector<HTMLElement>('[aria-checked="true"]');
      puce?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    });
  }

  /** Les flèches changent l'espèce cochée et lui donnent le focus. */
  protected fleche(evenement: KeyboardEvent): void {
    const pas = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[evenement.key];
    if (pas === undefined) return;
    evenement.preventDefault();
    const especes = this.especes();
    const index = especes.findIndex((e) => e.code === this.coche());
    const suivant = (index + pas + especes.length) % especes.length;
    this.choix.emit(especes[suivant].code);
    this.element.nativeElement.querySelectorAll<HTMLElement>('[role="radio"]')[suivant]?.focus();
  }
}
