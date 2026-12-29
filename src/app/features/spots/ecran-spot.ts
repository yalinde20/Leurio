import { Location } from '@angular/common';
import { computed, DestroyRef, Directive, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, ParamMap, Router } from '@angular/router';
import { filter, take } from 'rxjs';
import { AstroService } from '../../core/data/astro.service';
import { CatalogService } from '../../core/data/catalog.service';
import type { Espece, ReglagesMomentIdeal } from '../../core/data/catalog.types';
import { OnboardingStore } from '../../core/data/onboarding.store';
import { PoidsPubliesService } from '../../core/data/poids-publies.service';
import { PrevisionsSpot, PrevisionsSpotService } from '../../core/data/previsions-spot.service';
import { SpotEnregistre, SpotsService } from '../../core/data/spots.service';
import type { PoidsMoteur } from '../../core/engine/scorer';
import { ConseilChoixStore } from '../conseil/conseil-choix.store';

const HEURE_MS = 3_600_000;

/**
 * Ce que « Moment idéal » et « Prochains jours » ont en commun (US 125 et 126) : le spot de l'adresse, l'espèce choisie (gardée dans
 * le paramètre `espece`), les réglages et les prévisions, relues quand l'heure change ou que le réseau revient.
 */
@Directive({
  host: {
    class: 'ion-page',
    '(document:visibilitychange)': 'reprendre()',
    '(window:online)': 'reconnecter()',
    '(window:offline)': 'majConnexion()',
  },
})
export abstract class EcranSpot {
  private readonly spots = inject(SpotsService);
  private readonly catalogue = inject(CatalogService);
  private readonly poidsPublies = inject(PoidsPubliesService);
  private readonly previsions = inject(PrevisionsSpotService);
  private readonly conseilChoix = inject(ConseilChoixStore);
  private readonly onboarding = inject(OnboardingStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  protected readonly astro = inject(AstroService);

  /** `location.back()` est asynchrone : un second appui rapide reculerait de deux écrans. */
  private enRetour = false;
  protected readonly maintenant = signal(new Date());
  protected readonly spot = signal<SpotEnregistre | null>(null);
  protected readonly especes = signal<Espece[]>([]);
  protected readonly especesAbsentes = signal(false);
  /** L'espèce cochée ici : « Conseil » n'en est pas changé. `null` tant que le choix par défaut vaut. */
  private readonly code = signal<string | null>(null);
  /** Les réglages du calcul et les seuils du moteur ; `null` quand le contenu ne se charge pas. */
  protected readonly reglages = signal<{ reglages: ReglagesMomentIdeal; seuils: PoidsMoteur } | null | undefined>(undefined);
  /** `undefined` pendant la lecture, `null` quand il n'y a aucune prévision. */
  protected readonly donnees = signal<PrevisionsSpot | null | undefined>(undefined);
  protected readonly urlFederation = signal<string | undefined>(undefined);
  protected readonly horsLigne = signal(navigator.onLine === false);
  /** Le jour de l'adresse (`/spots/:id/jours/:jour`), tel qu'il est écrit ; `null` sans lui. */
  protected readonly jourDemande = signal<string | null>(null);

  /** Numéro de la dernière lecture des prévisions : la réponse d'une lecture plus ancienne est ignorée. */
  private lecture = 0;
  /** L'heure pleine de la dernière lecture : au-delà, les prévisions sont relues. */
  private heureLue = 0;
  private detruit = false;

  protected readonly espece = computed<Espece | null>(() => {
    const especes = this.especes();
    const trouver = (code: string | null | undefined) => especes.find((e) => e.code === code);
    const favorite = this.onboarding.lire()?.especesFavorites.map(trouver).find((e) => e !== undefined);
    return trouver(this.code()) ?? trouver(this.conseilChoix.espece()?.code) ?? favorite ?? especes[0] ?? null;
  });

  constructor() {
    const destruction = inject(DestroyRef);
    const minuteur = setInterval(() => this.passerLeTemps(), 60_000);
    destruction.onDestroy(() => {
      this.detruit = true;
      clearInterval(minuteur);
    });
    void this.chargerEspeces();
    void this.chargerReglages();
    // L'adresse change sans recréer l'écran : choix d'une puce, ou retour d'un écran qui a changé d'espèce.
    this.route.queryParamMap?.pipe(takeUntilDestroyed()).subscribe((parametres) => this.code.set(parametres.get('espece')));
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((parametres: ParamMap) => {
      this.jourDemande.set(parametres.get('jour'));
      void this.ouvrir(parametres.get('id'));
    });
  }

  /** L'adresse d'un écran du spot, avec l'espèce choisie. */
  protected adresse(suite: string): string {
    const code = this.code();
    return `/spots/${this.spot()?.id}/${suite}${code ? `?espece=${encodeURIComponent(code)}` : ''}`;
  }

  /** Un vrai lien, sans recharger la page. L'entrée d'historique retient l'écran d'où l'on vient. */
  protected suivre(evenement: Event, adresse: string): void {
    evenement.preventDefault();
    void this.router.navigateByUrl(adresse, { state: { parent: this.router.url } });
  }

  protected choisirEspece(code: string): void {
    this.code.set(code);
    const url = this.router.parseUrl(this.router.url);
    url.queryParams = { ...url.queryParams, espece: code };
    void this.router.navigateByUrl(url, { replaceUrl: true, state: { parent: this.parent() } });
  }

  /**
   * Le retour affiché à l'écran : on recule dans l'historique quand l'entrée précédente est l'écran voulu, pour que le geste retour
   * du système ne rouvre aucun écran quitté.
   */
  protected revenirA(adresse: string): void {
    const chemin = (url: string | undefined) => url?.split('?')[0];
    if (this.enRetour) return;
    if (chemin(this.parent()) !== chemin(adresse)) return this.remplacerPar(adresse);
    this.enRetour = true;
    // L'entrée retrouvée peut porter une autre espèce : elle prend celle d'ici.
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        take(1),
      )
      .subscribe(() => {
        this.enRetour = false;
        if (this.router.url !== adresse) this.remplacerPar(adresse);
      });
    this.location.back();
  }

