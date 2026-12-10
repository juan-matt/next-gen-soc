import { ApiError } from '@/utils/api-handler';
import { decrypt, encrypt } from '@/utils/encryption';
import prisma from '@/utils/prisma';
import axios, { AxiosInstance } from 'axios';
import 'server-only';

// Use Case > Detection > GitHub Sync target, set in Admin > Integrations.
// Sync writes client rule text to the repository, so it only syncs to a
// PRIVATE repository: a public one is refused at test and at sync time.

export type GithubKind = 'github' | 'ghe';

interface IStored {
  kind?: GithubKind;
  repoUrl?: string; // https://github.com/<owner>/<repo> or https://<ghe host>/<owner>/<repo>
  branch?: string;
  token?: string; // encrypted
}

export interface IGithubSyncConfig {
  kind: GithubKind;
  repoUrl: string;
  owner: string;
  repo: string;
  branch: string;
  apiBase: string;
  token: string;
  source: 'settings' | 'environment';
}

const ID = 'github-sync';

const readStored = async (): Promise<IStored | null> => {
  const row = await prisma.integrationSettings.findUnique({ where: { id: ID } });
  if (!row) return null;
  try {
    return JSON.parse(row.config) as IStored;
  } catch {
    return null;
  }
};

const safeDecrypt = (value?: string): string => {
  if (!value) return '';
  try {
    return decrypt(value);
  } catch {
    return '';
  }
};

// Owner and repository from the repository web URL.
export const parseRepoUrl = (raw: string, kind: GithubKind): { repoUrl: string; host: string; owner: string; repo: string } => {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new ApiError(400, 'Give the full repository URL, for example https://github.com/my-org/soc-rules.');
  }
  if (url.protocol !== 'https:') throw new ApiError(400, 'The repository URL must start with https://.');
  const [owner, repoRaw] = url.pathname.split('/').filter(Boolean);
  const repo = (repoRaw ?? '').replace(/\.git$/, '');
  if (!owner || !repo || !/^[\w.-]+$/.test(owner) || !/^[\w.-]+$/.test(repo)) {
    throw new ApiError(400, 'The URL must point to a repository: https://<host>/<owner>/<repository>.');
  }
  const host = url.hostname.toLowerCase();
  if (kind === 'github' && host !== 'github.com') throw new ApiError(400, 'For GitHub.com the URL must be on github.com. Choose GitHub Enterprise for other hosts.');
  if (kind === 'ghe' && host === 'github.com') throw new ApiError(400, 'This is a github.com URL: choose GitHub.com.');
  return { repoUrl: `https://${host}/${owner}/${repo}`, host, owner, repo };
};

// REST API base: api.github.com, api.<name>.ghe.com (Enterprise Cloud with data
// residency) or <host>/api/v3 (Enterprise Server).
export const apiBaseFor = (kind: GithubKind, host: string): string =>
  kind === 'github' ? 'https://api.github.com' : host.endsWith('.ghe.com') ? `https://api.${host}` : `https://${host}/api/v3`;

const cleanBranch = (raw: string | undefined): string => {
  const branch = (raw ?? '').trim() || 'main';
  if (!/^[\w./-]{1,100}$/.test(branch) || branch.includes('..')) throw new ApiError(400, 'The branch name is not valid.');
  return branch;
};

export const getGithubSyncConfig = async (): Promise<IGithubSyncConfig | null> => {
  const stored = await readStored();
  if (stored) {
    const token = safeDecrypt(stored.token);
    if (!stored.repoUrl || !stored.kind || !token) return null;
    const parsed = parseRepoUrl(stored.repoUrl, stored.kind);
    return {
      kind: stored.kind,
      repoUrl: parsed.repoUrl,
      owner: parsed.owner,
      repo: parsed.repo,
      branch: stored.branch || 'main',
      apiBase: apiBaseFor(stored.kind, parsed.host),
      token,
      source: 'settings'
    };
  }
  // Older setups: GITHUB_URL + GITHUB_ACCESS_TOKEN in the environment.
  const { GITHUB_URL, GITHUB_ACCESS_TOKEN } = process.env;
  if (!GITHUB_URL || !GITHUB_ACCESS_TOKEN) return null;
  try {
    const kind: GithubKind = new URL(GITHUB_URL).hostname === 'github.com' ? 'github' : 'ghe';
    const parsed = parseRepoUrl(GITHUB_URL, kind);
    return {
      kind,
      repoUrl: parsed.repoUrl,
      owner: parsed.owner,
      repo: parsed.repo,
      branch: 'main',
      apiBase: apiBaseFor(kind, parsed.host),
      token: GITHUB_ACCESS_TOKEN,
      source: 'environment'
    };
  } catch {
    return null;
  }
};

