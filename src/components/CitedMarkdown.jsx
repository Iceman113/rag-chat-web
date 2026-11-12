import { useMemo } from 'react';
import { Box, Chip, Tooltip, Typography } from '@mui/material';
import FactCheckOutlinedIcon from '@mui/icons-material/FactCheckOutlined';
import ReactMarkdown from 'react-markdown';
import { useTranslation } from 'react-i18next';

/**
 * The answer markdown with the result of the sentence-level citation check marked in place:
 *  - supported sentences get a small source number after them (click → open that source),
 *  - partial ones a dotted amber underline, unsupported ones a dotted red underline,
 *  - every checked sentence shows its verdict, source and quote on hover.
 *
 * The backend reports each sentence's character range in the raw markdown; a tiny remark plugin uses the source
 * positions of the markdown text nodes to wrap exactly those ranges, so formatting (bold, lists, links) is kept.
 */

const MARKED = new Set(['supported', 'partial', 'unsupported']);

/** Same grouping as SourceList: one entry per document (url / title / node id), in order of first appearance. */
export function sourceDocs(sources = []) {
  const keys = [];
  const index = sources.map((s) => {
    const key = s.url || s.title || s.node_id || '';
    let n = keys.indexOf(key);
    if (n < 0) {
      keys.push(key);
      n = keys.length - 1;
    }
    return n;
  });
  return { index, count: keys.length };
}

function remarkCitations({ sentences = [], text = '' }) {
  const marks = sentences.filter((s) => MARKED.has(s.status)).sort((a, b) => a.start - b.start);
  return () => (tree) => {
    if (!marks.length) return;
    const walk = (node) => {
      if (!node.children) return;
      const out = [];
      for (const child of node.children) {
        if (child.type === 'text' && child.position) {
          out.push(...splitText(child));
        } else {
          walk(child);
          out.push(child);
        }
      }
      node.children = out;
    };
    const splitText = (child) => {
      const a = child.position.start.offset;
      const b = child.position.end.offset;
      const exact = text.slice(a, b) === child.value;
      const hits = marks.filter((s) => s.start < b && s.end > a);
      if (!hits.length) return [child];
      if (!exact) {
        // escapes / entities: offsets inside the node do not map 1:1 — mark the node by the sentence at its start
        const s = hits[0];
        return [wrap(s, child.value), ...(s.end <= b ? [ref(s)] : [])];
      }
      const pieces = [];
      let pos = a;
      for (const s of hits) {
        const from = Math.max(a, s.start);
        const to = Math.min(b, s.end);
        if (from > pos) pieces.push({ type: 'text', value: text.slice(pos, from) });
        if (to > from) pieces.push(wrap(s, text.slice(from, to)));
        if (s.end <= b && s.end >= a) pieces.push(ref(s));
        pos = Math.max(pos, to);
      }
      if (pos < b) pieces.push({ type: 'text', value: text.slice(pos, b) });
      return pieces;
    };
    walk(tree);
  };
}

const wrap = (s, value) => ({
  type: 'citeMark',
  data: { hName: 'span', hProperties: { className: ['cite', `cite-${s.status}`], 'data-ci': String(s.i) } },
  children: [{ type: 'text', value }],
});
// The source number after a supported / partial sentence (rendered by the `sup` component).
const ref = (s) =>
  s.status === 'unsupported' || s.source == null
    ? { type: 'text', value: '' }
    : { type: 'citeRef', data: { hName: 'sup', hProperties: { className: ['cite-ref'], 'data-ci': String(s.i) } }, children: [{ type: 'text', value: '' }] };

