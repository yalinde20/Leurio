/*
 * US 71 : MoteurService.conseiller passe par PoidsPubliesService (poids publiés valides, sinon cache, sinon embarqué).
 */
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { CatalogService } from './catalog.service';
import { MoteurService } from './moteur.service';
import { STOCKAGE_POIDS } from './poids-publies.service';
import { Conditions } from '../engine/conditions';
import { conseiller } from '../engine/scorer';
import { etatReglementaire } from '../regulation/calendar';
import species from '../../../assets/data/species.json';
import lureTypes from '../../../assets/data/lure-types.json';
import techniques from '../../../assets/data/techniques.json';
import couleurs from '../../../assets/data/couleurs.json';
import poids from '../../../assets/data/engine-weights.json';

const CONDITIONS: Conditions = {
  tempEau: 11.5,
  sourceTempEau: 'capteur',
  debitTendance: 'normal',
  pressionTendance48h: -8,
  nuages: 80,
  vent: 12,
  moment: 'jour',
  saison: 'automne',
  categorie: null,
  departement: '49',
  niveau: 'debutant',
};
const MOMENT = new Date('2026-11-09T12:00:00Z');
const CONTENU = { especes: species as never, typesLeurres: lureTypes as never, animations: techniques as never, couleurs: couleurs as never };

function service() {
  const donnees = { valeur: null as string | null };
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: STOCKAGE_POIDS, useValue: { lire: () => donnees.valeur, ecrire: (v: string) => (donnees.valeur = v) } },
      {
        provide: CatalogService,
        useValue: {
          especes: async () => species,
          typesDeLeurres: async () => lureTypes,
          animations: async () => techniques,
          couleurs: async () => couleurs,
          poidsMoteur: async () => poids,
        },
      },
    ],
  });
  return { moteur: TestBed.inject(MoteurService), http: TestBed.inject(HttpTestingController) };
}


describe('MoteurService et poids publiés (US 71)', () => {
  it('critère 4 : given la publication en erreur, when on demande le conseil, then les 3 conseils sont rendus avec les poids embarqués', async () => {
    const { moteur, http } = service();
    const p = moteur.conseiller(CONDITIONS, MOMENT);
    await vi.waitFor(() => http.expectOne('poids-publies.json').error(new ProgressEvent('error'), { status: 0 }));
    const { conseils } = await p;
    expect(conseils).toHaveLength(3);
    expect(conseils).toEqual(conseiller(CONDITIONS, CONTENU, poids as never, etatReglementaire(null, MOMENT)).conseils);
  });

  it('critère 3 : given un poids publié valide, when on demande le conseil, then le calcul utilise le poids publié', async () => {
    const { moteur, http } = service();
    const publie = { ...poids, temperature: 5.5, saison: 1.2 };
    const p = moteur.conseiller(CONDITIONS, MOMENT);
    await vi.waitFor(() => http.expectOne('poids-publies.json').flush(publie));
    const resultat = await p;
    expect(resultat).toEqual(conseiller(CONDITIONS, CONTENU, publie as never, etatReglementaire(null, MOMENT)));
    expect(resultat).not.toEqual(conseiller(CONDITIONS, CONTENU, poids as never, etatReglementaire(null, MOMENT)));
  });

  it('critère 5 : given un poids publié hors bornes, when on demande le conseil, then il est ignoré et les poids embarqués servent', async () => {
    const { moteur, http } = service();
    const p = moteur.conseiller(CONDITIONS, MOMENT);
    await vi.waitFor(() => http.expectOne('poids-publies.json').flush({ ...poids, temperature: 50 }));
    expect(await p).toEqual(conseiller(CONDITIONS, CONTENU, poids as never, etatReglementaire(null, MOMENT)));
  });
});
