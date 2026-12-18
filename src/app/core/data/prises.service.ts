import { computed, inject, Injectable, InjectionToken, Injector, signal, untracked } from '@angular/core';
import type { SourceTempEau } from '../engine/temperature-eau';
import { creerSourcePrisesFirebase } from '../firebase/source-prises';
import { ConsentementsService } from './consentements.service';
import { jourParis } from './date-paris';
import { SOURCE_PRISES_ANONYMES } from './prises-anonymes';
import { compresserPhoto, EchecEnvoiPhoto, SOURCE_PHOTO } from './photo-leurre';

/** Les conditions du moment d'une prise (PLAN §7) ; un champ indisponible vaut `null`. */
export interface ConditionsPrise {
  tempEau: number | null;
  sourceTempEau: SourceTempEau | null;
  pression: number | null;
  nuages: number | null;
  vent: number | null;
  lune: string;
}

/** Une prise (PLAN §7 : `users/{uid}/prises`). `enAttente` : écrite en local, pas encore confirmée par le serveur. */
export interface Prise {
  id: string;
  espece: string;
  tailleCm: number;
  lureId?: string;
  typeId?: string;
  techniqueId?: string;
  /** Adresse de la photo dans Storage (`users/{uid}/prises/`), absente sans photo. */
  photoUrl?: string;
  /** L'instant de la prise, en millisecondes. */
  date: number;
  lieu: string;
  lat: number;
  lng: number;
  spotId?: string;
  departement?: string;
  /** `null` : conditions inconnues. */
  conditions: ConditionsPrise | null;
  createdAt: number;
  enAttente: boolean;
}

/** Ce que le pêcheur saisit : seuls l'espèce et la taille sont obligatoires. */
export interface SaisiePrise {
  espece: string;
  tailleCm: number;
  lureId?: string;
  typeId?: string;
  techniqueId?: string;
  photo?: Blob;
}

/**
 * Ce que le pêcheur peut changer d'une prise (US 69) : le moment, le lieu et les conditions enregistrés ne changent jamais.
 * `photo` : `undefined` garde la photo, un `Blob` la remplace, `null` la retire. Un leurre absent efface le leurre.
 */
export interface ModificationPrise {
  espece: string;
  tailleCm: number;
  lureId?: string;
  typeId?: string;
  techniqueId?: string;
  photo?: Blob | null;
}

/** Ce que l'écran sait déjà : le moment, le lieu et les conditions, enregistrés sans autre saisie. */
export interface ContextePrise {
  date: Date;
  lieu: string;
  lat: number;
  lng: number;
  spotId?: string;
  departement?: string;
  conditions: ConditionsPrise | null;
}

/** Un document Firestore lu tel quel. */
export interface DocumentPrise {
  id: string;
  data: unknown;
  enAttente: boolean;
}

/** Ce que le service lit et écrit dans Firebase (remplacé par un double dans les tests). */
export interface SourcePrises {
  /** L'identifiant de l'utilisateur connecté, `null` sans compte. */
  uid(): Promise<string | null>;
  /** Appelle `surChangement` avec tous les documents de `users/{uid}/prises` à chaque changement. Rend le désabonnement. */
  ecouter(uid: string, surChangement: (documents: DocumentPrise[]) => void, surErreur: (erreur: unknown) => void): () => void;
  /** Crée un document ; résout dès l'écriture locale, sans attendre le serveur. */
  ajouter(uid: string, data: Record<string, unknown>): Promise<void>;
  /** Envoie une photo dans `users/{uid}/prises/` de Storage et rend son adresse de téléchargement. Sans cache hors ligne. */
  envoyerPhoto(uid: string, photo: Blob): Promise<string>;
  /** Fusionne `data` dans le document (`null` efface le champ) ; résout dès l'écriture locale, sans attendre le serveur. */
  modifier(uid: string, id: string, data: Record<string, unknown>): Promise<void>;
  /** Supprime le document ; résout dès l'écriture locale, sans attendre le serveur. */
  supprimer(uid: string, id: string): Promise<void>;
  /** Supprime une photo de Storage à partir de son adresse de téléchargement. Peut rejeter : l'appelant n'en dépend pas. */
  supprimerPhoto(url: string): Promise<void>;
}

export const SOURCE_PRISES = new InjectionToken<SourcePrises>('SOURCE_PRISES', {
  providedIn: 'root',
  factory: () => creerSourcePrisesFirebase(inject(Injector)),
});

const estTexte = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const estNombre = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const nombreOuNull = (v: unknown): number | null => (estNombre(v) ? v : null);

