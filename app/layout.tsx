'use client';

import { SessionProvider } from '@/contexts/ContextSession';
import { LanguageProvider, useI18n } from '@/i18n';
import { EAuthenticationError } from '@/enums/template-error-enum';
import '@/globals.scss';
import useLoading from '@/hooks/useLoading';
import { AppProgressProvider as ProgressProvider } from '@bprogress/next';
import { AppRouterCacheProvider } from '@mui/material-nextjs/v16-appRouter';
import { enUS as coreEn, idID as coreId } from '@mui/material/locale';
import InitColorSchemeScript from '@mui/material/InitColorSchemeScript';
import { createTheme, ThemeOptions, ThemeProvider, useColorScheme } from '@mui/material/styles';
import { enUS as gridEn, idID as gridId } from '@mui/x-data-grid/locales';
import { ReadonlyURLSearchParams, useSearchParams } from 'next/navigation';
import { ReactElement, ReactNode, Suspense, useEffect, useMemo } from 'react';
import { ToastContainer } from 'react-toastify';
import { SWRConfig } from 'swr';

// Light and dark colour schemes. The chosen mode (light, dark or system) is
// kept in localStorage by MUI and set as a class on <html>, which Tailwind's
// `dark:` variant also follows (see globals.scss).
const baseTheme: ThemeOptions = {
  cssVariables: { colorSchemeSelector: 'class' },
  colorSchemes: {
    light: {
      palette: {
        primary: { main: '#6c1d45', contrastText: '#ffffff' },
        secondary: { main: '#de7c00', contrastText: '#ffffff' },
        text: { primary: '#373737', secondary: '#373737' }
      }
    },
    dark: {
      palette: {
        primary: { main: '#c4588a', contrastText: '#ffffff' },
        secondary: { main: '#f0922a', contrastText: '#1a1205' },
        background: { default: '#0f1218', paper: '#171b23' },
        text: { primary: '#e6e7eb', secondary: '#a8adb8' },
        divider: 'rgba(255,255,255,0.12)'
      }
    }
  },
  components: {
    MuiButton: {
      defaultProps: {
        disableElevation: true
      }
    },
    MuiAccordion: {
      styleOverrides: {
        root: {
          boxShadow: 'none'
        }
      }
    }
  }
};

// MUI and DataGrid built-in texts follow the chosen language.
function LocalizedTheme(props: { children: ReactNode }): ReactElement {
  const { lang } = useI18n();
  const theme = useMemo(
    () =>
      createTheme(
        baseTheme,
        lang === 'id' ? coreId : coreEn,
        lang === 'id' ? gridId : gridEn,
        // Fix a typo in the DataGrid Indonesian locale.
        lang === 'id'
          ? { components: { MuiDataGrid: { defaultProps: { localeText: { noRowsLabel: 'Tidak ada data' } } } } }
          : {}
      ),
    [lang]
  );
  return (
    <ThemeProvider theme={theme} defaultMode="light" disableTransitionOnChange>
      {props.children}
    </ThemeProvider>
  );
}

function ThemedToasts(): ReactElement {
  const { colorScheme } = useColorScheme();
  return <ToastContainer stacked position="bottom-right" theme={colorScheme === 'dark' ? 'dark' : 'colored'} />;
}

const RootLayoutSuspense = (): null => {
  const { onError } = useLoading();
  const searchParams: ReadonlyURLSearchParams | null = useSearchParams();

  useEffect((): void => {
    const error = searchParams?.get('error') as
      keyof typeof EAuthenticationError | null;
    if (error) {
      onError(
        EAuthenticationError[error] ?? EAuthenticationError['fallback'],
        false
      );
    }
  }, []);

  return null;
};

export default function RootLayout({
  children
}: Readonly<{ children: ReactNode }>): ReactElement {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased">
        <InitColorSchemeScript attribute="class" defaultMode="light" />
        <AppRouterCacheProvider>
          <SWRConfig value={{ revalidateOnFocus: false }}>
            <LanguageProvider>
            <LocalizedTheme>
              <ProgressProvider
                shallowRouting
                height="4px"
                color="#bbbbbb"
                options={{ showSpinner: false }}
              >
                <Suspense fallback={null}>
                  <RootLayoutSuspense />
                </Suspense>
                <SessionProvider>{children}</SessionProvider>
                <ThemedToasts />
              </ProgressProvider>
            </LocalizedTheme>
            </LanguageProvider>
          </SWRConfig>
        </AppRouterCacheProvider>
      </body>
    </html>
  );
}
