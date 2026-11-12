/**
 * Client-side file attachment support for the chat: validate a file against ChatGPT/Claude-style
 * limits, then extract its TEXT so it can be appended to the question context. No backend change —
 * only text-extractable files are supported (plain text / code / CSV / JSON / PDF); images and
 * other binaries are rejected with a clear message.
 */

// Limits (in the spirit of what ChatGPT / Claude apply).
export const MAX_FILES = 5;
export const MAX_FILE_BYTES = 20 * 1024 * 1024; // 20 MB per file
export const MAX_TOTAL_CHARS = 60000; // cap total extracted text so the prompt stays bounded
export const MAX_CHARS_PER_FILE = 30000;

// Allowed, text-extractable types. Extension-based (mime is unreliable across OSes).
const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'log', 'yaml', 'yml', 'xml', 'html', 'htm',
  'js', 'jsx', 'ts', 'tsx', 'py', 'java', 'c', 'cpp', 'cs', 'go', 'rs', 'rb', 'php', 'sql', 'sh',
]);
const PDF_EXTENSIONS = new Set(['pdf']);

// Never accept these, even if small (avoid executing/handling risky binaries).
const BLOCKED_EXTENSIONS = new Set([
  'exe', 'msi', 'bat', 'cmd', 'com', 'scr', 'dll', 'sys', 'jar', 'app', 'apk', 'sh', 'ps1',
]);
// Note: 'sh' is intentionally listed above as text too; block wins — shell scripts are not uploaded.

function extOf(name) {
  const i = (name || '').lastIndexOf('.');
  return i >= 0 ? name.slice(i + 1).toLowerCase() : '';
}

export function isSupported(name) {
  const ext = extOf(name);
  if (BLOCKED_EXTENSIONS.has(ext)) return false;
  return TEXT_EXTENSIONS.has(ext) || PDF_EXTENSIONS.has(ext);
}

/** Validate a single file. Returns { ok } or { ok:false, reason:'size'|'type' }. */
export function validateFile(file) {
  if (file.size > MAX_FILE_BYTES) return { ok: false, reason: 'size' };
  if (!isSupported(file.name)) return { ok: false, reason: 'type' };
  return { ok: true };
}

const clip = (s) =>
  s.length > MAX_CHARS_PER_FILE ? `${s.slice(0, MAX_CHARS_PER_FILE)}\n…[levágva]` : s;

// pdfjs is loaded lazily (heavy) and its worker is bundled locally via Vite's ?url import,
// so it works on an internal/offline deployment without a CDN.
let _pdfjs;
async function getPdfjs() {
  if (!_pdfjs) {
    _pdfjs = (async () => {
      const pdfjs = await import('pdfjs-dist');
      const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
      return pdfjs;
    })();
  }
  return _pdfjs;
}

async function extractPdf(file) {
  const pdfjs = await getPdfjs();
  const data = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data }).promise;
  const parts = [];
  for (let i = 1; i <= doc.numPages; i += 1) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    parts.push(content.items.map((it) => it.str).join(' '));
    if (parts.join('\n').length > MAX_CHARS_PER_FILE) break;
  }
  return parts.join('\n');
}

/** Extract the text of a supported file (throws on failure). */
export async function extractText(file) {
  const ext = extOf(file.name);
  const raw = PDF_EXTENSIONS.has(ext) ? await extractPdf(file) : await file.text();
  return clip(raw.trim());
}

/**
 * Compose the message actually sent to the model: the typed question plus the extracted text of
 * each attachment, under a clear delimiter, with the total capped at MAX_TOTAL_CHARS.
 */
export function composeMessage(text, attachments) {
  const ready = (attachments || []).filter((a) => a.status === 'ready' && a.text);
  if (!ready.length) return text;
  let budget = MAX_TOTAL_CHARS;
  const blocks = [];
  for (const a of ready) {
    if (budget <= 0) break;
    const body = a.text.length > budget ? `${a.text.slice(0, budget)}\n…[levágva]` : a.text;
    budget -= body.length;
    blocks.push(`### ${a.name}\n${body}`);
  }
  return `${text}\n\n---\nCsatolt fájlok tartalma:\n\n${blocks.join('\n\n')}`;
}
