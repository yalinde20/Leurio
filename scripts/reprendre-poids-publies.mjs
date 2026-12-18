// Reprise des poids publiés (US 71) : deploy.yml reconstruit le site à chaque fusion sur main, mais
// public/poids-publies.json (ignoré par git) n'est produit que par poids-moteur.yml. Sans reprise, un déploiement
// ferait disparaître la dernière publication. Ce script télécharge le fichier déjà publié et ne le garde dans
// public/poids-publies.json que s'il est du JSON valide (un objet). Il ne fait JAMAIS échouer le déploiement :
// fichier absent, réseau en panne ou contenu illisible = on continue sans (l'app retombe sur les poids embarqués).
// Usage : node scripts/reprendre-poids-publies.mjs <url> [destination]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

const DELAI_MS = 20_000;

/** Rend `true` si le fichier publié a été repris dans `destination`, `false` sinon. Ne rejette jamais. */
export async function reprendrePoidsPublies({ url, destination, delaiMs = DELAI_MS, lireUrl = fetch }) {
  try {
    const reponse = await lireUrl(url, { signal: AbortSignal.timeout(delaiMs) });
    if (!reponse.ok) return false;
    const texte = await reponse.text();
    const json = JSON.parse(texte);
    if (json === null || typeof json !== 'object' || Array.isArray(json)) return false;
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, texte);
    return true;
  } catch {
    return false;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [url, destination = 'public/poids-publies.json'] = process.argv.slice(2);
  const repris = url ? await reprendrePoidsPublies({ url, destination }) : false;
  console.log(repris ? `Poids publiés repris depuis ${url}.` : 'Aucun poids publié repris : le build continue sans.');
}
