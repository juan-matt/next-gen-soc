<div align="center">
  <img src="public/aisoc.svg" alt="AgenticSOC" width="240">
  <h1>AgenticSOC — Next-Gen SOC</h1>
  <p>A self-hosted, AI-assisted SOC operations platform for MSSP / MDR teams.</p>
</div>

AgenticSOC brings together the work a SOC usually spreads across spreadsheets, the SIEM, Jira and threat-intel tools:
detection engineering, ATT&CK coverage, log-source health, SOC metrics, threat intelligence and AI-assisted triage,
per client. The interface is in English and Indonesian.

## Features

- **Detection engineering**: rule library mapped to MITRE ATT&CK, provisioning per client, sync with Google SecOps,
  ATT&CK coverage matrix per client, and AI-written YARA-L / KQL rule drafts for coverage gaps (optionally starting from
  a published detections.ai rule).
- **Log-source health**: monitored assets and log types, log-absence alerts and ingestion SLA per tenant.
- **SOC metrics**: time to detect / acknowledge / notify / contain / close, SLA attainment, false-positive rate,
  noisiest rules and analyst workload, from Jira, Google SecOps or the REST API.
- **AI alert triage**: a Google SecOps SOAR playbook sends cases to AgenticSOC; the AI returns a verdict, activities,
  timeline, MITRE mapping, customer-ready Jira text and a report. The prompt is editable.
- **Threat intelligence**: news matched to each client's keywords, AI analysis and IOC extraction, threat hunting with
  UDM / KQL queries, threat modelling per client, public threat feeds (CISA KEV, botnet C2, malicious IPs,
  phishing / malware URLs) and an IP / domain / URL / CVE investigator.
- **AI Chat** and an **MCP server** (OAuth 2.1), so Claude, ChatGPT and other MCP clients can query AgenticSOC read-only
  with the user's own permissions.
- **Security**: role-based permissions, TOTP 2FA with recovery codes, an organisation 2FA policy, login lockout,
  audit log, and encrypted storage of integration keys.
- **Demo environment**: a separate database with realistic sample data for demos and training.

AI features work with any configured provider (Anthropic Claude, OpenAI, Azure OpenAI, Google Gemini, Ollama). AgenticSOC only reads from Google
SecOps and MISP; it never writes to them.

## Stack

Next.js 16 (App Router + API routes), React 19, MUI, Tailwind CSS, Prisma with MariaDB / MySQL, a Node.js scheduler
service (`demc-express`), a Python service for MITRE ATT&CK data (`demc-python`), and SearXNG for web search.

## Run with Docker

```bash
cp .env.example .env        # fill in the values; generate AUTH_KEY and ENCRYPT_KEY with: openssl rand -hex 32
docker compose up -d --build
```

The `init` service creates the database schema and seeds menus, permissions and the first admin
(`SEED_ADMIN_USERNAME` / `SEED_ADMIN_PASSWORD`).

`docker-compose.dokploy.yml` encrypts traffic inside the Docker network (database, express and python services)
with a private CA. Create the certificates once before the first start:

```bash
sh docker/tls/gen-internal-certs.sh   # writes docker/tls/certs (git-ignored, never commit it)
```

The compose files are written for a Traefik reverse proxy (Dokploy): the app is published at `https://DEMC_DOMAIN`
through the external `dokploy-network`. Without Traefik, remove that network and add `ports: ["3000:3000"]` to the
`web` service, then open `http://localhost:3000`. `docker-compose.dokploy.yml` also includes the optional demo container.

## Run locally

```bash
npm install
npm run prisma-push         # create the schema in the database from .env
npm run prisma-seed         # menus, permissions and the first admin
npm run dev                 # web app on http://localhost:3000
npm run dev-express         # scheduler, in a second terminal
```

## First steps after signing in

1. **Manage > Customer**: add a client.
2. **Admin > AI Provider**: add an AI model and make it the default; add a Google SecOps MCP connector per client.
3. **Admin > Integrations**: email, Jira, web search, AbuseIPDB, abuse.ch, detections.ai, MISP.
4. **Admin > User & Permission**: create users. `*.view` permissions show a menu, `*.manage` allow changes.
5. **Admin > Security**: turn on your own 2FA, then choose the 2FA policy.

The in-app **Guidance** page explains every menu.

## Security notes

- Never commit `.env`. Integration keys entered in the UI are encrypted at rest with AES-256-GCM (key derived from
  `ENCRYPT_KEY`) and never sent back to the browser. Keep a backup of `ENCRYPT_KEY` with the database backup.
- URLs that receive a credential (Jira, MISP, AI providers, MCP connectors) must use https; plain http is accepted only
  for internal hosts. The app sends HSTS and the usual security headers, and masks secrets in its logs.
- Admin > Audit Log records security events (for example who turned the MCP server on, which AI apps were approved,
  and every MCP request).
- Put the app behind HTTPS. If you use an access proxy (e.g. Cloudflare Access) and want the MCP server, allow
  `/mcp`, `/oauth/*` and `/.well-known/*` through it.
- Data a connected AI app reads is sent to that AI provider; only connect providers your organisation allows for client data.

## License

[MIT](LICENSE)
