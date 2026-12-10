import { readFileSync } from 'node:fs';

// TLS for the database connection inside the Docker network. Set
// DATABASE_SSL_CA to the internal CA file (docker/tls/certs/ca.crt, mounted at
// /tls/ca.crt): the connection is then encrypted and the server certificate is
// checked against that CA and the host name. Without it: plain TCP (local dev).
let cached: { ca: string; rejectUnauthorized: true } | null | undefined;
export const dbSsl = (): { ca: string; rejectUnauthorized: true } | undefined => {
  if (cached === undefined) {
    const file = process.env.DATABASE_SSL_CA;
    cached = file ? { ca: readFileSync(file, 'utf8'), rejectUnauthorized: true } : null;
  }
  return cached ?? undefined;
};
