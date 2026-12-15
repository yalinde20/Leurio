/*
 * US 68 : l'export contient aussi les prises (PLAN §7, §11 : « l'export contient les prises »).
 * Chaque prise y figure avec son identifiant et tous ses champs, après `spots` ; sans lecture des prises par la source, pas de clé `prises`.
 */
import { TestBed } from '@angular/core/testing';
import { ENREGISTREMENT_FICHIER, ExportService, SOURCE_EXPORT, type DonneesExport } from './export.service';

const PRISES = [
  {
    id: 'p1',
    data: {
      espece: 'SAN', tailleCm: 52, lureId: 'l1', typeId: 'shad', photoUrl: 'https://exemple.test/p.jpg', date: 1761730300000, lieu: 'Pont de Cé',
      lat: 47.43, lng: -0.52, conditions: null, createdAt: 1761730300000,
    },
  },
];

function installer(donnees: DonneesExport) {
  const enregistres: string[] = [];
  TestBed.configureTestingModule({
    providers: [
      { provide: SOURCE_EXPORT, useValue: { lire: async () => donnees } },
      { provide: ENREGISTREMENT_FICHIER, useValue: { enregistrer: async (_nom: string, contenu: string) => void enregistres.push(contenu) } },
    ],
  });
  return { service: TestBed.inject(ExportService), enregistres };
}

describe('ExportService : prises (US 68)', () => {
  it("given des prises, when j'exporte, then le fichier les contient avec leur identifiant et tous leurs champs", async () => {
    const { service, enregistres } = installer({ uid: 'u1', profil: {}, tackleBox: [], spots: [], prises: PRISES });

    await service.exporter();

    expect(JSON.parse(enregistres[0]).prises).toEqual(PRISES.map((d) => ({ id: d.id, ...d.data })));
  });

  it("given aucune prise, when j'exporte, then le fichier a une liste `prises` vide", async () => {
    const { service, enregistres } = installer({ uid: 'u1', profil: {}, tackleBox: [], spots: [], prises: [] });

    await service.exporter();

    expect(JSON.parse(enregistres[0]).prises).toEqual([]);
  });
});
