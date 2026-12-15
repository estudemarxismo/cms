import { z } from 'zod';

export const CATEGORIAS_PRINCIPAIS = [
  'materialismo-historico',
  'economia-politica',
  'filosofia-dialetica',
  'historia-movimentos',
  'teoria-critica',
  'questao-nacional-colonial',
] as const;

export type CategoriaPrincipal = (typeof CATEGORIAS_PRINCIPAIS)[number];

export const NIVEIS_LEITURA = ['iniciante', 'intermediario', 'avancado'] as const;
export type NivelLeitura = (typeof NIVEIS_LEITURA)[number];

export const PERFIS_TRILHA = [
  'total-iniciante',
  'pouco-tempo',
  'intermediario',
  'avancado',
] as const;
export type PerfilTrilha = (typeof PERFIS_TRILHA)[number];

export const LICENCAS = ['Dominio Publico', 'CC BY-SA 4.0'] as const;
export type LicencaConteudo = (typeof LICENCAS)[number];

export const STATUS_CONTEUDO = ['rascunho', 'publicado', 'arquivado', 'excluido'] as const;
export type StatusConteudo = (typeof STATUS_CONTEUDO)[number];

export const IDIOMAS = ['pt-br', 'es', 'en'] as const;
export type IdiomaConteudo = (typeof IDIOMAS)[number];

export const LEVEL_LABELS: Record<NivelLeitura, 'Iniciante' | 'Intermediário' | 'Avançado'> = {
  iniciante: 'Iniciante',
  intermediario: 'Intermediário',
  avancado: 'Avançado',
};

export const PROFILE_LABELS: Record<PerfilTrilha, string> = {
  'total-iniciante': 'Total iniciante',
  'pouco-tempo': 'Pouco tempo (15 min/dia)',
  intermediario: 'Intermediário',
  avancado: 'Avançado',
};

export function isMiaSource(sourceName: string): boolean {
  return /marxists|\bmia\b/i.test(sourceName);
}

export function normalizeContentSlug(entryPath: string): string {
  const normalized = entryPath.replace(/\\/g, '/').replace(/\.(mdx|md|json|yaml|yml)$/i, '');
  return normalized.replace(/^pt-br\//i, '');
}

const slugString = z
  .string()
  .min(1, 'O slug é obrigatório.')
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use apenas slug em minúsculas com hífens (ex.: o-capital).');

export const authorRefSchema = z.object({
  nome: z.string().trim().min(2, 'Informe o nome do autor (mín. 2 caracteres).'),
  slug: slugString,
});
export type AuthorRef = z.infer<typeof authorRefSchema>;

export function slugifyAuthorName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

export function formatAuthorsList(authors: Pick<AuthorRef, 'nome'>[]): string {
  const names = authors.map((a) => a.nome.trim()).filter(Boolean);
  if (names.length === 0) return '';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} e ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
}

export function parseAuthorsFromPayload(payload: Record<string, unknown>): AuthorRef[] {
  const rawList = payload.autores;
  if (Array.isArray(rawList) && rawList.length > 0) {
    const valid: AuthorRef[] = [];
    for (const item of rawList) {
      if (typeof item === 'string') {
        const nome = item.trim();
        if (nome) valid.push({ nome, slug: slugifyAuthorName(nome) || 'autor' });
      } else if (item && typeof item === 'object') {
        const obj = item as { nome?: unknown; slug?: unknown };
        const nome = typeof obj.nome === 'string' ? obj.nome.trim() : '';
        const slugRaw = typeof obj.slug === 'string' ? obj.slug.trim() : '';
        if (nome) {
          valid.push({ nome, slug: slugRaw || slugifyAuthorName(nome) || 'autor' });
        }
      }
    }
    if (valid.length > 0) return valid;
  }

  const rawAuthor = typeof payload.autor === 'string' ? payload.autor.trim() : '';
  const rawSlug = typeof payload.autor_slug === 'string' ? payload.autor_slug.trim() : '';
  if (!rawAuthor) return [];

  // Divide automaticamente autores compostos (ex.: "Karl Marx e Friedrich Engels" ou "A, B e C")
  const parts = rawAuthor
    .split(/\s*(?:,|;|\se\s|\s&\s)\s*/i)
    .map((p) => p.trim())
    .filter((p) => p.length >= 2);

  if (parts.length > 1) {
    return parts.map((nome) => ({ nome, slug: slugifyAuthorName(nome) || 'autor' }));
  }

  return [{ nome: rawAuthor, slug: rawSlug || slugifyAuthorName(rawAuthor) || 'autor' }];
}

