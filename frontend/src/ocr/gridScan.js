// Lecture d'un écran de score à partir des 4 coins de la grille des 10 tours,
// placés par l'utilisateur : la photo est redressée, puis chaque ligne de joueur
// est lue en deux bandes (marques des lancers en haut, totaux cumulés en bas).
import { solveGame, frameDoubt } from './solve.js';
import { FRAME_COUNT, frameTotals, isSplitPossible } from '../bowling.js';

const CELL = 120; // taille d'une case redressée, en pixels
const PAD = 24;

// Homographie qui envoie le rectangle [0,W]x[0,H] sur le quadrilatère q (haut-gauche, haut-droite, bas-droite, bas-gauche)
function homography(W, H, q) {
  const src = [[0, 0], [W, 0], [W, H], [0, H]];
  const A = [];
  const b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i];
    const [u, v] = q[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  // Élimination de Gauss avec pivot partiel
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    [b[c], b[p]] = [b[p], b[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const k = A[r][c] / A[c][c];
      for (let j = c; j < 8; j++) A[r][j] -= k * A[c][j];
      b[r] -= k * b[c];
    }
  }
  return b.map((v, i) => v / A[i][i]);
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// Pixels de la photo, réduite si elle est très grande
function loadPixels(image) {
  const scale = Math.min(1, 2400 / Math.max(image.width, image.height));
  const sw = Math.round(image.width * scale);
  const sh = Math.round(image.height * scale);
  const ctx = makeCanvas(sw, sh).getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0, sw, sh);
  return { data: ctx.getImageData(0, 0, sw, sh).data, sw, sh, scale };
}

const project = ([a, b, c, d, e, f, g, h], x, y) => {
  const den = g * x + h * y + 1;
  return [(a * x + b * y + c) / den, (d * x + e * y + f) / den];
};

// Renvoie { W, H, rgb } : la grille redressée, CELL pixels par case, avec une marge
// éventuelle (en pixels redressés) tout autour.
function rectify(src, quad, rows, margin = 0) {
  const { data, sw, sh, scale } = src;
  const W = FRAME_COUNT * CELL + 2 * margin;
  const H = rows * CELL + 2 * margin;
  const hm = homography(FRAME_COUNT * CELL, rows * CELL, quad.map(([x, y]) => [x * scale, y * scale]));
  const rgb = new Uint8ClampedArray(W * H * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const [u, v] = project(hm, x - margin, y - margin);
      const x0 = Math.max(0, Math.min(sw - 2, Math.floor(u)));
      const y0 = Math.max(0, Math.min(sh - 2, Math.floor(v)));
      const fx = Math.max(0, Math.min(1, u - x0));
      const fy = Math.max(0, Math.min(1, v - y0));
      for (let k = 0; k < 3; k++) {
        const p00 = data[(y0 * sw + x0) * 4 + k];
        const p10 = data[(y0 * sw + x0 + 1) * 4 + k];
        const p01 = data[((y0 + 1) * sw + x0) * 4 + k];
        const p11 = data[((y0 + 1) * sw + x0 + 1) * 4 + k];
        rgb[(y * W + x) * 3 + k] = (p00 * (1 - fx) + p10 * fx) * (1 - fy) + (p01 * (1 - fx) + p11 * fx) * fy;
      }
    }
  }
  return { W, H, rgb };
}

