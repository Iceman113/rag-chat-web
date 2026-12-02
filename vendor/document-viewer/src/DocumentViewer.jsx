import { useMemo, useRef, useEffect, useState, useCallback } from 'react';
import {
  Box, Stack, Typography, Chip, Tooltip, IconButton, Collapse, List, ListItemButton, ListItemText,
  TextField, InputAdornment, Link,
} from '@mui/material';
import FormatListBulletedIcon from '@mui/icons-material/FormatListBulleted';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import SearchIcon from '@mui/icons-material/Search';
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import EventAvailableOutlinedIcon from '@mui/icons-material/EventAvailableOutlined';
import WarningAmberOutlinedIcon from '@mui/icons-material/WarningAmberOutlined';
import ReactMarkdown from 'react-markdown';

/**
 * DocumentViewer — a standalone, framework-agnostic document reader.
 *
 * It renders a markdown document with PARAMETERIZED highlighting and OPTIONAL features, so it can
 * be embedded in any app. It has no dependency on this project's API, i18n or theme keys — all
 * strings come from `labels` (English defaults) and all data comes from props.
 *
 * Highlighting is generic:
 *   - inlineRules: [{ id, terms:[string], color, textColor?, tooltip? }]  → colored <mark> spans
 *   - blockRules:  [{ id?, text:string|string[], color, borderColor?, label? }] → colored blocks
 * "Give a colour and a passage, and it paints that passage that colour" — the other app just
 * passes { text, color }; this app maps concepts → inlineRules and the used answer text → blockRules.
 *
 * Features (all optional booleans, default off unless noted):
 *   header (default true), effective, outline, search, copy (default true), paragraphCopy, legend,
 *   blockNav (default true when blockRules exist).
 *
 * Colours use CSS custom properties with literal fallbacks so the component also works outside a
 * LexThemis theme.
 */

const C = {
  primary: 'var(--lx-primary, #215d9c)',
  primaryContainer: 'var(--lx-primary-container, #e2ecf6)',
  neutral: 'var(--lx-mark-neutral, #e9ecef)',
  search: 'var(--lx-mark-search, #ffe69c)',
  border: 'var(--lx-border, #dee2e6)',
  headBg: 'var(--lx-head-bg, #f8f9fa)',
};

const DEFAULT_LABELS = {
  search: 'Search in document',
  copy: 'Copy',
  copied: 'Copied',
  copyParagraph: 'Copy paragraph',
  outline: 'Sections',
  inForce: 'In force',
  inForceTip: 'In-force period.',
  notInForce: 'No longer the in-force version.',
  legendUsed: 'Used',
  legendConcept: 'Concept',
  openSource: 'Open source',
  highlighted: 'Highlighted',
};

const norm = (s) => (s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const escapeRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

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
  el.style.outline = `2px solid ${C.primary}`;
  el.style.outlineOffset = '2px';
  window.setTimeout(() => { el.style.outlineColor = 'transparent'; }, 700);
  window.setTimeout(() => { el.style.outline = 'none'; }, 1600);
}

// Build an inline matcher: one regex over all rule terms + a term→rule map (longest first).
function buildInlineMatcher(inlineRules) {
  const map = new Map();
  for (const rule of inlineRules || []) {
    for (const term of rule.terms || []) {
      const key = String(term).toLowerCase();
      if (key.length >= 2 && !map.has(key)) map.set(key, rule);
    }
  }
  if (!map.size) return null;
  const terms = [...map.keys()].sort((a, b) => b.length - a.length).map(escapeRe);
  return { regex: new RegExp(`(${terms.join('|')})`, 'gi'), map };
}

