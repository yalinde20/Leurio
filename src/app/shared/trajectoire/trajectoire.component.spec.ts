// US 297 : la trajectoire d'une technique est un SVG en ligne, reconstruit depuis le fichier que référence le contenu.
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CatalogService } from '../../core/data/catalog.service';
import { TrajectoireComponent } from './trajectoire.component';

@Component({
  imports: [TrajectoireComponent],
  template: `<app-trajectoire chemin="trajectoires/tiree-relachee.svg" libelle="Trajectoire : 1, lance ; 2, tire" />`,
})
class Hote {}

async function afficher(svg: Promise<string>) {
  const lus: string[] = [];
  TestBed.configureTestingModule({
    providers: [{ provide: CatalogService, useValue: { pictogramme: (c: string) => (lus.push(c), svg) } }],
  });
  const fixture = TestBed.createComponent(Hote);
  fixture.detectChanges();
  await fixture.whenStable();
  await new Promise((r) => setTimeout(r)); // laisse finir la lecture asynchrone du SVG
  fixture.detectChanges();
  return { racine: fixture.nativeElement as HTMLElement, lus };
}

describe('TrajectoireComponent (US 297)', () => {
  it('given un chemin de SVG, when il s\'affiche, then un SVG en ligne role="img" porte son nom et ses formes, textes et rôles viennent du fichier', async () => {
    const { racine, lus } = await afficher(
      Promise.resolve(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 100"><rect data-role="eau" width="300" height="20"/><path data-role="trajet" d="M1 1h2"/>' +
          '<circle data-role="repere" cx="10" cy="20" r="10"/><text data-role="numero" x="10" y="24" text-anchor="middle">1</text></svg>',
      ),
    );
    const svg = racine.querySelector('svg[role="img"]');
    expect(svg?.getAttribute('aria-label')).toBe('Trajectoire : 1, lance ; 2, tire');
    expect(lus).toEqual(['trajectoires/tiree-relachee.svg']);
    expect(svg?.getAttribute('viewBox')).toBe('0 0 300 100');
    expect(svg?.querySelector('path')?.getAttribute('d')).toBe('M1 1h2');
    expect(svg?.querySelector('path')?.getAttribute('data-role')).toBe('trajet');
    expect(svg?.querySelector('rect')?.getAttribute('data-role')).toBe('eau');
    const numero = svg?.querySelector('text');
    expect(numero?.textContent).toBe('1');
    expect(numero?.getAttribute('text-anchor')).toBe('middle');
    expect(racine.querySelector('use, img')).toBeNull();
  });

  it('given un fichier sans viewBox, when il s\'affiche, then le viewBox par défaut de 350 × 132 est gardé', async () => {
    const { racine } = await afficher(Promise.resolve('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>'));
    expect(racine.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 350 132');
  });

  it('given un fichier avec script, style, couleur en dur, rôle inconnu ou viewBox piégé, when il s\'affiche, then seules les formes, les textes et la géométrie sont gardés', async () => {
    const { racine } = await afficher(
      Promise.resolve(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1&quot; onload=&quot;x()"><script>alert(1)</script><foreignObject/>' +
          '<path d="M0 0" data-role="inconnu" stroke="red" fill="blue" style="stroke:red" onload="x()"/><text x="1" y="2" fill="red">Vers toi<tspan>pirate</tspan></text></svg>',
      ),
    );
    expect(racine.querySelector('script, foreignObject, tspan')).toBeNull();
    expect(racine.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 350 132');
    const chemin = racine.querySelector('path');
    expect(chemin?.getAttribute('d')).toBe('M0 0');
    for (const a of ['stroke', 'fill', 'style', 'onload', 'data-role']) expect(chemin?.hasAttribute(a)).toBe(false);
    const texte = racine.querySelector('text');
    expect(texte?.hasAttribute('fill')).toBe(false);
    expect(texte?.getAttribute('x')).toBe('1');
  });

  it('given un fichier illisible, when il s\'affiche, then le SVG reste vide avec son nom accessible', async () => {
    const { racine } = await afficher(Promise.reject(new Error('hors ligne')));
    const svg = racine.querySelector('svg[role="img"]');
    expect(svg?.getAttribute('aria-label')).toBe('Trajectoire : 1, lance ; 2, tire');
    expect(svg?.children.length).toBe(0);
  });
});