// Recale les coins placés à la main sur les vraies séparations des cases : on cherche
// les 11 traits verticaux (bords des tours) et les traits horizontaux (bords des lignes
// de joueurs) régulièrement espacés qui suivent le mieux les contours de la photo.
function refineQuad(src, quad, rows) {
  const m = Math.round(CELL * 0.5);
  const g = rectify(src, quad, rows, m);
  const lum = new Float32Array(g.W * g.H);
  for (let i = 0; i < g.W * g.H; i++) lum[i] = 0.299 * g.rgb[i * 3] + 0.587 * g.rgb[i * 3 + 1] + 0.114 * g.rgb[i * 3 + 2];
  const W = FRAME_COUNT * CELL;
  const H = rows * CELL;

  // Profils : nombre de pixels de contour par colonne (traits verticaux), pris sur une
  // bande de lignes, ou par ligne (traits horizontaux), pris sur une bande de colonnes
  const colProfile = (y0, y1) => {
    const prof = new Float32Array(g.W);
    for (let y = y0; y < y1; y++) {
      for (let x = 1; x < g.W - 1; x++) if (Math.abs(lum[y * g.W + x + 1] - lum[y * g.W + x - 1]) > 30) prof[x] += 1;
    }
    return prof;
  };
  const rowProfile = (x0, x1) => {
    const prof = new Float32Array(g.H);
    for (let y = 1; y < g.H - 1; y++) {
      for (let x = x0; x < x1; x++) if (Math.abs(lum[(y + 1) * g.W + x] - lum[(y - 1) * g.W + x]) > 30) prof[y] += 1;
    }
    return prof;
  };
  const near = (prof, p) => {
    const i = Math.round(p);
    let best = 0;
    for (let k = i - 2; k <= i + 2; k++) if (k >= 0 && k < prof.length && prof[k] > best) best = prof[k];
    return best;
  };
  // Meilleure paire (début, fin) d'une suite de n+1 traits régulièrement espacés
  const fit = (prof, start, end, n) => {
    const score = (a, b) => {
      let sum = 0;
      for (let k = 0; k <= n; k++) sum += near(prof, a + ((b - a) * k) / n);
      return sum;
    };
    const base = score(start, end);
    const range = Math.round(CELL * 0.45);
    let best = { a: start, b: end, s: base };
    for (let a = start - range; a <= start + range; a += 1) {
      for (let b = end - range; b <= end + range; b += 1) {
        const sc = score(a, b);
        if (sc > best.s) best = { a, b, s: sc };
      }
    }
    // On ne bouge que si les traits trouvés sont nettement mieux marqués
    return best.s > base * 1.1 ? best : { a: start, b: end };
  };
  // Haut et bas, gauche et droite sont recalés séparément : un coin peut être décalé seul
  const half = (n) => Math.max(1, Math.floor(n / 2));
  const top = fit(colProfile(m, m + half(rows) * CELL), m, m + W, FRAME_COUNT);
  const bottom = fit(colProfile(m + (rows - half(rows)) * CELL, m + H), m, m + W, FRAME_COUNT);
  const left = fit(rowProfile(m, m + 5 * CELL), m, m + H, rows);
  const right = fit(rowProfile(m + 5 * CELL, m + W), m, m + H, rows);

  const hm = homography(W, H, quad);
  const corner = (px, py) => project(hm, px - m, py - m);
  return [corner(top.a, left.a), corner(top.b, right.a), corner(bottom.b, right.b), corner(bottom.a, left.b)];
}

// La grille redressée en JPEG (data URL), pour l'archive des photos lues
function gridJpeg(grid) {
  const c = makeCanvas(grid.W, grid.H);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(grid.W, grid.H);
  for (let i = 0; i < grid.W * grid.H; i++) {
    img.data[i * 4] = grid.rgb[i * 3];
    img.data[i * 4 + 1] = grid.rgb[i * 3 + 1];
    img.data[i * 4 + 2] = grid.rgb[i * 3 + 2];
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL('image/jpeg', 0.92);
}

// Seuil d'Otsu sur un histogramme de 256 valeurs
function otsu(hist, lo = 0, hi = 255) {
  let total = 0;
  let sum = 0;
  for (let i = lo; i <= hi; i++) { total += hist[i]; sum += i * hist[i]; }
  let wB = 0;
  let sumB = 0;
  let best = -1;
  let t = lo;
  for (let i = lo; i < hi; i++) {
    wB += hist[i];
    sumB += i * hist[i];
    const wF = total - wB;
    if (!wB || !wF) continue;
    const diff = sumB / wB - (sum - sumB) / wF;
    const between = wB * wF * diff * diff;
    if (between > best) { best = between; t = i; }
  }
  return t;
}

// Encre d'une case : le plus clair (ou le plus foncé) de la case.
// Le seuil d'Otsu est resserré tant que l'« encre » couvre trop de la zone (fond à deux tons).
function inkOf(grid, x0, y0, w, h, lightText) {
  const vals = new Uint8Array(w * h);
  const hist = new Array(256).fill(0);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = ((y0 + y) * grid.W + x0 + x) * 3;
      const r = grid.rgb[i]; const g = grid.rgb[i + 1]; const b = grid.rgb[i + 2];
      const l = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
      const v = lightText ? l : 255 - l;
      vals[y * w + x] = v;
      hist[v] += 1;
    }
  }
  let lo = 0;
  let t = otsu(hist);
  for (let k = 0; k < 3; k++) {
    let above = 0;
    for (let i = t + 1; i < 256; i++) above += hist[i];
    if (above <= w * h * 0.35) break;
    lo = t + 1;
    t = otsu(hist, lo, 255);
  }
  // Un fond uni ne contient rien : écart trop faible entre le fond et le plus clair
  let maxV = 0;
  for (let i = 255; i >= 0; i--) if (hist[i]) { maxV = i; break; }
  let median = 0;
  for (let i = 0, acc = 0; i < 256; i++) { acc += hist[i]; if (acc >= (w * h) / 2) { median = i; break; } }
  const ink = new Uint8Array(w * h);
  if (maxV - median < 40) return ink;
  for (let i = 0; i < w * h; i++) ink[i] = vals[i] > t ? 1 : 0;
  return ink;
}

