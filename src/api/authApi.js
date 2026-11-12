import { ADMIN_API_URL } from './config.js';
import { tokenStore } from '../auth/tokenStore.js';

// Authentication against the admin backend (rag-admin-panel Node service).
// The chat backend has no login endpoint; if the two share a JWT secret + claims, this
// token also works for chat (otherwise set VITE_CHAT_TOKEN explicitly).
async function post(path, body, { auth = false } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth) {
    const t = tokenStore.get();
    if (t) headers.Authorization = `Bearer ${t}`;
  }
  const res = await fetch(`${ADMIN_API_URL}${path}`, { method: 'POST', headers, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.message || `HTTP ${res.status}`);
  return data;
}

export async function login(username, password) {
  const data = await post('/auth/login', { username, password });
  if (data?.token) tokenStore.set(data.token);
  return data; // { token, user }
}

export async function fetchMe() {
  const t = tokenStore.get();
  if (!t) return null;
  const res = await fetch(`${ADMIN_API_URL}/auth/me`, { headers: { Authorization: `Bearer ${t}` } });
  if (!res.ok) return null;
  return res.json(); // user
}

export function logout() {
  tokenStore.clear();
}
