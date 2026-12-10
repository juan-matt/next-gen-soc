'use client';

import BrandLogo from '@/components/shell/BrandLogo';
import { useShell } from '@/components/shell/ShellContext';
import useSession from '@/contexts/ContextSession';
import useMenu from '@/hooks/useMenu';
import { useI18n } from '@/i18n';
import { IMenu } from '@/interfaces/core';
import {
  AdminPanelSettingsOutlined,
  AppsOutlined,
  CircleOutlined,
  DevicesOutlined,
  ExpandMore,
  HomeOutlined,
  InsightsOutlined,
  Logout as LogoutIcon,
  MenuBookOutlined,
  MonitorHeartOutlined,
  Shield as SecurityIcon,
  ShieldOutlined,
  TrackChangesOutlined,
  TuneOutlined
} from '@mui/icons-material';
import {
  Avatar,
  Box,
  Collapse,
  Drawer,
  IconButton,
  Menu,
  MenuItem,
  Skeleton,
  Tooltip
} from '@mui/material';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ReactElement, useEffect, useState } from 'react';

export const SIDEBAR_WIDTH = 256;
export const SIDEBAR_RAIL = 72;

// Icons for the top-level menus (menus come from the database by name).
const ICONS: Record<string, typeof HomeOutlined> = {
  Home: HomeOutlined,
  'SOC Metrics': InsightsOutlined,
  Admin: AdminPanelSettingsOutlined,
  Manage: TuneOutlined,
  'Use Case': ShieldOutlined,
  'Log Health': MonitorHeartOutlined,
  'Threat Intel': TrackChangesOutlined,
  MDR: DevicesOutlined,
  Other: AppsOutlined,
  Guidance: MenuBookOutlined
};

export const isActivePath = (path: string | null | undefined, pathname: string | null): boolean => {
  if (!path || !pathname) return false;
  if (path === '/demc') return pathname === '/demc';
  return pathname === path || pathname.startsWith(`${path}/`);
};

const groupActive = (menu: IMenu, pathname: string | null): boolean =>
  isActivePath(menu.path, pathname) || !!menu.subMenu?.some((s) => isActivePath(s.path, pathname));

function MenuIcon(props: { name?: string }): ReactElement {
  const Icon = ICONS[props.name ?? ''] ?? CircleOutlined;
  return <Icon sx={{ fontSize: 20 }} />;
}

const itemSx = (active: boolean) => ({
  color: active ? 'primary.main' : 'text.secondary',
  backgroundColor: active ? 'action.selected' : 'transparent',
  fontWeight: active ? 600 : 500,
  '&:hover': { backgroundColor: active ? 'action.selected' : 'action.hover', color: active ? 'primary.main' : 'text.primary' }
});

// One top-level menu: a link, or a group that opens its sub-menus.
function SidebarGroup(props: { menu: IMenu; rail: boolean; onNavigate: () => void }): ReactElement {
  const { t } = useI18n();
  const pathname = usePathname();
  const active = groupActive(props.menu, pathname);
  const [open, setOpen] = useState(active);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const subs = props.menu.subMenu ?? [];
  const label = t(props.menu.name ?? '');

  useEffect((): void => {
    if (active) setOpen(true);
  }, [active]);

  if (!subs.length) {
    const link = (
      <Box
        component={Link}
        href={props.menu.path ?? '#'}
        onClick={props.onNavigate}
        aria-current={active ? 'page' : undefined}
        aria-label={props.rail ? label : undefined}
        className={`flex min-h-10 items-center gap-3 rounded-lg ${props.rail ? 'justify-center' : 'px-3'}`}
        sx={itemSx(active)}
      >
        <MenuIcon name={props.menu.name} />
        {props.rail ? null : <span className="truncate text-sm">{label}</span>}
      </Box>
    );
    return props.rail ? <Tooltip title={label} placement="right">{link}</Tooltip> : link;
  }

  if (props.rail) {
    return (
      <>
        <Tooltip title={label} placement="right">
          <Box
            component="button"
            type="button"
            aria-label={label}
            aria-haspopup="menu"
            onClick={(e): void => setAnchor(e.currentTarget)}
            className="flex min-h-10 w-full cursor-pointer items-center justify-center rounded-lg border-0"
            sx={itemSx(active)}
          >
            <MenuIcon name={props.menu.name} />
          </Box>
        </Tooltip>
        <Menu
          anchorEl={anchor}
          open={!!anchor}
          onClose={(): void => setAnchor(null)}
          anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        >
          <Box className="px-4 pt-1 pb-2 text-xs font-semibold tracking-wider uppercase" sx={{ color: 'text.secondary' }}>
            {label}
          </Box>
          {subs.map((sub) => (
            <MenuItem
              key={sub.id}
              component={Link}
              href={sub.path ?? '#'}
              selected={isActivePath(sub.path, pathname)}
              onClick={(): void => {
                setAnchor(null);
                props.onNavigate();
              }}
              sx={{ fontSize: 14, minWidth: 220 }}
            >
              {t(sub.name ?? '')}
            </MenuItem>
          ))}
        </Menu>
      </>
    );
  }

  return (
    <Box>
      <Box
        component="button"
        type="button"
        aria-expanded={open}
        onClick={(): void => setOpen(!open)}
        className="flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-lg border-0 px-3 text-left"
        sx={{ ...itemSx(false), color: active ? 'text.primary' : 'text.secondary', fontWeight: active ? 600 : 500 }}
      >
        <Box component="span" sx={{ display: 'flex', color: active ? 'primary.main' : 'inherit' }}>
          <MenuIcon name={props.menu.name} />
        </Box>
        <span className="flex-1 truncate text-sm">{label}</span>
        <ExpandMore sx={{ fontSize: 18, transition: 'transform .15s', transform: open ? 'rotate(180deg)' : 'none' }} />
      </Box>
      <Collapse in={open} unmountOnExit>
        <Box className="mt-0.5 mb-1 ml-[22px] flex flex-col gap-0.5 border-l pl-2.5" sx={{ borderColor: 'divider' }}>
          {subs.map((sub) => {
            const subActive = isActivePath(sub.path, pathname);
            return (
              <Box
                key={sub.id}
                component={Link}
                href={sub.path ?? '#'}
                onClick={props.onNavigate}
                aria-current={subActive ? 'page' : undefined}
                className="flex min-h-9 items-center rounded-md px-2.5 text-sm"
                sx={itemSx(subActive)}
              >
                <span className="truncate">{t(sub.name ?? '')}</span>
              </Box>
            );
          })}
        </Box>
      </Collapse>
    </Box>
  );
}

