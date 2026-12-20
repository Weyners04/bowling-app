// Point d'entrée de la lecture photo gratuite : Tesseract n'est chargé qu'au premier usage.
import { scanSheet } from './scanSheet';

async function loadImage(file) {
  if (window.createImageBitmap) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      // Navigateur sans l'option : on passe par une balise image
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Lit une photo d'écran de score : { players: [{ name, frames, confident, readScore }] }
export async function readScorePhoto(file, onProgress) {
  const [tesseract, image] = await Promise.all([import('tesseract.js'), loadImage(file)]);
  const base = new URL(`${process.env.PUBLIC_URL || ''}/tesseract/`, window.location.href).href;
  return scanSheet(image, {
    tesseract: tesseract.default || tesseract,
    paths: { workerPath: `${base}worker.min.js`, corePath: base, langPath: base },
    onProgress,
  });
}

// Associe les noms lus aux joueurs du groupe (insensible à la casse et aux accents)
const simplify = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');

function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return d[a.length][b.length];
}

export function matchPlayers(names, players) {
  const used = new Set();
  return names.map((name) => {
    const n = simplify(name);
    if (!n) return '';
    let best = null;
    for (const p of players) {
      if (used.has(p.id)) continue;
      const q = simplify(p.name);
      if (!q) continue;
      const prefix = q.startsWith(n) || n.startsWith(q);
      const cost = prefix ? 0 : distance(n, q) / Math.max(n.length, q.length);
      if (cost <= 0.34 && (!best || cost < best.cost)) best = { id: p.id, cost };
    }
    if (best) used.add(best.id);
    return best ? best.id : '';
  });
}
