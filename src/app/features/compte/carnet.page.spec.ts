/*
 * US 69 (US 332) : le carnet de prises. Maquette validée : docs/maquettes/us-332-carnet-de-prises.html (écrans A à H).
 *
 * CONTRAT DE L'ÉCRAN :
 *  - Compte : une section `h2` « Ma pêche » AVANT « Réglages », avec une `.ligne` « Carnet de prises » (et « 2 prises », « 1 prise » ou
 *    « Aucune prise » dessous) qui mène à `/compte/carnet`. « Exporter mes données » : « Profil, boîte, spots et prises dans un fichier » ;
 *    « Supprimer mon compte » : « Compte, boîte, spots, prises et photos ».
 *  - `/compte/carnet` : titre « Carnet de prises » ; une carte par prise, la plus récente d'abord, qui dit « Espèce · taille cm »,
 *    le leurre (nom du type) ou « Leurre non indiqué », le lieu, « Eau 11,5 °C · 1 018 hPa · … · vent 12 km/h » ou « Conditions inconnues »,
 *    et « En attente de synchronisation » si la prise n'est pas confirmée.
 *  - Vide : « Pas encore de prise », « Note ta première prise depuis l'écran Conseil, en un geste. » et un lien « Aller au Conseil » vers /conseil.
 *  - Toucher une carte ouvre un `[role="dialog"]` d'`aria-label` « Modifier la prise » (radiogroup « Espèce », input « Taille (cm) », select « Leurre »),
 *    prérempli, avec « Enregistrer les changements » (appelle PrisesService.modifier) et « Supprimer la prise ».
 *  - « Supprimer la prise » ouvre un `[role="alertdialog"]` « Supprimer cette prise ? » avec « Supprimer » et « Garder ».
 *  - Chargement : « Chargement du carnet… » tant que le premier instantané n'est pas arrivé ; erreur de lecture : `[role="alert"]`
 *    « Impossible de charger ton carnet. » et « Réessayer ».
 * Doubles : SOURCE_PRISES, SOURCE_PHOTO, SOURCE_TACKLE_BOX, CatalogService ; aucun accès réseau.
 */
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AstroService } from '../../core/data/astro.service';
import { CatalogService } from '../../core/data/catalog.service';
import { ConditionsService } from '../../core/data/conditions.service';
import { MoteurService } from '../../core/data/moteur.service';
import { PositionService } from '../../core/data/position.service';
import { SOURCE_PHOTO } from '../../core/data/photo-leurre';
import { DocumentPrise, SOURCE_PRISES } from '../../core/data/prises.service';
import { SOURCE_TACKLE_BOX } from '../../core/data/tackle-box.service';
import { compact, ouvrirCompte, trouver } from './compte-informations.doubles';

afterEach(() => {
  TestBed.resetTestingModule();
  localStorage.clear();
});
beforeEach(() => localStorage.setItem('leurio.onboarding', JSON.stringify({ niveau: 'debutant', especesFavorites: [] })));

const COND = { tempEau: 11.5, sourceTempEau: 'capteur', pression: 1018, nuages: 80, vent: 12, lune: 'Premier croissant' };
const prise = (id: string, createdAt: number, extra: Record<string, unknown> = {}, enAttente = false): DocumentPrise => ({
  id,
  enAttente,
  data: { espece: 'Sandre', tailleCm: 52, date: createdAt, lieu: 'Pont de Cé', lat: 47.4, lng: -0.5, conditions: COND, createdAt, ...extra },
});
const ANCIENNE = prise('p1', Date.parse('2026-11-02T18:40:00Z'), { espece: 'Black-bass', tailleCm: 38, lieu: 'Lac de Maine', conditions: null });
const RECENTE = prise('p2', Date.parse('2026-12-17T07:30:00Z'), { lureId: 'l1', typeId: 'shad' });
const ESPECES = [
  { code: 'BRO', nom: 'Brochet' },
  { code: 'SAN', nom: 'Sandre' },
];

interface Options {
  docs?: DocumentPrise[];
  erreurLecture?: boolean;
  jamaisCharge?: boolean;
}

