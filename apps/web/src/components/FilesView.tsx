import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import {
  Copy,
  Download,
  FileAudio,
  FileText,
  FileVideo,
  FolderOpen,
  Image as ImageIcon,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ACCEPTED_UPLOAD_EXTENSIONS,
  formatFileSize,
  MEDIA_KIND_LABELS,
  MEDIA_KINDS,
  type MediaAsset,
  type MediaKind,
  type User,
} from '@estudemarxismo/shared';
import { ApiError, cmsApi } from '../lib/api.js';
import {
  readFilesViewMode,
  writeFilesViewMode,
  type FilesViewMode,
} from '../lib/shell-preferences.js';
import { FilterBar, FormField, InlineConfirm, SegmentedRadioGroup } from './forms/index.js';
import { useToast } from './ToastProvider.js';
import { IconActionButton } from './ui/IconActionButton.js';

interface FilesViewProps {
  currentUser: User;
}

/** Opções do seletor `Blocos | Lista` (R10 / UX §4). */
const VIEW_MODE_OPTIONS: { value: FilesViewMode; label: string }[] = [
  { value: 'grid', label: 'Blocos' },
  { value: 'list', label: 'Lista' },
];

/** Ícone do tipo de mídia (usado no metadado e na lista). */
function KindIcon({ kind }: { kind: MediaKind }) {
  if (kind === 'image' || kind === 'gif') {
    return <ImageIcon className="h-3 w-3 shrink-0" aria-hidden="true" />;
  }
  if (kind === 'video') return <FileVideo className="h-3 w-3 shrink-0" aria-hidden="true" />;
  if (kind === 'audio') return <FileAudio className="h-3 w-3 shrink-0" aria-hidden="true" />;
  return <FileText className="h-3 w-3 shrink-0" aria-hidden="true" />;
}

/** Ações de um arquivo (copiar link, baixar, excluir/restaurar ou confirmação inline). */
function AssetActions({
  asset,
  viewingTrash,
  canDelete,
  confirming,
  onRestore,
  onCopyUrl,
  onRequestDelete,
  onConfirmDelete,
  onCancelDelete,
}: {
  asset: MediaAsset;
  viewingTrash: boolean;
  canDelete: boolean;
  confirming: boolean;
  onRestore: () => void;
  onCopyUrl: () => void;
  onRequestDelete: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
}) {
  if (viewingTrash) {
    return canDelete ? (
      <IconActionButton icon={RotateCcw} label="Restaurar" tone="success" onClick={onRestore} />
    ) : null;
  }
  if (confirming) {
    return (
      <InlineConfirm
        message="Mover para lixeira?"
        confirmLabel="Mover para a lixeira"
        cancelLabel="Cancelar"
        onConfirm={onConfirmDelete}
        onCancel={onCancelDelete}
        className="w-full"
      />
    );
  }
  return (
    <>
      <IconActionButton icon={Copy} label="Copiar link" onClick={onCopyUrl} />
      <IconActionButton
        icon={Download}
        label="Baixar"
        href={`${asset.url}?download=1`}
      />
      {canDelete && (
        <IconActionButton
          icon={Trash2}
          label="Mover para a lixeira"
          tone="danger"
          onClick={onRequestDelete}
        />
      )}
    </>
  );
}

/**
 * Arquivos e Mídia — biblioteca central de uploads (`GET/POST /api/media`).
 *
 * Redesign #198 (R10 / UX §0.1 tela 07): título `Arquivos e Mídia`, filtros lado a
 * lado à esquerda e seletor segmentado `Blocos | Lista` à direita (preferência em
 * `localStorage['cms.files.viewMode']`, fallback `grid`), skeleton compatível com o
 * modo ativo e ações de linha em `IconActionButton` com tooltip acessível. Upload,
 * filtros por tipo, busca, exclusão lógica e restauração são preservados.
 *
 * @param props Usuário da sessão (dono das permissões de exclusão do arquivo).
 * @returns A tela da biblioteca de arquivos.
 * @example
 * ```tsx
 * <FilesView currentUser={user} />
 * ```
 */
