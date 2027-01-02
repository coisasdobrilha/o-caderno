"use strict";

const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { criarMock } = require("./supabase-mock");

function lerDatajs() {
  const sandbox = { window: {} };
  const ficheiro = path.join(__dirname, "..", "..", "data.js");
  vm.runInNewContext(fs.readFileSync(ficheiro, "utf8"), sandbox, { filename: "data.js" });
  return sandbox.window.CADERNO_DATA;
}

test("carrega a edição publicada e mostra os palpites", async ({ page }) => {
  const mock = criarMock();
  await mock.instalar(page.context());
  await page.goto("/index.html");

  await expect(page.locator("h1.manchete")).toHaveText("Boxing Day: o City em Newcastle");
  await expect(page.locator(".evento")).toHaveCount(1);
  await expect(page.locator(".palpite-evento")).toHaveText("Newcastle – Manchester City");
  await expect(page.locator(".palpite-kicker")).toHaveText("Futebol · Premier League");
  await expect(page.locator(".palpite")).toHaveCount(1);
  await expect(page.locator(".palpite-selecao")).toHaveText("Manchester City");
  await expect(page.locator(".palpite-mercado")).toHaveText("Resultado Final");
  await expect(page.getByRole("button", { name: "Registar no talão" })).toBeVisible();
  await expect(page.locator("#faixa-copia")).toBeHidden();
  await expect(page.locator(".palpites-filtros")).toHaveCount(0);
  await expect(page.locator(".modalidade")).toHaveCount(0);

  const pedidoEdicoes = mock.estado.pedidos.find(function (p) {
    return p.metodo === "GET" && p.caminho === "/rest/v1/editions";
  });
  expect(pedidoEdicoes).toBeTruthy();
  expect(pedidoEdicoes.busca).toContain("publicado=eq.true");
});

test("explica como ler a edição, os termos do palpite e o talão pessoal", async ({ page }) => {
  const mock = criarMock();
  await mock.instalar(page.context());
  await page.goto("/index.html");

  const guia = page.locator(".guia-leitura");
  await expect(guia).toBeVisible();
  await expect(guia).toContainText("Como ler esta edição");
  await expect(guia).not.toContainText("Primeira vez aqui?");
  await expect(guia).toContainText("1% da tua banca");
  await expect(guia).toContainText("2,00 €");
  await expect(guia).toContainText("não estás a apostar aqui");
  await expect(page.locator(".palpite-unidades")).toHaveAttribute("title", /1u = 1% da banca/);
  await expect(page.locator(".edicao-guia")).toHaveCount(0);
  await expect(page.locator(".guia-leitura-ligacoes a")).toHaveText(["Como se lê e liquida"]);

  await page.getByRole("button", { name: "Registar no talão" }).click();
  await expect(page.locator("#dialogo")).toContainText("Registo pessoal: fica no teu Livro.");
  await expect(page.locator("#dialogo")).toContainText("O Caderno não recebe apostas nem intermedeia pagamentos.");
  await page.getByRole("button", { name: "Cancelar" }).click();

  await page.goto("/index.html#/livro");
  await expect(page.locator(".vazio")).toContainText("O livro está vazio.");
  await expect(page.locator(".vazio")).toContainText("atualiza-se quando o autor liquida o palpite");
});

test("só chama edição de hoje quando a edição é realmente de hoje", async ({ page }) => {
  const mock = criarMock();
  await mock.instalar(page.context());
  await page.goto("/index.html");
  await expect(page.locator(".edicao-linha .kicker")).toHaveText("Edição n.º 13 · edição de hoje");

  mock.estado.edicoes[0].data = "2020-01-02";
  mock.estado.edicoes[1].data = "2020-01-01";
  await page.reload();
  await expect(page.locator(".edicao-linha .kicker")).toHaveText("Edição n.º 13 · última edição");
  await expect(page.locator(".edicao-linha .kicker")).not.toContainText("edição de hoje");

  await page.goto("/index.html#/arquivo");
  const primeiro = page.locator(".arquivo-item").first();
  await expect(primeiro.locator(".arquivo-num")).toContainText("N.º 13 · última");
  await expect(primeiro.locator(".arquivo-num")).not.toContainText("hoje");
  const segundo = page.locator(".arquivo-item").nth(1);
  await expect(segundo.locator(".arquivo-num")).toHaveText("N.º 12");

  await page.goto("/index.html#/edicao/12");
  await expect(page.locator(".edicao-linha .kicker")).toHaveText("Edição n.º 12 · arquivo");
  await expect(page.locator(".aviso-arquivo")).toContainText("Arquivo");
});

