import { useState } from 'react';
import { Box, Button, IconButton, Stack, TextField, Tooltip, Typography } from '@mui/material';
import ThumbUpAltOutlinedIcon from '@mui/icons-material/ThumbUpAltOutlined';
import ThumbDownAltOutlinedIcon from '@mui/icons-material/ThumbDownAltOutlined';
import ThumbUpAltIcon from '@mui/icons-material/ThumbUpAlt';
import ThumbDownAltIcon from '@mui/icons-material/ThumbDownAlt';
import { useTranslation } from 'react-i18next';

/**
 * Thumbs up / down under an answer (POST /chat-system/feedback). A thumbs-down asks for an optional comment;
 * the admin panel's "Eval sets → Chat feedback" turns the ratings into regression questions.
 * `onRate(rating, comment)` must resolve when the rating is stored.
 */
export default function FeedbackBar({ rated, onRate }) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const send = async (rating, text = '') => {
    setBusy(true);
    setError(null);
    try {
      await onRate(rating, text);
      setAsking(false);
    } catch (e) {
      setError(e.message || String(e));
    } finally {
      setBusy(false);
    }
  };

  if (rated) {
    return (
      <Stack direction="row" alignItems="center" gap={0.5} sx={{ mt: 0.75, color: 'text.secondary' }}>
        {rated === 'positive' ? <ThumbUpAltIcon sx={{ fontSize: 16 }} color="success" /> : <ThumbDownAltIcon sx={{ fontSize: 16 }} color="error" />}
        <Typography variant="caption">{t('feedback.thanks')}</Typography>
      </Stack>
    );
  }

  return (
    <Box sx={{ mt: 0.5 }}>
      <Stack direction="row" alignItems="center" gap={0.25}>
        <Tooltip title={t('feedback.good')}>
          <span>
            <IconButton size="small" disabled={busy} onClick={() => send('positive')} aria-label={t('feedback.good')}>
              <ThumbUpAltOutlinedIcon sx={{ fontSize: 16 }} />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title={t('feedback.bad')}>
          <span>
            <IconButton size="small" disabled={busy} onClick={() => setAsking((a) => !a)} aria-label={t('feedback.bad')} color={asking ? 'error' : 'default'}>
              <ThumbDownAltOutlinedIcon sx={{ fontSize: 16 }} />
            </IconButton>
          </span>
        </Tooltip>
        {error && <Typography variant="caption" color="error">{error}</Typography>}
      </Stack>
      {asking && (
        <Stack direction="row" gap={1} alignItems="flex-start" sx={{ mt: 0.5 }}>
          <TextField
            size="small"
            fullWidth
            autoFocus
            multiline
            maxRows={4}
            placeholder={t('feedback.commentPlaceholder')}
            value={comment}
            inputProps={{ maxLength: 2000 }}
            onChange={(e) => setComment(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send('negative', comment.trim());
              }
            }}
          />
          <Button size="small" variant="contained" color="error" disabled={busy} onClick={() => send('negative', comment.trim())}>
            {t('feedback.send')}
          </Button>
        </Stack>
      )}
    </Box>
  );
}
