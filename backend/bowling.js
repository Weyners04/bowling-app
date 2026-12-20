// Règles de comptage du bowling (10 quilles).
// Une partie = 10 frames ; une frame = liste des quilles tombées à chaque lancer.
// Frames 1 à 9 : [10] pour un strike, sinon [a, b].
// Frame 10 : 2 lancers, ou 3 après un strike ou un spare.
// Copie de frontend/src/bowling.js : garder les deux fichiers synchronisés.

const FRAME_COUNT = 10;

function emptyGame() {
  return Array.from({ length: FRAME_COUNT }, () => []);
}

// Quilles debout avant le prochain lancer de la frame (le jeu est remis à 10 quand tout est tombé)
function pinsStanding(rolls) {
  let standing = 10;
  for (const x of rolls) {
    standing -= x;
    if (standing === 0) standing = 10;
  }
  return standing;
}

// Nombre de lancers que la frame doit contenir, d'après ce qui est déjà saisi
function rollsNeeded(frame, f) {
  const [a, b] = frame;
  if (f < FRAME_COUNT - 1) return a === 10 ? 1 : 2;
  if (a === 10) return 3;
  if (a !== undefined && b !== undefined && a + b === 10) return 3;
  return 2;
}

function isFrameComplete(frame, f) {
  return frame.length >= rollsNeeded(frame, f);
}

function isGameComplete(frames) {
  return frames.length === FRAME_COUNT && frames.every((fr, f) => isFrameComplete(fr, f));
}

// Vérifie une partie complète reçue de l'extérieur
function isValidGame(frames) {
  if (!Array.isArray(frames) || frames.length !== FRAME_COUNT) return false;
  return frames.every((frame, f) => {
    if (!Array.isArray(frame) || frame.length === 0 || frame.length > 3) return false;
    for (let r = 0; r < frame.length; r++) {
      const x = frame[r];
      if (!Number.isInteger(x) || x < 0 || x > pinsStanding(frame.slice(0, r))) return false;
    }
    // Ni lancer manquant, ni lancer de trop
    return frame.length === rollsNeeded(frame, f);
  });
}

// Score cumulé à la fin de chaque frame, ou null tant qu'il manque des lancers pour le connaître
function frameTotals(frames) {
  const totals = Array(FRAME_COUNT).fill(null);
  const rolls = [];
  const starts = [];
  for (let f = 0; f < FRAME_COUNT; f++) {
    starts.push(rolls.length);
    rolls.push(...frames[f]);
    if (!isFrameComplete(frames[f], f)) break;
  }

  let total = 0;
  for (let f = 0; f < starts.length; f++) {
    const frame = frames[f];
    if (!isFrameComplete(frame, f)) break;
    const i = starts[f];
    let points;
    if (f === FRAME_COUNT - 1) {
      points = frame.reduce((a, b) => a + b, 0);
    } else if (frame[0] === 10) {
      if (rolls.length < i + 3) break;
      points = 10 + rolls[i + 1] + rolls[i + 2];
    } else if (frame[0] + frame[1] === 10) {
      if (rolls.length < i + 3) break;
      points = 10 + rolls[i + 2];
    } else {
      points = frame[0] + frame[1];
    }
    total += points;
    totals[f] = total;
  }
  return totals;
}

function gameScore(frames) {
  return frameTotals(frames)[FRAME_COUNT - 1];
}

// Symbole affiché dans la case : X strike, / spare, - zéro
function rollSymbol(frame, r) {
  const x = frame[r];
  if (x === undefined) return '';
  const standing = pinsStanding(frame.slice(0, r));
  if (x === 10 && standing === 10) return 'X';
  if (x === standing) return '/';
  if (x === 0) return '-';
  return String(x);
}

// Un split se marque sur un lancer fait sur un jeu complet (10 quilles debout)
// qui a fait tomber la quille de tête en laissant au moins 2 quilles : de 1 à 8 quilles tombées.
// Les splits d'une partie sont une liste de [frame, lancer].
function isSplitPossible(frame, r) {
  const x = frame[r];
  return x !== undefined && x >= 1 && x <= 8 && pinsStanding(frame.slice(0, r)) === 10;
}

function isValidSplits(splits, frames) {
  if (!Array.isArray(splits) || splits.length > 21) return false;
  const seen = new Set();
  return splits.every((s) => {
    if (!Array.isArray(s) || s.length !== 2 || !Number.isInteger(s[0]) || !Number.isInteger(s[1])) return false;
    const [f, r] = s;
    if (f < 0 || f >= FRAME_COUNT || seen.has(`${f}-${r}`)) return false;
    seen.add(`${f}-${r}`);
    return isSplitPossible(frames[f], r);
  });
}

// Converti si le lancer suivant fait tomber toutes les quilles restantes (spare)
function isSplitConverted(frame, r) {
  return frame[r + 1] !== undefined && frame[r] + frame[r + 1] === 10;
}

// Strikes, spares, plus longue série de strikes et splits d'une partie complète
function gameStats(frames, splits = []) {
  let strikes = 0, spares = 0, streak = 0, bestStreak = 0;
  frames.forEach((frame) => {
    let standing = 10;
    frame.forEach((x) => {
      if (x === 10 && standing === 10) {
        strikes += 1;
        streak += 1;
        bestStreak = Math.max(bestStreak, streak);
      } else {
        if (x === standing) spares += 1;
        streak = 0;
      }
      standing -= x;
      if (standing === 0) standing = 10;
    });
  });
  const splitCount = splits.length;
  const splitsConverted = splits.filter(([f, r]) => isSplitConverted(frames[f], r)).length;
  return { strikes, spares, bestStreak, splits: splitCount, splitsConverted };
}

module.exports = {
  FRAME_COUNT, emptyGame, pinsStanding, rollsNeeded, isFrameComplete, isGameComplete,
  isValidGame, frameTotals, gameScore, rollSymbol, isSplitPossible, isValidSplits,
  isSplitConverted, gameStats,
};