const provenanceFields = {
  status: z.enum(STATUS_CONTEUDO).default('publicado'),
  deleted_at: z.string().datetime().optional(),
  licenca: z.enum(LICENCAS),
  fonte_nome: z.string().min(2, 'Informe o nome da fonte.'),
  fonte_url: z.string().url('Informe uma URL válida em fonte_url.').optional(),
  tradutores: z.array(z.string().min(1)).default([]),
  transcritores_mia: z.array(z.string().min(1)).default([]),
  revisao_direitos_autorais: z.boolean(),
};

function refineProvenance(
  data: {
    status: StatusConteudo;
    fonte_nome: string;
    fonte_url?: string;
    revisao_direitos_autorais: boolean;
  },
  ctx: z.RefinementCtx,
) {
  if (data.status === 'publicado' && data.revisao_direitos_autorais !== true) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['revisao_direitos_autorais'],
      message:
        'Conteúdo com status "publicado" exige revisao_direitos_autorais: true (POLITICA_VERSOES_SEGURANCA.md, Seção 9).',
    });
  }

  if (isMiaSource(data.fonte_nome) && !data.fonte_url) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['fonte_url'],
      message:
        'fonte_url é obrigatória quando a fonte for o Marxists Internet Archive (MIA).',
    });
  }
}

const studyDiagramSchema = z.object({
  id: slugString,
  titulo: z.string().min(3),
  tipo: z.enum(['dmd', 'jornada']),
});

const studyVideoSchema = z.object({
  id: slugString,
  youtubeId: z.string().min(6),
  titulo: z.string().min(3),
  palestrante: z.string().min(2),
  duracao: z.string().min(2),
  resumo: z.string().min(10),
});

const externalResourceSchema = z.object({
  kind: z.enum(['Podcast', 'Aula', 'Acervo']),
  title: z.string().min(3),
  source: z.string().min(2),
  description: z.string().min(10),
  href: z.string().url(),
  duration: z.string().min(2).optional(),
});

const audioUrlSchema = z
  .string()
  .min(2)
  .refine(
    (value) => value.startsWith('/') || /^https?:\/\//i.test(value),
    'audio_url deve ser um caminho local (/audio/...) ou uma URL http(s).',
  );

export const textoSchema = z
  .object({
    titulo: z.string().min(3, 'O título deve ter pelo menos 3 caracteres.'),
    titulo_curto: z.string().min(2).optional(),
    resumo: z.string().min(10, 'O resumo deve ter pelo menos 10 caracteres.'),
    autor: z.string().min(2, 'Informe ao menos um autor.'),
    autor_slug: slugString,
    autores: z.array(authorRefSchema).min(1, 'Adicione pelo menos um autor.').optional(),
    ano: z.number().int().min(1700).max(2100),
    idioma: z.enum(IDIOMAS).default('pt-br'),
    categoria_principal: z.enum(CATEGORIAS_PRINCIPAIS),
    nivel_leitura: z.enum(NIVEIS_LEITURA),
    tempo_leitura_min: z.number().int().positive(),
    audio_url: audioUrlSchema.optional(),
    audio_narrador: z.string().min(2).optional(),
    audio_duracao: z.string().min(2).optional(),
    pre_requisitos: z.array(slugString).default([]),
    proximo_topico: slugString.optional(),
    conceitos_chave: z.array(slugString).default([]),
    relacionados: z.array(slugString).default([]),
    diagramas: z.array(studyDiagramSchema).default([]),
    video: studyVideoSchema.optional(),
    recursos_externos: z.array(externalResourceSchema).default([]),
    ...provenanceFields,
  })
  .superRefine(refineProvenance);

export type TextoData = z.infer<typeof textoSchema>;

const trilhaQuizSchema = z
  .object({
    pergunta: z.string().min(8),
    opcoes: z.array(z.string().min(2)).min(2).max(4),
    resposta_correta: z.number().int().nonnegative(),
    explicacao: z.string().min(10),
  })
  .superRefine((quiz, ctx) => {
    if (quiz.resposta_correta >= quiz.opcoes.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['resposta_correta'],
        message: 'resposta_correta deve apontar para um índice válido em opcoes.',
      });
    }
  });

