import NavigationMenuItem from '@/components/navigation/NavigationMenuItem';
import useMenu from '@/hooks/useMenu';
import { Box, Skeleton } from '@mui/material';

export default function NavigationMenu() {
  const { menus = [], isLoading, isValidating } = useMenu({ isFetch: true });

  return isLoading || isValidating ? (
    <Box className="ml-3 flex space-x-2">
      <Skeleton width={70} height={30} animation="wave" variant="rounded" />
      <Skeleton width={100} height={30} animation="wave" variant="rounded" />
      <Skeleton width={90} height={30} animation="wave" variant="rounded" />
    </Box>
  ) : (
    <Box className="mr-2 flex flex-wrap items-center py-2 text-sm text-nowrap">
      {menus.map((menu) => (
        <NavigationMenuItem key={menu.id} menu={menu} />
      ))}
    </Box>
  );
}
