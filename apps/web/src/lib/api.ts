import type {
  AuthConfigResponse,
  AuthMode,
  ContentType,
  CreateDraftInput,
  CreateReviewCommentInput,
  CreateUserInput,
  Draft,
  DraftDiff,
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
import { detectMediaDescriptor } from '@estudemarxismo/shared';
import type {
  CreateNavigationItemInput,
  NavigationItemDto,
  NavigationMenuDto,
  UpdateNavigationItemInput,
} from './navigation-editor.js';
import type { SiteSettingDto } from './footer-editor.js';
import type {
  CategoryDto,
  UpdateCategoryInput,
} from './category-meta-editor.js';
import type {
  CreateFaqGroupInput,
  CreateFaqItemInput,
  FaqGroupDto,
  FaqItemDto,
  UpdateFaqGroupInput,
  UpdateFaqItemInput,
} from './faq-editor.js';

/** Item de rascunho **enxuto** das listagens (`GET /api/drafts`): sem `bodyMdx`. */
export type DraftListItem = Omit<Draft, 'bodyMdx'>;

/**
 * Tamanho de página usado pela UI nas listagens paginadas do CMS (Issue #70 /
 * Fase 6). Coincide com o `DEFAULT_LIMIT` do backend (`apps/api/src/http/pagination.ts`),
 * mas é enviado **explicitamente** como `limit` para que a paginação incremental
 * ("Carregar mais") funcione de forma determinística. O backend faz clamp em `1..500`.
 */
export const DRAFTS_PAGE_SIZE = 100;

/**
 * Resumo de um item de conteúdo do site (`GET /api/site/content/:type`). */
export interface SiteContentSummary {
  type: ContentType;
  slug: string;
  title: string;
  relativePath: string;
  data: Record<string, unknown>;
}

/** Item de conteúdo completo (resumo + corpo MDX + texto cru). */
export interface SiteContentEntry extends SiteContentSummary {
  bodyMdx: string;
  raw: string;
}

/** Metadados de build do CMS (`GET /api/version`, issue #64) — público. */
export interface ApiVersionInfo {
  version: string;
  commit: string | null;
  builtAt: string | null;
  env: 'production' | 'development';
}

/** Tipo de item acionável da fila "Precisa de você" (Home). */
export type DashboardActionItemKind = 'review' | 'fix_rejected' | 'merge_pr';

/** Item da fila "Precisa de você" (`GET /api/dashboard/summary`). */
export interface DashboardActionItem {
  /** `content_revisions.id` da revisão pendente. */
  id: string;
  /** Espécie de pendência. */
  kind: DashboardActionItemKind;
  /** Título da revisão. */
  title: string;
  /** Tipo-alvo do rascunho (`DraftTargetType`). */
  targetType: string;
  /** Linha de apoio em pt-BR (só `users.name`, nunca e-mail). */
  subtitle: string;
  /** Id do rascunho (igual a `id`). */
  draftId: string;
  /** Número do Pull Request em `publish_requests`, quando houver. */
  prNumber: number | null;
  /** URL do Pull Request em `publish_requests`, quando houver. */
  prUrl: string | null;
  /** Última atualização (ISO-8601). */
  updatedAt: string;
}

/** Rascunho recente do próprio usuário (sem `bodyMdx`). */
export interface DashboardRecentDraft {
  /** `content_revisions.id`. */
  id: string;
  /** Título da revisão. */
  title: string;
  /** Tipo-alvo (`DraftTargetType`). */
  targetType: string;
  /** Status editorial (`EditorialStatus`). */
  status: string;
  /** Última atualização (ISO-8601). */
  updatedAt: string;
}

/** Evento da trilha editorial (`revision_events`) exibido na Home. */
export interface DashboardActivityItem {
  /** `revision_events.id`. */
  id: string;
  /** Nome público do ator (fallback "Equipe editorial"; nunca e-mail). */
  actorName: string;
  /** Rótulo pt-BR do evento. */
  summary: string;
  /** Título do rascunho/conteúdo relacionado. */
  context: string;
  /** Instante do evento (ISO-8601). */
  createdAt: string;
}

/** Resposta de `GET /api/dashboard/summary` (contrato interno do CMS, spec §2.2). */
export interface DashboardSummaryResponse {
  /** Instante de geração (ISO-8601 UTC). */
  generatedAt: string;
  /** Papel da sessão que originou o recorte. */
  role: string;
  /** KPIs consolidados (escopo por papel). */
  kpis: {
    /** Rascunhos ativos (`draft`/`in_review`/`changes_requested`). */
    activeDrafts: number;
    /** Rascunhos ativos criados nos últimos 7 dias. */
    activeDraftsDelta7d: number;
    /** Revisões em `in_review` no escopo da sessão. */
    inReviewCount: number;
    /** Revisões em `pr_open` no escopo da sessão. */
    openPrsCount: number;
    /** `content_items` publicados e não excluídos (global). */
    publishedCatalogCount: number;
  };
  /** Contadores dos badges da sidebar. */
  sidebarBadges: { drafts: number; review: number };
  /** Fila "Precisa de você" (máx. 6; ordem kind → updatedAt DESC). */
  actionItems: DashboardActionItem[];
  /** Rascunhos recentes do próprio usuário (máx. 5; updatedAt DESC). */
  recentDrafts: DashboardRecentDraft[];
  /** Atividade recente (máx. 6; fonte exclusiva `revision_events`). */
  recentActivity: DashboardActivityItem[];
}

/** Referência quebrada do Grafo de Conhecimento (sub-lista de `brokenReferences`). */
export interface DraftGraphBrokenReference {
  sourceSlug: string;
  sourceType: string;
  field: string;
  targetSlug: string;
  reason: string;
}

/**
 * Relatório de integridade do Grafo de Conhecimento
 * (`POST /api/drafts/:id/validate-graph`, issue #15).
 *
 * `ok === false` bloqueia a aprovação na aba Checklist. As sub-listas existem
 * por paridade com o relatório do site (`services/graph-integrity.ts`); a UI
 * consome `ok` e `errors`.
 */
export interface DraftGraphReport {
  ok: boolean;
  errors: { code: string; message: string; field: string; slug: string; sourceSlug?: string }[];
  duplicateSlugs: string[];
  brokenReferences: DraftGraphBrokenReference[];
  prerequisiteCycles: string[][];
}

/**
 * Busca a versão do CMS (`GET /api/version`, issue #64). **Não** usa `requestJson`
 * de propósito: a rota é pública e uma falha (offline/5xx) não pode acionar
 * `notifyAuthFailure` (que deslogaria o usuário por um erro de metadado acessório).
 * Devolve `null` em qualquer falha — o rodapé apenas se esconde.
 */
export async function fetchApiVersion(): Promise<ApiVersionInfo | null> {
  try {
    const res = await fetch('/api/version');
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as ApiVersionInfo | null;
    if (!data || typeof data.version !== 'string') return null;
    return data;
  } catch {
    return null;
  }
}

/** Erro de API normalizado (`status`/`code`/`fieldErrors`/`details`) lançado por `cmsApi`. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fieldErrors?: Record<string, string[]>;
  /**
   * Corpo cru da resposta de erro. Usado pelo fluxo de publicação para ler
   * `outputSummary` (422 do `astro check`) e `errors` (409 do grafo) sem perder
   * detalhes que não cabem em `fieldErrors`.
   */
  readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    fieldErrors?: Record<string, string[]>,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
    this.details = details;
  }
}

