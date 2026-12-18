import { Component, computed, DestroyRef, inject, input, OnInit, output, signal } from '@angular/core';
import { AstroService } from '../../core/data/astro.service';
import { CatalogService, Couleur, Espece, TypeLeurre } from '../../core/data/catalog.service';
import { ReleveActuel } from '../../core/data/conditions.service';
import { AccesPhotoRefuse, EchecEnvoiPhoto, SOURCE_PHOTO } from '../../core/data/photo-leurre';
import { ConditionsPrise, Prise, PrisesService } from '../../core/data/prises.service';
import { FEATURE_FLAGS } from '../../core/firebase/feature-flags';
import { TackleBoxService } from '../../core/data/tackle-box.service';
import { UnitesService } from '../../shared/unites.service';
import { formaterHeure } from './conditions-format';
import { FeuilleConseilComponent } from './feuille-conseil.component';
import { libelleLeurre, quandPrise, resumerConditions } from './prise-format';

/** Ce que l'écran Conseil sait déjà du lieu et du moment : rien de tout cela n'est saisi. */
export interface ContexteSaisiePrise {
  /** « Ma position » ou le nom du spot. */
  lieu: string;
  latitude: number;
  longitude: number;
  spotId?: string;
  departement?: string;
  /** Le relevé affiché sur l'écran ; `null` tant qu'il n'est pas lu. */
  releve: ReleveActuel | null;
}

/** La prise enregistrée, pour le message de confirmation. */
export interface PriseEnregistree {
  libelle: string;
  /** Hors ligne : gardée sur le téléphone, pas encore envoyée. */
  gardee: boolean;
}

interface ChoixLeurre {
  id: string;
  typeId: string;
  libelle: string;
}

const nombreTaille = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const TAILLE_MAX_CM = 300;

/**
 * La feuille « J'ai pris un poisson » (US 68, maquette us-331-noter-une-prise.html) : espèce, taille, leurre de la boîte et photo,
 * avec le lieu, la date et les conditions du moment ajoutés sans saisie. Elle écrit la prise elle-même (`PrisesService`) puis se ferme.
 */
