import { useState, useEffect, useMemo, lazy, Suspense } from 'react';
import {
  Box, Tabs, Tab, Typography, Stack, CircularProgress, Alert, Link, Divider, Chip, Tooltip,
  List, ListItemText, MenuItem, TextField,
} from '@mui/material';
import EventAvailableOutlinedIcon from '@mui/icons-material/EventAvailableOutlined';
import WarningAmberOutlinedIcon from '@mui/icons-material/WarningAmberOutlined';

import DocumentViewer from './DocumentViewer.jsx';
import ConceptsList from './ConceptsList.jsx';
import { lineDiff } from './lineDiff.js';

// Lazy so the optional peer `react-force-graph-2d` is only loaded if the graph tab is used.
const RelatedGraph = lazy(() => import('./RelatedGraph.jsx'));
const GraphCanvas = lazy(() => import('./GraphCanvas.jsx'));

const NEUTRAL = 'var(--lx-mark-neutral, #e9ecef)';
const PRIMARY = 'var(--lx-primary, #215d9c)';

const DEFAULTS = {
  tabText: 'Text', tabConcepts: 'Concepts', tabGraph: 'Related documents', tabVersions: 'Versions',
  loading: 'Loading…', noConcepts: 'No concepts.', showInText: 'Show in text',
  noReferences: 'No related documents.', outgoing: 'Referenced documents', incoming: 'Referencing documents',
  conceptFocus: 'Focused concept', versionsList: 'Time states', versionCurrent: 'current',
  compareWith: 'Compare with an earlier version', compareHint: 'Highlighted lines show the change vs the current version.',
  unchangedLines: '{count} unchanged lines', noChanges: 'No differences.', noVersions: 'No previous versions.',
  inForce: 'In force', notInForce: 'No longer the in-force version.', inForceTip: 'In-force period.',
  openSource: 'Open source',
};

/**
 * DocumentPanel — the full, standalone right-hand document panel: Text / Concepts / Related
 * documents (graph) / Versions. Data-agnostic: content comes from props, and the async tabs
 * (references, versions, concept graph) are fed by optional provider callbacks. A tab is shown
 * only if enabled AND it has data or a provider. All strings come from `labels` (English defaults).
 */
