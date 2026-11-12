import { useState } from 'react';
import {
  Box, Typography, Stack, Chip, Button, TextField, ToggleButton, ToggleButtonGroup,
} from '@mui/material';
import SendIcon from '@mui/icons-material/Send';
import HelpOutlineIcon from '@mui/icons-material/HelpOutline';
import { useTranslation } from 'react-i18next';

function QuestionInput({ q, value, onChange, disabled }) {
  const { t } = useTranslation();
  const opts = q.options || [];
  switch (q.answer_type) {
    case 'yes_no': {
      const choices = [t('clarify.yes'), t('clarify.no'), t('clarify.dontKnow')];
      return (
        <ToggleButtonGroup size="small" exclusive value={value || null} disabled={disabled} onChange={(_, v) => onChange(v || '')}>
          {choices.map((c) => <ToggleButton key={c} value={c} sx={{ textTransform: 'none', px: 1.5, py: 0.25 }}>{c}</ToggleButton>)}
        </ToggleButtonGroup>
      );
    }
    case 'single_choice':
    case 'multi_choice': {
      const multi = q.answer_type === 'multi_choice';
      const selected = multi ? (value ? value.split('; ') : []) : [value];
      const toggle = (o) => {
        if (!multi) return onChange(value === o ? '' : o);
        const next = selected.includes(o) ? selected.filter((x) => x !== o) : [...selected, o];
        return onChange(opts.filter((x) => next.includes(x)).join('; '));
      };
      return (
        <Stack direction="row" flexWrap="wrap" gap={0.75}>
          {opts.map((o) => (
            <Chip
              key={o}
              size="small"
              label={o}
              clickable={!disabled}
              onClick={disabled ? undefined : () => toggle(o)}
              color={selected.includes(o) ? 'primary' : 'default'}
              variant={selected.includes(o) ? 'filled' : 'outlined'}
            />
          ))}
        </Stack>
      );
    }
    case 'number':
      return <TextField size="small" type="number" disabled={disabled} value={value || ''} onChange={(e) => onChange(e.target.value)} sx={{ maxWidth: 180 }} />;
    case 'date':
      return <TextField size="small" type="date" disabled={disabled} value={value || ''} onChange={(e) => onChange(e.target.value)} sx={{ maxWidth: 180 }} />;
    default:
      return (
        <TextField size="small" fullWidth multiline maxRows={4} disabled={disabled} value={value || ''}
          onChange={(e) => onChange(e.target.value)} placeholder={t('clarify.answerPlaceholder')} />
      );
  }
}

/**
 * Follow-up questions inside an assistant chat bubble. The assistant asks them when the answer depends on the
 * user's situation (e.g. a high value in an attached lab result → fasting? food? medicines?).
 * msg: { questions, reasoning, round, maxRounds, status: 'open'|'answered'|'skipped', answers }
 */
export default function ClarifyCard({ msg, onSubmit, onSkip, onDraft, disabled }) {
  const { t } = useTranslation();
  const [answers, setAnswers] = useState({});
  const open = msg.status === 'open';
  const shown = open ? answers : (msg.answers || {});

  return (
    <Box sx={{ mt: 0.5 }}>
      <Stack direction="row" spacing={0.75} alignItems="center">
        <HelpOutlineIcon fontSize="small" color="primary" />
        <Typography variant="body2">{msg.reasoning || t('clarify.defaultReasoning')}</Typography>
      </Stack>
      {msg.maxRounds > 1 && (
        <Typography variant="caption" color="text.secondary">
          {t('clarify.round', { round: msg.round, max: msg.maxRounds })}
        </Typography>
      )}

      <Stack spacing={1.5} sx={{ mt: 1.25 }}>
        {msg.questions.map((q, i) => (
          <Box key={q.id}>
            <Typography variant="body2" fontWeight={600}>{i + 1}. {q.text}</Typography>
            {q.why && open && (
              <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 0.5 }}>{q.why}</Typography>
            )}
            {open ? (
              <Box sx={{ mt: 0.5 }}>
                <QuestionInput q={q} value={answers[q.id]} disabled={disabled}
                  onChange={(v) => {
                    // Computed in the event handler, not inside a state updater: notifying the parent from an
                    // updater would setState on ChatPanel during ClarifyCard's render.
                    const next = { ...answers, [q.id]: v };
                    setAnswers(next);
                    onDraft?.(next); // lets a free-text reply in the chat input keep these selections
                  }}
                />
              </Box>
            ) : (
              <Typography variant="body2" color={shown[q.id] ? 'text.primary' : 'text.disabled'}>
                → {shown[q.id] || t('clarify.skipped')}
              </Typography>
            )}
          </Box>
        ))}
      </Stack>

      {open && (
        <>
          <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1.25 }}>
            {t('clarify.skipHint')}
          </Typography>
          <Stack direction="row" spacing={1} sx={{ mt: 0.75 }} flexWrap="wrap" useFlexGap>
            <Button size="small" variant="contained" endIcon={<SendIcon />} disabled={disabled}
              onClick={() => onSubmit?.(answers)}>
              {t('clarify.send')}
            </Button>
            <Button size="small" disabled={disabled} onClick={() => onSkip?.(answers)}>{t('clarify.skip')}</Button>
          </Stack>
        </>
      )}
      {msg.status === 'skipped' && (
        <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>{t('clarify.skippedAll')}</Typography>
      )}
    </Box>
  );
}
