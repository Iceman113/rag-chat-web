import { useState, useEffect, useMemo } from 'react';
import { Box, Typography, Stack, CircularProgress, Alert, FormControlLabel, Switch, Select, MenuItem, Collapse, Button, Link } from '@mui/material';
import { useTranslation } from 'react-i18next';

import {
  getDocument, getDocumentConcepts, getDocumentReferences, getConceptNeighbors,
  getDocumentExpressions, getDocumentVersion, getBlockDiff,
} from '../api/adminApi.js';
// The whole panel lives in the reusable, versioned package now — this is a thin adapter that
// fetches via our admin API and hands DocumentPanel providers + translated labels.
import { DocumentPanel, parseSections, parseEffective, isInForce } from 'document-viewer';

const NEUTRAL = 'var(--lx-mark-neutral, #e9ecef)';
const PRIMARY = 'var(--lx-primary, #215d9c)';
const PRIMARY_CONTAINER = 'var(--lx-primary-container, #e2ecf6)';
// "Changed since" colours (each also has a legend label)
const CHANGE_STYLE = {
  added: { color: '#d1e7dd', borderColor: '#198754' },
  modified: { color: '#fff3cd', borderColor: '#d39e00' },
  moved: { color: '#cfe2ff', borderColor: '#0d6efd' },
};

