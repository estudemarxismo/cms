/**
 * E2E do fluxo editorial do CMS (Issue #53) — Playwright + axe-core.
 *
 * Cobre o caminho completo que a Fase 4 precisa blindar:
 *   (a) login dev (escritor)
 *   (b) criação de rascunho (lazy draft → Salvar)
 *   (c) edição (editor rico + campos obrigatórios da ficha)
 *   (d) envio para revisão
 *   (e) revisão/entrega à publicação (revisor, trocando de papel pelo dev-login)
 *   (f) publicação via Pull Request com GitHub App MOCKADO + webhook de merge
 *
 * Nenhuma asserção depende de `waitForTimeout`: todo estado é esperado por
 * role/label/texto (acessibilidade) ou por resposta de API.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { createHmac } from 'node:crypto';
import {
  E2E_REVIEWER,
  E2E_WEBHOOK_SECRET,
  E2E_WEBMASTER,
  E2E_WRITER,
  WEB_BASE_URL,
} from './paths';

const DRAFT_TITLE = 'A Ideologia Alemã — nota editorial E2E';
const DRAFT_BODY =
  'A história de todas as sociedades até hoje é a história da luta de classes.\n';

// Locators reutilizados (sempre por papel/label — nunca por classe ou posição).
const loginScreen = (page: Page) => page.getByTestId('cms-login-screen');
const mainNav = (page: Page) => page.getByRole('navigation', { name: 'Seções do CMS' });

/**
 * Asserção de toast determinística.
 *
 * O `ToastProvider` mantém vários toasts vivos ao mesmo tempo (5000ms cada) e
 * renderiza a lista na ordem mais antigo → mais novo. Um locator posicional
 * (`.first()`) apontava para o toast MAIS ANTIGO ainda vivo, então a asserção
 * dependia de todos os toasts anteriores já terem expirado quando o novo
 * aparecia — uma corrida de timing (flake observada 1×).
 *
 * Aqui o locator é ancorado no TEXTO da mensagem e no TOM do toast — e usa
 * `.last()` (o toast mais recente dentro do conjunto casado, já que a lista é
 * anexada no fim), nunca a posição absoluta. Assim esperamos exatamente o toast
 * do passo em questão, independentemente do que veio antes.
 */
const toastWithText = (page: Page, message: string) =>
  page.getByTestId('cms-toast').filter({ hasText: message }).last();

async function expectToast(
  page: Page,
  message: string,
  tone: 'success' | 'error' | 'info' = 'success',
): Promise<void> {
  const toast = toastWithText(page, message);
  await expect(toast).toBeVisible();
  await expect(toast).toHaveAttribute('data-toast-tone', tone);
  await expect(toast).toContainText(message);
}

async function ensureCollaborators(api: APIRequestContext): Promise<void> {
  const login = await api.post('/api/auth/dev-login', { data: { email: E2E_WEBMASTER.email } });
  expect(login.status(), 'dev-login do webmaster de teste').toBe(200);

  for (const collaborator of [E2E_WRITER, E2E_REVIEWER]) {
    const res = await api.post('/api/users', {
      data: {
        email: collaborator.email,
        name: collaborator.name,
        role: collaborator.role,
        active: true,
      },
    });
    // 201 = criado; 409 = já existe (execução anterior no mesmo banco).
    expect([201, 409], `usuário ${collaborator.email}`).toContain(res.status());
  }
}

async function gotoLoginScreen(page: Page): Promise<void> {
  // Em dev o servidor autentica automaticamente com DEV_AUTH_EMAIL quando não há
  // cookie; para chegar à tela de login é preciso encerrar a sessão antes (é o
  // mesmo caminho que o botão "Sair" percorre).
  const res = await page.request.post('/api/auth/logout');
  expect(res.status()).toBe(200);
  await page.goto('/login');
  await expect(loginScreen(page)).toBeVisible();
}

