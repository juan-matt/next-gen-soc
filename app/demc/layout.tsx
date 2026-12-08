'use client';

import AiChatFloating from '@/components/ai-chat/AiChatFloating';
import DemoBanner from '@/components/demo/DemoBanner';
import Footer from '@/components/footer/Footer';
import Header from '@/components/header/Header';
import Navigation from '@/components/navigation/Navigation';
import MfaPolicyBanner from '@/components/security/MfaPolicyBanner';
import { Box, Container } from '@mui/material';
import { ReactElement, ReactNode } from 'react';

export default function HomeLayout({
  children
}: Readonly<{ children: ReactNode }>): ReactElement {
  return (
    <Box>
      <DemoBanner />
      <Header />
      <Navigation />
      <MfaPolicyBanner />
      <Container maxWidth="xl">
        <Box className="px-3 py-2">{children}</Box>
      </Container>
      <Footer />
      <AiChatFloating />
    </Box>
  );
}
