import { useState } from 'react';
import { Alert, Box, Button, Chip, IconButton, Popover, Stack, TextField, Tooltip, Typography } from '@mui/material';
import EventOutlinedIcon from '@mui/icons-material/EventOutlined';
import HistoryEduOutlinedIcon from '@mui/icons-material/HistoryEduOutlined';
import { useTranslation } from 'react-i18next';

const today = () => new Date().toISOString().slice(0, 10);
// effective_until is the day the NEXT version took effect → the last day of this one is the day before
const dayBefore = (iso) => {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

/** Calendar button next to the input: "answer according to the law in force on …". */
export function AsOfPicker({ value, onChange, disabled }) {
  const { t } = useTranslation();
  const [anchor, setAnchor] = useState(null);
  const [draft, setDraft] = useState(value || '');
  return (
    <>
      <Tooltip arrow title={t('asOf.pick')}>
        <span>
          <IconButton
            disabled={disabled}
            color={value ? 'primary' : 'default'}
            onClick={(e) => {
              setDraft(value || '');
              setAnchor(e.currentTarget);
            }}
          >
            <EventOutlinedIcon />
          </IconButton>
        </span>
      </Tooltip>
      <Popover open={Boolean(anchor)} anchorEl={anchor} onClose={() => setAnchor(null)} anchorOrigin={{ vertical: 'top', horizontal: 'left' }} transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}>
        <Box sx={{ p: 2, width: 300 }}>
          <Typography variant="subtitle2">{t('asOf.title')}</Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1.5 }}>{t('asOf.hint')}</Typography>
          <TextField
            type="date"
            size="small"
            fullWidth
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            inputProps={{ max: today() }}
            InputLabelProps={{ shrink: true }}
            label={t('asOf.date')}
          />
          <Stack direction="row" gap={1} justifyContent="flex-end" sx={{ mt: 1.5 }}>
            {value && (
              <Button size="small" color="inherit" onClick={() => { onChange(''); setAnchor(null); }}>{t('asOf.clear')}</Button>
            )}
            <Button size="small" variant="contained" disabled={!draft || draft >= today()} onClick={() => { onChange(draft); setAnchor(null); }}>
              {t('asOf.apply')}
            </Button>
          </Stack>
        </Box>
      </Popover>
    </>
  );
}

/** Chip above the input while an "as of" date is set. */
export function AsOfChip({ value, onClear }) {
  const { t } = useTranslation();
  if (!value) return null;
  return <Chip size="small" color="primary" variant="outlined" icon={<HistoryEduOutlinedIcon />} label={t('asOf.chip', { date: value })} onDelete={onClear} />;
}

/** Banner on an "as of" answer: the date, where it came from, which sources used an older wording. */
export function AsOfBanner({ info, onAskCurrent }) {
  const { t } = useTranslation();
  if (!info) return null;
  const by = (st) => (info.sources || []).filter((s) => s.status === st);
  const changed = by('changed');
  const notInForce = by('not_in_force');
  const tooOld = by('too_old');
  const old = (info.sources || []).filter((s) => String(s.status).startsWith('old_'));
  const unknown = by('unknown');
  const warn = Boolean(info.error || tooOld.length || (unknown.length && !changed.length && !by('same').length && !by('current').length));
  const period = (s) => [s.effective_from, s.effective_until ? `– ${dayBefore(s.effective_until)}` : t('asOf.since')].filter(Boolean).join(' ');
  return (
    <Alert
      severity={warn ? 'warning' : 'info'}
      icon={<HistoryEduOutlinedIcon fontSize="inherit" />}
      sx={{ mb: 1, py: 0.25, '& .MuiAlert-message': { width: '100%' } }}
    >
      <Typography variant="body2" sx={{ fontWeight: 600 }}>
        {t('asOf.banner', { date: info.date })}
        <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 0.75 }}>
          {info.source === 'question' ? t('asOf.fromQuestion', { text: info.matched_text || '' }) : t('asOf.fromPicker')}
        </Typography>
      </Typography>
      {changed.map((s, i) => (
        <Typography key={`c${i}`} variant="caption" sx={{ display: 'block' }}>
          {t('asOf.changed', { title: s.title || s.url, period: period(s), list: (s.changed || []).slice(0, 4).join(', ') })}
        </Typography>
      ))}
      {notInForce.map((s, i) => (
        <Typography key={`n${i}`} variant="caption" sx={{ display: 'block' }}>{t('asOf.notInForce', { title: s.title || s.url })}</Typography>
      ))}
      {old.map((s, i) => (
        <Typography key={`x${i}`} variant="caption" sx={{ display: 'block' }}>
          {t(s.status === 'old_repealed' ? 'asOf.oldRepealed' : 'asOf.oldChanged', { title: s.title || s.url, label: (s.changed || [])[0] || '', period: period(s) })}
        </Typography>
      ))}
      {tooOld.map((s, i) => (
        <Typography key={`o${i}`} variant="caption" sx={{ display: 'block' }}>{t('asOf.tooOld', { title: s.title || s.url, date: s.effective_from })}</Typography>
      ))}
      {!changed.length && !notInForce.length && !tooOld.length && !old.length && !info.error && (info.sources || []).length > 0 && (
        <Typography variant="caption" sx={{ display: 'block' }}>{t('asOf.sameAsToday')}</Typography>
      )}
      {info.error && <Typography variant="caption" sx={{ display: 'block' }}>{t('asOf.error')}</Typography>}
      {onAskCurrent && (
        <Button size="small" sx={{ mt: 0.25, px: 0 }} onClick={onAskCurrent}>{t('asOf.askCurrent')}</Button>
      )}
    </Alert>
  );
}