@Component({
  selector: 'app-prise-feuille',
  imports: [FeuilleConseilComponent],
  styles: `
    .champs {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .groupe {
      display: flex;
      flex-direction: column;
      gap: 6px;
      min-width: 0;
      margin: 0;
      padding: 0;
      border: 0;
    }
    .etiquette {
      margin: 0;
      color: var(--lr-texte-secondaire);
      font: 600 12px var(--lr-police-titre);
      letter-spacing: 0.1em;
      text-transform: uppercase;
    }
    .facultatif {
      font-family: var(--lr-police-texte);
      font-size: 13px;
      font-weight: 500;
      letter-spacing: 0;
      text-transform: none;
    }
    .puces {
      display: flex;
      gap: 8px;
      margin: 0 -20px;
      padding: 0 20px;
      overflow-x: auto;
    }
    .puce {
      flex: none;
      min-height: 48px;
      padding: 0 16px;
      border: 1.5px solid var(--lr-bordure);
      border-radius: 24px;
      background: var(--lr-fond);
      color: var(--lr-texte);
      font: 600 16px var(--lr-police-texte);
    }
    .puce[aria-checked='true'] {
      border-color: var(--lr-primaire);
      background: var(--lr-primaire);
      color: var(--lr-sur-primaire);
      font-weight: 700;
    }
    .puces.invalide .puce {
      border-color: var(--lr-danger);
    }
    .rang {
      display: grid;
      grid-template-columns: 112px 1fr;
      gap: 12px;
    }
    .champ {
      box-sizing: border-box;
      width: 100%;
      min-width: 0;
      min-height: 48px;
      padding: 0 14px;
      border: 1.5px solid var(--lr-bordure);
      border-radius: 12px;
      background: var(--lr-fond);
      color: var(--lr-texte);
      font: 600 18px var(--lr-police-texte);
    }
    .champ.invalide {
      border-color: var(--lr-danger);
    }
    .champ:disabled {
      border-style: dashed;
      background: transparent;
      color: var(--lr-texte-secondaire);
    }
    .erreur {
      margin: 0;
      color: var(--lr-danger);
      font: 600 14px/18px var(--lr-police-texte);
    }
    .photo {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .bouton-photo,
    .lien {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 48px;
      font: 700 15px var(--lr-police-texte);
    }
    .bouton-photo {
      flex: none;
      padding: 0 14px;
      border: 1.5px solid var(--lr-primaire);
      border-radius: 12px;
      background: transparent;
      color: var(--lr-primaire);
    }
    .lien {
      padding: 0 4px;
      border: 0;
      background: none;
      color: var(--lr-danger);
    }
    .bouton-photo svg {
      width: 20px;
      height: 20px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.75;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .aide {
      margin: 0;
      color: var(--lr-texte-secondaire);
      font: 500 13px/17px var(--lr-police-texte);
    }
    .vignette {
      flex: none;
      width: 56px;
      height: 56px;
      border: 1px solid var(--lr-bordure);
      border-radius: 12px;
      object-fit: cover;
    }
    .auto {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 10px 12px;
      border-radius: 12px;
      background: var(--lr-sable);
    }
    .auto p {
      margin: 0;
      font: 500 14px/19px var(--lr-police-texte);
    }
    .auto .etiquette {
      margin-bottom: 2px;
    }
    .auto .inconnu {
      color: var(--lr-texte-secondaire);
    }
    .hors-ligne {
      display: flex;
      align-items: flex-start;
      gap: 6px;
      margin: 0;
      color: var(--lr-texte-secondaire);
      font: 500 13px/18px var(--lr-police-texte);
    }
    .hors-ligne svg {
      flex: none;
      width: 16px;
      height: 16px;
      margin-top: 1px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.75;
      stroke-linecap: round;
    }
    .enregistrer {
      width: 100%;
      min-height: 48px;
      margin-top: 4px;
      border: 0;
      border-radius: 14px;
      background: var(--lr-primaire);
      color: var(--lr-sur-primaire);
      font: 700 17px var(--lr-police-texte);
    }
    .enregistrer:disabled {
      opacity: 0.5;
    }
    .supprimer {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      width: 100%;
      min-height: 48px;
      border: 1.5px solid var(--lr-danger);
      border-radius: 14px;
      background: transparent;
      color: var(--lr-danger);
      font: 700 17px var(--lr-police-texte);
    }
    .supprimer svg {
      width: 20px;
      height: 20px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.75;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  `,
  template: `
    <app-feuille-conseil [titre]="titre()" [croix]="true" (ferme)="ferme.emit()">
      <div class="champs">
        <div class="groupe">
          <p class="etiquette" id="prise-espece">Espèce</p>
          <div class="puces" [class.invalide]="erreurEspece()" role="radiogroup" aria-labelledby="prise-espece">
            @for (e of especes(); track e.code) {
              <button type="button" class="puce" role="radio" [attr.aria-checked]="e.code === espece()" (click)="choisirEspece(e.code)">{{ e.nom }}</button>
            }
          </div>
          @if (erreurEspece()) {
            <p class="erreur" role="alert">Choisis l'espèce.</p>
          }
        </div>
        <div class="rang">
          <div class="groupe">
            <label class="etiquette" for="prise-taille">Taille (cm)</label>
            <input
              id="prise-taille"
              class="champ"
              [class.invalide]="erreurTaille()"
              type="text"
              inputmode="decimal"
              placeholder="Ex. : 52"
              autocomplete="off"
              [attr.aria-invalid]="erreurTaille() ? 'true' : null"
              [value]="taille()"
              (input)="saisirTaille($event)"
            />
            @if (erreurTaille()) {
              <p class="erreur" role="alert">Indique la taille en cm.</p>
            }
          </div>
          <div class="groupe">
            <label class="etiquette" for="prise-leurre">Leurre <span class="facultatif">(facultatif)</span></label>
            <select id="prise-leurre" class="champ" [disabled]="boiteVide()" (change)="choisirLeurre($event)">
              @if (boiteVide()) {
                <option value="">Ta boîte est vide</option>
              } @else {
                <option value="" [selected]="leurre() === ''">Choisis un leurre</option>
                @for (l of choixLeurres(); track l.id) {
                  <option [value]="l.id" [selected]="l.id === leurre()">{{ l.libelle }}</option>
                }
              }
            </select>
          </div>
        </div>
        @if (photosActives) {
        <div class="groupe" role="group" aria-labelledby="prise-photo">
          <p class="etiquette" id="prise-photo">Photo <span class="facultatif">(facultatif)</span></p>
          <div class="photo">
            @if (photo() || photoExistante()) {
              @if (apercu() ?? photoExistante(); as source) {
                <img class="vignette" [src]="source" alt="Photo de la prise" />
              }
              <button type="button" class="lien" (click)="retirerPhoto()">Retirer la photo</button>
            } @else {
              <button type="button" class="bouton-photo" (click)="choisirPhoto()">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
                Ajouter une photo
              </button>
              <p class="aide">Elle est allégée avant l'envoi.</p>
            }
          </div>
          @if (messagePhoto(); as message) {
            <p class="erreur" role="alert">{{ message }}</p>
          }
        </div>
        }
        <div class="auto">
          <p class="etiquette">{{ prise() ? 'Enregistré avec la prise' : 'Ajouté automatiquement' }}</p>
          <p>{{ quand }} · {{ lieu() }}</p>
          @if (resume(); as texte) {
            <p>{{ texte }}</p>
          } @else {
            <p class="inconnu">{{ prise() ? 'Conditions inconnues.' : "Conditions : inconnues pour l'instant." }}</p>
          }
        </div>
        <button type="button" class="enregistrer" [disabled]="enCours()" (click)="enregistrer()">{{ prise() ? 'Enregistrer les changements' : 'Enregistrer la prise' }}</button>
        @if (prise()) {
          <button type="button" class="supprimer" [disabled]="enCours()" (click)="supprimer.emit()">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 12.5h9l1-12.5M10 11v5M14 11v5" /></svg>
            Supprimer la prise
          </button>
        }
        @if (erreurEcriture(); as message) {
          <p class="erreur" role="alert">{{ message }}</p>
        }
        @if (horsLigne && !prise()) {
          <p class="hors-ligne">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8v.2" /></svg>
            Pas de réseau : ta prise sera gardée sur ton téléphone et envoyée plus tard.
          </p>
        }
      </div>
    </app-feuille-conseil>
  `,
})
export class PriseFeuilleComponent implements OnInit {
  /** Absent en modification : le lieu, le moment et les conditions sont alors ceux de la prise. */
  readonly contexte = input<ContexteSaisiePrise | null>(null);
  /** US 69 : la prise à modifier. La feuille est alors remplie, enregistre les changements et propose « Supprimer la prise ». */
  readonly prise = input<Prise | null>(null);
  /** Le code de l'espèce choisie sur l'écran Conseil : préchoisie ; `null` pour « Toutes les espèces ». */
  readonly especeInitiale = input<string | null>(null);
  readonly ferme = output<void>();
  readonly enregistree = output<PriseEnregistree>();
  /** Modification : « Supprimer la prise » touché (la confirmation est demandée par l'écran). */
  readonly supprimer = output<void>();

