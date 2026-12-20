// Lecture d'une photo d'écran de score, entièrement dans le navigateur (Tesseract.js, gratuit, hors ligne).
import { preprocess } from './preprocess.js';
import { findLayout, marksRegion, solveGame, normalizeMark } from './parseSheet.js';
import { FRAME_COUNT, frameTotals } from '../bowling.js';

// Taches d'encre connexes d'une zone (chaque caractère en est une, en général)
function components(ink, w, h) {
  const seen = new Uint8Array(w * h);
  const out = [];
  const stack = [];
  for (let start = 0; start < w * h; start++) {
    if (!ink[start] || seen[start]) continue;
    let minX = w, maxX = 0, minY = h, maxY = 0, area = 0;
    const pixels = [];
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop();
      const x = i % w, y = (i - x) / w;
      pixels.push(i);
      area += 1;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (ink[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
      }
    }
    out.push({ minX, maxX, minY, maxY, w: maxX - minX + 1, h: maxY - minY + 1, area, pixels });
  }
  return out;
}

// Caractères de la zone d'un tour : on écarte bordures, poussières et débordements des cases voisines
function glyphsOf(source, region, textHeight) {
  const x0 = Math.max(0, Math.round(region.x0)), y0 = Math.max(0, Math.round(region.y0));
  const w = Math.min(source.width, Math.round(region.x1)) - x0;
  const h = Math.min(source.height, Math.round(region.y1)) - y0;
  if (w < 4 || h < 4) return null;
  const data = source.getContext('2d', { willReadFrequently: true }).getImageData(x0, y0, w, h).data;
  const ink = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) ink[i] = data[i * 4] < 128 ? 1 : 0;

  const th = textHeight;
  const glyphs = components(ink, w, h).filter((c) => {
    if (c.h > th * 1.4 || c.w > th * 1.4) return false; // bordure ou bloc
    if (c.w < th * 0.13 && c.h > th * 0.5) return false; // trait vertical fin : bordure de case
    if (c.h < th * 0.3 && c.w < th * 0.2) return false; // poussière
    if (c.minY === 0 || c.maxY === h - 1) return false; // coupé par le haut ou le bas de la zone
    return c.area > th * th * 0.02;
  });
  return { glyphs, width: w, ink, w, h };
}

const SCALE = 3;
const PAD = 30;

// Image de la case débarrassée des bordures : seuls les caractères retenus, agrandis
function cleanZoneCanvas(zone) {
  const out = document.createElement('canvas');
  out.width = zone.w * SCALE + PAD * 2;
  out.height = zone.h * SCALE + PAD * 2;
  const tmp = document.createElement('canvas');
  tmp.width = zone.w;
  tmp.height = zone.h;
  const tctx = tmp.getContext('2d');
  const img = tctx.createImageData(zone.w, zone.h);
  img.data.fill(255);
  zone.glyphs.forEach((g) => g.pixels.forEach((i) => {
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 0;
  }));
  tctx.putImageData(img, 0, 0);
  const octx = out.getContext('2d');
  octx.fillStyle = '#fff';
  octx.fillRect(0, 0, out.width, out.height);
  octx.drawImage(tmp, PAD, PAD, zone.w * SCALE, zone.h * SCALE);
  return out;
}

function symbolsOf(data) {
  const out = [];
  (data.blocks || []).forEach((b) => b.paragraphs.forEach((p) => p.lines.forEach((l) => l.words.forEach((w) => (w.symbols || []).forEach((sy) => out.push(sy))))));
  return out;
}

// Cases des lancers d'une zone, d'après les traits verticaux effacés : les intervalles entre deux traits.
// Les cases sont en général alignées à droite de la case du tour : on garde les dernières.
// Renvoie leurs abscisses dans l'image, ou null si on ne les retrouve pas.
function boxesOf(vertical, width, region, textHeight, slotCount) {
  // La zone est élargie : sa position, déduite des totaux, peut être décalée de quelques pixels
  const margin = Math.round(textHeight * 0.5);
  const x0 = Math.max(0, Math.round(region.x0) - margin), y0 = Math.max(0, Math.round(region.y0));
  const x1 = Math.min(width, Math.round(region.x1) + margin), y1 = Math.round(region.y1);
  const height = y1 - y0;
  const cols = [];
  for (let x = x0; x < x1; x++) {
    let n = 0;
    for (let y = y0; y < y1; y++) n += vertical[y * width + x];
    if (n > height * 0.3) cols.push(x);
  }
  const seps = [];
  cols.forEach((x) => {
    const last = seps[seps.length - 1];
    if (last && x - last.x1 <= 2) last.x1 = x;
    else seps.push({ x0: x, x1: x });
  });
  const boxes = [];
  for (let i = 1; i < seps.length; i++) {
    const a = seps[i - 1].x1, b = seps[i].x0;
    if (b - a > textHeight * 0.4 && b - a < textHeight * 2.5) boxes.push({ a, b });
  }
  // Les cases doivent se suivre (pas de trou entre elles)
  const tail = boxes.slice(-slotCount);
  if (tail.length < slotCount) return null;
  for (let i = 1; i < tail.length; i++) if (tail[i].a - tail[i - 1].b > textHeight * 0.3) return null;
  return tail;
}