type AuthFailureListener = (error: ApiError) => void;
const authFailureListeners = new Set<AuthFailureListener>();

/**
 * Indica se o erro significa sessão inválida (deve limpar a sessão e ir ao login):
 * `401`, ou `403` com `USER_INACTIVE`/`USER_NOT_PROVISIONED`.
 *
 * @param error Erro normalizado da API.
 * @returns `true` quando a sessão não é mais válida.
 */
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

/**
 * Registra um listener acionado quando um request detecta sessão inválida
 * (o app usa isso para limpar a sessão e redirecionar ao login).
 *
 * @param listener Callback invocado com o `ApiError`.
 * @returns Função para remover o listener.
 */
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
      data,
    );
    if (path !== '/api/auth/dev-login') {
      notifyAuthFailure(apiError);
    }
    throw apiError;
  }
  return data as T;
}

/** Rótulos amigáveis para campos técnicos do contrato de mídia (nunca expor o nome cru). */
const MEDIA_FIELD_LABELS: Record<string, string> = {
  widthPx: 'Largura',
  heightPx: 'Altura',
};

/** Mensagens amigáveis para códigos de erro de upload de mídia. */
const MEDIA_UPLOAD_FRIENDLY_MESSAGES: Record<string, string> = {
  INVALID_DIMENSIONS:
    'Não foi possível validar as dimensões da imagem (Largura/Altura). Verifique o arquivo e tente novamente.',
};

/**
 * Traduz a mensagem de erro do upload para uma versão amigável em pt-BR, sem
 * expor nomes crus de campo (`widthPx`/`heightPx`). Códigos conhecidos usam a
 * mensagem mapeada; os demais mantêm a mensagem do backend como fallback.
 */
export function friendlyMediaUploadMessage(code: string, fallback: string): string {
  return MEDIA_UPLOAD_FRIENDLY_MESSAGES[code] ?? fallback;
}

/** Reescreve `fieldErrors` de mídia para os rótulos amigáveis (Largura/Altura). */
function prettyMediaFieldErrors(
  fieldErrors?: Record<string, string[]>,
): Record<string, string[]> | undefined {
  if (!fieldErrors) return undefined;
  const result: Record<string, string[]> = {};
  for (const [key, messages] of Object.entries(fieldErrors)) {
    result[MEDIA_FIELD_LABELS[key] ?? key] = messages;
  }
  return result;
}

/**
 * Tipo de mídia que exige dimensões no publish (`widthPx`/`heightPx`). Espelha
 * `REQUIRES_DIMENSIONS_KINDS` do backend (`media-publish.ts`).
 */
function fileRequiresDimensions(file: File): boolean {
  const descriptor = detectMediaDescriptor(file.name, file.type);
  return descriptor?.kind === 'image' || descriptor?.kind === 'gif';
}

