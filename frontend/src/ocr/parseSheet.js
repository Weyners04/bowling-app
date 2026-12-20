// Reconstruction d'une feuille de score à partir des mots lus par Tesseract.
// 1. Les totaux cumulés (gros nombres) donnent les lignes des joueurs et les colonnes des tours.
// 2. Les marques lues dans chaque case (X, /, chiffres) sont rapprochées des parties possibles :
//    on retient la partie la plus proche de ce qui a été lu qui redonne exactement les totaux affichés.
import { FRAME_COUNT, rollsNeeded, pinsStanding, rollSymbol, frameTotals } from '../bowling.js';

const center = (b) => ({ cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2 });
const medianOf = (arr) => {
  const s = [...arr].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};

function cleanNumber(text) {
  const t = text.replace(/[|[\](){}.,;:'"‘’“”_]/g, '');
  return /^\d{1,3}$/.test(t) ? parseInt(t, 10) : null;
}

function cleanName(text) {
  const t = text.replace(/[^A-Za-zÀ-ÿ0-9-]/g, '');
  return /[A-Za-zÀ-ÿ]{2,}/.test(t) ? t : null;
}

// Plus longue sous-suite croissante (au sens large) : écarte les nombres parasites d'une ligne de totaux
function longestNonDecreasing(tokens) {
  const n = tokens.length;
  const len = Array(n).fill(1), prev = Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < i; j++) {
      if (tokens[j].value <= tokens[i].value && len[j] + 1 > len[i]) { len[i] = len[j] + 1; prev[i] = j; }
    }
  }
  let best = 0;
  for (let i = 1; i < n; i++) if (len[i] > len[best]) best = i;
  const out = [];
  for (let i = n ? best : -1; i >= 0; i = prev[i]) out.unshift(tokens[i]);
  return out;
}

// Regroupe des éléments en lignes de gauche à droite, en suivant une éventuelle inclinaison
function chainRows(items, tolerance) {
  const rows = [];
  [...items].sort((a, b) => a.cx - b.cx).forEach((it) => {
    let best = null, bestDy = Infinity;
    rows.forEach((row) => {
      const last = row[row.length - 1];
      const dy = Math.abs(last.cy - it.cy);
      if (dy < tolerance && last.cx < it.cx && dy < bestDy) { best = row; bestDy = dy; }
    });
    if (best) best.push(it);
    else rows.push([it]);
  });
  return rows;
}

// Regroupe des abscisses proches (les colonnes de la grille)
function clusterX(xs, gap) {
  const s = [...xs].sort((a, b) => a - b);
  const clusters = [];
  s.forEach((x) => {
    const c = clusters[clusters.length - 1];
    if (c && x - c[c.length - 1] < gap) c.push(x);
    else clusters.push([x]);
  });
  return clusters.map((c) => c.reduce((a, b) => a + b, 0) / c.length);
}

