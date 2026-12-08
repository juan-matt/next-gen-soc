import { useI18n } from '@/i18n';
import { IMenu } from '@/interfaces/core';
import { KeyboardArrowDown as ArrowDownIcon } from '@mui/icons-material';
import { Box } from '@mui/material';
import Link from 'next/link';
import type { FocusEvent, KeyboardEvent, MouseEvent } from 'react';
import { useState } from 'react';

interface NavigationMenuItemProps {
  menu: IMenu;
}

export default function NavigationMenuItem(props: NavigationMenuItemProps) {
  const { t } = useI18n();
  const [isOpenDropdown, setIsOpenDropdown] = useState<boolean>(false);
  const handleOpenDropdown = () => setIsOpenDropdown(true);
  const handleCloseDropdown = () => setIsOpenDropdown(false);
  const handleToggleDropdown = () =>
    setIsOpenDropdown((isOpen: boolean): boolean => !isOpen);

  const handleBlurDropdown = (event: FocusEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      handleCloseDropdown();
    }
  };

  const handleKeyDownDropdown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') {
      handleCloseDropdown();
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      handleToggleDropdown();
    }
  };

  const handleClickSubMenu = (event: MouseEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('a')) {
      handleCloseDropdown();
    }
  };

  const classSubMenu =
    !props.menu.subMenu || props.menu.subMenu.length === 0
      ? 'rounded-md'
      : 'rounded-t-md';

  return (
    <Box
      className={`flex h-full items-center font-semibold ${classSubMenu}`}
      sx={{ backgroundColor: isOpenDropdown ? 'action.hover' : undefined }}
      onMouseEnter={handleOpenDropdown}
      onMouseLeave={handleCloseDropdown}
      onBlur={handleBlurDropdown}
    >
      <Box className="relative w-full">
        {props.menu.subMenu && props.menu.subMenu.length > 0 ? (
          <>
            <Box
              role="button"
              tabIndex={0}
              aria-haspopup="true"
              aria-expanded={isOpenDropdown}
              className="cursor-pointer px-3 py-2.5"
              sx={{ color: 'text.primary' }}
              onClick={handleOpenDropdown}
              onFocus={handleOpenDropdown}
              onKeyDown={handleKeyDownDropdown}
            >
              {t(props.menu.name ?? '')}
              <ArrowDownIcon fontSize="inherit" className="-mr-1 ml-0.5" />
            </Box>
            {isOpenDropdown && (
              <Box
                className="absolute z-20 w-52 rounded-tr-md rounded-b-md border p-2 shadow-xl"
                sx={{
                  backgroundColor: 'background.paper',
                  borderColor: 'divider'
                }}
                onClick={handleClickSubMenu}
              >
                {props.menu.subMenu.map((submenu) => (
                  <NavigationMenuItem key={submenu.id} menu={submenu} />
                ))}
              </Box>
            )}
          </>
        ) : (
          <Link href={props.menu.path!}>
            <Box
              className="cursor-pointer px-3 py-2.5"
              sx={{ color: 'text.primary' }}
            >
              {t(props.menu.name ?? '')}
            </Box>
          </Link>
        )}
      </Box>
    </Box>
  );
}