// Lit les marques d'un tour.
// Tesseract lit mieux la case entière (« 6/ ») qu'un caractère isolé : on lit la zone nettoyée,
// puis chaque symbole est rangé dans sa case si les bordures des cases sont connues.
// Renvoie { slots } (un symbole ou null par case), { seq } (symboles dans l'ordre, cases inconnues)
// ou null si la zone est illisible.
async function readFrame(worker, pre, region, textHeight, slotCount) {
  const boxes = boxesOf(pre.vertical, pre.canvas.width, region, textHeight, slotCount);
  // Avec les cases repérées, on lit exactement leur contenu
  const area = boxes ? { ...region, x0: boxes[0].a + 1, x1: boxes[boxes.length - 1].b } : region;
  const zone = glyphsOf(pre.canvas, area, textHeight);
  if (!zone) return null;
  if (!zone.glyphs.length) return { slots: Array(slotCount).fill(null) };

  const read = [];
  const res = await worker.recognize(cleanZoneCanvas(zone), {}, { blocks: true });
  symbolsOf(res.data).forEach((sy) => {
    const symbol = normalizeMark(sy.text);
    if (symbol) read.push({ symbol, x: ((sy.bbox.x0 + sy.bbox.x1) / 2 - PAD) / SCALE });
  });
  // Un tiret oublié par la lecture se reconnaît à sa forme : plat et large
  zone.glyphs.forEach((g) => {
    const x = (g.minX + g.maxX) / 2;
    const flat = g.h < textHeight * 0.3 && g.w > g.h * 1.8;
    if (flat && !read.some((r) => Math.abs(r.x - x) < textHeight * 0.4)) read.push({ symbol: '-', x });
  });
  read.sort((a, b) => a.x - b.x);

  if (!boxes) return { seq: read.map((r) => r.symbol) };
  const slots = Array(slotCount).fill(null);
  read.forEach((r) => {
    const ax = area.x0 + r.x;
    const i = boxes.findIndex((b) => ax >= b.a - 2 && ax <= b.b + 2);
    if (i >= 0 && !slots[i]) slots[i] = r.symbol;
  });
  return { slots };
}

function wordsOf(data) {
  const words = [];
  (data.blocks || []).forEach((b) => b.paragraphs.forEach((p) => p.lines.forEach((l) => l.words.forEach((w) => words.push(w)))));
  return words;
}

// tesseract : le module tesseract.js ; paths : { workerPath, corePath, langPath } des fichiers servis par l'app.
// onProgress(étape, fraction) pour l'affichage. Renvoie { players: [...] } ou lève une erreur lisible.
export async function scanSheet(image, { tesseract, paths, onProgress = () => {} }) {
  onProgress('Préparation de la photo', 0.05);
  const pre = preprocess(image);
  const { canvas } = pre;

  onProgress('Chargement du lecteur', 0.1);
  const worker = await tesseract.createWorker('eng', 1, { ...paths, workerBlobURL: false });
  try {
    onProgress('Lecture des totaux', 0.2);
    await worker.setParameters({ tessedit_pageseg_mode: '11', tessedit_char_whitelist: '' });
    const { data } = await worker.recognize(canvas, {}, { blocks: true });
    const layout = findLayout(wordsOf(data));
    if (!layout || !layout.players.length) {
      throw new Error("Impossible de retrouver le tableau des scores sur cette photo. Cadre l'écran de plus près, bien de face.");
    }

    // Une case à la fois, avec les seuls caractères d'une feuille de score
    await worker.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789X/-' });
    const total = layout.players.length * FRAME_COUNT;
    let done = 0;
    const players = [];
    for (const p of layout.players) {
      const observations = [];
      for (let f = 0; f < FRAME_COUNT; f++) {
        const slotCount = f === FRAME_COUNT - 1 ? 3 : 2;
        observations.push(await readFrame(worker, pre, marksRegion(layout, p, f), layout.textHeight, slotCount));
        done += 1;
        onProgress('Lecture des lancers', 0.25 + 0.7 * (done / total));
      }

      const totals = [...p.totals];
      if (totals[FRAME_COUNT - 1] === null && p.finalTotal !== null) totals[FRAME_COUNT - 1] = p.finalTotal;
      const solved = solveGame(observations, totals);
      const readTotals = totals.filter((t) => t !== null).length;
      const score = solved ? frameTotals(solved.frames)[FRAME_COUNT - 1] : null;
      players.push({
        name: p.name,
        frames: solved ? solved.frames : null,
        // Fiable si la partie trouvée colle aux marques lues et à la plupart des totaux
        confident: !!solved && solved.cost <= 1.5 && readTotals >= 7,
        readScore: totals[FRAME_COUNT - 1] ?? score,
        observations,
        totals,
      });
    }
    onProgress('Terminé', 1);
    return { players };
  } finally {
    await worker.terminate();
  }
}