// words : [{ text, bbox: { x0, y0, x1, y1 } }] lus sur toute l'image.
// Renvoie la grille : colonnes des tours et, pour chaque joueur, ses totaux lus et sa position.
export function findLayout(words) {
  const numbers = words
    .map((w) => ({ value: cleanNumber(w.text), bbox: w.bbox, ...center(w.bbox), h: w.bbox.y1 - w.bbox.y0 }))
    .filter((t) => t.value !== null && t.value <= 300);
  if (numbers.length < 4) return null;
  const h = medianOf(numbers.map((t) => t.h));

  // Lignes de totaux : au moins 4 nombres qui croissent, et des valeurs qui dépassent celles d'un simple lancer
  // (des lancers collés comme « 3 1 » lus « 31 » forment des lignes plus courtes, écartées)
  const candidates = chainRows(numbers, h * 0.7)
    .map((row) => longestNonDecreasing(row))
    .filter((row) => row.length >= 4 && Math.max(...row.map((t) => t.value)) >= 20);
  const longest = Math.max(0, ...candidates.map((row) => row.length));
  const totalRows = candidates
    .filter((row) => row.length >= Math.max(5, longest * 0.6))
    .sort((a, b) => a[0].cy - b[0].cy);
  if (!totalRows.length) return null;

  const allX = totalRows.flatMap((row) => row.map((t) => t.cx));
  const spacing = medianOf(totalRows.flatMap((row) => row.slice(1).map((t, i) => t.cx - row[i].cx)));
  let columns = clusterX(allX, spacing * 0.5);

  // Une colonne de plus que 10 : c'est le total final à droite
  let totColumn = null;
  if (columns.length > FRAME_COUNT) {
    totColumn = columns[columns.length - 1];
    columns = columns.slice(0, FRAME_COUNT);
  }
  if (columns.length < FRAME_COUNT) return null;

  const bounds = columns.map((c, i) => {
    const left = i === 0 ? c - (columns[1] - c) / 2 : (columns[i - 1] + c) / 2;
    let right;
    if (i < FRAME_COUNT - 1) right = (c + columns[i + 1]) / 2;
    else right = totColumn ? (c + totColumn) / 2 : c + (c - columns[i - 1]) * 0.75;
    return { x0: left, x1: right };
  });

  const nearestColumn = (x) => {
    let best = 0;
    columns.forEach((c, i) => { if (Math.abs(c - x) < Math.abs(columns[best] - x)) best = i; });
    if (totColumn && Math.abs(totColumn - x) < Math.abs(columns[best] - x)) return FRAME_COUNT;
    return best;
  };

  const players = totalRows.map((row) => {
    const totals = Array(FRAME_COUNT).fill(null);
    const tops = Array(FRAME_COUNT).fill(null);
    let finalTotal = null;
    row.forEach((t) => {
      const col = nearestColumn(t.cx);
      if (col === FRAME_COUNT) finalTotal = t.value;
      else if (totals[col] === null) { totals[col] = t.value; tops[col] = t.bbox.y0; }
    });
    // Haut des totaux dans chaque colonne, interpolé là où rien n'a été lu
    const known = tops.map((y, i) => (y === null ? null : { i, y })).filter(Boolean);
    const topAt = (i) => {
      if (tops[i] !== null) return tops[i];
      const before = [...known].reverse().find((k) => k.i < i);
      const after = known.find((k) => k.i > i);
      if (before && after) return before.y + ((after.y - before.y) * (i - before.i)) / (after.i - before.i);
      return (before || after).y;
    };
    return { totals, finalTotal, tops: columns.map((_, i) => topAt(i)) };
  });

  // Nom : mot à gauche du premier tour, à hauteur de la ligne du joueur
  const nameWords = words
    .map((w) => ({ text: cleanName(w.text), ...center(w.bbox) }))
    .filter((w) => w.text && w.cx < bounds[0].x0);
  players.forEach((p) => {
    const top = p.tops[0];
    const candidates = nameWords.filter((w) => w.cy > top - h * 2.6 && w.cy < top + h * 1.6);
    candidates.sort((a, b) => a.cx - b.cx);
    p.name = candidates.map((w) => w.text).join(' ');
  });

  return { columns, bounds, textHeight: h, players };
}

// Zone des marques (lancers) d'un tour : juste au-dessus du total de la case
export function marksRegion(layout, player, f) {
  const { bounds, textHeight: h } = layout;
  const top = player.tops[f];
  const pad = (bounds[f].x1 - bounds[f].x0) * 0.03;
  return {
    x0: bounds[f].x0 + pad,
    x1: bounds[f].x1 - pad,
    y0: top - h * 2.1,
    y1: top - h * 0.05,
  };
}

// --- Recherche de la partie cohérente ---

// Toutes les façons valides de jouer un tour
function frameOptions(f) {
  const out = [];
  const extend = (frame) => {
    if (frame.length >= rollsNeeded(frame, f)) { out.push(frame); return; }
    const standing = pinsStanding(frame);
    for (let x = 0; x <= standing; x++) extend([...frame, x]);
  };
  extend([]);
  return out.map((frame) => ({ frame, symbols: frame.map((_, r) => rollSymbol(frame, r)) }));
}
const OPTIONS = Array.from({ length: FRAME_COUNT }, (_, f) => frameOptions(f));

