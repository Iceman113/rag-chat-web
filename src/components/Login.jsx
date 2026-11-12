import { useState } from 'react';
import { Box, Paper, TextField, Button, Typography, Alert, Stack, Avatar } from '@mui/material';
import HubIcon from '@mui/icons-material/Hub';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthContext.jsx';

export default function Login() {
  const { t } = useTranslation();
  const { login } = useAuth();
  // Dev convenience: pre-fill from env (VITE_DEV_USERNAME/PASSWORD). Empty in prod.
  const devUser = import.meta.env.VITE_DEV_USERNAME || '';
  const devPass = import.meta.env.VITE_DEV_PASSWORD || '';
  const [username, setUsername] = useState(devUser);
  const [password, setPassword] = useState(devPass);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(username.trim(), password);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box sx={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: 'background.default' }}>
      <Paper
        elevation={0}
        sx={{ p: 4, width: 360, borderRadius: 3, border: '1px solid', borderColor: 'divider', boxShadow: '0 4px 24px rgba(15,23,42,0.08)' }}
        component="form"
        onSubmit={submit}
      >
        <Stack alignItems="center" spacing={1} sx={{ mb: 2 }}>
          <Avatar sx={{ bgcolor: 'primary.main', width: 48, height: 48 }}><HubIcon /></Avatar>
          <Typography variant="h6">{t('appTitle')}</Typography>
        </Stack>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField label={t('login.username')} size="small" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus fullWidth />
          <TextField label={t('login.password')} type="password" size="small" value={password} onChange={(e) => setPassword(e.target.value)} fullWidth />
          <Button type="submit" variant="contained" disabled={busy || !username || !password}>
            {busy ? t('login.signingIn') : t('login.signIn')}
          </Button>
          {devUser && devPass && (
            <Typography variant="caption" color="text.secondary">{t('login.devPrefilled')}</Typography>
          )}
        </Stack>
      </Paper>
    </Box>
  );
}
