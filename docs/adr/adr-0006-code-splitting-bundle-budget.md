# ADR-0006 — Code-splitting e orçamento de bundle do CMS web

- **Status:** Aceito (20/12/2026)
- **Data:** 16/12/2026
- **Aprovação:** PO (Pedro) — ratificação em bloco do plano v2 (decisões D2–D11, 20/12/2026); card Kanban `t_81230f51`.
- **Evidência (implementado):** `apps/web/src/App.tsx:72` (`React.lazy` do `DraftEditor`); gate `check:bundle` em `package.json:27`.
- **Card Kanban:** `t_212c8f49` (tenant `estudemarxismo`)
- **Issues relacionadas:** CMS `#57` (Fase 4.7)
- **Autores:** squad FE/Tech (auditoria Fase 4)

---

## 1. Contexto

O `apps/web` do CMS buildava como **um único chunk** de `995,77 kB` (gzip `292,10 kB`),
medido com `npm run build` em 16/12/2026 (Node 24, Vite 8.4.4 / Rolldown 1.5.0). Nesse
chunk estavam juntos o shell da aplicação, a listagem de rascunhos, as telas de seção
(*Acervo*, *Arquivos*, *Equipe*) e o **editor rico baseado em tiptap** — ou seja, quem
apenas abria a lista de rascunhos pagava o custo de baixar, parsear e executar o editor.

Fatos verificados:

- `apps/web/src/App.tsx` importava estaticamente `TextAnalysisEditor`, `SiteCatalogView`,
  `FilesView`, `UsersView` e `DraftHistoryTimeline`.
- `apps/web/src/components/TextAnalysisEditor.tsx` importava estaticamente `RichMdxEditor`
  (tiptap), `MdxPreview`, `ConnectionsGraph` e `DraftHistoryTimeline`.
- Não havia `build.rollupOptions`/`rolldownOptions` nem qualquer orçamento de bundle: o
  crescimento do pacote não era visível na revisão de PR — o Vite apenas imprimia o aviso
  genérico de "chunk > 500 kB".

A auditoria da Fase 4 apontou o bundle como risco de UX (primeira pintura) e de
manutenção (regressão silenciosa). O dono pré-aprovou a correção (card `t_212c8f49`);
a aprovação formal desta política é registrada neste ADR.

## 2. Decisão

1. **Tudo que não é necessário na primeira pintura é carregado sob demanda** via
   `React.lazy` + `Suspense`, com um boundary único e reutilizável —
   `apps/web/src/components/DeferredBoundary.tsx` (`role="status"`,
   `aria-live="polite"`, fallback ocupando a mesma região do layout):
   - `App.tsx`: `TextAnalysisEditor`, `SiteCatalogView`, `FilesView`, `UsersView`,
     `DraftHistoryTimeline`;
   - `TextAnalysisEditor.tsx`: `RichMdxEditor` (tiptap), `MdxPreview`, `ConnectionsGraph`,
     `DraftHistoryTimeline`.
   Comportamento do produto **idêntico**: muda apenas o instante do download.
2. **Vendors grandes isolados em chunks próprios** por
   `build.rolldownOptions.output.codeSplitting.groups` (`apps/web/vite.config.ts`):
   `react-vendor` (`react|react-dom|scheduler`), `tiptap` (`@tiptap/*`) e `lucide-react`,
   priorizando cache granular (bump do app não invalida o vendor e vice-versa).
3. **Orçamento de bundle é gate de CI**, não recomendação. O script
   `scripts/check-bundle-budget.mjs` (`npm run check:bundle`) soma o **payload inicial**
   — o entry apontado pelo `<script type="module">` do `dist/index.html` mais todos os
   chunks importados **estaticamente** por ele (recursivo) — e falha se estourar:
   **450 kB brutos** / **140 kB gzip** (medido: `411,91 kB` / `121,41 kB`).
   Chunks `lazy` ficam fora do gate (são o ganho, não o custo); o CSS é reportado mas
   não entra no orçamento.
