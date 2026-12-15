import { describe, expect, it } from 'vitest';
import {
  detectMediaDescriptor,
  parseExternalEmbedUrl,
} from '../src/index.js';

describe('Contratos de Mídia e Embeds Externos (@estudemarxismo/shared)', () => {
  it('classifica corretamente imagens, GIFs, áudios, vídeos e documentos e bloqueia formatos inseguros', () => {
    expect(detectMediaDescriptor('comuna.webp', 'image/webp')?.kind).toBe('image');
    expect(detectMediaDescriptor('animacao.gif', 'image/gif')?.kind).toBe('gif');
    expect(detectMediaDescriptor('discurso.mp3', 'audio/mpeg')?.kind).toBe('audio');
    expect(detectMediaDescriptor('documentario.mp4', 'video/mp4')?.kind).toBe('video');
    expect(detectMediaDescriptor('caderno.pdf', 'application/pdf')?.kind).toBe('document');
    expect(detectMediaDescriptor('aula.pptx')?.kind).toBe('document');
    expect(detectMediaDescriptor('texto.docx')?.kind).toBe('document');

    expect(detectMediaDescriptor('xss.svg', 'image/svg+xml')).toBeNull();
    expect(detectMediaDescriptor('pagina.html', 'text/html')).toBeNull();
    expect(detectMediaDescriptor('payload.exe')).toBeNull();
  });

  it('normaliza URLs allowlisted de YouTube, Vimeo, SoundCloud, Spotify e Deezer e bloqueia outros hosts', () => {
    const yt = parseExternalEmbedUrl('https://youtu.be/dQw4w9WgXcQ');
    expect(yt?.provider).toBe('youtube');
    expect(yt?.embedUrl).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
    expect(yt?.aspect).toBe('video');

    const vimeo = parseExternalEmbedUrl('https://vimeo.com/76979871');
    expect(vimeo?.provider).toBe('vimeo');
    expect(vimeo?.embedUrl).toBe('https://player.vimeo.com/video/76979871?dnt=1');

    const sc = parseExternalEmbedUrl('https://soundcloud.com/estudemarxismo/episodio-1');
    expect(sc?.provider).toBe('soundcloud');
    expect(sc?.embedUrl).toContain('w.soundcloud.com/player/');
    expect(sc?.aspect).toBe('audio');

    const sp = parseExternalEmbedUrl(
      'https://open.spotify.com/intl-pt/episode/4rOoJ6Egrf8K2IrywzwOMk',
    );
    expect(sp?.provider).toBe('spotify');
    expect(sp?.embedUrl).toBe(
      'https://open.spotify.com/embed/episode/4rOoJ6Egrf8K2IrywzwOMk?utm_source=generator',
    );

    const dz = parseExternalEmbedUrl('https://www.deezer.com/br/track/3135556');
    expect(dz?.provider).toBe('deezer');
    expect(dz?.embedUrl).toBe('https://widget.deezer.com/widget/auto/track/3135556');

    expect(parseExternalEmbedUrl('https://evil.example/iframe')).toBeNull();
    expect(parseExternalEmbedUrl('javascript:alert(1)')).toBeNull();
  });
});
