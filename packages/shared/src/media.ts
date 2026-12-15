import { z } from 'zod';

export const MEDIA_KINDS = ['image', 'gif', 'audio', 'video', 'document'] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];
export const MediaKindSchema = z.enum(MEDIA_KINDS);

export const MEDIA_KIND_LABELS: Record<MediaKind, string> = {
  image: 'Imagens',
  gif: 'GIFs',
  audio: 'Áudios',
  video: 'Vídeos',
  document: 'Documentos',
};

export const MEDIA_LIMITS_BYTES: Record<MediaKind, number> = {
  image: 15 * 1024 * 1024, // 15 MB
  gif: 20 * 1024 * 1024, // 20 MB
  audio: 50 * 1024 * 1024, // 50 MB
  video: 100 * 1024 * 1024, // 100 MB
  document: 50 * 1024 * 1024, // 50 MB
};

export interface MediaTypeRule {
  kind: MediaKind;
  defaultMime: string;
}

export const ALLOWED_MEDIA_EXTENSIONS: Record<string, MediaTypeRule> = {
  // Imagens estáticas
  jpg: { kind: 'image', defaultMime: 'image/jpeg' },
  jpeg: { kind: 'image', defaultMime: 'image/jpeg' },
  png: { kind: 'image', defaultMime: 'image/png' },
  webp: { kind: 'image', defaultMime: 'image/webp' },
  avif: { kind: 'image', defaultMime: 'image/avif' },
  // GIF animado
  gif: { kind: 'gif', defaultMime: 'image/gif' },
  // Áudio nativo
  mp3: { kind: 'audio', defaultMime: 'audio/mpeg' },
  ogg: { kind: 'audio', defaultMime: 'audio/ogg' },
  wav: { kind: 'audio', defaultMime: 'audio/wav' },
  m4a: { kind: 'audio', defaultMime: 'audio/mp4' },
  flac: { kind: 'audio', defaultMime: 'audio/flac' },
  aac: { kind: 'audio', defaultMime: 'audio/aac' },
  // Vídeo nativo
  mp4: { kind: 'video', defaultMime: 'video/mp4' },
  webm: { kind: 'video', defaultMime: 'video/webm' },
  ogv: { kind: 'video', defaultMime: 'video/ogg' },
  mov: { kind: 'video', defaultMime: 'video/quicktime' },
  // Documentos para download
  pdf: { kind: 'document', defaultMime: 'application/pdf' },
  ppt: { kind: 'document', defaultMime: 'application/vnd.ms-powerpoint' },
  pptx: {
    kind: 'document',
    defaultMime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  },
  doc: { kind: 'document', defaultMime: 'application/msword' },
  docx: {
    kind: 'document',
    defaultMime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
  xls: { kind: 'document', defaultMime: 'application/vnd.ms-excel' },
  xlsx: {
    kind: 'document',
    defaultMime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  },
  odt: { kind: 'document', defaultMime: 'application/vnd.oasis.opendocument.text' },
  odp: { kind: 'document', defaultMime: 'application/vnd.oasis.opendocument.presentation' },
  ods: { kind: 'document', defaultMime: 'application/vnd.oasis.opendocument.spreadsheet' },
  epub: { kind: 'document', defaultMime: 'application/epub+zip' },
  csv: { kind: 'document', defaultMime: 'text/csv; charset=utf-8' },
  txt: { kind: 'document', defaultMime: 'text/plain; charset=utf-8' },
  zip: { kind: 'document', defaultMime: 'application/zip' },
};

export const ACCEPTED_UPLOAD_EXTENSIONS = Object.keys(ALLOWED_MEDIA_EXTENSIONS)
  .map((ext) => `.${ext}`)
  .join(',');

export interface DetectedMediaDescriptor {
  kind: MediaKind;
  extension: string;
  mimeType: string;
  maxBytes: number;
}

export function detectMediaDescriptor(
  originalName: string,
  rawMimeType?: string,
): DetectedMediaDescriptor | null {
  const cleanName = originalName.trim().toLowerCase();
  const dotIdx = cleanName.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === cleanName.length - 1) return null;
  const ext = cleanName.slice(dotIdx + 1);
  const rule = ALLOWED_MEDIA_EXTENSIONS[ext];
  if (!rule) return null;

  // Bloqueia MIME perigosos mesmo com extensão trocada
  const lowerMime = (rawMimeType ?? '').trim().toLowerCase();
  if (
    lowerMime.includes('html') ||
    lowerMime.includes('javascript') ||
    lowerMime.includes('svg') ||
    lowerMime.includes('x-msdownload')
  ) {
    return null;
  }

  return {
    kind: rule.kind,
    extension: ext,
    mimeType: rule.defaultMime,
    maxBytes: MEDIA_LIMITS_BYTES[rule.kind],
  };
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const MEDIA_STORAGE_PROVIDERS = ['local', 'cloudflare_r2', 'git_public'] as const;
export type MediaStorageProvider = (typeof MEDIA_STORAGE_PROVIDERS)[number];
export const MediaStorageProviderSchema = z.enum(MEDIA_STORAGE_PROVIDERS);

export const MediaAssetSchema = z.object({
  id: z.string(),
  sha256: z.string().length(64).optional(),
  filename: z.string(),
  originalName: z.string(),
  mimeType: z.string(),
  extension: z.string(),
  kind: MediaKindSchema,
  sizeBytes: z.number().int().nonnegative(),
  altText: z.string(),
  url: z.string(),
  storageProvider: MediaStorageProviderSchema.optional(),
  publicUrl: z.string().nullable().optional(),
  usageCount: z.number().int().nonnegative().optional(),
  uploadedBy: z.string(),
  deletedAt: z.string().nullable().optional(),
  deletedBy: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string().optional(),
});
export type MediaAsset = z.infer<typeof MediaAssetSchema>;

/* -------------------------------------------------------------------------- */
/* Embeds externos allowlisted (YouTube, Vimeo, SoundCloud, Spotify, Deezer)  */
/* -------------------------------------------------------------------------- */

export const EMBED_PROVIDERS = ['youtube', 'vimeo', 'soundcloud', 'spotify', 'deezer'] as const;
export type EmbedProvider = (typeof EMBED_PROVIDERS)[number];
export const EmbedProviderSchema = z.enum(EMBED_PROVIDERS);

export const EMBED_PROVIDER_LABELS: Record<EmbedProvider, string> = {
  youtube: 'YouTube',
  vimeo: 'Vimeo',
  soundcloud: 'SoundCloud',
  spotify: 'Spotify',
  deezer: 'Deezer',
};

export interface ParsedExternalEmbed {
  provider: EmbedProvider;
  originalUrl: string;
  embedUrl: string;
  aspect: 'video' | 'audio';
}

export function parseExternalEmbedUrl(rawUrl: string): ParsedExternalEmbed | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const segments = parsed.pathname.split('/').filter(Boolean);

  // 1. YouTube (youtube.com, m.youtube.com, youtu.be, youtube-nocookie.com)
  if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'youtu.be' ||
    host === 'youtube-nocookie.com'
  ) {
    let videoId = '';
    if (host === 'youtu.be' && segments[0]) {
      videoId = segments[0];
    } else if (segments[0] === 'watch') {
      videoId = parsed.searchParams.get('v') ?? '';
    } else if (
      (segments[0] === 'embed' || segments[0] === 'shorts' || segments[0] === 'live') &&
      segments[1]
    ) {
      videoId = segments[1];
    }

    if (/^[A-Za-z0-9_-]{6,20}$/.test(videoId)) {
      return {
        provider: 'youtube',
        originalUrl: `https://www.youtube.com/watch?v=${videoId}`,
        embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
        aspect: 'video',
      };
    }
    return null;
  }

  // 2. Vimeo (vimeo.com, player.vimeo.com)
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const numericSegment = [...segments].reverse().find((seg) => /^\d{5,14}$/.test(seg));
    if (numericSegment) {
      return {
        provider: 'vimeo',
        originalUrl: `https://vimeo.com/${numericSegment}`,
        embedUrl: `https://player.vimeo.com/video/${numericSegment}?dnt=1`,
        aspect: 'video',
      };
    }
    return null;
  }

  // 3. SoundCloud (soundcloud.com, m.soundcloud.com)
  if (host === 'soundcloud.com' || host === 'm.soundcloud.com') {
    if (segments.length >= 2) {
      const cleanUrl = `https://soundcloud.com/${segments.join('/')}`;
      return {
        provider: 'soundcloud',
        originalUrl: cleanUrl,
        embedUrl: `https://w.soundcloud.com/player/?url=${encodeURIComponent(cleanUrl)}&color=%23c41e3a&auto_play=false&hide_related=true&show_comments=false&show_user=true&show_reposts=false&show_teaser=false`,
        aspect: 'audio',
      };
    }
    return null;
  }

  // 4. Spotify (open.spotify.com)
  if (host === 'open.spotify.com') {
    const normalizedSegs = segments[0]?.startsWith('intl-') ? segments.slice(1) : segments;
    const withoutEmbed = normalizedSegs[0] === 'embed' ? normalizedSegs.slice(1) : normalizedSegs;
    const [kind, id] = withoutEmbed;
    if (
      kind &&
      ['track', 'album', 'playlist', 'episode', 'show'].includes(kind) &&
      id &&
      /^[A-Za-z0-9]{10,32}$/.test(id)
    ) {
      return {
        provider: 'spotify',
        originalUrl: `https://open.spotify.com/${kind}/${id}`,
        embedUrl: `https://open.spotify.com/embed/${kind}/${id}?utm_source=generator`,
        aspect: 'audio',
      };
    }
    return null;
  }

  // 5. Deezer (deezer.com, widget.deezer.com)
  if (host === 'deezer.com' || host === 'widget.deezer.com') {
    const cleaned =
      segments[0] === 'widget'
        ? segments.slice(2)
        : segments[0] && /^[a-z]{2}$/.test(segments[0])
          ? segments.slice(1)
          : segments;
    const [kind, id] = cleaned;
    if (
      kind &&
      ['track', 'album', 'playlist', 'episode', 'show'].includes(kind) &&
      id &&
      /^\d{4,16}$/.test(id)
    ) {
      return {
        provider: 'deezer',
        originalUrl: `https://www.deezer.com/${kind}/${id}`,
        embedUrl: `https://widget.deezer.com/widget/auto/${kind}/${id}`,
        aspect: 'audio',
      };
    }
    return null;
  }

  return null;
}
