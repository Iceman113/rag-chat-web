import { CHAT_API_URL, getChatToken } from './config.js';

// The clarification pre-step can be switched off without a code change.
export const CLARIFY_ENABLED = import.meta.env.VITE_CLARIFY_ENABLED !== 'false';
const CLARIFY_TIMEOUT_MS = 25000;

/**
 * Ask the rag-assistant-service whether it needs more context before answering
 * (POST /case-assistant/clarify). Returns { needs_clarification, reasoning, questions[], round, max_rounds }.
 * Fails open: any error / timeout resolves to { needs_clarification: false } so the chat always answers.
 *
 * questions[]: { id, text, answer_type: 'yes_no'|'single_choice'|'multi_choice'|'number'|'date'|'text', options[], why }
 */
export async function clarify({
  message, attachmentsText, attachmentNames = [], history = [], answers = [], round = 0, language = 'hu',
}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getChatToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CLARIFY_TIMEOUT_MS);
  try {
    const res = await fetch(`${CHAT_API_URL}/case-assistant/clarify`, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        user_message: message.slice(0, 4000),
        attachments_text: attachmentsText || null,
        attachment_names: attachmentNames.slice(0, 10),
        history: history.slice(-12),
        answers,
        round,
        user_language: language,
      }),
    });
    if (!res.ok) {
      console.warn('clarify failed:', res.status);
      return { needs_clarification: false };
    }
    return await res.json();
  } catch (e) {
    console.warn('clarify error:', e?.message);
    return { needs_clarification: false };
  } finally {
    clearTimeout(timer);
  }
}
