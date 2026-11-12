import { useMemo, useState } from 'react';
import {
  Drawer, Box, Toolbar, Typography, List, ListItemButton, ListItemText,
  IconButton, Button, Stack, Tooltip, TextField, InputAdornment,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import SearchIcon from '@mui/icons-material/Search';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import { useTranslation } from 'react-i18next';

const DRAWER_WIDTH = 300;

// Bucket a thread by recency into ChatGPT-style groups.
function bucketOf(ts) {
  const t = ts ? new Date(ts).getTime() : 0;
  if (!t || Number.isNaN(t)) return 'older';
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = 86400000;
  if (t >= startOfToday) return 'today';
  if (t >= startOfToday - day) return 'yesterday';
  if (t >= startOfToday - 7 * day) return 'prev7';
  if (t >= startOfToday - 30 * day) return 'prev30';
  return 'older';
}

const GROUP_ORDER = ['today', 'yesterday', 'prev7', 'prev30', 'older'];
const GROUP_KEY = {
  today: 'history.groupToday',
  yesterday: 'history.groupYesterday',
  prev7: 'history.groupPrev7',
  prev30: 'history.groupPrev30',
  older: 'history.groupOlder',
};

/**
 * Left slide-out conversation list, ChatGPT-style: a prominent "New" button, a search box, and
 * threads grouped by recency (Today / Yesterday / Previous 7 days / …). Rows have a rounded hover
 * state, the active one is highlighted, and the delete action reveals on hover.
 */
export default function HistoryDrawer({ open, onClose, threads = [], activeThreadId, onSelect, onNew, onDelete }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const label = (th) => th.name || (th.thread_id === 'default' ? 'default' : t('history.untitled'));
    const filtered = threads
      .filter((th) => !q || label(th).toLowerCase().includes(q))
      .slice()
      .sort((a, b) => new Date(b.last_message_at || b.created_at || 0) - new Date(a.last_message_at || a.created_at || 0));
    const by = {};
    for (const th of filtered) {
      const b = bucketOf(th.last_message_at || th.created_at);
      (by[b] = by[b] || []).push(th);
    }
    return GROUP_ORDER.filter((g) => by[g]?.length).map((g) => ({ group: g, items: by[g] }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threads, query, t]);

  const hasThreads = threads.length > 0;
  const hasResults = groups.length > 0;

  return (
    <Drawer
      anchor="left"
      open={open}
      onClose={onClose}
      PaperProps={{ sx: { width: DRAWER_WIDTH, bgcolor: 'var(--lx-surface-container)', borderRight: '1px solid', borderColor: 'divider' } }}
    >
      <Toolbar variant="dense" /> {/* spacer under the fixed app bar */}

      <Box sx={{ p: 1.5, pb: 1 }}>
        <Button
          fullWidth
          variant="outlined"
          startIcon={<AddIcon />}
          onClick={onNew}
          sx={{ justifyContent: 'flex-start', bgcolor: 'var(--lx-surface)', borderColor: 'divider' }}
        >
          {t('history.newChat')}
        </Button>
        {hasThreads && (
          <TextField
            fullWidth
            size="small"
            placeholder={t('history.search')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            sx={{ mt: 1, bgcolor: 'var(--lx-surface)' }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" sx={{ color: 'text.secondary' }} />
                </InputAdornment>
              ),
            }}
          />
        )}
      </Box>

      <Box sx={{ flex: 1, overflowY: 'auto', px: 1, pb: 2 }}>
        {!hasThreads && (
          <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
            {t('history.empty')}
          </Typography>
        )}
        {hasThreads && !hasResults && (
          <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
            {t('history.noResults')}
          </Typography>
        )}

        {groups.map(({ group, items }) => (
          <Box key={group} sx={{ mt: 1 }}>
            <Typography
              variant="caption"
              sx={{ px: 1.5, py: 0.5, display: 'block', color: 'text.secondary', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.4, fontSize: '0.7rem' }}
            >
              {t(GROUP_KEY[group])}
            </Typography>
            <List dense disablePadding>
              {items.map((th) => {
                const id = th.thread_id;
                const label = th.name || (id === 'default' ? 'default' : t('history.untitled'));
                const active = id === activeThreadId;
                return (
                  <ListItemButton
                    key={id}
                    selected={active}
                    onClick={() => onSelect?.(id)}
                    sx={{
                      borderRadius: 1.5,
                      mx: 0.5,
                      my: 0.25,
                      pr: 5,
                      '&.Mui-selected': { bgcolor: 'var(--lx-surface-container-highest)' },
                      '&.Mui-selected:hover': { bgcolor: 'var(--lx-surface-container-highest)' },
                      '&:hover .lx-del': { opacity: 1 },
                    }}
                  >
                    <ListItemText
                      primary={label}
                      primaryTypographyProps={{ variant: 'body2', noWrap: true, title: label }}
                    />
                    <Tooltip arrow title={t('history.delete')}>
                      <IconButton
                        className="lx-del"
                        edge="end"
                        size="small"
                        onClick={(e) => { e.stopPropagation(); onDelete?.(id); }}
                        sx={{ position: 'absolute', right: 6, opacity: active ? 0.7 : 0, transition: 'opacity 0.15s' }}
                      >
                        <DeleteOutlineIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </ListItemButton>
                );
              })}
            </List>
          </Box>
        ))}
      </Box>
    </Drawer>
  );
}
