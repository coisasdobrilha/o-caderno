"use strict";

const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const { criarMock } = require("./supabase-mock");

test("pede ligação mágica de leitor", async ({ page }) => {
  const mock = criarMock();
  await mock.instalar(page.context());
  await page.goto("/index.html#/conta");

  await expect(page.getByRole("heading", { name: "A minha conta" })).toBeVisible();
  await page.locator("#conta-email").fill("novo@exemplo.pt");
  await page.getByRole("button", { name: "Receber ligação" }).click();

  await expect(page.locator(".conta-mensagem")).toContainText("Link enviado para novo@exemplo.pt");
  const pedido = mock.estado.otpPedidos.find(function (p) { return p.email === "novo@exemplo.pt"; });
  expect(pedido).toBeTruthy();
  expect(pedido.redirectTo).toContain("/index.html");
});

test("login de leitor por ligação mágica sincroniza o Livro e permite registar outro talão", async ({ page }) => {
  const mock = criarMock();
  mock.estado.bets.push({
    id: "bet-1", user_id: "leitor-1", tip_id: "050",
    odd: 1.9, valor: 10, criado_em: "2026-12-27T10:00:00.000Z"
  });
  await mock.instalar(page.context());
  await page.goto("/index.html#access_token=token-leitor&refresh_token=token-leitor&expires_in=3600");

  await expect(page).toHaveURL(/#\/livro$/);
  await expect(page.locator(".livro-conta")).toContainText("Livro sincronizado com leitor@exemplo.pt");
  await expect(page.locator(".lancamento")).toHaveCount(1);

  await page.locator('.nav a[href="#/hoje"]').click();
  await expect(page.locator("h1.manchete")).toBeVisible();
  await expect(page.locator(".palpite-ja-registado")).toContainText("Já tens 1 talão neste palpite");
  await page.getByRole("button", { name: "Registar outro talão" }).click();
  await expect(page.locator("#dialogo .talao-repetido")).toContainText("Já tens 1 talão neste palpite");
  await expect(page.locator("#dialogo .talao-repetido")).toContainText("10,00");
  await page.locator("#campo-valor").fill("15");
  await page.locator("#dialogo").getByRole("button", { name: "Registar outro talão" }).click();

  await expect(page.locator("#dialogo")).toContainText("Talão registado");
  await expect(page.locator("#aviso")).toContainText("Talão guardado na tua conta.");
  const posts = mock.estado.pedidos.filter(function (p) {
    return p.metodo === "POST" && p.caminho === "/rest/v1/bets";
  });
  expect(posts).toHaveLength(1);
  expect(JSON.parse(posts[0].corpo)).toMatchObject({ tip_id: "050", valor: 15 });

  await page.getByRole("button", { name: "Ver no Livro →" }).click();
  await expect(page.locator(".lancamento")).toHaveCount(2);
  await expect(page.locator("#nav-contador")).toHaveText("2");

  await page.goto("/index.html#/conta");
  await expect(page.getByRole("heading", { name: "A minha conta" })).toBeVisible();
  await expect(page.locator(".conta-cartao")).toContainText("leitor@exemplo.pt");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Exportar os meus dados" }).click()
  ]);
  expect(download.suggestedFilename()).toBe("o-caderno-conta.json");
  const dados = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
  expect(dados.conta.email).toBe("leitor@exemplo.pt");
  expect(dados.apostas).toHaveLength(2);
});

