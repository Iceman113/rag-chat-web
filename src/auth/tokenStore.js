// Persisted login token (from the admin backend /auth/login). Used for the admin backend
// calls, and for the chat backend when no explicit VITE_CHAT_TOKEN is provided.
const TOKEN_KEY = 'rag_chat_token';

export const tokenStore = {
  get() {
    try {
      return localStorage.getItem(TOKEN_KEY) || '';
    } catch {
      return '';
    }
  },
  set(token) {
    try {
      localStorage.setItem(TOKEN_KEY, token);
    } catch {
      /* ignore */
    }
  },
  clear() {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* ignore */
    }
  },
};
