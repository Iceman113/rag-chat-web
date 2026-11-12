import { useState } from 'react';
import {
  Alert, Box, Button, Checkbox, Chip, CircularProgress, Stack, Table, TableBody, TableCell, TableHead,
  TableRow, TextField, Tooltip, Typography,
} from '@mui/material';
import ScienceIcon from '@mui/icons-material/Science';
import TimelineIcon from '@mui/icons-material/Timeline';
import { useTranslation } from 'react-i18next';

import { saveLabReport } from '../api/labApi.js';
import { fmtLabDate, fmtLabValue } from './LabChart.jsx';

const FLAG_TEXT = { high: 'error.main', low: 'warning.dark', abnormal: 'error.main', normal: 'text.primary', unknown: 'text.primary' };

export const fmtRef = (r, lang) => {
  if (r.ref_low != null && r.ref_high != null) return `${fmtLabValue(r.ref_low, lang)}–${fmtLabValue(r.ref_high, lang)}`;
  if (r.ref_high != null) return `< ${fmtLabValue(r.ref_high, lang)}`;
  if (r.ref_low != null) return `> ${fmtLabValue(r.ref_low, lang)}`;
  return '—';
};

const parseNum = (s) => {
  const t = String(s ?? '').trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};

/**
 * Lab values found in an attached report — the user checks / edits them before anything is stored.
 * msg: { draft: LabExtraction, status: 'open'|'saved'|'dismissed', reportId? }
 */
