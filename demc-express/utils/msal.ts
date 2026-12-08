import { ConfidentialClientApplication } from '@azure/msal-node';
import 'dotenv/config';

// Created on first use, so the Express server (and its schedulers) can start
// without MS_* credentials. Only sending mail via Microsoft Graph (and the
// disabled Entra SSO login) needs them.
let instance: ConfidentialClientApplication | null = null;

export const getMsal = (): ConfidentialClientApplication => {
  if (!instance) {
    if (
      !process.env.MS_CLIENT_ID ||
      !process.env.MS_CLIENT_SECRET ||
      !process.env.MS_TENANT_ID
    ) {
      throw new Error(
        'Microsoft credentials (MS_CLIENT_ID, MS_CLIENT_SECRET, MS_TENANT_ID) are not configured.'
      );
    }
    instance = new ConfidentialClientApplication({
      auth: {
        authority: `https://login.microsoftonline.com/${process.env.MS_TENANT_ID}`,
        clientId: process.env.MS_CLIENT_ID,
        clientSecret: process.env.MS_CLIENT_SECRET
      }
    });
  }
  return instance;
};