/** Markdown of a block → the text the viewer renders (links → their text, escapes and emphasis removed). */
const plainify = (md) => String(md || '')
  .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/\\([\\`*_{}[\]()#+\-.!§])/g, '$1')
  .replace(/\*\*|__/g, '')
  .replace(/(^|[^\p{L}\d])_|_(?=[^\p{L}\d]|$)/gu, '$1');

/**
 * "Changed since" mode: highlights the blocks that are new / changed / renumbered compared with an archived
 * version (block diff from the admin backend's change monitor); removed parts are listed above the text.
 */
function useChangeHighlights(ns, id, enabled, versionId) {
  const [state, setState] = useState({ loading: false, diff: null, error: null });
  useEffect(() => {
    if (!enabled || !ns || !id) { setState({ loading: false, diff: null, error: null }); return undefined; }
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: null }));
    getBlockDiff(ns, id, versionId)
      .then((diff) => !cancelled && setState({ loading: false, diff, error: null }))
      .catch((e) => !cancelled && setState({ loading: false, diff: null, error: e }));
    return () => { cancelled = true; };
  }, [ns, id, enabled, versionId]);
  return state;
}

export default function RightPanel({ selection, onOpenDoc }) {
  const { t } = useTranslation();
  const [doc, setDoc] = useState(null);
  const [concepts, setConcepts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [showChanges, setShowChanges] = useState(false);
  const [versionId, setVersionId] = useState('');
  const [showRemoved, setShowRemoved] = useState(false);

  const ns = selection?.namespace;
  const id = selection?.url;
  const canFetch = Boolean(ns && id);
  const markdown = doc?.text || doc?.textPreview || (selection?.usedTexts || []).join('\n\n');

  useEffect(() => {
    if (!selection || !canFetch) { setDoc(null); setConcepts([]); setError(null); return undefined; }
    let cancelled = false;
    setLoading(true); setError(null);
    Promise.all([getDocument(ns, id), getDocumentConcepts(ns, id, selection.url).catch(() => [])])
      .then(([d, c]) => { if (!cancelled) { setDoc(d); setConcepts(Array.isArray(c) ? c : []); } })
      .catch((e) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [selection, ns, id, canFetch]);

  // a newly opened document starts without the change highlighting
  useEffect(() => { setShowChanges(false); setVersionId(''); setShowRemoved(false); }, [ns, id]);
  const changes = useChangeHighlights(ns, id, showChanges, versionId);
  const changeList = changes.diff?.changes || [];
  const removed = changeList.filter((c) => c.status === 'removed');

  const providers = useMemo(() => ({
    references: () => getDocumentReferences(ns, id),
    versions: () => getDocumentExpressions(ns, id).then((r) => r?.expressions || []),
    versionText: (vid) => getDocumentVersion(ns, id, vid).then((v) => v?.text || ''),
    conceptNeighbors: (cid) => getConceptNeighbors(cid, { namespace: ns, depth: 1 }),
  }), [ns, id]);

  const blockRules = useMemo(() => {
    const rules = (selection?.usedTexts?.length) ? [{ text: selection.usedTexts, color: PRIMARY_CONTAINER, borderColor: PRIMARY }] : [];
    for (const status of ['modified', 'added', 'moved']) {
      const texts = changeList.filter((c) => c.status === status && c.raw).map((c) => plainify(c.raw));
      if (texts.length) rules.push({ text: texts, ...CHANGE_STYLE[status], label: t(`panel.legend${status[0].toUpperCase()}${status.slice(1)}`) });
    }
    return rules;
  }, [selection, changeList, t]);
  const legendItems = useMemo(() => [
    { color: PRIMARY_CONTAINER, border: PRIMARY, label: t('panel.legendUsed') },
    { color: NEUTRAL, label: t('panel.legendConcept') },
    ...['modified', 'added', 'moved']
      .filter((st) => changeList.some((c) => c.status === st))
      .map((st) => ({ color: CHANGE_STYLE[st].color, border: CHANGE_STYLE[st].borderColor, label: t(`panel.legend${st[0].toUpperCase()}${st.slice(1)}`) })),
  ], [t, changeList]);

  const labels = useMemo(() => ({
    tabText: t('panel.text'), tabConcepts: t('panel.concepts'), tabGraph: t('panel.graph'), tabVersions: t('panel.versions'),
    loading: t('panel.loading'), noConcepts: t('panel.noConcepts'), showInText: t('panel.showInText'),
    noReferences: t('panel.noReferences'), outgoing: t('panel.outgoing'), incoming: t('panel.incoming'),
    conceptFocus: t('panel.conceptFocus'),
    versionsList: t('panel.versionsList'), versionCurrent: t('panel.versionCurrent'),
    compareWith: t('panel.compareWith'), compareHint: t('panel.compareHint'),
    unchangedLines: t('panel.unchangedLines', { count: '{count}' }),
    noChanges: t('panel.noChanges'), noVersions: t('panel.noVersions'),
    inForce: t('panel.inForce'), notInForce: t('panel.notInForce'), inForceTip: t('panel.inForceTip'),
    openSource: t('panel.openSource'),
    search: t('panel.searchDoc'), copy: t('panel.copyUsed'), copied: t('panel.copied'),
    copyParagraph: t('panel.copyParagraph'), outline: t('panel.outline'), highlighted: t('panel.highlightedShort'),
  }), [t]);

  if (!selection) {
    return (
      <Box sx={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', p: 3 }}>
        <Typography variant="body2" color="text.secondary" textAlign="center">{t('panel.selectHint')}</Typography>
      </Box>
    );
  }
  if (loading) {
    return (
      <Stack direction="row" spacing={1} alignItems="center" sx={{ p: 2 }}>
        <CircularProgress size={16} />
        <Typography variant="body2" color="text.secondary">{t('panel.loading')}</Typography>
      </Stack>
    );
  }
  if (error) return <Alert severity="error" sx={{ m: 2 }}>{error}</Alert>;
  if (!canFetch) {
    // A web-search source (no knowledge-base namespace): we cannot load the document from the
    // admin backend, so show the passage the answer used and a link to the original page.
    const used = (selection.usedTexts || []).filter(Boolean);
    return (
      <Box sx={{ p: 2, overflow: 'auto', height: '100%' }}>
        <Alert severity="warning" sx={{ mb: 2 }}>{t('panel.webSourceNote')}</Alert>
        <Typography variant="subtitle1" sx={{ fontWeight: 600, wordBreak: 'break-word' }}>{selection.title}</Typography>
        {selection.url && /^https?:\/\//i.test(selection.url) && (
          <Link href={selection.url} target="_blank" rel="noopener noreferrer" sx={{ wordBreak: 'break-all' }}>
            {t('panel.openOriginal')}
          </Link>
        )}
        {used.length ? (
          <Box sx={{ mt: 2 }}>
            <Typography variant="overline" color="text.secondary">{t('panel.usedPassage')}</Typography>
            {used.map((u, i) => (
              <Typography key={i} variant="body2" sx={{ whiteSpace: 'pre-wrap', bgcolor: 'action.hover', p: 1.5, borderRadius: 1, mb: 1 }}>{u}</Typography>
            ))}
          </Box>
        ) : (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>{t('panel.noPassage')}</Typography>
        )}
      </Box>
    );
  }

  const stats = changes.diff?.stats;
  const noVersion = changes.error?.status === 404;
  return (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <Box sx={{ px: 1.5, pt: 1, pb: showChanges ? 1 : 0.5, borderBottom: showChanges ? '1px solid' : 'none', borderColor: 'divider' }}>
        <Stack direction="row" alignItems="center" gap={1.5} flexWrap="wrap">
          <FormControlLabel
            sx={{ mr: 0 }}
            control={<Switch size="small" checked={showChanges} onChange={(e) => setShowChanges(e.target.checked)} />}
            label={<Typography variant="body2">{t('panel.highlightChanges')}</Typography>}
          />
          {showChanges && changes.loading && <CircularProgress size={14} />}
          {showChanges && changes.diff && (
            <>
              <Typography variant="caption" color="text.secondary">{t('panel.changesVs')}</Typography>
              <Select
                size="small"
                variant="standard"
                value={String(versionId || changes.diff.base?.versionId || '')}
                onChange={(e) => setVersionId(e.target.value)}
                sx={{ fontSize: 13 }}
              >
                {(changes.diff.versions || []).map((v) => (
                  <MenuItem key={v.id} value={String(v.id)}>
                    {v.effectiveDate || String(v.archivedAt || '').slice(0, 10)}
                  </MenuItem>
                ))}
              </Select>
              {stats && (
                <Typography variant="caption" color="text.secondary">
                  {t('panel.changeStats', { added: stats.added, modified: stats.modified, removed: stats.removed, moved: stats.moved })}
                </Typography>
              )}
              {removed.length > 0 && (
                <Button size="small" onClick={() => setShowRemoved((v) => !v)}>
                  {t('panel.removedParts', { count: removed.length })}
                </Button>
              )}
            </>
          )}
          {showChanges && changes.error && (
            <Typography variant="caption" color={noVersion ? 'text.secondary' : 'error'}>
              {noVersion ? t('panel.noArchivedVersion') : changes.error.message}
            </Typography>
          )}
        </Stack>
        <Collapse in={showChanges && showRemoved && removed.length > 0}>
          <Stack spacing={0.75} sx={{ mt: 1, maxHeight: 180, overflowY: 'auto' }}>
            {removed.map((c) => (
              <Box key={c.id} sx={{ borderLeft: '3px solid #dc3545', bgcolor: '#f8d7da', px: 1, py: 0.5, borderRadius: 0.5 }}>
                <Typography variant="caption" fontWeight={600}>{c.label}</Typography>
                <Typography variant="body2" sx={{ textDecoration: 'line-through' }}>{plainify(c.oldText)}</Typography>
              </Box>
            ))}
          </Stack>
        </Collapse>
      </Box>
      <Box sx={{ flex: 1, minHeight: 0 }}>
    <DocumentPanel
      title={selection.title}
      url={selection.url}
      markdown={markdown}
      concepts={concepts}
      blockRules={blockRules}
      legendItems={legendItems}
      textFeatures={{ outline: true, search: true, copy: true, paragraphCopy: true, legend: true }}
      parseSections={parseSections}
      parseEffective={parseEffective}
      isInForce={isInForce}
      providers={providers}
      onOpenDoc={(d) => onOpenDoc?.({ key: d.url || d.id, url: d.url, title: d.title || d.url, namespace: ns, usedTexts: [] })}
      labels={labels}
    />
      </Box>
    </Box>
  );
}