test("agrupa vários palpites do mesmo evento sem repetir o evento", async ({ page }) => {
  const mock = criarMock();
  const edicao = mock.estado.edicoes[0];
  const segundo = JSON.parse(JSON.stringify(edicao.tips[0]));
  segundo.id = "051";
  segundo.destaque = false;
  segundo.mercado = "Total de Golos";
  segundo.selecao = "Mais de 2,5";
  segundo.odd_ref = 1.95;
  segundo.tese = "Outro mercado no mesmo jogo.";
  edicao.tips.push(segundo);

  await mock.instalar(page.context());
  await page.goto("/index.html");

  await expect(page.locator("section.palpites > .evento")).toHaveCount(1);
  await expect(page.locator(".evento .palpite-evento")).toHaveCount(1);
  await expect(page.locator(".evento .palpite-evento")).toHaveText("Newcastle – Manchester City");
  await expect(page.locator(".evento .palpite-kicker")).toHaveText("Futebol · Premier League");
  await expect(page.locator(".evento .palpite")).toHaveCount(2);
  await expect(page.locator(".evento .palpite-selecao")).toHaveText(["Manchester City", "Mais de 2,5"]);
  await expect(page.locator(".evento .palpite-mercado")).toHaveText(["Resultado Final", "Total de Golos"]);
  await expect(page.locator(".evento-contagem")).toHaveText("2 palpites");
  await expect(page.getByRole("button", { name: "Registar no talão" })).toHaveCount(2);
});

test("agrupa por modalidade, filtra e guarda a modalidade no URL partilhável", async ({ page }) => {
  const mock = criarMock();
  const edicao = mock.estado.edicoes[0];
  const base = edicao.tips[0];
  function acrescentar(id, modalidade, competicao, evento, mercado, selecao) {
    const tip = JSON.parse(JSON.stringify(base));
    tip.id = id;
    tip.destaque = false;
    tip.modalidade = modalidade;
    tip.competicao = competicao;
    tip.evento = evento;
    tip.mercado = mercado;
    tip.selecao = selecao;
    tip.tese = "Tese de " + modalidade + ".";
    edicao.tips.push(tip);
  }
  acrescentar("051", "Futebol", "Premier League", "Arsenal - Liverpool", "Ambas Marcam", "Sim");
  acrescentar("052", "NBA", "NBA", "Lakers - Celtics", "Total de Pontos", "Mais de 220,5");
  acrescentar("053", "Ténis", "ATP", "Alcaraz - Sinner", "Vencedor do Encontro", "Jogador 1");

  await mock.instalar(page.context());
  await page.goto("/index.html");

  await expect(page.locator(".palpites-filtros")).toBeVisible();
  await expect(page.locator(".modalidade")).toHaveCount(3);
  await expect(page.locator(".modalidade-titulo")).toHaveText(["Futebol", "NBA", "Ténis"]);
  await expect(page.locator(".modalidade-contagem")).toHaveText(["2 palpites", "1 palpite", "1 palpite"]);
  await expect(page.locator(".evento:visible")).toHaveCount(4);
  await expect(page.locator(".palpite:visible")).toHaveCount(4);
  await expect(page.locator('[data-filtro-modalidade=""]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-filtro-modalidade="Ténis"] sup')).toHaveText("1");
  expect(new URL(page.url()).searchParams.get("modalidade")).toBeNull();

  await page.locator('[data-filtro-modalidade="Ténis"]').click();
  await expect(page.locator(".modalidade:visible")).toHaveCount(1);
  await expect(page.locator(".modalidade:visible .modalidade-titulo")).toHaveText("Ténis");
  await expect(page.locator(".evento:visible")).toHaveCount(1);
  await expect(page.locator(".evento:visible .palpite-evento")).toHaveText("Alcaraz - Sinner");
  await expect(page.locator(".palpite:visible")).toHaveCount(1);
  await expect(page.locator('[data-filtro-modalidade="Ténis"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-filtro-modalidade=""]')).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator('[data-filtro-modalidade="Ténis"]')).toBeFocused();
  expect(new URL(page.url()).searchParams.get("modalidade")).toBe("Ténis");

  await page.reload();
  await expect(page.locator(".modalidade:visible")).toHaveCount(1);
  await expect(page.locator(".modalidade:visible .modalidade-titulo")).toHaveText("Ténis");
  await expect(page.locator('[data-filtro-modalidade="Ténis"]')).toHaveAttribute("aria-pressed", "true");

  await page.locator('[data-filtro-modalidade=""]').click();
  await expect(page.locator(".modalidade:visible")).toHaveCount(3);
  await expect(page.locator(".evento:visible")).toHaveCount(4);
  await expect(page.locator('[data-filtro-modalidade=""]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-filtro-modalidade=""]')).toBeFocused();
  expect(new URL(page.url()).searchParams.get("modalidade")).toBeNull();

  await page.goto("/index.html?modalidade=NBA#/hoje");
  await expect(page.locator(".modalidade:visible")).toHaveCount(1);
  await expect(page.locator(".modalidade:visible .modalidade-titulo")).toHaveText("NBA");
  await expect(page.locator(".evento:visible .palpite-evento")).toHaveText("Lakers - Celtics");
  await expect(page.locator('[data-filtro-modalidade="NBA"]')).toHaveAttribute("aria-pressed", "true");

  await page.goto("/index.html?modalidade=Inexistente#/hoje");
  await expect(page.locator(".modalidade:visible")).toHaveCount(3);
  await expect(page.locator('[data-filtro-modalidade=""]')).toHaveAttribute("aria-pressed", "true");

  await page.goto("/index.html?modalidade=" + encodeURIComponent("Ténis") + "#/hoje");
  await expect(page.locator(".modalidade:visible")).toHaveCount(1);
  await page.emulateMedia({ media: "print" });
  const displayImpressao = await page.locator(".modalidade").evaluateAll(function (els) {
    return els.map(function (el) { return getComputedStyle(el).display; });
  });
  expect(displayImpressao.every(function (valor) { return valor !== "none"; })).toBe(true);
  await page.emulateMedia({ media: "screen" });
});

