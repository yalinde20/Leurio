/*
 * US 300 : Compte et paramètres dans le nouveau style. Maquette validée : docs/maquettes/us-300-compte-et-parametres.html (états A à E).
 * Restyle des US 91 à 98 : aucun comportement ne change.
 *
 * Contrat du DOM (dans `ion-content` de l'écran Compte, hors natif) :
 *  - carte du haut : `section.carte` avec le titre « Compte anonyme » (ou « Connecté avec … »), la phrase d'aide et UN bouton « Se connecter » ;
 *    les trois choix « Continuer avec Apple », « … Google », « … l’e-mail » n'apparaissent qu'après avoir touché « Se connecter ».
 *  - sections : un `h2` par section (« Ma pêche » (US 69), « Réglages », « Informations », « Mes données »), puis ses lignes.
 *  - ligne : un `a` ou un `button` de classe `ligne` (le « .liste » est son conteneur) ; la ligne de danger porte aussi la classe `danger`
 *    et sa couleur calculée est `var(--lr-danger)` ; `min-height` calculé d'au moins 48px (maquette : 56px).
 *  - « Carte de pêche » : `a.ligne` href https://www.cartedepeche.fr, target _blank, rel noopener, avec « cartedepeche.fr » et « ↗ ».
 *  - page Confidentialité (`/compte/confidentialite`) : en haut, avant le premier `h2` du texte, les deux interrupteurs de consentement
 *    (« Mesure d’audience (Analytics) », « Lecteurs vidéo tiers ») puis le lien `a` https://leurio.app/confidentialite (target _blank, rel noopener).
 */
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { SOURCE_PROFIL } from '../../core/data/profil.service';
import { SOURCE_SPOTS } from '../../core/data/spots.service';
import { SOURCE_TACKLE_BOX } from '../../core/data/tackle-box.service';
import { compact, lien, ouvrirCompte, toucher, trouver } from './compte-informations.doubles';

beforeEach(() => localStorage.setItem('leurio.onboarding', JSON.stringify({ niveau: 'debutant', especesFavorites: [] })));
afterEach(() => {
  Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  TestBed.resetTestingModule();
  localStorage.clear();
});

const doublesDonnees = [
  { provide: SOURCE_PROFIL, useValue: { lireConsentements: async () => ({ analytics: false, video: false }), mettreAJour: async () => undefined } },
  { provide: SOURCE_TACKLE_BOX, useValue: { uid: async () => null, ecouter: () => () => undefined } },
  { provide: SOURCE_SPOTS, useValue: { uid: async () => null, documents: async () => [] } },
];

const contenu = (page: HTMLElement) => page.querySelector('ion-content') as HTMLElement;
const lignes = (racine: ParentNode) => Array.from(racine.querySelectorAll<HTMLElement>('a.ligne, button.ligne'));
const ligneDe = (racine: ParentNode, libelle: string) => lignes(racine).find((l) => compact(l.textContent).startsWith(compact(libelle)));

