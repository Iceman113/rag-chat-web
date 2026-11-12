import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, Chip, CircularProgress, Collapse, Divider, Drawer, IconButton, List, ListItem, ListItemText, Paper, Stack,
  Tab, Tabs, Tooltip, Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import DownloadIcon from '@mui/icons-material/Download';
import PrintIcon from '@mui/icons-material/Print';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import TrendingDownIcon from '@mui/icons-material/TrendingDown';
import TrendingFlatIcon from '@mui/icons-material/TrendingFlat';
import ScienceIcon from '@mui/icons-material/Science';
import { useTranslation } from 'react-i18next';

import { deleteAllLab, deleteLabReport, downloadLabCsv, getLabTimeline, listLabReports } from '../api/labApi.js';
import LabChart, { fmtLabDate, fmtLabValue } from './LabChart.jsx';
import { fmtRef } from './LabConfirmCard.jsx';

const FLAG_COLOR = { high: 'error', low: 'warning', abnormal: 'error', normal: 'success', unknown: 'default' };
const TREND_ICON = { rising: TrendingUpIcon, falling: TrendingDownIcon, stable: TrendingFlatIcon };

function lastPoint(s) {
  return s.points[s.points.length - 1];
}

function SeriesCard({ s, lang, open, onToggle }) {
  const { t } = useTranslation();
  const last = lastPoint(s);
  const Icon = TREND_ICON[s.trend.direction];
  const numeric = s.points.some((p) => p.value != null);
  return (
    <Paper variant="outlined" sx={{ p: 1.25 }}>
      <Stack direction="row" alignItems="center" gap={1} sx={{ cursor: numeric ? 'pointer' : 'default' }} onClick={numeric ? onToggle : undefined}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>{s.name}</Typography>
          <Typography variant="caption" color="text.secondary">
            {fmtLabDate(last.date, lang)} · {t('lab.measurements', { count: s.points.length })}
            {s.loinc ? ` · LOINC ${s.loinc}` : ''}
          </Typography>
        </Box>
        {!open && numeric && s.points.length > 1 && (
          <Box sx={{ width: 110 }}>
            <LabChart series={s} lang={lang} compact />
          </Box>
        )}
        <Box sx={{ textAlign: 'right', minWidth: 96 }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {last.value != null ? `${last.qualifier || ''}${fmtLabValue(last.value, lang)}` : last.value_text || '—'}{' '}
            <Typography component="span" variant="caption" color="text.secondary">{s.unit}</Typography>
          </Typography>
          <Stack direction="row" gap={0.5} justifyContent="flex-end">
            {last.flag !== 'unknown' && <Chip size="small" color={FLAG_COLOR[last.flag]} variant={last.flag === 'normal' ? 'outlined' : 'filled'} label={t(`lab.flag.${last.flag}`)} />}
            {Icon && (
              <Tooltip title={t(`lab.trend.${s.trend.direction}`) + (s.trend.change_pct != null ? ` (${s.trend.change_pct > 0 ? '+' : ''}${s.trend.change_pct}%)` : '')}>
                <Icon fontSize="small" color={s.trend.direction === 'stable' ? 'disabled' : last.flag === 'normal' ? 'action' : 'error'} />
              </Tooltip>
            )}
          </Stack>
        </Box>
      </Stack>
      <Collapse in={open} unmountOnExit>
        <Box sx={{ mt: 1 }}>
          <LabChart series={s} lang={lang} />
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>{s.trend.summary}</Typography>
        </Box>
      </Collapse>
    </Paper>
  );
}

/** Printable page of the whole timeline (opens the browser's print dialog → "Save as PDF"). */
function printTimeline(series, reports, t, lang) {
  const w = window.open('', '_blank');
  if (!w) return;
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const dates = [...new Set(series.flatMap((s) => s.points.map((p) => p.date)))].sort();
  const head = dates.map((d) => `<th>${esc(fmtLabDate(d, lang))}</th>`).join('');
  const rows = series
    .map((s) => {
      const byDate = Object.fromEntries(s.points.map((p) => [p.date, p]));
      const ref = fmtRef(s, lang).replace('—', '');
      const cells = dates
        .map((d) => {
          const p = byDate[d];
          if (!p) return '<td></td>';
          const v = p.value != null ? `${p.qualifier || ''}${fmtLabValue(p.value, lang)}` : p.value_text || '';
          return `<td class="${['high', 'low', 'abnormal'].includes(p.flag) ? 'bad' : ''}">${esc(v)}</td>`;
        })
        .join('');
      return `<tr><td>${esc(s.name)}</td><td>${esc(s.unit || '')}</td><td>${esc(ref)}</td>${cells}</tr>`;
    })
    .join('');
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(t('lab.title'))}</title>
<style>body{font:12px system-ui,sans-serif;margin:24px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:4px 6px;text-align:left}
th{background:#f3f3f3}.bad{color:#b00020;font-weight:600}p{color:#555}</style></head><body>
<h2>${esc(t('lab.title'))}</h2><p>${esc(t('lab.printNote', { count: reports.length }))}</p>
<table><thead><tr><th>${esc(t('lab.test'))}</th><th>${esc(t('lab.unit'))}</th><th>${esc(t('lab.reference'))}</th>${head}</tr></thead><tbody>${rows}</tbody></table>
<p>${esc(t('lab.disclaimer'))}</p></body></html>`);
  w.document.close();
  w.focus();
  w.print();
}

/** The user's lab results over time: one card per test (trend, chart), the stored reports, export / print / delete. */
export default function LabTimelineDrawer({ open, onClose, version }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language || 'hu').slice(0, 2);
  const [tab, setTab] = useState('tests');
  const [data, setData] = useState(null);
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [openKey, setOpenKey] = useState(null);
  const [onlyFlagged, setOnlyFlagged] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [tl, rs] = await Promise.all([getLabTimeline(lang), listLabReports()]);
      setData(tl);
      setReports(rs || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [lang]);

  useEffect(() => {
    if (open) load();
  }, [open, version, load]);

  const groups = useMemo(() => {
    const out = [];
    for (const s of data?.series || []) {
      if (onlyFlagged && !['high', 'low', 'abnormal'].includes(lastPoint(s).flag) && !['rising', 'falling'].includes(s.trend.direction)) continue;
      const g = out.find((x) => x.key === s.group);
      if (g) g.series.push(s);
      else out.push({ key: s.group, name: s.group_name || s.group, series: [s] });
    }
    return out;
  }, [data, onlyFlagged]);

  const flaggedCount = (data?.series || []).filter((s) => ['high', 'low', 'abnormal'].includes(lastPoint(s).flag)).length;

  return (
    <Drawer anchor="right" open={open} onClose={onClose} PaperProps={{ sx: { width: { xs: '100%', sm: 640 }, display: 'flex', flexDirection: 'column' } }}>
      <Stack direction="row" alignItems="center" gap={1} sx={{ px: 2, py: 1.25 }}>
        <ScienceIcon color="primary" />
        <Typography variant="h6" sx={{ flex: 1 }}>{t('lab.title')}</Typography>
        <Tooltip title={t('lab.exportCsv')}>
          <span>
            <IconButton disabled={!reports.length} onClick={() => downloadLabCsv(lang).catch((e) => setError(e.message))}><DownloadIcon /></IconButton>
          </span>
        </Tooltip>
        <Tooltip title={t('lab.print')}>
          <span>
            <IconButton disabled={!reports.length} onClick={() => printTimeline(data?.series || [], reports, t, lang)}><PrintIcon /></IconButton>
          </span>
        </Tooltip>
        <IconButton onClick={onClose}><CloseIcon /></IconButton>
      </Stack>
      <Divider />
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ px: 1 }}>
        <Tab value="tests" label={t('lab.tabTests', { count: data?.series?.length || 0 })} />
        <Tab value="reports" label={t('lab.tabReports', { count: reports.length })} />
      </Tabs>
      <Box sx={{ p: 2, overflow: 'auto', flex: 1 }}>
        {error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
        {loading && !data ? (
          <CircularProgress size={24} />
        ) : !reports.length ? (
          <Alert severity="info">{t('lab.empty')}</Alert>
        ) : tab === 'tests' ? (
          <Stack gap={2}>
            <Stack direction="row" gap={1} alignItems="center">
              <Chip clickable color={onlyFlagged ? 'primary' : 'default'} variant={onlyFlagged ? 'filled' : 'outlined'} label={t('lab.onlyFlagged', { count: flaggedCount })} onClick={() => setOnlyFlagged((x) => !x)} />
            </Stack>
            {groups.map((g) => (
              <Box key={g.key}>
                <Typography variant="overline" color="text.secondary">{g.name}</Typography>
                <Stack gap={1}>
                  {g.series.map((s) => {
                    const k = `${s.test_key}|${s.unit}`;
                    return <SeriesCard key={k} s={s} lang={lang} open={openKey === k} onToggle={() => setOpenKey(openKey === k ? null : k)} />;
                  })}
                </Stack>
              </Box>
            ))}
            <Typography variant="caption" color="text.secondary">{t('lab.disclaimer')}</Typography>
          </Stack>
        ) : (
          <>
            <List dense>
              {reports.map((r) => (
                <ListItem
                  key={r.report_id}
                  divider
                  secondaryAction={
                    <IconButton
                      edge="end"
                      onClick={async () => {
                        if (!window.confirm(t('lab.confirmDelete', { date: fmtLabDate(r.sampled_at, lang) }))) return;
                        await deleteLabReport(r.report_id).catch((e) => setError(e.message));
                        load();
                      }}
                    >
                      <DeleteOutlineIcon />
                    </IconButton>
                  }
                >
                  <ListItemText
                    primary={`${fmtLabDate(r.sampled_at, lang)}${r.lab_name ? ` · ${r.lab_name}` : ''}`}
                    secondary={`${t('lab.values', { count: r.value_count })}${r.abnormal_count ? ` · ${t('lab.abnormal', { count: r.abnormal_count })}` : ''}${r.source_name ? ` · ${r.source_name}` : ''}`}
                  />
                </ListItem>
              ))}
            </List>
            <Button
              color="error"
              startIcon={<DeleteOutlineIcon />}
              sx={{ mt: 2 }}
              onClick={async () => {
                if (!window.confirm(t('lab.confirmDeleteAll'))) return;
                await deleteAllLab().catch((e) => setError(e.message));
                load();
              }}
            >
              {t('lab.deleteAll')}
            </Button>
          </>
        )}
      </Box>
    </Drawer>
  );
}
