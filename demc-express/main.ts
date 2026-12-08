import '%/app-env';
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

app.listen(3002);
