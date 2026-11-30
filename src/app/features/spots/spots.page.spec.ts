import { TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { Geolocalisation, GEOLOCALISATION } from '../../core/data/position.service';
import { SOURCE_SPOTS } from '../../core/data/spots.service';
import { TemperatureEauService } from '../../core/data/temperature-eau.service';
import { SpotsPage } from './spots.page';

describe('SpotsPage', () => {
  it('affiche son titre « Mes spots » (US 299)', async () => {
    const geolocalisation: Geolocalisation = {
      checkPermissions: async () => ({ location: 'denied' }),
      getCurrentPosition: async () => {
        throw Object.assign(new Error('refusée'), { code: 1 });
      },
    };
    await TestBed.configureTestingModule({
      imports: [SpotsPage],
      providers: [
        provideIonicAngular(),
        { provide: TemperatureEauService, useValue: { temperatureEauProche: async () => ({ statut: "température de l'eau inconnue" }) } },
        { provide: GEOLOCALISATION, useValue: geolocalisation },
        { provide: SOURCE_SPOTS, useValue: { uid: async () => 'A', documents: async () => [] } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(SpotsPage);
    await fixture.whenStable();

    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('ion-toolbar h1')?.textContent?.trim()).toBe('Mes spots');
  });
});
