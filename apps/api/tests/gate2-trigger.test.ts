/**
 * Invariante do GATE 2 — o gatilho é `pull_request_target` (card t_2b76109d;
 * espelha a migração de `estudemarxismo/site#125`, issue #113).
 *
 * Em `pull_request` o GitHub executa a definição de workflow TRAZIDA PELO PR
 * (merge ref): editar `.github/workflows/gate2-review.yml` — p. ex. trocar o
 * `run:` do passo do gate por `echo ok` — neutralizaria o passo e deixaria o
 * check obrigatório `GATE 2 — parecer @sec` VERDE sem parecer. Em
 * `pull_request_target` o GitHub executa SEMPRE a definição do branch padrão
 * (a `main`), então a edição trazida pelo PR é ignorada.
 *
 * O teste afirma a forma do YAML (não o comportamento do runner — este não pode
 * ser exercido localmente), cobrindo exatamente o que a migração garante:
 *  - o gatilho é `pull_request_target` e NÃO `pull_request`;
 *  - o checkout é EXPLÍCITO do branch padrão (`github.event.repository.default_branch`),
 *    com `fetch-depth: 0` e `persist-credentials: false`, e o `ref:` NUNCA usa
 *    `github.event.pull_request.*`/`github.head_ref` (regra Semgrep
 *    `pull-request-target-code-checkout`, check obrigatório);
 *  - o head do PR entra só como OBJETO git (`refs/pull/<N>/head`), validado
 *    contra o `head.sha` do evento (fail-closed);
 *  - token de leitura, nenhum `run`/checkout de código do PR.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const WORKFLOW_PATH = path.resolve(process.cwd(), '.github/workflows/gate2-review.yml');

describe('GATE 2 — gatilho pull_request_target (anti-forja do próprio workflow)', () => {
  const wf = readFileSync(WORKFLOW_PATH, 'utf-8');
  const lines = wf.split(/\r?\n/).map((l) => l.trim());

  it('usa pull_request_target e não pull_request', () => {
    expect(wf).toContain('pull_request_target:');
    // Nenhuma linha do YAML é o gatilho `pull_request:` (o de `pull_request_target`
    // é uma chave distinta; `pull_request.` aparece só dentro de expressões).
    expect(lines).not.toContain('pull_request:');
  });

  it('faz checkout explícito do branch padrão, sem persistir credenciais', () => {
    expect(lines).toContain('ref: ${{ github.event.repository.default_branch }}');
    // O `ref:` NUNCA pode referenciar o head/merge ref do PR.
    expect(
      lines.some((l) => /^ref:\s*\$\{\{\s*github\.(event\.pull_request\.|head_ref)/.test(l)),
    ).toBe(false);
    expect(lines).toContain('persist-credentials: false');
    expect(wf).toContain('fetch-depth: 0');
  });

  it('materializa o head do PR só como objeto git, validado contra o head do evento', () => {
    expect(wf).toContain('+refs/pull/${PR_NUMBER}/head:refs/gate2/prhead');
    expect(wf).toContain('!= "$HEAD_SHA"');
  });

  it('não faz checkout/run de código do PR e usa token de leitura', () => {
    expect(wf).not.toContain('github.event.pull_request.head.ref');
    expect(wf).toContain('pull-requests: read');
  });
});
