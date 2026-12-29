import { Location } from '@angular/common';
import { afterNextRender, Component, computed, effect, ElementRef, inject, Injector, OnInit, signal, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { IonContent, IonFooter, IonHeader, IonToolbar } from '@ionic/angular';
import { CatalogService, ElementKit, FamilleLeurre, TypeLeurre } from '../../core/data/catalog.service';
import { EchecEnvoiPhoto } from '../../core/data/photo-leurre';
import { Leurre, SaisieLeurre, TackleBoxService } from '../../core/data/tackle-box.service';
import { trouverDansLaBoite } from '../../core/engine/matcher';
import { PictogrammeFamilleComponent } from '../../shared/pictogramme-famille/pictogramme-famille.component';
import { ConseilDetailStore } from '../conseil/conseil-detail.store';
import { FicheLeurreComponent } from './fiche-leurre.component';
import { KitDepartComponent } from './kit-depart.component';
import { LeurreFormulaireComponent } from './leurre-formulaire.component';

/**
 * La boîte en tuiles (US 298, restyle des US 99 à 105) : une tuile par leurre, les coups n°1 à n°3 du moment repérés,
 * la ligne du kit de départ fixée en bas. Maquette : docs/maquettes/us-298-la-boite-en-tuiles.html.
 * Toucher une tuile ouvre la fiche du leurre (US 124, docs/maquettes/us-124-videos-animations-leurre.html), d'où s'ouvre le formulaire.
 * La fiche est un état d'URL (`?leurre=<id>`) : le retour du navigateur, d'Android ou le glissement d'iOS la ferme. Elle recouvre la boîte,
 * qui reste dans le DOM, inerte : son filtre et son défilement sont gardés.
 */
@Component({
  selector: 'app-boite',
  imports: [IonHeader, IonToolbar, IonContent, IonFooter, LeurreFormulaireComponent, KitDepartComponent, FicheLeurreComponent, PictogrammeFamilleComponent],
  host: { class: 'ion-page' },
  styles: `
    ion-toolbar {
      --background: var(--lr-fond);
      --border-width: 0;
      --padding-start: 0;
      --padding-end: 0;
    }
    ion-content {
      --background: var(--lr-fond);
    }
    svg {
      flex: none;
      fill: none;
      stroke: currentColor;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .ic {
      width: 20px;
      height: 20px;
      stroke-width: 1.75;
    }
    .lbl {
      margin: 0;
      font: 600 12px var(--lr-police-titre);
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: var(--lr-texte-secondaire);
    }

    /* Haut : retour, titre et nombre de leurres, bouton Ajouter. */
    .bar {
      display: flex;
      align-items: center;
      gap: 12px;
      min-height: 64px;
      padding: 4px 20px 8px;
    }
    .rond {
      flex: none;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 48px;
      height: 48px;
      padding: 0;
      border: 1.5px solid var(--lr-bordure);
      border-radius: 24px;
      background: transparent;
      color: var(--lr-texte);
    }
    .titre {
      flex: 1;
      min-width: 0;
    }
    h1 {
      margin: 0;
      font: 700 30px/32px var(--lr-police-titre);
    }
    .ajout {
      flex: none;
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 48px;
      height: 48px;
      padding: 0 14px;
      border: 1.5px solid var(--lr-primaire);
      border-radius: 14px;
      background: transparent;
      color: var(--lr-primaire);
      font: 700 15px var(--lr-police-texte);
    }

    /* Filtres de famille : des onglets soulignés, ils défilent à l'horizontale. */
    .filtres {
      display: flex;
      gap: 20px;
      padding: 0 20px;
      border-bottom: 1px solid var(--lr-bordure);
      overflow-x: auto;
      scrollbar-width: none;
    }
    .filtre {
      flex: none;
      min-width: 48px;
      height: 48px;
      margin-bottom: -1px;
      padding: 0 2px;
      border: 0;
      border-bottom: 3px solid transparent;
      background: transparent;
      color: var(--lr-texte-secondaire);
      font: 600 15px var(--lr-police-texte);
      white-space: nowrap;
    }
    .filtre[aria-checked='true'] {
      border-bottom-color: var(--lr-primaire);
      color: var(--lr-texte);
      font-weight: 700;
    }

    /* Les tuiles. */
    .defile {
      padding: 14px 20px 20px;
      color: var(--lr-texte);
    }
    .defile.plein {
      height: 100%;
      padding: 0;
    }
    .grille {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
    }
    .tuile {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 6px;
      min-height: 148px;
      padding: 12px 10px;
      border: 1px solid var(--lr-bordure);
      border-radius: 16px;
      background: var(--lr-surface);
      color: var(--lr-texte);
      font: inherit;
      text-align: left;
    }
    .tuile.sync {
      border-style: dashed;
      border-color: var(--lr-texte-secondaire);
    }
    .tuile:focus-visible {
      outline: 2px solid var(--lr-primaire);
      outline-offset: 2px;
    }
    .tuile app-pictogramme-famille,
    .photo {
      flex: none;
      width: 60px;
      height: 60px;
    }
    .photo {
      border: 1px solid var(--lr-bordure);
      border-radius: 12px;
      object-fit: cover;
    }
    .rang {
      position: absolute;
      top: 8px;
      right: 10px;
      font: 700 20px/1 var(--lr-police-titre);
      color: var(--lr-primaire);
    }
    .att {
      position: absolute;
      top: 8px;
      right: 10px;
      display: flex;
      color: var(--lr-texte-secondaire);
    }
    .att svg {
      width: 16px;
      height: 16px;
    }
    .rang ~ .att {
      right: 36px;
    }
    .nom {
      font: 700 15px/19px var(--lr-police-texte);
    }
    .fam {
      font-size: 11.5px;
    }
    .legende,
    .att-note {
      margin: 12px 0 0;
      font: 500 13px/18px var(--lr-police-texte);
      color: var(--lr-texte-secondaire);
    }
    .legende b {
      color: var(--lr-primaire);
      font-weight: 700;
    }
    .att-note {
      margin-top: 6px;
    }

    /* Pied : la ligne Kit de départ, toujours visible. */
    .pied {
      padding: 0 20px;
      border-top: 1px solid var(--lr-bordure);
    }
    .kit {
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      min-height: 56px;
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--lr-texte);
      font: 500 15px/20px var(--lr-police-texte);
      text-align: left;
    }
    .kit > span {
      flex: 1;
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 0 6px;
    }
    .kit b {
      font-weight: 700;
    }
    .kit .sec {
      color: var(--lr-texte-secondaire);
    }
    .kit .ok {
      color: var(--lr-ok);
      stroke-width: 2.2;
    }

    /* États : vide, famille sans leurre, chargement, erreur. */
    .vide {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 14px;
      height: 100%;
      box-sizing: border-box;
      padding: 0 40px 60px;
      text-align: center;
    }
    .vide .grand {
      width: 72px;
      height: 72px;
      stroke: var(--lr-trait);
      stroke-width: 1.4;
    }
    .vide p {
      margin: 0 0 6px;
      font: 700 28px/30px var(--lr-police-titre);
    }
    .bp,
    .bs {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      width: 100%;
      min-height: 56px;
      border-radius: 14px;
      font: 700 17px var(--lr-police-texte);
    }
    .bp {
      border: 0;
      background: var(--lr-primaire);
      color: var(--lr-sur-primaire);
    }
    .bs {
      border: 1.5px solid var(--lr-primaire);
      background: transparent;
      color: var(--lr-primaire);
    }
    .aucun {
      margin: 32px 0 0;
      text-align: center;
      font-size: 17px;
      color: var(--lr-texte-secondaire);
    }
    .chargement {
      min-height: 24px;
      margin: 0 0 12px;
      font: 600 15px var(--lr-police-texte);
      color: var(--lr-texte-secondaire);
    }
    .tuile.attente {
      background-color: var(--lr-sable);
      background-image: repeating-linear-gradient(135deg, var(--lr-bordure) 0 2px, transparent 2px 7px);
    }
    .erreur-lecture {
      margin: 0;
      padding: 8px 0;
      font: 600 16px var(--lr-police-texte);
      color: var(--lr-danger);
    }
  `,
  template: `
    @let leurres = lues();
    @let fiche = ficheLeurre();
    <ion-header class="ion-no-border" [attr.inert]="fondInerte() ? '' : null">
      <ion-toolbar>
        <div class="bar">
          <button type="button" class="rond" aria-label="Conseil" (click)="retour()">
            <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
          </button>
          <div class="titre">
            <h1>Ma boîte</h1>
            @if (nombre(); as n) {
              <p class="lbl">{{ n }}</p>
            }
          </div>
          @if (leurres && leurres.length > 0) {
            <button #ajouter type="button" class="ajout" aria-label="Ajouter un leurre" (click)="ouvrir()">
              <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
              Ajouter
            </button>
          }
        </div>
        @if (leurres && leurres.length > 0 && famillesDuContenu().length > 0) {
          <div class="filtres" role="radiogroup" aria-label="Famille">
            @for (famille of optionsFamille(); track famille?.id ?? 'toutes') {
              <button
                type="button"
                role="radio"
                class="filtre"
                [attr.aria-checked]="(famille?.id ?? null) === familleChoisie()"
                (click)="familleChoisie.set(famille?.id ?? null)"
              >
                {{ famille?.nom ?? 'Toutes' }}
              </button>
            }
          </div>
        }
      </ion-toolbar>
    </ion-header>
    <ion-content [attr.inert]="fondInerte() ? '' : null">
      <div class="defile" [class.plein]="leurres?.length === 0">
        @if (boite.erreur()) {
          <p class="erreur-lecture" role="alert">Impossible de lire ta boîte. Réessaie plus tard.</p>
        } @else if (leurres) {
          @if (leurres.length === 0) {
            <div class="vide">
              <svg class="grand" viewBox="0 0 24 24" aria-hidden="true">
                <rect x="3" y="8" width="18" height="12" rx="2.5" />
                <path d="M9 8V6.5A1.5 1.5 0 0 1 10.5 5h3A1.5 1.5 0 0 1 15 6.5V8M3 13h18" />
              </svg>
              <p>Ta boîte est vide.</p>
              <button #ajouter type="button" class="bp" (click)="ouvrir()">
                <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                Ajouter un leurre
              </button>
              <button type="button" class="bs" (click)="ouvrirKit($event)">Kit de départ conseillé</button>
            </div>
          } @else {
            @let affiches = visibles(leurres);
            @if (affiches.length > 0) {
              <div class="grille">
                @for (leurre of affiches; track leurre.id) {
                  <button type="button" class="tuile" [attr.data-leurre]="leurre.id" [class.sync]="leurre.enAttente" (click)="ouvrirFiche(leurre)">
                    @if (rangs().get(leurre.id); as rang) {
                      <span class="rang" role="img" [attr.aria-label]="'Conseil numéro ' + rang">{{ rang < 10 ? '0' + rang : rang }}</span>
                    }
                    @if (leurre.enAttente) {
                      <span class="att" role="img" aria-label="Pas encore synchronisé">
                        <svg viewBox="0 0 24 24" stroke-width="1.75"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
                      </span>
                    }
                    @let famille = familleDe(leurre.typeId);
                    @if (leurre.photoUrl) {
                      <img class="photo" [src]="leurre.photoUrl" alt="Photo du leurre" />
                    } @else if (famille) {
                      <app-pictogramme-famille [famille]="famille" />
                    }
                    <span class="nom">{{ nomDuType(leurre.typeId) }}</span>
                    @if (famille) {
                      <span class="lbl fam">{{ famille.nom }}</span>
                    }
                  </button>
                }
              </div>
              @if (rangs().size > 0) {
                <p class="legende"><b>01 02 03</b> : conseillés en ce moment.</p>
              }
              @if (attente(affiches)) {
                <p class="att-note">Pas encore synchronisé : il le sera au retour du réseau.</p>
              }
            } @else {
              <p class="aucun">Aucun leurre de cette famille.</p>
            }
          }
        } @else {
          <p class="chargement" role="status">Chargement de ta boîte…</p>
          <div class="grille" aria-hidden="true">
            @for (numero of [1, 2, 3, 4, 5, 6]; track numero) {
              <div class="tuile attente"></div>
            }
          </div>
        }
      </div>
    </ion-content>
    @if (leurres && leurres.length > 0) {
      <ion-footer class="ion-no-border" [attr.inert]="fondInerte() ? '' : null">
        <ion-toolbar>
          <div class="pied">
            <button type="button" class="kit" (click)="ouvrirKit($event)">
              <span>
                @if (bilanKit(); as bilan) {
                  @if (bilan.complet) {
                    <svg class="ic ok" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                  }
                  <b>Kit de départ</b> · <span class="sec">{{ bilan.texte }}</span>
                } @else {
                  <b>Kit de départ</b>
                }
              </span>
              <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            </button>
          </div>
        </ion-toolbar>
      </ion-footer>
    }
    @if (fiche) {
      <app-fiche-leurre
        [leurre]="fiche"
        [nom]="nomDuType(fiche.typeId)"
        [famille]="familleDe(fiche.typeId)"
        [attr.inert]="formulaireOuvert() ? '' : null"
        (retour)="quitterFiche()"
        (modifier)="modifier(fiche, $event)"
      />
    }
    @if (formulaireOuvert()) {
      <app-leurre-formulaire
        [types]="types()"
        [leurre]="leurreModifie()"
        [echec]="echec()"
        [echecSuppression]="echecSuppression()"
        [echecPhoto]="echecPhoto()"
        [enCours]="enCours()"
        (valide)="enregistrer($event)"
        (supprimer)="supprimer()"
        (annuler)="fermer()"
      />
    }
    @if (kitOuvert()) {
      <app-kit-depart (fermer)="fermerKit()" />
    }
  `,
})
export class BoitePage implements OnInit {
  protected readonly boite = inject(TackleBoxService);
  private readonly catalogue = inject(CatalogService);
  private readonly conseils = inject(ConseilDetailStore);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly hote = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly typesDuContenu = signal<TypeLeurre[]>([]);
  protected readonly types = computed(() => this.typesDuContenu().map(({ id, nom }) => ({ id, nom })));
  private readonly noms = computed(() => new Map(this.typesDuContenu().map((t) => [t.id, t.nom])));
  protected readonly famillesDuContenu = signal<FamilleLeurre[]>([]);
  /** Filtres : null = « Toutes », puis les familles dans l'ordre du contenu. */
  protected readonly optionsFamille = computed<(FamilleLeurre | null)[]>(() => [null, ...this.famillesDuContenu()]);
  /** Identifiant de la famille choisie ; null = « Toutes ». Repart de « Toutes » à chaque ouverture de l'onglet. */
  protected readonly familleChoisie = signal<string | null>(null);
  private readonly famillesParType = computed(() => new Map(this.typesDuContenu().map((t) => [t.id, t.famille])));
  private readonly famillesParId = computed(() => new Map(this.famillesDuContenu().map((f) => [f.id, f])));
  /** Le kit de départ du contenu ; null tant qu'il n'est pas lu (ou s'il est illisible : la feuille du kit le dit). */
  private readonly kit = signal<ElementKit[] | null>(null);
  protected readonly formulaireOuvert = signal(false);
  protected readonly echec = signal(false);
  protected readonly echecPhoto = signal(false);
  protected readonly enCours = signal(false);
  protected readonly echecSuppression = signal(false);
  /** Le leurre dont le formulaire est ouvert ; null = formulaire d'ajout. */
  protected readonly leurreModifie = signal<Leurre | null>(null);
  private declencheur: Element | null = null;
  /** Numéro de l'ouverture du formulaire : une écriture qui finit après sa fermeture ne touche pas au formulaire ouvert ensuite. */
  private ouverture = 0;
  protected readonly kitOuvert = signal(false);
  private declencheurKit: HTMLElement | null = null;
  private readonly injector = inject(Injector);
  private readonly boutonAjouter = viewChild<ElementRef<HTMLElement>>('ajouter');

  /** La boîte lue ; null au chargement et en cas d'erreur de lecture. */
  protected readonly lues = computed(() => (this.boite.erreur() ? null : this.boite.leurres()));
  /** L'identifiant de la fiche demandée par l'adresse (`?leurre=`), null sur la boîte seule. */
  private readonly ficheDemandee = signal<string | null>(null);
  /** Le leurre dont la fiche est affichée ; null sans fiche, tant que la boîte n'est pas lue ou si l'identifiant est inconnu. */
  protected readonly ficheLeurre = computed(() => this.lues()?.find((l) => l.id === this.ficheDemandee()) ?? null);
  /** La fiche ou une feuille (formulaire, kit) recouvre la boîte : elle n'est plus atteignable. */
  protected readonly fondInerte = computed(() => this.ficheLeurre() !== null || this.formulaireOuvert() || this.kitOuvert());
  /** La fiche a été ouverte en touchant une tuile de cette page : l'entrée précédente de l'historique est la boîte. */
  private ficheOuverteIci = false;
  private retourDemande = false;

  /** « 6 leurres » : le total de la boîte, même sous un filtre. Rien tant que la boîte n'est pas lue. */
  protected readonly nombre = computed(() => {
    const total = this.lues()?.length;
    if (total === undefined) return null;
    return total === 0 ? 'Aucun leurre' : total === 1 ? '1 leurre' : `${total} leurres`;
  });

  /**
   * Le rang (1 à 3) des coups conseillés du moment, par identifiant de leurre : le top 3 de l'écran Conseil confronté à la boîte
   * (matcher de l'US 104). Seul un type présent dans la boîte donne un rang, au leurre le plus proche de la taille conseillée.
   */
  protected readonly rangs = computed(() => {
    const rangs = new Map<string, number>();
    const contenu = this.conseils.pourLaBoite();
    const leurres = this.lues();
    if (contenu === null || leurres === null) return rangs;
    trouverDansLaBoite(contenu.conseils, leurres, contenu.types).forEach((correspondance, i) => {
      if (correspondance.statut === 'dans-ta-boite' && !rangs.has(correspondance.leurre.id)) rangs.set(correspondance.leurre.id, i + 1);
    });
    return rangs;
  });

  /** La ligne du kit : combien de leurres du kit manquent (un type est possédé quand la boîte en contient un). Null sans kit lu. */
  protected readonly bilanKit = computed(() => {
    const kit = this.kit();
    const leurres = this.lues();
    if (!kit || kit.length === 0 || leurres === null) return null;
    const possedes = new Set(leurres.map((l) => l.typeId));
    const manquants = kit.filter((e) => !possedes.has(e.typeId)).length;
    if (manquants === 0) return { complet: true, texte: `${kit.length} sur ${kit.length} dans ta boîte` };
    return { complet: false, texte: `Il te manque ${manquants} ${manquants === 1 ? 'leurre' : 'leurres'}` };
  });

  constructor() {
    // Un leurre supprimé ailleurs pendant qu'on le modifie : on ferme le formulaire plutôt que d'écrire dans un document absent.
    effect(() => {
      const leurre = this.leurreModifie();
      const leurres = this.boite.leurres();
      if (this.formulaireOuvert() && leurre && leurres && !leurres.some((l) => l.id === leurre.id)) this.fermerApresSuppression();
    });

    this.lireAdresse();
    this.router.events.pipe(takeUntilDestroyed()).subscribe((evenement) => {
      if (evenement instanceof NavigationEnd) this.lireAdresse();
    });
    // La boîte est lue et ne contient pas (ou plus) le leurre de l'adresse : retour à la boîte.
    effect(() => {
      if (this.ficheDemandee() !== null && this.lues() !== null && this.ficheLeurre() === null) untracked(() => this.quitterFiche());
    });
    let affichee: string | null = null;
    effect(() => {
      const id = this.ficheLeurre()?.id ?? null;
      const precedente = affichee;
      affichee = id;
      if (precedente !== null && id === null) untracked(() => this.apresLaFiche(precedente));
    });
  }

  private lireAdresse(): void {
    const id = this.router.parseUrl(this.router.url).queryParamMap.get('leurre');
    if (id === null) {
      this.ficheOuverteIci = false;
      this.retourDemande = false;
      // Le retour du navigateur quitte la fiche et le formulaire ouvert par-dessus ; le formulaire d'ajout, lui, n'a pas de fiche.
      if (this.formulaireOuvert() && this.leurreModifie()) {
        this.formulaireOuvert.set(false);
        this.declencheur = null;
      }
    }
    this.ficheDemandee.set(id);
  }

  protected ouvrirFiche(leurre: Leurre): void {
    this.ficheOuverteIci = true;
    void this.router.navigate([], { queryParams: { leurre: leurre.id } });
  }

  /** Une seule fois par fiche : un double tap sur « Ma boîte » ne doit pas faire quitter la boîte. */
  protected quitterFiche(): void {
    if (this.retourDemande) return;
    this.retourDemande = true;
    if (this.ficheOuverteIci) this.location.back();
    else void this.router.navigate([], { queryParams: {}, replaceUrl: true });
  }

  /** La fiche s'est fermée : le focus revient sur la tuile du leurre, ou sur « Ajouter » s'il n'existe plus. */
  private apresLaFiche(id: string): void {
    // La boîte n'est plus lisible pendant une modification : le formulaire et sa saisie restent.
    if (this.formulaireOuvert()) return;
    afterNextRender(
      () => {
        const tuile = [...this.hote.nativeElement.querySelectorAll<HTMLElement>('button.tuile')].find((t) => t.dataset['leurre'] === id);
        (tuile ?? this.boutonAjouter()?.nativeElement)?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  async ngOnInit(): Promise<void> {
    // Les onglets recréent la page à chaque visite : revenir sur la Boîte relit la boîte après une erreur.
    this.boite.reessayer();
    void this.lireLeKit();
    try {
      this.typesDuContenu.set(await this.catalogue.typesDeLeurres());
    } catch {
      // Contenu illisible : les tuiles montrent alors l'identifiant du type, et « Type » reste vide.
      return;
    }
    try {
      this.famillesDuContenu.set(await this.catalogue.famillesDeLeurres());
    } catch {
      // Familles illisibles : les filtres, les pictogrammes et les noms de famille sont masqués, les tuiles gardent leur nom.
    }
  }

  private async lireLeKit(): Promise<void> {
    try {
      this.kit.set(await this.catalogue.kitDeDepart());
    } catch {
      // Kit illisible : la ligne n'a pas de bilan, la feuille du kit explique le problème.
    }
  }

  protected visibles(leurres: Leurre[]): Leurre[] {
    const famille = this.familleChoisie();
    if (famille === null) return leurres;
    return leurres.filter((l) => this.famillesParType().get(l.typeId) === famille);
  }

  protected attente(leurres: Leurre[]): boolean {
    return leurres.some((l) => l.enAttente);
  }

  /** Famille du type de leurre, pour son pictogramme (US 293) ; absente si le contenu des familles est illisible. */
  protected familleDe(typeId: string): FamilleLeurre | undefined {
    const id = this.famillesParType().get(typeId);
    return id === undefined ? undefined : this.famillesParId().get(id);
  }

  protected nomDuType(id: string): string {
    return this.noms().get(id) ?? id;
  }

  protected retour(): void {
    void this.router.navigateByUrl('/conseil');
  }

  protected ouvrir(): void {
    this.leurreModifie.set(null);
    this.ouvrirFormulaire(document.activeElement);
  }

  protected ouvrirKit(evenement: Event): void {
    this.declencheurKit = evenement.currentTarget as HTMLElement;
    this.kitOuvert.set(true);
  }

  protected fermerKit(): void {
    this.kitOuvert.set(false);
    this.rendreLeFocus(this.declencheurKit);
    this.declencheurKit = null;
  }

  /** `declencheur` est passé par la fiche : Safari ne donne pas le focus à un bouton touché. */
  protected modifier(leurre: Leurre, declencheur: HTMLElement): void {
    this.leurreModifie.set(leurre);
    this.ouvrirFormulaire(declencheur);
  }

  private ouvrirFormulaire(declencheur: Element | null): void {
    this.echec.set(false);
    this.echecPhoto.set(false);
    this.echecSuppression.set(false);
    this.declencheur = declencheur;
    this.ouverture++;
    this.formulaireOuvert.set(true);
  }

  protected fermer(): void {
    this.formulaireOuvert.set(false);
    this.rendreLeFocus(this.declencheur);
    this.declencheur = null;
  }

  /** Le fond de la page est inerte tant qu'une feuille est ouverte : le focus revient une fois qu'il ne l'est plus. */
  private rendreLeFocus(cible: Element | null): void {
    afterNextRender(
      () => {
        // Le bouton d'ouverture est dans le DOM ; s'il a été remplacé (état vide -> tuiles), on ne rend pas le focus.
        if (cible instanceof HTMLElement && cible.isConnected) cible.focus();
      },
      { injector: this.injector },
    );
  }

  /** La tuile du leurre n'existe plus : le focus va sur « Ajouter un leurre » (présent à l'état vide comme avec des tuiles). */
  private fermerApresSuppression(): void {
    if (!this.formulaireOuvert()) return;
    this.formulaireOuvert.set(false);
    this.declencheur = null;
    afterNextRender(() => this.boutonAjouter()?.nativeElement.focus(), { injector: this.injector });
  }

  protected async enregistrer(saisie: SaisieLeurre): Promise<void> {
    if (this.enCours()) return;
    const ouverture = this.ouverture;
    this.enCours.set(true);
    this.echec.set(false);
    this.echecPhoto.set(false);
    this.echecSuppression.set(false);
    try {
      const leurre = this.leurreModifie();
      await (leurre ? this.boite.modifier(leurre.id, saisie) : this.boite.ajouter(saisie));
      if (ouverture === this.ouverture && this.formulaireOuvert()) this.fermer();
    } catch (erreur) {
      if (ouverture === this.ouverture) (erreur instanceof EchecEnvoiPhoto ? this.echecPhoto : this.echec).set(true);
    } finally {
      this.enCours.set(false);
    }
  }

  protected async supprimer(): Promise<void> {
    const leurre = this.leurreModifie();
    if (!leurre || this.enCours()) return;
    const ouverture = this.ouverture;
    this.enCours.set(true);
    this.echec.set(false);
    this.echecSuppression.set(false);
    try {
      await this.boite.supprimer(leurre.id);
      if (ouverture === this.ouverture) this.fermerApresSuppression();
    } catch {
      if (ouverture === this.ouverture) this.echecSuppression.set(true);
    } finally {
      this.enCours.set(false);
    }
  }
}