async function ouvrir({ docs = [ANCIENNE, RECENTE], erreurLecture = false, jamaisCharge = false }: Options = {}) {
  let courants = [...docs];
  let rappel: ((d: DocumentPrise[]) => void) | null = null;
  const modifications: { id: string; data: Record<string, unknown> }[] = [];
  const suppressions: string[] = [];
  const photosSupprimees: string[] = [];
  const source = {
    uid: async () => 'uid-test-123',
    ecouter: (_u: string, ok: (d: DocumentPrise[]) => void, ko: (e: unknown) => void) => {
      rappel = ok;
      if (erreurLecture) ko(new Error('refusé'));
      else if (!jamaisCharge) ok([...courants]);
      return () => undefined;
    },
    ajouter: async () => undefined,
    envoyerPhoto: async () => 'https://stockage.test/x.jpg',
    modifier: async (_u: string, id: string, data: Record<string, unknown>) => {
      modifications.push({ id, data });
      courants = courants.map((d) => (d.id === id ? { ...d, data: { ...(d.data as object), ...data } } : d));
      rappel?.([...courants]);
    },
    supprimer: async (_u: string, id: string) => {
      suppressions.push(id);
      courants = courants.filter((d) => d.id !== id);
      rappel?.([...courants]);
    },
    supprimerPhoto: async (url: string) => void photosSupprimees.push(url),
  };
  const ouverture = await ouvrirCompte({
    providers: [
      { provide: SOURCE_PRISES, useValue: source },
      { provide: SOURCE_PHOTO, useValue: { choisir: async () => null, enLigne: () => true } },
      { provide: SOURCE_TACKLE_BOX, useValue: { uid: async () => 'uid-test-123', ecouter: (_u: string, ok: (d: unknown[]) => void) => (ok([{ id: 'l1', enAttente: false, data: { typeId: 'shad', tailleCm: 10, poidsG: 14, couleur: 'gardon', createdAt: 1 } }]), () => undefined) } },
      // L'écran Conseil (cible de « Aller au Conseil », ou de la redirection tant que /compte/carnet n'existe pas) : doubles sans réseau.
      { provide: PositionService, useValue: { positionGps: async () => ({ disponible: false }) } },
      { provide: ConditionsService, useValue: { releve: async () => ({ conditions: null, pressionHpa: null, moinsPrecis: true }) } },
      { provide: AstroService, useValue: { soleil: () => ({ lever: new Date(0), coucher: new Date(0) }), lune: () => ({ phase: 'Nouvelle lune', fractionEclairee: 0 }) } },
      { provide: MoteurService, useValue: { conseiller: async () => ({ conseils: [], explications: [] }) } },
      { provide: CatalogService, useValue: { typesDeLeurres: async () => [{ id: 'shad', nom: 'Shad' }], especes: async () => ESPECES, couleurs: async () => [], animations: async () => [] } },
    ],
  });
  const aller = async (url: string) => {
    await TestBed.inject(Router).navigateByUrl(url);
    await ouverture.stabiliser();
  };
  return { ...ouverture, aller, modifications, suppressions, photosSupprimees };
}

const texte = (page: HTMLElement) => compact(page.textContent);
const bouton = (racine: ParentNode, libelle: string) =>
  Array.from(racine.querySelectorAll<HTMLElement>('button, ion-button, a')).find((b) => compact(b.textContent) === compact(libelle) || compact(b.textContent).startsWith(compact(libelle)));
const dialogue = (page: HTMLElement) => Array.from(page.querySelectorAll<HTMLElement>('[role="dialog"]')).find((d) => compact(d.getAttribute('aria-label')) === compact('Modifier la prise'));

