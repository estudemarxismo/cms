/**
 * Anti-forja do GATE 2 (card t_37f37a63; mesma classe de estudemarxismo/site#113,
 * corrigida no PR site#114).
 *
 * O job `GATE 2 — parecer @sec` NÃO pode rodar `scripts/check-gate2-review.mjs`
 * da árvore do PR (merge ref): um PR que substitua o script por `process.exit(0)`
 * forjaria o próprio veredito e ficaria verde sem parecer do @sec. O código do
 * gate tem de vir do ref base confiável (`GATE2_TARGET_REF` = `origin/main`),
 * extraído para um diretório temporário preservando o layout dos imports.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const workflow = readFileSync(resolve(process.cwd(), '.github/workflows/gate2-review.yml'), 'utf-8');
const lines = workflow.split(/\r?\n/).map((l) => l.trim());

describe('GATE 2 — anti-forja: o gate roda o check do ref base, nunca da árvore do PR', () => {
  it('não executa check-gate2-review.mjs a partir da árvore do PR', () => {
    expect(lines).not.toContain('run: node scripts/check-gate2-review.mjs');
    expect(lines).not.toContain('node scripts/check-gate2-review.mjs');
  });

  it('materializa scripts/ do ref base confiável e roda de lá (fail-closed)', () => {
    expect(workflow).toContain('GATE2_TARGET_REF: origin/main');
    expect(workflow).toContain('set -euo pipefail');
    expect(workflow).toContain('git rev-parse --verify "${ref}^{commit}" >/dev/null');
    expect(workflow).toContain('git archive --format=tar "$ref" scripts | tar -x -C "$gate_tmp"');
    expect(lines).toContain('test -f "$gate_tmp/scripts/check-gate2-review.mjs"');
    expect(lines).toContain('node "$gate_tmp/scripts/check-gate2-review.mjs"');
  });

  it('mantém fetch-depth: 0 (o script lê o repositório por merge-base/diff)', () => {
    expect(workflow).toContain('fetch-depth: 0');
  });
});
