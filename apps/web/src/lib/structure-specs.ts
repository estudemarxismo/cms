import {
  CATEGORIES,
  CATEGORY_META,
  IDIOMAS,
  LEVEL_LABELS,
  LICENCAS,
  NIVEIS_LEITURA,
  PERFIS_TRILHA,
  PROFILE_LABELS,
  type DraftTargetType,
  type IdiomaConteudo,
} from '@estudemarxismo/shared';
import type { StructureFieldOption, StructureSpec } from './structure-editor.js';

const IDIOMA_LABELS: Record<IdiomaConteudo, string> = {
  'pt-br': 'Português (BR)',
  en: 'Inglês',
  es: 'Espanhol',
};

const CATEGORIA_OPTIONS: StructureFieldOption[] = CATEGORIES.map((id) => ({
  value: id,
  label: CATEGORY_META[id]?.label ?? id,
}));

const IDIOMA_OPTIONS: StructureFieldOption[] = IDIOMAS.map((lang) => ({
  value: lang,
  label: IDIOMA_LABELS[lang] ?? lang,
}));

const LICENCA_OPTIONS: StructureFieldOption[] = LICENCAS.map((licenca) => ({
  value: licenca,
  label: licenca === 'Dominio Publico' ? 'Domínio Público' : licenca,
}));

const PERFIL_OPTIONS: StructureFieldOption[] = PERFIS_TRILHA.map((perfil) => ({
  value: perfil,
  label: PROFILE_LABELS[perfil] ?? perfil,
}));

const NIVEL_OPTIONS: StructureFieldOption[] = NIVEIS_LEITURA.map((nivel) => ({
  value: nivel,
  label: LEVEL_LABELS[nivel] ?? nivel,
}));

/** Trilhas temporais do marco na linha do tempo (`timeline.trilha_temporal`). */
const TRILHA_TEMPORAL_OPTIONS: StructureFieldOption[] = [
  { value: 'teorico', label: 'Marco Teórico' },
  { value: 'historico', label: 'Marco Histórico' },
];

/**
 * Descritor do formulário estruturado de **trilhas** (`content/trilhas/<idioma>/<slug>.json`).
 *
 * Cobre os campos do schema `SITE_CONTENT_SCHEMAS.trilhas` que têm decisão de UX
 * fechada (`apps/web` Fase 2.4, issue #41). Campos que existirem no payload mas
 * não estiverem aqui (ex.: `quiz` dentro de uma etapa, `template`) são
 * **preservados intactos** pelo editor — ele só mescla o que edita.
 */
