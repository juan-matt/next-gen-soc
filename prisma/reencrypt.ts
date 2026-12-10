import prisma from '@/utils/prisma';
import { decrypt, encrypt } from '@/utils/encryption';

// Moves secrets stored in the legacy CryptoJS format (v1) to AES-256-GCM (v2).
// Idempotent: only values in the v1 format are touched, and a value is only
// rewritten after its v2 form decrypts back to the same text. Prints counts,
// never values. Run by docker/init.sh on every deploy.

const LEGACY = /^VTJGc2RHVmtY/; // base64 of base64 "Salted__": the CryptoJS passphrase format

const convert = (value: string): string | null => {
  if (!LEGACY.test(value)) return null;
  const plain = decrypt(value);
  if (!plain) return null; // wrong key or damaged: leave it
  const next = encrypt(plain);
  return decrypt(next) === plain ? next : null;
};

type Row = Record<string, string | null>;
const columns: { table: string; id: string; column: string; read: () => Promise<Row[]>; write: (id: string, value: string) => Promise<unknown> }[] = [
  {
    table: 'chronicles',
    id: 'id',
    column: 'serviceAccount',
    read: () => prisma.chronicles.findMany({ select: { id: true, serviceAccount: true } }),
    write: (id, v) => prisma.chronicles.update({ where: { id }, data: { serviceAccount: v } })
  },
  {
    table: 'secops_mcp_connections',
    id: 'id',
    column: 'serviceAccount',
    read: () => prisma.secopsMcpConnections.findMany({ select: { id: true, serviceAccount: true } }),
    write: (id, v) => prisma.secopsMcpConnections.update({ where: { id }, data: { serviceAccount: v } })
  },
  {
    table: 'soar_instances',
    id: 'id',
    column: 'appKey',
    read: () => prisma.soarInstances.findMany({ select: { id: true, appKey: true } }),
    write: (id, v) => prisma.soarInstances.update({ where: { id }, data: { appKey: v } })
  },
  {
    table: 'ai_providers',
    id: 'id',
    column: 'apiKey',
    read: () => prisma.aiProviders.findMany({ select: { id: true, apiKey: true } }),
    write: (id, v) => prisma.aiProviders.update({ where: { id }, data: { apiKey: v } })
  },
  {
    table: 'mcp_connectors',
    id: 'id',
    column: 'authToken',
    read: () => prisma.mcpConnectors.findMany({ select: { id: true, authToken: true } }),
    write: (id, v) => prisma.mcpConnectors.update({ where: { id }, data: { authToken: v } })
  }
];

const walk = (value: unknown, counter: { n: number }): unknown => {
  if (typeof value === 'string') {
    const next = convert(value);
    if (next) counter.n++;
    return next ?? value;
  }
  if (Array.isArray(value)) return value.map((v) => walk(v, counter));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walk(v, counter)]));
  return value;
};

const main = async (): Promise<void> => {
  if (!process.env.ENCRYPT_KEY) {
    console.log('[reencrypt] ENCRYPT_KEY is not set: skipped.');
    return;
  }
  for (const c of columns) {
    let done = 0;
    for (const row of await c.read()) {
      const value = row[c.column];
      const next = value ? convert(value) : null;
      if (next && row[c.id]) {
        await c.write(row[c.id]!, next);
        done++;
      }
    }
    console.log(`[reencrypt] ${c.table}.${c.column}: ${done} value(s) moved to v2.`);
  }
  // TOTP secrets (two columns)
  let mfa = 0;
  for (const row of await prisma.userMfa.findMany({ select: { userId: true, secret: true, pendingSecret: true } })) {
    const secret = row.secret ? convert(row.secret) : null;
    const pending = row.pendingSecret ? convert(row.pendingSecret) : null;
    if (secret || pending) {
      await prisma.userMfa.update({ where: { userId: row.userId }, data: { ...(secret && { secret }), ...(pending && { pendingSecret: pending }) } });
      mfa++;
    }
  }
  console.log(`[reencrypt] user_mfa: ${mfa} row(s) moved to v2.`);
  // Secrets inside Admin > Integrations settings (JSON)
  let settings = 0;
  for (const row of await prisma.integrationSettings.findMany()) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(row.config);
    } catch {
      continue;
    }
    const counter = { n: 0 };
    const next = walk(parsed, counter);
    if (counter.n) {
      await prisma.integrationSettings.update({ where: { id: row.id }, data: { config: JSON.stringify(next) } });
      settings += counter.n;
    }
  }
  console.log(`[reencrypt] integration_settings: ${settings} secret(s) moved to v2.`);
};

main()
  .catch((error: unknown) => {
    console.error('[reencrypt] failed:', error instanceof Error ? error.message : error);
  })
  .finally(() => prisma.$disconnect().then(() => process.exit(0)));
