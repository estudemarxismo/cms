# Pesquisa de UI/UX para CMS e 4 Propostas de Nova Interface (`estudemarxismo/cms`)

> **Objetivo:** Elevar o painel editorial e do Webmaster (`central.estudemarxismo.com.br`) do visual atual genérico de CRUD para uma experiência editorial contemporânea, respirável e fiel à identidade do **Atlas Dialético** (`estudemarxismo.com.br`).

---

## 1. Diagnóstico: por que a interface atual cansa

Comparando os prints atuais do CMS com os padrões de publicação e edição modernos e com o próprio portal público (`src/styles/global.css`):

1. **Sobrecarga visual de caixas e bordas ("Box-in-Box"):** quase toda área é envolta em retângulos com fundo `#FFFFFF` sobre `#F8F5EE`, muitos rótulos em caixa alta + fonte mono, competindo pela atenção do olho em vez de destacar o texto.
2. **Concorrência horizontal crítica no Editor:** quando **Menu Lateral + Editor + Preview + Barra de Metadados** ficam abertos juntos, o espaço útil para escrever e ler encolhe drasticamente.
3. **Ausência de hierarquia clara entre "Modo Escrita" e "Modo Administração":** o ambiente de criação literária/acadêmica deveria oferecer silêncio visual e tipografia acolhedora (**Fraunces + Source Serif 4 + IBM Plex Sans**), enquanto gestão de usuários e Webmaster pedem precisão estruturada.
4. **Falta de recursos modernos de produtividade:** sem **Comandos `/`** (*slash commands*) para inserir `<Termo>`, `<NotaRef>` e `<TextoParalelo>`, sem **Menu Flutuante de Seleção** (*bubble menu*), e sem **Paleta de Comandos (`Ctrl+K`)**.

---

## 2. O que a indústria de CMS e escrita faz de melhor (2025–2026)

| Referência | Paradigma Principal | Padrão UX-Chave Aplicável ao Estude Marxismo |
| :--- | :--- | :--- |
| **Ghost** (Lexical) | *Minimalismo editorial focado na escrita* | Tela ampla sem barras pesadas; comandos `/` para inserir blocos ricos; metadados em **painel deslizante** (*drawer*) só quando solicitado. |
| **Craft.do / Notion** | *Escrita fluida por blocos + propriedades inline* | **Propriedades colapsáveis logo abaixo do título** (*pills* como Autor, Ano, Licença); alças sutis `+` e `⋮⋮` ao passar o mouse. |
| **Linear / Sanity Studio** | *Alta precisão + teclado em primeiro lugar* | **Sidebar escura em contraste com o papel** (`#100F0A` vs `#FAF6EF`), linhas capilares suíças `1px`, abas horizontais no inspetor e **Command Palette (`Ctrl+K`)**. |
| **Keystatic / Payload CMS** | *Estúdio modular Git-Backed* | Menu no **topo horizontal** (zero perda de largura lateral), separação do editor em **abas do documento** (*Editor & Preview* \| *Metadados* \| *Grafo* \| *Diff GitHub*) para manter **50/50** sempre generoso. |

### Quatro pilares ergonômicos validados pela pesquisa

- **Divulgação Progressiva (*Progressive Disclosure*):** esconder formulários densos e fluxos técnicos atrás de gavetas (*drawers*), abas ou *pills* até o momento de revisar/publicar.
- **Modo Foco vs. Split View:** escritor escolhe entre tela 100% focada no texto ou leitura lado a lado, sem ser punido por 3 colunas apertadas.
- **Comandos Contextuais (`/` + Bubble Menu):** inserir `<Termo>`, nota ou texto bilíngue sem tirar as mãos do teclado nem procurar botões em barras extensas.
- **Consistência Espacial + Pipeline Visual:** além da lista filtrável, visão de **Kanban editorial** (*Rascunho → Em Revisão → PR Aberto → Publicado*) e feedback claro de validação Zod antes de abrir PR.

---

## 3. Quatro Propostas de Nova UI (Mockups)

````carousel
![Conceito 1 — Mesa Editorial Silenciosa (inspirado em Ghost, Craft e iA Writer)](C:\Users\pspon\.gemini\antigravity\brain\0b2142aa-542c-4ab0-a909-4b3a17c5200f\mockup_cms_1_mesa_silenciosa_v2_1797348710388.jpg)
<!-- slide -->
![Conceito 2 — Estúdio Tipográfico Suíço (inspirado em Linear, Sanity e Grid do Atlas Dialético)](C:\Users\pspon\.gemini\antigravity\brain\0b2142aa-542c-4ab0-a909-4b3a17c5200f\mockup_cms_2_estudio_suico_1797348658491.jpg)
<!-- slide -->
![Conceito 3 — Estúdio Modular Git-Backed (inspirado em Keystatic e Payload CMS)](C:\Users\pspon\.gemini\antigravity\brain\0b2142aa-542c-4ab0-a909-4b3a17c5200f\mockup_cms_3_modular_git_1797348642263.jpg)
<!-- slide -->
![Conceito 4 — Canvas Vivo e Propriedades Notion (inspirado em Notion e Sanity Presentation)](C:\Users\pspon\.gemini\antigravity\brain\0b2142aa-542c-4ab0-a909-4b3a17c5200f\mockup_cms_4_canvas_notion_1797348655185.jpg)
````

### Conceito 1 — Mesa Editorial Silenciosa

> *Inspiração: Ghost · Craft.do · iA Writer*