async function loginAs(page: Page, name: string): Promise<void> {
  await gotoLoginScreen(page);
  await page.getByRole('button', { name: `Entrar como ${name}` }).click();
  await expect(mainNav(page)).toBeVisible();
}

async function logout(page: Page): Promise<void> {
  await page.getByTestId('logout-button').click();
  await expect(loginScreen(page)).toBeVisible();
}

/** Login dev como o webmaster semeado no boot (localizado pelo e-mail fixture). */
async function loginAsWebmaster(page: Page): Promise<void> {
  await gotoLoginScreen(page);
  await page
    .locator('li')
    .filter({ hasText: E2E_WEBMASTER.email })
    .getByRole('button', { name: /^Entrar como / })
    .click();
  await expect(mainNav(page)).toBeVisible();
}

/**
 * Auditoria axe-core (WCAG 2.2 AA) em navegador real: zero violações
 * sérias/críticas e prova de que `target-size` (`wcag22aa`) realmente rodou.
 * Sem exclusões: qualquer nó da página entra na medição (inclusive contraste).
 */
async function expectNoBlockingViolations(page: Page, state: string): Promise<void> {
  const builder = new AxeBuilder({ page }).withTags([
    'wcag2a',
    'wcag2aa',
    'wcag21a',
    'wcag21aa',
    'wcag22aa',
  ]);
  const results = await builder.analyze();
  const blocking = results.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  const report = blocking
    .map((v) => `${v.id} [${v.impact}] ${v.nodes.length} nó(s): ${v.help}`)
    .join('\n');
  expect(blocking, `Violações sérias/críticas de a11y em "${state}":\n${report}`).toHaveLength(0);
  expect(
    results.passes.map((rule) => rule.id),
    `A regra target-size (wcag22aa) não rodou em "${state}" — auditoria sem poder de detecção.`,
  ).toContain('target-size');
}

/**
 * Mede no Chromium a razão de contraste WCAG 2.x do texto `text` contra o
 * primeiro fundo opaco acima dele, compondo a `opacity` acumulada dos
 * ancestrais na cor de frente (é o mecanismo do achado A8: `opacity-60` no
 * rótulo levava `--ink-muted` de 5,52:1 para 2,47:1).
 */
async function measureTextContrast(
  page: Page,
  text: string,
): Promise<{ ratio: number; fg: string; bg: string; opacity: number }> {
  return page.getByText(text, { exact: true }).evaluate((el) => {
    const channels = (value: string): number[] => (value.match(/[\d.]+/g) ?? []).map(Number);
    const luminance = (rgb: number[]): number => {
      const [r, g, b] = rgb.map((c) => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    let background: number[] | null = null;
    let opacity = 1;
    for (let node: Element | null = el; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      opacity *= Number(style.opacity);
      if (!background) {
        const [r, g, b, a = 1] = channels(style.backgroundColor);
        if (a === 1) background = [r, g, b];
      }
    }
    const bg = background ?? [255, 255, 255];
    const [fr, fg, fb] = channels(getComputedStyle(el).color);
    const blended = [fr, fg, fb].map((c, i) => c * opacity + bg[i] * (1 - opacity));
    const [hi, lo] = [luminance(blended), luminance(bg)].sort((x, y) => y - x);
    return {
      ratio: (hi + 0.05) / (lo + 0.05),
      fg: `rgb(${blended.map(Math.round).join(', ')})`,
      bg: `rgb(${bg.join(', ')})`,
      opacity: Number(opacity.toFixed(2)),
    };
  });
}

async function listMyDrafts(page: Page): Promise<Array<{ id: string; status: string; slug: string; title: string }>> {
  const res = await page.request.get('/api/drafts?mine=true');
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { drafts: Array<{ id: string; status: string; slug: string; title: string }> };
  return body.drafts;
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ playwright }) => {
  const api = await playwright.request.newContext({ baseURL: WEB_BASE_URL });
  try {
    await ensureCollaborators(api);
  } finally {
    await api.dispose();
  }
});

