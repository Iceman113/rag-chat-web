/**
 * Lightweight client-side parsing of Hungarian legal document markdown, so the source pane can
 * offer a §-outline and an in-force (hatály) badge without depending on the ingest-time
 * structure store (which is often null). Robust against the consistent "N. §" and "Hatályos:"
 * formatting these documents use.
 */

// Parse the section headings: "1. § [Az alapelvek szerepe]" → { key, num, label, title }.
export function parseSections(md = '') {
  const out = [];
  const seen = new Set();
  // number (optionally like 16/A), an optional escaped dot, the § sign, then an optional bracketed title.
  const re = /(?:^|\n)\s*(\d+(?:\/[A-Za-z])?)\\?\.\s*§\s*(?:_?\\?\[([^\]\n]+?)\\?\]_?)?/g;
  let m;
  while ((m = re.exec(md)) !== null) {
    const num = m[1];
    const key = `s-${num}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ key, num, label: `${num}. §`, title: (m[2] || '').trim() });
  }
  return out;
}

// If a rendered block's text begins a section ("N. § …"), return its key, else null.
export function sectionKeyOfBlock(blockText, sections = []) {
  const t = (blockText || '').trim();
  const mm = /^(\d+(?:\/[A-Za-z])?)\s*\.\s*§/.exec(t);
  if (!mm) return null;
  const key = `s-${mm[1]}`;
  return sections.some((s) => s.key === key) ? key : null;
}

// Parse the in-force range: "Hatályos: 2019-01-01 - 2019-04-25" → { from, to|null }.
export function parseEffective(md = '') {
  const m = /Hat[aá]lyos:\s*([0-9]{4}-[0-9]{2}-[0-9]{2})(?:\s*[-–—]\s*([0-9]{4}-[0-9]{2}-[0-9]{2}))?/i.exec(md);
  if (!m) return null;
  return { from: m[1], to: m[2] || null };
}

// Is the given in-force range still current today? (An open-ended range with no `to` is current.)
export function isInForce(eff) {
  if (!eff) return null;
  const today = new Date().toISOString().slice(0, 10);
  if (eff.to && eff.to < today) return false;
  if (eff.from && eff.from > today) return false;
  return true;
}