  /** Sans entrée en plus dans l'historique. */
  protected remplacerPar(adresse: string): void {
    void this.router.navigateByUrl(adresse, { replaceUrl: true, state: { parent: this.parent() } });
  }

  private parent(): string | undefined {
    return (this.location.getState() as { parent?: string } | null)?.parent;
  }

  /** iOS suspend les minuteurs en arrière-plan : l'heure est relue au retour au premier plan. */
  protected reprendre(): void {
    if (document.visibilityState === 'visible') this.passerLeTemps();
  }

  protected majConnexion(): void {
    this.horsLigne.set(navigator.onLine === false);
  }

  /** Le réseau revient : les prévisions absentes ou reprises du téléphone sont relues. */
  protected reconnecter(): void {
    this.majConnexion();
    const donnees = this.donnees();
    if (!donnees || donnees.enCache) void this.lirePrevisions();
  }

  protected reessayer(): void {
    this.maintenant.set(new Date());
    this.donnees.set(undefined);
    if (this.reglages() === null) {
      this.reglages.set(undefined);
      void this.chargerReglages();
    }
    if (this.especesAbsentes()) void this.chargerEspeces();
    void this.lirePrevisions();
  }

  private passerLeTemps(): void {
    const maintenant = new Date();
    this.maintenant.set(maintenant);
    if (Math.floor(maintenant.getTime() / HEURE_MS) !== this.heureLue) void this.lirePrevisions();
  }

  /** Le spot de l'adresse, ou retour à « Mes spots » s'il n'existe pas. */
  private async ouvrir(id: string | null): Promise<void> {
    const numero = ++this.lecture;
    this.spot.set(null);
    this.donnees.set(undefined);
    let spot: SpotEnregistre | undefined;
    try {
      spot = (await this.spots.mesSpots()).find((s) => s.id === id);
    } catch {
      spot = undefined;
    }
    if (this.detruit || numero !== this.lecture) return;
    if (!spot) return this.remplacerPar('/spots');
    this.spot.set(spot);
    void this.chargerFederation(spot.departement);
    await this.lirePrevisions();
  }

  private async lirePrevisions(): Promise<void> {
    const spot = this.spot();
    if (!spot) return;
    const numero = ++this.lecture;
    const maintenant = new Date();
    this.heureLue = Math.floor(maintenant.getTime() / HEURE_MS);
    const lues = await this.previsions.lire({ latitude: spot.lat, longitude: spot.lng }, maintenant);
    if (this.detruit || numero !== this.lecture) return;
    this.maintenant.set(new Date());
    // Une relecture sans résultat garde les prévisions déjà affichées, présentées comme reprises.
    const avant = this.donnees();
    this.donnees.set(lues ?? (avant ? { ...avant, enCache: true } : null));
  }

  private async chargerEspeces(): Promise<void> {
    try {
      this.especes.set(await this.catalogue.especes());
      this.especesAbsentes.set(false);
    } catch {
      this.especesAbsentes.set(true);
    }
  }

  private async chargerReglages(): Promise<void> {
    try {
      const [reglages, seuils] = await Promise.all([
        this.catalogue.reglagesMomentIdeal(),
        // Poids publiés valides, sinon cache, sinon embarqués, comme le moteur des conseils (US 71).
        this.catalogue.poidsMoteur().then((embarques) => this.poidsPublies.poids(embarques)),
      ]);
      this.reglages.set({ reglages, seuils });
    } catch {
      this.reglages.set(null);
    }
  }

  private async chargerFederation(departement: string): Promise<void> {
    const url = await this.catalogue.urlFederation(departement);
    if (!this.detruit) this.urlFederation.set(url);
  }
}