test("palpite em destaque e palpite normal têm a mesma tipografia e grelha", async ({ page }) => {
  const mock = criarMock();
  const edicao = mock.estado.edicoes[0];
  const segundo = JSON.parse(JSON.stringify(edicao.tips[0]));
  segundo.id = "051";
  segundo.destaque = false;
  segundo.evento = "Casa – Fora";
  edicao.tips.push(segundo);

  await page.setViewportSize({ width: 1100, height: 900 });
  await mock.instalar(page.context());
  await page.goto("/index.html");
  await expect(page.locator(".evento")).toHaveCount(2);
  await expect(page.locator(".palpite")).toHaveCount(2);

  const estilos = await page.locator(".palpite").evaluateAll(function (els) {
    return els.map(function (p) {
      return {
        destaque: p.classList.contains("palpite--destaque"),
        eventoTamanho: getComputedStyle(p.closest(".evento").querySelector(".palpite-evento")).fontSize,
        teseTamanho: getComputedStyle(p.querySelector(".tese")).fontSize,
        colunas: getComputedStyle(p.querySelector(".palpite-corpo")).gridTemplateColumns,
        fichaDireita: Math.round(p.querySelector(".palpite-ficha").getBoundingClientRect().right)
      };
    });
  });

  expect(estilos[0].destaque).toBe(true);
  expect(estilos[1].destaque).toBe(false);
  expect(estilos[0].eventoTamanho).toBe(estilos[1].eventoTamanho);
  expect(estilos[0].teseTamanho).toBe(estilos[1].teseTamanho);
  expect(estilos[0].colunas).toBe(estilos[1].colunas);
  expect(estilos[0].fichaDireita).toBe(estilos[1].fichaDireita);
});