export function FilesView({ currentUser }: FilesViewProps) {
  const { notify } = useToast();
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [selectedKind, setSelectedKind] = useState<MediaKind | 'all' | 'deleted'>('all');
  const [viewMode, setViewMode] = useState<FilesViewMode>(() => readFilesViewMode());
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [uploadAltText, setUploadAltText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const viewingTrash = selectedKind === 'deleted';

  const loadAssets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await cmsApi.listMedia(viewingTrash ? { onlyDeleted: true } : undefined);
      setAssets(res.assets);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível carregar os arquivos.');
    } finally {
      setLoading(false);
    }
  }, [viewingTrash]);

  useEffect(() => {
    void loadAssets();
  }, [loadAssets]);

  function handleViewModeChange(next: FilesViewMode) {
    setViewMode(next);
    writeFilesViewMode(next);
  }

  async function handleUploadFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setUploading(true);
    setError(null);
    let uploadedCount = 0;

    for (const file of files) {
      try {
        const { asset } = await cmsApi.uploadMedia(file, uploadAltText);
        setAssets((prev) => [asset, ...prev]);
        uploadedCount += 1;
      } catch (err) {
        const msg =
          err instanceof ApiError
            ? `${file.name}: ${err.message}`
            : `Falha ao enviar "${file.name}".`;
        setError(msg);
        notify({ message: msg, tone: 'error' });
      }
    }

    if (uploadedCount > 0) {
      setUploadAltText('');
      notify({
        message:
          uploadedCount === 1
            ? 'Arquivo enviado com sucesso para a biblioteca.'
            : `${uploadedCount} arquivos enviados com sucesso.`,
        tone: 'success',
      });
    }

    setUploading(false);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length) {
      void handleUploadFiles(e.dataTransfer.files);
    }
  }

  async function handleDelete(asset: MediaAsset) {
    setError(null);
    try {
      await cmsApi.deleteMedia(asset.id);
      setAssets((prev) => prev.filter((item) => item.id !== asset.id));
      setConfirmDeleteId(null);
      notify({
        message: `Arquivo "${asset.originalName}" movido para a lixeira (preservado no armazenamento).`,
        tone: 'info',
      });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Falha ao excluir arquivo.';
      setError(msg);
      notify({ message: msg, tone: 'error' });
    }
  }

  async function handleRestore(asset: MediaAsset) {
    setError(null);
    try {
      await cmsApi.restoreMedia(asset.id);
      setAssets((prev) => prev.filter((item) => item.id !== asset.id));
      notify({
        message: `Arquivo "${asset.originalName}" restaurado com sucesso.`,
        tone: 'success',
      });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Falha ao restaurar arquivo.';
      setError(msg);
      notify({ message: msg, tone: 'error' });
    }
  }

  async function handleCopyUrl(asset: MediaAsset) {
    try {
      await navigator.clipboard?.writeText(asset.url);
      notify({ message: `Link de "${asset.originalName}" copiado.`, tone: 'success' });
    } catch {
      notify({ message: `URL do arquivo: ${asset.url}`, tone: 'info' });
    }
  }

  const countsByKind = MEDIA_KINDS.reduce(
    (acc, kind) => {
      acc[kind] = assets.filter((item) => item.kind === kind).length;
      return acc;
    },
    {} as Record<MediaKind, number>,
  );

  const filtered = assets.filter((item) => {
    if (selectedKind !== 'all' && selectedKind !== 'deleted' && item.kind !== selectedKind) {
      return false;
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        item.originalName.toLowerCase().includes(q) ||
        item.filename.toLowerCase().includes(q) ||
        item.extension.toLowerCase().includes(q) ||
        item.altText.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const canDeleteAsset = (asset: MediaAsset): boolean =>
    asset.uploadedBy === currentUser.id ||
    currentUser.role === 'revisor' ||
    currentUser.role === 'webmaster';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--ink)]">
            Arquivos e Mídia
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Imagens e documentos PDF disponíveis para uso nos conteúdos do portal.
          </p>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-hover)]">
          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{uploading ? 'Enviando…' : 'Enviar arquivo'}</span>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            aria-label="Enviar arquivo para a biblioteca"
            accept={ACCEPTED_UPLOAD_EXTENSIONS}
            disabled={uploading}
            onChange={(e) => {
              if (e.target.files?.length) {
                void handleUploadFiles(e.target.files);
                e.target.value = '';
              }
            }}
            className="visually-hidden"
          />
        </label>
      </div>

      {/* Área de legenda/alt-text opcional + arrastar e soltar */}
      <div className="cms-card space-y-3 p-4">
        <FormField
          id="files-upload-alt"
          label="Legenda / texto alternativo para o próximo envio"
          hint="Opcional — melhora a acessibilidade das imagens e já preenche a legenda ao inserir no editor."
        >
          <input
            id="files-upload-alt"
            type="text"
            disabled={uploading}
            value={uploadAltText}
            onChange={(e) => setUploadAltText(e.target.value)}
            placeholder="Ex.: Barricada da Comuna de Paris (1871) ou Caderno de Estudos em PDF"
            className="cms-input"
          />
        </FormField>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`rounded-xl border border-dashed px-5 py-4 text-center text-xs transition-colors ${
            dragging
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'border-[var(--border-control)] bg-[var(--surface-card)] text-[var(--ink-muted)]'
          }`}
        >
          Arraste e solte arquivos aqui ou clique em <strong>Enviar arquivo</strong> — suporta imagens
          (JPG, PNG, WebP, AVIF), GIFs animados, áudios (MP3, OGG, WAV, M4A), vídeos (MP4, WebM, MOV)
          e documentos (PDF, PPT/PPTX, DOC/DOCX, XLS/XLSX, ODT, EPUB, ZIP).
        </div>
      </div>

      <div className="cms-card overflow-hidden">
        {/* Abas de filtro por categoria de mídia */}
        <div
          role="tablist"
          aria-label="Filtrar arquivos por tipo"
          className="flex items-center gap-1 overflow-x-auto border-b border-[var(--border-hairline)] bg-[var(--surface-card)] px-4"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedKind === 'all'}
            onClick={() => setSelectedKind('all')}
            className="cms-doc-tab px-3 py-3 text-xs font-medium"
          >
            Todos ({assets.length})
          </button>
          {MEDIA_KINDS.map((kind) => (
            <button
              key={kind}
              type="button"
              role="tab"
              aria-selected={selectedKind === kind}
              onClick={() => setSelectedKind(kind)}
              className="cms-doc-tab px-3 py-3 text-xs font-medium"
            >
              {MEDIA_KIND_LABELS[kind]} {!viewingTrash ? `(${countsByKind[kind]})` : ''}
            </button>
          ))}
          <button
            type="button"
            role="tab"
            aria-selected={selectedKind === 'deleted'}
            onClick={() => setSelectedKind('deleted')}
            className="cms-doc-tab ml-auto px-3 py-3 text-xs font-medium"
          >
            Excluídos (Lixeira)
          </button>
        </div>

        {/* Busca padronizada com landmark <search> + seletor Blocos | Lista à direita */}
        <FilterBar
          ariaLabel="Filtrar arquivos da biblioteca"
          totalCount={assets.length}
          filteredCount={filtered.length}
          itemSingular="arquivo"
          itemPlural="arquivos"
          hasActiveFilters={Boolean(search.trim()) || (selectedKind !== 'all' && !viewingTrash)}
          onClearFilters={() => {
            setSearch('');
            if (!viewingTrash) setSelectedKind('all');
          }}
          className="border-b border-[var(--border-hairline)] p-4"
          gridClassName="flex flex-wrap items-end justify-between gap-3"
        >
          <div className="min-w-[220px] max-w-md flex-1">
            <label htmlFor="files-search" className="visually-hidden">
              Buscar arquivos enviados
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]"
                aria-hidden="true"
              />
              <input
                id="files-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="Buscar por nome, legenda ou extensão (ex.: pdf, mp4, comuna)..."
                className="cms-input pl-9"
              />
            </div>
          </div>

          <SegmentedRadioGroup<FilesViewMode>
            id="files-view-mode"
            name="files-view-mode"
            legend="Visualização"
            value={viewMode}
            onChange={handleViewModeChange}
            options={VIEW_MODE_OPTIONS}
            className="shrink-0"
          />
        </FilterBar>

        {error && (
          <p role="alert" className="border-b border-red-200 bg-red-50 px-5 py-3 text-sm text-red-800">
            {error}
          </p>
        )}

        {loading ? (
          <div
            data-testid="files-loading"
            aria-busy="true"
            className={
              viewMode === 'grid' ? 'grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3' : 'space-y-2 p-5'
            }
          >
            {Array.from({ length: viewMode === 'grid' ? 6 : 5 }).map((_, index) => (
              <div
                key={index}
                className={`animate-pulse rounded-lg bg-[var(--surface-subtle)] motion-reduce:animate-none ${
                  viewMode === 'grid' ? 'h-48' : 'h-10'
                }`}
              />
            ))}
            <span className="sr-only">Carregando arquivos…</span>
          </div>
        ) : filtered.length === 0 ? (
          <div data-testid="files-empty" className="p-10 text-center">
            <FolderOpen
              className="mx-auto mb-2 h-8 w-8 text-[var(--ink-muted)]/60"
              aria-hidden="true"
            />
            <p className="text-sm font-medium text-[var(--ink)]">
              Nenhum arquivo encontrado nesta categoria.
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-control)] bg-[var(--surface-pure)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Enviar arquivo
            </button>
          </div>
        ) : viewMode === 'list' ? (
          <ul data-testid="media-library-list" className="divide-y divide-[var(--border-hairline)]">
            {filtered.map((asset) => {
              const canDelete = canDeleteAsset(asset);
              return (
                <li
                  key={asset.id}
                  data-testid="media-library-card"
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[var(--ink)]">
                      {asset.originalName}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-[var(--ink-muted)]">
                      <KindIcon kind={asset.kind} />
                      <span>{MEDIA_KIND_LABELS[asset.kind]}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatFileSize(asset.sizeBytes)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{new Date(asset.createdAt).toLocaleDateString('pt-BR')}</span>
                    </p>
                  </div>
                  <div
                    className="flex items-center gap-1.5"
                    role="group"
                    aria-label={`Ações para ${asset.originalName}`}
                  >
                    <AssetActions
                      asset={asset}
                      viewingTrash={viewingTrash}
                      canDelete={canDelete}
                      confirming={confirmDeleteId === asset.id}
                      onRestore={() => void handleRestore(asset)}
                      onCopyUrl={() => void handleCopyUrl(asset)}
                      onRequestDelete={() => setConfirmDeleteId(asset.id)}
                      onConfirmDelete={() => void handleDelete(asset)}
                      onCancelDelete={() => setConfirmDeleteId(null)}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((asset) => {
              const canDelete = canDeleteAsset(asset);

              return (
                <article
                  key={asset.id}
                  data-testid="media-library-card"
                  className="flex flex-col overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)]"
                >
                  {/* Prévia visual do arquivo */}
                  <div className="relative flex h-40 items-center justify-center overflow-hidden border-b border-[var(--border-hairline)] bg-[var(--bg-paper)] p-3">
                    {asset.kind === 'image' || asset.kind === 'gif' ? (
                      <>
                        <img
                          src={asset.url}
                          alt={asset.altText || asset.originalName}
                          loading="lazy"
                          className="max-h-full max-w-full rounded object-contain"
                        />
                        {asset.kind === 'gif' && (
                          <span className="absolute top-2 right-2 rounded-full bg-[var(--ink)]/80 px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--on-accent)]">
                            GIF
                          </span>
                        )}
                      </>
                    ) : asset.kind === 'video' ? (
                      <video
                        controls
                        src={asset.url}
                        className="h-full w-full rounded bg-black object-contain"
                      />
                    ) : asset.kind === 'audio' ? (
                      <div className="w-full space-y-2 text-center">
                        <FileAudio
                          className="mx-auto h-7 w-7 text-[var(--accent)]"
                          aria-hidden="true"
                        />
                        <audio controls src={asset.url} className="w-full" />
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-1.5 text-center">
                        <FileText className="h-8 w-8 text-[var(--accent)]" aria-hidden="true" />
                        <span className="rounded-md bg-[var(--accent-soft)] px-2.5 py-0.5 font-mono text-xs font-bold uppercase text-[var(--accent)]">
                          .{asset.extension}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Metadados + ações */}
                  <div className="flex flex-1 flex-col justify-between gap-3 bg-[var(--surface-pure)] p-3.5">
                    <div className="min-w-0">
                      <p
                        title={asset.originalName}
                        className="truncate text-sm font-semibold text-[var(--ink)]"
                      >
                        {asset.originalName}
                      </p>
                      {asset.altText ? (
                        <p
                          title={asset.altText}
                          className="mt-1 line-clamp-2 text-xs leading-snug text-[var(--ink-secondary)]"
                        >
                          {asset.altText}
                        </p>
                      ) : (
                        <p className="mt-1 text-[11px] italic text-[var(--ink-muted)]">
                          Sem legenda / texto alternativo
                        </p>
                      )}
                      <p className="mt-1 flex items-center gap-1.5 font-mono text-[11px] text-[var(--ink-muted)]">
                        <KindIcon kind={asset.kind} />
                        <span>{formatFileSize(asset.sizeBytes)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{new Date(asset.createdAt).toLocaleDateString('pt-BR')}</span>
                      </p>
                    </div>

                    <div
                      className="flex flex-wrap items-center gap-1.5"
                      role="group"
                      aria-label={`Ações para ${asset.originalName}`}
                    >
                      <AssetActions
                        asset={asset}
                        viewingTrash={viewingTrash}
                        canDelete={canDelete}
                        confirming={confirmDeleteId === asset.id}
                        onRestore={() => void handleRestore(asset)}
                        onCopyUrl={() => void handleCopyUrl(asset)}
                        onRequestDelete={() => setConfirmDeleteId(asset.id)}
                        onConfirmDelete={() => void handleDelete(asset)}
                        onCancelDelete={() => setConfirmDeleteId(null)}
                      />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