/**
 * Mensagens amigáveis (pt-BR) para os códigos de erro do fluxo de publicação via
 * PR (`POST /api/drafts/:id/publish`). A UI nunca expõe o código cru nem nomes de
 * campo do schema; os detalhes técnicos (saída do `astro check`, problemas do
 * grafo) entram como lista separada.
 */
const PUBLISH_FRIENDLY_MESSAGES: Record<string, string> = {
  ASTRO_CHECK_FAILED:
    'A verificação do site (`astro check`) falhou. Nenhum Pull Request foi aberto — corrija os erros e publique novamente.',
  GRAPH_INTEGRITY:
    'O Grafo de Conhecimento tem referências inválidas. Nada foi enviado ao repositório — corrija os problemas e publique novamente.',
  PUBLISHER_NOT_CONFIGURED:
    'O motor de publicação (Git/GitHub) não está configurado no servidor. Nada foi publicado — avise o time técnico.',
  UNSUPPORTED_PUBLISH_TARGET:
    'A publicação automática via Pull Request está disponível apenas para as coleções editoriais nesta fase.',
  CONTENT_VALIDATION_ERROR: 'Corrija os erros de validação do conteúdo antes de publicar.',
  MEDIA_VALIDATION_ERROR:
    'Há pendências de mídia que impedem a publicação. Corrija e publique novamente.',
  DRAFT_NOT_FOUND: 'Rascunho não encontrado — ele pode ter sido removido ou arquivado.',
  // ADR-0010b — single-flight: já há um publish em voo para esta revisão.
  PUBLISH_IN_PROGRESS:
    'Já existe uma publicação em andamento para este rascunho. Aguarde ela concluir antes de publicar novamente.',
  // ADR-0010c — lease explícito: o branch editorial remoto divergiu do que se ia empurrar.
  PUBLISH_BRANCH_CONFLICT:
    'O branch de publicação divergiu no GitHub (outra publicação alterou ou removeu o mesmo branch). Nada foi sobrescrito — publique novamente para refazer o push.',
  // Push protection (secret scanning): o GitHub recusou o push por algo com cara de segredo.
  // O push é feito pelo GitHub App do CMS (sem identidade de usuário): a URL `unblock-secret`
  // gerada por ele só abre para quem fez o push — a microcopy manda refazer o push com a
  // própria identidade de quem tem privilégio de bypass, nunca "use a URL abaixo".
  // Fallback: o servidor escolhe a mensagem por `stage` (`push`, `pr` compensado, `pr` sem
  // compensação — `apps/api/src/git/push-protection.ts`) e ela vence
  // (`SERVER_AUTHORITATIVE_ERROR_CODES`); esta entrada só entra quando o corpo do 422
  // não traz `message`.
  PUBLISH_SECRET_SCANNING_BLOCKED:
    'O GitHub bloqueou a publicação porque o conteúdo contém algo com aparência de segredo (push protection). Nenhum Pull Request foi aberto — revise o conteúdo e remova o trecho que parece segredo. Se for um falso positivo: a URL de bypass devolvida pelo GitHub só abre para quem fez o push, e o push do publish é feito pelo GitHub App do CMS — quem tem privilégio de bypass precisa refazer o push com a própria identidade e abrir a URL gerada para o push dele; depois publique novamente.',
  // ADR-0010a — concorrência otimista: a revisão mudou desde que a aba carregou.
  // Nada foi enviado ao repositório; recarregar a versão e republicar resolve.
  STALE_DRAFT:
    'Este rascunho foi modificado em outra aba ou por outro colaborador depois que você o carregou. Recarregue a versão e publique novamente — nada foi enviado ao repositório.',
};

/** Mensagem amigável + detalhes acionáveis de um erro de publicação. */
export interface PublishErrorInfo {
  message: string;
  details: string[];
}

/** Extrai detalhes legíveis de um erro de publish (`bypassUrl`, `outputSummary`, `errors`). */
function extractPublishErrorDetails(error: ApiError): string[] {
  const details: string[] = [];

  // Push protection: a URL de bypass devolvida pelo GitHub vem antes dos demais detalhes —
  // rotulada como só-válida-para-quem-empurrou (o push do publish é do GitHub App, sem usuário).
  const bypassUrl = readErrorString(error.details, 'bypassUrl');
  if (bypassUrl) details.push(`URL de bypass (GitHub — só abre para quem fez o push): ${bypassUrl}`);

  const summary = error.details?.outputSummary;
  if (typeof summary === 'string' && summary.trim()) {
    for (const line of summary.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed) details.push(trimmed);
    }
  }

  const issues = error.details?.errors;
  if (Array.isArray(issues)) {
    for (const issue of issues) {
      if (issue && typeof issue === 'object') {
        const message = (issue as { message?: unknown }).message;
        if (typeof message === 'string' && message.trim()) details.push(message.trim());
      }
    }
  }

  return details.slice(0, 20);
}