export const TRILHA_STRUCTURE_SPEC: StructureSpec = {
  label: 'Trilhas & Quizzes',
  titleKey: 'titulo',
  ariaLabel: 'Campos da trilha',
  preview: {
    label: 'Pré-visualizar trilha',
    kind: 'trilha-player',
    note: 'Visão do aluno: roteiro das etapas e verificação rápida como aparecem no portal. Somente leitura — nada é publicado.',
  },
  fields: [
    {
      key: 'titulo',
      label: 'Título da trilha',
      kind: 'text',
      required: true,
      hint: 'Nome exibido no portal (ex.: "Introdução ao Materialismo Histórico").',
    },
    {
      key: 'resumo',
      label: 'Resumo',
      kind: 'textarea',
      required: true,
      hint: 'Dois a três parágrafos: para quem é a trilha e o que ela entrega.',
    },
    {
      key: 'perfil',
      label: 'Perfil recomendado',
      kind: 'enum',
      required: true,
      options: PERFIL_OPTIONS,
    },
    {
      key: 'ritmo_sugerido',
      label: 'Ritmo sugerido',
      kind: 'text',
      required: true,
      placeholder: 'Ex.: 2 encontros de 40 minutos por semana',
    },
    {
      key: 'tempo_total_min',
      label: 'Tempo total (min)',
      kind: 'number',
      required: true,
      min: 1,
    },
    {
      key: 'idioma',
      label: 'Idioma',
      kind: 'enum',
      required: true,
      options: IDIOMA_OPTIONS,
    },
    {
      key: 'categoria_principal',
      label: 'Categoria principal',
      kind: 'enum',
      required: true,
      options: CATEGORIA_OPTIONS,
    },
    {
      key: 'pre_requisitos',
      label: 'Pré-requisitos',
      kind: 'tags',
      hint: 'Opcional — digite e pressione Enter para adicionar cada um.',
    },
    {
      key: 'etapas',
      label: 'Etapas da trilha',
      kind: 'list',
      itemNoun: 'etapa',
      itemTitleKey: 'titulo',
      addLabel: 'Adicionar etapa',
      emptyMessage: 'Nenhuma etapa ainda — adicione a primeira.',
      ordinalKeys: ['ordem'],
      itemFields: [
        {
          key: 'ordem',
          label: 'Posição',
          kind: 'number',
          required: true,
          min: 1,
          hint: 'Preenchida automaticamente ao adicionar; ajuste se necessário.',
        },
        {
          key: 'titulo',
          label: 'Título da etapa',
          kind: 'text',
          required: true,
        },
        {
          key: 'ref',
          label: 'Conteúdo (slug)',
          kind: 'text',
          required: true,
          placeholder: 'manifesto-comunista',
          hint: 'Slug do texto ou análise já publicado no portal.',
        },
        {
          key: 'tempo_min',
          label: 'Duração (min)',
          kind: 'number',
          required: true,
          min: 1,
        },
        {
          key: 'objetivo',
          label: 'Objetivo da etapa',
          kind: 'textarea',
          required: true,
        },
        {
          key: 'pergunta_reflexao',
          label: 'Pergunta de reflexão',
          kind: 'text',
          hint: 'Opcional — abre a etapa com uma pergunta provocativa.',
        },
        {
          key: 'quiz',
          label: 'Verificação rápida (quiz)',
          kind: 'quiz',
          hint: 'Opcional — de 2 a 4 alternativas com exatamente uma correta e a explicação da resposta.',
          minOptions: 2,
          maxOptions: 4,
        },
      ],
    },
    {
      key: 'licenca',
      label: 'Licença',
      kind: 'enum',
      required: true,
      options: LICENCA_OPTIONS,
    },
    {
      key: 'fonte_nome',
      label: 'Nome da fonte',
      kind: 'text',
      required: true,
      placeholder: 'Redação Estude Marxismo',
    },
    {
      key: 'fonte_url',
      label: 'URL da fonte',
      kind: 'text',
      hint: 'Obrigatória quando a fonte for o Marxists Internet Archive (MIA).',
    },
    {
      key: 'tradutores',
      label: 'Tradutores',
      kind: 'tags',
      hint: 'Opcional — atribuição do material traduzido.',
    },
    {
      key: 'revisao_direitos_autorais',
      label: 'Direitos autorais e proveniência revisados',
      kind: 'boolean',
      required: true,
      hint: 'Confirmação obrigatória antes de enviar a trilha para revisão (Lei nº 9.610/1998).',
    },
  ],
};

/**
 * Descritor do formulário estruturado de **glossário** (`content/glossario/<idioma>/<slug>.md`).
 *
 * Issue #48 (Fase 2.4.1). Cobre o verbete completo:
 * - **definição** (`definicao_curta`) e metadados de leitura do schema
 *   `SITE_CONTENT_SCHEMAS.glossario` do `@estudemarxismo/shared`;
 * - **desenvolvimento** — não é campo do frontmatter: é o **corpo MDX** do
 *   arquivo (`SITE_CONTENT_FORMAT.glossario === 'mdx'`), editado pelo `body` do
 *   descritor e persistido em `draft.bodyMdx`;
 * - **termos relacionados** (`relacionados`, alimentam o grafo do site) e
 *   **referências** (`fonte_nome`/`fonte_url`/`tradutores`/`transcritores_mia`).
 *
 * Nenhuma regra de validação é duplicada aqui: os campos obrigatórios vêm do
 * schema (Zod) do shared e o shell só acrescenta as guardas de UX declaradas
 * (`slug`, revisão de direitos autorais, corpo obrigatório).
 */