export default function LabConfirmCard({ msg, onDone, onOpenTimeline }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language || 'hu').slice(0, 2);
  const draft = msg.draft;
  const [date, setDate] = useState(draft.sampled_at || '');
  const [rows, setRows] = useState(() =>
    draft.values.map((v) => ({ ...v, include: true, edited: v.value != null ? fmtLabValue(v.value, lang) : '' })),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  if (msg.status !== 'open') {
    return (
      <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
        <ScienceIcon fontSize="small" color={msg.status === 'saved' ? 'success' : 'disabled'} />
        <Typography variant="body2" color="text.secondary">
          {msg.status === 'saved' ? t('lab.saved', { count: msg.count, date: msg.date ? fmtLabDate(msg.date, lang) : '' }) : t('lab.notSaved')}
        </Typography>
        {msg.status === 'saved' && (
          <Button size="small" startIcon={<TimelineIcon />} onClick={onOpenTimeline}>{t('lab.openTimeline')}</Button>
        )}
      </Stack>
    );
  }

  const included = rows.filter((r) => r.include);
  const invalid = included.some((r) => r.value != null && Number.isNaN(parseNum(r.edited)));

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const values = included.map(({ include, edited, ...v }) => {
        if (v.value == null) return v;
        const n = parseNum(edited);
        return n == null ? { ...v, value: null, value_text: edited || v.value_text } : { ...v, value: n };
      });
      const r = await saveLabReport({ sampled_at: date, lab_name: draft.lab_name, source_name: draft.source_name, fasting: draft.fasting, values });
      onDone({ status: 'saved', reportId: r.report_id, count: values.length, date });
    } catch (e) {
      setError(e.status === 409 ? t('lab.duplicate') : e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box>
      <Stack direction="row" alignItems="center" gap={1} sx={{ mb: 1 }}>
        <ScienceIcon fontSize="small" color="primary" />
        <Typography variant="subtitle2">{t('lab.found', { count: draft.values.length, file: draft.source_name || '' })}</Typography>
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>{t('lab.confirmHint')} {t('lab.continueHint')}</Typography>
      <Stack direction="row" gap={1.5} flexWrap="wrap" alignItems="center" sx={{ mb: 1 }}>
        <TextField
          size="small"
          type="date"
          label={t('lab.sampledAt')}
          value={date}
          onChange={(e) => setDate(e.target.value)}
          InputLabelProps={{ shrink: true }}
          error={!date}
          helperText={!date ? t('lab.dateMissing') : ' '}
        />
        {draft.lab_name && <Chip size="small" variant="outlined" label={draft.lab_name} />}
        {draft.fasting === true && <Chip size="small" variant="outlined" label={t('lab.fasting')} />}
      </Stack>
      <Box sx={{ maxHeight: 340, overflow: 'auto', border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
        <Table size="small" stickyHeader>
          <TableHead>
            <TableRow>
              <TableCell padding="checkbox">
                <Checkbox
                  size="small"
                  checked={rows.every((r) => r.include)}
                  indeterminate={!rows.every((r) => r.include) && rows.some((r) => r.include)}
                  onChange={(e) => setRows((rs) => rs.map((r) => ({ ...r, include: e.target.checked })))}
                />
              </TableCell>
              <TableCell>{t('lab.test')}</TableCell>
              <TableCell>{t('lab.value')}</TableCell>
              <TableCell>{t('lab.reference')}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((r, i) => (
              <TableRow key={`${r.test_key}-${i}`} sx={{ opacity: r.include ? 1 : 0.45 }}>
                <TableCell padding="checkbox">
                  <Checkbox size="small" checked={r.include} onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, include: e.target.checked } : x)))} />
                </TableCell>
                <TableCell sx={{ maxWidth: 220 }}>
                  <Typography variant="body2">{r.name}</Typography>
                  {(r.label !== r.name || r.converted) && (
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                      {r.label}
                      {r.converted ? ` · ${t('lab.convertedFrom', { value: r.original_value, unit: r.original_unit })}` : ''}
                    </Typography>
                  )}
                </TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>
                  {r.value != null ? (
                    <TextField
                      size="small"
                      variant="standard"
                      value={r.edited}
                      onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, edited: e.target.value } : x)))}
                      error={Number.isNaN(parseNum(r.edited))}
                      sx={{ width: 64, '& input': { fontWeight: ['high', 'low', 'abnormal'].includes(r.flag) ? 700 : 400, color: FLAG_TEXT[r.flag] } }}
                    />
                  ) : (
                    <Typography variant="body2">{r.value_text || '—'}</Typography>
                  )}
                  <Typography component="span" variant="caption" sx={{ ml: 0.5 }}>{r.unit}</Typography>
                  {['high', 'low', 'abnormal'].includes(r.flag) && (
                    <Typography variant="caption" sx={{ display: 'block', color: FLAG_TEXT[r.flag], fontWeight: 600 }}>{t(`lab.flag.${r.flag}`)}</Typography>
                  )}
                </TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>
                  <Tooltip title={r.ref_source === 'catalog' ? t('lab.catalogRef') : ''}>
                    <Typography variant="caption" color={r.ref_source === 'catalog' ? 'text.secondary' : 'text.primary'} sx={{ fontStyle: r.ref_source === 'catalog' ? 'italic' : 'normal' }}>
                      {fmtRef(r, lang)}
                    </Typography>
                  </Tooltip>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
      {draft.warnings?.length > 0 && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>{draft.warnings.join(' · ')}</Typography>
      )}
      {error && <Alert severity="error" sx={{ mt: 1, py: 0 }}>{error}</Alert>}
      <Stack direction="row" gap={1} alignItems="center" sx={{ mt: 1.25 }} flexWrap="wrap">
        <Button size="small" variant="contained" disabled={busy || !date || !included.length || invalid} onClick={save} startIcon={busy ? <CircularProgress size={14} color="inherit" /> : <ScienceIcon />}>
          {t('lab.save', { count: included.length })}
        </Button>
        <Button size="small" color="inherit" disabled={busy} onClick={() => onDone({ status: 'dismissed' })}>{t('lab.dismiss')}</Button>
        <Typography variant="caption" color="text.secondary">{t('lab.privacy')}</Typography>
      </Stack>
    </Box>
  );
}
