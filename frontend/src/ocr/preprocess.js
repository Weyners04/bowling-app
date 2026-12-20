// Préparation d'une photo d'écran de score avant la lecture par Tesseract :
// mise à l'échelle, passage en noir sur blanc et effacement des lignes de la grille.
// Une légère inclinaison est tolérée : la reconstruction de la grille suit les lignes.
// Note : le trait d'un « 1 » peut être pris pour une bordure s'il est très haut ; la grille reste la référence.

const TARGET_WIDTH = 2000;

function toGray(ctx, w, h) {
  const { data } = ctx.getImageData(0, 0, w, h);
  const g = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  return g;
}

// Seuil adaptatif : un pixel est de l'encre s'il se détache de la moyenne de son voisinage.
// Sur un écran sombre (texte clair), l'encre est ce qui est plus clair que le voisinage.
function binarize(gray, w, h, lightText) {
  const integral = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += gray[y * w + x];
      integral[(y + 1) * (w + 1) + x + 1] = integral[y * (w + 1) + x + 1] + row;
    }
  }
  const r = Math.max(8, Math.round(w / 60));
  const ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const sum = integral[y1 * (w + 1) + x1] - integral[y0 * (w + 1) + x1] - integral[y1 * (w + 1) + x0] + integral[y0 * (w + 1) + x0];
      const mean = sum / ((x1 - x0) * (y1 - y0));
      const v = gray[y * w + x];
      ink[y * w + x] = lightText ? (v > mean + 18 ? 1 : 0) : (v < mean - 18 ? 1 : 0);
    }
  }
  return ink;
}

function median(values) {
  const s = Array.from(values).sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

// Efface les longs traits horizontaux et verticaux (bordures des cases).
// Renvoie le masque des traits verticaux : ils délimitent les cases des lancers.
function removeLines(ink, w, h) {
  const vertical = new Uint8Array(w * h);
  const minH = Math.round(w * 0.035);
  for (let y = 0; y < h; y++) {
    let start = -1;
    for (let x = 0; x <= w; x++) {
      const on = x < w && ink[y * w + x];
      if (on && start < 0) start = x;
      if (!on && start >= 0) {
        if (x - start >= minH) for (let k = start; k < x; k++) ink[y * w + k] = 2;
        start = -1;
      }
    }
  }
  const minV = Math.round(h * 0.06);
  for (let x = 0; x < w; x++) {
    let start = -1;
    for (let y = 0; y <= h; y++) {
      const on = y < h && ink[y * w + x] === 1;
      if (on && start < 0) start = y;
      if (!on && start >= 0) {
        if (y - start >= minV) for (let k = start; k < y; k++) { ink[k * w + x] = 2; vertical[k * w + x] = 1; }
        start = -1;
      }
    }
  }
  // Un pixel de ligne est aussi effacé à 1 pixel près : les traits ont une épaisseur
  for (let i = 0; i < w * h; i++) if (ink[i] === 2) ink[i] = 0;
  return vertical;
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// image : HTMLImageElement ou ImageBitmap. Renvoie un canvas noir sur blanc prêt pour l'OCR
// et le masque des traits verticaux effacés (même taille que le canvas).
export function preprocess(image) {
  const scale = TARGET_WIDTH / image.width;
  const w = Math.round(image.width * scale);
  const h = Math.round(image.height * scale);
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0, w, h);

  const gray = toGray(ctx, w, h);
  const lightText = median(gray) < 128;

  const ink = binarize(gray, w, h, lightText);
  const vertical = removeLines(ink, w, h);

  const out = makeCanvas(w, h);
  const octx = out.getContext('2d');
  const img = octx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const v = ink[i] ? 0 : 255;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  octx.putImageData(img, 0, 0);
  return { canvas: out, vertical, lightText };
}
