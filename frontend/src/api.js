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

export async function request(path, { method = 'GET', body, code } = {}) {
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
