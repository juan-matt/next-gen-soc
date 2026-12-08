import { ETemplateError } from '@/enums/template-error-enum';
import { ISyncGitHubConflict } from '@/interfaces/core';
import { ISyncGitHubAPI } from '@/interfaces/core/api';
import { createAxiosGitHubEnterprise } from '@/utils/axios/client';
import { upsertFile } from '@/utils/github';
import prisma from '@/utils/prisma';
import { AxiosInstance } from 'axios';
import type { NextApiRequest, NextApiResponse } from 'next';

async function runConcurrency<T>(
  job: (() => Promise<T>)[],
  limit: number
): Promise<T[]> {
  const results: T[] = [];
  for (let index: number = 0; index < job.length; index += limit) {
    const chunk: Promise<T>[] = job
      .slice(index, index + limit)
      .map((task: () => Promise<T>): Promise<T> => task());
    results.push(...(await Promise.all(chunk)));
  }
  return results;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ISyncGitHubAPI>
): Promise<void> {
  if (req.method !== 'POST') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    if (req.method === 'POST') {
      const GITHUB_URL: string = process.env.GITHUB_URL!;
      const GITHUB_ACCESS_TOKEN: string = process.env.GITHUB_ACCESS_TOKEN!;

      const githubUrlPath: string[] = new URL(GITHUB_URL).pathname
        .split('/')
        .filter(Boolean);
      const [organization, repository] = githubUrlPath;

      const axiosGitHubEnterprise: AxiosInstance = createAxiosGitHubEnterprise(
        GITHUB_URL,
        GITHUB_ACCESS_TOKEN
      );

      const useCaseIds: string[] = Array.isArray(req.body.useCaseIds)
        ? (req.body.useCaseIds as string[])
        : [];
      if (useCaseIds.length === 0) {
        return res.status(400).json({
          isSuccess: false,
          message: 'No use cases selected for sync.'
        });
      }

      const overrides: Set<string> = new Set<string>(
        Array.isArray(req.body.overrides)
          ? (req.body.overrides as string[])
          : []
      );
      const filePaths: Set<string> = new Set<string>(
        Array.isArray(req.body.filePaths)
          ? (req.body.filePaths as string[])
          : []
      );
      const resolveAll: boolean = req.body.resolveAll === true;

      const useCases = await prisma.useCases.findMany({
        select: {
          id: true,
          name: true,
          rules: {
            select: {
              detection: true,
              tool: {
                select: {
                  name: true
                }
              },
              detailRules: {
                select: {
                  detection: true,
                  customer: {
                    select: {
                      code: true
                    }
                  }
                },
                where: { deletedAt: null }
              }
            },
            where: { deletedAt: null }
          }
        },
        where: { id: { in: useCaseIds }, deletedAt: null }
      });

      const fileJobs: (() => Promise<ISyncGitHubConflict>)[] = [];
      for (const useCase of useCases) {
        for (const rule of useCase.rules) {
          const folderPath: string = `detection/${rule.tool.name}/${useCase.name}`;

          if (rule.detection) {
            const filePath: string = `${folderPath}/default.yaral`;
            if (filePaths.size === 0 || filePaths.has(filePath)) {
              fileJobs.push((): Promise<ISyncGitHubConflict> =>
                upsertFile(
                  axiosGitHubEnterprise,
                  organization,
                  repository,
                  filePath,
                  rule.detection!,
                  overrides.has(filePath),
                  resolveAll
                )
              );
            }
          }

          for (const detailRule of rule.detailRules) {
            if (detailRule.detection) {
              const filePath: string = `${folderPath}/customers/${detailRule.customer.code}.yaral`;
              if (filePaths.size === 0 || filePaths.has(filePath)) {
                fileJobs.push((): Promise<ISyncGitHubConflict> =>
                  upsertFile(
                    axiosGitHubEnterprise,
                    organization,
                    repository,
                    filePath,
                    detailRule.detection!,
                    overrides.has(filePath),
                    resolveAll
                  )
                );
              }
            }
          }
        }
      }

      const results: ISyncGitHubConflict[] = await runConcurrency(fileJobs, 5);

      const synced: ISyncGitHubConflict[] = results.filter(
        (response: ISyncGitHubConflict): boolean => response.status === 'synced'
      );
      const skipped: ISyncGitHubConflict[] = results.filter(
        (response: ISyncGitHubConflict): boolean =>
          response.status === 'skipped'
      );
      const conflicts: ISyncGitHubConflict[] = results.filter(
        (response: ISyncGitHubConflict): boolean =>
          response.status === 'conflict'
      );

      return res.status(200).json({
        isSuccess: true,
        message: `${synced.length} use case(s) synced to GitHub, ${skipped.length} skipped, ${conflicts.length} conflicted.`,
        data: {
          synced: synced.length,
          skipped: skipped.length,
          filePaths: synced.map(
            (response: ISyncGitHubConflict): string => response.filePath
          ),
          conflicts: conflicts.map(
            (response: ISyncGitHubConflict): ISyncGitHubConflict => ({
              filePath: response.filePath,
              localContent: response.localContent!,
              gheContent: response.gheContent!
            })
          )
        }
      });
    }
  } catch (error) {
    return res.status(500).json({
      isSuccess: false,
      message:
        error instanceof Error
          ? error.message.replace(/ \(value\)$/, '')
          : ETemplateError.err500other
    });
  }
}