  private readonly prises = inject(PrisesService);
  private readonly boite = inject(TackleBoxService);
  private readonly catalogue = inject(CatalogService);
  private readonly astro = inject(AstroService);
  private readonly unites = inject(UnitesService);
  private readonly sourcePhoto = inject(SOURCE_PHOTO);
  /** Sans stockage (flag `photosLeurres` désactivé), la ligne Photo n'est pas proposée (maquette J, US 288). */
  protected readonly photosActives = inject(FEATURE_FLAGS).estActif('photosLeurres');

  /** L'instant de la prise : celui où la feuille s'ouvre. */
  private readonly instant = new Date();
  protected quand = `Aujourd'hui, ${formaterHeure(this.instant)}`;
  protected readonly horsLigne = navigator.onLine === false;

  protected readonly especes = signal<Espece[]>([]);
  private readonly types = signal<TypeLeurre[]>([]);
  private readonly couleurs = signal<Couleur[]>([]);
  protected readonly espece = signal<string | null>(null);
  protected readonly taille = signal('');
  protected readonly leurre = signal('');
  protected readonly photo = signal<Blob | null>(null);
  protected readonly apercu = signal<string | null>(null);
  /** Modification : l'adresse de la photo déjà enregistrée, tant qu'elle n'est ni retirée ni remplacée. */
  protected readonly photoExistante = signal<string | null>(null);
  protected readonly messagePhoto = signal<string | null>(null);
  protected readonly erreurEspece = signal(false);
  protected readonly erreurTaille = signal(false);
  protected readonly erreurEcriture = signal<string | null>(null);
  protected readonly enCours = signal(false);