test('(a–f) fluxo editorial: login → criar → editar → revisar → publicar (PR mockado)', async ({
  page,
}) => {
  // ── (a) Login dev como ESCRITOR ────────────────────────────────────────────
  await gotoLoginScreen(page);
  await expect(
    page.getByRole('heading', { name: 'Entrar no CMS (Modo Desenvolvimento)' }),
  ).toBeVisible();
  await page.getByRole('button', { name: `Entrar como ${E2E_WRITER.name}` }).click();

  await expect(mainNav(page)).toBeVisible();
  // #198 — pós-login a seção inicial é a Home (Início); Rascunhos abre pela sidebar.
  await expect(page.getByTestId('dashboard-home')).toBeVisible();
  // ... e a sidebar nasce expandida (256px) — R2/R3.
  await expect(page.getByTestId('app-sidebar')).toHaveAttribute('data-collapsed', 'false');
  const draftsNav = mainNav(page).getByRole('button', { name: /^Rascunhos/ });
  await draftsNav.click();
  await expect(draftsNav).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { name: 'Meus Rascunhos' })).toBeVisible();
  // Escritor não pode ver a fila de revisão nem a área de equipe.
  await expect(mainNav(page).getByRole('button', { name: /^Revisão/ })).toHaveCount(0);

  // ── (b) Criar rascunho (lazy draft, sem autosave) ──────────────────────────
  await page.getByRole('button', { name: 'Novo Conteúdo' }).click();
  await expect(page.getByRole('tab', { name: 'Editor & Preview' })).toBeVisible();
  // R3 (spec §8 bullet 10) — o editor auto-colapsa a sidebar para 64px sem gravar a preferência.
  const sidebar = page.getByTestId('app-sidebar');
  await expect(sidebar).toHaveAttribute('data-collapsed', 'true');
  await expect.poll(async () => Math.round((await sidebar.boundingBox())?.width ?? 0)).toBe(64);
  expect(await page.evaluate(() => window.localStorage.getItem('cms.sidebar.collapsed'))).toBeNull();
  await expect(page.getByTestId('autosave-status')).toContainText('ainda não salvo');

  // (c) Edição no editor rico: título + corpo MDX
  await page.locator('#ed-titulo').fill(DRAFT_TITLE);
  const proseMirror = page.getByTestId('editor-main-column').locator('.ProseMirror');
  await proseMirror.click();
  await page.keyboard.type(DRAFT_BODY);

  // (c) Campos obrigatórios da ficha (título, resumo, autor, direitos autorais)
  await page.getByRole('tab', { name: /Ficha & Metadados/ }).click();
  await expect(page.getByTestId('metadata-panel')).toBeVisible();
  await expect(page.locator('#meta-titulo')).toHaveValue(DRAFT_TITLE);
  await page
    .locator('#ed-resumo')
    .fill('Resumo editorial sintético criado pelo teste E2E do CMS, sem dado pessoal real.');
  await page.locator('#ed-autor').fill('Friedrich Engels');
  await page.locator('#ed-autor').press('Enter');
  await expect(page.getByTestId('author-row-0')).toBeVisible();
  // D1 (ADR-0016 §8): o escritor NÃO atesta a revisão de direitos — o checkbox
  // fica somente leitura para o autor e a confirmação é feita por revisor/webmaster
  // na etapa (e). Aqui basta o schema ficar válido com o campo desmarcado.
  await expect(page.locator('#ed-direitos')).toBeDisabled();

  await expect(page.getByTestId('zod-schema-pill')).toContainText('Pronto para revisão');

  // Salvar (manual — nada foi persistido até aqui)
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await expectToast(page, 'Rascunho criado e salvo com sucesso.');

  const afterCreate = await listMyDrafts(page);
  const draft = afterCreate.find((item) => item.title === DRAFT_TITLE);
  expect(draft, 'rascunho criado e listado pelo autor').toBeTruthy();
  expect(draft!.status).toBe('draft');
  const draftId = draft!.id;

  // ── (c) Editar rascunho já persistido ─────────────────────────────────────
  await page.getByRole('tab', { name: 'Editor & Preview' }).click();
  await proseMirror.click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type('O manuscrito de 1846 permaneceu inédito em vida dos autores.\n');
  await expect(page.getByTestId('autosave-status')).toContainText('Alterações não salvas');

  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByTestId('autosave-status')).toContainText('Salvo às');

  const afterEdit = await listMyDrafts(page);
  expect(afterEdit.find((item) => item.id === draftId)?.status).toBe('draft');

  // ── (d) Enviar para revisão ───────────────────────────────────────────────
  await page.getByRole('button', { name: 'Enviar para revisão' }).click();
  await expectToast(page, 'Rascunho enviado para a fila de revisão.');

  await expect
    .poll(async () => (await listMyDrafts(page)).find((item) => item.id === draftId)?.status)
    .toBe('in_review');

  // ── (e) Trocar de papel: ESCRITOR → REVISOR ───────────────────────────────
  await logout(page);
  await loginAs(page, E2E_REVIEWER.name);

  // D1 (ADR-0016 §8): a atestação de direitos é ato do papel de publicação.
  // O revisor confirma o campo (o publish só aceita `status: publicado` com ele
  // marcado) e recarrega a fila para pegar a versão nova no `expectedVersion`.
  const detailRes = await page.request.get(`/api/drafts/${draftId}`);
  expect(detailRes.status()).toBe(200);
  const detail = (await detailRes.json()) as { draft: { payload: Record<string, unknown> } };
  const attestRes = await page.request.patch(`/api/drafts/${draftId}`, {
    data: { payload: { ...detail.draft.payload, revisao_direitos_autorais: true } },
  });
  expect(attestRes.status(), 'revisor atesta a revisão de direitos').toBe(200);
  await page.reload();
  await expect(mainNav(page)).toBeVisible();

  await mainNav(page).getByRole('button', { name: /^Revisão/ }).click();
  await expect(page.getByRole('heading', { name: 'Fila de Revisão' })).toBeVisible();

  const reviewRow = page.getByTestId(`draft-row-${draftId}`);
  await expect(reviewRow).toBeVisible();
  await expect(reviewRow).toContainText(DRAFT_TITLE);
  await expect(reviewRow).toContainText('Em revisão');
  // A lista oferece a publicação via PR (substitui o antigo "Aprovar", que
  // publicava direto no SQLite e não abria branch/PR no Git).
  const publishButton = reviewRow.getByRole('button', {
    name: 'Publicar via PR',
  });
  await expect(publishButton).toBeVisible();

  // ── (f) Publicar via Pull Request PELA UI (GitHub App mockado / git local) ──
  await publishButton.click();

  // A UI expõe o link do PR no banner de sucesso (fonte da verdade = Git).
  const prLink = page.getByTestId('publish-pr-link');
  await expect(prLink).toBeVisible();
  const prHref = await prLink.getAttribute('href');
  expect(prHref).toMatch(/^https:\/\/github\.com\/estudemarxismo\/site\/pull\/\d+$/);
  const prNumber = Number((prHref ?? '').split('/').pop());
  expect(prNumber).toBeGreaterThanOrEqual(9000);
  const branchName = `editorial/textos-${draft!.slug}`;

  // Contrato confirmado via API autenticada: o rascunho passou a `pr_open`.
  await expect
    .poll(async () => {
      const res = await page.request.get(`/api/drafts/${draftId}`);
      if (res.status() !== 200) return null;
      const body = (await res.json()) as { draft: { status: string; prUrl: string | null } };
      return { status: body.draft.status, prUrl: body.draft.prUrl };
    })
    .toEqual({ status: 'pr_open', prUrl: prHref });

  // O item sai da fila de revisão (pr_open não é mais in_review).
  await page.reload();
  await expect(mainNav(page)).toBeVisible();
  await mainNav(page).getByRole('button', { name: /^Revisão/ }).click();
  await expect(page.getByRole('heading', { name: 'Fila de Revisão' })).toBeVisible();
  await expect(page.getByTestId(`draft-row-${draftId}`)).toHaveCount(0);

  // Webhook de merge do GitHub (assinatura HMAC real, segredo sintético).
  const webhookPayload = JSON.stringify({
    action: 'closed',
    number: prNumber,
    pull_request: {
      number: prNumber,
      merged: true,
      merge_commit_sha: null,
      html_url: prHref,
      merged_by: { login: 'estudemarxismo-e2e' },
      head: { ref: branchName },
      base: { ref: 'main' },
      user: { login: 'estudemarxismo-e2e' },
    },
    repository: { full_name: 'estudemarxismo/site' },
  });
  const signature = `sha256=${createHmac('sha256', E2E_WEBHOOK_SECRET)
    .update(webhookPayload, 'utf-8')
    .digest('hex')}`;

  const webhookRes = await page.request.post('/api/webhooks/github', {
    headers: {
      'content-type': 'application/json',
      'x-github-event': 'pull_request',
      'x-hub-signature-256': signature,
    },
    data: webhookPayload,
  });
  expect(webhookRes.status()).toBe(200);
  const webhookBody = (await webhookRes.json()) as {
    handled: boolean;
    status?: string;
    branchPruned?: boolean;
  };
  expect(webhookBody).toMatchObject({ handled: true, status: 'published', branchPruned: true });

  // ── Verificação final: após o merge, o conteúdo sai do estúdio. A tela
  //    "Meus Rascunhos" (default = status ATIVOS) NÃO deve mais listá-lo; ele só
  //    aparece com filtro explícito `?status=published`. ─────────────────────
  await logout(page);
  await loginAs(page, E2E_WRITER.name);
  await mainNav(page).getByRole('button', { name: /^Rascunhos/ }).click();
  await expect(page.getByRole('heading', { name: 'Meus Rascunhos' })).toBeVisible();

  // Fix "Meus Rascunhos lista acervo publicado": o default ativo exclui o publicado.
  await expect(page.getByTestId(`draft-row-${draftId}`)).toHaveCount(0);

  // Contrato do endpoint confirmado ponta a ponta: o rascunho do autor está
  // `published` e é acessível apenas com o filtro explícito correspondente.
  const publishedListRes = await page.request.get('/api/drafts?mine=true&status=published');
  expect(publishedListRes.status()).toBe(200);
  const publishedList = (await publishedListRes.json()) as {
    drafts: Array<{ id: string; status: string }>;
  };
  const publishedItem = publishedList.drafts.find((item) => item.id === draftId);
  expect(publishedItem?.status).toBe('published');

  // Histórico editorial (leitura autenticada) fecha o ciclo com rastreabilidade.
  const historyRes = await page.request.get(`/api/drafts/${draftId}/history`);
  expect(historyRes.status()).toBe(200);
  const history = (await historyRes.json()) as {
    events: Array<{ kind: string; action: string; toStatus?: string | null }>;
  };
  const kinds = history.events.map((event) => event.kind);
  const actions = history.events.map((event) => event.action);
  const toStatuses = history.events.map((event) => event.toStatus ?? '');
  expect(kinds).toEqual(expect.arrayContaining(['created', 'submitted', 'pr_opened', 'pr_merged']));
  expect(actions).toEqual(
    expect.arrayContaining(['draft.created', 'draft.status_changed', 'draft.pr_opened', 'draft.pr_merged']),
  );
  expect(toStatuses).toContain('published');
});