test("regista talão local, persiste no Livro e exporta JSON", async ({ page }) => {
  const mock = criarMock();
  await mock.instalar(page.context());
  await page.goto("/index.html");

  await page.getByRole("button", { name: "Registar no talão" }).click();
  await expect(page.locator("#dialogo")).toBeVisible();
  await page.locator("#campo-valor").fill("20");
  await expect(page.locator("#previa")).toContainText("37,60");
  await page.getByRole("button", { name: "Confirmar talão" }).click();

  await expect(page.locator("#dialogo")).toContainText("Talão registado");
  await expect(page.locator("#dialogo")).toContainText("Palpite n.º 050");
  await page.getByRole("button", { name: "Ver no Livro →" }).click();

  await expect(page).toHaveURL(/#\/livro$/);
  await expect(page.locator(".lancamento")).toHaveCount(1);
  await expect(page.locator(".lancamento")).toContainText("20,00");
  await expect(page.locator("#nav-contador")).toHaveText("1");

  const guardado = await page.evaluate(function () {
    return JSON.parse(localStorage.getItem("caderno.v1.apostas") || "[]");
  });
  expect(guardado).toHaveLength(1);
  expect(guardado[0]).toMatchObject({ tipId: "050", odd: 1.88, stake: 20 });

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Exportar", exact: true }).click()
  ]);
  expect(download.suggestedFilename()).toBe("o-caderno-livro.json");
  const dados = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
  expect(dados.caderno).toBe("O Caderno");
  expect(dados.bancaInicial).toBe(200);
  expect(dados.apostas).toHaveLength(1);
  expect(dados.apostas[0]).toMatchObject({ tipId: "050", odd: 1.88, stake: 20 });
  expect(dados.resultados).toBeUndefined();

  await page.goto("/index.html#/livro");
  await expect(page.locator(".lancamento")).toHaveCount(1);
  await expect(page.locator("[data-liquidar]")).toHaveCount(0);
  await expect(page.locator(".lancamento")).not.toContainText("Liquidar à mão");

  await page.reload();
  await expect(page.locator(".lancamento")).toHaveCount(1);
  await expect(page.locator(".lancamento")).toContainText("Newcastle – Manchester City");
});

test("registo e edição de talão fecham quando o evento começa", async ({ page }) => {
  const mock = criarMock();
  const tip = mock.estado.edicoes[0].tips[0];
  tip.evento_em = new Date(Date.now() + 3600000).toISOString();
  await page.addInitScript(function () {
    localStorage.setItem("caderno.v1.apostas", JSON.stringify([{
      id: "local-1", tipId: "050", odd: 1.88, stake: 10, criadoEm: new Date().toISOString()
    }]));
  });
  await mock.instalar(page.context());

  await page.goto("/index.html");
  await expect(page.getByRole("button", { name: "Registar outro talão" })).toBeVisible();
  await expect(page.locator(".palpite-ja-registado")).toContainText("Já tens 1 talão neste palpite");
  await expect(page.locator(".evento-inicio")).toContainText("Início:");
  await page.goto("/index.html#/livro");
  await expect(page.locator(".lanc-editar")).toHaveCount(1);
  await expect(page.locator(".lanc-remover")).toHaveCount(1);

  tip.evento_em = new Date(Date.now() - 3600000).toISOString();
  await page.goto("/index.html");
  await expect(page.locator("[data-registar]")).toHaveCount(0);
  await expect(page.locator(".palpite-encerrado")).toContainText("evento começou às");
  await page.goto("/index.html#/livro");
  await expect(page.locator(".lanc-editar")).toHaveCount(0);
  await expect(page.locator(".lanc-remover")).toHaveCount(0);
  await expect(page.locator(".lancamento")).toHaveCount(1);
});

test("edita odd e valor de um talão local com validação e prévia", async ({ page }) => {
  const mock = criarMock();
  await mock.instalar(page.context());
  await page.goto("/index.html");

  await page.getByRole("button", { name: "Registar no talão" }).click();
  await page.locator("#campo-valor").fill("10");
  await page.getByRole("button", { name: "Confirmar talão" }).click();
  await page.getByRole("button", { name: "Ver no Livro →" }).click();

  await page.getByRole("button", { name: "Editar talão do palpite n.º 050" }).click();
  const dialog = page.locator("#dialogo-editar-talao");
  await expect(dialog).toBeVisible();
  await dialog.locator("#editar-odd").fill("0,5");
  await dialog.getByRole("button", { name: "Guardar alterações" }).click();
  await expect(dialog.locator("#erro-editar")).toContainText("igual ou superior a 1,01");
  await expect(dialog).toBeVisible();

  await dialog.locator("#editar-odd").fill("2,00");
  await dialog.locator("#editar-valor").fill("25");
  await expect(dialog.locator("#previa-editar")).toContainText("50,00");
  await dialog.getByRole("button", { name: "Guardar alterações" }).click();
  await expect(page.locator("#aviso")).toHaveText("Talão atualizado.");
  await expect(dialog).toHaveCount(0);

  const lancamento = page.locator(".lancamento").first();
  await expect(lancamento).toContainText("odd 2.00");
  await expect(lancamento).toContainText("25,00");
  const guardado = await page.evaluate(function () {
    return JSON.parse(localStorage.getItem("caderno.v1.apostas") || "[]");
  });
  expect(guardado[0]).toMatchObject({ tipId: "050", odd: 2, stake: 25 });
});

