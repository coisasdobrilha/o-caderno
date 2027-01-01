"use strict";

const { test, expect } = require("@playwright/test");
const { criarMock } = require("./supabase-mock");

async function semOverflowHorizontal(page) {
  return page.evaluate(function () {
    return document.documentElement.scrollWidth <= window.innerWidth + 1;
  });
}

test.describe("telemóvel (viewport 390x844, toque)", function () {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2
  });

  test("leitor percorre edição, talão, Livro, exportação, conta e páginas legais sem overflow", async function ({ page }) {
    const mock = criarMock();
    await mock.instalar(page.context());
    await page.goto("/index.html");

    await expect(page.locator("h1.manchete")).toHaveText("Boxing Day: o City em Newcastle");
    expect(await semOverflowHorizontal(page)).toBe(true);

    await page.getByRole("button", { name: "Registar no talão" }).tap();
    await expect(page.locator("#dialogo")).toBeVisible();
    expect(await semOverflowHorizontal(page)).toBe(true);
    await page.locator("#campo-valor").fill("20");
    await page.getByRole("button", { name: "Confirmar talão" }).tap();
    await expect(page.locator("#dialogo")).toContainText("Talão registado");
    await page.getByRole("button", { name: "Ver no Livro →" }).tap();

    await expect(page).toHaveURL(/#\/livro$/);
    await expect(page.locator(".lancamento")).toHaveCount(1);
    expect(await semOverflowHorizontal(page)).toBe(true);

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Exportar", exact: true }).tap()
    ]);
    expect(download.suggestedFilename()).toBe("o-caderno-livro.json");

    await page.goto("/index.html#/conta");
    await expect(page.locator("#conta-email")).toBeVisible();
    expect(await semOverflowHorizontal(page)).toBe(true);

    for (const rota of ["#/privacidade", "#/termos", "#/jogo-responsavel", "#/autores"]) {
      await page.goto("/index.html" + rota);
      expect(await semOverflowHorizontal(page)).toBe(true);
    }
  });

  test("aviso de talão repetido cabe no ecrã e abre a edição do anterior", async function ({ page }) {
    const mock = criarMock();
    await mock.instalar(page.context());
    await page.addInitScript(function () {
      localStorage.setItem("caderno.v1.apostas", JSON.stringify([{
        id: "local-1", tipId: "050", odd: 1.88, stake: 10, criadoEm: new Date().toISOString()
      }]));
    });
    await page.goto("/index.html");

    await expect(page.locator(".palpite-ja-registado")).toContainText("Já tens 1 talão neste palpite");
    await page.getByRole("button", { name: "Registar outro talão" }).tap();
    await expect(page.locator("#dialogo .talao-repetido")).toContainText("Já tens 1 talão neste palpite");
    expect(await semOverflowHorizontal(page)).toBe(true);
    await page.locator("#dialogo [data-editar-talao-existente]").tap();
    const edicao = page.locator("#dialogo-editar-talao");
    await expect(edicao).toBeVisible();
    await expect(edicao.locator("#editar-odd")).toHaveValue("1.88");
    expect(await semOverflowHorizontal(page)).toBe(true);
  });

  test("filtro de modalidades cabe no ecrã e responde ao toque", async function ({ page }) {
    const mock = criarMock();
    const edicao = mock.estado.edicoes[0];
    const nba = JSON.parse(JSON.stringify(edicao.tips[0]));
    nba.id = "051";
    nba.destaque = false;
    nba.modalidade = "NBA";
    nba.competicao = "NBA";
    nba.evento = "Lakers - Celtics";
    nba.mercado = "Vencedor (Moneyline)";
    nba.selecao = "Casa";
    nba.tese = "Tese de NBA.";
    edicao.tips.push(nba);

    await mock.instalar(page.context());
    await page.goto("/index.html");

    await expect(page.locator(".palpites-filtros")).toBeVisible();
    expect(await semOverflowHorizontal(page)).toBe(true);
    await page.locator('[data-filtro-modalidade="NBA"]').tap();
    await expect(page.locator(".modalidade:visible .modalidade-titulo")).toHaveText("NBA");
    expect(await semOverflowHorizontal(page)).toBe(true);
  });

  test("palpite usa partilha nativa no telemóvel sem overflow", async function ({ page }) {
    const mock = criarMock();
    await mock.instalar(page.context());
    await page.addInitScript(function () {
      window.__partilhado = null;
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: function (dados) {
          window.__partilhado = dados;
          return Promise.resolve();
        }
      });
    });
    await page.goto("/index.html");

    await expect(page.getByRole("button", { name: "Copiar link" })).toBeVisible();
    expect(await semOverflowHorizontal(page)).toBe(true);
    await page.getByRole("button", { name: "Copiar link" }).tap();
    await expect.poll(function () {
      return page.evaluate(function () { return window.__partilhado && window.__partilhado.url; });
    }).toContain("#/palpite/050");
    await expect(page.locator("#aviso")).toContainText("Link partilhado");
  });

  test("leitor entra por ligação mágica e usa o Livro sincronizado no telemóvel", async function ({ page }) {
    const mock = criarMock();
    mock.estado.bets.push({
      id: "bet-1", user_id: "leitor-1", tip_id: "050",
      odd: 1.9, valor: 10, criado_em: "2026-12-27T10:00:00.000Z"
    });
    await mock.instalar(page.context());
    await page.goto("/index.html#access_token=token-leitor&refresh_token=token-leitor&expires_in=3600");

    await expect(page).toHaveURL(/#\/livro$/);
    await expect(page.locator(".lancamento")).toHaveCount(1);
    await expect(page.locator(".livro-conta")).toContainText("Livro sincronizado com leitor@exemplo.pt");
    expect(await semOverflowHorizontal(page)).toBe(true);
  });
});

test.describe("telemóvel (viewport 412x915) — /admin", function () {
  test.use({
    viewport: { width: 412, height: 915 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2
  });

  test("proprietário abre o editor e a pré-visualização sem overflow", async function ({ page }) {
    const mock = criarMock();
    await mock.instalar(page.context());
    await page.goto("/admin.html#access_token=token-owner&refresh_token=token-owner&expires_in=3600");
    await expect(page.locator(".admin-cabeca h1")).toHaveText("Edições");
    expect(await semOverflowHorizontal(page)).toBe(true);

    await page.getByRole("button", { name: "Nova edição" }).tap();
    await expect(page.locator(".admin-cabeca h1")).toHaveText("Edição n.º 14");
    await expect(page.locator("#form-editor")).toBeVisible();
    await expect(page.locator("button[data-voltar]")).toBeVisible();
    expect(await semOverflowHorizontal(page)).toBe(true);

    await page.getByRole("button", { name: "Pré-visualizar como leitor" }).tap();
    await expect(page.locator("#dialogo-preview")).toBeVisible();
    expect(await semOverflowHorizontal(page)).toBe(true);
    await page.locator("#dialogo-preview [data-fechar-preview]").first().tap();
    await expect(page.locator("#dialogo-preview")).toHaveCount(0);
  });
});
