// Reconstruction d'une partie à partir des marques lues dans chaque case (X, /, chiffres)
// et des totaux cumulés lus sous les cases : on retient la partie valide la plus proche
// de ce qui a été lu qui redonne exactement les totaux affichés.
import { FRAME_COUNT, rollsNeeded, pinsStanding, rollSymbol, frameTotals, isSplitPossible } from '../bowling.js';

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
// Avec les deux, on prend le plus favorable : l'ordre de lecture rattrape une marque
// rangée dans la mauvaise case (écrans qui espacent autrement les lancers du 10e tour).
function observationCost(obs, option, f) {
  let cost = Infinity;
  if (obs.slots) {
    cost = Math.min(...slotPatterns(option, f).map((pattern) => pattern.reduce((sum, e, i) => sum + slotCost(obs.slots[i] ?? null, e), 0)));
  }
  if (obs.seq) cost = Math.min(cost, editCost(obs.seq, option.symbols) + (obs.slots ? 0.3 : 0));
  // Un split repéré (marque rouge) n'est possible que sur un lancer de 1 à 8 quilles face aux 10
  for (const r of obs.splits || []) if (!isSplitPossible(option.frame, r)) cost += 0.6;
  return cost;
}

function totalsMatch(frames, totals) {
  const computed = frameTotals(frames);
  return computed.every((t, i) => t === null || totals[i] === null || t === totals[i]);
}

// observations : pour chaque tour, { slots } la marque lue dans chaque case (ex. ['7', '/'], [null, 'X']),
// { seq } les marques lues dans l'ordre (seules ou en plus des cases), ou null si illisible.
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

// Écart entre la lecture d'un tour et le tour retenu (0 : lecture conforme)
export function frameDoubt(obs, frame, f) {
  if (!obs) return 1;
  return observationCost(obs, { frame, symbols: frame.map((_, r) => rollSymbol(frame, r)) }, f);
}