test("avisa quando o palpite já tem talão e deixa editar o anterior ou registar outro", async ({ page }) => {
  const mock = criarMock();
  const outro = JSON.parse(JSON.stringify(mock.estado.edicoes[0].tips[0]));
  outro.id = "051";
  outro.ordem = 1;
  outro.destaque = false;
  outro.selecao = "Newcastle";
  outro.odd_ref = 2.1;
  mock.estado.edicoes[0].tips.push(outro);
  await mock.instalar(page.context());
  await page.goto("/index.html");

  const cartao = page.locator('.palpite[data-palpite="050"]');
  const dialogo = page.locator("#dialogo");
  await expect(cartao.getByRole("button", { name: "Registar no talão" })).toBeVisible();
  await expect(cartao.locator(".palpite-ja-registado")).toHaveCount(0);

  await cartao.getByRole("button", { name: "Registar no talão" }).click();
  await expect(dialogo.locator(".talao-repetido")).toHaveCount(0);
  await page.locator("#campo-valor").fill("20");
  await dialogo.getByRole("button", { name: "Confirmar talão" }).click();
  await expect(dialogo).toContainText("Talão registado");
  await dialogo.locator("[data-fechar-dialogo]").first().click();

  await expect(cartao.getByRole("button", { name: "Registar outro talão" })).toBeVisible();
  await expect(cartao.locator(".palpite-ja-registado")).toHaveText("Já tens 1 talão neste palpite");
  await cartao.getByRole("button", { name: "Registar outro talão" }).click();
  const avisoRepetido = dialogo.locator(".talao-repetido");
  await expect(avisoRepetido).toContainText("Já tens 1 talão neste palpite");
  await expect(avisoRepetido).toContainText("odd 1.88");
  await expect(avisoRepetido).toContainText("20,00");
  await expect(dialogo.locator("[data-editar-talao-existente]")).toBeFocused();
  await expect(dialogo.locator("[data-editar-talao-existente]")).toHaveText("Editar este talão");
  await expect(dialogo.getByRole("button", { name: "Registar outro talão" })).toBeVisible();

  await dialogo.locator("[data-editar-talao-existente]").click();
  await expect(dialogo).toBeHidden();
  const edicao = page.locator("#dialogo-editar-talao");
  await expect(edicao).toBeVisible();
  await expect(edicao.locator("#editar-odd")).toHaveValue("1.88");
  await expect(edicao.locator("#editar-valor")).toHaveValue("20,00");
  await edicao.locator("#editar-odd").fill("2,00");
  await edicao.locator("#editar-valor").fill("25");
  await edicao.getByRole("button", { name: "Guardar alterações" }).click();
  await expect(page.locator("#aviso")).toHaveText("Talão atualizado.");
  let guardado = await page.evaluate(function () {
    return JSON.parse(localStorage.getItem("caderno.v1.apostas") || "[]");
  });
  expect(guardado).toHaveLength(1);
  expect(guardado[0]).toMatchObject({ tipId: "050", odd: 2, stake: 25 });

  await cartao.getByRole("button", { name: "Registar outro talão" }).click();
  await expect(avisoRepetido).toContainText("odd 2.00");
  await expect(avisoRepetido).toContainText("25,00");
  await dialogo.getByRole("button", { name: "Registar outro talão" }).click();
  await expect(dialogo).toContainText("Talão registado");
  guardado = await page.evaluate(function () {
    return JSON.parse(localStorage.getItem("caderno.v1.apostas") || "[]");
  });
  expect(guardado).toHaveLength(2);
  await dialogo.locator("[data-fechar-dialogo]").first().click();
  await expect(cartao.locator(".palpite-ja-registado")).toHaveText("Já tens 2 talões neste palpite");

  await cartao.getByRole("button", { name: "Registar outro talão" }).click();
  await expect(dialogo.locator(".talao-repetido-titulo")).toHaveText("Já tens 2 talões neste palpite");
  await expect(dialogo.locator("[data-editar-talao-existente]")).toHaveCount(2);
  await dialogo.getByRole("button", { name: "Cancelar" }).click();

  const outroCartao = page.locator('.palpite[data-palpite="051"]');
  await expect(outroCartao.getByRole("button", { name: "Registar no talão" })).toBeVisible();
  await expect(outroCartao.locator(".palpite-ja-registado")).toHaveCount(0);
  await outroCartao.getByRole("button", { name: "Registar no talão" }).click();
  await expect(dialogo.locator(".talao-repetido")).toHaveCount(0);
  await expect(dialogo.getByRole("button", { name: "Confirmar talão" })).toBeVisible();
  await dialogo.getByRole("button", { name: "Cancelar" }).click();

  await page.goto("/index.html#/livro");
  await expect(page.locator(".lancamento")).toHaveCount(2);
  await expect(page.locator(".lanc-repetido")).toHaveCount(2);
  await expect(page.locator(".lanc-repetido").first()).toHaveText("2 talões neste palpite");
});

