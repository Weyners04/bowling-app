// Point d'entrée de la lecture photo gratuite : Tesseract n'est chargé qu'au premier usage.
import { scanGrid } from './gridScan';

export async function loadImage(file) {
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

// Démo uniquement : dépose le fichier de langue (livré en script) dans le cache
// IndexedDB que Tesseract consulte avant tout téléchargement.
async function seedDemoLanguage(base) {
  if (!window.TESSERACT_ENG_DATA) {
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = `${base}eng.traineddata.js`;
      script.onload = resolve;
      script.onerror = () => reject(new Error('Fichier de langue introuvable.'));
      document.head.appendChild(script);
    });
  }
  const bytes = Uint8Array.from(atob(window.TESSERACT_ENG_DATA), (c) => c.charCodeAt(0));
  await new Promise((resolve, reject) => {
    const open = indexedDB.open('keyval-store');
    open.onupgradeneeded = () => open.result.createObjectStore('keyval');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('keyval', 'readwrite');
      tx.objectStore('keyval').put(bytes, './eng.traineddata');
      tx.oncomplete = () => { open.result.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
  });
}

// Lit la grille d'un écran de score : image chargée par loadImage, quad les 4 coins de la
// grille des 10 tours (haut-gauche, haut-droite, bas-droite, bas-gauche, en pixels de l'image),
// rows le nombre de joueurs. Renvoie { players: [{ frames, splits, doubtful, confident, readScore }],
// refinedQuad (coins recalés), grid (grille redressée en JPEG) }.
export async function readScoreGrid(image, quad, rows, onProgress) {
  const tesseract = await import('tesseract.js');
  const base = new URL(`${process.env.PUBLIC_URL || ''}/tesseract/`, window.location.href).href;
  if (process.env.REACT_APP_DEMO === 'true') await seedDemoLanguage(base);
  return scanGrid(image, quad, rows, {
    tesseract: tesseract.default || tesseract,
    paths: { workerPath: `${base}worker.min.js`, corePath: base, langPath: base },
    onProgress,
  });
}

// Photo d'origine en JPEG pleine taille, déjà tournée dans le bon sens (les coins de la grille
// sont repérés sur cette image) et sans métadonnées (ni position GPS, ni appareil).
export function originalJpeg(image) {
  const c = document.createElement('canvas');
  c.width = image.width;
  c.height = image.height;
  c.getContext('2d').drawImage(image, 0, 0);
  return c.toDataURL('image/jpeg', 0.92);
}
