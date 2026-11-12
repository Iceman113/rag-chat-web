import { CHAT_API_URL, getChatToken } from './config.js';

// The sentence-level citation check can be switched off without a code change.
export const CITATION_CHECK_ENABLED = import.meta.env.VITE_CITATION_CHECK_ENABLED !== 'false';
const TIMEOUT_MS = 45000;

/**
 * POST /citation-check (rag-assistant-service): every sentence of the answer with
 * { i, start, end, text, status: supported|partial|unsupported|unverified|skipped, source, quote, reason }.
 * `source` is an index into `sources`. Fails soft: returns null on any error (the answer stays as it is).
 */
export async function checkCitations({ answer, sources, language = 'hu' }) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getChatToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${CHAT_API_URL}/citation-check`, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        answer,
        sources: sources.map((s) => ({ text: s.node_text || '', url: s.url || null, title: s.title || null, node_id: s.node_id || null })),
        language,
      }),
    });
    if (!res.ok) {
      console.warn('citation check failed:', res.status);
      return null;
    }
    return await res.json();
  } catch (e) {
    console.warn('citation check failed:', e.message);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