  protected readonly boiteVide = computed(() => this.boite.leurres()?.length === 0 && this.choixLeurres().length === 0);
  protected readonly choixLeurres = computed<ChoixLeurre[]>(() => {
    const choix = (this.boite.leurres() ?? []).map((l) => {
      return { id: l.id, typeId: l.typeId, libelle: libelleLeurre(l, this.types(), this.couleurs(), this.unites.choix()) };
    });
    // Modification : le leurre de la prise a pu quitter la boîte ; il reste proposé (sous le nom de son type) pour ne pas être effacé sans le vouloir.
    const prise = this.prise();
    if (prise?.lureId && this.boite.leurres() !== null && !choix.some((l) => l.id === prise.lureId)) {
      const typeId = prise.typeId ?? '';
      choix.push({ id: prise.lureId, typeId, libelle: this.types().find((t) => t.id === typeId)?.nom ?? (typeId || 'Leurre retiré de la boîte') });
    }
    return choix;
  });

  protected readonly titre = computed(() => (this.prise() ? 'Modifier la prise' : "J'ai pris un poisson"));
  protected readonly lieu = computed(() => this.prise()?.lieu ?? this.contexte()?.lieu ?? '');

  /** Les conditions écrites avec la prise : celles du relevé de l'écran et la phase de la lune ; `null` quand rien n'est connu. */
  private readonly conditions = computed<ConditionsPrise | null>(() => {
    const contexte = this.contexte();
    const releve = contexte?.releve;
    if (!contexte || !releve) return null;
    const { tempEau, sourceTempEau, nuages, vent } = releve.conditions;
    const pression = releve.pressionHpa;
    if (tempEau === null && pression === null && nuages === null && vent === null) return null;
    const { latitude, longitude } = contexte;
    return { tempEau, sourceTempEau, pression, nuages, vent, lune: this.astro.lune(this.instant, { latitude, longitude }).phase };
  });

  /** « Eau 11,6 °C · 1 012 hPa · nuageux, vent 14 km/h · lune : premier croissant », sans les parties inconnues. */
  protected readonly resume = computed<string | null>(() => {
    const prise = this.prise();
    return resumerConditions(prise ? prise.conditions : this.conditions(), this.unites.choix());
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.libererApercu());
  }

  ngOnInit(): void {
    const prise = this.prise();
    if (prise) {
      this.quand = quandPrise(new Date(prise.date));
      this.taille.set(String(prise.tailleCm).replace('.', ','));
      this.leurre.set(prise.lureId ?? '');
      this.photoExistante.set(prise.photoUrl ?? null);
    }
    this.espece.set(prise?.espece ?? this.especeInitiale());
    // Sans contenu, la liste d'espèces est vide : la saisie reste ouverte mais on ne peut rien enregistrer.
    void this.catalogue.especes().then((e) => {
      this.especes.set(e);
      // Une prise garde l'espèce telle qu'elle est écrite (le code, ou un nom pour une ancienne prise) : on retrouve la puce correspondante.
      if (prise) this.espece.set(e.find((x) => x.code === prise.espece || x.nom === prise.espece)?.code ?? prise.espece);
    }, () => undefined);
    void this.catalogue.typesDeLeurres().then((t) => this.types.set(t), () => undefined);
    void this.catalogue.couleurs().then((c) => this.couleurs.set(c), () => undefined);
  }

  protected choisirEspece(code: string): void {
    this.espece.set(code);
    this.erreurEspece.set(false);
  }

  protected saisirTaille(evenement: Event): void {
    this.taille.set((evenement.target as HTMLInputElement).value);
    this.erreurTaille.set(false);
  }

  protected choisirLeurre(evenement: Event): void {
    this.leurre.set((evenement.target as HTMLSelectElement).value);
  }

  protected async choisirPhoto(): Promise<void> {
    // Pas de cache hors ligne pour les photos (PLAN §4) : on le dit au lieu d'ouvrir le choix.
    if (!this.sourcePhoto.enLigne()) {
      this.messagePhoto.set('Photo indisponible hors ligne : ajoute-la plus tard.');
      return;
    }
    this.messagePhoto.set(null);
    try {
      const choisie = await this.sourcePhoto.choisir('galerie');
      if (choisie) this.garderPhoto(choisie);
    } catch (erreur) {
      if (erreur instanceof AccesPhotoRefuse) this.messagePhoto.set("Accès à l'appareil photo refusé.");
      else console.warn("La photo n'a pas pu être récupérée.", erreur);
    }
  }

