import HeaderClock from '@/components/header/HeaderClock';
import HeaderGreeting from '@/components/header/HeaderGreeting';
import HeaderSession from '@/components/header/HeaderSession';
import HeaderWeather from '@/components/header/HeaderWeather';
import useSession from '@/contexts/ContextSession';
import { Box, Container, Divider } from '@mui/material';
import Image from 'next/image';

export default function Header() {
  const { session } = useSession();

  return (
    <header>
      <Container maxWidth="xl" className="select-none">
        <Box className="flex min-h-24 items-center justify-between px-3 pb-2">
          <Box className="mt-2 flex min-w-[150px] items-center">
            <Box className="flex h-16 items-center">
              <Image
                src="/aisoc.svg"
                alt="AISOC Next Gen logo"
                width={129}
                height={48}
                priority
                unoptimized
              />
              <Box
                className="mr-2 ml-3 h-full w-[1px] border-l"
                sx={{ borderColor: 'divider' }}
              />
              <Image
                src="/demc.png"
                alt="DEMC logo"
                width={52}
                height={64}
                priority
              />
            </Box>
          </Box>
          <Box className="flex items-center gap-4">
            <Box className="mt-2.5 flex flex-col items-end justify-start">
              <Box className="flex min-h-7 items-center pr-0.5">
                <HeaderGreeting />
              </Box>
              <HeaderSession session={session?.name} />
              <Box className="flex items-center gap-1">
                <HeaderWeather />
                <HeaderClock />
              </Box>
            </Box>
            {session?.image ? (
              <Image
                src={session.image}
                alt="profile"
                width={56}
                height={56}
                className="rounded-full object-cover ring-2 ring-gray-300 ring-offset-2"
              />
            ) : (
              <Box
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-lg font-bold ring-2 ring-gray-300 ring-offset-2"
                sx={{
                  backgroundColor: 'primary.main',
                  color: 'primary.contrastText'
                }}
              >
                {session?.name?.[0]?.toUpperCase() ?? '?'}
              </Box>
            )}
          </Box>
        </Box>
      </Container>
      <Divider />
    </header>
  );
}
