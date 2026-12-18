import { inject, InjectionToken, Injector } from '@angular/core';
import { creerSourcePrisesAnonymesFirebase } from '../firebase/source-prises-anonymes';

/** Création d'un document de la collection `prisesAnonymes` (PLAN §7, US 333). Ne rejette jamais : hors ligne, l'écriture attend le réseau. */
export interface SourcePrisesAnonymes {
  envoyer(prise: Record<string, unknown>): Promise<void>;
}

export const SOURCE_PRISES_ANONYMES = new InjectionToken<SourcePrisesAnonymes>('SOURCE_PRISES_ANONYMES', {
  providedIn: 'root',
  factory: () => creerSourcePrisesAnonymesFirebase(inject(Injector)),
});
