import * as L from 'leaflet';
import { TUILES } from '../../core/data/tuiles.service';

export { TUILES };
export const ATTRIBUTION = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">contributeurs OpenStreetMap</a>';

/** Épingle : la couleur vient du token `--lr-carte-marqueur` (voir src/theme/carte.scss). */
export function icone(grande: boolean): L.DivIcon {
  const [largeur, hauteur] = grande ? [40, 54] : [30, 40];
  // Zone tactile d'au moins 48 px autour de l'épingle ; la pointe reste sur la coordonnée (bas du centre de la zone).
  const [zoneLargeur, zoneHauteur] = [48, Math.max(48, hauteur)];
  return L.divIcon({
    className: 'marqueur-spot',
    html: `<svg width="${largeur}" height="${hauteur}" viewBox="0 0 24 32" aria-hidden="true"><path d="M12 31s-10-11-10-18a10 10 0 0 1 20 0c0 7-10 18-10 18z"/><circle cx="12" cy="12" r="4"/></svg>`,
    iconSize: [zoneLargeur, zoneHauteur],
    iconAnchor: [zoneLargeur / 2, zoneHauteur],
  });
}

/** Le réticule du spot choisi (US 299) : 48 px, tracé en `--lr-primaire` par src/theme/carte.scss. */
const RETICULE =
  '<svg class="reticule" width="48" height="48" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="18"/><path d="M24 2v8M24 38v8M2 24h8M38 24h8"/><circle class="centre" cx="24" cy="24" r="6"/></svg>';

/**
 * Un spot sur la carte (US 299) : une zone tactile de 48 px (un point de 16 px, ou le réticule pour le spot choisi) suivie du nom.
 * Les couleurs viennent des tokens (voir src/theme/carte.scss). Le nom est posé en texte, jamais en HTML : il vient de l'utilisateur.
 */
export function iconeSpot(nom: string, choisi: boolean, enAttente: boolean): L.DivIcon {
  const contenu = document.createElement('span');
  contenu.className = 'spot-carte';
  contenu.innerHTML = `<span class="zone">${choisi ? RETICULE : `<span class="point${enAttente ? ' attente' : ''}"></span>`}</span><span class="nom"></span>`;
  const libelle = contenu.querySelector('.nom');
  if (libelle) libelle.textContent = nom;
  // Sans `iconSize`, la taille vient du contenu ; l'ancre est le centre de la zone de 48 px (la coordonnée du spot).
  return L.divIcon({ className: 'marqueur-carte', html: contenu, iconSize: undefined, iconAnchor: [24, 24] });
}
