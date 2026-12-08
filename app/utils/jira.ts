import { jiraClient } from '@/utils/integrations';
import axios, { AxiosInstance } from 'axios';

const createAxiosJira = async (): Promise<AxiosInstance> => (await jiraClient(60_000)).client;

export const attachFileToTicket = async (
  ticketKey: string,
  filename: string,
  content: Buffer
): Promise<boolean> => {
  try {
    const formData = new FormData();
    formData.append('file', new Blob([new Uint8Array(content)]), filename);
    await (await createAxiosJira()).post(
      `rest/api/3/issue/${ticketKey}/attachments`,
      formData,
      { headers: { 'X-Atlassian-Token': 'no-check' } }
    );
    return true;
  } catch (error) {
    console.error(
      `[JIRA] Attach File - Failed to attach '${filename}' to ticket '${ticketKey}' -`,
      axios.isAxiosError(error)
        ? `'${error.response?.status}': ${JSON.stringify(error.response?.data)}`
        : error
    );
    return false;
  }
};

export const getTicketInfo = async (
  ticketKey: string,
  customerCodeField: string
): Promise<{ exists: boolean; customerCode: string | null }> => {
  try {
    const { data } = await (await createAxiosJira()).get(
      `rest/api/2/issue/${ticketKey}`,
      { params: { fields: customerCodeField } }
    );
    const value: unknown = data?.fields?.[customerCodeField];
    let customerCode: string | null = null;
    if (typeof value === 'string') {
      customerCode = value.trim() || null;
    } else if (value && typeof value === 'object' && 'value' in value) {
      const optionValue = (value as { value: unknown }).value;
      customerCode =
        typeof optionValue === 'string' ? optionValue.trim() || null : null;
    }
    return { exists: true, customerCode };
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 404) {
      return { exists: false, customerCode: null };
    }
    console.error(
      `[JIRA] Get Ticket Info - Failed to read '${customerCodeField}' from ticket '${ticketKey}' -`,
      axios.isAxiosError(error)
        ? `'${error.response?.status}': ${JSON.stringify(error.response?.data)}`
        : error
    );
    throw error;
  }
};

export const getTicketCustomerCode = async (
  ticketKey: string,
  customerCodeField: string
): Promise<string | null> => {
  try {
    const { customerCode } = await getTicketInfo(ticketKey, customerCodeField);
    return customerCode;
  } catch {
    return null;
  }
};

export const updateTicketFields = async (
  ticketKey: string,
  fields: Record<string, unknown>
): Promise<{ isSuccess: boolean; message: string }> => {
  try {
    await (await createAxiosJira()).put(`rest/api/2/issue/${ticketKey}`, { fields });
    return {
      isSuccess: true,
      message: `Jira ticket '${ticketKey}' has been updated.`
    };
  } catch (error) {
    const detail = axios.isAxiosError(error)
      ? JSON.stringify(
          error.response?.data?.errors ??
            error.response?.data?.errorMessages ??
            error.response?.status
        )
      : error instanceof Error
        ? error.message
        : 'Unexpected error.';
    console.error(
      `[JIRA] Update Fields - Failed to update ticket '${ticketKey}' - ${detail}`
    );
    return {
      isSuccess: false,
      message: `Failed to update Jira ticket '${ticketKey}': ${detail}`
    };
  }
};
