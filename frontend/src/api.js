const API = "/api";

const codeKey = (groupId) => `striketracker:code:${groupId}`;

// Le code d'un groupe déverrouillé est mémorisé sur l'appareil
export function getStoredCode(groupId) {
  try { return localStorage.getItem(codeKey(groupId)); } catch { return null; }
}

export function storeCode(groupId, code) {
  try {
    if (code) localStorage.setItem(codeKey(groupId), code);
    else localStorage.removeItem(codeKey(groupId));
  } catch { /* stockage indisponible : le code reste en mémoire le temps de la session */ }
}

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// En démo, aucune requête ne part : l'API est simulée dans le navigateur
const demo = process.env.REACT_APP_DEMO === 'true' ? require('./demoApi') : null;

export async function request(path, { method = 'GET', body, code } = {}) {
  if (demo) {
    try {
      return await demo.demoRequest(path, { method, body, code });
    } catch (err) {
      throw new ApiError(err.message, err.status || 500);
    }
  }
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (code) headers['X-Group-Code'] = code;

  const res = await fetch(`${API}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || `Erreur ${res.status}`, res.status);
  return data;
}
