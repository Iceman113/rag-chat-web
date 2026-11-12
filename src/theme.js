import { createTheme } from '@mui/material/styles';

// LexThemis UI design language (lexthemis-ui-design skill): restrained desaturated-blue-on-
// Bootstrap-grey palette, one control height, dense type scale, two shadows only, card grammar.
// Applied to rag-chat-web so the chat surface reads as an official tool and matches the external
// dialogue API built with the same skill.

const RESTING = '0 0.125rem 0.25rem rgb(0 0 0 / 7.5%)'; // --lx-shadow (a card at rest)
const RAISED = '0 0.5rem 1rem rgb(0 0 0 / 8%)'; // --lx-shadow-raised (menu / dialog)

// Two shadows only: light elevations rest, higher ones (menus, dialogs) float. No third weight.
const shadows = Array.from({ length: 25 }, (_, i) => (i === 0 ? 'none' : i <= 4 ? RESTING : RAISED));

const theme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: '#215d9c',
      light: '#e2ecf6', // primary-container
      dark: '#14395f', // on-primary-container
      contrastText: '#ffffff',
    },
    secondary: { main: '#14395f', contrastText: '#ffffff' },
    success: { main: '#198754' },
    error: { main: '#b02a37' },
    warning: { main: '#997404' },
    info: { main: '#215d9c' },
    background: { default: '#f8f9fa', paper: '#ffffff' },
    text: { primary: '#212529', secondary: '#6c757d' },
    divider: '#dee2e6',
  },
  shape: { borderRadius: 8 }, // --lx-radius 0.5rem
  shadows,
  typography: {
    fontFamily:
      "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, 'Noto Sans', sans-serif",
    fontSize: 15, // --lx-text-base 0.9375rem — below the browser default; these screens are dense
    h6: { fontWeight: 600, fontSize: '1.125rem' }, // --lx-text-heading / weight-strong
    subtitle1: { fontWeight: 600 },
    subtitle2: { fontWeight: 600 },
    button: { fontWeight: 500, letterSpacing: 0, textTransform: 'none' }, // controls, not suggestions
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        ':root': { colorScheme: 'light' },
        body: { backgroundColor: '#f8f9fa', color: '#212529' },
      },
    },
    MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } },
    MuiAppBar: {
      styleOverrides: { root: { backgroundImage: 'none', boxShadow: 'none' } },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: { root: { minHeight: '2.5rem', borderRadius: 8 } }, // one control height
    },
    MuiTextField: { defaultProps: { size: 'small' } },
    MuiOutlinedInput: {
      styleOverrides: {
        root: { borderRadius: 8 },
        input: { paddingTop: '0.5rem', paddingBottom: '0.5rem' },
      },
    },
    MuiChip: { styleOverrides: { root: { borderRadius: 6 } } },
    MuiTooltip: {
      styleOverrides: {
        tooltip: { backgroundColor: '#212529', fontSize: '0.75rem' },
      },
    },
  },
});

export default theme;
