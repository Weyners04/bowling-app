const Anthropic = require("@anthropic-ai/sdk");

const MODEL = "claude-opus-5-5";
const MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

// Le client lit ANTHROPIC_API_KEY ; sans clé, la lecture photo est désactivée
const client = process.env.ANTHROPIC_API_KEY ? new Anthropic() : null;

const SCHEMA = {
  type: "object",
  properties: {
    rows: {
      type: "array",
      items: {
        type: "object",
        properties: {
          screenName: { type: "string" },
          score: { type: "integer" },
          playerId: { type: "string" },
        },
        required: ["screenName", "score", "playerId"],
        additionalProperties: false,
      },
    },
  },
  required: ["rows"],
  additionalProperties: false,
};

function buildPrompt(players) {
  const list = players.length
    ? players.map(p => `- id "${p.id}" : ${p.name}`).join("\n")
    : "(aucun joueur)";
  return `Cette photo montre l'écran de score d'une partie de bowling.
Pour chaque joueur affiché, relève le nom tel qu'il apparaît et son score total final de la partie (entre 0 et 300, la dernière valeur cumulée de la ligne, pas le score d'une frame).
Si l'écran affiche plusieurs parties pour un même joueur, renvoie une ligne par partie terminée.

Joueurs connus du groupe :
${list}

Pour chaque ligne, mets dans playerId l'id du joueur connu qui correspond au nom affiché (les noms à l'écran sont souvent abrégés, en majuscules ou tronqués). S'il n'y a pas de correspondance claire, mets une chaîne vide.
Ne renvoie que les scores que tu lis avec certitude ; si l'image n'est pas un écran de bowling, renvoie une liste vide.`;
}

class ScanError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

async function scanScores({ image, mediaType, players }) {
  if (!client) throw new ScanError("La lecture de photo n'est pas configurée sur le serveur", 503);
  if (!MEDIA_TYPES.includes(mediaType)) throw new ScanError("Format d'image non supporté", 400);

  let response;
  try {
    response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mediaType, data: image } },
          { type: "text", text: buildPrompt(players) },
        ],
      }],
    });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError)
      throw new ScanError("Service de lecture surchargé, réessaie dans un instant", 503);
    if (err instanceof Anthropic.BadRequestError)
      throw new ScanError("Image illisible ou trop volumineuse", 400);
    if (err instanceof Anthropic.APIError) {
      console.error("Anthropic API error:", err.status, err.message);
      throw new ScanError("Erreur du service de lecture");
    }
    throw err;
  }

  if (response.stop_reason === "refusal")
    throw new ScanError("La photo n'a pas pu être analysée");

  const text = response.content.filter(b => b.type === "text").map(b => b.text).join("");
  let parsed;
  try { parsed = JSON.parse(text); } catch { throw new ScanError("Réponse illisible du service de lecture"); }

  const knownIds = new Set(players.map(p => p.id));
  return (Array.isArray(parsed.rows) ? parsed.rows : [])
    .filter(r => Number.isInteger(r.score) && r.score >= 0 && r.score <= 300)
    .map(r => ({
      screenName: String(r.screenName || "").slice(0, 50),
      score: r.score,
      playerId: knownIds.has(r.playerId) ? r.playerId : "",
    }));
}

module.exports = { scanScores, ScanError, scanEnabled: !!client };