/**
 * Códigos cuja `message` do servidor é **autoritativa**: o texto varia por estado que só
 * o backend conhece (ex.: `PUBLISH_SECRET_SCANNING_BLOCKED` — `stage: 'push'` × `'pr'`
 * com ou sem a branch compensada) e diz mais que a microcopy fixa da UI. Para eles,
 * `describePublishError` mostra a `message` do **corpo cru** (`error.details.message`)
 * quando o servidor a envia; a entrada de `PUBLISH_FRIENDLY_MESSAGES` fica só como
 * fallback (corpo sem `message` — o placeholder `Erro HTTP <status>` que o `requestJson`
 * monta não é texto do servidor).
 */
const SERVER_AUTHORITATIVE_ERROR_CODES: ReadonlySet<string> = new Set([
  'PUBLISH_SECRET_SCANNING_BLOCKED',
]);

/**
 * Traduz um `ApiError` do fluxo de publicação para uma mensagem amigável + lista
 * de detalhes. Cobre os códigos documentados no backend: 422 `ASTRO_CHECK_FAILED`,
 * 422 `PUBLISH_SECRET_SCANNING_BLOCKED` (mensagem do servidor por `stage`, lida do corpo
 * cru — a microcopy da UI só entra quando o 422 não traz `message` — com a URL de bypass
 * nos detalhes),
 * 409 `GRAPH_INTEGRITY`/`INVALID_STATUS_TRANSITION`, 503 `PUBLISHER_NOT_CONFIGURED`,
 * 400 de validação de conteúdo/mídia e o 502 de indisponibilidade do GitHub.
 *
 * @param error Erro normalizado do `cmsApi`.
 * @returns Mensagem pt-BR (a do servidor quando o código é autoritativo e o corpo traz
 *   `message`) e detalhes (vazios quando não há).
 * @example
 * ```ts
 * const body = {
 *   error: 'PUBLISH_SECRET_SCANNING_BLOCKED',
 *   message: 'o CMS removeu a branch e nenhum Pull Request foi aberto.',
 *   stage: 'pr',
 * };
 * describePublishError(new ApiError(422, body.error, body.message, undefined, body)).message;
 * // "o CMS removeu a branch e nenhum Pull Request foi aberto." — texto do servidor
 * ```
 */
export function describePublishError(error: ApiError): PublishErrorInfo {
  if (error.status === 502) {
    return {
      message:
        'Falha de comunicação com o GitHub (HTTP 502). Nada foi publicado — tente novamente em instantes.',
      details: extractPublishErrorDetails(error),
    };
  }
  // A mensagem do servidor vem do corpo cru (`details.message`): o `requestJson` troca o
  // corpo sem `message` pelo placeholder `Erro HTTP <status>`, que não é texto do servidor.
  const serverMessage = readErrorString(error.details, 'message')?.trim() ?? '';
  const useServerMessage =
    SERVER_AUTHORITATIVE_ERROR_CODES.has(error.code) && serverMessage !== '';
  return {
    message: useServerMessage
      ? serverMessage
      : (PUBLISH_FRIENDLY_MESSAGES[error.code] ?? error.message),
    details: extractPublishErrorDetails(error),
  };
}

/**
 * Traduz uma falha capturada no `catch` de um publish para o `PublishErrorInfo` do
 * banner de outcome (mensagem amigável + `details`, ex.: `bypassUrl`) — `null` quando
 * o erro não é um `ApiError`. Usada pelos painéis estruturais (navegação/rodapé/FAQ/
 * categorias) para compartilhar o vocabulário do publish de conteúdo (S2 do review do
 * PR #180) sem somar complexidade a cada painel.
 *
 * @param error Erro capturado no `catch` do publish.
 * @returns `{ message, details }` ou `null` (erro não normalizado pela API).
 * @example
 * ```ts
 * const body = { error: 'PUBLISH_SECRET_SCANNING_BLOCKED', message: 'Nada foi enviado ao repositório.', stage: 'push' };
 * const info = toPublishErrorInfo(new ApiError(422, body.error, body.message, undefined, body));
 * info?.message; // "Nada foi enviado ao repositório." — texto do servidor
 * ```
 */
export function toPublishErrorInfo(error: unknown): PublishErrorInfo | null {
  return error instanceof ApiError ? describePublishError(error) : null;
}

/**
 * Conflito acionável (HTTP `409`) do fluxo de publish, normalizado para a UI
 * (ADR-0010d). Três desfechos distintos, cada um com uma ação própria:
 *
 * - `stale_draft` — outra aba/pessoa salvou primeiro (`STALE_DRAFT`); o operador
 *   precisa **recarregar** a versão atual antes de republicar;
 * - `publish_in_progress` — já há um publish em voo para a mesma revisão
 *   (`PUBLISH_IN_PROGRESS`); o operador deve **aguardar** e atualizar o status;
 * - `branch_conflict` — o branch editorial remoto divergiu (`PUBLISH_BRANCH_CONFLICT`).
 *
 * Distinto de `describePublishError` (mensagem genérica): aqui o contrato traz
 * campos estruturados (`lastEditedBy`/`lastEditedAt`, `startedAt`) que a UI usa
 * para montar o banner acionável com "quem/quando".
 */