test('a11y (axe-core): tela de login sem violações sérias/críticas', async ({ page }) => {
  await gotoLoginScreen(page);

  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();

  const blocking = results.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  const report = blocking
    .map((v) => `${v.id} [${v.impact}] ${v.nodes.length} nó(s): ${v.help}`)
    .join('\n');
  expect(blocking, `Violações sérias/críticas de a11y no login:\n${report}`).toHaveLength(0);
});

test('a11y (axe-core): listagem autenticada de rascunhos sem violações sérias/críticas', async ({
  page,
}) => {
  await loginAs(page, E2E_WRITER.name);
  await mainNav(page).getByRole('button', { name: /^Rascunhos/ }).click();
  await expect(page.getByRole('heading', { name: 'Meus Rascunhos' })).toBeVisible();

  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();

  const blocking = results.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  const report = blocking
    .map((v) => `${v.id} [${v.impact}] ${v.nodes.length} nó(s): ${v.help}`)
    .join('\n');
  expect(blocking, `Violações sérias/críticas de a11y na listagem:\n${report}`).toHaveLength(0);
});

test('a11y (axe-core): Área do Webmaster (4 abas) com WCAG 2.2 AA em navegador real', async ({
  page,
}) => {
  // O webmaster é semeado no boot com o nome default do seed — localiza pelo e-mail fixture.
  await gotoLoginScreen(page);
  await page
    .locator('li')
    .filter({ hasText: E2E_WEBMASTER.email })
    .getByRole('button', { name: /^Entrar como / })
    .click();
  await expect(mainNav(page)).toBeVisible();
  await mainNav(page).getByRole('button', { name: 'Webmaster' }).click();
  await expect(page.getByTestId('webmaster-navigation-panel')).toBeVisible();

  const expectNoBlockingViolations = async (state: string): Promise<void> => {
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    const blocking = results.violations.filter(
      (violation) => violation.impact === 'serious' || violation.impact === 'critical',
    );
    const report = blocking
      .map((v) => `${v.id} [${v.impact}] ${v.nodes.length} nó(s): ${v.help}`)
      .join('\n');
    expect(
      blocking,
      `Violações sérias/críticas de a11y na Área do Webmaster (${state}):\n${report}`,
    ).toHaveLength(0);
    // Prova de que a auditoria não foi vácuo: no Chromium real a tag `wcag22aa` mapeia só
    // `target-size` (2.5.8). Se uma versão futura do axe-core remapear a tag, a regra some
    // de `passes` — e o teste falha aqui, em vez de a auditoria passar vazia em silêncio (N-7).
    expect(
      results.passes.map((rule) => rule.id),
      `A regra target-size (wcag22aa) não rodou na Área do Webmaster (${state}) — auditoria sem poder de detecção.`,
    ).toContain('target-size');
  };

  // A tag `wcag22aa` (2.5.8/target-size) só mede pixels em navegador real: o jsdom não tem
  // layout e dá PASS até para alvo de 4 px (R2-2). Cada aba é auditada no estado visível.
  // #198 — `Modo manutenção` saiu do tablist (vive na sidebar); as 4 abas estruturais são auditadas.
  const lazyTabs = [
    ['Cabeçalho e menus', 'webmaster-navigation-panel'],
    ['Rodapé', 'webmaster-footer-panel'],
    ['Categorias', 'webmaster-categories-panel'],
    ['FAQ', 'webmaster-faq-panel'],
  ] as const;
  for (const [tabName, panelTestId] of lazyTabs) {
    await page.getByRole('tab', { name: tabName }).click();
    await expect(page.getByTestId(panelTestId)).toBeVisible();
    await expectNoBlockingViolations(tabName);
  }
});