  protected retirerPhoto(): void {
    this.libererApercu();
    this.photo.set(null);
    this.photoExistante.set(null);
    this.messagePhoto.set(null);
  }

  protected async enregistrer(): Promise<void> {
    const code = this.espece();
    const tailleCm = lireTaille(this.taille());
    this.erreurEspece.set(code === null);
    this.erreurTaille.set(tailleCm === null);
    this.erreurEcriture.set(null);
    if (code === null || tailleCm === null) return;
    const choisi = this.choixLeurres().find((l) => l.id === this.leurre());
    const photo = this.photo();
    const modifiee = this.prise();
    const contexte = this.contexte();
    if (!modifiee && !contexte) return;
    this.enCours.set(true);
    try {
      if (modifiee) {
        // Une ancienne prise peut porter le nom de l'espèce plutôt que son code : on garde sa forme.
        const nom = this.especes().find((e) => e.code === code)?.nom ?? code;
        // Leurre non touché (ou boîte pas encore lue) : on garde celui de la prise tel quel.
        const inchange = this.leurre() === (modifiee.lureId ?? '');
        const leurre = inchange
          ? { lureId: modifiee.lureId, typeId: modifiee.typeId, techniqueId: modifiee.techniqueId }
          : { lureId: choisi?.id, typeId: choisi?.typeId, techniqueId: undefined };
        const ecrite = this.especes().some((e) => e.code === modifiee.espece) ? code : nom;
        await this.prises.modifier(modifiee.id, {
          espece: ecrite,
          tailleCm,
          ...(leurre.lureId ? { lureId: leurre.lureId } : {}),
          ...(leurre.typeId ? { typeId: leurre.typeId } : {}),
          ...(leurre.techniqueId ? { techniqueId: leurre.techniqueId } : {}),
          // Garder (`undefined`), remplacer (un fichier) ou retirer (`null`) la photo.
          ...(photo ? { photo } : modifiee.photoUrl && !this.photoExistante() ? { photo: null } : {}),
        });
        this.enregistree.emit({ libelle: `${nom} · ${nombreTaille.format(tailleCm)} cm`, gardee: navigator.onLine === false });
        return;
      }
      if (!contexte) return;
      const { lieu, latitude, longitude, spotId, departement } = contexte;
      await this.prises.noter(
        {
          espece: code,
          tailleCm,
          ...(choisi ? { lureId: choisi.id, typeId: choisi.typeId } : {}),
          ...(photo ? { photo } : {}),
        },
        {
          date: this.instant,
          lieu,
          lat: latitude,
          lng: longitude,
          ...(spotId ? { spotId } : {}),
          ...(departement ? { departement } : {}),
          conditions: this.conditions(),
        },
      );
    } catch (erreur) {
      this.erreurEcriture.set(erreur instanceof EchecEnvoiPhoto ? "Impossible d'envoyer la photo. Réessaie." : "Impossible d'enregistrer la prise. Réessaie.");
      return;
    } finally {
      this.enCours.set(false);
    }
    const nom = this.especes().find((e) => e.code === code)?.nom ?? code;
    this.enregistree.emit({ libelle: `${nom} · ${nombreTaille.format(tailleCm)} cm`, gardee: navigator.onLine === false });
  }

  private garderPhoto(photo: Blob): void {
    this.libererApercu();
    this.photo.set(photo);
    // jsdom et les vieux navigateurs n'ont pas d'URL d'objet : la photo est gardée sans vignette.
    if (typeof URL.createObjectURL === 'function') this.apercu.set(URL.createObjectURL(photo));
  }

  private libererApercu(): void {
    const source = this.apercu();
    if (source && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(source);
    this.apercu.set(null);
  }
}

/** La taille saisie en cm (virgule ou point) ; `null` si vide, non numérique, nulle ou démesurée. */
export function lireTaille(texte: string): number | null {
  const propre = texte.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(propre)) return null;
  const valeur = Number(propre);
  return valeur > 0 && valeur <= TAILLE_MAX_CM ? valeur : null;
}
