import { useState, useEffect, useCallback } from 'react';
import {
  Box, Paper, Alert, Stack, useMediaQuery, AppBar, Toolbar, Typography,
  CircularProgress, Avatar, IconButton, Menu, MenuItem, Tooltip,
} from '@mui/material';
import HubIcon from '@mui/icons-material/Hub';
import MenuIcon from '@mui/icons-material/Menu';
import LogoutIcon from '@mui/icons-material/Logout';
import PsychologyIcon from '@mui/icons-material/Psychology';
import ScienceIcon from '@mui/icons-material/Science';
import { useTranslation } from 'react-i18next';

import ChatPanel from './components/ChatPanel.jsx';
import RightPanel from './components/RightPanel.jsx';
import Login from './components/Login.jsx';
import LanguageSwitcher from './components/LanguageSwitcher.jsx';
import HistoryDrawer from './components/HistoryDrawer.jsx';
import ModelDialog from './components/ModelDialog.jsx';
import LabTimelineDrawer from './components/LabTimelineDrawer.jsx';
import { LAB_ENABLED } from './api/labApi.js';
import { useAuth } from './auth/AuthContext.jsx';
import { getChatToken, getAdminToken, DEFAULT_THREAD_ID } from './api/config.js';
import { getThreads, clearChatHistory } from './api/chatApi.js';

const newThreadId = () =>
  (globalThis.crypto?.randomUUID?.() || `t-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

export default function App() {
  const { t } = useTranslation();
  const { initializing, isAuthenticated, user, logout } = useAuth();
  const [selection, setSelection] = useState(null);
  const [anchorEl, setAnchorEl] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [modelOpen, setModelOpen] = useState(false);
  const [labOpen, setLabOpen] = useState(false);
  const [labVersion, setLabVersion] = useState(0);
  const [threadId, setThreadId] = useState(DEFAULT_THREAD_ID);
  const [threads, setThreads] = useState([]);
  const isNarrow = useMediaQuery('(max-width:900px)');

  const loadThreads = useCallback(() => {
    if (!isAuthenticated) return;
    getThreads().then(setThreads).catch(() => setThreads([]));
  }, [isAuthenticated]);

  useEffect(() => {
    loadThreads();
  }, [loadThreads]);

  if (initializing) {
    return (
      <Box sx={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <CircularProgress />
      </Box>
    );
  }
  if (!isAuthenticated) return <Login />;

  const warnings = [];
  if (!getChatToken()) warnings.push(t('config.missingChatToken'));
  if (!getAdminToken()) warnings.push(t('config.missingAdminToken'));

  const initials = (user?.name || user?.username || '?')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const selectThread = (id) => {
    setThreadId(id);
    setSelection(null);
    setDrawerOpen(false);
  };
  const startNewChat = () => {
    setThreadId(newThreadId());
    setSelection(null);
    setDrawerOpen(false);
  };
  const deleteThread = async (id) => {
    await clearChatHistory(id);
    if (id === threadId) setThreadId(newThreadId());
    loadThreads();
  };

  // LexThemis card grammar: one shape everywhere — 1px border, --lx-radius, --lx-shadow (resting).
  const panelSx = {
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    borderRadius: 'var(--lx-radius)',
    boxShadow: 'var(--lx-shadow)',
    border: '1px solid',
    borderColor: 'divider',
  };

  return (
    <Box sx={{ height: '100vh', display: 'flex', flexDirection: 'column', bgcolor: 'background.default' }}>
      <AppBar position="static" color="primary" elevation={0}>
        <Toolbar variant="dense" sx={{ gap: 1.5 }}>
          <Tooltip title={t('history.title')}>
            <IconButton color="inherit" edge="start" onClick={() => { loadThreads(); setDrawerOpen(true); }}>
              <MenuIcon />
            </IconButton>
          </Tooltip>
          <HubIcon />
          <Typography variant="h6" sx={{ flexGrow: 1 }}>{t('appTitle')}</Typography>
          {LAB_ENABLED && (
            <Tooltip title={t('lab.title')}>
              <IconButton color="inherit" onClick={() => setLabOpen(true)}>
                <ScienceIcon />
              </IconButton>
            </Tooltip>
          )}
          <Tooltip title={t('model.title')}>
            <IconButton color="inherit" onClick={() => setModelOpen(true)}>
              <PsychologyIcon />
            </IconButton>
          </Tooltip>
          <LanguageSwitcher />
          <Tooltip title={user?.name || user?.username || ''}>
            <IconButton onClick={(e) => setAnchorEl(e.currentTarget)} sx={{ ml: 0.5 }}>
              <Avatar sx={{ width: 32, height: 32, bgcolor: 'secondary.main', fontSize: 14 }}>{initials}</Avatar>
            </IconButton>
          </Tooltip>
          <Menu anchorEl={anchorEl} open={Boolean(anchorEl)} onClose={() => setAnchorEl(null)}>
            {(user?.name || user?.username) && <MenuItem disabled>{user?.name || user?.username}</MenuItem>}
            <MenuItem onClick={() => { setAnchorEl(null); logout(); }}>
              <LogoutIcon fontSize="small" style={{ marginRight: 8 }} />
              {t('header.logout')}
            </MenuItem>
          </Menu>
        </Toolbar>
      </AppBar>

      <HistoryDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        threads={threads}
        activeThreadId={threadId}
        onSelect={selectThread}
        onNew={startNewChat}
        onDelete={deleteThread}
      />

      <ModelDialog open={modelOpen} onClose={() => setModelOpen(false)} />
      {LAB_ENABLED && <LabTimelineDrawer open={labOpen} onClose={() => setLabOpen(false)} version={labVersion} />}

      {warnings.length > 0 && (
        <Stack sx={{ px: 1.5, pt: 1 }} spacing={0.5}>
          {warnings.map((w, i) => (
            <Alert key={i} severity="warning" variant="outlined" sx={{ py: 0 }}>{w}</Alert>
          ))}
        </Stack>
      )}

      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: isNarrow ? 'column' : 'row',
          gap: 1.5,
          p: 1.5,
        }}
      >
        <Paper elevation={0} sx={{ ...panelSx, flex: isNarrow ? '1 1 50%' : '0 0 42%' }}>
          <ChatPanel
            threadId={threadId}
            onSelectSource={setSelection}
            selectedKey={selection?.key}
            onThreadActivity={loadThreads}
            onOpenLab={() => setLabOpen(true)}
            onLabSaved={() => setLabVersion((v) => v + 1)}
          />
        </Paper>
        <Paper elevation={0} sx={{ ...panelSx, flex: 1 }}>
          <RightPanel selection={selection} onOpenDoc={setSelection} />
        </Paper>
      </Box>
    </Box>
  );
}
