// Interface texts in English and French. The language follows the system (navigator.language).
// To force one: localStorage.setItem('hx-lang', '"en"') or '"fr"' in the main window's console.
'use strict';
const TEXTS = {
  en: {
    pickHint: 'Apps to show side by side', show: 'Show', group: 'Group', aiGroup: 'AI', rename: 'Rename', ungroup: 'Ungroup',
    hideBar: 'Hide the sidebar', showBar: 'Show the sidebar', prevScreen: 'Previous screen', nextScreen: 'Next screen', forget: 'Forget (Delete)',
    back: 'Back', forward: 'Forward', reload: 'Reload', openBrowser: 'Open in your web browser',
    maximize: 'Maximize / restore', close: 'Close'
  },
  fr: {
    pickHint: 'Applis à afficher côte à côte', show: 'Afficher', group: 'Groupe', aiGroup: 'IA', rename: 'Renommer', ungroup: 'Défaire le groupe',
    hideBar: 'Cacher la barre', showBar: 'Afficher la barre', prevScreen: 'Écran précédent', nextScreen: 'Écran suivant', forget: 'Oublier (Suppr)',
    back: 'Précédent', forward: 'Suivant', reload: 'Recharger', openBrowser: 'Ouvrir dans votre navigateur',
    maximize: 'Agrandir / rétablir', close: 'Fermer'
  }
};
function lang() {
  try { const forced = JSON.parse(localStorage.getItem('hx-lang')); if (TEXTS[forced]) return forced; } catch { }
  return /^fr/i.test(navigator.language || '') ? 'fr' : 'en';
}
module.exports = key => (TEXTS[lang()] || TEXTS.en)[key] || TEXTS.en[key] || key;
