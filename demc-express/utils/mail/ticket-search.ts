import { axiosMailtrap } from '%/utils/axios';
import axios, { AxiosRequestConfig, AxiosResponse } from 'axios';

interface EmailLogMessage {
  subject: string;
  sent_at: string;
}

interface EmailLogsResponse {
  messages: EmailLogMessage[];
  next_page_cursor: string | null;
}

export interface ISentTicketEmail {
  subject: string;
  sentAt: Date | null;
}

export interface ITicketEmailStatus {
  emailSent: boolean;
  emailSentAt: Date | null;
  isClosed: boolean;
}

const CLOSED_KEYWORD = 'closed';
const MAX_PAGES = 100;

const PAGE_INTERVAL_MS = 1100;
const MAX_RETRIES = 5;
const MAX_BACKOFF_MS = 30_000;

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const getEmailLogsWithRetry = async (
  config: AxiosRequestConfig
): Promise<AxiosResponse<EmailLogsResponse>> => {
  for (let attempt = 0; ; attempt++) {
    try {
      return await axiosMailtrap.get<EmailLogsResponse>('email_logs', config);
    } catch (error) {
      const status = axios.isAxiosError(error)
        ? error.response?.status
        : undefined;
      if (status !== 429 || attempt >= MAX_RETRIES) throw error;

      const retryAfter = Number(
        axios.isAxiosError(error)
          ? error.response?.headers?.['retry-after']
          : undefined
      );
      const backoffMs =
        Number.isFinite(retryAfter) && retryAfter > 0
          ? retryAfter * 1000
          : Math.min(PAGE_INTERVAL_MS * 2 ** attempt, MAX_BACKOFF_MS);
      console.warn(
        `[TICKET] Mailtrap rate limited (429) - backing off '${backoffMs}ms' (attempt '${attempt + 1}/${MAX_RETRIES}').`
      );
      await sleep(backoffMs);
    }
  }
};

const isClosedSubject = (subject: string): boolean =>
  subject.toLowerCase().includes(CLOSED_KEYWORD);

export const fetchSentEmails = async (
  sentAfter: Date,
  subjectKeyword: string
): Promise<ISentTicketEmail[]> => {
  const apiToken: string | undefined = process.env.MAILTRAP_API_TOKEN;
  if (!apiToken) {
    throw new Error('Mailtrap email logs are not configured.');
  }

  const sentEmails: ISentTicketEmail[] = [];
  let cursor: string | null = null;
  let page = 0;

  do {
    if (page > 0) await sleep(PAGE_INTERVAL_MS);
    const { data }: { data: EmailLogsResponse } = await getEmailLogsWithRetry({
      params: {
        'filters[sent_after]': sentAfter.toISOString(),
        'filters[subject][operator]': 'ci_contain',
        'filters[subject][value]': subjectKeyword,
        ...(cursor ? { search_after: cursor } : {})
      },
      headers: { Authorization: `Bearer ${apiToken}` }
    });

    for (const message of data.messages ?? []) {
      const parsed = message.sent_at ? new Date(message.sent_at) : null;
      sentEmails.push({
        subject: message.subject,
        sentAt: parsed && !isNaN(parsed.getTime()) ? parsed : null
      });
    }

    cursor = data.next_page_cursor ?? null;
    page++;
  } while (cursor && page < MAX_PAGES);

  return sentEmails;
};

export const getTicketEmailStatus = (
  sentEmails: ISentTicketEmail[],
  jiraTicketKey: string
): ITicketEmailStatus => {
  if (!jiraTicketKey) {
    return { emailSent: false, emailSentAt: null, isClosed: false };
  }

  const matches = sentEmails.filter((email: ISentTicketEmail): boolean =>
    email.subject.includes(jiraTicketKey)
  );

  const sentMatches = matches.filter(
    (email: ISentTicketEmail): boolean => !isClosedSubject(email.subject)
  );
  const isClosed = matches.some((email: ISentTicketEmail): boolean =>
    isClosedSubject(email.subject)
  );

  const emailSentAt =
    sentMatches
      .map((email: ISentTicketEmail): Date | null => email.sentAt)
      .filter((date: Date | null): date is Date => date !== null)
      .sort(
        (dateA: Date, dateB: Date): number => dateA.getTime() - dateB.getTime()
      )[0] ?? null;

  return {
    emailSent: sentMatches.length > 0,
    emailSentAt: emailSentAt,
    isClosed: isClosed
  };
};
