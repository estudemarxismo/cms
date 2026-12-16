# Limpeza de código morto — Fase 6 (Issue #68)

> Relatório da remoção de código morto e detritos do CMS. Comanda a Issue
> [#68](https://github.com/estudemarxismo/cms/issues/68) (Fase 6 — diretriz do dono:
> código enxuto). Nenhum comportamento funcional foi alterado.
>
> **Ferramentas:** `knip@5.71.0` e `ts-prune@0.10.3`, ambos via `npx` (sem nova
> dependência). Configuração temporária do knip (`knip.jsonc`, não versionada) marcou
> `tests/` e `e2e/` como *entry points* — export consumido por teste/e2e **conta como uso**.

## 1. Schema — pendências do modelo

| Item | Situação encontrada | Decisão | Ação |
| :--- | :--- | :--- | :--- |
| `role_permissions` | Já removida pela migração `0005`(#58). Nenhuma consulta/import em runtime referencia a tabela. | Nada a fazer | Confirmado por varredura (`grep`) — só aparece em migrações 0001/0002 (imutáveis), testes e docs |
| `backup_runs` | Tabela definida no `schema.ts` e criada pela `0001`. **Sem uso em runtime.** | **Manter** — intenção futura documentada (Fase 4.1 / Issue [#16](https://github.com/estudemarxismo/cms/issues/16), backup SQLite→R2, `OPEN`) | Comentário explicativo no `schema.ts`; nota no DER |
| `users.last_login_at` | Coluna criada pela `0001`, **nunca lida nem escrita** (não há `UPDATE`; `mapUserRow` não a expõe). | **Remover** (coluna morta) | Migração **`0007`** (`ALTER TABLE users DROP COLUMN`), remoção do Drizzle `lastLoginAt`, da factory e do DER |

## 2. Código morto removido (refs)

Removidos por terem **zero referências** em `src`, `tests`, `e2e` e `scripts`
(confirmado por `grep` + `knip` + `ts-prune`):

| Símbolo | Arquivo | Refs antes |
| :--- | :--- | :--- |
| `resolveMediaByFilenames()` | `apps/api/src/services/media-publish.ts` | 0 |
| `RoleRow` … `BackupRunRow` (15 aliases `*Row`) | `apps/api/src/db/schema.ts` | 0 cada |
| `MediaAssetInsert` (tipo) | `apps/api/tests/factories/index.ts` | 0 |
| `makeMediaAsset()` | `apps/api/tests/factories/index.ts` | 0 |
| `FieldCounterConfig`, `FormFieldProps`, `TagSuggestion`, `AutocompleteOption` (re-export no barrel) | `apps/web/src/components/forms/index.ts` | 0 (importados só do módulo de origem, nunca do barrel) |

`MediaAssetInsert`/`makeMediaAsset` eram o único uso do import `mediaAssets` na
factory, removido junto.

## 3. Detrito `apps/api/apps/api/data/`

**Já não existia** no repositório: `git ls-files` não rastreia nenhum caminho sob
`apps/api/apps/` e o diretório não está no disco. `.gitignore` já cobre a origem do
problema (execução com `cwd` dentro de `apps/api`):

```gitignore
# Artefato de caminho duplicado (execução com cwd já dentro de apps/api)
apps/api/apps/
```

Nenhuma ação necessária.

## 4. Relatório das ferramentas — antes × depois

### `knip` (raiz do monorepo)

| Categoria | Antes | Depois |
| :--- | ---: | ---: |
| Unused exports | 58 | **56** |
| Unused exported types | 95 | **79** |
| Unused dependencies | 1 | 1 |
| Unlisted dependencies | 1 | 1 |
| Unlisted binaries | 1 | 1 |

### `ts-prune`

- **`apps/api`** — antes: `resolveMediaByFilenames`, `IMMUTABILITY_TRIGGERS`.
  Depois: apenas `IMMUTABILITY_TRIGGERS` — **falso positivo** (é consumido por
  `apps/api/tests/immutability-triggers.test.ts`; o `tsconfig.json` do pacote só
  inclui `src/**`, então o `ts-prune` não enxerga os testes).
- **`apps/web`** — antes: os 4 re-exports de tipo do barrel `forms/index.ts`
  (removidos). Depois: **nenhum**.

### O que permaneceu (e por quê)

- **Tabelas Drizzle** exportadas (`roles`, `languages`, `licenses`,
  `categoryHighlights`, `navigation*`, `faq*`, `siteSettings`, `backupRuns`): são a
  superfície canônica do modelo. Várias ainda não têm código consumidor — pertencem
  às fases de Webmaster (#12–#15) e Backup (#16) e estão documentadas no DER. Deixar
  de exportá-las não remove código, só dificulta as fases seguintes.
- **Exports de valor usados apenas internamente** (ex.: `mediaPublicUrl`,
  `parseCookieValue`, `escapeHtml`): *não são código morto* — são usados dentro do
  próprio módulo; o `export` é supérfluo. Não foram alterados para evitar grande
  refatoração de *API surface* num card de limpeza (candidatos a um `eslint`
  rule/`no-unused-exports` futuro).
- **Dependências** (`@tiptap/extension-link`, `tailwindcss`): falsos positivos —
  consumidas indiretamente (starter-kit / `@tailwindcss/vite` + `@import` no CSS).

## 5. Verificação (gates)

`npm run lint && npm run typecheck && npm run typecheck:e2e && npm test &&
npm run build` + suíte de migrações (inclui o novo teste da `0007`) + E2E
Playwright (`E2E_MOCK_GITHUB=1`) — todos verdes. Ver o card para a saída exata.
