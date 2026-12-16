// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, cmsApi, readImageDimensions } from '../src/lib/api.js';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Captura o FormData enviado ao POST /api/media e devolve um 200 genérico. */
function stubFetchCapturingFormData(status = 200, body: unknown = { asset: {} }) {
  const captured: { formData: FormData | null } = { formData: null };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      captured.formData = (init?.body as FormData) ?? null;
      return new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
  return captured;
}

/** `createImageBitmap` que resolve com as dimensões informadas. */
function stubCreateImageBitmap(width: number, height: number) {
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => ({ width, height, close: () => {} })),
  );
}

const pngFile = () => new File(['binary'], 'foto.png', { type: 'image/png' });
const gifFile = () => new File(['binary'], 'animacao.gif', { type: 'image/gif' });
const mp3File = () => new File(['binary'], 'audio.mp3', { type: 'audio/mpeg' });

describe('Upload de mídia — envio de widthPx/heightPx (#44)', () => {
  it('envia widthPx/heightPx para imagens lidas no cliente', async () => {
    stubCreateImageBitmap(1200, 800);
    const captured = stubFetchCapturingFormData();

    await cmsApi.uploadMedia(pngFile(), 'Legenda');

    const fd = captured.formData!;
    expect(fd.get('file')).toBeInstanceOf(File);
    expect(fd.get('altText')).toBe('Legenda');
    expect(fd.get('widthPx')).toBe('1200');
    expect(fd.get('heightPx')).toBe('800');
  });

  it('envia widthPx/heightPx também para GIFs', async () => {
    stubCreateImageBitmap(480, 270);
    const captured = stubFetchCapturingFormData();

    await cmsApi.uploadMedia(gifFile());

    expect(captured.formData!.get('widthPx')).toBe('480');
    expect(captured.formData!.get('heightPx')).toBe('270');
  });

  it('NÃO envia dimensões para áudio/vídeo/documentos', async () => {
    const spy = vi.fn(async () => ({ width: 1, height: 1, close: () => {} }));
    vi.stubGlobal('createImageBitmap', spy);
    const captured = stubFetchCapturingFormData();

    await cmsApi.uploadMedia(mp3File());

    expect(spy).not.toHaveBeenCalled();
    expect(captured.formData!.get('widthPx')).toBeNull();
    expect(captured.formData!.get('heightPx')).toBeNull();
  });

  it('não bloqueia o upload quando a leitura de dimensões falha', async () => {
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => {
        throw new Error('decode failed');
      }),
    );
    // Fallback <img> também falha ao carregar o "arquivo".
    class FailingImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 0;
      naturalHeight = 0;
      set src(_value: string) {
        queueMicrotask(() => this.onerror?.());
      }
    }
    vi.stubGlobal('Image', FailingImage as unknown as typeof Image);
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: () => 'blob:fake',
      revokeObjectURL: () => {},
    });
    const captured = stubFetchCapturingFormData();

    await expect(cmsApi.uploadMedia(pngFile())).resolves.toBeDefined();

    expect(captured.formData!.get('file')).toBeInstanceOf(File);
    expect(captured.formData!.get('widthPx')).toBeNull();
    expect(captured.formData!.get('heightPx')).toBeNull();
  });

  it('mapeia 400 INVALID_DIMENSIONS para mensagem amigável (Largura/Altura, sem nome cru)', async () => {
    stubCreateImageBitmap(100, 100);
    stubFetchCapturingFormData(400, {
      error: 'INVALID_DIMENSIONS',
      message: 'As dimensões da imagem (widthPx/heightPx) devem ser números inteiros positivos.',
      fieldErrors: { widthPx: ['deve ser inteiro positivo'] },
    });

    await expect(cmsApi.uploadMedia(pngFile())).rejects.toMatchObject({
      name: 'ApiError',
      status: 400,
      code: 'INVALID_DIMENSIONS',
    });

    await cmsApi
      .uploadMedia(pngFile())
      .then(() => {
        throw new Error('deveria ter falhado');
      })
      .catch((err: ApiError) => {
        expect(err.message).toContain('Largura/Altura');
        expect(err.message).not.toContain('widthPx');
        expect(err.fieldErrors?.Largura).toEqual(['deve ser inteiro positivo']);
        expect(err.fieldErrors?.widthPx).toBeUndefined();
      });
  });

  it('readImageDimensions retorna null quando não há suporte de decodificação', async () => {
    vi.stubGlobal('createImageBitmap', undefined);
    vi.stubGlobal('Image', undefined);
    vi.stubGlobal('URL', undefined);

    await expect(readImageDimensions(pngFile())).resolves.toBeNull();
  });
});