export type PublishConflict =
  | {
      kind: 'stale_draft';
      /** Versão atual da revisão no servidor (quando informada no corpo). */
      currentVersion: number | null;
      /** Quem editou por último (quando informado). */
      lastEditedBy: string | null;
      /** Quando foi a última edição, ISO 8601 (quando informado). */
      lastEditedAt: string | null;
    }
  | {
      kind: 'publish_in_progress';
      /** Início do publish em voo, ISO 8601 (quando informado). */
      startedAt: string | null;
    }
  | {
      kind: 'branch_conflict';
      /** Subcódigo estável do push (`BRANCH_CONFLICT`), quando informado. */
      subcode: string | null;
    };

/** Lê uma string não-vazia de um campo do corpo de erro, ou `null`. */
function readErrorString(
  source: Record<string, unknown> | undefined,
  key: string,
): string | null {
  const value = source?.[key];
  return typeof value === 'string' && value.trim() ? value : null;
}

/**
 * Traduz um `ApiError` do publish para um `PublishConflict` estruturado, quando o
 * código é um dos três `409` de conflito do ADR-0010. Devolve `null` para os
 * demais erros (ficam a cargo de `describePublishError`).
 *
 * @param error Erro normalizado do `cmsApi`.
 * @returns Conflito estruturado ou `null` quando não é um `409` acionável conhecido.
 */
export function describePublishConflict(error: ApiError): PublishConflict | null {
  if (error.status !== 409) return null;
  const details = error.details;

  if (error.code === 'STALE_DRAFT') {
    const currentVersion = details?.currentVersion;
    return {
      kind: 'stale_draft',
      currentVersion:
        typeof currentVersion === 'number' && Number.isInteger(currentVersion)
          ? currentVersion
          : null,
      lastEditedBy: readErrorString(details, 'lastEditedBy'),
      lastEditedAt: readErrorString(details, 'lastEditedAt'),
    };
  }

  if (error.code === 'PUBLISH_IN_PROGRESS') {
    return { kind: 'publish_in_progress', startedAt: readErrorString(details, 'startedAt') };
  }

  if (error.code === 'PUBLISH_BRANCH_CONFLICT') {
    return { kind: 'branch_conflict', subcode: readErrorString(details, 'subcode') };
  }

  return null;
}

/**
 * Resolve a versão da revisão a enviar no `expectedVersion` do publish (ADR-0010a).
 *
 * A tela já tem a revisão carregada (`Draft.version`, hidratado pelo backend); quando
 * ela não vier no payload, lê a versão no fetch do rascunho — o contrato do publish
 * exige o campo (sem ele a rota responde 400 `VALIDATION_ERROR`).
 *
 * @param draftId Id da revisão a publicar.
 * @param loadedVersion Versão já carregada na tela (quando disponível).
 * @returns A versão da revisão a declarar como "carregada" no publish.
 * @throws {ApiError} Quando a versão não pode ser determinada (o rascunho precisa ser recarregado).
 */
export async function resolvePublishExpectedVersion(
  draftId: string,
  loadedVersion?: number,
): Promise<number> {
  if (typeof loadedVersion === 'number' && Number.isInteger(loadedVersion) && loadedVersion > 0) {
    return loadedVersion;
  }

  const { draft } = await cmsApi.getDraft(draftId);
  if (typeof draft.version !== 'number' || !Number.isInteger(draft.version) || draft.version <= 0) {
    throw new ApiError(
      500,
      'DRAFT_VERSION_UNAVAILABLE',
      'Não foi possível ler a versão da revisão para publicar. Recarregue o rascunho e tente novamente.',
    );
  }
  return draft.version;
}

/**
 * Lê `widthPx`/`heightPx` de uma imagem/GIF no cliente usando `createImageBitmap`
 * (com fallback para `Image.onload`). Retorna `null` quando as dimensões não podem
 * ser lidas (arquivo corrompido, formato não decodificável, ambiente sem suporte)
 * — o upload nunca é bloqueado por isso; o gate autoritativo é o publish.
 */
export async function readImageDimensions(
  file: File,
): Promise<{ widthPx: number; heightPx: number } | null> {
  const valid = (width: number, height: number) =>
    Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0;

  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      const dims = valid(bitmap.width, bitmap.height)
        ? { widthPx: bitmap.width, heightPx: bitmap.height }
        : null;
      bitmap.close?.();
      if (dims) return dims;
    } catch {
      // Segue para o fallback via elemento <img>.
    }
  }

  if (typeof Image === 'undefined' || typeof URL === 'undefined') return null;

  return new Promise((resolve) => {
    let objectUrl: string;
    try {
      objectUrl = URL.createObjectURL(file);
    } catch {
      resolve(null);
      return;
    }
    const img = new Image();
    const finish = (result: { widthPx: number; heightPx: number } | null) => {
      URL.revokeObjectURL(objectUrl);
      resolve(result);
    };
    img.onload = () =>
      finish(
        valid(img.naturalWidth, img.naturalHeight)
          ? { widthPx: img.naturalWidth, heightPx: img.naturalHeight }
          : null,
      );
    img.onerror = () => finish(null);
    img.src = objectUrl;
  });
}

/**
 * Monta a query string de `GET /api/drafts` (filtros + paginação). Extraído para
 * manter `listDrafts` simples (regra de complexidade do ESLint; Fase 6 / #70).
 */
