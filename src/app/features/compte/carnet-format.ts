/** « Aucune prise », « 1 prise » ou « 12 prises » : sous « Carnet de prises » (Compte) et sous le titre du carnet. */
export function libelleNombrePrises(nombre: number): string {
  if (nombre <= 0) return 'Aucune prise';
  return nombre === 1 ? '1 prise' : `${nombre} prises`;
}
