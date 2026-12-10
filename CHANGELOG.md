# Changelog

## v0.2.1

### Security
- A saved API key, token or AppKey is kept only while its URL stays the same (SOAR, SentinelOne, Cortex XDR, AI providers,
  MCP connectors, web search): changing the URL requires entering the secret again, so an edit cannot send a stored
  secret to another host.

## v0.2.0

### Security
- **Encryption at rest:** stored secrets (service accounts, API keys, tokens, 2FA secrets) now use AES-256-GCM.
  Existing values are converted automatically on deploy.
- **Encryption in transit:**
  - TLS inside the Docker network: database connections are TLS-only, and the express and python services serve
    HTTPS with a private CA (`docker/tls/gen-internal-certs.sh`).
  - Credential-bearing URLs must use https.
  - SMTP refuses to send a password without TLS.
  - HSTS and security headers are added.
- **MCP server audit trail:** records who turned the server on or off, which AI apps were approved, tokens issued
  and revoked, and every MCP request, with IP. Visible in Admin > MCP Server and Admin > Audit Log.
- **Logs:** API keys and tokens are masked in logs.

### Other updates
- AI triage: Manual / Automatic run mode.
- MDR:
  - SentinelOne and Cortex XDR settings moved to Admin > Integrations.
  - New MDR Alerts, Agent Health and Coverage pages.
  - MDR Customer now picks a configured console.
- IOC Check (renamed from AbuseIPDB), All Tickets, and Ticket Checking from SOAR Connections.
- Log Health, Detection Validation, threat model versions, and a refreshed UI.
- Smaller fixes and text updates.

## v0.1.0
- First public release.
