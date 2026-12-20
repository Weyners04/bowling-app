const express = require("express");
const cors = require("cors");
const crypto = require("crypto");
const { db, newId, hashCode, checkCode } = require("./database");
const { scanScores, ScanError, scanEnabled } = require("./scoreScanner");
const { isValidGame, isValidSplits, gameScore } = require("./bowling");

const app = express();
const PORT = process.env.PORT || 3001;
const CORS_ORIGIN = process.env.CORS_ORIGIN || "*";
const ADMIN_CODE = process.env.ADMIN_CODE || "";

const VALID_COLORS = ['blue', 'red', 'emerald', 'yellow', 'purple', 'pink'];

app.use(cors({ origin: CORS_ORIGIN }));
// La route de lecture photo reçoit une image en base64 : limite plus large, montée avant le parseur global
app.use("/api/groups/:groupId/scan-scores", express.json({ limit: "8mb" }));
app.use(express.json());

// L'app est derrière Cloudflare → Caddy → nginx : l'IP du client arrive dans les en-têtes
function clientIp(req) {
  return req.get('CF-Connecting-IP') || req.get('X-Real-IP') || req.ip;
}

// Compteur en mémoire : au plus `max` événements par IP sur la fenêtre donnée
function createLimiter(max, windowMs) {
  const hits = new Map();
  return {
    blocked(ip) {
      const entry = hits.get(ip);
      if (!entry || Date.now() - entry.start > windowMs) return false;
      return entry.count >= max;
    },
    record(ip) {
      const entry = hits.get(ip);
      if (!entry || Date.now() - entry.start > windowMs) hits.set(ip, { start: Date.now(), count: 1 });
      else entry.count += 1;
    },
  };
}

const failedCodes = createLimiter(10, 15 * 60 * 1000);
const groupCreations = createLimiter(5, 60 * 60 * 1000);
// Chaque lecture photo est un appel payant à l'API Claude
const scoreScans = createLimiter(30, 60 * 60 * 1000);

function isAdminCode(code) {
  if (!ADMIN_CODE || !code) return false;
  const a = crypto.createHash('sha256').update(code).digest();
  const b = crypto.createHash('sha256').update(ADMIN_CODE).digest();
  return crypto.timingSafeEqual(a, b);
}

function validCode(code) {
  return typeof code === 'string' && code.length >= 4 && code.length <= 64;
}

function validName(name, max) {
  return typeof name === 'string' && name.trim().length > 0 && name.length <= max;
}

// Charge le groupe de l'URL dans req.group
function loadGroup(req, res, next) {
  const group = db.prepare("SELECT * FROM groups WHERE id = ?").get(req.params.groupId);
  if (!group) return res.status(404).json({ error: "Groupe introuvable" });
  req.group = group;
  next();
}

// Exige le code du groupe (ou le code admin) dans l'en-tête X-Group-Code
function requireCode(req, res, next) {
  const ip = clientIp(req);
  if (failedCodes.blocked(ip))
    return res.status(429).json({ error: "Trop de codes erronés, réessaie dans 15 minutes" });

  const code = req.get('X-Group-Code');
  if (isAdminCode(code)) req.role = 'admin';
  else if (checkCode(code, req.group.codeHash)) req.role = 'group';
  else {
    failedCodes.record(ip);
    return res.status(401).json({ error: "Code incorrect" });
  }
  next();
}

function requireAdmin(req, res, next) {
  if (req.role !== 'admin')
    return res.status(403).json({ error: "Réservé à l'administrateur" });
  next();
}

function publicGroup(g) {
  return { id: g.id, name: g.name, emoji: g.emoji, createdAt: g.createdAt, hasCode: !!g.codeHash };
}

