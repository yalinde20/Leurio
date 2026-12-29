import { Routes } from '@angular/router';
import { onboardingAFaire, onboardingTermine } from './features/onboarding/onboarding.guards';

// L'onboarding (plein écran, au premier lancement), puis la coquille des écrans (Conseil, Boîte, Spots, Compte) ; toute autre URL (y compris la racine) ouvre le Conseil.
export const routes: Routes = [
  {
    path: 'onboarding',
    canActivate: [onboardingAFaire],
    loadComponent: () => import('./features/onboarding/onboarding.page').then((m) => m.OnboardingPage),
  },
  {
    path: '',
    canActivate: [onboardingTermine],
    loadComponent: () => import('./shared/coquille/coquille.component').then((m) => m.CoquilleComponent),
    children: [
      {
        path: 'conseil',
        loadComponent: () => import('./features/conseil/conseil.page').then((m) => m.ConseilPage),
        // Le détail du conseil (le combo : fiche et geste pas à pas) s'ouvre dans l'écran « Conseil », qui reste vivant : son état est gardé au retour.
        children: [
          {
            path: 'detail/:rang',
            loadComponent: () => import('./features/conseil/conseil-detail.page').then((m) => m.ConseilDetailPage),
          },
        ],
      },
      { path: 'boite', loadComponent: () => import('./features/boite/boite.page').then((m) => m.BoitePage) },
      {
        path: 'spots',
        loadComponent: () => import('./features/spots/spots.page').then((m) => m.SpotsPage),
        // Le « moment idéal » d'un spot et ses « prochains jours » s'ouvrent dans l'écran « Mes spots », qui reste vivant : le spot reste choisi au retour.
        children: [
          { path: ':id/moment', loadComponent: () => import('./features/spots/moment-ideal.page').then((m) => m.MomentIdealPage) },
          { path: ':id/jours', loadComponent: () => import('./features/spots/prochains-jours.page').then((m) => m.ProchainsJoursPage) },
          // Un jour ouvert depuis la liste : le même écran, à cette date.
          { path: ':id/jours/:jour', loadComponent: () => import('./features/spots/moment-ideal.page').then((m) => m.MomentIdealPage) },
        ],
      },
      {
        path: 'compte',
        loadComponent: () => import('./features/compte/compte.page').then((m) => m.ComptePage),
        // « Carnet de prises », « Préférences », « Thème », « Consentements », « À propos et sources » et « Confidentialité » s'ouvrent dans l'écran « Compte », comme le détail dans « Conseil ».
        children: [
          { path: 'preferences', loadComponent: () => import('./features/compte/preferences.page').then((m) => m.PreferencesPage) },
          { path: 'theme', loadComponent: () => import('./features/compte/theme.page').then((m) => m.ThemePage) },
          { path: 'consentements', loadComponent: () => import('./features/compte/consentements.page').then((m) => m.ConsentementsPage) },
          { path: 'carnet', loadComponent: () => import('./features/compte/carnet.page').then((m) => m.CarnetPage) },
          { path: 'a-propos', loadComponent: () => import('./features/compte/a-propos.page').then((m) => m.AProposPage) },
          {
            path: 'confidentialite',
            loadComponent: () => import('./features/compte/confidentialite.page').then((m) => m.ConfidentialitePage),
          },
        ],
      },
      { path: '', pathMatch: 'full', redirectTo: 'conseil' },
    ],
  },
  { path: '**', redirectTo: 'conseil' },
];