export const githubAxios = (config: Pick<IGithubSyncConfig, 'apiBase' | 'token'>, timeout = 30_000): AxiosInstance =>
  axios.create({
    baseURL: config.apiBase,
    timeout,
    headers: {
      Authorization: `Bearer ${config.token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'X-GitHub-Api-Version': '2022-11-28'
    }
  });

// Reads the repository (GET only) and refuses a public one.
export const checkRepository = async (
  config: Pick<IGithubSyncConfig, 'apiBase' | 'token' | 'owner' | 'repo' | 'branch'>
): Promise<{ fullName: string; isPrivate: boolean; visibility: string; canPush: boolean; branchExists: boolean }> => {
  const client = githubAxios(config, 20_000);
  let data: Record<string, unknown>;
  try {
    data = (await client.get(`/repos/${config.owner}/${config.repo}`)).data;
  } catch (error) {
    const status = axios.isAxiosError(error) ? error.response?.status : undefined;
    throw new ApiError(
      400,
      status === 401
        ? 'GitHub rejected the token.'
        : status === 404
          ? 'Repository not found, or the token cannot see it.'
          : status === 403
            ? 'GitHub refused access (403): check the token permissions or SSO authorization.'
            : `Could not reach GitHub${status ? ` (${status})` : axios.isAxiosError(error) ? ` (${error.code})` : ''}.`
    );
  }
  const visibility = String(data.visibility ?? (data.private ? 'private' : 'public'));
  const isPrivate = data.private === true;
  const permissions = (data.permissions ?? {}) as Record<string, boolean>;
  let branchExists = false;
  try {
    await client.get(`/repos/${config.owner}/${config.repo}/branches/${encodeURIComponent(config.branch)}`);
    branchExists = true;
  } catch {
    branchExists = false;
  }
  return {
    fullName: String(data.full_name ?? `${config.owner}/${config.repo}`),
    isPrivate,
    visibility,
    canPush: permissions.push === true || permissions.admin === true,
    branchExists
  };
};

export const githubSyncSettingsView = async () => {
  const stored = await readStored();
  const env = !!(process.env.GITHUB_URL && process.env.GITHUB_ACCESS_TOKEN);
  return {
    kind: stored?.kind ?? 'github',
    repoUrl: stored?.repoUrl ?? '',
    branch: stored?.branch ?? 'main',
    hasToken: !!stored?.token,
    source: stored?.repoUrl ? 'settings' : !stored && env ? 'environment' : 'none'
  };
};

// token: undefined keeps the stored token (only for the same repository), ''
// removes everything.
export const saveGithubSyncSettings = async (
  input: { kind: GithubKind; repoUrl: string; branch?: string; token?: string },
  userId: string | null
): Promise<void> => {
  if (!input.repoUrl.trim()) {
    await prisma.integrationSettings.deleteMany({ where: { id: ID } });
    return;
  }
  const parsed = parseRepoUrl(input.repoUrl, input.kind);
  const stored = (await readStored()) ?? {};
  const sameRepo = stored.repoUrl === parsed.repoUrl && stored.kind === input.kind;
  const token = input.token === undefined ? (sameRepo ? stored.token : undefined) : input.token ? encrypt(input.token) : undefined;
  const config: IStored = { kind: input.kind, repoUrl: parsed.repoUrl, branch: cleanBranch(input.branch), token };
  const data = { config: JSON.stringify(config), updatedById: userId };
  await prisma.integrationSettings.upsert({ where: { id: ID }, create: { id: ID, ...data }, update: data });
};

export { cleanBranch as cleanGithubBranch };
