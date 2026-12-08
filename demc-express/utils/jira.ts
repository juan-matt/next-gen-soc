import { ITicket } from '%/interfaces/core';
import { getAxiosJira } from '%/utils/integrations';
import axios from 'axios';
import { parse } from 'date-fns';
import { fromZonedTime } from 'date-fns-tz';

const JIRA_NAIVE_DATE_FORMAT = 'MMMM d, yyyy HH:mm:ss';
const JIRA_TIMEZONE = 'Asia/Jakarta';

const parseJiraWibDate = (value: unknown): Date | null => {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const parsed = parse(value, JIRA_NAIVE_DATE_FORMAT, new Date());
  if (isNaN(parsed.getTime())) {
    console.warn(
      `[JIRA] Get Ticket Detail - Warning - Unparseable WIB date '${value}'.`
    );
    return null;
  }
  return fromZonedTime(parsed, JIRA_TIMEZONE);
};

interface JiraTransition {
  id: string;
  to: { name: string };
}

interface JiraTransitionsResponse {
  transitions: JiraTransition[];
}

const extractSLADuration = (sla: any): string | null => {
  const completedCycles = sla?.completedCycles;
  if (Array.isArray(completedCycles) && completedCycles.length > 0) {
    return (
      completedCycles[completedCycles.length - 1]?.elapsedTime?.friendly ?? null
    );
  }
  return sla?.ongoingCycle?.elapsedTime?.friendly ?? null;
};

export const createTicket = async (
  project: string,
  requestTypeId: number,
  organizationId: number,
  summary: string,
  description: string
): Promise<string | null> => {
  try {
    const { data } = await (await getAxiosJira()).post('rest/api/3/issue', {
      fields: {
        project: { key: project },
        issuetype: { name: '[MSE] Platform Issue' },
        customfield_10010: String(requestTypeId),
        customfield_10002: [organizationId],
        summary,
        description: {
          type: 'doc',
          version: 1,
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: description }]
            }
          ]
        }
      }
    });
    console.log(
      `[JIRA] Create Ticket - Success - Ticket '${(data.key as string) ?? '-'}' created with summary '${summary}'.`
    );
    return (data.key as string) ?? null;
  } catch (error) {
    if (axios.isAxiosError(error)) {
      console.error(
        `[JIRA] Create Ticket - Axios error - '${error.response?.status}': ${JSON.stringify(error.response?.data)}`
      );
    } else {
      console.error('[JIRA] Create Ticket - Unexpected error -', error);
    }
    return null;
  }
};

export const transitionTicket = async (
  ticketKey: string,
  transitionName: string
): Promise<void> => {
  try {
    const { data } = await (await getAxiosJira()).get<JiraTransitionsResponse>(
      `rest/api/3/issue/${ticketKey}/transitions`
    );

    const transition = data.transitions?.find(
      (transition: JiraTransition): boolean =>
        transition.to.name.toLowerCase() === transitionName.toLowerCase()
    );
    if (!transition) {
      console.error(
        `[JIRA] Ticket Transition - Validation error - Ticket '${ticketKey}' cannot be transitioned to '${transitionName}'.`
      );
      return;
    }

    await (await getAxiosJira()).post(`rest/api/3/issue/${ticketKey}/transitions`, {
      transition: { id: transition.id }
    });
    console.log(
      `[JIRA] Ticket Transition - Success - Ticket '${ticketKey}' transitioned to '${transitionName}'.`
    );
  } catch (error) {
    if (axios.isAxiosError(error)) {
      console.error(
        `[JIRA] Ticket Transition - Axios error - '${error.response?.status}': ${JSON.stringify(error.response?.data)}`
      );
    } else {
      console.error('[JIRA] Ticket Transition - Unexpected error -', error);
    }
  }
};

export const addCommentToTicket = async (
  ticketKey: string,
  comment: string
): Promise<void> => {
  try {
    await (await getAxiosJira()).post(`rest/api/3/issue/${ticketKey}/comment`, {
      body: {
        type: 'doc',
        version: 1,
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: comment }] }
        ]
      }
    });
    console.log(
      `[JIRA] Ticket Comment - Success - Comment added to ticket '${ticketKey}'.`
    );
  } catch (error) {
    if (axios.isAxiosError(error)) {
      console.error(
        `[JIRA] Ticket Comment - Axios error - '${error.response?.status}': ${JSON.stringify(error.response?.data)}`
      );
    } else {
      console.error('[JIRA] Ticket Comment - Unexpected error -', error);
    }
  }
};

export const getTicketDetail = async (ticketKey: string): Promise<ITicket> => {
  const emptyTicket: ITicket = {
    jiraSummary: '',
    jiraCaseId: null,
    jiraStatus: '',
    jiraAssignee: '',
    jiraTTD: null,
    jiraTTR: null,
    jiraFirstEvent: null,
    jiraFirstAlert: null,
    jiraCreatedAt: new Date(0)
  };

  try {
    const { data } = await (await getAxiosJira()).get(`rest/api/3/issue/${ticketKey}`, {
      params: {
        fields:
          'summary,customfield_10127,status,assignee,customfield_10858,customfield_10859,customfield_11154,customfield_11155,created'
      }
    });

    const fields = data.fields ?? {};
    return {
      jiraSummary: fields['summary'] ?? '',
      jiraCaseId: fields['customfield_10127'] ?? null,
      jiraStatus: fields['status']?.name ?? '',
      jiraAssignee: fields['assignee']?.displayName ?? '',
      jiraTTD: extractSLADuration(fields['customfield_10858']),
      jiraTTR: extractSLADuration(fields['customfield_10859']),
      jiraFirstAlert: parseJiraWibDate(fields['customfield_11155']),
      jiraFirstEvent: parseJiraWibDate(fields['customfield_11154']),
      jiraCreatedAt: new Date(fields['created'])
    };
  } catch (error) {
    if (axios.isAxiosError(error)) {
      console.error(
        `[JIRA] Get Ticket Detail - Axios error - '${error.response?.status}': ${JSON.stringify(error.response?.data)}`
      );
    } else {
      console.error('[JIRA] Get Ticket Detail - Unexpected error -', error);
    }
    return emptyTicket;
  }
};
