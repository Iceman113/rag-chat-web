import { ToggleButton, ToggleButtonGroup } from '@mui/material';
import { useTranslation } from 'react-i18next';

const LANGS = ['hu', 'en'];

/** HU / EN language toggle in the app bar (two-segment toggle, not a menu). */
export default function LanguageSwitcher() {
  const { i18n } = useTranslation();
  const current = (i18n.language || 'hu').slice(0, 2);

  const change = (_e, code) => {
    if (code && code !== current) i18n.changeLanguage(code);
  };

  return (
    <ToggleButtonGroup
      exclusive
      size="small"
      value={current}
      onChange={change}
      aria-label="language"
      sx={{
        bgcolor: 'rgba(255,255,255,0.12)',
        borderRadius: 1,
        '& .MuiToggleButton-root': {
          color: 'rgba(255,255,255,0.85)',
          border: 'none',
          px: 1.25,
          py: 0.25,
          lineHeight: 1.6,
          fontWeight: 600,
          '&.Mui-selected': {
            color: 'primary.main',
            bgcolor: 'common.white',
            '&:hover': { bgcolor: 'common.white' },
          },
        },
      }}
    >
      {LANGS.map((code) => (
        <ToggleButton key={code} value={code}>{code.toUpperCase()}</ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