// Confusions fréquentes de la lecture : coût réduit
function substitutionCost(read, expected) {
  if (read === expected) return 0;
  const pair = read + expected;
  if (['0-', '-0'].includes(pair)) return 0.1;
  if (['1/', '/1', '7/', '/7'].includes(pair)) return 0.5;
  return 1;
}

// Cases (de gauche à droite) où une option s'affiche. Les tours 1 à 9 ont 2 cases, le 10e en a 3 ;
// un strike des tours 1 à 9 s'affiche selon l'écran dans la case de gauche ou de droite.
function slotPatterns(option, f) {
  const n = f === FRAME_COUNT - 1 ? 3 : 2;
  const base = Array.from({ length: n }, (_, i) => option.symbols[i] ?? null);
  if (f < FRAME_COUNT - 1 && option.frame[0] === 10) return [['X', null], [null, 'X']];
  return [base];
}

function slotCost(read, expected) {
  if (read === null && expected === null) return 0;
  if (read === null || expected === null) return 0.7;
  return substitutionCost(read, expected);
}

// Distance d'édition entre des symboles lus dans l'ordre et ceux d'une option
function editCost(read, expected) {
  const n = read.length, m = expected.length;
  const d = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i === 0 ? j * 0.7 : j === 0 ? i * 0.7 : 0)));
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 0.7, d[i][j - 1] + 0.7, d[i - 1][j - 1] + substitutionCost(read[i - 1], expected[j - 1]));
    }
  }
  return d[n][m];
}

// Écart entre ce qui a été lu et l'affichage d'une option :
// case par case si on sait dans quelle case est chaque symbole, sinon dans l'ordre de lecture
function observationCost(obs, option, f) {
  if (obs.slots) {
    return Math.min(...slotPatterns(option, f).map((pattern) => pattern.reduce((sum, e, i) => sum + slotCost(obs.slots[i] ?? null, e), 0)));
  }
  return editCost(obs.seq, option.symbols);
}

function totalsMatch(frames, totals) {
  const computed = frameTotals(frames);
  return computed.every((t, i) => t === null || totals[i] === null || t === totals[i]);
}

// observations : pour chaque tour, { slots } la marque lue dans chaque case (ex. ['7', '/'], [null, 'X']),
// { seq } les marques lues dans l'ordre quand les cases ne sont pas repérées, ou null si illisible.
// totals : totaux cumulés lus (null si illisibles).
// Renvoie { frames, cost } : la partie la plus proche des marques qui respecte tous les totaux lus,
// ou null si aucune partie ne les respecte.
export function solveGame(observations, totals, maxNodes = 400000) {
  const ranked = OPTIONS.map((opts, f) => {
    const obs = observations[f];
    return opts
      .map((o) => ({ ...o, cost: obs ? observationCost(obs, o, f) : 0.5 }))
      .sort((a, b) => a.cost - b.cost);
  });
  const minRest = Array(FRAME_COUNT + 1).fill(0);
  for (let f = FRAME_COUNT - 1; f >= 0; f--) minRest[f] = minRest[f + 1] + ranked[f][0].cost;

  let best = null, bestCost = Infinity, nodes = 0;
  const frames = Array.from({ length: FRAME_COUNT }, () => []);
  const search = (f, cost) => {
    if (nodes++ > maxNodes) return;
    if (cost + minRest[f] >= bestCost) return;
    if (f === FRAME_COUNT) {
      best = frames.map((fr) => [...fr]);
      bestCost = cost;
      return;
    }
    for (const o of ranked[f]) {
      if (cost + o.cost + minRest[f + 1] >= bestCost) break;
      frames[f] = o.frame;
      if (totalsMatch(frames, totals)) search(f + 1, cost + o.cost);
    }
    frames[f] = [];
  };
  search(0, 0);
  return best ? { frames: best, cost: bestCost } : null;
}

// Un caractère lu, ramené à un symbole de feuille de score (ou null s'il n'en est pas un)
export function normalizeMark(text) {
  const t = (text || '')
    .toUpperCase()
    .replace(/[×K]/g, 'X')
    .replace(/[\\|]/g, '/')
    .replace(/[—–_]/g, '-')
    .replace(/[OG]/g, '0')
    .replace(/[^0-9X/-]/g, '');
  return t ? t[0] : null;
}
