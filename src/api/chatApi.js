import { CHAT_API_URL, getChatToken } from './config.js';

/**
 * Streamed chat against the rag-assistant-service:
 *   POST /chat-system/chat  (always SSE, media type text/event-stream)
 * Each SSE line is `data: <json>\n\n`. The `final` event's `data` field is itself a
 * JSON-STRING of UserMessageResponse (double parse). We use fetch + a stream reader
 * (not EventSource) so we can send the Authorization header and a POST body.
 *
 * Callbacks: onDelta(chunkText), onFinal(UserMessageResponse), onError({error_code,message,...}).
 * Returns the final UserMessageResponse (or null if only an error arrived).
 */
export async function streamChat(
  { message, threadId = 'default', language = 'hu', useCache = true, asOf = null },
  { onDelta, onFinal, onError, signal } = {},
) {
  const headers = { 'Content-Type': 'application/json', Accept: 'text/event-stream' };
  const token = getChatToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${CHAT_API_URL}/chat-system/chat`, {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({
      user_message: message,
      thread_id: threadId,
      user_language: language,
      use_streaming: true,
      // Personal messages (attachments, answers to follow-up questions) must not go to / come from the shared cache.
      use_llm_cache: useCache,
      verbose: true, // required so metadata[].node_text (used chunk) is populated
      // "as of" answers: a picked date, 'none' (= the current law, ignore dates in the question) or null (auto)
      ...(asOf ? { as_of: asOf } : {}),
    }),
  });

  if (!res.ok || !res.body) {
    let msg = `HTTP ${res.status}`;
    try {
      const j = await res.json();
      msg = j?.detail || j?.message || msg;
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalResponse = null;

  const handleEvent = (jsonStr) => {
    let outer;
    try {
      outer = JSON.parse(jsonStr);
    } catch {
      return;
    }
    if (outer.type === 'delta') {
      onDelta?.(outer.chunk || '');
    } else if (outer.type === 'final') {
      try {
        finalResponse = JSON.parse(outer.data);
      } catch {
        finalResponse = null;
      }
      if (finalResponse) onFinal?.(finalResponse);
    } else if (outer.type === 'error') {
      onError?.(outer);
    }
  };

  // eslint-disable-next-line no-constant-condition
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    // SSE events are separated by a blank line.
    let sep;
    while ((sep = buffer.indexOf('\n\n')) !== -1) {
      const rawEvent = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);
      for (const line of rawEvent.split('\n')) {
        const trimmed = line.startsWith('data:') ? line.slice(5).trim() : '';
        if (trimmed) handleEvent(trimmed);
      }
    }
  }
  return finalResponse;
}

/** Prior turns of a thread. Returns [] on any failure. Robust to the response being a
 *  bare array OR a wrapped object (pydantic-collections may serialize either way). */
export async function getChatHistory(threadId = 'default') {
  const headers = {};
  const token = getChatToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const res = await fetch(
      `${CHAT_API_URL}/chat-system/chat-history?thread_id=${encodeURIComponent(threadId)}`,
      { headers },
    );
    if (!res.ok) {
      console.warn('chat-history failed:', res.status);
      return [];
    }
    const data = await res.json();
    if (Array.isArray(data)) return data;
    for (const k of ['items', 'root', '__root__', 'history', 'messages', 'data']) {
      if (Array.isArray(data?.[k])) return data[k];
    }
    console.warn('chat-history: unexpected response shape', data);
    return [];
  } catch (e) {
    console.warn('chat-history error:', e?.message);
    return [];
  }
}

/**
 * Append one message to a thread's persistent history (POST /chat-history). We call this
 * after each turn because the streamed /chat engine persists to its OWN memory key, which
 * GET /chat-history does not read — so without this, reloaded threads come back empty.
 * Stores under the SAME key GET reads, so history + the next turn's condensation see it.
 */
export async function appendChatMessage(threadId, role, content, metadata = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getChatToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const res = await fetch(
      `${CHAT_API_URL}/chat-system/chat-history?thread_id=${encodeURIComponent(threadId)}`,
      { method: 'POST', headers, body: JSON.stringify({ role, content, metadata }) },
    );
    if (!res.ok) {
      let detail = '';
      try { detail = JSON.stringify(await res.json()); } catch { /* ignore */ }
      console.warn(`append chat message (${role}) → HTTP ${res.status} ${detail}`);
    }
  } catch (e) {
    console.warn('append chat message network error:', e?.message);
  }
}

/** List chat threads (newest first): [{ thread_id, name, created_at, last_message_at }]. */
export async function getThreads() {
  const headers = {};
  const token = getChatToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const res = await fetch(`${CHAT_API_URL}/chat-system/chat-threads`, { headers });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

/**
 * Answer/retrieval generation model of this chat service. Served by the rag-assistant-service
 * itself (GET/PUT /model-config), NOT the admin panel. Admin JWT role required for both.
 * GET → { provider, model, fastModel, providers, catalog, presets, restartRequired }.
 * PUT { provider, model, fastModel } writes config.json (a service restart applies it).
 */
export async function getModelConfig() {
  const headers = {};
  const token = getChatToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${CHAT_API_URL}/model-config`, { headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.detail || data?.message || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function updateModelConfig(payload) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getChatToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${CHAT_API_URL}/model-config`, {
    method: 'PUT',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.detail || data?.message || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

/** Clear a thread's history (204). Also removes the thread-registry entry. */
export async function clearChatHistory(threadId = 'default') {
  const headers = {};
  const token = getChatToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  await fetch(`${CHAT_API_URL}/chat-system/chat-history?thread_id=${encodeURIComponent(threadId)}`, {
    method: 'DELETE',
    headers,
  }).catch(() => {});
}

/**
 * Thumbs up / down on an answer: POST /chat-system/feedback with the exchange snapshot (FeedbackInput).
 * The admin panel imports these ratings into its eval-set feedback loop.
 */
export async function submitFeedback({ threadId, userMessage, response, language = 'hu', ragResponse = false, toolName, toolReason, metadata = [], rating, comment = '' }) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getChatToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${CHAT_API_URL}/chat-system/feedback`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      thread_id: threadId || 'default',
      user_message: userMessage,
      response,
      user_language: String(language || 'hu').slice(0, 2),
      rag_response: Boolean(ragResponse),
      tool_name: toolName || null,
      tool_reason: toolReason || null,
      metadata,
      rating,
      comment: String(comment || '').slice(0, 2000),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.detail?.[0]?.msg || data?.detail || data?.message || `HTTP ${res.status}`);
  return data;
}
