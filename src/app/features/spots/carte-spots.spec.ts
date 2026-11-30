import { iconeSpot } from './carte-spots';

/** Le contenu du marqueur Leaflet d'un spot (US 299) : ce que Leaflet pose dans `.leaflet-marker-icon`. */
function contenu(nom: string, choisi: boolean, enAttente: boolean): HTMLElement {
  const racine = document.createElement('div');
  racine.append(iconeSpot(nom, choisi, enAttente).createIcon());
  return racine;
}

describe('iconeSpot (US 299)', () => {
  it('given un spot non choisi, when on dessine son marqueur, then il a un point et son nom', () => {
    const marqueur = contenu('Pont de Cé', false, false);

    expect(marqueur.querySelector('.point')).not.toBeNull();
    expect(marqueur.querySelector('.point.attente')).toBeNull();
    expect(marqueur.querySelector('.reticule')).toBeNull();
    expect(marqueur.querySelector('.nom')?.textContent).toBe('Pont de Cé');
  });

  it('given un spot choisi, when on dessine son marqueur, then le réticule de 48 px et son centre plein remplacent le point', () => {
    const marqueur = contenu('Pont de Cé', true, false);

    const reticule = marqueur.querySelector('svg.reticule');
    expect(reticule?.getAttribute('width')).toBe('48');
    expect(reticule?.getAttribute('height')).toBe('48');
    expect(reticule?.querySelector('.centre')).not.toBeNull();
    expect(marqueur.querySelector('.point')).toBeNull();
  });

  it('given un spot pas encore synchronisé, when on dessine son marqueur, then son point est en pointillés', () => {
    expect(contenu('Pont de Cé', false, true).querySelector('.point.attente')).not.toBeNull();
  });

  it('given un nom qui ressemble à du HTML, when on dessine le marqueur, then il est écrit en texte et ne crée aucun élément', () => {
    const nom = '<img src="x" onerror="alert(1)"><b>gras</b>';
    const marqueur = contenu(nom, false, false);

    expect(marqueur.querySelector('.nom')?.textContent).toBe(nom);
    expect(marqueur.querySelector('.nom')?.children).toHaveLength(0);
    expect(marqueur.querySelector('img')).toBeNull();
    expect(marqueur.querySelector('b')).toBeNull();
  });
});
