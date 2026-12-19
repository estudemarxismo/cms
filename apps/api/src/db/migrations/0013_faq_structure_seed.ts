import { generateUuidV7 } from '../uuid.js';
import type { MigrationDefinition } from './types.js';

/**
 * Migração 0013 (Issue #14 / Fase 3.3) — semeia o **FAQ** do CMS com o conteúdo
 * vigente de `src/pages/estudantes/faq/index.astro`:
 *
 * - `faq_groups`: os 3 grupos (Primeiros Passos, Mitos Frequentes, Sobre a
 *   Plataforma), na ordem exibida;
 * - `faq_items`: as perguntas/respostas e os links de aprofundamento de cada
 *   grupo, na ordem exibida.
 *
 * Sem isso o editor de FAQ começaria vazio e a primeira publicação apagaria as
 * perguntas do site. Idempotente: só insere quando `faq_groups` ainda está vazia.
 *
 * As **categorias** já são semeadas pela migração `0002`
 * (`INITIAL_CATEGORIES`), então este passo é puramente **aditivo** e não toca o
 * catálogo nem cria coluna/tabela nova.
 */

/** Grupos do FAQ com as perguntas na ordem exibida pelo site. */
const FAQ_SEED_GROUPS = [
  {
    slug: 'comecar',
    eyebrow: '01 // Primeiros Passos',
    title: 'Por onde começar e como estudar',
    items: [
      {
        question: 'Nunca li Marx nem estudei filosofia ou economia. Por onde devo começar?',
        answer:
          'Recomendamos iniciar pela trilha Primeiros Passos (ou Estudo em Pílulas, se você tiver cerca de 15 minutos por dia). Comece pelo perfil de Karl Marx, pelas curtíssimas Teses sobre Feuerbach e pelo Manifesto Comunista, passando depois por Salário, Preço e Lucro antes de encarar O Capital.',
        linkLabel: 'Abrir trilha Primeiros Passos',
        linkHref: '/trilhas/#primeiros-passos',
      },
      {
        question: 'Preciso ler O Capital logo de início?',
        answer:
          'Não. O próprio Marx advertiu que a primeira seção de O Capital é a mais densa da obra. Ler antes uma síntese acessível como Salário, Preço e Lucro e o nosso guia Como ler O Capital evita travar na abertura e torna o estudo muito mais proveitoso.',
        linkLabel: 'Ler guia Como ler O Capital',
        linkHref: '/analises/como-ler-o-capital/',
      },
      {
        question:
          'Qual a diferença entre Marx, Engels, Lênin, Rosa Luxemburgo, Gramsci e o marxismo brasileiro?',
        answer:
          'O marxismo não é um dogma fechado num único livro, mas uma tradição crítica viva que se desenvolve historicamente. Marx e Engels lançaram os fundamentos do materialismo histórico e da crítica da economia política no século XIX; Lênin, Rosa Luxemburgo e Gramsci enfrentaram o imperialismo, as revoluções e o fascismo no século XX; e pensadores como Caio Prado Jr. e Clóvis Moura recriaram esse método para decifrar o escravismo, o racismo e a dependência no Brasil.',
        linkLabel: 'Ver perfis biográficos',
        linkHref: '/textos/autores/#titulo-perfis-biograficos',
      },
      {
        question: 'Como usar o site em um grupo de estudo ou círculo de leitura?',
        answer:
          'Cada etapa das nossas trilhas inclui perguntas de reflexão e verificação rápida que funcionam bem como roteiro de debate. Além disso, todos os textos possuem botão "Imprimir" que gera uma apostila limpa sem menus, e "ABNT" para copiar a referência bibliográfica.',
        linkLabel: 'Explorar trilhas de estudo',
        linkHref: '/trilhas/',
      },
    ],
  },
  {
    slug: 'mitos',
    eyebrow: '02 // Mitos Frequentes',
    title: 'Esclarecendo equívocos comuns sobre o marxismo',
    items: [
      {
        question: 'O marxismo reduz tudo à economia ("determinismo econômico")?',
        answer:
          'Não. Marx e Engels analisam como a produção da vida material estabelece as bases e os limites de uma época, mas jamais negaram o peso da política, do direito, da cultura, do racismo ou das ideias. Em cartas tardias dos anos 1890, Engels rejeitou explicitamente leituras mecânicas, e autores como Gramsci e Clóvis Moura aprofundaram a interação entre economia, hegemonia cultural e questão racial.',
        linkLabel: 'Ler A Ideologia Alemã',
        linkHref: '/estudo/a-ideologia-alema/',
      },
      {
        question: 'O marxismo quer acabar com objetos pessoais como casa, celular ou livros?',
        answer:
          'Não. No Manifesto Comunista, Marx e Engels distinguem claramente propriedade pessoal (bens de uso cotidiano conquistados pelo próprio trabalho) de propriedade privada capitalista dos meios de produção (fábricas, grandes bancos, latifúndios e infraestrutura que permitem explorar trabalho assalariado alheio).',
        linkLabel: 'Ler Manifesto do Partido Comunista',
        linkHref: '/estudo/manifesto-do-partido-comunista/',
      },
      {
        question:
          'A teoria do valor e da mais-valia ainda faz sentido na era dos aplicativos e da Inteligência Artificial?',
        answer:
          'Sim. O trabalho plataformizado atualiza o antigo "salário por peça" analisado em O Capital, e a economia da IA depende de enormes cadeias de trabalho humano — da extração mineral e energia elétrica até milhões de trabalhadores de rotulagem e moderação de dados — além da apropriação de conhecimento coletivo.',
        linkLabel: 'Ler Dossiê: Plataformas & IA',
        linkHref: '/analises/dossie-trabalho-plataformas-e-ia/',
      },
      {
        question: 'O marxismo é uma teoria "eurocêntrica" que não serve para pensar o Brasil?',
        answer:
          'Embora tenha surgido na Europa industrial do século XIX, o próprio Marx estudou intensamente colonialismo, Irlanda, Índia, Rússia e escravidão nas Américas. No século XX, intelectuais e militantes da África, Ásia e América Latina — como Frantz Fanon, Caio Prado Jr. e Clóvis Moura — expandiram o materialismo histórico para analisar colonialismo, escravismo e superexploração no Sul Global.',
        linkLabel: 'Ler Dossiê Brasil Atual',
        linkHref: '/analises/dossie-brasil-dependencia-e-desigualdade/',
      },
    ],
  },
  {
    slug: 'plataforma',
    eyebrow: '03 // Sobre a Plataforma',
    title: 'Privacidade, progresso e contribuição',
    items: [
      {
        question:
          'O site é gratuito mesmo? Preciso criar conta para salvar meu progresso e anotações?',
        answer:
          'É 100% gratuito e não existe cadastro nem login. Seu progresso de leitura, grifos coloridos e notas pessoais ficam salvos apenas no seu próprio navegador. Quando quiser trocar de aparelho ou guardar cópia de segurança, basta baixar seu backup em JSON ou Markdown na página Privacidade & Meu Progresso.',
        linkLabel: 'Abrir Privacidade & Meu Progresso',
        linkHref: '/privacidade/',
      },
      {
        question: 'Como faço para grifar trechos e anotar durante a leitura?',
        answer:
          'Em qualquer texto do acervo, selecione uma frase com o mouse ou toque para abrir a barra flutuante de grifos (4 cores acessíveis) e notas. Você também pode abrir seu caderno de anotações a qualquer momento clicando em "Anotações" ou pressionando a tecla N.',
        linkLabel: null,
        linkHref: null,
      },
      {
        question: 'Por que alguns livros clássicos têm apenas guia de leitura e não o texto integral?',
        answer:
          'Respeitamos rigorosamente os direitos autorais no Brasil (Lei nº 9.610/1998), incluindo direitos sobre traduções. Obras em domínio público ou com traduções livres de voluntários (CC BY-SA) podem ser curadas diretamente; já para obras com tradução protegida por editoras ou herdeiros, oferecemos guias autorais de estudo e indicamos onde ler.',
        linkLabel: 'Ler política editorial em Sobre',
        linkHref: '/sobre/',
      },
      {
        question: 'Encontrei um erro de digitação ou quero sugerir um novo texto. Como ajudo?',
        answer:
          'No rodapé de qualquer página e ao final de cada texto há um link "Sugerir melhoria / contribuir" que abre diretamente um formulário no GitHub. Você não precisa saber programar para sugerir revisões, fontes ou novos verbetes.',
        linkLabel: 'Ver guia de contribuição',
        linkHref: '/sobre/#contribuir',
      },
    ],
  },
] as const;