export default function CitedMarkdown({ text, check, sources = [], onOpenSource }) {
  const { t } = useTranslation();
  const byI = useMemo(() => Object.fromEntries((check?.sentences || []).map((s) => [String(s.i), s])), [check]);
  const docs = useMemo(() => sourceDocs(sources), [sources]);
  const plugins = useMemo(() => [remarkCitations({ sentences: check?.sentences || [], text })], [check, text]);

  const tip = (s) => {
    const doc = s.source != null ? docs.index[s.source] + 1 : null;
    const src = s.source != null ? sources[s.source] : null;
    return (
      <Box sx={{ maxWidth: 360 }}>
        <Typography variant="caption" sx={{ fontWeight: 700, display: 'block' }}>
          {t(`cite.status.${s.status}`)}
          {doc ? ` · [${doc}] ${src?.title || src?.document_title || ''}` : ''}
        </Typography>
        {s.quote && <Typography variant="caption" sx={{ display: 'block', fontStyle: 'italic' }}>„{s.quote}”</Typography>}
        {s.reason && <Typography variant="caption" sx={{ display: 'block' }}>{s.reason === 'number' ? t('cite.numberMismatch') : s.reason}</Typography>}
      </Box>
    );
  };

  const components = {
    span: ({ node, className = '', children, ...props }) => {
      const s = byI[props['data-ci']];
      if (!String(className).includes('cite') || !s) return <span className={className} {...props}>{children}</span>;
      const style =
        s.status === 'unsupported'
          ? { textDecoration: 'underline dotted', textDecorationColor: '#d03b3b', textDecorationThickness: '2px', textUnderlineOffset: '3px' }
          : s.status === 'partial'
            ? { textDecoration: 'underline dotted', textDecorationColor: '#c98500', textDecorationThickness: '2px', textUnderlineOffset: '3px' }
            : {};
      return (
        <Tooltip arrow placement="top" title={tip(s)}>
          <Box component="span" sx={{ ...style, borderRadius: '3px', cursor: 'help', '&:hover': { bgcolor: 'action.hover' } }}>{children}</Box>
        </Tooltip>
      );
    },
    sup: ({ node, className = '', children, ...props }) => {
      const s = byI[props['data-ci']];
      if (!String(className).includes('cite-ref') || !s || s.source == null) return <sup className={className} {...props}>{children}</sup>;
      const n = docs.index[s.source] + 1;
      return (
        <Box
          component="sup"
          role="button"
          tabIndex={0}
          aria-label={t('cite.openSource', { n })}
          onClick={() => onOpenSource?.(s.source)}
          onKeyDown={(e) => e.key === 'Enter' && onOpenSource?.(s.source)}
          sx={{ ml: '1px', px: '3px', fontSize: '0.7em', fontWeight: 600, color: s.status === 'partial' ? '#9a6700' : 'primary.main', cursor: 'pointer', borderRadius: '3px', '&:hover': { bgcolor: 'action.hover' } }}
        >
          {n}
        </Box>
      );
    },
  };

  return (
    <ReactMarkdown remarkPlugins={plugins} components={components}>
      {text}
    </ReactMarkdown>
  );
}

/** One-line result under the answer: "4 of 5 statements are backed by the cited sources". */
export function CitationSummary({ check, pending }) {
  const { t } = useTranslation();
  if (pending) {
    return (
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
        {t('cite.checking')}
      </Typography>
    );
  }
  const s = check?.summary;
  if (!s || !s.claims) return null;
  const backed = s.supported + s.partial;
  const color = s.unsupported ? 'warning' : s.partial || s.unverified ? 'default' : 'success';
  const legend = [
    s.supported ? t('cite.n.supported', { count: s.supported }) : null,
    s.partial ? t('cite.n.partial', { count: s.partial }) : null,
    s.unsupported ? t('cite.n.unsupported', { count: s.unsupported }) : null,
    s.unverified ? t('cite.n.unverified', { count: s.unverified }) : null,
  ].filter(Boolean);
  return (
    <Tooltip arrow title={<span style={{ whiteSpace: 'pre-line' }}>{`${legend.join('\n')}\n\n${t('cite.legend')}`}</span>}>
      <Chip
        size="small"
        variant="outlined"
        color={color}
        icon={<FactCheckOutlinedIcon />}
        label={t('cite.summary', { backed, total: s.claims })}
        sx={{ mt: 1 }}
      />
    </Tooltip>
  );
}