function SidebarContent(props: { rail: boolean; onNavigate: () => void }): ReactElement {
  const { menus = [], isLoading } = useMenu({ isFetch: true });
  const { session, handleLogout } = useSession();
  const { t } = useI18n();

  return (
    <Box className="flex h-full flex-col" sx={{ backgroundColor: 'background.paper' }}>
      <Box className={`flex h-16 shrink-0 items-center ${props.rail ? 'justify-center' : 'px-5'}`}>
        <Link href="/demc" aria-label="AgenticSOC home" onClick={props.onNavigate}>
          <BrandLogo size={props.rail ? 34 : 30} hideText={props.rail} />
        </Link>
      </Box>
      <Box component="nav" aria-label={t('Main menu')} className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-3 py-2">
        {isLoading
          ? Array.from({ length: 7 }).map((_, i) => (
              <Skeleton key={i} height={40} animation="wave" variant="rounded" sx={{ mb: 0.5 }} />
            ))
          : menus.map((menu) => (
              <SidebarGroup key={menu.id} menu={menu} rail={props.rail} onNavigate={props.onNavigate} />
            ))}
      </Box>
      <Box className="shrink-0 border-t p-3" sx={{ borderColor: 'divider' }}>
        <Box className={`flex items-center gap-2.5 ${props.rail ? 'flex-col' : ''}`}>
          <Avatar
            src={session?.image ?? undefined}
            alt={session?.name ?? ''}
            sx={{ width: 36, height: 36, bgcolor: 'action.selected', color: 'primary.main', fontWeight: 700, fontSize: 15 }}
          >
            {session?.name?.[0]?.toUpperCase() ?? '?'}
          </Avatar>
          {props.rail ? null : (
            <Box className="min-w-0 flex-1">
              <Box className="truncate text-sm font-semibold">{session?.name ?? ''}</Box>
              <Box className="truncate text-xs" sx={{ color: 'text.secondary' }}>
                {session?.email ?? ''}
              </Box>
            </Box>
          )}
          <Box className={`flex ${props.rail ? 'flex-col' : ''}`}>
            <Tooltip title={t('Account security (2FA)')}>
              <IconButton size="small" aria-label={t('Account security (2FA)')} component={Link} href="/demc/account/security" onClick={props.onNavigate}>
                <SecurityIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title={t('Logout')}>
              <IconButton size="small" aria-label={t('Logout')} onClick={handleLogout}>
                <LogoutIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Box>
        </Box>
      </Box>
    </Box>
  );
}

// Left navigation: fixed on desktop (full or icons only), a drawer on smaller screens.
export default function Sidebar(): ReactElement {
  const { collapsed, mobileOpen, setMobileOpen } = useShell();
  const width = collapsed ? SIDEBAR_RAIL : SIDEBAR_WIDTH;

  return (
    <>
      <Drawer
        open={mobileOpen}
        onClose={(): void => setMobileOpen(false)}
        sx={{ display: { lg: 'none' } }}
        slotProps={{ paper: { sx: { width: SIDEBAR_WIDTH, borderRight: 'none' } } }}
      >
        <SidebarContent rail={false} onNavigate={(): void => setMobileOpen(false)} />
      </Drawer>
      <Box
        component="aside"
        className="sticky top-0 h-screen shrink-0 border-r"
        sx={{ display: { xs: 'none', lg: 'block' }, width, borderColor: 'divider', transition: 'width .18s ease', zIndex: 30 }}
      >
        <SidebarContent rail={collapsed} onNavigate={(): void => undefined} />
      </Box>
    </>
  );
}
