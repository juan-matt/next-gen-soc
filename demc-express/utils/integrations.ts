import { decrypt } from '%/utils/encryption';
import prisma from '%/utils/prisma';
import axios, { AxiosInstance } from 'axios';

// Jira connection set in Admin > Integrations (integration_settings, id
// "jira"; the key is stored encrypted). Falls back to JIRA_URL /
// JIRA_USERNAME / JIRA_KEY when nothing is saved. Read again every 30 s so
// a change in the admin page reaches the schedulers without a restart.

interface IJiraConfig {
  url: string;
  username: string;
  apiKey: string;
}

const CACHE_MS = 30_000;
let cached: { at: number; value: IJiraConfig | null } | null = null;

export const getJiraConfig = async (): Promise<IJiraConfig | null> => {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;
  let value: IJiraConfig | null = null;
  const row = await prisma.integrationSettings.findUnique({ where: { id: 'jira' } }).catch(() => null);
  let stored: { url?: string; username?: string; apiKey?: string } | null = null;
  try {
    stored = row ? JSON.parse(row.config) : null;
  } catch {
    stored = null;
  }
  if (stored) {
    let apiKey = '';
    try {
      apiKey = stored.apiKey ? decrypt(stored.apiKey) : '';
    } catch {
      apiKey = '';
    }
    if (stored.url && stored.username && apiKey) value = { url: stored.url.replace(/\/+$/, ''), username: stored.username, apiKey };
  } else if (process.env.JIRA_URL && process.env.JIRA_USERNAME && process.env.JIRA_KEY) {
    value = {
      url: process.env.JIRA_URL.replace(/\/+$/, ''),
      username: process.env.JIRA_USERNAME,
      apiKey: process.env.JIRA_KEY
    };
  }
  cached = { at: Date.now(), value };
  return value;
};

export const getAxiosJira = async (): Promise<AxiosInstance> => {
  const config = await getJiraConfig();
  if (!config) throw new Error('[JIRA] Jira is not connected. Set it up in Admin > Integrations.');
  return axios.create({
    baseURL: `${config.url}/`,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Basic ${Buffer.from(`${config.username}:${config.apiKey}`).toString('base64')}`
    }
  });
};
