import { Couleur, TypeLeurre } from '../../core/data/catalog.service';
import { ConditionsPrise } from '../../core/data/prises.service';
import { Leurre } from '../../core/data/tackle-box.service';
import { Unites } from '../../shared/unites';
import { formaterTaille } from './conseil-format';
import { formaterHeure, formaterTempEau, formaterVent, motCiel } from './conditions-format';

const nombre = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const jourParis = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' });
const dateLongue = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'short' });

/** « Eau 11,6 °C · 1 012 hPa · nuageux · vent 14 km/h · lune premier croissant », sans les parties inconnues ; `null` quand rien n'est connu. */
export function resumerConditions(conditions: ConditionsPrise | null, unites: Unites = 'metriques'): string | null {
  if (!conditions) return null;
  const parties: string[] = [];
  if (conditions.tempEau !== null) parties.push(`Eau ${formaterTempEau(conditions.tempEau, unites)}`);
  if (conditions.pression !== null) parties.push(`${nombre.format(conditions.pression)} hPa`);
  if (conditions.nuages !== null) parties.push(motCiel(conditions.nuages).toLowerCase());
  if (conditions.vent !== null) parties.push(`vent ${formaterVent(conditions.vent)}`);
  if (conditions.lune) parties.push(`lune ${conditions.lune.toLowerCase()}`);
  return parties.length > 0 ? parties.join(' · ') : null;
}

/** « Aujourd'hui, 9 h 05 », « Hier, 7 h 30 » ou « Samedi 6 déc., 16 h 10 », à l'heure de Paris. */
export function quandPrise(date: Date, maintenant: Date = new Date()): string {
  const heure = formaterHeure(date);
  const jour = (d: Date) => Date.parse(`${jourParis.format(d)}T00:00:00Z`);
  const ecart = Math.round((jour(maintenant) - jour(date)) / 86_400_000);
  if (ecart === 0) return `Aujourd'hui, ${heure}`;
  if (ecart === 1) return `Hier, ${heure}`;
  const texte = dateLongue.format(date);
  return `${texte.charAt(0).toUpperCase()}${texte.slice(1)}, ${heure}`;
}

/** « Shad 10 cm gardon » : le type, la taille (selon les unités) et la couleur d'un leurre de la boîte. */
export function libelleLeurre(leurre: Leurre, types: TypeLeurre[], couleurs: Couleur[], unites: Unites = 'metriques'): string {
  const type = types.find((t) => t.id === leurre.typeId)?.nom ?? leurre.typeId;
  const couleur = couleurs.find((c) => c.id === leurre.couleur)?.nom ?? leurre.couleur;
  return `${type} ${formaterTaille({ valeur: leurre.tailleCm, unite: 'cm' }, unites)} ${couleur.toLowerCase()}`;
}
