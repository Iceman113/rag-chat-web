import { Box, Typography, Chip, Stack, Tooltip } from '@mui/material';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import HubOutlinedIcon from '@mui/icons-material/HubOutlined';
import UpdateIcon from '@mui/icons-material/Update';
import PublicIcon from '@mui/icons-material/Public';
import { useTranslation } from 'react-i18next';
import { resolveNamespace } from '../api/config.js';

/**
 * The clickable references of one answer, built from UserMessageResponse.metadata (SourceNode[]).
 * Clicking a source opens it in the right panel; we pass the used chunk text (node_text) so the
 * right panel can highlight exactly the part the answer relied on.
 */
export default function SourceList({ sources = [], toolName, onSelect, selectedKey, sourceStatus = null }) {
  const { t } = useTranslation();
  if (!sources.length) {
    return (
      <Typography variant="caption" color="text.secondary">
        {t('chat.noSources')}
      </Typography>
    );
  }
  // De-duplicate by document url/title but keep the used chunk texts per document.
  const byDoc = new Map();
  for (const s of sources) {
    const key = s.url || s.title || s.node_id || Math.random().toString(36);
    if (!byDoc.has(key)) byDoc.set(key, { ...s, usedTexts: [], graph: null });
    if (s.node_text) byDoc.get(key).usedTexts.push(s.node_text);
    // a passage added through the knowledge graph (GraphRAG): keep the closest hop and its concepts
    if (s.graph_hop != null && (!byDoc.get(key).graph || s.graph_hop < byDoc.get(key).graph.hop)) {
      byDoc.get(key).graph = { hop: s.graph_hop, via: s.graph_via || '' };
    }
  }
  const docs = [...byDoc.entries()];
  // Web-search answers (general_web_search) have no knowledge-base namespace: say so, so a user
  // (and the developer) sees immediately that the answer did NOT come from the internal corpus.
  // Only when no source carries a knowledge-base namespace (the reported tool name can be wrong).
  const fromWeb = toolName === 'general_web_search' && docs.every(([, s]) => !resolveNamespace(s.namespace, null));

  return (
    <Box>
      <Typography variant="overline" color="text.secondary">
        {t('chat.sources')}
      </Typography>
      {fromWeb && (
        <Typography variant="caption" color="warning.main" sx={{ display: 'block', mb: 0.5 }}>
          {t('chat.webSourcesNote')}
        </Typography>
      )}
      <Stack direction="row" flexWrap="wrap" gap={0.75} sx={{ mt: 0.5 }}>
        {docs.map(([key, s]) => {
          const label = s.title || s.document_title || s.url || key;
          const namespace = resolveNamespace(s.namespace, toolName);
          const isWeb = !namespace;
          // The change monitor says the cited text is no longer in the current version of the document.
          const stale = sourceStatus?.[s.url]?.status === 'changed' ? sourceStatus[s.url] : null;
          const tip = [
            s.graph ? t('chat.viaGraph', { count: s.graph.hop, via: s.graph.via }) : null,
            stale ? t('chat.sourceChanged', { date: stale.latestChange?.targetEffective || stale.effectiveDate || '' }) : null,
            stale?.latestChange?.summary || null,
            isWeb ? t('chat.webSource') : null,
            [s.header_path, s.url].filter(Boolean).join(' — ') || label,
          ].filter(Boolean).join('\n');
          return (
            <Tooltip key={key} arrow title={<span style={{ whiteSpace: 'pre-line' }}>{tip}</span>}>
              <Chip
                size="small"
                icon={stale ? <UpdateIcon /> : s.graph ? <HubOutlinedIcon /> : isWeb ? <PublicIcon /> : <DescriptionOutlinedIcon />}
                label={label.length > 48 ? `${label.slice(0, 48)}…` : label}
                color={selectedKey === key ? 'primary' : stale ? 'warning' : 'default'}
                variant={selectedKey === key ? 'filled' : 'outlined'}
                clickable
                onClick={() =>
                  onSelect?.({
                    key,
                    url: s.url,
                    title: label,
                    namespace,
                    web: isWeb,
                    usedTexts: s.usedTexts,
                  })
                }
              />
            </Tooltip>
          );
        })}
      </Stack>
    </Box>
  );
}
