import { Component, effect, ElementRef, inject, input, ViewEncapsulation, viewChild } from '@angular/core';
import { CatalogService } from '../../core/data/catalog.service';

const SVG_NS = 'http://www.w3.org/2000/svg';
/** Formes et textes que la trajectoire peut contenir ; tout le reste du fichier est ignoré. */
const FORMES = new Set(['path', 'circle', 'ellipse', 'line', 'rect', 'polyline', 'polygon', 'text']);
/** Attributs de géométrie recopiés ; ni style, ni couleur, ni script : les couleurs viennent des tokens du thème. */
const ATTRIBUTS = new Set(['d', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'width', 'height', 'points', 'transform', 'text-anchor']);
/** Les rôles qu'un fichier peut donner à une forme (`data-role`) : l'app leur applique une couleur de son thème. */
const ROLES = new Set(['eau', 'lit', 'trajet', 'repere', 'numero', 'legende']);
const VIEWBOX_PAR_DEFAUT = '0 0 350 132';

/**
 * Trajectoire d'un leurre (US 297), lue depuis le SVG que référence techniques.json, comme le pictogramme d'une famille (US 293).
 * Le SVG est parsé puis reconstruit par `createElementNS` en ne gardant que des formes, des textes (en `textContent`) et des attributs
 * connus : aucun HTML n'est injecté, donc pas de contournement du DomSanitizer. Le trait suit `--lr-trait`, les rôles de `data-role`
 * (eau, lit, trajet, repere, numero, legende) suivent les tokens du thème clair et sombre.
 */
@Component({
  selector: 'app-trajectoire',
  encapsulation: ViewEncapsulation.None,
  styles: `
    app-trajectoire {
      display: block;
    }
    app-trajectoire svg {
      display: block;
      width: 100%;
      height: 100%;
      fill: none;
      stroke: var(--lr-trait);
      stroke-width: 1.75;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    app-trajectoire svg [data-role='eau'] {
      fill: var(--lr-eau-surface);
      stroke: none;
    }
    app-trajectoire svg [data-role='lit'] {
      fill: var(--lr-lit);
      stroke: none;
    }
    app-trajectoire svg [data-role='trajet'] {
      stroke-dasharray: 4 4;
    }
    app-trajectoire svg [data-role='repere'] {
      fill: var(--lr-fond);
      stroke: var(--lr-primaire);
      stroke-width: 2;
    }
    app-trajectoire svg text {
      fill: var(--lr-texte);
      stroke: none;
      font: 700 12px var(--lr-police-titre);
    }
    app-trajectoire svg text[data-role='legende'] {
      font-weight: 600;
      letter-spacing: 0.1em;
      text-transform: uppercase;
    }
    app-trajectoire.decor svg [data-role='repere'],
    app-trajectoire.decor svg text {
      display: none;
    }
  `,
  host: { '[class.decor]': 'decor()' },
  template: `<svg #svg viewBox="0 0 350 132" [attr.preserveAspectRatio]="decor() ? 'xMidYMid slice' : 'none'" role="img" [attr.aria-label]="libelle()"></svg>`,
})
export class TrajectoireComponent {
  private readonly catalogue = inject(CatalogService);
  /** Chemin du SVG, relatif à assets/ (champ `trajectoire` de la technique). */
  readonly chemin = input.required<string>();
  /** Nom accessible de la trajectoire. */
  readonly libelle = input.required<string>();
  /** En décor d'un aperçu vidéo (US 124) : recadrée pour remplir son cadre sans déformation, sans repères, numéros ni légendes. */
  readonly decor = input(false);
  private readonly svg = viewChild.required<ElementRef<SVGSVGElement>>('svg');
  private chargement = 0;

  constructor() {
    effect(() => {
      const chemin = this.chemin();
      const svg = this.svg().nativeElement;
      const numero = ++this.chargement;
      this.lire(chemin).then(
        ({ viewBox, formes }) => {
          if (numero !== this.chargement) return;
          svg.setAttribute('viewBox', viewBox);
          svg.replaceChildren(...formes);
        },
        // Fichier illisible : la trajectoire reste vide, son nom accessible demeure.
        () => undefined,
      );
    });
  }

  private async lire(chemin: string): Promise<{ viewBox: string; formes: Element[] }> {
    const texte = await this.catalogue.pictogramme(chemin);
    const document = new DOMParser().parseFromString(texte, 'image/svg+xml');
    const formes = [...document.querySelectorAll('*')]
      .filter((e) => FORMES.has(e.localName))
      .map((source) => {
        const forme = globalThis.document.createElementNS(SVG_NS, source.localName);
        for (const { name, value } of [...source.attributes]) {
          if (ATTRIBUTS.has(name) || (name === 'data-role' && ROLES.has(value))) forme.setAttribute(name, value);
        }
        if (source.localName === 'text') forme.textContent = source.textContent;
        return forme;
      });
    const viewBox = document.documentElement.getAttribute('viewBox') ?? '';
    return { viewBox: /^[\d.\s,-]+$/.test(viewBox) ? viewBox : VIEWBOX_PAR_DEFAUT, formes };
  }
}