export default function DocumentViewer({
  title, url, markdown = '',
  features = {},
  inlineRules = [],
  blockRules = [],
  emphasizeInlineId = null,
  focus = null, // { kind:'block'|'section'|'inline', value, nonce } — imperative scroll from the host
  legendItems = [], // [{ color, border?, label }] shown when features.legend
  onBlockCount,
  parseSections, // (md) => [{ key, label, title }]
  parseEffective, // (md) => { from, to } | null
  isInForce, // (eff) => boolean|null
  extraHeader = null,
  labels = {},
}) {
  const L = (k) => labels[k] ?? DEFAULT_LABELS[k];
  const f = {
    header: true, copy: true, blockNav: (blockRules?.length || 0) > 0,
    search: false, paragraphCopy: false, outline: false, effective: false, legend: false,
    ...features,
  };

  const containerRef = useRef(null);
  const [query, setQuery] = useState('');
  const [searchCount, setSearchCount] = useState(0);
  const [searchIdx, setSearchIdx] = useState(0);
  const [blockCount, setBlockCount] = useState(0);
  const [blockIdx, setBlockIdx] = useState(0);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const sections = useMemo(() => (f.outline && parseSections ? parseSections(markdown) : []), [f.outline, parseSections, markdown]);
  const effective = useMemo(() => (f.effective && parseEffective ? parseEffective(markdown) : null), [f.effective, parseEffective, markdown]);
  const inForce = useMemo(() => (effective && isInForce ? isInForce(effective) : null), [effective, isInForce]);

  const inlineMatcher = useMemo(() => buildInlineMatcher(inlineRules), [inlineRules]);
  const blockNorms = useMemo(
    () => (blockRules || []).map((r) => ({ rule: r, norm: norm([].concat(r.text || []).join(' \n ')) })),
    [blockRules],
  );
  const searchRe = useMemo(() => {
    const q = query.trim();
    if (q.length < 2) return null;
    try { return new RegExp(`(${escapeRe(q)})`, 'gi'); } catch { return null; }
  }, [query]);

  // Match a rendered block against the block rules (by normalized-substring containment).
  const blockRuleFor = useCallback(
    (children) => {
      if (!blockNorms.length) return null;
      const bt = norm(textOf(children));
      if (bt.length < 15) return null;
      const hit = blockNorms.find((b) => b.norm && b.norm.includes(bt));
      return hit ? hit.rule : null;
    },
    [blockNorms],
  );

  // Index/count the highlighted blocks and search hits after each render; scroll to the first block.
  useEffect(() => {
    const root = containerRef.current;
    if (!root) return undefined;
    const blocks = root.querySelectorAll('[data-block="true"]');
    blocks.forEach((el, i) => { el.dataset.blockIndex = String(i); });
    setBlockCount(blocks.length);
    onBlockCount?.(blocks.length);
    const hits = root.querySelectorAll('[data-search="true"]');
    setSearchCount(hits.length);
    hits.forEach((el, i) => { el.dataset.searchIndex = String(i); });
    if (blocks.length) {
      const raf = requestAnimationFrame(() => flash(blocks[0]));
      return () => cancelAnimationFrame(raf);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markdown, blockNorms]);

  // Recount search hits when the query changes.
  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    const hits = root.querySelectorAll('[data-search="true"]');
    hits.forEach((el, i) => { el.dataset.searchIndex = String(i); });
    setSearchCount(hits.length);
    setSearchIdx(0);
    if (hits.length) flash(hits[0]);
  }, [query]);

  // Host-driven imperative scroll.
  useEffect(() => {
    if (!focus || !containerRef.current) return;
    const root = containerRef.current;
    const esc = (v) => (window.CSS?.escape ? CSS.escape(String(v)) : String(v));
    let el = null;
    if (focus.kind === 'block') el = root.querySelector(`[data-block="true"][data-block-index="${focus.value}"]`);
    else if (focus.kind === 'section') el = root.querySelector(`[data-section="${esc(focus.value)}"]`);
    else if (focus.kind === 'inline') el = root.querySelector(`mark[data-inline="${esc(focus.value)}"]`);
    if (el) flash(el);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.nonce]);

  const stepSearch = (delta) => {
    if (!searchCount) return;
    const i = ((searchIdx + delta) % searchCount + searchCount) % searchCount;
    setSearchIdx(i);
    flash(containerRef.current?.querySelector(`[data-search="true"][data-search-index="${i}"]`));
  };
  const stepBlock = (delta) => {
    if (!blockCount) return;
    const i = ((blockIdx + delta) % blockCount + blockCount) % blockCount;
    setBlockIdx(i);
    flash(containerRef.current?.querySelector(`[data-block="true"][data-block-index="${i}"]`));
  };
  const copyAll = async () => {
    const text = blockRules?.length ? [].concat(...blockRules.map((r) => r.text || [])).join('\n\n') : markdown;
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* blocked */ }
  };
  const copyText = async (text) => { try { await navigator.clipboard.writeText(text); } catch { /* blocked */ } };

  // --- text rendering with search (priority) + inline rules ---
  const renderPlain = (str, keyPrefix) => {
    if (!inlineMatcher) return str;
    const out = [];
    let last = 0;
    let m;
    inlineMatcher.regex.lastIndex = 0;
    while ((m = inlineMatcher.regex.exec(str)) !== null) {
      const start = m.index;
      const matched = m[0];
      if (start > last) out.push(str.slice(last, start));
      const rule = inlineMatcher.map.get(matched.toLowerCase());
      const emph = rule?.id && rule.id === emphasizeInlineId;
      out.push(
        <Tooltip key={`${keyPrefix}-${start}`} arrow title={rule?.tooltip || matched} disableHoverListener={!rule?.tooltip}>
          <mark
            data-inline={rule?.id || undefined}
            style={{ backgroundColor: emph ? C.search : (rule?.color || C.neutral), color: rule?.textColor || 'inherit', padding: '0 1px', borderRadius: 2 }}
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

  const renderText = (str, keyPrefix) => {
    if (!searchRe) return renderPlain(str, keyPrefix);
    const out = [];
    let last = 0;
    let m;
    searchRe.lastIndex = 0;
    let n = 0;
    while ((m = searchRe.exec(str)) !== null) {
      if (m.index > last) out.push(...[].concat(renderPlain(str.slice(last, m.index), `${keyPrefix}-p${n}`)));
      out.push(
        <mark key={`${keyPrefix}-s${n}`} data-search="true" style={{ backgroundColor: C.search, padding: '0 1px', borderRadius: 2 }}>
          {m[0]}
        </mark>,
      );
      last = m.index + m[0].length;
      n += 1;
    }
    if (last < str.length) out.push(...[].concat(renderPlain(str.slice(last), `${keyPrefix}-pend`)));
    return out;
  };

  const processChildren = (children, keyPrefix) => {
    if (typeof children === 'string') return renderText(children, keyPrefix);
    if (Array.isArray(children)) return children.map((c, i) => (typeof c === 'string' ? renderText(c, `${keyPrefix}-${i}`) : c));
    return children;
  };

  const blockComp = (Tag) =>
    function BlockRenderer({ children }) {
      const rule = blockRuleFor(children);
      const sectionKey = sections.length ? sectionKeyOfChildren(textOf(children), sections) : null;
      const sx = {
        scrollMarginTop: '1rem',
        ...(rule ? {
          backgroundColor: rule.color || C.primaryContainer,
          borderLeft: `0.1875rem solid ${rule.borderColor || C.primary}`,
          pl: 1,
          borderRadius: '0.125rem',
        } : {}),
        ...(f.paragraphCopy ? { position: 'relative', '&:hover .lx-pcopy': { opacity: 1 } } : {}),
      };
      return (
        <Box component={Tag} data-block={rule ? 'true' : undefined} data-section={sectionKey || undefined} sx={sx}>
          {processChildren(children, Tag)}
          {f.paragraphCopy && (
            <IconButton
              className="lx-pcopy"
              size="small"
              onClick={() => copyText(textOf(children))}
              title={L('copyParagraph')}
              sx={{ position: 'absolute', top: 0, right: 0, opacity: 0, transition: 'opacity 0.15s' }}
            >
              <ContentCopyIcon sx={{ fontSize: 14 }} />
            </IconButton>
          )}
        </Box>
      );
    };

  const components = useMemo(
    () => ({ p: blockComp('p'), li: blockComp('li'), td: blockComp('td'), h1: blockComp('h1'), h2: blockComp('h2'), h3: blockComp('h3') }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [inlineMatcher, blockNorms, sections, emphasizeInlineId, searchRe, f.paragraphCopy],
  );

  const fmtEff = effective && (effective.to ? `${effective.from} – ${effective.to}` : `${effective.from} –`);

  return (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {f.header && (title || url || effective) && (
        <Box sx={{ px: 2, pt: 1.5, pb: 1, bgcolor: C.headBg, borderBottom: `1px solid ${C.border}` }}>
          {title && <Typography variant="subtitle1" fontWeight={600} noWrap title={title}>{title}</Typography>}
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" sx={{ mt: 0.25 }}>
            {url && <Link href={url} target="_blank" rel="noreferrer" variant="caption" underline="hover">{L('openSource')}</Link>}
            {f.effective && effective && (
              <Tooltip arrow title={inForce === false ? L('notInForce') : L('inForceTip')}>
                <Chip
                  size="small"
                  icon={inForce === false ? <WarningAmberOutlinedIcon /> : <EventAvailableOutlinedIcon />}
                  color={inForce === false ? 'warning' : 'default'}
                  variant={inForce === false ? 'filled' : 'outlined'}
                  label={`${L('inForce')}: ${fmtEff}`}
                />
              </Tooltip>
            )}
            {extraHeader}
          </Stack>
        </Box>
      )}

      {/* Toolbar */}
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" sx={{ px: 1.5, pt: 1 }}>
        {f.outline && sections.length > 0 && (
          <Tooltip arrow title={L('outline')}>
            <IconButton size="small" color={outlineOpen ? 'primary' : 'default'} onClick={() => setOutlineOpen((o) => !o)}>
              <FormatListBulletedIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
        {f.blockNav && blockCount > 0 && (
          <Stack direction="row" spacing={0.25} alignItems="center">
            <Typography variant="caption" color="text.secondary">{L('highlighted')}</Typography>
            <IconButton size="small" onClick={() => stepBlock(-1)} disabled={blockCount < 2}><KeyboardArrowUpIcon fontSize="small" /></IconButton>
            <Typography variant="caption" sx={{ minWidth: 34, textAlign: 'center' }}>{blockIdx + 1}/{blockCount}</Typography>
            <IconButton size="small" onClick={() => stepBlock(1)} disabled={blockCount < 2}><KeyboardArrowDownIcon fontSize="small" /></IconButton>
          </Stack>
        )}
        {f.search && (
          <TextField
            size="small" placeholder={L('search')} value={query} onChange={(e) => setQuery(e.target.value)}
            sx={{ flex: 1, minWidth: 140 }}
            InputProps={{
              startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" sx={{ color: 'text.secondary' }} /></InputAdornment>,
              endAdornment: searchCount > 0 ? (
                <InputAdornment position="end">
                  <Typography variant="caption" sx={{ mr: 0.5 }}>{searchIdx + 1}/{searchCount}</Typography>
                  <IconButton size="small" onClick={() => stepSearch(-1)}><KeyboardArrowUpIcon fontSize="small" /></IconButton>
                  <IconButton size="small" onClick={() => stepSearch(1)}><KeyboardArrowDownIcon fontSize="small" /></IconButton>
                </InputAdornment>
              ) : null,
            }}
          />
        )}
        <Box sx={{ flex: f.search ? 0 : 1 }} />
        {f.copy && (
          <Tooltip arrow title={copied ? L('copied') : L('copy')}>
            <IconButton size="small" onClick={copyAll}><ContentCopyIcon fontSize="small" /></IconButton>
          </Tooltip>
        )}
      </Stack>

      {f.legend && legendItems.length > 0 && (
        <Stack direction="row" spacing={1.5} sx={{ px: 1.5, pt: 0.75 }}>
          {legendItems.map((it, i) => (
            <LegendDot key={i} color={it.color} border={it.border} label={it.label} />
          ))}
        </Stack>
      )}

      {f.outline && sections.length > 0 && (
        <Collapse in={outlineOpen} unmountOnExit>
          <Box sx={{ mx: 1.5, mt: 1, border: `1px solid ${C.border}`, borderRadius: 1, maxHeight: 220, overflowY: 'auto' }}>
            <List dense disablePadding>
              {sections.map((s) => (
                <ListItemButton key={s.key} onClick={() => flash(containerRef.current?.querySelector(`[data-section="${window.CSS?.escape ? CSS.escape(s.key) : s.key}"]`))} sx={{ py: 0.25 }}>
                  <ListItemText primary={s.title ? `${s.label} — ${s.title}` : s.label} primaryTypographyProps={{ variant: 'caption', noWrap: true }} />
                </ListItemButton>
              ))}
            </List>
          </Box>
        </Collapse>
      )}

      <Box
        ref={containerRef}
        sx={{
          flex: 1, minHeight: 0, overflowY: 'auto', p: 2, pb: '4rem',
          '& mark': { color: 'inherit' },
          fontSize: 'var(--lx-text-dense, 0.875rem)',
          lineHeight: 'var(--lx-leading-prose, 1.65)',
          '& code': { fontFamily: 'var(--lx-font-mono, monospace)', fontSize: '0.85em' },
        }}
      >
        <ReactMarkdown components={components}>{markdown}</ReactMarkdown>
      </Box>
    </Box>
  );
}

// If a rendered block begins a section ("N. § …"), return its key.
function sectionKeyOfChildren(text, sections) {
  const t = (text || '').trim();
  const mm = /^(\d+(?:\/[A-Za-z])?)\s*\.\s*§/.exec(t);
  if (!mm) return null;
  const key = `s-${mm[1]}`;
  return sections.some((s) => s.key === key) ? key : null;
}

function LegendDot({ color, border, label }) {
  return (
    <Stack direction="row" spacing={0.5} alignItems="center">
      <Box sx={{ width: 12, height: 12, borderRadius: '3px', bgcolor: color, border: border ? `1px solid ${border}` : `1px solid ${C.border}` }} />
      <Typography variant="caption" color="text.secondary">{label}</Typography>
    </Stack>
  );
}