test('a11y (axe-core): ValidationSummary com ≥2 itens (Categorias vazias) sem violação de target-size (2.5.8)', async ({
  page,
}) => {
  // Estado de erro que o seed canônico (6 categorias com descrição) nunca produz: com o
  // catálogo vazio (instalação nova / migração sem seed) o summary renderiza 7 itens
  // (1 "sem categorias" + 6 canônicas ausentes). Era aqui que os links de 16 px falhavam
  // `target-size` (2.5.8 AA) — o e2e de 4 abas audita só o estado válido.
  await page.route(/\/api\/catalog\/categories$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ categories: [] }),
    }),
  );
  await gotoLoginScreen(page);
  await page
    .locator('li')
    .filter({ hasText: E2E_WEBMASTER.email })
    .getByRole('button', { name: /^Entrar como / })
    .click();
  await expect(mainNav(page)).toBeVisible();
  await mainNav(page).getByRole('button', { name: 'Webmaster' }).click();
  await expect(page.getByTestId('webmaster-navigation-panel')).toBeVisible();

  await page.getByRole('tab', { name: 'Categorias' }).click();
  const panel = page.getByTestId('webmaster-categories-panel');
  await expect(panel).toBeVisible();
  const summary = panel.getByTestId('categories-validation-summary');
  await expect(summary).toBeVisible();
  const links = summary.getByRole('link');
  await expect(links).toHaveCount(7);

  // 2.5.8 só mede pixels em navegador real: a caixa de cada link do summary precisa ter
  // ≥ 24×24 CSS px (antes do fix: 16 px de altura e 4 px de vão entre itens).
  const boxes = await links.evaluateAll((anchors) =>
    anchors.map((anchor) => {
      const rect = anchor.getBoundingClientRect();
      return { href: anchor.getAttribute('href'), width: rect.width, height: rect.height };
    }),
  );
  for (const box of boxes) {
    expect(box.height, `altura do alvo ${box.href}`).toBeGreaterThanOrEqual(24);
    expect(box.width, `largura do alvo ${box.href}`).toBeGreaterThanOrEqual(24);
  }

  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const blocking = results.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  const report = blocking
    .map((v) => `${v.id} [${v.impact}] ${v.nodes.length} nó(s): ${v.help}`)
    .join('\n');
  expect(
    blocking,
    `Violações sérias/críticas de a11y no estado de erro (Categorias vazias):\n${report}`,
  ).toHaveLength(0);
  // A regra precisa ter rodado de fato — senão a auditoria vira um vácuo silencioso.
  expect(results.passes.map((p) => p.id)).toContain('target-size');
});

