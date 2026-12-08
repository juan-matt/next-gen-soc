import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // pdfmake reads its font files from disk, so it must not be bundled.
  serverExternalPackages: ['pdfmake'],
  // AgenticSOC as an MCP server: short public URLs for AI clients (app/utils/mcp-server.ts).
  rewrites: async () => [
    { source: '/mcp', destination: '/api/mcp-public/mcp' },
    { source: '/oauth/:path*', destination: '/api/mcp-public/oauth/:path*' },
    { source: '/.well-known/:path*', destination: '/api/mcp-public/well-known/:path*' }
  ],
  redirects: async () => [
    {
      source: '/',
      destination: '/demc',
      permanent: false
    }
  ]
  // distDir: 'build'
};

export default nextConfig;
