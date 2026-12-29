import reglages from '../../../assets/data/moment-ideal.json';
import especesReelles from '../../../assets/data/species.json';
import type { Espece, ReglagesMomentIdeal } from '../../core/data/catalog.types';
import { calculerMomentIdeal, HeurePrevue } from '../../core/engine/moment-ideal';
import { heuresLegales } from '../../core/regulation/legal-hours';
import { attenteCreneau, auNom, duNom, leNom, messageFermeture, mentionPrevisions, raisonsDe } from './moment-ideal-format';

const espece = (nom: string, genre: 'm' | 'f') => ({ nom, genre }) as Espece;
const a = (heure: string) => new Date(`2026-10-24T${heure}:00Z`);

describe('articles et élisions (US 125)', () => {
  it.each([
    ['Sandre', 'm', 'le sandre', 'du sandre', 'au sandre'],
    ['Perche', 'f', 'la perche', 'de la perche', 'à la perche'],
    ['Aspe', 'm', 'l’aspe', 'de l’aspe', 'à l’aspe'],
  ] as const)('%s', (nom, genre, le, du, au) => {
    const e = espece(nom, genre);
    expect([leNom(e), duNom(e), auNom(e)]).toEqual([le, du, au]);
  });

  it('accorde la fermeture au féminin', () => {
    const message = messageFermeture({ type: 'espece', fin: new Date(2027, 3, 23) }, espece('Perche', 'f'));
    expect(message.titre).toBe('Pêche de la perche fermée aujourd’hui');
    expect(message.texte).toContain('la perche est fermée jusqu’au vendredi 23 avril 2027');
  });
});

describe('attenteCreneau', () => {
  const creneau = (debut: string, fin: string) => ({ debut: a(debut), fin: a(fin), pointe: null as never });

  it.each([
    ['13:00', 'dans 40 min'],
    ['14:20', 'dans 2 h'],
    ['14:25', 'dans 2 h 05'],
    ['12:20', 'en ce moment'],
  ])('un début à %s vu à 12:20 : « %s »', (debut, attendu) => {
    expect(attenteCreneau(creneau(debut, '15:00'), a('12:20'), a('17:28'))).toBe(attendu);
  });
});

describe('mentionPrevisions', () => {
  it('dit l’heure pleine de la lecture, et d’où viennent les prévisions', () => {
    expect(mentionPrevisions(a('05:47'), false, false)).toBe('Prévisions du 24/10 à 7 h');
    expect(mentionPrevisions(a('05:47'), true, false)).toBe('Prévisions mises à jour le 24/10 à 7 h');
    expect(mentionPrevisions(a('05:47'), true, true)).toBe('Hors ligne : prévisions mises à jour le 24/10 à 7 h');
  });
});

/** La raison « Lumière » de la pointe (ou de la première tranche) du 24/10, avec le vrai contenu. */
function lumiere(code: string, heureUtc: string, { nuages = 0, depuis = 'creneau' } = {}): string {
  const soleil = { lever: new Date('2026-10-24T06:33:37Z'), coucher: new Date('2026-10-24T16:58:14Z') };
  const espece = especesReelles.find((e) => e.code === code) as unknown as Espece;
  const maintenant = a(heureUtc);
  const previsions: HeurePrevue[] = Array.from({ length: 24 }, (_, i) => ({
    heure: new Date(Date.UTC(2026, 9, 24, i)),
    nuages,
    vent: 15,
    pressionTendance48h: -7,
  }));
  const r = calculerMomentIdeal({
    maintenant,
    heuresLegales: heuresLegales(soleil)!,
    soleil,
    previsions,
    tempEau: 18,
    espece,
    reglages: reglages as ReglagesMomentIdeal,
    seuils: { seuilPression: 5, seuilCielCouvert: 70 },
  });
  if (r.statut !== 'creneau' && r.statut !== 'aucun') throw new Error(r.statut);
  const tranche = depuis === 'creneau' && r.statut === 'creneau' ? r.creneau.pointe : r.tranches[0];
  const contexte = { espece, reglages: reglages as ReglagesMomentIdeal, seuilPression: 5, maintenant, soleil, tempEau: 18, unites: 'metriques' as const };
  return raisonsDe(tranche, contexte)[0].texte;
}

describe('raison « Lumière » (US 125)', () => {
  // 05:00Z = 7 h à Paris : la première tranche est avant le lever.
  it.each([
    ['SIL', 'elle est encore douce, et le silure est plus actif quand la lumière est faible.'],
    ['CHE', 'elle est encore douce, et le chevesne monte plus volontiers quand la lumière est douce.'],
  ])('le matin en lumière faible (%s)', (code, attendu) => {
    expect(lumiere(code, '05:00', { depuis: 'maintenant' })).toBe(attendu);
  });

  it('le matin en lumière moyenne (brochet à 11 h)', () => {
    expect(lumiere('BRO', '09:00', { depuis: 'maintenant' })).toBe('elle est encore douce, et le brochet chasse mieux quand la lumière est faible.');
  });

  it('le soir en lumière moyenne (brochet à 16 h)', () => {
    expect(lumiere('BRO', '14:00', { depuis: 'maintenant' })).toBe('elle est déjà plus douce, et le brochet chasse mieux quand la lumière est faible.');
  });

  it.each([
    ['BRO', 'le ciel est couvert, et le brochet chasse mieux quand la lumière est faible.'],
    ['BBG', 'le ciel est couvert, et le black-bass chasse plus volontiers quand la lumière est douce.'],
    ['PER', 'le ciel est couvert, mais la perche chasse à vue.'],
  ])('sous un ciel couvert (%s)', (code, attendu) => {
    expect(lumiere(code, '12:20', { nuages: 90 })).toBe(attendu);
  });

  it.each([
    ['à venir, vue à 14 h 20', '12:20', 'elle baisse à partir de 17 h, et'],
    ['déjà commencée, à 18 h 20', '16:20', 'elle baisse, et'],
    ['après le coucher, à 19 h 05', '17:05', 'elle est faible, et'],
  ])('le soir en lumière faible, pointe %s', (_cas, heure, constat) => {
    expect(lumiere('SAN', heure)).toBe(`${constat} le sandre chasse surtout quand il fait sombre.`);
  });
});

describe('raison « Lumière » d’un créneau « Moyen » (US 126)', () => {
  // 10:00Z = midi à Paris : la première tranche est en plein jour, la lumière la moins bonne pour le sandre.
  it('given le plein jour et une espèce qui le fuit, when on donne la raison, then elle s’oppose à son habitude', () => {
    expect(lumiere('SAN', '10:00', { depuis: 'debut' })).toBe('il fait bien jour, mais le sandre chasse surtout quand il fait sombre.');
  });
});
