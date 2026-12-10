import '%/app-env';
import https from 'node:https';
import { readFileSync } from 'node:fs';
import { installLogRedaction } from '@/utils/log-redact';
import { handleAssetTestQuery } from '%/controllers/asset';
// [SSO Microsoft Entra] disabled — login is handled by Next.js /api/auth/login.
// Uncomment this import and the routeAuth block below to re-enable SSO.
// import { handleLogin, handleRedirect } from '%/controllers/auth';
import {
  handleDeployPendingRule,
  handleVerifyRule
} from '%/controllers/detection-engineering';
import { handleSyncTicketRecords } from '%/controllers/ticket-checking';
import { runDeployPendingRules } from '%/scheduler/detection-engineering';
import { runCheckLogAbsence } from '%/scheduler/log-absence';
import { runCheckLogAbsenceUnmonitored } from '%/scheduler/log-absence-unmonitored';
import { runSecretKeyExpiryReminder } from '%/scheduler/secret-key';
import {
  runCheckSOARIntegrationUpdate,
  runCheckSOARPowerUpUpdate
} from '%/scheduler/soar';
import {
  runDeleteCompletedTicketRecords,
  runSyncOpenTicketRecords,
  runSyncTicketRecords
} from '%/scheduler/ticket-checking';
import express, { Router } from 'express';

// Keep API keys and tokens out of the logs (HTTP client errors carry request headers).
installLogRedaction();

runCheckSOARIntegrationUpdate();
runCheckSOARPowerUpUpdate();
runSecretKeyExpiryReminder();
runCheckLogAbsence();
runCheckLogAbsenceUnmonitored();
runDeployPendingRules();
runSyncTicketRecords();
runSyncOpenTicketRecords();
runDeleteCompletedTicketRecords();

const app = express();
app.use(express.json());

// const routeAuth = Router();
// routeAuth.get('/login', handleLogin);
// routeAuth.get('/redirect', handleRedirect);
// app.use('/api/auth', routeAuth);

const routeAsset = Router();
routeAsset.post('/test-query', handleAssetTestQuery);
app.use('/api/asset', routeAsset);

const routeDetectionEngineering = Router();
routeDetectionEngineering.put('/deploy-rule', handleDeployPendingRule);
routeDetectionEngineering.post('/verify-rule', handleVerifyRule);
app.use('/api/detection-engineering', routeDetectionEngineering);

const routeTicketChecking = Router();
routeTicketChecking.post('/sync', handleSyncTicketRecords);
app.use('/api/ticket-checking', routeTicketChecking);

// TLS inside the Docker network when the service certificate is mounted
// (docker/tls/gen-internal-certs.sh); callers trust the internal CA via
// NODE_EXTRA_CA_CERTS. Without it: plain HTTP (local dev).
if (process.env.INTERNAL_TLS_CERT && process.env.INTERNAL_TLS_KEY) {
  https
    .createServer({ cert: readFileSync(process.env.INTERNAL_TLS_CERT), key: readFileSync(process.env.INTERNAL_TLS_KEY), minVersion: 'TLSv1.2' }, app)
    .listen(3002);
  console.log('[express] Listening on 3002 (TLS).');
} else {
  app.listen(3002);
}