/** La date d'une prise : un nombre de millisecondes ou une chaîne ISO. */
function enInstant(valeur: unknown): number | null {
  if (estNombre(valeur)) return valeur;
  if (typeof valeur === 'string') {
    const instant = Date.parse(valeur);
    return Number.isNaN(instant) ? null : instant;
  }
  return null;
}

function enConditions(valeur: unknown): ConditionsPrise | null {
  if (valeur === null || typeof valeur !== 'object') return null;
  const { tempEau, sourceTempEau, pression, nuages, vent, lune } = valeur as Record<string, unknown>;
  return {
    tempEau: nombreOuNull(tempEau),
    sourceTempEau: estTexte(sourceTempEau) ? (sourceTempEau as SourceTempEau) : null,
    pression: nombreOuNull(pression),
    nuages: nombreOuNull(nuages),
    vent: nombreOuNull(vent),
    lune: estTexte(lune) ? lune : '',
  };
}

/** Un document mal formé (champ manquant ou d'un autre type) est ignoré. */
function enPrise({ id, data, enAttente }: DocumentPrise): Prise | null {
  const d = (data ?? {}) as Record<string, unknown>;
  const date = enInstant(d['date']);
  if (!estTexte(d['espece']) || !estNombre(d['tailleCm']) || date === null || !estTexte(d['lieu']) || !estNombre(d['lat']) || !estNombre(d['lng']) || !estNombre(d['createdAt'])) {
    return null;
  }
  const prise: Prise = {
    id,
    espece: d['espece'],
    tailleCm: d['tailleCm'],
    date,
    lieu: d['lieu'],
    lat: d['lat'],
    lng: d['lng'],
    conditions: enConditions(d['conditions']),
    createdAt: d['createdAt'],
    enAttente,
  };
  for (const champ of ['lureId', 'typeId', 'techniqueId', 'photoUrl', 'spotId', 'departement'] as const) {
    const valeur = d[champ];
    if (estTexte(valeur)) prise[champ] = valeur;
  }
  return prise;
}

/** Les prises de l'utilisateur (PLAN §7), lues en continu (cache Firestore compris, PLAN §4). */
@Injectable({ providedIn: 'root' })
export class PrisesService {
  private readonly source = inject(SOURCE_PRISES);
  private readonly sourcePhoto = inject(SOURCE_PHOTO);
  private readonly sourceAnonyme = inject(SOURCE_PRISES_ANONYMES);
  private readonly consentements = inject(ConsentementsService);
  private readonly _prises = signal<Prise[] | null>(null);
  private demarre = false;
  private arreter: (() => void) | null = null;
  private readonly _erreurLecture = signal(false);
  /** Vrai quand la lecture des prises a échoué (carnet : « Impossible de charger ton carnet. »). */
  readonly erreurLecture = this._erreurLecture.asReadonly();

  /**
   * `null` tant que le premier instantané n'est pas arrivé ; ensuite la plus récente d'abord.
   * La lecture ne démarre qu'à la première lecture de la liste ou à la première prise notée.
   */
  readonly prises = computed(() => {
    untracked(() => this.suivre());
    return this._prises();
  });

  /**
   * Rejette sans utilisateur connecté. Résout dès l'écriture locale : hors ligne, le serveur confirmera plus tard.
   * Une photo est compressée puis envoyée avant l'écriture ; hors ligne elle n'est pas envoyée (pas de cache Storage, PLAN §4) et la prise
   * est écrite sans elle. Si l'envoi échoue en ligne, rien n'est écrit.
   */
  async noter(saisie: SaisiePrise, contexte: ContextePrise): Promise<void> {
    this.suivre();
    const uid = await this.source.uid();
    if (uid === null) throw new Error('Aucun utilisateur connecté');
    const photoUrl = saisie.photo && this.sourcePhoto.enLigne() ? await this.envoyerPhoto(uid, saisie.photo) : undefined;
    await this.source.ajouter(uid, {
      espece: saisie.espece,
      tailleCm: saisie.tailleCm,
      ...(saisie.lureId ? { lureId: saisie.lureId } : {}),
      ...(saisie.typeId ? { typeId: saisie.typeId } : {}),
      ...(saisie.techniqueId ? { techniqueId: saisie.techniqueId } : {}),
      ...(photoUrl ? { photoUrl } : {}),
      date: contexte.date.getTime(),
      lieu: contexte.lieu,
      lat: contexte.lat,
      lng: contexte.lng,
      ...(contexte.spotId ? { spotId: contexte.spotId } : {}),
      ...(contexte.departement ? { departement: contexte.departement } : {}),
      conditions: contexte.conditions,
      createdAt: Date.now(),
    });
    void this.partagerAnonymement(saisie, contexte);
  }

