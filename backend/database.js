const Database = require("better-sqlite3");
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const dataDir = path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const db = new Database(path.join(dataDir, 'database.db'));

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS groups (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    emoji TEXT NOT NULL DEFAULT '🎳',
    codeHash TEXT,
    createdAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS players (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    color TEXT NOT NULL,
    emoji TEXT NOT NULL DEFAULT '🎳',
    groupId TEXT REFERENCES groups(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS scores (
    id TEXT PRIMARY KEY,
    playerId TEXT NOT NULL,
    score INTEGER NOT NULL,
    date TEXT NOT NULL,
    FOREIGN KEY (playerId) REFERENCES players(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_scores_player ON scores(playerId);
`);

// Migration : les bases d'avant les groupes n'ont pas de colonne groupId
const playerColumns = db.prepare("PRAGMA table_info(players)").all().map(c => c.name);
if (!playerColumns.includes('groupId')) {
  db.exec("ALTER TABLE players ADD COLUMN groupId TEXT REFERENCES groups(id) ON DELETE CASCADE");
}
db.exec("CREATE INDEX IF NOT EXISTS idx_players_group ON players(groupId)");

// Détail lancer par lancer (JSON), présent seulement pour les parties saisies avec le tableau
const scoreColumns = db.prepare("PRAGMA table_info(scores)").all().map(c => c.name);
if (!scoreColumns.includes('frames')) {
  db.exec("ALTER TABLE scores ADD COLUMN frames TEXT");
}
// Lancers ayant laissé un split (JSON, liste de [frame, lancer]), avec le détail des frames
if (!scoreColumns.includes('splits')) {
  db.exec("ALTER TABLE scores ADD COLUMN splits TEXT");
}

function newId() {
  return crypto.randomBytes(6).toString('base64url');
}

function hashCode(code) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(code, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

function checkCode(code, stored) {
  if (!code || !stored) return false;
  const [salt, hash] = stored.split(':');
  const candidate = crypto.scryptSync(code, salt, 32);
  return crypto.timingSafeEqual(candidate, Buffer.from(hash, 'hex'));
}

// Les joueurs d'avant les groupes sont rattachés à un groupe créé pour eux
const orphans = db.prepare("SELECT COUNT(*) AS n FROM players WHERE groupId IS NULL").get().n;
if (orphans > 0) {
  const legacyCode = process.env.LEGACY_GROUP_CODE;
  const id = newId();
  db.transaction(() => {
    db.prepare("INSERT INTO groups (id, name, emoji, codeHash, createdAt) VALUES (?, ?, ?, ?, ?)")
      .run(id, process.env.LEGACY_GROUP_NAME || 'Groupe principal', process.env.LEGACY_GROUP_EMOJI || '🎳',
        legacyCode ? hashCode(legacyCode) : null, new Date().toISOString());
    db.prepare("UPDATE players SET groupId = ? WHERE groupId IS NULL").run(id);
  })();
  console.log(`Migration : ${orphans} joueur(s) rattaché(s) au groupe ${id}`);
}

module.exports = { db, newId, hashCode, checkCode };