export const GLOSSARIO_STRUCTURE_SPEC: StructureSpec = {
  label: 'Glossário',
  titleKey: 'termo',
  ariaLabel: 'Campos do verbete',
  body: {
    label: 'Desenvolvimento do verbete',
    hint:
      'Corpo do verbete em Markdown/MDX — é o texto exibido na página do glossário, abaixo da definição. Aceita negrito, listas, links e componentes do site.',
    placeholder:
      'Ex.: Nas *Manuscritos Econômico-Filosóficos* (1844), Marx analisa o trabalho estranhado…',
    required: true,
    requiredMessage: 'Escreva o desenvolvimento do verbete antes de salvar ou enviar.',
    rows: 14,
    previewLabel: 'Pré-visualizar verbete',
    preview: {
      summaryKey: 'definicao_curta',
      authorKey: 'fonte_nome',
      categoryKey: 'categoria_principal',
      levelKey: 'nivel_leitura',
      readingTimeKey: 'tempo_leitura_min',
    },
  },
  fields: [
    {
      key: 'termo',
      label: 'Termo (verbete)',
      kind: 'text',
      required: true,
      placeholder: 'Mais-valia',
      hint: 'Nome do conceito como aparece no índice alfabético (ex.: "Alienação (Estranhamento)").',
    },
    {
      key: 'definicao_curta',
      label: 'Definição curta',
      kind: 'textarea',
      required: true,
      hint: 'Uma a duas frases exibidas no topo do verbete e nos cartões/termos do site.',
    },
    {
      key: 'categoria_principal',
      label: 'Categoria principal',
      kind: 'enum',
      required: true,
      options: CATEGORIA_OPTIONS,
    },
    {
      key: 'nivel_leitura',
      label: 'Nível de leitura',
      kind: 'enum',
      required: true,
      options: NIVEL_OPTIONS,
    },
    {
      key: 'tempo_leitura_min',
      label: 'Tempo de leitura (min)',
      kind: 'number',
      required: true,
      min: 1,
    },
    {
      key: 'idioma',
      label: 'Idioma',
      kind: 'enum',
      required: true,
      options: IDIOMA_OPTIONS,
    },
    {
      key: 'conceitos_chave',
      label: 'Conceitos-chave',
      kind: 'tags',
      hint: 'Slugs de verbetes do glossário ligados a este conceito (ex.: praxis, fetichismo).',
    },
    {
      key: 'relacionados',
      label: 'Termos relacionados',
      kind: 'tags',
      hint:
        'Slugs de verbetes relacionados — viram links no verbete e arestas no grafo do portal.',
    },
    {
      key: 'pre_requisitos',
      label: 'Pré-requisitos',
      kind: 'tags',
      hint: 'Opcional — slugs de verbetes que convém ler antes deste.',
    },
    {
      key: 'proximo_topico',
      label: 'Próximo tópico (slug)',
      kind: 'text',
      placeholder: 'luta-de-classes',
      hint: 'Opcional — slug do verbete sugerido como continuação da leitura.',
    },
    {
      key: 'licenca',
      label: 'Licença',
      kind: 'enum',
      required: true,
      options: LICENCA_OPTIONS,
    },
    {
      key: 'fonte_nome',
      label: 'Nome da fonte',
      kind: 'text',
      required: true,
      placeholder: 'Autoral — Estude Marxismo',
      hint: 'Referência principal do verbete (obra, MIA ou redação própria).',
    },
    {
      key: 'fonte_url',
      label: 'URL da fonte',
      kind: 'text',
      hint: 'Obrigatória quando a fonte for o Marxists Internet Archive (MIA).',
    },
    {
      key: 'tradutores',
      label: 'Tradutores',
      kind: 'tags',
      hint: 'Opcional — atribuição do trecho traduzido.',
    },
    {
      key: 'transcritores_mia',
      label: 'Transcritores (MIA)',
      kind: 'tags',
      hint: 'Opcional — quem transcreveu o material no Marxists Internet Archive.',
    },
    {
      key: 'revisao_direitos_autorais',
      label: 'Direitos autorais e proveniência revisados',
      kind: 'boolean',
      required: true,
      hint: 'Confirmação obrigatória antes de enviar o verbete para revisão (Lei nº 9.610/1998).',
    },
  ],
};

/**
 * Descritor do formulário estruturado da **linha do tempo**
 * (`content/timeline/<idioma>/<slug>.json`) — issue #50 (Fase 2.4.3).
 *
 * Cobre os campos do schema `SITE_CONTENT_SCHEMAS.timeline` que têm decisão de
 * UX fechada. O marco é formato **`json`** no site (`SITE_CONTENT_FORMAT.timeline`).
 * O destaque é o **explorador ISOTYPE** (`explorador_isotype`, opcional): uma
 * **união discriminada** (`variant: workday | polarity | sequence`) editada pelo
 * controle `IsotypeBuilderField`. Campos do payload fora do descritor são
 * **preservados intactos** (o editor só mescla o que edita).
 */
