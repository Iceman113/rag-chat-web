import { useMemo, useRef, useState, useEffect } from 'react';
import { Box } from '@mui/material';
import ForceGraph2D from 'react-force-graph-2d';

/**
 * Force-graph canvas. `graph` = { nodes:[{id,name,group,properties,color}], links }.
 * `focusId` (optional) is drawn larger/blue. `onNodeClick(node)` bubbles clicks up.
 * Requires the optional peer dependency `react-force-graph-2d` (only loaded when the graph
 * tab is actually used — DocumentPanel lazy-loads this module).
 */
export default function GraphCanvas({ graph, focusId, onNodeClick, height = 320 }) {
  const wrapRef = useRef(null);
  const [width, setWidth] = useState(360);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver((entries) => {
      for (const e of entries) setWidth(Math.max(200, e.contentRect.width));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const graphData = useMemo(() => {
    const g = graph || { nodes: [], links: [] };
    return { nodes: (g.nodes || []).map((n) => ({ ...n })), links: (g.links || []).map((l) => ({ ...l })) };
  }, [graph]);

  return (
    <Box ref={wrapRef} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1, overflow: 'hidden' }}>
      <ForceGraph2D
        graphData={graphData}
        width={width}
        height={height}
        nodeLabel={(n) => n.name || n.id}
        nodeAutoColorBy="group"
        linkDirectionalArrowLength={4}
        linkDirectionalArrowRelPos={1}
        onNodeClick={(n) => onNodeClick?.(n)}
        nodeCanvasObject={(node, ctx, scale) => {
          const isFocus = focusId && node.id === focusId;
          const isConcept = node.group === 'CONCEPT';
          const r = isFocus ? 6 : 4;
          ctx.beginPath();
          ctx.arc(node.x, node.y, r, 0, 2 * Math.PI, false);
          ctx.fillStyle = isFocus ? '#215d9c' : isConcept ? '#7c3aed' : node.color || '#0891b2';
          ctx.fill();
          const label = node.name || node.id || '';
          const fs = 11 / scale;
          ctx.font = `${fs}px sans-serif`;
          ctx.fillStyle = '#334155';
          ctx.fillText(String(label).slice(0, 28), node.x + r + 1, node.y + fs / 3);
        }}
      />
    </Box>
  );
}
