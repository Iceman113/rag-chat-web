import { ADMIN_API_URL, getAdminToken } from './config.js';

// Thin client for the rag-admin-panel Node backend (documents / concepts / graph).
// Auth is a Bearer token (admin role required for these routes).
async function request(path, { method = 'GET', body } = {}) {
  const headers = {};
  const token = getAdminToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${ADMIN_API_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.message || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

const q = (namespace) => `?namespace=${encodeURIComponent(namespace)}`;

/** Full document (incl. reconstructed `text`) by stable id (= URL for ingested docs). */
export const getDocument = (namespace, id) =>
  request(`/documents/${encodeURIComponent(id)}${q(namespace)}`);

/** Ontology/glossary concepts of a document: [{ id, label, definition, sourceTerms[] }]. */
export const getDocumentConcepts = (namespace, id, url) =>
  request(`/documents/${encodeURIComponent(id)}/concepts${q(namespace)}${url ? `&url=${encodeURIComponent(url)}` : ''}`);

/** Related documents both directions + directed graph: { focus, outgoing[], incoming[], graph }. */
export const getDocumentReferences = (namespace, id) =>
  request(`/documents/${encodeURIComponent(id)}/references${q(namespace)}`);

/** Resolve a graph DOCUMENT url → { id, title, url, namespace }. */
export const resolveGraphDoc = (url, namespace) =>
  request(`/graph/document/resolve?url=${encodeURIComponent(url)}${namespace ? `&namespace=${encodeURIComponent(namespace)}` : ''}`);

/** Neighborhood subgraph of a concept (focus mode): { nodes, links, focusId }. */
export const getConceptNeighbors = (conceptId, { depth = 1, namespace, merge = true } = {}) => {
  const p = new URLSearchParams();
  p.set('depth', String(depth));
  if (namespace) p.set('namespace', namespace);
  if (!merge) p.set('merge', '0');
  return request(`/graph/concept/${encodeURIComponent(conceptId)}/neighbors?${p.toString()}`);
};

/** Documents that contain a concept → { documents: [{ id, title, url, namespace, resolved }] }. */
export const getConceptDocuments = (conceptId, namespace) =>
  request(`/graph/concept/${encodeURIComponent(conceptId)}/documents${namespace ? `?namespace=${encodeURIComponent(namespace)}` : ''}`);

/** FRBR expressions (temporal versions) of a document → { work, expressions: [{ id, kind, effectiveDate, ... }] }. */
export const getDocumentExpressions = (namespace, id) =>
  request(`/documents/${encodeURIComponent(id)}/expressions${q(namespace)}`);

/** Archived versions of a document → { versions: [...] }. */
export const getDocumentVersions = (namespace, id) =>
  request(`/documents/${encodeURIComponent(id)}/versions${q(namespace)}`);

/** Full stored content of one archived version (incl. text). */
export const getDocumentVersion = (namespace, id, versionId) =>
  request(`/documents/${encodeURIComponent(id)}/versions/${encodeURIComponent(versionId)}${q(namespace)}`);

/** Change monitor: block diff of the current text vs an archived version (default: the latest one).
 *  → { base: {versionId, effectiveDate}, versions[], stats, changes: [{status, id, label, raw, oldText, newText}] } */
export const getBlockDiff = (namespace, id, versionId) =>
  request(`/changes/diff${q(namespace)}&id=${encodeURIComponent(id)}${versionId ? `&versionId=${encodeURIComponent(versionId)}` : ''}`);

/** Change monitor: are the cited source chunks still in the current text of their documents?
 *  sources: [{ namespace, url, nodeText }] → { results: [{ url, status: 'current'|'changed'|'unknown', latestChange }] } */
export const checkSources = (sources) => request('/changes/check-sources', { method: 'POST', body: { sources } });