export const TIMELINE_STRUCTURE_SPEC: StructureSpec = {
  label: 'Linha do Tempo',
  titleKey: 'titulo',
  ariaLabel: 'Campos do marco',
  preview: {
    label: 'Pré-visualizar marco',
    kind: 'timeline-isotype',
    note: 'Visão do portal: metadados do marco e a síntese visual ISOTYPE como o leitor a vê. Somente leitura — nada é publicado.',
  },
  fields: [
    {
      key: 'titulo',
      label: 'Título do marco',
      kind: 'text',
      required: true,
      placeholder: 'Publicação de O Capital, Livro I',
      hint: 'Nome completo exibido no painel do marco na linha do tempo.',
    },
    {
      key: 'titulo_curto',
      label: 'Título curto',
      kind: 'text',
      placeholder: 'O Capital Vol. I',
      hint: 'Opcional — versão curta usada no cartão da trilha cronológica.',
    },
    {
      key: 'subtitulo',
      label: 'Subtítulo (sujeito / autor)',
      kind: 'text',
      placeholder: 'Karl Marx',
      hint: 'Opcional — autor (trilha teórica) ou sujeito histórico (trilha histórica).',
    },
    {
      key: 'ano',
      label: 'Ano',
      kind: 'number',
      required: true,
      min: 1700,
      max: 2100,
    },
    {
      key: 'ano_fim',
      label: 'Ano final',
      kind: 'number',
      min: 1700,
      max: 2100,
      hint: 'Opcional — preencha quando o marco abranger um período (ex.: 1848–1849).',
    },
    {
      key: 'trilha_temporal',
      label: 'Trilha temporal',
      kind: 'enum',
      required: true,
      options: TRILHA_TEMPORAL_OPTIONS,
      hint: 'Marco teórico (obra/autor) ou histórico (acontecimento).',
    },
    {
      key: 'local_publicacao',
      label: 'Local de publicação / contexto',
      kind: 'text',
      placeholder: 'Hamburgo, 1867',
      hint: 'Opcional — cidade/contexto de publicação (teórico) ou local do fato (histórico).',
    },
    {
      key: 'conceito_destaque',
      label: 'Conceito em destaque',
      kind: 'text',
      placeholder: 'Mais-Valia Absoluta & Relativa',
      hint: 'Opcional — conceito central apresentado no painel do marco.',
    },
    {
      key: 'impacto',
      label: 'Impacto',
      kind: 'text',
      placeholder: 'Crítica da Economia Política',
      hint: 'Opcional — legado/impacto do marco.',
    },
    {
      key: 'resumo',
      label: 'Resumo',
      kind: 'textarea',
      required: true,
      hint: 'Dois a três parágrafos situando o marco na história do pensamento.',
    },
    {
      key: 'idioma',
      label: 'Idioma',
      kind: 'enum',
      required: true,
      options: IDIOMA_OPTIONS,
    },
    {
      key: 'categoria_principal',
      label: 'Categoria principal',
      kind: 'enum',
      required: true,
      options: CATEGORIA_OPTIONS,
    },
    {
      key: 'conceitos_chave',
      label: 'Conceitos-chave',
      kind: 'tags',
      hint: 'Slugs de verbetes do glossário ligados a este marco (ex.: mais-valia).',
    },
    {
      key: 'relacionados',
      label: 'Relacionados',
      kind: 'tags',
      hint: 'Slugs de textos/análises/marcos relacionados — viram links e arestas no grafo.',
    },
    {
      key: 'explorador_isotype',
      label: 'Síntese visual (ISOTYPE)',
      kind: 'isotype',
      hint: 'Opcional — diagrama interativo do marco: jornada (workday), polaridade (polarity) ou sequência (sequence).',
      minItems: 3,
      maxItems: 4,
    },
    {
      key: 'licenca',
      label: 'Licença',
      kind: 'enum',
      required: true,
      options: LICENCA_OPTIONS,
    },
    {
      key: 'fonte_nome',
      label: 'Nome da fonte',
      kind: 'text',
      required: true,
      placeholder: 'Autoral — Estude Marxismo',
      hint: 'Referência principal do marco (obra, MIA ou redação própria).',
    },
    {
      key: 'fonte_url',
      label: 'URL da fonte',
      kind: 'text',
      hint: 'Obrigatória quando a fonte for o Marxists Internet Archive (MIA).',
    },
    {
      key: 'tradutores',
      label: 'Tradutores',
      kind: 'tags',
      hint: 'Opcional — atribuição do trecho traduzido.',
    },
    {
      key: 'transcritores_mia',
      label: 'Transcritores (MIA)',
      kind: 'tags',
      hint: 'Opcional — quem transcreveu o material no Marxists Internet Archive.',
    },
    {
      key: 'revisao_direitos_autorais',
      label: 'Direitos autorais e proveniência revisados',
      kind: 'boolean',
      required: true,
      hint: 'Confirmação obrigatória antes de enviar o marco para revisão (Lei nº 9.610/1998).',
    },
  ],
};

/** Descritores disponíveis por `targetType` de conteúdo estruturado. */
export const STRUCTURE_SPECS: Partial<Record<DraftTargetType, StructureSpec>> = {
  trilhas: TRILHA_STRUCTURE_SPEC,
  glossario: GLOSSARIO_STRUCTURE_SPEC,
  timeline: TIMELINE_STRUCTURE_SPEC,
};

/**
 * Devolve o descritor do formulário estruturado do `targetType` — ou `null`
 * quando o tipo ainda não tem editor estrutural dedicado.
 */
export function getStructureSpec(targetType: DraftTargetType): StructureSpec | null {
  return STRUCTURE_SPECS[targetType] ?? null;
}
