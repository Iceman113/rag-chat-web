import { useEffect, useRef, useState } from 'react';
import { Box, useTheme } from '@mui/material';

const FLAG_COLOR = { high: '#d32f2f', low: '#ed6c02', abnormal: '#d32f2f', normal: '#2e7d32', unknown: '#757575' };

const fmt = (v, lang) => {
  if (v == null) return '';
  const s = Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2);
  const t = s.includes('.') ? s.replace(/\.?0+$/, '') : s;
  return lang === 'hu' ? t.replace('.', ',') : t;
};
const fmtDate = (d, lang) => {
  const [y, m, day] = String(d).split('-');
  return lang === 'hu' ? `${y}.${m}.${day}.` : `${y}-${m}-${day}`;
};

/**
 * One test over time: line + points coloured by flag, the reference range as a band.
 * Pure SVG (no chart library); `series` is a LabSeries from GET /lab-timeline/timeline.
 */
export default function LabChart({ series, lang = 'hu', height = 170, compact = false }) {
  const theme = useTheme();
  const ref = useRef(null);
  const [W, setW] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.max(120, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const pts = (series.points || []).filter((p) => p.value != null);
  if (!pts.length) return null;
  const H = compact ? 36 : height;
  const pad = compact ? { l: 4, r: 4, t: 6, b: 6 } : { l: 44, r: 14, t: 12, b: 26 };
  const ts = pts.map((p) => new Date(p.date).getTime());
  let t0 = Math.min(...ts);
  let t1 = Math.max(...ts);
  if (t0 === t1) {
    t0 -= 15 * 864e5;
    t1 += 15 * 864e5;
  }
  const vals = pts.map((p) => p.value);
  const lo = series.ref_low;
  const hi = series.ref_high;
  let v0 = Math.min(...vals, lo ?? Infinity);
  let v1 = Math.max(...vals, hi ?? -Infinity);
  if (v0 === v1) {
    v0 -= Math.abs(v0) * 0.1 || 1;
    v1 += Math.abs(v1) * 0.1 || 1;
  }
  const span = v1 - v0;
  v0 -= span * 0.12;
  v1 += span * 0.12;
  const x = (t) => pad.l + ((t - t0) / (t1 - t0)) * (W - pad.l - pad.r);
  const y = (v) => pad.t + (1 - (v - v0) / (v1 - v0)) * (H - pad.t - pad.b);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(ts[i]).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const grid = theme.palette.divider;
  const text = theme.palette.text.secondary;

  return (
    <Box ref={ref} sx={{ width: '100%' }}>
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ display: 'block' }}>
      {(lo != null || hi != null) && (
        <rect
          x={pad.l}
          width={W - pad.l - pad.r}
          y={y(hi != null ? Math.min(hi, v1) : v1)}
          height={Math.max(0, y(lo != null ? Math.max(lo, v0) : v0) - y(hi != null ? Math.min(hi, v1) : v1))}
          fill="#2e7d32"
          opacity={0.09}
        />
      )}
      {!compact && (
        <>
          <line x1={pad.l} x2={W - pad.r} y1={H - pad.b} y2={H - pad.b} stroke={grid} />
          <text x={pad.l - 6} y={y(v1 - span * 0.12) + 4} textAnchor="end" fontSize="11" fill={text}>{fmt(v1 - span * 0.12, lang)}</text>
          <text x={pad.l - 6} y={y(v0 + span * 0.12) + 4} textAnchor="end" fontSize="11" fill={text}>{fmt(v0 + span * 0.12, lang)}</text>
          <text x={x(ts[0])} y={H - 8} textAnchor={pts.length > 1 ? 'start' : 'middle'} fontSize="11" fill={text}>{fmtDate(pts[0].date, lang)}</text>
          {pts.length > 1 && <text x={x(ts[ts.length - 1])} y={H - 8} textAnchor="end" fontSize="11" fill={text}>{fmtDate(pts[pts.length - 1].date, lang)}</text>}
        </>
      )}
      <path d={line} fill="none" stroke={theme.palette.primary.main} strokeWidth={compact ? 2.5 : 2} />
      {pts.map((p, i) => (
        <g key={`${p.report_id}-${i}`}>
          <circle cx={x(ts[i])} cy={y(p.value)} r={compact ? 3 : 4.5} fill={FLAG_COLOR[p.flag] || FLAG_COLOR.unknown} />
          {!compact && (
            <text x={x(ts[i])} y={y(p.value) - 9} textAnchor="middle" fontSize="11" fill={theme.palette.text.primary}>
              {(p.qualifier || '') + fmt(p.value, lang)}
            </text>
          )}
        </g>
      ))}
    </svg>
    </Box>
  );
}

export { fmt as fmtLabValue, fmtDate as fmtLabDate, FLAG_COLOR };