app.get("/api/groups", (req, res) => {
  try {
    const groups = db.prepare(`
      SELECT g.*,
        (SELECT COUNT(*) FROM players p WHERE p.groupId = g.id) AS playerCount,
        (SELECT COUNT(*) FROM scores s JOIN players p ON p.id = s.playerId WHERE p.groupId = g.id) AS scoreCount,
        (SELECT MAX(s.date) FROM scores s JOIN players p ON p.id = s.playerId WHERE p.groupId = g.id) AS lastPlayed
      FROM groups g
      ORDER BY COALESCE(lastPlayed, g.createdAt) DESC
    `).all();
    res.json(groups.map(g => ({
      ...publicGroup(g),
      playerCount: g.playerCount,
      scoreCount: g.scoreCount,
      lastPlayed: g.lastPlayed,
    })));
  } catch {
    res.status(500).json({ error: "Failed to fetch groups" });
  }
});

app.post("/api/groups", (req, res) => {
  try {
    const ip = clientIp(req);
    if (groupCreations.blocked(ip))
      return res.status(429).json({ error: "Trop de groupes créés, réessaie plus tard" });

    const { name, emoji, code } = req.body;
    if (!validName(name, 40))
      return res.status(400).json({ error: "Le nom est requis (40 caractères max)" });
    if (!validCode(code))
      return res.status(400).json({ error: "Le code doit faire entre 4 et 64 caractères" });

    const id = newId();
    db.prepare("INSERT INTO groups (id, name, emoji, codeHash, createdAt) VALUES (?, ?, ?, ?, ?)")
      .run(id, name.trim(), typeof emoji === 'string' && emoji.length <= 8 ? emoji : '🎳',
        hashCode(code), new Date().toISOString());
    groupCreations.record(ip);
    res.json({ success: true, id });
  } catch {
    res.status(500).json({ error: "Failed to create group" });
  }
});

app.get("/api/groups/:groupId/data", loadGroup, (req, res) => {
  try {
    const players = db.prepare("SELECT id, name, color, emoji FROM players WHERE groupId = ?").all(req.group.id);
    const scores = db.prepare(`
      SELECT s.* FROM scores s JOIN players p ON p.id = s.playerId
      WHERE p.groupId = ? ORDER BY s.date DESC
    `).all(req.group.id);
    res.json({
      group: publicGroup(req.group),
      players,
      scores: scores.map(s => ({
        ...s,
        frames: s.frames ? JSON.parse(s.frames) : null,
        splits: s.splits ? JSON.parse(s.splits) : null,
      })),
      features: { photoScan: scanEnabled },
    });
  } catch {
    res.status(500).json({ error: "Failed to fetch data" });
  }
});

app.post("/api/groups/:groupId/verify", loadGroup, requireCode, (req, res) => {
  res.json({ success: true, role: req.role });
});

app.patch("/api/groups/:groupId", loadGroup, requireCode, (req, res) => {
  try {
    const { name, emoji, newCode } = req.body;
    if (name !== undefined && !validName(name, 40))
      return res.status(400).json({ error: "Le nom est requis (40 caractères max)" });
    if (emoji !== undefined && (typeof emoji !== 'string' || emoji.length > 8))
      return res.status(400).json({ error: "Emoji invalide" });
    if (newCode !== undefined && !validCode(newCode))
      return res.status(400).json({ error: "Le code doit faire entre 4 et 64 caractères" });

    db.prepare("UPDATE groups SET name = ?, emoji = ?, codeHash = ? WHERE id = ?").run(
      name !== undefined ? name.trim() : req.group.name,
      emoji !== undefined ? emoji : req.group.emoji,
      newCode !== undefined ? hashCode(newCode) : req.group.codeHash,
      req.group.id,
    );
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: "Failed to update group" });
  }
});

app.delete("/api/groups/:groupId", loadGroup, requireCode, requireAdmin, (req, res) => {
  try {
    db.prepare("DELETE FROM groups WHERE id = ?").run(req.group.id);
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: "Failed to delete group" });
  }
});

