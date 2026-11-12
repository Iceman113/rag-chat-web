import { useState, useEffect } from 'react';
import {
  Dialog, DialogTitle, DialogContent, DialogActions, Button, Stack, TextField, MenuItem,
  Autocomplete, Chip, Box, Typography, Alert, CircularProgress,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { getModelConfig, updateModelConfig } from '../api/chatApi.js';

/**
 * Answer/retrieval model picker, opened from the chat app bar. Reads/writes the model directly
 * on the rag-assistant-service (GET/PUT /model-config) — no admin-panel dependency. Admin JWT
 * role required; a restart of the rag-assistant-service applies the change.
 */
export default function ModelDialog({ open, onClose }) {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSaved(false);
    getModelConfig()
      .then((d) => {
        if (cancelled) return;
        setData(d);
        setForm({ provider: d.provider || 'openai', model: d.model || '', fastModel: d.fastModel || '' });
      })
      .catch((e) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open]);

  const catalog = data?.catalog || {};
  const providers = data?.providers || ['openai', 'google', 'groq'];
  const providerLabel = (p) => catalog[p]?.label || p;
  const modelOptions = (form && catalog[form.provider]?.models) || [];

  const changeProvider = (p) => {
    const first = catalog[p]?.models?.[0] || '';
    setForm({ provider: p, model: first, fastModel: first });
  };
  const applyPreset = (preset) =>
    setForm({ provider: preset.provider, model: preset.model || '', fastModel: preset.fastModel || '' });

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const updated = await updateModelConfig(form);
      setData(updated);
      setSaved(true);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const dirty =
    form && data && (form.provider !== data.provider || form.model !== data.model || form.fastModel !== data.fastModel);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t('model.title')}</DialogTitle>
      <DialogContent dividers>
        {loading || !form ? (
          <Box sx={{ display: 'grid', placeItems: 'center', height: 140 }}>
            <CircularProgress />
          </Box>
        ) : error && !data ? (
          <Alert severity="error">{error}</Alert>
        ) : (
          <Stack spacing={2} sx={{ pt: 0.5 }}>
            <Typography variant="body2" color="text.secondary">{t('model.intro')}</Typography>

            <TextField
              select label={t('model.provider')} value={form.provider} size="small"
              onChange={(e) => changeProvider(e.target.value)}
            >
              {providers.map((p) => (
                <MenuItem key={p} value={p}>{providerLabel(p)}</MenuItem>
              ))}
            </TextField>

            <Autocomplete
              freeSolo options={modelOptions} value={form.model} size="small"
              onInputChange={(_e, v) => setForm((f) => ({ ...f, model: v }))}
              renderInput={(params) => <TextField {...params} label={t('model.main')} helperText={t('model.customHelp')} />}
            />
            <Autocomplete
              freeSolo options={modelOptions} value={form.fastModel} size="small"
              onInputChange={(_e, v) => setForm((f) => ({ ...f, fastModel: v }))}
              renderInput={(params) => <TextField {...params} label={t('model.fast')} helperText={t('model.fastHelp')} />}
            />

            {(data?.presets || []).length > 0 && (
              <Box>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>
                  {t('model.presets')}
                </Typography>
                <Stack direction="row" flexWrap="wrap" sx={{ gap: 0.75 }}>
                  {data.presets.map((p, i) => (
                    <Chip key={i} size="small" variant="outlined" clickable onClick={() => applyPreset(p)}
                      label={`${providerLabel(p.provider)} · ${p.model}`} />
                  ))}
                </Stack>
              </Box>
            )}

            {error && <Alert severity="error">{error}</Alert>}
            {saved ? (
              <Alert severity="success">{t('model.saved')}</Alert>
            ) : (
              <Alert severity="info">{t('model.restartNote')}</Alert>
            )}
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('model.close')}</Button>
        <Button
          variant="contained"
          onClick={save}
          disabled={saving || loading || !form || !dirty || !form.model.trim() || !form.fastModel.trim()}
        >
          {saving ? t('model.saving') : t('model.save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