/** Migração 0013: seed do FAQ (grupos + perguntas) do CMS. */
export const migration0013FaqStructureSeed: MigrationDefinition = {
  version: '0013',
  name: 'faq_structure_seed',
  source: 'INSERT faq_groups + faq_items (issue #14)',
  legacySource: 'faq_structure_seed_v1_2026_12_19',
  up(sqlite) {
    const existing = sqlite.prepare('SELECT COUNT(*) AS total FROM faq_groups').get() as {
      total: number;
    };
    if (existing.total > 0) return;

    const now = new Date().toISOString();
    const insertGroup = sqlite.prepare(
      `INSERT INTO faq_groups (
        id, slug, eyebrow, title, position, workflow_status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'draft', ?, ?)`,
    );
    const insertItem = sqlite.prepare(
      `INSERT INTO faq_items (
        id, group_id, question, answer, link_label, link_href, position, workflow_status,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)`,
    );

    FAQ_SEED_GROUPS.forEach((group, groupIndex) => {
      const groupId = generateUuidV7();
      insertGroup.run(groupId, group.slug, group.eyebrow, group.title, groupIndex, now, now);
      group.items.forEach((item, itemIndex) => {
        insertItem.run(
          generateUuidV7(),
          groupId,
          item.question,
          item.answer,
          item.linkLabel,
          item.linkHref,
          itemIndex,
          now,
          now,
        );
      });
    });
  },
};