describe('US 69 : Compte, entrée « Ma pêche > Carnet de prises » (écran A)', () => {
  it('given le Compte, when je le regarde, then une section « Ma pêche » avant « Réglages » propose « Carnet de prises » avec le nombre de prises et mène au carnet', async () => {
    const { page, stabiliser } = await ouvrir();
    const titres = Array.from(page.querySelectorAll('h2')).map((h) => compact(h.textContent));
    expect(titres[0]).toBe(compact('Ma pêche'));
    expect(titres.indexOf(compact('Ma pêche'))).toBeLessThan(titres.indexOf(compact('Réglages')));
    const ligne = Array.from(page.querySelectorAll<HTMLElement>('.ligne')).find((l) => compact(l.textContent).startsWith(compact('Carnet de prises')));
    expect(ligne, 'ligne « Carnet de prises »').toBeTruthy();
    await stabiliser();
    expect(compact(ligne!.textContent)).toContain(compact('2 prises'));

    ligne!.click();
    await stabiliser();
    expect(TestBed.inject(Router).url).toBe('/compte/carnet');
  });

  it('given le Compte, when je lis les lignes de données, then l’export et la suppression citent les prises', async () => {
    const { page } = await ouvrir();
    expect(texte(page)).toContain(compact('Profil, boîte, spots et prises dans un fichier'));
    expect(texte(page)).toContain(compact('Compte, boîte, spots, prises et photos'));
  });
});

describe('US 69 : critère 1 (carnet rempli, écran B)', () => {
  it('given plusieurs prises, when j’ouvre le carnet, then elles sont listées de la plus récente à la plus ancienne avec espèce, taille, leurre et conditions', async () => {
    const { page, aller } = await ouvrir();
    await aller('/compte/carnet');

    const t = texte(page);
    expect(t).toContain(compact('Carnet de prises'));
    const recente = t.indexOf(compact('Sandre · 52 cm'));
    const ancienne = t.indexOf(compact('Black-bass · 38 cm'));
    expect(recente, 'prise récente').toBeGreaterThanOrEqual(0);
    expect(ancienne, 'prise ancienne').toBeGreaterThan(recente);
    expect(t).toContain(compact('Shad 10 cm gardon'));
    expect(t).toContain(compact('Pont de Cé'));
    expect(t).toContain(compact('Eau 11,5 °C'));
    expect(t).toContain(compact('1 018 hPa'));
    expect(t).toContain(compact('vent 12 km/h'));
    expect(t).toContain(compact('Leurre non indiqué'));
    expect(t).toContain(compact('Conditions inconnues'));
  });

  it('given une prise écrite hors ligne, when j’ouvre le carnet, then elle porte « En attente de synchronisation »', async () => {
    const { page, aller } = await ouvrir({ docs: [prise('p3', 300, {}, true)] });
    await aller('/compte/carnet');

    expect(texte(page)).toContain(compact('En attente de synchronisation'));
  });

  it('given le premier instantané pas encore arrivé, when j’ouvre le carnet, then « Chargement du carnet… » s’affiche', async () => {
    const { page, aller } = await ouvrir({ jamaisCharge: true });
    await aller('/compte/carnet');

    expect(texte(page)).toContain(compact('Chargement du carnet…'));
  });

  it('given une lecture impossible, when j’ouvre le carnet, then « Impossible de charger ton carnet. » s’affiche avec « Réessayer »', async () => {
    const { page, aller } = await ouvrir({ erreurLecture: true });
    await aller('/compte/carnet');

    expect(compact(page.querySelector('[role="alert"]')?.textContent)).toContain(compact('Impossible de charger ton carnet.'));
    expect(bouton(page, 'Réessayer')).toBeTruthy();
  });
});

describe('US 69 : critère 2 (carnet vide, écran C)', () => {
  it('given aucune prise, when j’ouvre le carnet, then l’état vide invite à noter la première avec « Aller au Conseil »', async () => {
    const { page, aller, stabiliser } = await ouvrir({ docs: [] });
    await aller('/compte/carnet');

    expect(texte(page)).toContain(compact('Aucune prise'));
    expect(texte(page)).toContain(compact('Pas encore de prise'));
    expect(texte(page)).toContain(compact('Note ta première prise depuis l’écran Conseil, en un geste.'));
    const aller_ = bouton(page, 'Aller au Conseil');
    expect(aller_, 'bouton « Aller au Conseil »').toBeTruthy();
    aller_!.click();
    await stabiliser();
    expect(TestBed.inject(Router).url).toContain('/conseil');
  });
});

