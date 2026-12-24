# Runbook — Push protection do GitHub no publish: validação manual (422 `PUBLISH_SECRET_SCANNING_BLOCKED`)

**Escopo:** roteiro reproduzível para validar a **push protection** (secret scanning) do GitHub no
caminho de publicação do CMS (`estudemarxismo/site`) e o contrato **422
`PUBLISH_SECRET_SCANNING_BLOCKED`** — incluindo o **caminho real do GitHub App** (identidade de
produção), que a validação do PR `#180` não cobriu (achado **P4** do parecer
`docs/reviews/push-protection-publish-422-review.md` — PR `#182`, card `t_28eb1195`).

| Referência | Papel |
| :--- | :--- |
| `t_3a447d62` · PR `#180` · Issue `#181` | implementação do 422 (já na `main` em `e707be8`) |
| `t_2b9b1c53` | este roteiro + rastreabilidade Issue/PR/handoff (P4) |
| `t_a84773f5` | correção do runbook/hint/UI (P1/P2/S1/S2) — bypass e log |
| [`incidentes.md`](./incidentes.md) | operação no incidente — linha `422 PUBLISH_SECRET_SCANNING_BLOCKED` |
| [`gate-merge.md`](./gate-merge.md) | GATE 2: commit com a Issue, `Closes #N` no PR, handoff com roteiro + Accuracy Score |

---

## 1. Fatos e pré-requisitos

| Fato | Como confirmar | Resultado esperado |
| :--- | :--- | :--- |
| Push protection ligada em `site` (e `cms`/`schemas`) | `gh api repos/estudemarxismo/site --jq '.security_and_analysis.secret_scanning_push_protection.status'` | `enabled` |
| Sem alerta aberto e sem branch de probe no `site` | `gh api 'repos/estudemarxismo/site/secret-scanning/alerts?state=open' --jq 'length'` · `gh api repos/estudemarxismo/site/branches --paginate --jq '.[].name'` | `0` · só `main` |
| Em produção o push é feito pelo **GitHub App** (installation token), não por um usuário | `apps/api/src/index.ts` (`getAuthToken: () => githubClient.getInstallationToken()`) → `apps/api/src/git/site-repo.ts` (`runGitRemote`/`buildGitAuthEnv`) | identidade `estudemarxismo-cms[bot]`; sem usuário humano |
| O App **não** é isento de push protection (medido em `t_29853cda`) | — | o push do App é bloqueado igual |
| A URL `…/security/secret-scanning/unblock-secret/<token>` **só abre para o usuário que fez o push**; outro usuário recebe `404` | docs GitHub, *Working with push protection from the command line* § Bypassing push protection | URL gerada por push do **App** não é acionável por humano (achado P1 → `t_a84773f5`) |

> **Consequência:** validar com a credencial pessoal (`GH_TOKEN`) prova o toggle do repositório e a
> classificação do GH013, **não** o caminho de produção. Para o caminho real use a identidade do App
> (§3).

---

## 2. Caminho A — determinístico, sem GitHub (testes)

Um `git push` **real** contra um remoto *bare* cujo hook `pre-receive` devolve o payload GH013 do
GitHub (fixture do próprio teste): sem rede e sem credencial. É o que o CI roda.

```bash
npx vitest run apps/api/tests/publish-secret-scanning-blocked.test.ts
```

Resultado esperado (vitest 4.1.12, medido em `e707be8`, 24/12/2026):

```text
✓ apps/api/tests/publish-secret-scanning-blocked.test.ts (14 tests)
Test Files  1 passed (1)
     Tests  14 passed (14)
```

O caso `push real (bare + hook GH013) → 422 PUBLISH_SECRET_SCANNING_BLOCKED com bypassUrl e nada aberto` do
teste chama `POST /api/drafts/:id/publish` e prova:

| Esperado | Evidência |
| :--- | :--- |
| `422` com `{ error: 'PUBLISH_SECRET_SCANNING_BLOCKED', message, stage: 'push', subcode: 'SECRET_SCANNING_BLOCKED', bypassUrl }` | corpo da resposta |
| Nenhuma branch `editorial/*` no remoto; `createPullRequest` não chamado; rascunho segue `in_review` | `git ls-remote --heads`, spies e banco |
| Auditoria `draft.publish_secret_scanning_blocked` + alerta `publish.secret_scanning_blocked` | `audit_logs` e `alertSink.notify` |
| `422` não relacionado continua `ASTRO_CHECK_FAILED` (não vira segredo) | caso de regressão |

Cobertura complementar (rota estrutural + UI — 11 testes: 8 + 3):

```bash
npx vitest run apps/api/tests/webmaster-navigation-publish.test.ts apps/web/tests/publish-error-push-protection.test.ts
```

---

## 3. Caminho B — push real pelo GitHub App (identidade de produção)

