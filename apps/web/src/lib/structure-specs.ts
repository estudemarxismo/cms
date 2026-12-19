import {
  CATEGORIES,
  CATEGORY_META,
  IDIOMAS,
  LICENCAS,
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

/**
 * Descritor do formulário estruturado de **trilhas** (`content/trilhas/<idioma>/<slug>.json`).
 *
 * Cobre os campos do schema `SITE_CONTENT_SCHEMAS.trilhas` que têm decisão de UX
 * fechada (`apps/web` Fase 2.4, issue #41). Campos que existirem no payload mas
 * não estiverem aqui (ex.: `quiz` dentro de uma etapa, `template`) são
 * **preservados intactos** pelo editor — ele só mescla o que edita.
 */
export const TRILHA_STRUCTURE_SPEC: StructureSpec = {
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

/** Descritores disponíveis por `targetType` de conteúdo estruturado. */
export const STRUCTURE_SPECS: Partial<Record<DraftTargetType, StructureSpec>> = {
  trilhas: TRILHA_STRUCTURE_SPEC,
};

/**
 * Devolve o descritor do formulário estruturado do `targetType` — ou `null`
 * quando o tipo ainda não tem editor estrutural dedicado.
 */
export function getStructureSpec(targetType: DraftTargetType): StructureSpec | null {
  return STRUCTURE_SPECS[targetType] ?? null;
}
