'use client';

import { createContext, ReactElement, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const COLLAPSED_KEY = 'demc-sidebar-collapsed';

interface IShell {
  collapsed: boolean; // desktop: icons only
  toggleCollapsed: () => void;
  mobileOpen: boolean; // phone/tablet drawer
  setMobileOpen: (open: boolean) => void;
}

const ShellContext = createContext<IShell>({
  collapsed: false,
  toggleCollapsed: () => undefined,
  mobileOpen: false,
  setMobileOpen: () => undefined
});

export function ShellProvider(props: { children: ReactNode }): ReactElement {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect((): void => {
    setCollapsed(window.localStorage.getItem(COLLAPSED_KEY) === '1');
  }, []);
  const toggleCollapsed = useCallback((): void => {
    setCollapsed((value) => {
      window.localStorage.setItem(COLLAPSED_KEY, value ? '0' : '1');
      return !value;
    });
  }, []);
  const value = useMemo(
    () => ({ collapsed, toggleCollapsed, mobileOpen, setMobileOpen }),
    [collapsed, toggleCollapsed, mobileOpen]
  );
  return <ShellContext.Provider value={value}>{props.children}</ShellContext.Provider>;
}

export const useShell = (): IShell => useContext(ShellContext);