function buildDraftsQuery(params?: {
  status?: EditorialStatus;
  targetType?: string;
  mine?: boolean;
  onlyDeleted?: boolean;
  includeDeleted?: boolean;
  limit?: number;
  offset?: number;
}): string {
  const qs = new URLSearchParams();
  // Só inclui o parâmetro quando ele é relevante (não-undefined/vazio/false).
  const set = (key: string, value: string | number | boolean | undefined) => {
    if (value !== undefined && value !== false && value !== '') qs.set(key, String(value));
  };
  set('status', params?.status);
  set('targetType', params?.targetType);
  set('mine', params?.mine);
  set('onlyDeleted', params?.onlyDeleted);
  set('includeDeleted', params?.includeDeleted);
  set('limit', params?.limit);
  set('offset', params?.offset);
  const encoded = qs.toString();
  return encoded ? `?${encoded}` : '';
}

/**
 * Cliente tipado da API do CMS: um método por endpoint, todos devolvendo as
 * formas de resposta já usadas pelas telas. Erros viram `ApiError` (disparando
 * `onAuthFailure` em sessão inválida, exceto o `dev-login`).
 *
 * @example
 * ```ts
 * const { drafts } = await cmsApi.listDrafts({ status: 'in_review' });
 * const { pr } = await cmsApi.publishDraft(id);
 * ```
 */