export default function DocumentPanel({
  title, url, markdown = '',
  concepts = [],
  inlineRules,
  blockRules = [],
  legendItems = [],
  textFeatures = { outline: true, search: true, copy: true, paragraphCopy: true, legend: true },
  parseSections, parseEffective, isInForce,
  tabs = {},
  providers = {},
  onOpenDoc,
  labels = {},
}) {
  const L = (k) => labels[k] ?? DEFAULTS[k];

  const [refs, setRefs] = useState(null);
  const [expressions, setExpressions] = useState(null);
  const [compareId, setCompareId] = useState('');
  const [diff, setDiff] = useState(null);
  const [diffLoading, setDiffLoading] = useState(false);
  const [conceptFocus, setConceptFocus] = useState(null);
  const [conceptGraph, setConceptGraph] = useState(null);
  const [emphasize, setEmphasize] = useState(null);
  const [focus, setFocus] = useState(null);

  const effective = useMemo(() => (parseEffective ? parseEffective(markdown) : null), [parseEffective, markdown]);
  const inForce = useMemo(() => (effective && isInForce ? isInForce(effective) : null), [effective, isInForce]);

  const derivedInline = useMemo(
    () => inlineRules || (concepts || []).map((c) => ({
      id: c.id,
      terms: [c.label, ...(c.sourceTerms || [])].filter((x) => x && String(x).trim().length >= 2),
      color: NEUTRAL,
      tooltip: c.definition || c.label,
    })),
    [inlineRules, concepts],
  );

  // Which tabs to show (in fixed order).
  const visible = useMemo(() => {
    const list = [];
    if (tabs.text !== false) list.push('text');
    if ((tabs.concepts ?? (concepts?.length > 0))) list.push('concepts');
    if ((tabs.graph ?? Boolean(providers.references))) list.push('graph');
    if ((tabs.versions ?? Boolean(providers.versions))) list.push('versions');
    return list;
  }, [tabs, concepts, providers.references, providers.versions]);

  const [tabKey, setTabKey] = useState(visible[0] || 'text');
  useEffect(() => { setTabKey(visible[0] || 'text'); /* reset on document change */ }, [markdown]); // eslint-disable-line

  // Reset per-document state when the document changes.
  useEffect(() => {
    setRefs(null); setExpressions(null); setCompareId(''); setDiff(null);
    setConceptFocus(null); setConceptGraph(null); setEmphasize(null); setFocus(null);
  }, [markdown, title]);

  // Lazy-load references / versions on first visit to those tabs.
  useEffect(() => {
    if (tabKey === 'graph' && !conceptFocus && refs === null && providers.references) {
      Promise.resolve(providers.references())
        .then((r) => setRefs(r || { outgoing: [], incoming: [], graph: { nodes: [], links: [] } }))
        .catch(() => setRefs({ outgoing: [], incoming: [], graph: { nodes: [], links: [] } }));
    }
    if (tabKey === 'versions' && expressions === null && providers.versions) {
      Promise.resolve(providers.versions())
        .then((r) => setExpressions(Array.isArray(r) ? r : (r?.expressions || [])))
        .catch(() => setExpressions([]));
    }
  }, [tabKey, conceptFocus, refs, expressions, providers]);

  const showConceptInText = (c) => {
    setTabKey('text');
    setEmphasize(c.id || null);
    if (c.id) setTimeout(() => setFocus({ kind: 'inline', value: c.id, nonce: Date.now() }), 0);
  };
  const focusConcept = (c) => {
    if (!c?.id || !providers.conceptNeighbors) return;
    setConceptFocus(c); setConceptGraph(null); setTabKey('graph');
    Promise.resolve(providers.conceptNeighbors(c.id))
      .then((g) => setConceptGraph(g || { nodes: [], links: [] }))
      .catch(() => setConceptGraph({ nodes: [], links: [] }));
  };
  const runCompare = (versionId) => {
    setCompareId(versionId); setDiff(null);
    if (!versionId || !providers.versionText) return;
    setDiffLoading(true);
    Promise.resolve(providers.versionText(versionId))
      .then((text) => setDiff(lineDiff(text || '', markdown)))
      .catch(() => setDiff([]))
      .finally(() => setDiffLoading(false));
  };

  const fmtEff = effective && (effective.to ? `${effective.from} – ${effective.to}` : `${effective.from} –`);
  const tabLabel = { text: L('tabText'), concepts: L('tabConcepts'), graph: L('tabGraph'), versions: L('tabVersions') };

  return (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {(title || url || effective) && (
        <Box sx={{ px: 2, pt: 1.5, pb: 1, bgcolor: 'var(--lx-head-bg, #f8f9fa)', borderBottom: '1px solid', borderColor: 'divider' }}>
          {title && <Typography variant="subtitle1" fontWeight={600} noWrap title={title}>{title}</Typography>}
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" sx={{ mt: 0.25 }}>
            {url && <Link href={url} target="_blank" rel="noreferrer" variant="caption" underline="hover">{L('openSource')}</Link>}
            {effective && (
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
          </Stack>
        </Box>
      )}

      {visible.length > 1 && (
        <>
          <Tabs value={tabKey} onChange={(_, v) => setTabKey(v)} variant="scrollable" scrollButtons={false} sx={{ px: 1, minHeight: 40 }}>
            {visible.map((k) => <Tab key={k} value={k} label={tabLabel[k]} sx={{ minHeight: 40 }} />)}
          </Tabs>
          <Divider />
        </>
      )}

      {tabKey === 'text' ? (
        <DocumentViewer
          title={title}
          url={url}
          markdown={markdown}
          features={{ ...textFeatures, header: false, effective: false }}
          inlineRules={derivedInline}
          blockRules={blockRules}
          legendItems={legendItems}
          emphasizeInlineId={emphasize}
          focus={focus}
          parseSections={parseSections}
          labels={labels}
        />
      ) : (
        <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', p: 2, pb: '4rem' }}>
          {tabKey === 'concepts' && (
            <ConceptsList
              concepts={concepts}
              onFocusConcept={providers.conceptNeighbors ? focusConcept : undefined}
              onShowInText={showConceptInText}
              labels={labels}
            />
          )}

          {tabKey === 'graph' && (
            <Suspense fallback={<Loading label={L('loading')} />}>
              {conceptFocus ? (
                <Stack spacing={1}>
                  <Chip
                    color="secondary" variant="outlined" sx={{ alignSelf: 'flex-start' }}
                    label={`${L('conceptFocus')}: ${conceptFocus.label}`}
                    onDelete={() => { setConceptFocus(null); setConceptGraph(null); }}
                  />
                  {conceptGraph ? (
                    <GraphCanvas
                      graph={conceptGraph}
                      focusId={conceptGraph.focusId}
                      onNodeClick={(n) => {
                        const u = n.properties?.url;
                        if (u) onOpenDoc?.({ id: u, url: u, title: n.name || u });
                        else if (n.group === 'CONCEPT' && n.properties?.id) focusConcept({ id: n.properties.id, label: n.name });
                      }}
                    />
                  ) : <Loading label={L('loading')} />}
                </Stack>
              ) : (
                <RelatedGraph references={refs} onOpenDoc={onOpenDoc} labels={labels} />
              )}
            </Suspense>
          )}

          {tabKey === 'versions' && (
            <VersionsTab
              expressions={expressions}
              compareId={compareId}
              onCompare={runCompare}
              diff={diff}
              diffLoading={diffLoading}
              L={L}
            />
          )}
        </Box>
      )}
    </Box>
  );
}

function Loading({ label }) {
  return (
    <Stack direction="row" spacing={1} alignItems="center">
      <CircularProgress size={14} />
      <Typography variant="body2" color="text.secondary">{label}</Typography>
    </Stack>
  );
}

function VersionsTab({ expressions, compareId, onCompare, diff, diffLoading, L }) {
  if (expressions === null) return <Loading label={L('loading')} />;
  if (!expressions.length) return <Typography variant="body2" color="text.secondary">{L('noVersions')}</Typography>;
  const archived = expressions.filter((e) => e.kind === 'archived');
  return (
    <Stack spacing={1.5}>
      <Box>
        <Typography variant="overline" color="text.secondary">{L('versionsList')}</Typography>
        <List dense disablePadding>
          {expressions.map((e) => (
            <ListItemText
              key={e.id}
              sx={{ my: 0.25 }}
              primary={
                <Stack direction="row" spacing={1} alignItems="center">
                  <Typography variant="body2">{e.effectiveDate || '—'}</Typography>
                  {e.kind === 'current' && <Chip size="small" color="primary" variant="outlined" label={L('versionCurrent')} />}
                  {e.language && <Typography variant="caption" color="text.secondary">{e.language}</Typography>}
                </Stack>
              }
            />
          ))}
        </List>
      </Box>
      {archived.length > 0 && (
        <Box>
          <TextField select size="small" fullWidth label={L('compareWith')} value={compareId} onChange={(e) => onCompare(e.target.value)}>
            <MenuItem value="">—</MenuItem>
            {archived.map((e) => <MenuItem key={e.id} value={e.id}>{e.effectiveDate || e.archivedAt || e.id}</MenuItem>)}
          </TextField>
          <Typography variant="caption" color="text.secondary">{L('compareHint')}</Typography>
        </Box>
      )}
      {diffLoading && <Loading label={L('loading')} />}
      {diff && <DiffView ops={diff} L={L} />}
    </Stack>
  );
}

function DiffView({ ops, L }) {
  const rows = [];
  let eqRun = 0;
  const flushEq = (key) => {
    if (eqRun > 0) {
      rows.push(
        <Typography key={`eq-${key}`} variant="caption" color="text.secondary" sx={{ display: 'block', py: 0.25, fontStyle: 'italic' }}>
          … {(L('unchangedLines') || '{count} unchanged lines').replace('{count}', String(eqRun))} …
        </Typography>,
      );
      eqRun = 0;
    }
  };
  ops.forEach((op, i) => {
    if (op.type === 'eq') { eqRun += 1; return; }
    flushEq(i);
    const isAdd = op.type === 'add';
    rows.push(
      <Box
        key={i}
        sx={{
          bgcolor: isAdd ? 'var(--lx-mark-holds, #d1e7dd)' : 'var(--lx-mark-failed, #f9d2d5)',
          borderLeft: `0.1875rem solid ${isAdd ? 'var(--lx-success, #198754)' : 'var(--lx-error, #b02a37)'}`,
          px: 1, py: 0.25, my: 0.25, borderRadius: '0.125rem',
          fontSize: 'var(--lx-text-dense, 0.875rem)', whiteSpace: 'pre-wrap',
        }}
      >
        <Typography component="span" variant="caption" sx={{ fontWeight: 600, mr: 0.5 }}>{isAdd ? '+' : '−'}</Typography>
        {op.text}
      </Box>,
    );
  });
  flushEq('end');
  if (!ops.some((o) => o.type !== 'eq')) return <Alert severity="info">{L('noChanges')}</Alert>;
  return <Box>{rows}</Box>;
}