app.post("/api/groups/:groupId/players", loadGroup, requireCode, (req, res) => {
  try {
    const { name, color, emoji } = req.body;
    if (!validName(name, 50))
      return res.status(400).json({ error: "Le nom est requis (50 caractères max)" });
    if (!VALID_COLORS.includes(color))
      return res.status(400).json({ error: "Couleur invalide" });

    db.prepare("INSERT INTO players (id, name, color, emoji, groupId) VALUES (?, ?, ?, ?, ?)")
      .run(newId(), name.trim(), color, emoji || '🎳', req.group.id);
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: "Failed to add player" });
  }
});

app.post("/api/groups/:groupId/scores", loadGroup, requireCode, (req, res) => {
  try {
    const { playerId, score, date, frames, splits } = req.body;
    if (!playerId || typeof playerId !== 'string')
      return res.status(400).json({ error: "Invalid playerId" });

    // Avec le détail des frames, le score est recalculé ici : il ne peut pas contredire les lancers
    if (frames !== undefined && frames !== null && !isValidGame(frames))
      return res.status(400).json({ error: "Feuille de score invalide" });
    if (splits !== undefined && splits !== null && (!frames || !isValidSplits(splits, frames)))
      return res.status(400).json({ error: "Splits invalides" });
    const scoreNum = frames ? gameScore(frames) : parseInt(score, 10);
    if (isNaN(scoreNum) || scoreNum < 0 || scoreNum > 300)
      return res.status(400).json({ error: "Le score doit être entre 0 et 300" });
    if (!date || isNaN(Date.parse(date)))
      return res.status(400).json({ error: "Date invalide" });
    if (new Date(date) > new Date(Date.now() + 2 * 60 * 60 * 1000))
      return res.status(400).json({ error: "La date ne peut pas être dans le futur" });

    const player = db.prepare("SELECT id FROM players WHERE id = ? AND groupId = ?").get(playerId, req.group.id);
    if (!player)
      return res.status(404).json({ error: "Joueur introuvable" });

    db.prepare("INSERT INTO scores (id, playerId, score, date, frames, splits) VALUES (?, ?, ?, ?, ?, ?)")
      .run(newId(), playerId, scoreNum, date,
        frames ? JSON.stringify(frames) : null,
        frames ? JSON.stringify(splits || []) : null);
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: "Failed to add score" });
  }
});

app.post("/api/groups/:groupId/scan-scores", loadGroup, requireCode, async (req, res) => {
  try {
    const ip = clientIp(req);
    if (scoreScans.blocked(ip))
      return res.status(429).json({ error: "Trop de photos analysées, réessaie plus tard" });

    const { image, mediaType } = req.body;
    if (typeof image !== 'string' || !image || typeof mediaType !== 'string')
      return res.status(400).json({ error: "Image manquante" });

    const players = db.prepare("SELECT id, name FROM players WHERE groupId = ?").all(req.group.id);
    scoreScans.record(ip);
    const rows = await scanScores({ image, mediaType, players });
    res.json({ rows });
  } catch (err) {
    if (err instanceof ScanError) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: "Impossible d'analyser la photo" });
  }
});

app.delete("/api/groups/:groupId/players/:id", loadGroup, requireCode, (req, res) => {
  try {
    const result = db.prepare("DELETE FROM players WHERE id = ? AND groupId = ?").run(req.params.id, req.group.id);
    if (result.changes === 0)
      return res.status(404).json({ error: "Joueur introuvable" });
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: "Failed to delete player" });
  }
});

app.delete("/api/groups/:groupId/scores/:id", loadGroup, requireCode, (req, res) => {
  try {
    const result = db.prepare(`
      DELETE FROM scores WHERE id = ?
        AND playerId IN (SELECT id FROM players WHERE groupId = ?)
    `).run(req.params.id, req.group.id);
    if (result.changes === 0)
      return res.status(404).json({ error: "Score introuvable" });
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: "Failed to delete score" });
  }
});

app.listen(PORT, () => console.log(`Server on port ${PORT}`));
