// Central config read from Vite env (see .env.example). Two separate backends.
import { tokenStore } from '../auth/tokenStore.js';

export const CHAT_API_URL = import.meta.env.VITE_CHAT_API_URL || 'http://localhost:5010/api/v1';
export const CHAT_TOKEN = import.meta.env.VITE_CHAT_TOKEN || '';

export const ADMIN_API_URL = import.meta.env.VITE_ADMIN_API_URL || 'http://localhost:4000/api';
export const ADMIN_TOKEN = import.meta.env.VITE_ADMIN_TOKEN || '';

// Effective tokens (dynamic): a real login token (admin backend /auth/login) wins for the
// admin backend; the chat backend prefers an explicit env token (correct claims: caller...),
// falling back to the login token when the same JWT secret/claims are shared.
export const getAdminToken = () => tokenStore.get() || ADMIN_TOKEN;
export const getChatToken = () => CHAT_TOKEN || tokenStore.get();

export const DEFAULT_THREAD_ID = import.meta.env.VITE_DEFAULT_THREAD_ID || 'default';
export const DEFAULT_LANGUAGE = import.meta.env.VITE_DEFAULT_LANGUAGE || 'hu';

// The chat RouterRetriever answers from ONE tool; its tool_name maps to the Weaviate
// namespace used by the admin backend for the document/concepts/graph lookups.
const TOOL_TO_NAMESPACE = {
  health_knowledge_db: 'Health',
  social_knowledge_db: 'Social',
  serious_games_db: 'MentalFitness',
  // Arbitrary namespaces expose tool_name = "<slug>_db" (see service default_tool_name).
  labtestresult_db: 'LabTestResult',
  law_db: 'Law',
  disease_db: 'Disease',
  bme_db: 'BME',
};

// Values a backend might report that are NOT real namespaces (internal engine label or
// web-search tools). These must never be sent to the admin backend as a namespace.
const NON_NAMESPACE_VALUES = new Set(['retriever', 'general_web_search', 'TavilySearch', 'GoogleSearch', '']);

// Best-effort namespace for a source, given the answering tool. Web-search tools
// (general_web_search) have no namespace → null (right panel falls back to chunk text).
export function namespaceForTool(toolName) {
  return TOOL_TO_NAMESPACE[toolName] || null;
}

/**
 * Resolve the namespace to use for a source. Prefer the per-node namespace stamped by the
 * backend, but reject non-namespace sentinels (e.g. "retriever" from older builds); fall back
 * to deriving it from the answering tool_name.
 */
export function resolveNamespace(nodeNamespace, toolName) {
  if (nodeNamespace && !NON_NAMESPACE_VALUES.has(nodeNamespace)) return nodeNamespace;
  return namespaceForTool(toolName);
}
