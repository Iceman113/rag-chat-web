import { useMemo, useRef, useEffect } from 'react';
import { Box, Tooltip } from '@mui/material';
import ReactMarkdown from 'react-markdown';
import { sectionKeyOfBlock } from '../utils/legalText.js';

/**
 * Renders a document's markdown with:
 *  1) CONCEPT highlight (inline <mark>, neutral) — label + Hungarian source terms; hover = definition.
 *  2) USED-PART highlight (block, citation blue) — the chunk(s) the answer relied on.
 *  3) SECTION anchors (data-section) so the §-outline can scroll to a provision.
 * Navigation is driven by the `nav` prop ({ kind:'used'|'section'|'concept', value, nonce }); the
 * component scrolls to (and briefly flashes) the target whenever `nonce` changes. It reports the
 * number of used blocks via onUsedCount so the parent can offer a prev/next stepper.
 */

const norm = (s) => (s || '').toLowerCase().replace(/\s+/g, ' ').trim();

function buildMatcher(concepts) {
  const map = new Map();
  for (const c of concepts || []) {
    const terms = [c.label, ...(c.sourceTerms || [])].filter((x) => x && String(x).trim().length >= 3);
    for (const term of terms) {
      const key = String(term).toLowerCase();
      if (!map.has(key)) map.set(key, c);
    }
  }
  if (!map.size) return null;
  const terms = [...map.keys()].sort((a, b) => b.length - a.length);
  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return { regex: new RegExp(`(${escaped.join('|')})`, 'gi'), map };
}

function textOf(children) {
  if (children == null) return '';
  if (typeof children === 'string' || typeof children === 'number') return String(children);
  if (Array.isArray(children)) return children.map(textOf).join('');
  if (children.props) return textOf(children.props.children);
  return '';
}

function flash(el) {
  if (!el) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
  el.style.transition = 'outline-color 0.9s ease-out';
  el.style.outline = '2px solid var(--lx-primary)';
  el.style.outlineOffset = '2px';
  window.setTimeout(() => { el.style.outlineColor = 'transparent'; }, 700);
  window.setTimeout(() => { el.style.outline = 'none'; }, 1600);
}

export default function MarkdownView({
  markdown = '', concepts = [], usedTexts = [], sections = [], nav = null,
  emphasizeConceptKey = null, onUsedCount,
}) {
  const matcher = useMemo(() => buildMatcher(concepts), [concepts]);
  const usedNorm = useMemo(() => norm((usedTexts || []).join(' \n ')), [usedTexts]);
  const containerRef = useRef(null);

  // Index the used blocks (post-render, StrictMode-safe), report the count, and scroll to the first.
  useEffect(() => {
    const els = containerRef.current?.querySelectorAll('[data-used="true"]') || [];
    els.forEach((el, i) => { el.dataset.usedIndex = String(i); });
    onUsedCount?.(els.length);
    if (usedNorm && els.length) {
      const raf = requestAnimationFrame(() => flash(els[0]));
      return () => cancelAnimationFrame(raf);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markdown, usedNorm]);

  // Imperative navigation: scroll+flash the requested target when nonce changes.
  useEffect(() => {
    if (!nav || !containerRef.current) return;
    const root = containerRef.current;
    let el = null;
    if (nav.kind === 'used') {
      el = root.querySelector(`[data-used="true"][data-used-index="${nav.value}"]`);
    } else if (nav.kind === 'section') {
      el = root.querySelector(`[data-section="${(window.CSS?.escape ? CSS.escape(nav.value) : nav.value)}"]`);
    } else if (nav.kind === 'concept') {
      el = root.querySelector(`mark[data-concept="${(window.CSS?.escape ? CSS.escape(nav.value) : nav.value)}"]`);
    }
    if (el) flash(el);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nav?.nonce]);

  const highlightString = (str, keyPrefix) => {
    if (!matcher) return str;
    const out = [];
    let last = 0;
    let m;
    matcher.regex.lastIndex = 0;
    while ((m = matcher.regex.exec(str)) !== null) {
      const start = m.index;
      const matched = m[0];
      if (start > last) out.push(str.slice(last, start));
      const concept = matcher.map.get(matched.toLowerCase());
      const emphasized = concept?.id && concept.id === emphasizeConceptKey;
      out.push(
        <Tooltip key={`${keyPrefix}-${start}`} arrow title={concept?.definition || concept?.label || matched}>
          <mark
            data-concept={concept?.id || undefined}
            style={{
              backgroundColor: emphasized ? 'var(--lx-mark-search)' : 'var(--lx-mark-neutral)',
              padding: '0 1px',
              borderRadius: 2,
            }}
          >
            {matched}
          </mark>
        </Tooltip>,
      );
      last = start + matched.length;
    }
    if (last < str.length) out.push(str.slice(last));
    return out;
  };

  const processChildren = (children, keyPrefix) => {
    if (typeof children === 'string') return highlightString(children, keyPrefix);
    if (Array.isArray(children)) {
      return children.map((c, i) => (typeof c === 'string' ? highlightString(c, `${keyPrefix}-${i}`) : c));
    }
    return children;
  };

  const isUsed = (children) => {
    if (!usedNorm) return false;
    const bt = norm(textOf(children));
    return bt.length >= 15 && usedNorm.includes(bt);
  };

  const usedSx = (used) =>
    used
      ? {
          backgroundColor: 'var(--lx-primary-container)',
          borderLeft: '0.1875rem solid var(--lx-primary)',
          pl: 1,
          borderRadius: '0.125rem',
          scrollMarginTop: '1rem',
        }
      : { scrollMarginTop: '1rem' };

  const block = (Tag) =>
    function BlockRenderer({ children }) {
      const used = isUsed(children);
      const sectionKey = sections.length ? sectionKeyOfBlock(textOf(children), sections) : null;
      return (
        <Box component={Tag} data-used={used ? 'true' : undefined} data-section={sectionKey || undefined} sx={usedSx(used)}>
          {processChildren(children, Tag)}
        </Box>
      );
    };

  const components = useMemo(
    () => ({
      p: block('p'), li: block('li'), td: block('td'), h1: block('h1'), h2: block('h2'), h3: block('h3'),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [matcher, usedNorm, sections, emphasizeConceptKey],
  );

  return (
    <Box
      ref={containerRef}
      sx={{
        '& mark': { color: 'inherit' },
        fontSize: 'var(--lx-text-dense)',
        lineHeight: 'var(--lx-leading-prose)',
        '& code': { fontFamily: 'var(--lx-font-mono)', fontSize: '0.85em' },
      }}
    >
      <ReactMarkdown components={components}>{markdown}</ReactMarkdown>
    </Box>
  );
}