describe('US 300 : Compte, critère 1 (en-tête du compte anonyme)', () => {
  it('given un compte anonyme, when on ouvre Compte depuis l’avatar, then le haut de l’écran dit « Compte anonyme » et propose « Se connecter »', async () => {
    const { page } = await ouvrirCompte({ compteLie: null });
    const carte = contenu(page).querySelector('section.carte') as HTMLElement;

    expect(carte, 'carte du compte (section.carte)').toBeTruthy();
    expect(compact(carte.textContent)).toContain(compact('Compte anonyme'));
    expect(compact(carte.textContent)).toContain(compact('Lie-le à Google, à Apple ou à ton e-mail pour garder ta boîte et tes spots si tu changes de téléphone.'));
    const bouton = Array.from(carte.querySelectorAll('button')).filter((b) => compact(b.textContent) === compact('Se connecter'));
    expect(bouton).toHaveLength(1);
    // La carte est tout en haut : avant la première section.
    const premiereSection = contenu(page).querySelector('h2') as HTMLElement;
    expect(carte.compareDocumentPosition(premiereSection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('given un compte anonyme, when on touche « Se connecter », then les trois choix Apple, Google et e-mail se déplient (et ne sont pas visibles avant)', async () => {
    const { page, stabiliser } = await ouvrirCompte({ compteLie: null });
    const carte = () => contenu(page).querySelector('section.carte') as HTMLElement;

    expect(carte(), 'carte du compte (section.carte)').toBeTruthy();
    for (const choix of ['Continuer avec Apple', 'Continuer avec Google', 'Continuer avec l’e-mail']) {
      expect(compact(carte().textContent), `${choix} avant`).not.toContain(compact(choix));
    }
    const bouton = Array.from(carte().querySelectorAll('button')).find((b) => compact(b.textContent) === compact('Se connecter'));
    expect(bouton, 'bouton « Se connecter »').toBeTruthy();
    bouton!.click();
    await stabiliser();

    for (const choix of ['Continuer avec Apple', 'Continuer avec Google', 'Continuer avec l’e-mail']) {
      expect(compact(carte().textContent), `${choix} après`).toContain(compact(choix));
    }
  });
});

describe('US 300 : Compte, critère 2 (sections et lignes dans l’ordre)', () => {
  it('given l’écran Compte, when on le parcourt, then il montre dans cet ordre « Réglages » (Préférences, Thème), « Informations » (À propos et sources, Confidentialité et consentements, Carte de pêche) et « Mes données » (Exporter mes données, Supprimer mon compte)', async () => {
    const { page } = await ouvrirCompte();
    const parcours = Array.from(contenu(page).querySelectorAll<HTMLElement>('h2, .ligne')).map((e) =>
      e.tagName === 'H2' ? `# ${compact(e.textContent)}` : compact(e.textContent),
    );
    const attendu = [
      ['# Ma pêche', 'Carnet de prises'], // US 69
      ['# Réglages', 'Préférences', 'Thème'],
      ['# Informations', 'À propos et sources', 'Confidentialité et consentements', 'Carte de pêche'],
      ['# Mes données', 'Exporter mes données', 'Supprimer mon compte'],
    ].flat();

    expect(parcours).toHaveLength(attendu.length);
    attendu.forEach((libelle, i) => {
      const cible = libelle.startsWith('# ') ? `# ${compact(libelle.slice(2))}` : compact(libelle);
      if (libelle.startsWith('# ')) expect(parcours[i], `titre n°${i}`).toBe(cible);
      else expect(parcours[i].startsWith(cible), `ligne n°${i} « ${libelle} » (vu : ${parcours[i]})`).toBe(true);
    });
  });

  it('given l’écran Compte, when on le parcourt, then il n’y a plus de ligne « Consentements » séparée, de groupe « Réglementation », de « Ton compte » ni de ligne « Politique de confidentialité »', async () => {
    const { page } = await ouvrirCompte();
    const titres = Array.from(contenu(page).querySelectorAll('h2')).map((h) => compact(h.textContent));

    expect(titres).not.toContain(compact('Réglementation'));
    expect(titres).not.toContain(compact('Ton compte'));
    expect(ligneDe(contenu(page), 'Consentements'), 'ligne « Consentements » seule').toBeUndefined();
    expect(ligneDe(contenu(page), 'Confidentialité et consentements'), 'ligne « Confidentialité et consentements »').toBeTruthy();
    expect(compact(contenu(page).textContent)).not.toContain(compact('Politique de confidentialité'));
    expect(lien(contenu(page), 'leurio.app')).toBeUndefined();
  });

  it('given l’écran Compte, when on regarde « Thème », then sa valeur est affichée à droite (« Suivre le téléphone » par défaut)', async () => {
    const { page } = await ouvrirCompte();
    const theme = ligneDe(contenu(page), 'Thème');

    expect(theme, 'ligne « Thème » (.ligne)').toBeTruthy();
    expect(compact(theme!.textContent)).toContain(compact('Suivre le téléphone'));
  });

  it('given la page Confidentialité, when on l’ouvre depuis Compte, then les consentements et le lien « leurio.app » sont en haut, avant le texte', async () => {
    const { page, stabiliser } = await ouvrirCompte({ providers: doublesDonnees });
    await toucher(page, 'Confidentialité et consentements', stabiliser);

    expect(TestBed.inject(Router).url).toBe('/compte/confidentialite');
    expect(compact(page.querySelector('ion-toolbar ion-title')?.textContent)).toBe('Confidentialité');
    const texte = contenu(page);
    const premierTitre = texte.querySelector('h2') as HTMLElement;
    expect(premierTitre, 'texte de confidentialité').toBeTruthy();
    const avant = (el: Element | null | undefined) => !!el && !!(el.compareDocumentPosition(premierTitre) & Node.DOCUMENT_POSITION_FOLLOWING);

    const interrupteurs = Array.from(texte.querySelectorAll<HTMLElement>('ion-toggle, [role="switch"], input[type="checkbox"]'));
    for (const nom of ['Mesure d’audience (Analytics)', 'Lecteurs vidéo tiers']) {
      const el = interrupteurs.find((i) => compact(i.getAttribute('aria-label')).includes(compact(nom)));
      expect(el, `interrupteur « ${nom} »`).toBeTruthy();
      expect(avant(el), `« ${nom} » avant le texte`).toBe(true);
    }
    const politique = lien(texte, 'leurio.app');
    expect(politique, 'lien « leurio.app »').toBeTruthy();
    expect(politique!.getAttribute('href')).toMatch(/^https:\/\/leurio\.app\/confidentialite\/?$/);
    expect(politique!.getAttribute('target')).toBe('_blank');
    expect(politique!.getAttribute('rel')).toContain('noopener');
    expect(avant(politique), 'lien avant le texte').toBe(true);
  });

  it('given la page Confidentialité et pas de réseau, when on touche « leurio.app », then la navigation est empêchée et « Pas de réseau : la politique est sur leurio.app/confidentialite » s’affiche', async () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    const { page, stabiliser } = await ouvrirCompte({ providers: doublesDonnees });
    await toucher(page, 'Confidentialité et consentements', stabiliser);

    const politique = lien(contenu(page), 'leurio.app');
    expect(politique, 'lien « leurio.app »').toBeTruthy();
    const clic = new MouseEvent('click', { bubbles: true, cancelable: true });
    politique!.dispatchEvent(clic);
    await stabiliser();

    expect(clic.defaultPrevented).toBe(true);
    expect(compact(contenu(page).textContent)).toContain(compact('Pas de réseau : la politique est sur leurio.app/confidentialite'));
  });
});

describe('US 300 : Compte, critère 3 (« Supprimer mon compte » en couleur de danger)', () => {
  it('given l’écran Compte, when on regarde « Supprimer mon compte », then la ligne est dans la couleur de danger du thème (--lr-danger)', async () => {
    const { page } = await ouvrirCompte();
    const ligne = ligneDe(contenu(page), 'Supprimer mon compte');

    expect(ligne, 'ligne « Supprimer mon compte » (.ligne)').toBeTruthy();
    expect(ligne!.classList.contains('danger')).toBe(true);
    expect(getComputedStyle(ligne!).color).toContain('--lr-danger');
    // Les autres lignes ne le sont pas.
    const autre = ligneDe(contenu(page), 'Exporter mes données');
    expect(autre, 'ligne « Exporter mes données »').toBeTruthy();
    expect(getComputedStyle(autre!).color).not.toContain('--lr-danger');
  });
});

describe('US 300 : Compte, critère 4 (« Carte de pêche »)', () => {
  it('given l’écran Compte, when on touche « Carte de pêche », then le site https://www.cartedepeche.fr s’ouvre dans un nouvel onglet (lien externe ↗ sans routeur)', async () => {
    const { page } = await ouvrirCompte();
    const ligne = ligneDe(contenu(page), 'Carte de pêche') as HTMLAnchorElement | undefined;

    expect(ligne, 'ligne « Carte de pêche » (a.ligne)').toBeTruthy();
    expect(ligne!.tagName).toBe('A');
    expect(ligne!.getAttribute('href')).toMatch(/^https:\/\/www\.cartedepeche\.fr\/?$/);
    expect(ligne!.target).toBe('_blank');
    expect(ligne!.rel).toContain('noopener');
    expect(ligne!.hasAttribute('routerlink')).toBe(false);
    expect(compact(ligne!.textContent)).toContain(compact('cartedepeche.fr'));
    expect(compact(ligne!.textContent)).toContain('↗');
    expect(trouver(ligne!, 'Achète ta carte sur le site officiel')).toBeTruthy();
  });
});

describe('US 300 : Compte, critère 5 (zones tactiles)', () => {
  it('given un téléphone de 390 px, when on mesure chaque ligne, then sa zone tactile fait au moins 48 px de haut (min-height calculé)', async () => {
    const { page } = await ouvrirCompte();
    const toutes = lignes(contenu(page));

    expect(toutes).toHaveLength(8); // 7 + « Carnet de prises » (US 69)
    for (const ligne of toutes) {
      const hauteur = parseFloat(getComputedStyle(ligne).minHeight);
      expect(hauteur, `${compact(ligne.textContent).slice(0, 30)} : min-height ${getComputedStyle(ligne).minHeight}`).toBeGreaterThanOrEqual(48);
    }
    // Le bouton « Se connecter » aussi.
    const connecter = Array.from(contenu(page).querySelectorAll('button')).find((b) => compact(b.textContent) === compact('Se connecter'));
    expect(connecter, 'bouton « Se connecter »').toBeTruthy();
    expect(parseFloat(getComputedStyle(connecter!).minHeight)).toBeGreaterThanOrEqual(48);
  });
});