test('a11y (axe-core): Home pós-login, sidebar 256px ↔ 64px e drawer móvel com WCAG 2.2 AA em navegador real', async ({
  page,
}) => {
  // "Login sem sidebar" (spec §8 bullet 10): nenhum componente do shell antes da sessão.
  await gotoLoginScreen(page);
  await expect(page.getByTestId('app-sidebar')).toHaveCount(0);
  await expect(page.getByTestId('app-topbar')).toHaveCount(0);

  await loginAsWebmaster(page);
  await expect(page.getByTestId('dashboard-home')).toBeVisible();
  const sidebar = page.getByTestId('app-sidebar');
  await expect(sidebar).toHaveAttribute('data-collapsed', 'false');
  await expect.poll(async () => Math.round((await sidebar.boundingBox())?.width ?? 0)).toBe(256);
  await expectNoBlockingViolations(page, 'Home · sidebar expandida (256px)');

  // Colapsada (64px) pelo botão — inclui os botões-ícone do trilho e o toggle de manutenção.
  await page.getByTestId('sidebar-collapse-toggle').click();
  await expect(sidebar).toHaveAttribute('data-collapsed', 'true');
  await expect.poll(async () => Math.round((await sidebar.boundingBox())?.width ?? 0)).toBe(64);
  await expect(page.getByTestId('sidebar-item-drafts')).toHaveAccessibleName(/^Rascunhos/);
  await expectNoBlockingViolations(page, 'Home · sidebar colapsada (64px)');

  // Expande de volta para o estado inicial antes de abrir o drawer.
  await page.getByTestId('sidebar-collapse-toggle').click();
  await expect(sidebar).toHaveAttribute('data-collapsed', 'false');

  // Drawer móvel (<768px): dialog modal, foco preso, Esc fecha e devolve o foco ao ☰.
  await page.setViewportSize({ width: 390, height: 844 });
  const drawerTrigger = page.getByTestId('mobile-nav-toggle');
  await expect(drawerTrigger).toBeVisible();
  await drawerTrigger.click();
  const drawer = page.getByTestId('sidebar-drawer');
  await expect(drawer).toBeVisible();
  await expect(drawer).toHaveAttribute('role', 'dialog');
  await expect(drawer).toHaveAttribute('aria-modal', 'true');
  await expect(drawer).toHaveAttribute('aria-label', 'Menu de navegação');
  await expectNoBlockingViolations(page, 'Home · drawer móvel aberto');

  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(drawerTrigger).toBeFocused();
  await page.setViewportSize({ width: 1280, height: 720 });
});