4. **Mudar o orçamento é decisão explícita:** exige atualizar o cabeçalho do script,
   `docs/arquitetura-cms.md` (§ Política de bundle) e a linha do `CHANGELOG.md`, com
   justificativa — nunca só o número no código.

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
| :--- | :--- |
| Manter o chunk único e só aumentar `chunkSizeWarningLimit` | Silencia o sintoma e mantém o tiptap no caminho crítico: piora exatamente o que a auditoria apontou. |
| Fazer só o `manualChunks`/`codeSplitting` de vendors, sem `React.lazy` | O payload inicial não cai: um chunk de vendor síncrono continua sendo baixado na primeira pintura. Foi medido — separar vendors sem lazy não reduz os bytes iniciais. |
| `import()` "soltos" (sem boundary/`Suspense` compartilhado) em cada ponto de uso | Duplica estado de carregamento, perde o anúncio acessível e some com um padrão único para revisar. |
| Orçar apenas o tamanho do chunk `index-*.js` (sem somar os estáticos) | Métrica enganosa: com grupos de vendor, o entry "emagrece" e os bytes apenas migram para chunks que também são síncronos. |
| Gate só em CI, sem script local (`npm run check:bundle`) | Impede o autor de reproduzir/medir antes do push; a CI vira o primeiro lugar onde a regressão aparece. |

## 4. Consequências

- **Positivas:** payload inicial **995,77 kB → 411,91 kB** (−58,6%; gzip `292,10 kB` →
  `121,41 kB`). O tiptap (`417,81 kB`) só é baixado quando o editor é aberto. Cache de
  vendor granular e regressão estrutural passa a quebrar a CI.
- **Negativas / custos:** custo medido de **~8,3 kB** no payload inicial pela
  fragmentação dos grupos de vendor (runtime + overhead de fronteiras de chunk) —
  aceito por causa do cache. Abrir/concluir um conteúdo agora dispara 1 request extra
  de chunk (mitigado pelo `modulepreload` das deps do import dinâmico que o Vite gera).
- **Neutras / a observar:** os limites são um contrato de time e envelhecem; qualquer
  dependência nova que precise entrar na primeira pintura obriga a rever o orçamento de
  forma explícita (é o comportamento desejado).

## 5. Riscos e mitigações

| # | Risco | Prob. | Impacto | Mitigação |
| :--- | :--- | :--- | :--- | :--- |
| R1 | `lazy` quebrar um fluxo coberto por teste (assert síncrono em elemento que agora é assíncrono) | média | médio | Asserções passaram a aguardar a resolução do boundary (`findBy*`) + teste dedicado provando que o editor carrega sob demanda e que o boundary desaparece. |
| R2 | Fallback de carregamento introduzir salto visual ou ruído para leitor de tela | baixa | baixo | `DeferredBoundary` ocupa a mesma região do layout, anuncia com `role="status"`/`aria-live="polite"` e o spinner é decorativo (`aria-hidden`). |
| R3 | Limite do orçamento virar "número mágico" desatualizado | média | baixo | Números medidos documentados no cabeçalho do script, em `docs/arquitetura-cms.md` e no CHANGELOG, com metodologia (medir → arredondar com margem). |
| R4 | Diferença entre a medição local (Windows) e a CI (Linux) gerar falso positivo | baixa | médio | Margem de ~10% sobre o medido; o tamanho não depende de plataforma (minificador determinístico com o mesmo lockfile). |

## 6. Plano de execução

1. Medir a base (`npm run build`) — 995,77 kB.
2. `React.lazy` + `DeferredBoundary` nas telas/editor; medir — 403,64 kB.
3. Lazy interno (tiptap/preview/grafo/histórico) + grupos de vendor no Vite; medir —
   411,91 kB.
4. `scripts/check-bundle-budget.mjs` + `npm run check:bundle` + passo no job `quality`.
5. Teste de componente do carregamento sob demanda + suíte completa + E2E.
6. Documentar (este ADR, `docs/arquitetura-cms.md`, `CHANGELOG.md`).

## 7. Decisões do dono

Pendente: aprovação explícita do dono (Pedro) para o **status** deste ADR e para o
patamar de orçamento (**450 kB brutos / 140 kB gzip**). Enquanto não aprovado, o ADR
permanece `Proposto` e o gate já está ativo na CI (o autor pré-aprovou a implementação
da issue #57).