describe('US 69 : critère 3 (modifier et supprimer, écrans D et E)', () => {
  it('given une prise, when je la touche, then « Modifier la prise » s’ouvre, remplie', async () => {
    const { page, aller, stabiliser } = await ouvrir();
    await aller('/compte/carnet');

    trouver(page, 'Sandre · 52 cm')!.click();
    await stabiliser();

    const d = dialogue(page);
    expect(d, 'dialogue « Modifier la prise »').toBeTruthy();
    const radio = Array.from(d!.querySelectorAll<HTMLElement>('[role="radio"]')).find((r) => r.getAttribute('aria-checked') === 'true');
    expect(compact(radio?.textContent)).toBe(compact('Sandre'));
    expect(Array.from(d!.querySelectorAll('input')).some((i) => i.value === '52')).toBe(true);
    expect(compact(d!.textContent)).toContain(compact('Enregistrer les changements'));
    expect(compact(d!.textContent)).toContain(compact('Supprimer la prise'));
  });

  it('given une prise ouverte, when je change l’espèce et la taille puis j’enregistre, then le carnet est mis à jour sans toucher à la date, au lieu ni aux conditions', async () => {
    const { page, aller, stabiliser, modifications } = await ouvrir();
    await aller('/compte/carnet');
    trouver(page, 'Sandre · 52 cm')!.click();
    await stabiliser();
    const d = dialogue(page)!;

    Array.from(d.querySelectorAll<HTMLElement>('[role="radio"]')).find((r) => compact(r.textContent) === compact('Brochet'))!.click();
    const taille = Array.from(d.querySelectorAll('input')).find((i) => i.value === '52')!;
    taille.value = '71';
    taille.dispatchEvent(new Event('input', { bubbles: true }));
    await stabiliser();
    bouton(d, 'Enregistrer les changements')!.click();
    await stabiliser();

    expect(modifications).toHaveLength(1);
    expect(modifications[0].id).toBe('p2');
    expect(modifications[0].data).toMatchObject({ espece: 'Brochet', tailleCm: 71 });
    for (const interdit of ['date', 'lieu', 'conditions']) expect(modifications[0].data).not.toHaveProperty(interdit);
    expect(dialogue(page)).toBeFalsy();
    expect(texte(page)).toContain(compact('Brochet · 71 cm'));
    expect(texte(page)).not.toContain(compact('Sandre · 52 cm'));
  });

  it('given une prise ouverte, when je touche « Supprimer la prise », then une confirmation demande avant de supprimer et « Garder » ne supprime rien', async () => {
    const { page, aller, stabiliser, suppressions } = await ouvrir();
    await aller('/compte/carnet');
    trouver(page, 'Sandre · 52 cm')!.click();
    await stabiliser();

    bouton(dialogue(page)!, 'Supprimer la prise')!.click();
    await stabiliser();

    const confirmation = page.ownerDocument.querySelector('[role="alertdialog"]') as HTMLElement;
    expect(compact(confirmation?.textContent)).toContain(compact('Supprimer cette prise ?'));
    expect(suppressions).toEqual([]);
    bouton(confirmation, 'Garder')!.click();
    await stabiliser();
    expect(suppressions).toEqual([]);
    expect(texte(page)).toContain(compact('Sandre · 52 cm'));
  });

  it('given la confirmation, when je touche « Supprimer », then la prise et sa photo sont supprimées et le carnet est mis à jour', async () => {
    const photo = 'https://stockage.test/users/uid-test-123/prises/p2.jpg';
    const { page, aller, stabiliser, suppressions, photosSupprimees } = await ouvrir({ docs: [ANCIENNE, prise('p2', Date.parse('2026-12-17T07:30:00Z'), { photoUrl: photo })] });
    await aller('/compte/carnet');
    trouver(page, 'Sandre · 52 cm')!.click();
    await stabiliser();
    bouton(dialogue(page)!, 'Supprimer la prise')!.click();
    await stabiliser();

    bouton(page.ownerDocument.querySelector('[role="alertdialog"]') as HTMLElement, 'Supprimer')!.click();
    await stabiliser();

    expect(suppressions).toEqual(['p2']);
    expect(photosSupprimees).toEqual([photo]);
    expect(texte(page)).not.toContain(compact('Sandre · 52 cm'));
    expect(texte(page)).toContain(compact('Black-bass · 38 cm'));
  });
});