test('a11y (axe-core): editor com sidebar auto-colapsada (64px), Preview OFF/ON e restauração ao fechar', async ({
  page,
}) => {
  await loginAsWebmaster(page);
  await expect(page.getByTestId('dashboard-home')).toBeVisible();
  const sidebar = page.getByTestId('app-sidebar');
  await expect(sidebar).toHaveAttribute('data-collapsed', 'false');
  await expect.poll(async () => Math.round((await sidebar.boundingBox())?.width ?? 0)).toBe(256);

  // + Novo Conteúdo → editor (R3: auto-colapso em 64px sem sobrescrever a preferência).
  await page.getByTestId('topbar-new-content').click();
  await expect(page.getByRole('tab', { name: 'Editor & Preview' })).toBeVisible();
  await expect(page.getByTestId('editor-main-column')).toBeVisible();
  await expect(sidebar).toHaveAttribute('data-collapsed', 'true');
  await expect.poll(async () => Math.round((await sidebar.boundingBox())?.width ?? 0)).toBe(64);
  expect(await page.evaluate(() => window.localStorage.getItem('cms.sidebar.collapsed'))).toBeNull();

  // U2 — em ≥1024px o Preview nasce ligado; espera os chunks lazy do editor e do preview.
  const previewToggle = page.getByTestId('toggle-split-preview');
  await expect(previewToggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('textbox', { name: 'Editor rico do conteúdo' })).toBeVisible();
  await expect(page.getByTestId('mdx-preview-surface')).toBeVisible();

  // Preview ligado: inclui o rótulo "Exibir Original" desabilitado do MdxPreview
  // (achado A8 do review do #206, corrigido no card t_055d0192) — sem exclusão,
  // o axe mede o contraste (color-contrast) de todo o editor + Preview.
  await expectNoBlockingViolations(page, 'Editor · Preview ligado');

  // A8 (card t_055d0192): rascunho sem bloco + Paralelo → switch desabilitado; o
  // rótulo "Exibir Original" mede ≥ 4,5:1 no Chromium (--ink-muted cheio sobre
  // --surface-card #fafafa = 5,52:1; com opacity-60 caía para 2,47:1).
  const labelContrast = await measureTextContrast(page, 'Exibir Original');
  expect(
    labelContrast.ratio,
    `Contraste de "Exibir Original": ${labelContrast.ratio.toFixed(2)}:1 (fg ${labelContrast.fg} sobre bg ${labelContrast.bg}, opacity ${labelContrast.opacity})`,
  ).toBeGreaterThanOrEqual(4.5);

  // Preview desligado: o editor inteiro fica sem o MdxPreview e passa limpo.
  await previewToggle.click();
  await expect(previewToggle).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('editor-preview-column')).toHaveCount(0);
  await expectNoBlockingViolations(page, 'Editor · Preview desligado');

  // Fechar o editor restaura o estado salvo da sidebar (expandida/256px).
  await page.getByTestId('editor-close-button').click();
  await expect(page.getByTestId('dashboard-home')).toBeVisible();
  await expect(sidebar).toHaveAttribute('data-collapsed', 'false');
  await expect.poll(async () => Math.round((await sidebar.boundingBox())?.width ?? 0)).toBe(256);
  expect(await page.evaluate(() => window.localStorage.getItem('cms.sidebar.collapsed'))).toBeNull();
});