**Pré-requisitos:** as envs do App (`GITHUB_APP_ID`, `GITHUB_APP_INSTALLATION_ID`,
`GITHUB_APP_PRIVATE_KEY_BASE64`), clone do CMS com dependências instaladas (`npm ci` exige
`NODE_AUTH_TOKEN`) e rede para `github.com`/`api.github.com`. Rode **onde as envs do App existem**
(ex.: shell da VPS do CMS com as envs do Coolify carregadas) — não copie a chave privada para outro
lugar.

A sonda abaixo (`probe-push-protection.mts`, descartável — **não commitar**) usa o mesmo motor do
publish (`SiteRepoService.commitAndPushBranch` + `createGitHubAppClient().getInstallationToken()`)
e empurra `editorial/probe-push-protection-app-<ts>` com um par RSA **descartável** gerado em
memória: nenhum segredo literal no repositório nem neste roteiro. O mesmo arquivo atende o caminho
com credencial pessoal (§4) via `PP_PROBE_IDENTITY=user`.

```ts
// probe-push-protection.mts — sonda DESCARTÁVEL da push protection (não commitar).
// Uso, do diretório raiz de um clone do CMS:  npx tsx probe-push-protection.mts
// Identidade do push: GitHub App (padrão, quando as envs GITHUB_APP_* existem) ou
// credencial pessoal (PP_PROBE_IDENTITY=user GH_TOKEN=$(gh auth token)).
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGitHubAppClient } from './apps/api/src/git/github-app.ts';
import { GitPushError, SiteRepoService } from './apps/api/src/git/site-repo.ts';

const env = process.env;
const hasAppCreds = Boolean(
  env.GITHUB_APP_ID && env.GITHUB_APP_INSTALLATION_ID && env.GITHUB_APP_PRIVATE_KEY_BASE64,
);
const identity = env.PP_PROBE_IDENTITY ?? (hasAppCreds ? 'app' : 'user');
if (identity === 'app' && !hasAppCreds) {
  throw new Error(
    'Identidade app: faltam GITHUB_APP_ID/GITHUB_APP_INSTALLATION_ID/GITHUB_APP_PRIVATE_KEY_BASE64.',
  );
}
if (identity === 'user' && !env.GH_TOKEN) {
  throw new Error('Identidade user: defina GH_TOKEN (ex.: GH_TOKEN=$(gh auth token)).');
}

const remoteUrl = env.PP_PROBE_REMOTE ?? 'https://github.com/estudemarxismo/site.git';
const branchName = `editorial/probe-push-protection-${identity}-${Date.now()}`;
const cloneDir = mkdtempSync(join(tmpdir(), 'pp-probe-'));

const appClient =
  identity === 'app'
    ? createGitHubAppClient({
        appId: env.GITHUB_APP_ID!.trim(),
        installationId: env.GITHUB_APP_INSTALLATION_ID!.trim(),
        privateKeyBase64: env.GITHUB_APP_PRIVATE_KEY_BASE64!.trim(),
        owner: 'estudemarxismo',
        repo: 'site',
      })
    : null;
const getAuthToken = appClient
  ? () => appClient.getInstallationToken()
  : async () => env.GH_TOKEN as string;

const repo = new SiteRepoService({ repoPath: join(cloneDir, 'site'), remoteUrl, getAuthToken });

// Conteúdo-armadilha: par de chaves RSA descartável, gerado agora (nada de segredo literal).
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const trap = [
  'probe de push protection (descartavel; chave gerada so para este teste)',
  privateKey.export({ type: 'pkcs1', format: 'pem' }).toString(),
  '',
].join('\n');

console.log('identidade:', identity);
try {
  await repo.commitAndPushBranch({
    branchName,
    relativePath: 'probe/push-protection.txt',
    fileContent: trap,
    commitMessage: 'probe: push protection (descartavel)',
    runAstroCheck: false,
  });
  console.log('RESULTADO: push PASSOU — push protection NAO bloqueou (verifique o toggle do repo)');
  console.log('branch do probe removida:', await repo.deleteRemoteBranch(branchName));
} catch (error) {
  if (error instanceof GitPushError) {
    console.log('RESULTADO: GitPushError', error.subcode);
    console.log(
      'bypassUrl:',
      error.bypassUrl?.replace(/unblock-secret\/.*/, 'unblock-secret/<token>') ?? null,
    );
    console.log('detail tem GH013:', /GH013/.test(error.detail ?? ''));
    console.log('detail tem GITHUB PUSH PROTECTION:', /GITHUB PUSH PROTECTION/.test(error.detail ?? ''));
  } else {
    console.log('RESULTADO: erro inesperado:', error);
  }
} finally {
  const heads = execFileSync(
    'git',
    ['ls-remote', '--heads', remoteUrl, `refs/heads/${branchName}`],
    { encoding: 'utf-8' },
  );
  console.log('branch criada no remoto:', heads.trim().length > 0);
  rmSync(cloneDir, { recursive: true, force: true });
}
```

**Passo a passo:**

