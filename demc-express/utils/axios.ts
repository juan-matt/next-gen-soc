import { IChronicle } from '%/interfaces/core';
import { decrypt } from '%/utils/encryption';
import axios, { AxiosInstance } from 'axios';
import { AnyAuthClient, GoogleAuth } from 'google-auth-library';

export const axiosMicrosoftGraph = axios.create({
  baseURL: 'https://graph.microsoft.com/'
});

export const axiosMailtrap = axios.create({
  baseURL: 'https://mailtrap.io/api/'
});

// A clear message when the saved key is not the JSON key file (for example
// only the "-----BEGIN PRIVATE KEY-----" part was pasted).
export const SERVICE_ACCOUNT_ERROR =
  'The Google SecOps service account of this client is not a valid JSON key file. In Manage > Customer, paste the whole JSON key downloaded from Google Cloud (it starts with { and contains client_email and private_key), not only the private key.';
const parseServiceAccount = (raw: string): Record<string, unknown> => {
  try {
    const key = JSON.parse(raw) as Record<string, unknown>;
    if (typeof key.client_email === 'string' && typeof key.private_key === 'string') return key;
  } catch {
    // fall through
  }
  throw new Error(SERVICE_ACCOUNT_ERROR);
};

export const createAxiosChronicle = async (
  chronicle: IChronicle
): Promise<AxiosInstance> => {
  const googleAuth = new GoogleAuth({
    credentials: chronicle.serviceAccount
      ? parseServiceAccount(decrypt(chronicle.serviceAccount))
      : undefined,
    scopes: [process.env.CHRONICLE_API_SCOPE!]
  });

  const client: AnyAuthClient = await googleAuth.getClient();
  const accessToken = await client.getAccessToken();
  if (!accessToken.token) {
    throw new Error(
      `[CHRONICLE] Create Axios - Axios error - Failed to obtain access token for '${chronicle.name}'.`
    );
  }

  const instance = axios.create({
    baseURL: `https://${chronicle.region}-chronicle.googleapis.com`,
    headers: { Authorization: `Bearer ${accessToken.token}` }
  });
  // Google SecOps is read-only for AgenticSOC: the clients run production
  // monitoring there. Only reads (GET), rule syntax checks (:verifyRuleText)
  // and rule tests over past logs (legacyTestRuleStreaming) leave this server;
  // none of them change anything. CHRONICLE_ALLOW_WRITES=true lifts the lock.
  instance.interceptors.request.use((config) => {
    const method = (config.method ?? 'get').toLowerCase();
    const url = config.url ?? '';
    if (method === 'get' || /(:verifyRuleText|\/legacy:legacyTestRuleStreaming)$/.test(url) || process.env.CHRONICLE_ALLOW_WRITES === 'true') {
      return config;
    }
    throw new Error(
      `Google SecOps is read-only for AgenticSOC: blocked ${method.toUpperCase()} ${url.split('?')[0]} for ${chronicle.name}.`
    );
  });
  return instance;
};
