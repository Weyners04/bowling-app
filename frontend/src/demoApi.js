// Mode démo (build avec REACT_APP_DEMO=true) : l'API est simulée dans le navigateur,
// les données sont gardées dans le localStorage. Sert à essayer l'app sans serveur.
import { isValidGame, isValidSplits, gameScore } from './bowling';

const KEY = 'striketracker:demo-db-v2';
const DEMO_CODE = '1234';

function makeId() {
  return Math.random().toString(36).slice(2, 10);
}

function daysAgo(n, hour = 20) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
}

function seed() {
  const g = 'demo';
  const players = [
    { id: 'p1', name: 'Alex', color: 'blue', emoji: '🦁', groupId: g },
    { id: 'p2', name: 'Sam', color: 'pink', emoji: '⭐', groupId: g },
    { id: 'p3', name: 'Lou', color: 'emerald', emoji: '🤖', groupId: g },
  ];
  // Quelques parties saisies au tableau : [joueur, frames, splits, il y a n jours]
  const sheets = [
    ['p1', [[10], [7, 3], [9, 0], [10], [0, 8], [8, 2], [0, 6], [10], [10], [10, 8, 1]], [[1, 0]], 2],
    ['p1', [[9, 1], [10], [8, 1], [7, 3], [10], [10], [6, 2], [9, 0], [10], [8, 2, 7]], [[3, 0]], 1],
    ['p2', [[8, 1], [7, 3], [6, 2], [10], [9, 0], [8, 2], [7, 1], [5, 4], [9, 1], [10, 7, 2]], [[2, 0], [7, 0]], 2],
    ['p2', [[7, 2], [8, 2], [10], [9, 0], [6, 3], [7, 3], [8, 1], [10], [7, 2], [9, 1, 8]], [], 1],
    ['p3', [[6, 3], [7, 1], [8, 2], [5, 4], [9, 0], [6, 2], [10], [7, 1], [8, 0], [6, 3]], [[1, 0]], 1],
  ];
  const scores = [
    [ 'p1', 142, 21 ], [ 'p2', 118, 21 ], [ 'p3', 97, 21 ],
    [ 'p1', 155, 14 ], [ 'p2', 131, 14 ], [ 'p3', 110, 14 ],
    [ 'p1', 149, 7 ], [ 'p2', 124, 7 ], [ 'p3', 121, 7 ],
  ].map(([playerId, score, d]) => ({ id: makeId(), playerId, score, date: daysAgo(d), frames: null, splits: null }));
  sheets.forEach(([playerId, frames, splits, d]) => {
    scores.push({ id: makeId(), playerId, score: gameScore(frames), date: daysAgo(d), frames, splits });
  });
  return {
    groups: [{ id: g, name: 'Groupe démo', emoji: '🎳', code: DEMO_CODE, createdAt: daysAgo(30) }],
    players,
    scores,
  };
}

let memory = null;
function load() {
  if (memory) return memory;
  try { memory = JSON.parse(localStorage.getItem(KEY)); } catch { memory = null; }
  if (!memory) memory = seed();
  return memory;
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(memory)); } catch { /* reste en mémoire */ }
}

class DemoError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

function publicGroup(g) {
  return { id: g.id, name: g.name, emoji: g.emoji, createdAt: g.createdAt, hasCode: true };
}

export async function demoRequest(path, { method = 'GET', body, code } = {}) {
  const db = load();
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);

  if (parts[0] !== 'groups') throw new DemoError('Introuvable', 404);

  if (parts.length === 1) {
    if (method === 'GET') {
      return db.groups.map(g => {
        const ps = db.players.filter(p => p.groupId === g.id).map(p => p.id);
        const ss = db.scores.filter(s => ps.includes(s.playerId));
        return {
          ...publicGroup(g), playerCount: ps.length, scoreCount: ss.length,
          lastPlayed: ss.reduce((m, s) => (m && m > s.date ? m : s.date), null),
        };
      });
    }
    const id = makeId();
    db.groups.push({ id, name: body.name, emoji: body.emoji || '🎳', code: body.code, createdAt: new Date().toISOString() });
    save();
    return { success: true, id };
  }

  const group = db.groups.find(g => g.id === parts[1]);
  if (!group) throw new DemoError('Groupe introuvable', 404);
  const sub = parts[2];

  if (sub === 'data') {
    const players = db.players.filter(p => p.groupId === group.id);
    const ids = players.map(p => p.id);
    const scores = db.scores.filter(s => ids.includes(s.playerId)).sort((a, b) => b.date.localeCompare(a.date));
    return { group: publicGroup(group), players, scores, features: { photoScan: false } };
  }

  if (code !== group.code) throw new DemoError('Code incorrect', 401);

  if (sub === 'verify') return { success: true, role: 'group' };

  if (!sub && method === 'PATCH') {
    if (body.name !== undefined) group.name = body.name.trim();
    if (body.emoji !== undefined) group.emoji = body.emoji;
    if (body.newCode !== undefined) group.code = body.newCode;
    save();
    return { success: true };
  }
  if (!sub && method === 'DELETE') {
    throw new DemoError("Réservé à l'administrateur", 403);
  }

  if (sub === 'players' && method === 'POST') {
    db.players.push({ id: makeId(), name: body.name.trim(), color: body.color, emoji: body.emoji || '🎳', groupId: group.id });
    save();
    return { success: true };
  }
  if (sub === 'players' && method === 'DELETE') {
    db.players = db.players.filter(p => !(p.id === parts[3] && p.groupId === group.id));
    db.scores = db.scores.filter(s => s.playerId !== parts[3]);
    save();
    return { success: true };
  }

  if (sub === 'scores' && method === 'POST') {
    const { playerId, score, date, frames, splits } = body;
    if (frames && !isValidGame(frames)) throw new DemoError('Feuille de score invalide', 400);
    if (splits && (!frames || !isValidSplits(splits, frames))) throw new DemoError('Splits invalides', 400);
    const value = frames ? gameScore(frames) : parseInt(score, 10);
    if (isNaN(value) || value < 0 || value > 300) throw new DemoError('Le score doit être entre 0 et 300', 400);
    db.scores.push({ id: makeId(), playerId, score: value, date, frames: frames || null, splits: frames ? splits || [] : null });
    save();
    return { success: true };
  }
  if (sub === 'scores' && method === 'DELETE') {
    db.scores = db.scores.filter(s => s.id !== parts[3]);
    save();
    return { success: true };
  }

  throw new DemoError('Non disponible en démo', 400);
}
