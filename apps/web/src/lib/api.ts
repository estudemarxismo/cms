import type {
  AuthConfigResponse,
  AuthMode,
  ContentType,
  CreateDraftInput,
  CreateUserInput,
  Draft,
  DraftHistoryEvent,
  EditorialStatus,
  MediaAsset,
  MediaKind,
  MeResponse,
  ReviewComment,
  UpdateDraftInput,
  UpdateUserInput,
  User,
} from '@estudemarxismo/shared';

export interface SiteContentSummary {
  type: ContentType;
  slug: string;
  title: string;
  relativePath: string;
  data: Record<string, unknown>;
}

export interface SiteContentEntry extends SiteContentSummary {
  bodyMdx: string;
  raw: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fieldErrors?: Record<string, string[]>;

  constructor(
    status: number,
    code: string,
    message: string,
    fieldErrors?: Record<string, string[]>,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

type AuthFailureListener = (error: ApiError) => void;
const authFailureListeners = new Set<AuthFailureListener>();

export function isSessionInvalidError(error: ApiError): boolean {
  if (error.status === 401) return true;
  if (
    error.status === 403 &&
    (error.code === 'USER_INACTIVE' || error.code === 'USER_NOT_PROVISIONED')
  ) {
    return true;
  }
  return false;
}

export function onAuthFailure(listener: AuthFailureListener): () => void {
  authFailureListeners.add(listener);
  return () => {
    authFailureListeners.delete(listener);
  };
}

function notifyAuthFailure(error: ApiError) {
  if (!isSessionInvalidError(error)) return;
  for (const listener of authFailureListeners) {
    listener(error);
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      ...(init?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const apiError = new ApiError(
      res.status,
      typeof data.error === 'string' ? data.error : 'API_ERROR',
      typeof data.message === 'string' ? data.message : `Erro HTTP ${res.status}`,
      (data.fieldErrors ?? data.issues) as Record<string, string[]> | undefined,
    );
    if (path !== '/api/auth/dev-login') {
      notifyAuthFailure(apiError);
    }
    throw apiError;
  }
  return data as T;
}

export const cmsApi = {
  health: () => requestJson<{ status: string }>('/api/health'),
  me: () => requestJson<MeResponse>('/api/me'),
  authConfig: () => requestJson<AuthConfigResponse>('/api/auth/config'),
  logout: () =>
    requestJson<{ loggedOut: boolean; mode: AuthMode; logoutUrl: string }>('/api/auth/logout', {
      method: 'POST',
    }),
  devLogin: (email: string) =>
    requestJson<MeResponse>('/api/auth/dev-login', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  listUsers: () => requestJson<{ users: User[] }>('/api/users'),
  createUser: (input: CreateUserInput) =>
    requestJson<{ user: User }>('/api/users', { method: 'POST', body: JSON.stringify(input) }),
  updateUser: (id: string, input: UpdateUserInput) =>
    requestJson<{ user: User }>(`/api/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),

  listDrafts: (params?: {
    status?: EditorialStatus;
    targetType?: string;
    mine?: boolean;
    onlyDeleted?: boolean;
    includeDeleted?: boolean;
  }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.targetType) qs.set('targetType', params.targetType);
    if (params?.mine) qs.set('mine', 'true');
    if (params?.onlyDeleted) qs.set('onlyDeleted', 'true');
    if (params?.includeDeleted) qs.set('includeDeleted', 'true');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson<{ drafts: Draft[] }>(`/api/drafts${suffix}`);
  },
  getDraft: (id: string) =>
    requestJson<{ draft: Draft; comments: ReviewComment[] }>(`/api/drafts/${id}`),
  getDraftHistory: (id: string) =>
    requestJson<{ draft: Draft; events: DraftHistoryEvent[] }>(`/api/drafts/${id}/history`),
  createDraft: (input: CreateDraftInput) =>
    requestJson<{ draft: Draft }>('/api/drafts', { method: 'POST', body: JSON.stringify(input) }),
  updateDraft: (id: string, input: UpdateDraftInput) =>
    requestJson<{ draft: Draft }>(`/api/drafts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  transitionDraftStatus: (
    id: string,
    input: { status: EditorialStatus; comment?: string },
  ) =>
    requestJson<{ draft: Draft; comment?: ReviewComment | null }>(`/api/drafts/${id}/status`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  deleteDraft: (id: string) =>
    requestJson<{ deleted: boolean; softDeleted?: boolean; id: string; deletedAt?: string }>(
      `/api/drafts/${id}`,
      { method: 'DELETE' },
    ),
  restoreDraft: (id: string) =>
    requestJson<{ draft: Draft }>(`/api/drafts/${id}/restore`, {
      method: 'POST',
    }),
  publishDraft: (id: string) =>
    requestJson<{
      published: boolean;
      branchName: string;
      relativePath: string;
      commitSha: string;
      pr: { number: number; url: string };
    }>(`/api/drafts/${id}/publish`, { method: 'POST' }),

  syncSite: () => requestJson<{ synced: boolean; headSha: string }>('/api/site/sync', { method: 'POST' }),
  listSiteContent: (type: ContentType) =>
    requestJson<{ items: SiteContentSummary[] }>(`/api/site/content/${type}`),
  getSiteContent: (type: ContentType, slug: string) =>
    requestJson<{ entry: SiteContentEntry }>(`/api/site/content/${type}/${encodeURIComponent(slug)}`),

  listMedia: (params?: {
    kind?: MediaKind | 'all';
    q?: string;
    onlyDeleted?: boolean;
    includeDeleted?: boolean;
  }) => {
    const qs = new URLSearchParams();
    if (params?.kind && params.kind !== 'all') qs.set('kind', params.kind);
    if (params?.q?.trim()) qs.set('q', params.q.trim());
    if (params?.onlyDeleted) qs.set('onlyDeleted', 'true');
    if (params?.includeDeleted) qs.set('includeDeleted', 'true');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson<{ assets: MediaAsset[] }>(`/api/media${suffix}`);
  },
  uploadMedia: async (file: File, altText?: string): Promise<{ asset: MediaAsset }> => {
    const formData = new FormData();
    formData.append('file', file);
    if (altText?.trim()) formData.append('altText', altText.trim());

    const res = await fetch('/api/media', {
      method: 'POST',
      body: formData,
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const apiError = new ApiError(
        res.status,
        typeof data.error === 'string' ? data.error : 'UPLOAD_ERROR',
        typeof data.message === 'string' ? data.message : `Erro HTTP ${res.status}`,
      );
      notifyAuthFailure(apiError);
      throw apiError;
    }
    return data as { asset: MediaAsset };
  },
  deleteMedia: (id: string) =>
    requestJson<{ deleted: boolean; softDeleted?: boolean; id: string; deletedAt?: string }>(
      `/api/media/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    ),
  restoreMedia: (id: string) =>
    requestJson<{ asset: MediaAsset }>(`/api/media/${encodeURIComponent(id)}/restore`, {
      method: 'POST',
    }),
};