test("edita odd e valor de um talão sincronizado na conta", async ({ page }) => {
  const mock = criarMock();
  mock.estado.bets.push({
    id: "bet-1", user_id: "leitor-1", tip_id: "050",
    odd: 1.9, valor: 10, criado_em: "2026-12-27T10:00:00.000Z"
  });
  await mock.instalar(page.context());
  await page.goto("/index.html#access_token=token-leitor&refresh_token=token-leitor&expires_in=3600");
  await expect(page).toHaveURL(/#\/livro$/);

  await page.getByRole("button", { name: "Editar talão do palpite n.º 050" }).click();
  const dialog = page.locator("#dialogo-editar-talao");
  await dialog.locator("#editar-odd").fill("2,10");
  await dialog.locator("#editar-valor").fill("20");
  await dialog.getByRole("button", { name: "Guardar alterações" }).click();

  await expect(page.locator("#aviso")).toHaveText("Talão atualizado.");
  await expect(page.locator(".lancamento")).toContainText("odd 2.10");
  await expect(page.locator(".lancamento")).toContainText("20,00");
  expect(mock.estado.bets[0]).toMatchObject({ odd: 2.1, valor: 20 });
  const patch = mock.estado.pedidos.find(function (p) {
    return p.metodo === "PATCH" && p.caminho === "/rest/v1/bets";
  });
  expect(patch).toBeTruthy();
  expect(patch.busca).toContain("id=eq.bet-1");
  expect(JSON.parse(patch.corpo)).toEqual({ odd: 2.1, valor: 20 });
});

test("remove talão da conta antes do início do evento e confirma na base de dados", async ({ page }) => {
  const mock = criarMock();
  const tip = mock.estado.edicoes[0].tips[0];
  tip.evento_em = new Date(Date.now() + 3600000).toISOString();
  mock.estado.bets.push({
    id: "bet-1", user_id: "leitor-1", tip_id: "050",
    odd: 1.9, valor: 10, criado_em: "2026-12-27T10:00:00.000Z"
  });
  await mock.instalar(page.context());
  await page.goto("/index.html#access_token=token-leitor&refresh_token=token-leitor&expires_in=3600");
  await expect(page.locator(".lancamento")).toHaveCount(1);

  await page.locator(".lanc-remover").click();
  await expect(page.locator("#dialogo-acao")).toBeVisible();
  await page.locator("#dialogo-acao").getByRole("button", { name: "Remover" }).click();

  await expect(page.locator("#aviso")).toHaveText("Talão removido do Livro.");
  await expect(page.locator(".lancamento")).toHaveCount(0);
  expect(mock.estado.bets).toHaveLength(0);
  const del = mock.estado.pedidos.find(function (p) {
    return p.metodo === "DELETE" && p.caminho === "/rest/v1/bets";
  });
  expect(del).toBeTruthy();
  expect(del.busca).toContain("id=eq.bet-1");
  expect(del.prefer).toContain("return=representation");
});

test("talão cujo evento começou entretanto não é removido do Livro", async ({ page }) => {
  const mock = criarMock();
  const tip = mock.estado.edicoes[0].tips[0];
  tip.evento_em = new Date(Date.now() + 3600000).toISOString();
  mock.estado.bets.push({
    id: "bet-1", user_id: "leitor-1", tip_id: "050",
    odd: 1.9, valor: 10, criado_em: "2026-12-27T10:00:00.000Z"
  });
  await mock.instalar(page.context());
  await page.goto("/index.html#access_token=token-leitor&refresh_token=token-leitor&expires_in=3600");
  await expect(page.locator(".lanc-remover")).toHaveCount(1);

  // O evento começa depois de a página ter sido carregada: o botão ainda está à vista,
  // mas a base de dados recusa a remoção (RLS) e o talão mantém-se.
  tip.evento_em = new Date(Date.now() - 60000).toISOString();
  await page.locator(".lanc-remover").click();
  await page.locator("#dialogo-acao").getByRole("button", { name: "Remover" }).click();

  await expect(page.locator("#aviso")).toHaveText("Este talão já não pode ser removido.");
  await expect(page.locator(".lancamento")).toHaveCount(1);
  expect(mock.estado.bets).toHaveLength(1);
  const del = mock.estado.pedidos.find(function (p) {
    return p.metodo === "DELETE" && p.caminho === "/rest/v1/bets";
  });
  expect(del).toBeTruthy();
  expect(del.prefer).toContain("return=representation");
});

test("migra talões locais para a conta sem duplicar", async ({ page }) => {
  const mock = criarMock();
  await mock.instalar(page.context());
  await page.addInitScript(function () {
    var locais = [{
      id: "local-1", tipId: "050", odd: 1.88, stake: 5,
      criadoEm: "2026-12-27T12:00:00.000Z"
    }];
    localStorage.setItem("caderno.v1.apostas", JSON.stringify(locais));
    localStorage.setItem("caderno.v1.banca", "200");
  });
  await page.goto("/index.html#access_token=token-leitor&refresh_token=token-leitor&expires_in=3600");

  await expect(page.locator(".conta-migrar")).toContainText("Há 1 talão guardado neste navegador.");
  await page.getByRole("button", { name: "Migrar talão" }).click();
  await expect(page.locator("#aviso")).toContainText("1 talão migrado para a tua conta.");
  expect(mock.estado.bets).toHaveLength(1);
  expect(mock.estado.bets[0]).toMatchObject({ user_id: "leitor-1", tip_id: "050", valor: 5, odd: 1.88 });
  const restantes = await page.evaluate(function () {
    return JSON.parse(localStorage.getItem("caderno.v1.apostas") || "[]");
  });
  expect(restantes).toEqual([]);
});

test("sai da conta e apaga a conta com confirmação explícita", async ({ page }) => {
  const mock = criarMock();
  mock.estado.bets.push({
    id: "bet-1", user_id: "leitor-1", tip_id: "050",
    odd: 1.88, valor: 10, criado_em: "2026-12-27T10:00:00.000Z"
  });
  await mock.instalar(page.context());
  await page.goto("/index.html#access_token=token-leitor&refresh_token=token-leitor&expires_in=3600");
  await expect(page).toHaveURL(/#\/livro$/);
  await page.goto("/index.html#/conta");

  await expect(page.getByRole("button", { name: "Sair da conta" })).toBeVisible();
  await page.getByRole("button", { name: "Sair da conta" }).click();
  await expect(page.getByRole("button", { name: "Receber ligação" })).toBeVisible();
  expect(await page.evaluate(function () {
    return localStorage.getItem("caderno.v1.leitor.sessao");
  })).toBeNull();
  const logout = mock.estado.pedidos.find(function (p) {
    return p.metodo === "POST" && p.caminho === "/auth/v1/logout";
  });
  expect(logout).toBeTruthy();
  expect(logout.busca).toBe("?scope=local");

  await page.goto("about:blank");
  await page.goto("/index.html#access_token=token-leitor&refresh_token=token-leitor&expires_in=3600");
  await expect(page).toHaveURL(/#\/livro$/);
  await page.goto("/index.html#/conta");
  await expect(page.getByRole("button", { name: "Apagar conta" })).toBeVisible();
  await page.getByRole("button", { name: "Apagar conta" }).click();
  const confirmarConta = page.locator("#dialogo-acao");
  await expect(confirmarConta).toBeVisible();
  await expect(confirmarConta).toContainText("Escreve APAGAR");
  await confirmarConta.locator("#dlg-acao-campo").fill("APAGAR");
  await confirmarConta.getByRole("button", { name: "Apagar conta" }).click();

  await expect(page.locator(".conta-mensagem")).toContainText("Conta apagada. Os teus dados foram eliminados.");
  expect(mock.estado.bets).toHaveLength(0);
  expect(mock.estado.pedidos.some(function (p) {
    return p.metodo === "POST" && p.caminho === "/rest/v1/rpc/apagar_conta";
  })).toBe(true);
  expect(await page.evaluate(function () {
    return localStorage.getItem("caderno.v1.apostas");
  })).toBeNull();
});

test("sessões de leitor e de administração são independentes e o logout é local", async ({ page }) => {
  const mock = criarMock();
  await mock.instalar(page.context());

  await page.goto("/index.html#access_token=token-leitor&refresh_token=token-leitor&expires_in=3600");
  await expect(page).toHaveURL(/#\/livro$/);
  await page.goto("/index.html#/conta");

  const abrirAdmin = page.getByRole("link", { name: "Abrir administração" });
  await expect(abrirAdmin).toHaveAttribute("href", "admin.html");
  await abrirAdmin.click();
  await expect(page).toHaveURL(/\/admin\.html$/);
  await expect(page.locator(".vista-cabeca h1")).toHaveText("Entrada");
  expect(await page.evaluate(function () {
    return JSON.parse(localStorage.getItem("caderno.v1.leitor.sessao") || "null").access_token;
  })).toBe("token-leitor");
  expect(await page.evaluate(function () {
    return localStorage.getItem("caderno.v1.admin.sessao");
  })).toBeNull();

  await page.goto("about:blank");
  await page.goto("/admin.html#access_token=token-owner&refresh_token=token-owner&expires_in=3600");
  await expect(page.locator(".admin-cabeca h1")).toHaveText("Edições");
  expect(await page.evaluate(function () {
    return [
      JSON.parse(localStorage.getItem("caderno.v1.leitor.sessao")).access_token,
      JSON.parse(localStorage.getItem("caderno.v1.admin.sessao")).access_token
    ];
  })).toEqual(["token-leitor", "token-owner"]);

  // Sair da conta de leitor só termina essa sessão; a administração continua aberta.
  await page.goto("/index.html#/conta");
  await expect(page.locator(".conta-cartao")).toContainText("leitor@exemplo.pt");
  await page.getByRole("button", { name: "Sair da conta" }).click();
  await expect(page.getByRole("button", { name: "Receber ligação" })).toBeVisible();
  await expect.poll(function () {
    return mock.estado.pedidos.filter(function (p) {
      return p.metodo === "POST" && p.caminho === "/auth/v1/logout";
    }).length;
  }).toBe(1);
  expect(await page.evaluate(function () {
    return localStorage.getItem("caderno.v1.leitor.sessao");
  })).toBeNull();
  expect(await page.evaluate(function () {
    return JSON.parse(localStorage.getItem("caderno.v1.admin.sessao")).access_token;
  })).toBe("token-owner");

  await page.goto("/admin.html");
  await expect(page.locator(".admin-cabeca h1")).toHaveText("Edições");

  // Volta a entrar como leitor e sai da administração: a sessão de leitor mantém-se.
  await page.goto("/index.html#access_token=token-leitor&refresh_token=token-leitor&expires_in=3600");
  await expect(page).toHaveURL(/#\/livro$/);
  await page.goto("/admin.html");
  await expect(page.locator(".admin-cabeca h1")).toHaveText("Edições");
  await page.locator(".admin-cabeca [data-sair]").click();
  await expect(page.locator(".vista-cabeca h1")).toHaveText("Entrada");
  await expect.poll(function () {
    return mock.estado.pedidos.filter(function (p) {
      return p.metodo === "POST" && p.caminho === "/auth/v1/logout";
    }).length;
  }).toBe(2);
  const logouts = mock.estado.pedidos.filter(function (p) {
    return p.metodo === "POST" && p.caminho === "/auth/v1/logout";
  });
  expect(logouts.map(function (p) { return p.busca; })).toEqual(["?scope=local", "?scope=local"]);
  expect(await page.evaluate(function () {
    return localStorage.getItem("caderno.v1.admin.sessao");
  })).toBeNull();
  expect(await page.evaluate(function () {
    return JSON.parse(localStorage.getItem("caderno.v1.leitor.sessao")).access_token;
  })).toBe("token-leitor");

  await page.goto("/index.html#/conta");
  await expect(page.locator(".conta-cartao")).toContainText("leitor@exemplo.pt");
  await expect(page.getByRole("button", { name: "Sair da conta" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Abrir administração" })).toBeVisible();
});