1. Salve o código acima como `probe-push-protection.mts` na raiz do clone do CMS e rode:

   ```bash
   npx tsx probe-push-protection.mts
   ```

   Resultado esperado (identidade `app`):

   ```text
   identidade: app
   RESULTADO: GitPushError SECRET_SCANNING_BLOCKED
   bypassUrl: https://github.com/estudemarxismo/site/security/secret-scanning/unblock-secret/<token>
   detail tem GH013: true
   detail tem GITHUB PUSH PROTECTION: true
   branch criada no remoto: false
   ```

2. **Sem resíduo:** `git ls-remote --heads https://github.com/estudemarxismo/site.git 'refs/heads/editorial/probe-*'` → vazio; `gh api 'repos/estudemarxismo/site/secret-scanning/alerts?state=open' --jq 'length'` → `0`; `gh api repos/estudemarxismo/site/branches --paginate --jq '.[].name'` → só `main`.
3. **O `404` esperado da URL:** abra o `bypassUrl` (o token completo, não o mascarado) autenticado como `opedropontes` → **`404`**. A URL só abre para quem fez o push; o App não tem identidade de usuário. É o comportamento previsto (P1), não defeito do CMS — a URL gerada pelo push do App não deve ser tratada como acionável. O procedimento de bypass vigente é o da linha `422 PUBLISH_SECRET_SCANNING_BLOCKED` em [`incidentes.md`](./incidentes.md) (em correção no `t_a84773f5`).
4. **No publish real:** um rascunho com a mesma armadilha, publicado pela API (`POST /api/drafts/:id/publish` com `{ "expectedVersion": <n> }`), devolve o mesmo `422` (`stage: 'push'`, `bypassUrl`) e deixa no log `site.publish.push_failed { subcode: 'SECRET_SCANNING_BLOCKED', reason: <500 chars> }` — o `reason` **não** contém a localização nem a URL (achado P2; o `detail` cru corta em 1000 chars antes do token da URL).

> **Sonda exercitada localmente** contra o remoto *bare* + hook GH013 da §2 (mesmo código, saída
> idêntica à esperada); a execução contra o GitHub real exige as envs do App (VPS/Coolify).

---

## 4. Caminho C — push real com credencial pessoal (`GH_TOKEN`) — prova só o toggle

```bash
PP_PROBE_IDENTITY=user GH_TOKEN=$(gh auth token) npx tsx probe-push-protection.mts
```

Esperado: `identidade: user`, `RESULTADO: GitPushError SECRET_SCANNING_BLOCKED`, `bypassUrl` presente
e `branch criada no remoto: false`. Confirma o toggle do repositório e a classificação do GH013; a
URL fica vinculada ao usuário humano `opedropontes` (quem empurrou). **Não** use este resultado para
afirmar que o caminho do App funciona (foi a limitação apontada em P1). **Não** submeta o bypass
numa validação de rotina (cria uma liberação de 3 h e auditoria no repositório).

---

## 5. Handoff: roteiro + tabela de checks + `Accuracy Score: 0–100`

Regra do PO (22/12/2026), cobrada no achado **P4** do review do PR `#180`: o handoff (comentário do
card, corpo do PR e comentário na Issue) traz o **roteiro de validação manual** (comando/URL → ação →
resultado esperado), a **tabela de checks** com a saída real e o **`Accuracy Score: 0–100`**. O
checklist normativo está em [`gate-merge.md`](./gate-merge.md) §7 — e vale para todo commit
(`… (#N)` no título ou `Closes #N` no corpo) e todo PR (`Closes #N` no corpo).

Modelo (copie e preencha; a tabela de checks é a mesma do review — comando · versão · exit · SHA):

```markdown
**Roteiro de validação manual**
1. `npx vitest run apps/api/tests/publish-secret-scanning-blocked.test.ts` → 1 arquivo / 14 testes passed.
2. `gh api repos/estudemarxismo/site --jq '.security_and_analysis.secret_scanning_push_protection.status'` → `enabled`.
3. (caminho do App, §3) `npx tsx probe-push-protection.mts` → `GitPushError SECRET_SCANNING_BLOCKED`, `bypassUrl` presente, `branch criada no remoto: false`.

| Check | Comando · versão | Resultado | SHA |
| :--- | :--- | :--- | :--- |
| Testes | `npx vitest run …` | exit 0 · 14/14 | `<sha>` |
| Lint | `npm run lint` | exit 0 · 0 erros | `<sha>` |
| Markdown | `npm run lint:md` | exit 0 · 0 issues | `<sha>` |

**Accuracy Score: <0–100>** — se < 100, liste as ações que faltam.
```

Critério do `Accuracy Score`: `100` = todo item do escopo provado com a saída real colada; `90–99` =
escopo entregue com uma prova que depende de credencial/ambiente externo (diga qual); `< 90` = falta
item do escopo ou prova relevante — não pedir aprovação.
