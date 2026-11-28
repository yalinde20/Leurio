import { jourEtHeure, libelleReglette, mentionMoment, minutesDuJour, momentDePas, momentValide, motDuJour, pasValidesDuJour } from './moment-format';

// Lundi 9 novembre 2026, 14 h à Paris (UTC+1).
const MAINTENANT = new Date('2026-11-09T13:00:00Z');

describe('moment-format (US 82, réglette de l\'US 296)', () => {
  describe('momentDePas (les cas de la réglette sont aussi dans moment-reglette-format.spec.ts)', () => {
    it("given le passage à l'heure d'hiver (25 octobre 2026, jour de 25 h), when je prends des pas, then l'heure de Paris est respectée", () => {
      const veille = new Date('2026-10-24T12:00:00Z');
      expect(momentDePas('demain', 2, veille).toISOString()).toBe('2026-10-24T23:00:00.000Z'); // 1 h CEST
      expect(momentDePas('apres-demain', 14, veille).toISOString()).toBe('2026-10-26T06:00:00.000Z'); // 7 h CET
    });

    it("given un pas, when je le relis, then les minutes du jour de Paris sont celles du pas", () => {
      expect(minutesDuJour(momentDePas('demain', 15, MAINTENANT))).toBe(450); // 7 h 30
      expect(minutesDuJour(momentDePas('aujourdhui', 0, MAINTENANT))).toBe(0);
    });
  });

  describe('momentValide', () => {
    it('given un moment passé ou égal à maintenant, then il est refusé', () => {
      expect(momentValide(new Date('2026-11-09T07:00:00Z'), MAINTENANT)).toBe(false);
      expect(momentValide(MAINTENANT, MAINTENANT)).toBe(false);
    });

    it('given un moment futur dans les 48 h, then il est accepté, bornes comprises', () => {
      expect(momentValide(new Date('2026-11-09T14:00:00Z'), MAINTENANT)).toBe(true);
      expect(momentValide(new Date('2026-11-11T13:00:00Z'), MAINTENANT)).toBe(true);
    });

    it('given un moment à plus de 48 h, then il est refusé', () => {
      expect(momentValide(new Date('2026-11-11T22:00:00Z'), MAINTENANT)).toBe(false);
    });
  });

  describe('pasValidesDuJour', () => {
    // Lundi 9 novembre 2026, 14 h à Paris : le prochain pas d'aujourd'hui est 14 h 30 (pas 29).
    it("given aujourd'hui à 14 h, when je cherche les pas à venir, then ils vont de 14 h 30 à 23 h 30", () => {
      const pas = pasValidesDuJour('aujourdhui', MAINTENANT);
      expect(pas[0]).toBe(29);
      expect(pas.at(-1)).toBe(47);
    });

    it('given demain, when je cherche les pas à venir, then toute la journée est permise', () => {
      expect(pasValidesDuJour('demain', MAINTENANT)).toHaveLength(48);
    });

    it('given après-demain, when je cherche les pas à venir, then la limite des 48 h coupe la journée à 14 h', () => {
      const pas = pasValidesDuJour('apres-demain', MAINTENANT);
      expect(pas[0]).toBe(0);
      expect(pas.at(-1)).toBe(28);
    });

    it('given 23 h 45, when je cherche les pas à venir, then il ne reste rien pour aujourd\'hui', () => {
      expect(pasValidesDuJour('aujourdhui', new Date('2026-11-09T22:45:00Z'))).toEqual([]);
    });
  });

  describe('libellés', () => {
    it('given des moments, when je les formate, then la mention est en minuscules et porte les minutes non nulles', () => {
      const demain7h = new Date('2026-11-10T06:00:00Z');
      const apresDemain6h = new Date('2026-11-11T05:00:00Z');
      expect(mentionMoment(demain7h, MAINTENANT)).toBe('demain 7 h');
      expect(mentionMoment(apresDemain6h, MAINTENANT)).toBe('après-demain 6 h');
      expect(mentionMoment(new Date('2026-11-10T06:30:00Z'), MAINTENANT)).toBe('demain 7 h 30');
    });

    it('given un moment, when je cherche son jour, then motDuJour et jourEtHeure suivent le jour de Paris', () => {
      expect(motDuJour(MAINTENANT, MAINTENANT)).toBe("aujourd'hui");
      expect(motDuJour(new Date('2026-11-10T21:00:00Z'), MAINTENANT)).toBe('demain');
      expect(jourEtHeure(new Date('2026-11-11T05:00:00Z'), MAINTENANT)).toEqual({ jour: 'apres-demain', heure: 6 });
      expect(jourEtHeure(new Date('2026-11-12T12:00:00Z'), MAINTENANT)).toBeNull();
    });

    it('given un moment hors des trois jours, when je le formate pour la réglette, then le libellé dit le jour de la semaine', () => {
      expect(libelleReglette(new Date('2026-11-12T12:00:00Z'), MAINTENANT)).toBe('jeudi 13 h');
    });

    it("given aujourd'hui, when je franchis midi et 18 h, then le libellé passe de « Ce matin » à « Cet après-midi » puis « Ce soir »", () => {
      const a = (iso: string) => libelleReglette(new Date(iso), new Date('2026-11-09T05:00:00Z'));
      expect(a('2026-11-09T10:30:00Z')).toBe('Ce matin 11 h 30');
      expect(a('2026-11-09T11:00:00Z')).toBe('Cet après-midi 12 h');
      expect(a('2026-11-09T16:30:00Z')).toBe('Cet après-midi 17 h 30');
      expect(a('2026-11-09T17:00:00Z')).toBe('Ce soir 18 h');
    });
  });
});
