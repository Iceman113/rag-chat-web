import { useMemo } from 'react';
import { Box, Typography, List, ListItemButton, ListItemText, Divider, Stack } from '@mui/material';
import { useTranslation } from 'react-i18next';
import GraphCanvas from './GraphCanvas.jsx';

/**
 * Related-documents view: two lists (referenced / referencing) + a directed graph.
 * references: { focus, outgoing:[{id,url,title}], incoming:[{id,url,title}], graph:{nodes,links} }
 */
export default function RelatedGraph({ references, onOpenDoc }) {
  const { t } = useTranslation();
  const outgoing = references?.outgoing || [];
  const incoming = references?.incoming || [];
  const graph = references?.graph || { nodes: [], links: [] };
  const focusId = (graph.nodes || []).find((n) => n.group === 'focus')?.id;

  // Resolve a clicked graph node to a document (via the lists) to open it.
  const byKey = useMemo(() => {
    const m = new Map();
    for (const d of [...outgoing, ...incoming]) {
      if (d.id) m.set(String(d.id), d);
      if (d.url) m.set(String(d.url), d);
      if (d.title) m.set(String(d.title), d);
    }
    return m;
  }, [outgoing, incoming]);

  const hasAny = outgoing.length || incoming.length || (graph.nodes || []).length;
  if (!hasAny) {
    return <Typography variant="body2" color="text.secondary">{t('panel.noReferences')}</Typography>;
  }

  const Section = ({ title, items }) =>
    items.length ? (
      <Box>
        <Typography variant="overline" color="text.secondary">{title}</Typography>
        <List dense disablePadding>
          {items.map((d) => (
            <ListItemButton key={d.id || d.url} onClick={() => onOpenDoc?.(d)} sx={{ borderRadius: 1 }}>
              <ListItemText primaryTypographyProps={{ variant: 'body2', noWrap: true }} primary={d.title || d.url} />
            </ListItemButton>
          ))}
        </List>
      </Box>
    ) : null;

  return (
    <Stack spacing={1.5}>
      <Section title={t('panel.outgoing')} items={outgoing} />
      <Section title={t('panel.incoming')} items={incoming} />
      {(graph.nodes || []).length > 0 && (
        <>
          <Divider />
          <GraphCanvas
            graph={graph}
            focusId={focusId}
            onNodeClick={(n) => {
              const d = byKey.get(String(n.id)) || byKey.get(String(n.name));
              if (d) onOpenDoc?.(d);
            }}
          />
        </>
      )}
    </Stack>
  );
}