// Composantes connexes (8 voisins) : [{ x0, y0, x1, y1, n, pixels }]
function components(ink, w, h) {
  const label = new Int32Array(w * h).fill(-1);
  const out = [];
  const stack = [];
  for (let s = 0; s < w * h; s++) {
    if (!ink[s] || label[s] >= 0) continue;
    const comp = { x0: w, y0: h, x1: 0, y1: 0, n: 0, pixels: [] };
    label[s] = out.length;
    stack.push(s);
    while (stack.length) {
      const p = stack.pop();
      const x = p % w;
      const y = (p - x) / w;
      comp.pixels.push(p);
      comp.n += 1;
      if (x < comp.x0) comp.x0 = x;
      if (x > comp.x1) comp.x1 = x;
      if (y < comp.y0) comp.y0 = y;
      if (y > comp.y1) comp.y1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const q = ny * w + nx;
          if (ink[q] && label[q] < 0) { label[q] = out.length; stack.push(q); }
        }
      }
    }
    out.push(comp);
  }
  return out;
}

// Efface les longs traits horizontaux et verticaux (bordures de case) d'une bande
function eraseLines(ink, w, h) {
  const minH = CELL * 0.5;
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
  const minV = CELL * 0.6;
  for (let x = 0; x < w; x++) {
    let start = -1;
    for (let y = 0; y <= h; y++) {
      const on = y < h && ink[y * w + x] === 1;
      if (on && start < 0) start = y;
      if (!on && start >= 0) {
        if (y - start >= minV) for (let k = start; k < y; k++) ink[k * w + x] = 2;
        start = -1;
      }
    }
  }
  for (let i = 0; i < w * h; i++) if (ink[i] === 2) ink[i] = 0;
}

