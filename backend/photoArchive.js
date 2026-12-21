// Archive des photos lues, pour améliorer plus tard la lecture (ou entraîner un modèle).
// Une lecture = un dossier data/photos/<groupe>/<date>_<id>/ :
//   original.jpg  la photo d'origine (sans métadonnées, déjà tournée dans le bon sens)
//   grille.jpg    la grille des 10 tours redressée, telle qu'elle a été lue
//   lecture.json  coins placés, tableau proposé par la lecture, tableau final enregistré
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { isValidGame, isValidSplits } = require("./bowling");

const ROOT = path.join(__dirname, "data", "photos");
const MAX_ORIGINAL = 15 * 1024 * 1024;
const MAX_GRID = 3 * 1024 * 1024;

class ArchiveError extends Error {}

// data:image/jpeg;base64,... → Buffer, en vérifiant que c'est bien un JPEG
function jpegFrom(dataUrl, max, label) {
  const m = typeof dataUrl === "string" && dataUrl.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
  if (!m) throw new ArchiveError(`${label} : image JPEG attendue`);
  const buf = Buffer.from(m[1], "base64");
  if (buf.length > max) throw new ArchiveError(`${label} : image trop lourde`);
  if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new ArchiveError(`${label} : image JPEG invalide`);
  return buf;
}

const isPoint = (p) => Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === "number" && Number.isFinite(v));
const isQuad = (q) => Array.isArray(q) && q.length === 4 && q.every(isPoint);

function cleanProposed(p) {
  if (!p || typeof p !== "object") throw new ArchiveError("Lecture proposée invalide");
  const frames = p.frames === null ? null : p.frames;
  if (frames !== null && !isValidGame(frames)) throw new ArchiveError("Lecture proposée invalide");
  return {
    frames,
    splits: frames && isValidSplits(p.splits || [], frames) ? p.splits || [] : [],
    doubtful: Array.isArray(p.doubtful) ? p.doubtful.filter(Number.isInteger) : [],
    confident: !!p.confident,
    readScore: Number.isInteger(p.readScore) ? p.readScore : null,
    // Lecture brute, case par case : utile pour comprendre les erreurs
    totals: Array.isArray(p.totals) ? p.totals.map((t) => (Number.isInteger(t) ? t : null)) : [],
    observations: Array.isArray(p.observations) ? p.observations : [],
  };
}

function cleanFinal(f, proposedCount) {
  if (!f || typeof f !== "object" || !isValidGame(f.frames)) throw new ArchiveError("Tableau final invalide");
  if (!isValidSplits(f.splits || [], f.frames)) throw new ArchiveError("Splits invalides");
  const line = Number.isInteger(f.line) && f.line >= 0 && f.line < proposedCount ? f.line : null;
  return { line, playerId: typeof f.playerId === "string" ? f.playerId : null, frames: f.frames, splits: f.splits || [] };
}

// Tours modifiés à la main entre la lecture proposée et le tableau enregistré
function corrections(proposed, final) {
  return final.map((f) => {
    const p = f.line === null ? null : proposed[f.line];
    if (!p || !p.frames) return { line: f.line, frames: "tout" };
    const changed = [];
    for (let i = 0; i < 10; i++) {
      const splitKey = (s) => JSON.stringify(s.filter(([fr]) => fr === i));
      if (JSON.stringify(p.frames[i]) !== JSON.stringify(f.frames[i]) || splitKey(p.splits) !== splitKey(f.splits)) changed.push(i);
    }
    return { line: f.line, frames: changed };
  });
}

function saveScan(group, body) {
  const original = jpegFrom(body.original, MAX_ORIGINAL, "Photo");
  const grid = jpegFrom(body.grid, MAX_GRID, "Grille");
  if (!isQuad(body.quad) || !isQuad(body.refinedQuad)) throw new ArchiveError("Coins de la grille invalides");
  if (!Number.isInteger(body.rows) || body.rows < 1 || body.rows > 8) throw new ArchiveError("Nombre de lignes invalide");
  if (!Array.isArray(body.proposed) || body.proposed.length !== body.rows) throw new ArchiveError("Lecture proposée invalide");
  if (!Array.isArray(body.final) || body.final.length < 1 || body.final.length > 8) throw new ArchiveError("Tableau final invalide");

  const proposed = body.proposed.map(cleanProposed);
  const final = body.final.map((f) => cleanFinal(f, proposed.length));
  const meta = {
    version: 1,
    savedAt: new Date().toISOString(),
    group: { id: group.id, name: group.name },
    image: { width: Number(body.width) || null, height: Number(body.height) || null },
    quad: body.quad, // coins placés à la main, en pixels de original.jpg
    refinedQuad: body.refinedQuad, // coins après recalage automatique
    rows: body.rows,
    proposed,
    final,
    corrections: corrections(proposed, final),
  };
  const json = JSON.stringify(meta, null, 2);
  if (json.length > 512 * 1024) throw new ArchiveError("Données de lecture trop volumineuses");

  const stamp = meta.savedAt.replace(/[:.]/g, "-").slice(0, 19);
  const dir = path.join(ROOT, group.id.replace(/[^A-Za-z0-9_-]/g, "_"), `${stamp}_${crypto.randomBytes(4).toString("hex")}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "original.jpg"), original);
  fs.writeFileSync(path.join(dir, "grille.jpg"), grid);
  fs.writeFileSync(path.join(dir, "lecture.json"), json);
  return path.relative(ROOT, dir);
}

module.exports = { saveScan, ArchiveError };
