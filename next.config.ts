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
  // Security headers on every response. HSTS: browsers only use https for this
  // site (and its subdomains) for a year after the first visit.
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' }
      ]
    }
  ],
  redirects: async () => [
    {
      source: '/',
      destination: '/demc',
      permanent: false
    },
    // Other > AbuseIPDB was renamed IOC Check
    {
      source: '/demc/other/abuseipdb',
      destination: '/demc/other/ioc-check',
      permanent: true
    }
  ]
  // distDir: 'build'
};

export default nextConfig;
