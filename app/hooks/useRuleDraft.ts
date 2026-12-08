export interface IRuleDraft {
  id: string;
  name: string;
  description: string;
  techniques: string[];
  toolId: string;
  toolName: string;
  severity: string;
  detection: string;
  notes: {
    howItWorks: string;
    baseline?: { source: 'detections.ai'; id: string; title: string; url: string; author: string | null; language: string; translated: boolean } | null;
    logSources: string[];
    falsePositives: string;
    tuning: string;
    testing: string;
  } | null;
  status: 'draft' | 'approved' | 'rejected' | 'promoted';
  aiStatus: 'none' | 'running' | 'done' | 'failed';
  aiError: string | null;
  verify: { isValid: boolean; diagnostics: string[]; customerName: string; at: string } | null;
  source: string;
  threatModelId: string | null;
  threatModelName: string | null;
  customerId: string | null;
  customerName: string | null;
  useCaseId: string | null;
  library: 'live' | 'archived' | 'missing' | null;
  libraryName: string | null;
  createdAt: string;
  updatedAt: string;
}

export const DRAFT_STATUS_LABEL: Record<string, string> = {
  draft: 'Draft',
  approved: 'Approved',
  rejected: 'Rejected',
  promoted: 'In library'
};

export const DRAFT_STATUS_COLOR: Record<string, 'default' | 'info' | 'success' | 'error' | 'secondary'> = {
  draft: 'default',
  approved: 'info',
  rejected: 'error',
  promoted: 'success'
};
