'use client';

import AiChatFloating from '@/components/ai-chat/AiChatFloating';
import DemoBanner from '@/components/demo/DemoBanner';
import Footer from '@/components/footer/Footer';
import MfaPolicyBanner from '@/components/security/MfaPolicyBanner';
import { ShellProvider } from '@/components/shell/ShellContext';
import Sidebar from '@/components/shell/Sidebar';
import TopBar from '@/components/shell/TopBar';
import { Box } from '@mui/material';
import { ReactElement, ReactNode } from 'react';

// App shell: sidebar on the left, top bar, page, footer.
export default function HomeLayout({
  children
}: Readonly<{ children: ReactNode }>): ReactElement {
  return (
    <ShellProvider>
      <DemoBanner />
      <Box className="flex min-h-screen">
        <Sidebar />
        <Box className="flex min-w-0 flex-1 flex-col">
          <TopBar />
          <MfaPolicyBanner />
          <Box component="main" className="mx-auto w-full max-w-[1600px] flex-1 px-3 py-5 sm:px-6">
            {children}
          </Box>
          <Footer />
        </Box>
      </Box>
      <AiChatFloating />
    </ShellProvider>
  );
}
