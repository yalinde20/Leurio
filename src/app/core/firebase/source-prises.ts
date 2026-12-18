import type { Injector } from '@angular/core';
import type { SourcePrises } from '../data/prises.service';

/**
 * Lecture et écriture des prises dans Firestore (`users/{uid}/prises`, PLAN §7) et de leurs photos dans Storage (`users/{uid}/prises/`, PLAN §4). Les règles de `firestore.rules` (`users/{uid}/**`) et de `storage.rules` (`users/{uid}/prises/{fichier}`) autorisent déjà modification et suppression par le propriétaire.
 * `FirebaseService`, `firebase/firestore` et `firebase/storage` ne se chargent qu'à la première utilisation (import dynamique).
 * Le cache local persistant de Firestore (PLAN §4) rend l'écriture et la lecture possibles hors ligne.
 */
export function creerSourcePrisesFirebase(injector: Injector): SourcePrises {
  const firebase = async () => injector.get((await import('./firebase.service')).FirebaseService);
  return {
    async uid() {
      const { auth } = await firebase();
      await auth.authStateReady();
      return auth.currentUser?.uid ?? null;
    },
    ecouter(uid, surChangement, surErreur) {
      let arrete = false;
      let desabonner: () => void = () => undefined;
      void (async () => {
        const { db } = await firebase();
        const { collection, onSnapshot } = await import('firebase/firestore');
        if (arrete) return;
        desabonner = onSnapshot(
          collection(db, 'users', uid, 'prises'),
          { includeMetadataChanges: true },
          (instantane) =>
            surChangement(instantane.docs.map((d) => ({ id: d.id, data: d.data(), enAttente: d.metadata.hasPendingWrites }))),
          surErreur,
        );
      })().catch(surErreur);
      return () => {
        arrete = true;
        desabonner();
      };
    },
    async ajouter(uid, data) {
      const { db } = await firebase();
      const { collection, doc, setDoc } = await import('firebase/firestore');
      // Le setDoc ne se résout qu'à l'accusé du serveur, absent hors ligne : on ne l'attend pas. L'écriture locale est faite
      // (la liste la voit tout de suite) ; un refus du serveur la retire de la liste.
      setDoc(doc(collection(db, 'users', uid, 'prises')), data).catch((erreur: unknown) =>
        console.warn("La prise n'a pas pu être enregistrée sur le serveur.", erreur),
      );
    },
    async envoyerPhoto(uid, photo) {
      const { storage } = await firebase();
      const { getDownloadURL, ref, uploadBytes } = await import('firebase/storage');
      const fichier = ref(storage, `users/${uid}/prises/${crypto.randomUUID()}.jpg`);
      await uploadBytes(fichier, photo, { contentType: photo.type || 'image/jpeg' });
      return getDownloadURL(fichier);
    },
    async modifier(uid, id, data) {
      const { db } = await firebase();
      const { deleteField, doc, updateDoc } = await import('firebase/firestore');
      // Comme `ajouter` : l'accusé du serveur manque hors ligne, on n'attend que l'écriture locale. `null` efface le champ.
      const champs = Object.fromEntries(Object.entries(data).map(([nom, valeur]) => [nom, valeur === null ? deleteField() : valeur]));
      updateDoc(doc(db, 'users', uid, 'prises', id), champs).catch((erreur: unknown) =>
        console.warn("La prise n'a pas pu être modifiée sur le serveur.", erreur),
      );
    },
    async supprimer(uid, id) {
      const { db } = await firebase();
      const { deleteDoc, doc } = await import('firebase/firestore');
      deleteDoc(doc(db, 'users', uid, 'prises', id)).catch((erreur: unknown) =>
        console.warn("La prise n'a pas pu être supprimée sur le serveur.", erreur),
      );
    },
    async supprimerPhoto(url) {
      const { storage } = await firebase();
      const { deleteObject, ref } = await import('firebase/storage');
      await deleteObject(ref(storage, url));
    },
  };
}
