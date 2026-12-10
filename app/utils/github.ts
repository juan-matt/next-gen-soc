import { ISyncGitHubConflict } from '@/interfaces/core';
import { AxiosInstance } from 'axios';

export const upsertFile = async (
  axiosGitHub: AxiosInstance,
  organization: string,
  repository: string,
  filePath: string,
  localContent: string,
  forceOverride: boolean,
  skipRemaining: boolean,
  branch: string = 'main'
): Promise<ISyncGitHubConflict> => {
  const fullPath = `/repos/${organization}/${repository}/contents/${filePath}`;
  const localContentBase64 = Buffer.from(localContent, 'utf-8').toString(
    'base64'
  );
  let sha: string | undefined;
  let gheContent: string | undefined;

  const fetchResponse = await axiosGitHub.get(fullPath, {
    params: { ref: branch },
    validateStatus: (status: number): boolean =>
      status === 200 || status === 404
  });
  if (fetchResponse.status === 200) {
    sha = fetchResponse.data.sha as string;
    gheContent = Buffer.from(
      fetchResponse.data.content as string,
      'base64'
    ).toString('utf-8');
  }

  const normalize = (value: string): string => {
    return value.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trimEnd();
  };

  const updateContent = async (existingSha?: string): Promise<void> => {
    const body = {
      message: `sync: update ${filePath}`.toLowerCase(),
      content: localContentBase64,
      branch,
      ...(existingSha ? { sha: existingSha } : {})
    };
    const updateResponse = await axiosGitHub.put(fullPath, body, {
      validateStatus: (): true => true
    });

    if (updateResponse.status === 409) {
      const retryFetchResponse = await axiosGitHub.get(fullPath, {
        params: { ref: branch },
        validateStatus: (): true => true
      });
      if (retryFetchResponse.status !== 200) {
        throw new Error(
          `Failed to re-fetch ${filePath} with response code ${retryFetchResponse.status}.`
        );
      }

      const retrySha = retryFetchResponse.data.sha as string;
      const retryUpdateResponse = await axiosGitHub.put(
        fullPath,
        { ...body, sha: retrySha },
        { validateStatus: (): true => true }
      );
      if (retryUpdateResponse.status >= 400) {
        throw new Error(
          `Failed to re-push ${filePath} with response code ${retryUpdateResponse.status}.`
        );
      }
      return;
    }

    if (updateResponse.status >= 400) {
      throw new Error(
        `Failed to re-push ${filePath} with response code ${updateResponse.status}.`
      );
    }
  };

  if (!sha) {
    await updateContent(undefined);
    return {
      filePath,
      status: 'synced'
    };
  } else if (normalize(gheContent ?? '') === normalize(localContent)) {
    return {
      filePath,
      status: 'skipped'
    };
  } else if (forceOverride) {
    await updateContent(sha);
    return {
      filePath,
      status: 'synced'
    };
  } else if (skipRemaining) {
    return {
      filePath,
      status: 'skipped'
    };
  } else {
    return {
      filePath,
      status: 'conflict',
      gheContent,
      localContent
    };
  }
};