// Les deux bandes d'une ligne de joueur, nettoyées et prêtes pour l'OCR :
// marques des lancers (moitié haute) et totaux cumulés (moitié basse).
function rowStrips(grid, row, lightText) {
  const w = grid.W;
  const h = CELL;
  const ink = new Uint8Array(w * h);
  for (let f = 0; f < FRAME_COUNT; f++) {
    const cell = inkOf(grid, f * CELL, row * CELL, CELL, CELL, lightText);
    for (let y = 0; y < h; y++) for (let x = 0; x < CELL; x++) ink[y * w + f * CELL + x] = cell[y * CELL + x];
  }
  eraseLines(ink, w, h);
  const strips = {};
  for (const kind of ['marks', 'totals']) {
    const c = makeCanvas(w + 2 * PAD, h / 2 + 2 * PAD);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    strips[kind] = { canvas: c, ctx, img: ctx.getImageData(0, 0, c.width, c.height) };
  }
  const keep = (comp) => {
    const cw = comp.x1 - comp.x0 + 1;
    const ch = comp.y1 - comp.y0 + 1;
    if (comp.n < 15) return false;
    if (ch > h * 0.8 || cw > CELL * 0.9) return false; // trait ou tache
    const nearBorder = Math.min(comp.x0 % CELL, CELL - (comp.x1 % CELL)) < 12;
    if (cw <= 6 && ch > h * 0.2 && nearBorder) return false; // morceau de bordure verticale
    if (ch < h * 0.06 && cw < CELL * 0.06) return false; // poussière
    if (ch < h * 0.08 && (comp.y0 <= 6 || comp.y1 >= h - 7)) return false; // reste de bordure horizontale
    return true;
  };
  const kept = components(ink, w, h).filter(keep);

  // Chiffres en couleur vive (un split s'affiche souvent en rouge) : invisibles pour le seuil
  // de clarté sur certains écrans. On les ajoute s'ils ne recouvrent aucun caractère déjà trouvé
  // (un rond rouge autour d'un chiffre blanc reste ainsi ignoré).
  const red = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = ((row * CELL + y) * grid.W + x) * 3;
      const r = grid.rgb[i];
      red[y * w + x] = r > 120 && r - Math.max(grid.rgb[i + 1], grid.rgb[i + 2]) > 60 ? 1 : 0;
    }
  }
  const overlaps = (a, b) => a.x0 <= b.x1 + 2 && b.x0 <= a.x1 + 2 && a.y0 <= b.y1 + 2 && b.y0 <= a.y1 + 2;
  for (const comp of components(red, w, h)) {
    const ch = comp.y1 - comp.y0 + 1;
    if (keep(comp) && ch > h * 0.2 && !kept.some((k) => overlaps(k, comp))) kept.push(comp);
  }

  for (const comp of kept) {
    const cy = (comp.y0 + comp.y1) / 2;
    const kind = cy < h / 2 ? 'marks' : 'totals';
    const s = strips[kind];
    const dy = kind === 'marks' ? 0 : -h / 2;
    for (const p of comp.pixels) {
      const x = p % w;
      const y = (p - x) / w + dy;
      if (y < -PAD || y >= h / 2 + PAD) continue;
      const o = ((y + PAD) * s.canvas.width + (x + PAD)) * 4;
      s.img.data[o] = s.img.data[o + 1] = s.img.data[o + 2] = 0;
    }
  }
  for (const s of Object.values(strips)) s.ctx.putImageData(s.img, 0, 0);

  // Splits : un chiffre rouge, ou un rond rouge autour du chiffre, dans les cases des lancers.
  // Tours 1 à 9 : seul le 1er lancer peut être un split. 10e tour : chacune des 3 cases.
  const splitSlots = [];
  for (let f = 0; f < FRAME_COUNT; f++) {
    const slots = f === FRAME_COUNT - 1 ? 3 : 1;
    const sw = CELL / slots;
    for (let k = 0; k < slots; k++) {
      let count = 0;
      for (let y = 6; y < h / 2; y++) {
        for (let x = Math.round(f * CELL + k * sw + 4); x < f * CELL + (k + 1) * sw - 4; x++) count += red[y * w + x];
      }
      if (count > sw * (h / 2) * 0.04) splitSlots.push([f, k]);
    }
  }
  return { marks: strips.marks.canvas, totals: strips.totals.canvas, splitSlots };
}

function symbolsOf(data) {
  const out = [];
  (data.blocks || []).forEach((b) => b.paragraphs.forEach((p) => p.lines.forEach((l) => l.words.forEach((w) => (w.symbols || []).forEach((s) => {
    if (s.text && s.text.trim()) out.push({ text: s.text.trim(), cx: (s.bbox.x0 + s.bbox.x1) / 2 - PAD });
  })))));
  return out;
}

function normalize(text) {
  const t = text.replace(/[×xK]/g, 'X').replace(/[\\|]/g, '/').replace(/[—–_]/g, '-').replace(/[OoD]/g, '0');
  const m = t.match(/[0-9X/-]/);
  return m ? m[0] : null;
}

// Deux totaux cumulés sont incompatibles si le second est plus petit que le premier
// ou s'il le dépasse de plus de 30 points par tour. On écarte un à un les totaux
// les plus souvent en cause (un chiffre perdu, « 183 » lu « 83 »).
function cleanTotals(input) {
  const totals = [...input];
  for (;;) {
    const bad = totals.map(() => 0);
    let any = false;
    for (let i = 0; i < FRAME_COUNT; i++) {
      if (totals[i] === null) continue;
      if (totals[i] > 30 * (i + 1)) { bad[i] += 10; any = true; }
      for (let j = i + 1; j < FRAME_COUNT; j++) {
        if (totals[j] === null) continue;
        if (totals[j] < totals[i] || totals[j] - totals[i] > 30 * (j - i)) {
          bad[i] += 1; bad[j] += 1; any = true;
        }
      }
    }
    if (!any) return totals;
    const worst = bad.indexOf(Math.max(...bad));
    totals[worst] = null;
  }
}

// Partie valide la plus proche des marques lues et des totaux ; si aucune ne colle
// à tous les totaux, on accepte d'en ignorer un (lecture fausse mais plausible).
function solveRow(observations, totals) {
  const exact = solveGame(observations, totals, 200000);
  if (exact) return { ...exact, dropped: 0 };
  let best = null;
  totals.forEach((t, i) => {
    if (t === null) return;
    const loose = totals.map((v, j) => (j === i ? null : v));
    const r = solveGame(observations, loose, 50000);
    if (r && (!best || r.cost < best.cost)) best = { ...r, dropped: 1 };
  });
  return best || solveGame(observations, totals.map(() => null), 50000);
}