export type TrilhaQuiz = z.infer<typeof trilhaQuizSchema>;

export const trilhaEtapaSchema = z.object({
  ordem: z.number().int().positive(),
  titulo: z.string().min(2),
  ref: slugString,
  tempo_min: z.number().int().positive(),
  objetivo: z.string().min(5),
  pergunta_reflexao: z.string().min(8).optional(),
  quiz: trilhaQuizSchema.optional(),
});

export const trilhaSchema = z
  .object({
    titulo: z.string().min(3),
    resumo: z.string().min(10),
    perfil: z.enum(PERFIS_TRILHA),
    ritmo_sugerido: z.string().min(3),
    tempo_total_min: z.number().int().positive(),
    idioma: z.enum(IDIOMAS).default('pt-br'),
    categoria_principal: z.enum(CATEGORIAS_PRINCIPAIS),
    pre_requisitos: z.array(slugString).default([]),
    etapas: z.array(trilhaEtapaSchema).min(1),
    ...provenanceFields,
  })
  .superRefine((data, ctx) => {
    refineProvenance(data, ctx);
    const seenOrders = new Set<number>();
    for (const etapa of data.etapas) {
      if (seenOrders.has(etapa.ordem)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['etapas'],
          message: `Ordem duplicada (${etapa.ordem}) em etapas da trilha.`,
        });
      }
      seenOrders.add(etapa.ordem);
    }
  });

export type TrilhaData = z.infer<typeof trilhaSchema>;

export const glossarioSchema = z
  .object({
    termo: z.string().min(2),
    definicao_curta: z.string().min(10),
    idioma: z.enum(IDIOMAS).default('pt-br'),
    categoria_principal: z.enum(CATEGORIAS_PRINCIPAIS),
    nivel_leitura: z.enum(NIVEIS_LEITURA).default('iniciante'),
    tempo_leitura_min: z.number().int().positive().default(3),
    pre_requisitos: z.array(slugString).default([]),
    proximo_topico: slugString.optional(),
    conceitos_chave: z.array(slugString).default([]),
    relacionados: z.array(slugString).default([]),
    ...provenanceFields,
  })
  .superRefine(refineProvenance);

export type GlossarioData = z.infer<typeof glossarioSchema>;

export const analiseSchema = z
  .object({
    titulo: z.string().min(3),
    titulo_curto: z.string().min(2).optional(),
    tipo: z.enum(['guia', 'dossie', 'biografia', 'ensaio']),
    resumo: z.string().min(10),
    autor: z.string().min(2),
    autor_slug: slugString,
    autores: z.array(authorRefSchema).min(1, 'Adicione pelo menos um autor.').optional(),
    ano: z.number().int().min(1700).max(2100),
    idioma: z.enum(IDIOMAS).default('pt-br'),
    categoria_principal: z.enum(CATEGORIAS_PRINCIPAIS),
    nivel_leitura: z.enum(NIVEIS_LEITURA),
    tempo_leitura_min: z.number().int().positive(),
    audio_url: audioUrlSchema.optional(),
    audio_narrador: z.string().min(2).optional(),
    audio_duracao: z.string().min(2).optional(),
    pre_requisitos: z.array(slugString).default([]),
    proximo_topico: slugString.optional(),
    conceitos_chave: z.array(slugString).default([]),
    relacionados: z.array(slugString).default([]),
    ...provenanceFields,
  })
  .superRefine(refineProvenance);

export type AnaliseData = z.infer<typeof analiseSchema>;

const isotypeIconSchema = z.enum([
  'worker',
  'factory',
  'book',
  'assembly',
  'scale',
  'globe',
  'barricade',
  'gear',
]);

export type IsotypeIconKind = z.infer<typeof isotypeIconSchema>;

const isotypeWorkdaySchema = z.object({
  variant: z.literal('workday'),
  titulo_explorador: z.string().min(3),
  total_horas: z.number().int().min(4).max(16).default(12),
  horas_necessarias: z.number().int().min(1).max(15).default(6),
  rotulo_necessario: z.string().min(2),
  subrotulo_necessario: z.string().min(2),
  rotulo_excedente: z.string().min(2),
  subrotulo_excedente: z.string().min(2),
  legenda_pago: z.string().min(2),
  legenda_nao_pago: z.string().min(2),
});