- **Ideia central:** priorizar radicalmente a leitura e a escrita sem ruído visual.
- **Estrutura:** trilho estreito de ícones à esquerda + barra superior enxuta (`Escrever | Split Preview`, `Metadados (2 pendências)`, `Enviar para revisão`) + folha centralizada com **Bubble Menu escuro** ao selecionar texto e **menu `/`** para blocos do site (`Termo`, `Nota`, `Texto Paralelo`). Metadados abrem como **gaveta lateral (*drawer*)** apenas sob demanda.
- **Prós:** experiência mais agradável e sem fadiga para escrever textos longos e revisões cuidadosas.
- **Contras:** exige clicar para abrir o Preview ou os Metadados (não ficam todos expostos o tempo todo em telas padrão).

---

### Conceito 2 — Estúdio Tipográfico Suíço (Linear-style)

> *Inspiração: Linear · Sanity Studio · Atlas Dialético v2.2.1*

- **Ideia central:** contraste nítido entre infraestrutura e conteúdo, velocidade extrema via teclado e estética fiel às linhas capilares do site.
- **Estrutura:** **barra lateral escura (#100F0A)** com busca rápida `Ctrl+K`, contrastando com o papel **#FAF6EF** dividido por linhas finas `1px` (sem caixas pesadas). No editor, seletor `[Visual | Lado a Lado | Código]` e **Inspetor à direita por abas horizontais** (`[Ficha] [Direitos] [Grafo] [Preview]`), eliminando a rolagem longa de acordeões.
- **Prós:** equilibra muito bem escrita, metadados e poder operacional; visual imediatamente profissional e autoral.
- **Contras:** inspetor com abas exige alternar entre *Ficha*, *Direitos* e *Preview* quando a tela não estiver em modo Lado a Lado.

---

### Conceito 3 — Estúdio Modular Git-Backed

> *Inspiração: Keystatic · Payload CMS*

- **Ideia central:** eliminar de vez a disputa por largura horizontal e deixar explícito o fluxo editorial até o Pull Request no GitHub.
- **Estrutura:** **navegação global no topo** (sem sidebar esquerda comendo largura) + **sub-abas do documento** (`[Editor & Preview]`, `[Ficha & Metadados]`, `[Conexões do Grafo]`, `[Diff GitHub]`) + selo `✓ Schema Válido`. Abaixo, **50% Editor / 50% Preview ao Vivo** com troca de tema (`Papel | Escuro | Sépia`) e alternador `Desktop | Mobile`.
- **Prós:** melhor uso de espaço em telas médias/notebooks (`1366px–1440px`); excelente para revisores conferirem layout fiel e diff do PR antes de publicar.
- **Contras:** separar *Editor & Preview* de *Ficha & Metadados* em abas distintas exige um clique de aba para ajustar autor/categoria.

---

### Conceito 4 — Canvas Vivo & Propriedades Notion

> *Inspiração: Notion · Sanity Presentation · Substack*

- **Ideia central:** o escritor já trabalha dentro da própria aparência do artigo publicado, com propriedades leves no cabeçalho do documento.
- **Estrutura:** sidebar principal oculta por padrão; à esquerda fica o **Sumário vivo do texto** + contador de conexões no Grafo; no centro, o título em Fraunces seguido de **pílulas compactas de propriedades estilo Notion** (`Autor`, `Ano`, `Licença`, `Direitos ✓`, `+ Ver todos os campos...`) e escrita em blocos com popovers inline de `<Termo>` e `<TextoParalelo>`. A barra superior alterna ao vivo entre **Papel / Escuro / Sépia** no próprio canvas.
- **Prós:** curva de aprendizado mínima para escritores não técnicos; praticamente elimina a necessidade de alternar entre "editor" e "preview" o tempo inteiro.
- **Contras:** exige maior cuidado para telas muito complexas do **Webmaster** (menus/rodapé) e formulários avançados como construtor de Quiz das Trilhas.

---

## 4. Comparativo Rápido e Sugestão Híbrida

| Critério | 1. Mesa Silenciosa | 2. Estúdio Suíço | 3. Modular Git-Backed | 4. Canvas Notion |
| :--- | :---: | :---: | :---: | :---: |
| Conforto para escrita longa | ★★★★★ | ★★★★☆ | ★★★★☆ | ★★★★★ |
| Clareza para Revisão / PR | ★★★☆☆ | ★★★★☆ | ★★★★★ | ★★★☆☆ |
| Aproveitamento em tela de notebook | ★★★★☆ | ★★★★☆ | ★★★★★ | ★★★★★ |
| Aderência estética ao *Atlas Dialético* | ★★★★☆ | ★★★★★ | ★★★★☆ | ★★★★★ |
| Facilidade para Webmaster / Quizzes / Timeline | ★★★☆☆ | ★★★★★ | ★★★★★ | ★★★☆☆ |

### Recomendação prática (melhor combinação dos 4 mundos)

Se você quiser unir os pontos fortes sem cair nos extremos:

- **Base estrutural do Conceito 2 (Estúdio Suíço) ou 3 (Modular Git-Backed)** — sidebar escura fina/recolhível (ou menu superior limpo) + estética **Atlas Dialético** (`#FAF6EF`, `#100F0A`, `#C41E3A`, `Fraunces` + `Source Serif 4` + `IBM Plex Sans`, sem "caixas dentro de caixas").
- **Ergonomia de escrita do Conceito 1 / 4** — papel editorial centralizado, barra mínima ou **Bubble Menu + Comandos `/`** (`+ Termo`, `+ Nota`, `+ Texto Paralelo`) e **Propriedades rápidas no topo ou Gaveta deslizante/Abas** para Metadados sem espremer o texto.
- **Revisão & PR inspirada no Conceito 3** — aba limpa separada para *Preview Fiel (Desktop/Mobile + 3 Temas)* e *Diff GitHub* para revisores.
