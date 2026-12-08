import { ETemplateError } from '@/enums/template-error-enum';
import { ISession } from '@/interfaces/core';
import { getSession } from '@/utils/auth';
import { LlmError } from '@/utils/llm';
import { SecopsError } from '@/utils/secops-mcp';
import type { NextApiRequest, NextApiResponse } from 'next';
import 'server-only';

type Handler = (
  req: NextApiRequest,
  res: NextApiResponse,
  session: ISession
) => Promise<void>;

// Method check + uniform error responses for the Threat Intel API routes.
// Authentication and permissions are enforced earlier by proxy.ts.
export const apiHandler =
  (handlers: Partial<Record<'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', Handler>>) =>
  async (req: NextApiRequest, res: NextApiResponse): Promise<void> => {
    const handler = handlers[req.method as keyof typeof handlers];
    if (!handler) {
      return res
        .status(405)
        .json({ isSuccess: false, message: ETemplateError.err405 });
    }
    try {
      await handler(req, res, getSession(req));
    } catch (error) {
      const isUserError =
        error instanceof LlmError || error instanceof ApiError || error instanceof SecopsError;
      res.status(error instanceof ApiError ? error.status : isUserError ? 400 : 500).json({
        isSuccess: false,
        message:
          error instanceof Error
            ? error.message.replace(/ \(value\)$/, '')
            : ETemplateError.err500other
      });
    }
  };

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

export const queryId = (req: NextApiRequest): string =>
  typeof req.query.id === 'string' ? req.query.id : '';

export const bodyString = (
  body: Record<string, unknown>,
  key: string,
  max: number
): string => {
  const value = typeof body[key] === 'string' ? (body[key] as string).trim() : '';
  if (value.length > max) {
    throw new ApiError(400, `${key} is too long (max ${max} characters).`);
  }
  return value;
};
