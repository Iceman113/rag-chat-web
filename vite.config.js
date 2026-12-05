import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev server on 5173. The app talks to TWO backends (see .env.example):
//   - VITE_CHAT_API_URL   → rag-assistant-service (chat, SSE)
//   - VITE_ADMIN_API_URL  → rag-admin-panel Node backend (documents / concepts / graph)
// Both are called with an Authorization: Bearer <dev token> header (CORS is open on the
// chat service), so no dev proxy is strictly required; add one here if you prefer.
// BASE_PATH: the sub-path the build is served from. The GitHub Pages workflow sets it to
// '/rag-chat-web/'; any other (root-served) host uses the default '/'.
export default defineConfig({
  base: process.env.BASE_PATH || '/',
  plugins: [react()],
  server: { port: 5173, host: true },
});
