// Les styles communs à « Moment idéal » et « Prochains jours » (US 125 et 126).
export const STYLES_ECRAN_SPOT = `
    ion-toolbar {
      --background: var(--lr-fond);
      --border-width: 0;
      --padding-start: 0;
      --padding-end: 0;
    }
    ion-content {
      --background: var(--lr-fond);
    }
    h1,
    h2,
    p,
    ul {
      margin: 0;
    }
    ul {
      padding: 0;
      list-style: none;
    }
    svg {
      flex: none;
      width: 22px;
      height: 22px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.75;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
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
      font: 700 30px/32px var(--lr-police-titre);
      color: var(--lr-texte);
    }
    .lbl {
      font: 600 13px/18px var(--lr-police-titre);
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--lr-texte-secondaire);
    }
    .page {
      display: flex;
      flex-direction: column;
      gap: 16px;
      padding: 4px 20px max(34px, env(safe-area-inset-bottom));
      font: 500 16px/1.4 var(--lr-police-texte);
      color: var(--lr-texte);
    }
    .lecteur-ecran {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    .maj {
      margin-top: -6px;
      font-size: 15px;
      color: var(--lr-texte-secondaire);
    }
    .maj.attention {
      color: var(--lr-texte);
      font-weight: 600;
    }
    h2 {
      margin-bottom: 6px;
      font: 700 22px/28px var(--lr-police-titre);
    }
    .jauge {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 4px;
    }
    .jauge i {
      height: 8px;
      border-radius: 4px;
      background: var(--lr-bordure);
    }
    .n1 i:nth-child(-n + 1),
    .n2 i:nth-child(-n + 2) {
      background: var(--lr-texte-secondaire);
    }
    .n3 i {
      background: var(--lr-ok);
    }
    .mention {
      font-size: 14px;
      color: var(--lr-texte-secondaire);
    }
    .page > app-lien-federation {
      margin-top: -16px;
    }
    .message {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 20px 18px;
      border: 1.5px solid var(--lr-bordure);
      border-radius: 18px;
      background: var(--lr-surface);
    }
    .message h2 {
      margin: 0;
      font: 700 28px/32px var(--lr-police-titre);
    }
    .message.ferme {
      border-color: var(--lr-danger);
    }
    .message.ferme h2 {
      color: var(--lr-danger);
    }
    .attente {
      display: flex;
      align-items: center;
      min-height: 48px;
      color: var(--lr-texte-secondaire);
    }
    .reessayer {
      height: 56px;
      margin-top: 8px;
      border: 0;
      border-radius: 14px;
      background: var(--lr-primaire);
      color: var(--lr-sur-primaire);
      font: 700 17px var(--lr-police-texte);
    }
`;