test("palpite de edição passada não permite registar no talão", async ({ page }) => {
  const mock = criarMock();
  mock.estado.edicoes[0].data = "2021-01-01";
  mock.estado.edicoes[1].data = "2020-01-01";
  await mock.instalar(page.context());
  await page.goto("/index.html");

  await expect(page.locator(".palpite-evento")).toContainText("Manchester City");
  await expect(page.locator("[data-registar]")).toHaveCount(0);
  await expect(page.locator(".palpite-encerrado")).toContainText("Registo encerrado");
});

test("palpite liquidado mostra o carimbo e não permite registar no talão", async ({ page }) => {
  const mock = criarMock();
  mock.estado.edicoes[0].tips[0].estado = "perde";
  mock.estado.edicoes[0].tips[0].nota_estado = "Resultado final: 0-1. Palpite perdido.";
  await mock.instalar(page.context());
  await page.goto("/index.html");

  await expect(page.locator(".palpite .selo--perde")).toHaveText("Perde");
  await expect(page.locator("[data-registar]")).toHaveCount(0);
  await expect(page.locator(".nota-estado")).toContainText("Palpite perdido");
});

test("resultado local antigo não mascara o estado público do palpite", async ({ page }) => {
  const mock = criarMock();
  await mock.instalar(page.context());
  await page.addInitScript(function () {
    localStorage.setItem("caderno.v1.resultados", JSON.stringify({ "050": "ganha" }));
  });
  await page.goto("/index.html");

  await expect(page.locator("[data-registar]")).toBeVisible();
  await expect(page.locator(".palpite .selo--ganha")).toHaveCount(0);
  expect(await page.evaluate(function () {
    return localStorage.getItem("caderno.v1.resultados");
  })).toBeNull();
});

test("usa data.js como cópia de emergência quando a base falha", async ({ page }) => {
  const mock = criarMock({ falhar: true });
  await mock.instalar(page.context());
  await page.goto("/index.html");

  const dados = lerDatajs();
  const edicao = dados.edicoes[0];
  await expect(page.locator("h1.manchete")).toHaveText(edicao.manchete);
  await expect(page.locator("#aviso")).toContainText("Sem ligação à base de dados. A mostrar a cópia de emergência.");
  const faixa = page.locator("#faixa-copia");
  await expect(faixa).toBeVisible();
  await expect(faixa).toContainText("Cópia de emergência");
  await expect(faixa).toContainText("pode estar desatualizada");
  await expect(page.locator(".palpite")).toHaveCount(edicao.tips.length);
});

