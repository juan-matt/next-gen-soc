import { Inter, JetBrains_Mono, Space_Grotesk } from 'next/font/google';

// Self-hosted at build time by next/font (no request to Google from the browser).
export const fontInter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
export const fontHeading = Space_Grotesk({ subsets: ['latin'], variable: '--font-heading', display: 'swap' });
export const fontMono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-jetbrains', display: 'swap' });

export const fontVariables = `${fontInter.variable} ${fontHeading.variable} ${fontMono.variable}`;
