import type {} from '@mui/x-data-grid/themeAugmentation';
import { ThemeOptions } from '@mui/material/styles';

// "Signal" look: teal accent on slate (light) and navy (dark).
// Keep colours here and in globals.scss; pages use theme tokens only.
export const FONT_BODY = 'var(--font-inter), Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
export const FONT_HEADING = 'var(--font-heading), "Space Grotesk", var(--font-inter), system-ui, sans-serif';
export const FONT_MONO = 'var(--font-jetbrains), "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

const heading = { fontFamily: FONT_HEADING, fontWeight: 600, letterSpacing: '-0.01em' };

export const baseTheme: ThemeOptions = {
  cssVariables: { colorSchemeSelector: 'class' },
  colorSchemes: {
    light: {
      palette: {
        primary: { main: '#0F766E', light: '#14B8A6', dark: '#115E59', contrastText: '#ffffff' },
        // secondary is the action colour across pages (Add, Save, AI); same teal family.
        secondary: { main: '#0F766E', light: '#14B8A6', dark: '#115E59', contrastText: '#ffffff' },
        error: { main: '#DC2626' },
        warning: { main: '#D97706', contrastText: '#ffffff' },
        success: { main: '#15803D' },
        info: { main: '#2563EB' },
        background: { default: '#F5F7FA', paper: '#FFFFFF' },
        text: { primary: '#0F172A', secondary: '#475569' },
        divider: '#E2E8F0',
        action: { hover: 'rgba(15,118,110,0.06)', selected: 'rgba(15,118,110,0.10)' }
      }
    },
    dark: {
      palette: {
        primary: { main: '#2DD4BF', light: '#5EEAD4', dark: '#14B8A6', contrastText: '#04201D' },
        secondary: { main: '#2DD4BF', light: '#5EEAD4', dark: '#14B8A6', contrastText: '#04201D' },
        error: { main: '#F87171' },
        warning: { main: '#FBBF24', contrastText: '#1A1205' },
        success: { main: '#4ADE80' },
        info: { main: '#60A5FA' },
        background: { default: '#0A0F16', paper: '#111923' },
        text: { primary: '#E6EDF3', secondary: '#9AA8B9' },
        divider: '#1F2A37',
        action: { hover: 'rgba(45,212,191,0.08)', selected: 'rgba(45,212,191,0.14)' }
      }
    }
  },
  shape: { borderRadius: 8 },
  typography: {
    fontFamily: FONT_BODY,
    h1: heading,
    h2: heading,
    h3: heading,
    h4: heading,
    h5: heading,
    h6: heading,
    button: { textTransform: 'none', fontWeight: 600 }
  },
  components: {
    MuiCssBaseline: { styleOverrides: { body: { fontFamily: FONT_BODY } } },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: { root: { borderRadius: 8, textTransform: 'none', fontWeight: 600 } }
    },
    MuiIconButton: { styleOverrides: { root: { borderRadius: 8 } } },
    MuiToggleButton: { styleOverrides: { root: { textTransform: 'none' } } },
    MuiTab: { styleOverrides: { root: { textTransform: 'none', fontWeight: 600 } } },
    MuiPaper: {
      styleOverrides: {
        root: { backgroundImage: 'none' },
        elevation1: { boxShadow: 'none', border: '1px solid var(--mui-palette-divider)' }
      }
    },
    MuiCard: {
      defaultProps: { variant: 'outlined' },
      styleOverrides: { root: { borderRadius: 12 } }
    },
    MuiAccordion: {
      styleOverrides: {
        root: {
          boxShadow: 'none',
          border: '1px solid var(--mui-palette-divider)',
          '&::before': { display: 'none' }
        }
      }
    },
    MuiChip: { styleOverrides: { root: { borderRadius: 6, fontWeight: 500 } } },
    MuiOutlinedInput: { styleOverrides: { root: { borderRadius: 8 } } },
    MuiDialog: { styleOverrides: { paper: { borderRadius: 14 } } },
    MuiMenu: { styleOverrides: { paper: { border: '1px solid var(--mui-palette-divider)' } } },
    MuiTooltip: { styleOverrides: { tooltip: { fontSize: 12 } } },
    MuiTableCell: {
      styleOverrides: {
        root: { borderColor: 'var(--mui-palette-divider)' },
        head: { fontWeight: 600, color: 'var(--mui-palette-text-secondary)' }
      }
    },
    MuiDataGrid: {
      styleOverrides: {
        root: {
          borderRadius: 12,
          borderColor: 'var(--mui-palette-divider)',
          backgroundColor: 'var(--mui-palette-background-paper)',
          '--DataGrid-t-color-border-base': 'var(--mui-palette-divider)',
          '--DataGrid-rowBorderColor': 'var(--mui-palette-divider)'
        },
        columnHeader: { color: 'var(--mui-palette-text-secondary)' },
        columnHeaderTitle: { fontWeight: 600 }
      }
    }
  }
};