async function readRow(worker, grid, row, lightText) {
  const strips = rowStrips(grid, row, lightText);
  await worker.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789X/-' });
  const marks = symbolsOf((await worker.recognize(strips.marks, {}, { blocks: true })).data);
  await worker.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789' });
  const nums = symbolsOf((await worker.recognize(strips.totals, {}, { blocks: true })).data);

  const observations = [];
  const totals = [];
  for (let f = 0; f < FRAME_COUNT; f++) {
    const slotCount = f === FRAME_COUNT - 1 ? 3 : 2;
    const slots = new Array(slotCount).fill(null);
    const inCell = marks.filter((s) => s.cx >= f * CELL && s.cx < (f + 1) * CELL);
    for (const s of inCell) {
      const ch = normalize(s.text);
      if (!ch) continue;
      const k = Math.min(slotCount - 1, Math.floor(((s.cx - f * CELL) / CELL) * slotCount));
      if (!slots[k]) slots[k] = ch;
    }
    const seq = inCell.map((sym) => normalize(sym.text)).filter(Boolean);
    observations.push({ slots, seq });
    const digits = nums.filter((s) => s.cx >= f * CELL && s.cx < (f + 1) * CELL).map((s) => s.text.replace(/\D/g, '')).join('');
    const n = digits && digits.length <= 3 ? Number(digits) : null;
    totals.push(n !== null && n <= 300 ? n : null);
  }
  for (const [f, r] of strips.splitSlots) {
    observations[f].splits = [...(observations[f].splits || []), r];
  }
  return { observations, totals: cleanTotals(totals), splitSlots: strips.splitSlots };
}

// image : HTMLImageElement ou ImageBitmap ; quad : 4 coins [x, y] en pixels de l'image
// (haut-gauche, haut-droite, bas-droite, bas-gauche) ; rows : nombre de joueurs.
export async function scanGrid(image, quad, rows, { tesseract, paths, onProgress = () => {} }) {
  onProgress('Redressement de la photo', 0.05);
  const src = loadPixels(image);
  const refinedQuad = refineQuad(src, refineQuad(src, quad, rows), rows);
  const grid = rectify(src, refinedQuad, rows);
  onProgress('Chargement du lecteur', 0.15);
  const worker = await tesseract.createWorker('eng', 1, { ...paths, workerBlobURL: false });
  try {
    const readAll = async (lightText, from, span) => {
      const out = [];
      for (let r = 0; r < rows; r++) {
        out.push(await readRow(worker, grid, r, lightText));
        onProgress('Lecture des lancers', from + span * ((r + 1) / rows));
      }
      return out;
    };
    const known = (rs) => rs.reduce((n, r) => n + r.totals.filter((t) => t !== null).length, 0);
    // Presque tous les écrans écrivent en clair sur fond foncé ; sinon on tente l'inverse
    let read = await readAll(true, 0.2, 0.75);
    if (known(read) < rows * 5) {
      const dark = await readAll(false, 0.6, 0.35);
      if (known(dark) > known(read)) read = dark;
    }
    const players = read.map(({ observations, totals, splitSlots }) => {
      const solved = solveRow(observations, totals);
      const frames = solved ? solved.frames : null;
      // Tours à vérifier : marque mal lue ou manquante, ou score final illisible
      const doubtful = !frames ? [] : frames
        .map((fr, f) => (frameDoubt(observations[f], fr, f) >= 0.5 || (f === FRAME_COUNT - 1 && totals[f] === null) ? f : -1))
        .filter((f) => f >= 0);
      // Un rouge n'est gardé comme split que sur un lancer qui peut en être un
      const splits = !frames ? [] : splitSlots.filter(([f, r]) => isSplitPossible(frames[f], r));
      return {
        name: '',
        frames,
        splits,
        doubtful,
        confident: !!frames && doubtful.length === 0 && !solved.dropped,
        readScore: totals[FRAME_COUNT - 1] ?? (solved ? frameTotals(solved.frames)[FRAME_COUNT - 1] : null),
        observations,
        totals,
      };
    });
    onProgress('Terminé', 1);
    return { players, refinedQuad, grid: gridJpeg(grid) };
  } finally {
    await worker.terminate();
  }
}