export const cmsApi = {
  health: () => requestJson<{ status: string }>('/api/health'),
  me: () => requestJson<MeResponse>('/api/me'),
  /** Resumo da Home (`GET /api/dashboard/summary`, sem parâmetros — escopo da sessão). */
  getDashboardSummary: () => requestJson<DashboardSummaryResponse>('/api/dashboard/summary'),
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
    /** Máximo de itens por página (`1..500`; default do backend: 100). */
    limit?: number;
    /** Itens ignorados a partir do início (`>= 0`). */
    offset?: number;
  }) => {
    const suffix = buildDraftsQuery(params);
    return requestJson<{ drafts: DraftListItem[] }>(`/api/drafts${suffix}`);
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

  /**
   * Diff determinístico do rascunho × versão publicada (`GET /api/drafts/:id/diff`,
   * issue #15) — alimenta a aba **Comparação**. Calculado no servidor (spec R8):
   * a UI só renderiza.
   */
  getDraftDiff: (id: string) => requestJson<DraftDiff>(`/api/drafts/${id}/diff`),

  /**
   * Cria comentário interno na thread do rascunho (`POST /api/drafts/:id/comments`,
   * issue #15). `parentCommentId` responde a outro comentário **do mesmo** rascunho
   * e `fieldPath` ancora a observação em um campo (`title`/`bodyMdx`/`payload`).
   */
  createReviewComment: (id: string, input: CreateReviewCommentInput) =>
    requestJson<{ comment: ReviewComment }>(`/api/drafts/${id}/comments`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  /**
   * Marca um comentário como resolvido (`POST /api/drafts/:id/comments/:commentId/resolve`,
   * issue #15). Idempotente no servidor; a UI substitui o item pelo estado devolvido.
   */
  resolveReviewComment: (id: string, commentId: string) =>
    requestJson<{ comment: ReviewComment }>(
      `/api/drafts/${id}/comments/${encodeURIComponent(commentId)}/resolve`,
      { method: 'POST' },
    ),

  /**
   * Valida o Grafo de Conhecimento do rascunho (`POST /api/drafts/:id/validate-graph`,
   * issue #15) — item C2 do checklist editorial. Alvos estruturais do Webmaster
   * respondem `400 UNSUPPORTED_VALIDATION_TARGET`; a UI não chama nesses casos.
   */
  validateDraftGraph: (id: string) =>
    requestJson<DraftGraphReport>(`/api/drafts/${id}/validate-graph`, { method: 'POST' }),

  /**
   * Reconcilia o estado do PR já aberto com o GitHub (`POST /api/drafts/:id/sync-pr`,
   * role `revisor`/`webmaster`) — é o "Atualizar status" do card de PR/CI. O CMS
   * não recebe check-runs ao vivo (spec R14), então este é o caminho honesto.
   */
  syncDraftPr: (id: string) =>
    requestJson<{ pr: { number: number; url: string; merged: boolean }; status: EditorialStatus }>(
      `/api/drafts/${id}/sync-pr`,
      { method: 'POST' },
    ),
  restoreDraft: (id: string) =>
    requestJson<{ draft: Draft }>(`/api/drafts/${id}/restore`, {
      method: 'POST',
    }),
  publishDraft: (id: string, expectedVersion: number) =>
    requestJson<{
      published: boolean;
      branchName: string;
      relativePath: string;
      commitSha: string;
      pr: { number: number; url: string };
    }>(`/api/drafts/${id}/publish`, {
      method: 'POST',
      // ADR-0010a — concorrência otimista: o servidor compara a versão que o cliente
      // carregou com a versão atual da revisão e recusa (409 `STALE_DRAFT`) quando a
      // aba está desatualizada. Sem o campo a rota responde 400 `VALIDATION_ERROR`.
      body: JSON.stringify({ expectedVersion }),
    }),

  /**
   * Dispara o sync do acervo publicado (`POST /api/site/sync`).
   *
   * `catalog` só vem quando o backend tem banco configurado — o CMS calcula o
   * resumo 4FN (`syncedItems` + `byType`) para a UI exibir a contagem real no
   * feedback de sucesso. A UI trata a ausência do campo com um fallback.
   */
  syncSite: () =>
    requestJson<{
      synced: boolean;
      headSha: string;
      catalog?: { syncedItems: number; byType?: Partial<Record<ContentType, number>> };
    }>('/api/site/sync', { method: 'POST' }),
  listSiteContent: (type: ContentType) =>
    requestJson<{ items: SiteContentSummary[]; synced: boolean }>(`/api/site/content/${type}`),
  getSiteContent: (type: ContentType, slug: string) =>
    requestJson<{ entry: SiteContentEntry }>(`/api/site/content/${type}/${encodeURIComponent(slug)}`),

  /**
   * Lê o estado REAL do modo manutenção (`GET /api/webmaster/maintenance`).
   *
   * A fonte de verdade é a regra na Cloudflare: `configured: false` (sem as envs)
   * devolve `{ enabled: null, configured: false }` sem erro; quando configurado,
   * `enabled` reflete a regra no ar. Erros 502/503 viram `ApiError` (com `hint`/`cfCode`).
   */
  getMaintenance: () =>
    requestJson<{ enabled: boolean | null; configured: boolean; ruleId?: string }>(
      '/api/webmaster/maintenance',
    ),
  /**
   * Alterna o modo manutenção (`POST /api/webmaster/maintenance/toggle`, webmaster-only).
   *
   * `confirm: true` é exigido pelo contrato da rota. Devolve o estado novo; o
   * chamador deve **reler** `getMaintenance()` para exibir o estado real (sem otimismo cego).
   */
  toggleMaintenance: (enabled: boolean) =>
    requestJson<{ enabled: boolean; configured: boolean; ruleId?: string; updatedAt?: string }>(
      '/api/webmaster/maintenance/toggle',
      { method: 'POST', body: JSON.stringify({ enabled, confirm: true }) },
    ),

  /**
   * Lista os menus de navegação (`GET /api/webmaster/navigation/menus`).
   */
  listNavigationMenus: () =>
    requestJson<{ menus: NavigationMenuDto[] }>('/api/webmaster/navigation/menus'),
  /** Lista os itens de um menu (`GET /api/webmaster/navigation/items?menuId=`). */
  listNavigationItems: (menuId: string) =>
    requestJson<{ items: NavigationItemDto[] }>(
      `/api/webmaster/navigation/items?menuId=${encodeURIComponent(menuId)}`,
    ),
  /** Cria um item (`POST /api/webmaster/navigation/items`, webmaster-only). */
  createNavigationItem: (input: CreateNavigationItemInput) =>
    requestJson<{ item: NavigationItemDto }>('/api/webmaster/navigation/items', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  /** Atualiza um item (`PATCH /api/webmaster/navigation/items/:id`, webmaster-only). */
  updateNavigationItem: (id: string, input: UpdateNavigationItemInput) =>
    requestJson<{ item: NavigationItemDto }>(
      `/api/webmaster/navigation/items/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(input) },
    ),
  /** Remove um item (soft delete, webmaster-only). */
  deleteNavigationItem: (id: string) =>
    requestJson<{ deleted: boolean; softDeleted?: boolean; id: string; deletedAt?: string }>(
      `/api/webmaster/navigation/items/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    ),
  /**
   * Publica o cabeçalho/menus via Pull Request (`POST /api/webmaster/navigation/publish`,
   * webmaster-only): gera `src/data/navigation.ts` e abre o PR no repositório `site`.
   */
  publishNavigation: (menuCode: string) =>
    requestJson<{
      published: boolean;
      menuCode: string;
      branchName: string;
      relativePath: string;
      commitSha: string;
      pr: { number: number; url: string };
    }>('/api/webmaster/navigation/publish', {
      method: 'POST',
      body: JSON.stringify({ menuCode }),
    }),

  /**
   * Lista configurações institucionais (`GET /api/webmaster/settings?group=`).
   * Usado pelo editor de Rodapé (#13) para os textos de licença/avisos.
   */
  listSiteSettings: (group?: string) =>
    requestJson<{ settings: SiteSettingDto[] }>(
      `/api/webmaster/settings${group ? `?group=${encodeURIComponent(group)}` : ''}`,
    ),
  /**
   * Cria/atualiza uma configuração (`PUT /api/webmaster/settings/:key`, webmaster-only).
   */
  upsertSiteSetting: (
    key: string,
    input: { groupCode: string; valueType: string; valueText: string; description?: string },
  ) =>
    requestJson<{ setting: SiteSettingDto }>(
      `/api/webmaster/settings/${encodeURIComponent(key)}`,
      { method: 'PUT', body: JSON.stringify(input) },
    ),
  /**
   * Publica o rodapé via Pull Request (`POST /api/webmaster/footer/publish`,
   * webmaster-only): gera `src/data/footer.ts` e abre o PR no repositório `site`.
   */
  publishFooter: () =>
    requestJson<{
      published: boolean;
      menuCode: string;
      branchName: string;
      relativePath: string;
      commitSha: string;
      pr: { number: number; url: string };
    }>('/api/webmaster/footer/publish', { method: 'POST', body: JSON.stringify({}) }),

  /**
   * Lista as categorias do catálogo (`GET /api/catalog/categories`). Usado pelo
   * editor de Categorias do Atlas (#14).
   */
  listCategories: () => requestJson<{ categories: CategoryDto[] }>('/api/catalog/categories'),
  /** Atualiza uma categoria (`PATCH /api/catalog/categories/:id`, webmaster-only). */
  updateCategory: (id: string, input: UpdateCategoryInput) =>
    requestJson<{ category: CategoryDto }>(`/api/catalog/categories/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  /** Arquiva uma categoria (soft delete, webmaster-only; 409 se referenciada). */
  deleteCategory: (id: string) =>
    requestJson<{ deleted: boolean; softDeleted?: boolean; id: string; deletedAt?: string }>(
      `/api/catalog/categories/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    ),
  /**
   * Publica os metadados das categorias via Pull Request
   * (`POST /api/webmaster/categories/publish`, webmaster-only): gera
   * `src/data/category-meta.ts` e abre o PR no repositório `site`.
   */
  publishCategories: () =>
    requestJson<{
      published: boolean;
      branchName: string;
      relativePath: string;
      commitSha: string;
      pr: { number: number; url: string };
    }>('/api/webmaster/categories/publish', { method: 'POST', body: JSON.stringify({}) }),

  /** Lista os grupos de FAQ (`GET /api/webmaster/faq/groups`). */
  listFaqGroups: () => requestJson<{ groups: FaqGroupDto[] }>('/api/webmaster/faq/groups'),
  /** Cria um grupo de FAQ (`POST /api/webmaster/faq/groups`, webmaster-only). */
  createFaqGroup: (input: CreateFaqGroupInput) =>
    requestJson<{ group: FaqGroupDto }>('/api/webmaster/faq/groups', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  /** Atualiza um grupo de FAQ (`PATCH /api/webmaster/faq/groups/:id`, webmaster-only). */
  updateFaqGroup: (id: string, input: UpdateFaqGroupInput) =>
    requestJson<{ group: FaqGroupDto }>(`/api/webmaster/faq/groups/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  /** Arquiva um grupo de FAQ (soft delete, webmaster-only; 409 se tiver perguntas). */
  deleteFaqGroup: (id: string) =>
    requestJson<{ deleted: boolean; softDeleted?: boolean; id: string; deletedAt?: string }>(
      `/api/webmaster/faq/groups/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    ),
  /** Lista as perguntas de FAQ (`GET /api/webmaster/faq/items?groupId=`). */
  listFaqItems: (groupId?: string) =>
    requestJson<{ items: FaqItemDto[] }>(
      `/api/webmaster/faq/items${groupId ? `?groupId=${encodeURIComponent(groupId)}` : ''}`,
    ),
  /** Cria uma pergunta (`POST /api/webmaster/faq/items`, webmaster-only). */
  createFaqItem: (input: CreateFaqItemInput) =>
    requestJson<{ item: FaqItemDto }>('/api/webmaster/faq/items', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  /** Atualiza uma pergunta (`PATCH /api/webmaster/faq/items/:id`, webmaster-only). */
  updateFaqItem: (id: string, input: UpdateFaqItemInput) =>
    requestJson<{ item: FaqItemDto }>(`/api/webmaster/faq/items/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  /** Arquiva uma pergunta (soft delete, webmaster-only). */
  deleteFaqItem: (id: string) =>
    requestJson<{ deleted: boolean; softDeleted?: boolean; id: string; deletedAt?: string }>(
      `/api/webmaster/faq/items/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    ),
  /**
   * Publica o FAQ via Pull Request (`POST /api/webmaster/faq/publish`,
   * webmaster-only): gera `src/data/faq.ts` e abre o PR no repositório `site`.
   */
  publishFaq: () =>
    requestJson<{
      published: boolean;
      branchName: string;
      relativePath: string;
      commitSha: string;
      pr: { number: number; url: string };
    }>('/api/webmaster/faq/publish', { method: 'POST', body: JSON.stringify({}) }),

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

    // Etapa 0.9 (#44) — imagens/GIFs exigem dimensões no publish; enviamos
    // `widthPx`/`heightPx` já no upload (nunca para áudio/vídeo/documentos).
    // Falha ao ler dimensões NÃO bloqueia o upload: o gate autoritativo é o publish.
    if (fileRequiresDimensions(file)) {
      const dimensions = await readImageDimensions(file);
      if (dimensions) {
        formData.append('widthPx', String(dimensions.widthPx));
        formData.append('heightPx', String(dimensions.heightPx));
      }
    }

    const res = await fetch('/api/media', {
      method: 'POST',
      body: formData,
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const code = typeof data.error === 'string' ? data.error : 'UPLOAD_ERROR';
      const rawMessage =
        typeof data.message === 'string' ? data.message : `Erro HTTP ${res.status}`;
      const apiError = new ApiError(
        res.status,
        code,
        friendlyMediaUploadMessage(code, rawMessage),
        prettyMediaFieldErrors(data.fieldErrors as Record<string, string[]> | undefined),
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
