import { CHAT_API_URL, getChatToken } from './config.js';

/**
 * Lab Timeline (rag-assistant-service /lab-timeline): the user's own lab results over time.
 * Every call works on the logged-in user's data only (user id from the JWT).
 */
export const LAB_ENABLED = import.meta.env.VITE_LAB_TIMELINE_ENABLED !== 'false';

const headers = (json = true) => {
  const h = json ? { 'Content-Type': 'application/json' } : {};
  const token = getChatToken();
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
};

async function call(path, { method = 'GET', body, timeoutMs = 60000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${CHAT_API_URL}/lab-timeline${path}`, {
      method,
      headers: headers(body !== undefined),
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    if (res.status === 204) return null;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const d = data?.detail;
      const err = new Error((typeof d === 'string' ? d : d?.message || d?.[0]?.msg) || `HTTP ${res.status}`);
      err.status = res.status;
      err.detail = d;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

/** Draft extraction of an attached report — nothing is stored. Resolves to null on any error (the chat goes on). */
export async function extractLab({ text, fileName, language = 'hu' }) {
  try {
    return await call('/extract', { method: 'POST', body: { text: text.slice(0, 60000), file_name: fileName, user_language: language }, timeoutMs: 90000 });
  } catch (e) {
    console.warn('lab extract failed:', e?.message);
    return null;
  }
}

export const saveLabReport = (report) => call('/reports', { method: 'POST', body: report });
export const listLabReports = () => call('/reports');
export const getLabReport = (id) => call(`/reports/${encodeURIComponent(id)}`);
export const deleteLabReport = (id) => call(`/reports/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const deleteAllLab = () => call('/reports', { method: 'DELETE' });
export const getLabTimeline = (language = 'hu') => call(`/timeline?user_language=${encodeURIComponent(language)}`);

/** The user's relevant earlier results for a chat message; '' on error or after 4 s (the chat must not wait for it). */
export async function getLabContext({ text, language = 'hu', attachmentIsLab = false }) {
  try {
    const r = await call('/context', { method: 'POST', body: { text: text.slice(0, 60000), user_language: language, attachment_is_lab: attachmentIsLab }, timeoutMs: 4000 });
    return r || { text: '', tests: [] };
  } catch {
    return { text: '', tests: [] };
  }
}

/** Download the whole history as CSV (the endpoint needs the Authorization header, so no plain link). */
export async function downloadLabCsv(language = 'hu') {
  const res = await fetch(`${CHAT_API_URL}/lab-timeline/export.csv?user_language=${encodeURIComponent(language)}`, { headers: headers(false) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const blob = await res.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = language === 'hu' ? 'laboreredmenyek.csv' : 'lab-results.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