test("link direto de um palpite abre a edição completa, destaca e copia o link limpo", async ({ page, context }) => {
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

  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await mock.instalar(context);
  await page.goto("/index.html?modalidade=NBA#/palpite/050");

  // O filtro incompatível é ignorado: a edição aparece completa.
  await expect(page.locator(".modalidade:visible")).toHaveCount(2);
  await expect(page.locator('[data-filtro-modalidade=""]')).toHaveAttribute("aria-pressed", "true");
  expect(new URL(page.url()).searchParams.get("modalidade")).toBeNull();

  const cartao = page.locator('.palpite[data-palpite="050"]');
  await expect(cartao).toHaveClass(/palpite--alvo/);
  await expect(cartao.locator(".palpite-selecao")).toBeFocused();

  await cartao.getByRole("button", { name: "Copiar link" }).click();
  await expect(page.locator("#aviso")).toHaveText("Link copiado.");
  const copiado = await page.evaluate(function () { return navigator.clipboard.readText(); });
  expect(copiado).toContain("#/palpite/050");
  expect(copiado).not.toContain("modalidade");

  // Com um filtro ativo, o link copiado continua limpo (sem ?modalidade=).
  await page.goto("/index.html?modalidade=NBA#/hoje");
  await expect(page.locator(".modalidade:visible")).toHaveCount(1);
  await page.locator('.palpite[data-palpite="051"] [data-copiar-link]').click();
  await expect.poll(function () {
    return page.evaluate(function () { return navigator.clipboard.readText(); });
  }).toContain("#/palpite/051");
  const copiadoComFiltro = await page.evaluate(function () { return navigator.clipboard.readText(); });
  expect(copiadoComFiltro).not.toContain("modalidade");
});

test("link direto para palpite arquivado abre a edição antiga sem botão de registo", async ({ page, context }) => {
  const mock = criarMock();
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await mock.instalar(context);
  await page.goto("/index.html#/palpite/045");

  await expect(page.locator(".aviso-arquivo")).toContainText("edição n.º 12");
  await expect(page.locator(".palpite")).toHaveCount(1);
  const cartao = page.locator('.palpite[data-palpite="045"]');
  await expect(cartao).toHaveClass(/palpite--alvo/);
  await expect(cartao.locator(".palpite-selecao")).toBeFocused();
  await expect(cartao.locator(".selo--ganha")).toBeVisible();
  await expect(page.locator("[data-registar]")).toHaveCount(0);

  await cartao.getByRole("button", { name: "Copiar link" }).click();
  await expect(page.locator("#aviso")).toHaveText("Link copiado.");
  const copiado = await page.evaluate(function () { return navigator.clipboard.readText(); });
  expect(copiado).toContain("#/palpite/045");
});

test("link direto para palpite inexistente mostra aviso e ligação à edição de hoje", async ({ page }) => {
  const mock = criarMock();
  await mock.instalar(page.context());
  await page.goto("/index.html#/palpite/999");

  await expect(page).toHaveTitle(/Palpite não disponível/);
  await expect(page.locator("main")).toContainText("Este palpite não está disponível");
  await expect(page.locator('.vazio a[href="#/hoje"]')).toBeVisible();
});

test("conteúdo com HTML aparece como texto (regressão XSS)", async ({ page }) => {
  const payload = '<img src=x onerror="window.__pwned=1"><svg onload="window.__pwned=2">';
  const mock = criarMock();
  const ed = mock.estado.edicoes[0];
  ed.manchete = payload;
  ed.intro = payload;
  ed.nota = payload;
  ed.tips[0].evento = payload;
  ed.tips[0].tese = payload;
  ed.tips[0].selecao = payload;
  const autor = mock.estado.autores.find(function (a) { return a.id === ed.autor_id; });
  autor.nome = payload;
  autor.bio = payload;
  await mock.instalar(page.context());
  await page.goto("/index.html");

  await expect(page.locator("h1.manchete")).toHaveText(payload);
  await expect(page.locator(".palpite-evento")).toHaveText(payload);
  await expect(page.locator(".byline")).toContainText(payload);
  await expect(page.locator("article.edicao img, article.edicao svg")).toHaveCount(0);
  expect(await page.evaluate(function () { return window.__pwned; })).toBeUndefined();

  await page.goto("/index.html#/autores");
  await expect(page.getByRole("heading", { name: payload })).toBeVisible();
  await expect(page.locator(".autores-lista img, .autores-lista svg")).toHaveCount(0);
  expect(await page.evaluate(function () { return window.__pwned; })).toBeUndefined();
});