const isotypePolarityPoleSchema = z.object({
  rotulo: z.string().min(2),
  subrotulo: z.string().min(2),
  quantidade: z.number().int().min(1).max(8),
  icone: isotypeIconSchema,
  nota: z.string().min(5),
});

const isotypePolaritySchema = z.object({
  variant: z.literal('polarity'),
  titulo_explorador: z.string().min(3),
  relacao: z.string().min(2),
  polo_a: isotypePolarityPoleSchema,
  polo_b: isotypePolarityPoleSchema,
  sintese: z.string().min(10),
});

const isotypeSequenceStepSchema = z.object({
  rotulo: z.string().min(2),
  subrotulo: z.string().min(2),
  icone: isotypeIconSchema,
  nota: z.string().min(5),
});

const isotypeSequenceSchema = z.object({
  variant: z.literal('sequence'),
  titulo_explorador: z.string().min(3),
  etapas: z.array(isotypeSequenceStepSchema).min(3).max(4),
});

export const timelineIsotypeSchema = z.discriminatedUnion('variant', [
  isotypeWorkdaySchema,
  isotypePolaritySchema,
  isotypeSequenceSchema,
]);

export type TimelineIsotypeConfig = z.infer<typeof timelineIsotypeSchema>;

export const timelineSchema = z
  .object({
    ano: z.number().int().min(1700).max(2100),
    ano_fim: z.number().int().min(1700).max(2100).optional(),
    titulo: z.string().min(3),
    titulo_curto: z.string().min(2).optional(),
    subtitulo: z.string().min(2).optional(),
    local_publicacao: z.string().min(2).optional(),
    conceito_destaque: z.string().min(2).optional(),
    impacto: z.string().min(2).optional(),
    trilha_temporal: z.enum(['teorico', 'historico']),
    resumo: z.string().min(10),
    idioma: z.enum(IDIOMAS).default('pt-br'),
    categoria_principal: z.enum(CATEGORIAS_PRINCIPAIS),
    conceitos_chave: z.array(slugString).default([]),
    relacionados: z.array(slugString).default([]),
    explorador_isotype: timelineIsotypeSchema.optional(),
    ...provenanceFields,
  })
  .superRefine((data, ctx) => {
    refineProvenance(data, ctx);
    if (
      data.explorador_isotype?.variant === 'workday' &&
      data.explorador_isotype.horas_necessarias >= data.explorador_isotype.total_horas
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['explorador_isotype', 'horas_necessarias'],
        message: 'horas_necessarias deve ser menor que total_horas no diagrama ISOTYPE de jornada.',
      });
    }
  });

export type TimelineData = z.infer<typeof timelineSchema>;

export const SITE_CONTENT_SCHEMAS = {
  textos: textoSchema,
  analises: analiseSchema,
  glossario: glossarioSchema,
  trilhas: trilhaSchema,
  timeline: timelineSchema,
} as const;

export type SiteContentType = keyof typeof SITE_CONTENT_SCHEMAS;

export const SITE_CONTENT_FORMAT: Record<SiteContentType, 'mdx' | 'json'> = {
  textos: 'mdx',
  analises: 'mdx',
  glossario: 'mdx',
  trilhas: 'json',
  timeline: 'json',
};

export function resolveContentRelativePath(
  type: SiteContentType,
  slug: string,
  idioma: IdiomaConteudo = 'pt-br',
): string {
  const ext = SITE_CONTENT_FORMAT[type];
  return `src/content/${type}/${idioma}/${slug}.${ext}`;
}

export function validateSiteContentPayload(
  type: SiteContentType,
  payload: unknown,
):
  | { success: true; data: Record<string, unknown> }
  | { success: false; fieldErrors: Record<string, string[]> } {
  const schema = SITE_CONTENT_SCHEMAS[type];
  const parsed = schema.safeParse(payload);
  if (parsed.success) {
    return { success: true, data: parsed.data as Record<string, unknown> };
  }

  const fieldErrors: Record<string, string[]> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : '_root';
    fieldErrors[key] = [...(fieldErrors[key] ?? []), issue.message];
  }

  return { success: false, fieldErrors };
}