  /**
   * US 333 : un document `prisesAnonymes` (espèce, taille, type de leurre, conditions arrondies à l'entier, jour), sans uid, lieu, coordonnées ni photo,
   * seulement avec le consentement au partage anonyme. Sans l'attendre : un échec ne gêne jamais la prise.
   */
  private async partagerAnonymement(saisie: SaisiePrise, contexte: ContextePrise): Promise<void> {
    try {
      await this.consentements.charger();
      if (!this.consentements.partageAnonyme()) return;
      const c = contexte.conditions;
      await this.sourceAnonyme.envoyer({
        espece: saisie.espece,
        tailleCm: saisie.tailleCm,
        ...(saisie.typeId ? { typeId: saisie.typeId } : {}),
        conditions: c
          ? {
              tempEau: c.tempEau === null ? null : Math.round(c.tempEau),
              vent: c.vent === null ? null : Math.round(c.vent),
              pression: c.pression === null ? null : Math.round(c.pression),
              nuages: c.nuages === null ? null : Math.round(c.nuages),
              lune: c.lune,
              ...(contexte.departement ? { departement: contexte.departement } : {}),
            }
          : null,
        date: jourParis(contexte.date),
      });
    } catch (erreur) {
      console.warn("La prise n'a pas pu être partagée anonymement.", erreur);
    }
  }

  /**
   * Rejette sans utilisateur connecté. Seuls l'espèce, la taille, le leurre et la photo sont écrits (US 69). Une nouvelle photo est envoyée
   * avant l'écriture (hors ligne elle est ignorée et l'ancienne reste) ; l'ancienne photo est supprimée de Storage après l'écriture, sans
   * l'attendre et sans que son échec n'empêche rien.
   */
  async modifier(id: string, saisie: ModificationPrise): Promise<void> {
    this.suivre();
    const uid = await this.source.uid();
    if (uid === null) throw new Error('Aucun utilisateur connecté');
    const ancienne = this._prises()?.find((p) => p.id === id)?.photoUrl;
    const nouvelle = saisie.photo && this.sourcePhoto.enLigne() ? await this.envoyerPhoto(uid, saisie.photo) : undefined;
    await this.source.modifier(uid, id, {
      espece: saisie.espece,
      tailleCm: saisie.tailleCm,
      lureId: saisie.lureId ?? null,
      typeId: saisie.typeId ?? null,
      techniqueId: saisie.techniqueId ?? null,
      ...(nouvelle ? { photoUrl: nouvelle } : saisie.photo === null ? { photoUrl: null } : {}),
    });
    if (ancienne && (nouvelle || saisie.photo === null)) void this.supprimerPhoto(ancienne);
  }

  /** Rejette sans utilisateur connecté. Supprime le document puis sa photo (si elle existe) sans attendre Storage (hors ligne il ne répond pas) ; l'échec de la photo n'empêche rien. */
  async supprimer(id: string): Promise<void> {
    this.suivre();
    const uid = await this.source.uid();
    if (uid === null) throw new Error('Aucun utilisateur connecté');
    const photo = this._prises()?.find((p) => p.id === id)?.photoUrl;
    await this.source.supprimer(uid, id);
    if (photo) void this.supprimerPhoto(photo);
  }

  /** Relance la lecture après une erreur. */
  reessayer(): void {
    this.arreter?.();
    this.arreter = null;
    this.demarre = false;
    this._erreurLecture.set(false);
    this.suivre();
  }

  private async supprimerPhoto(url: string): Promise<void> {
    try {
      await this.source.supprimerPhoto(url);
    } catch (erreur) {
      console.warn("La photo n'a pas pu être supprimée.", erreur);
    }
  }

  private async envoyerPhoto(uid: string, photo: Blob): Promise<string> {
    try {
      return await this.source.envoyerPhoto(uid, await compresserPhoto(photo));
    } catch (erreur) {
      throw new EchecEnvoiPhoto(erreur);
    }
  }

  private suivre(): void {
    if (this.demarre) return;
    this.demarre = true;
    void this.source.uid().then(
      (uid) => {
        if (uid === null) {
          this._prises.set([]);
          return;
        }
        this.arreter = this.source.ecouter(
          uid,
          (documents) => {
            this._erreurLecture.set(false);
            this._prises.set(
              documents
                .map(enPrise)
                .filter((p): p is Prise => p !== null)
                .sort((a, b) => b.createdAt - a.createdAt),
            );
          },
          (erreur) => this.echecLecture(erreur),
        );
      },
      (erreur: unknown) => this.echecLecture(erreur),
    );
  }

  private echecLecture(erreur: unknown): void {
    console.warn("Les prises n'ont pas pu être lues.", erreur);
    this._erreurLecture.set(true);
  }
}
