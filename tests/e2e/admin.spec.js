"use strict";

const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const { criarMock } = require("./supabase-mock");

async function abrirAdmin(page, token, opcoes) {
  const mock = criarMock(opcoes);
  await abrirAdminComMock(page, mock, token);
  return mock;
}

async function abrirAdminComMock(page, mock, token) {
  await mock.instalar(page.context());
  await page.goto(
    "/admin.html#access_token=" + token + "&refresh_token=" + token + "&expires_in=3600"
  );
  await expect(page.locator(".admin-cabeca h1")).toHaveText("Edições");
  return mock;
}

function tipLiquidacao(id, edicao, ordem, evento, eventoEm, estado, nota) {
  return {
    id: id, edicao: edicao, ordem: ordem, destaque: false, unidades: 1,
    modalidade: "Futebol", competicao_id: "futebol-premier-league", competicao: "Premier League",
    evento: evento, evento_em: eventoEm, mercado: "1X2", selecao: "Casa",
    odd_ref: 2.0, hora_ref: "20:00", risco: "médio", tese: "Tese de teste.",
    estado: estado || "pendente", nota_estado: nota || ""
  };
}

function mockComLiquidacao() {
  const mock = criarMock();
  const agora = Date.now();
  const edOwner = mock.estado.edicoes.find(function (e) { return e.numero === 13; });
  const edTipster = mock.estado.edicoes.find(function (e) { return e.numero === 12; });
  // 050: evento já começou (elegível).
  edOwner.tips[0].evento_em = new Date(agora - 3600000).toISOString();
  edOwner.tips.push(
    // 052: evento futuro (não elegível).
    tipLiquidacao("052", 13, 1, "Jogo futuro", new Date(agora + 3600000).toISOString(), "pendente"),
    // 053: edição de hoje sem evento_em (legado ainda não começou; não elegível).
    tipLiquidacao("053", 13, 2, "Jogo sem hora hoje", null, "pendente"),
    // 054: já liquidado (não elegível).
    tipLiquidacao("054", 13, 3, "Jogo já liquidado", new Date(agora - 7200000).toISOString(), "perde", "Perdeu.")
  );
  // 046: edição de ontem sem evento_em (legado já começou; elegível e de outro autor).
  edTipster.tips.push(
    tipLiquidacao("046", 12, 1, "Jogo de ontem", null, "pendente")
  );
  return mock;
}

test("login de autor pede ligação mágica", async ({ page }) => {
  const mock = criarMock();
  await mock.instalar(page.context());
  await page.goto("/admin.html");

  await expect(page.locator(".vista-cabeca h1")).toHaveText("Entrada");
  await page.locator("#email-admin").fill("owner@exemplo.pt");
  await page.getByRole("button", { name: "Enviar link de entrada" }).click();

  await expect(page.locator(".admin-msg")).toContainText("Link enviado para owner@exemplo.pt");
  const pedido = mock.estado.otpPedidos.find(function (p) { return p.email === "owner@exemplo.pt"; });
  expect(pedido).toBeTruthy();
  expect(pedido.redirectTo).toContain("/admin.html");
});

test("login de proprietário troca a ligação mágica por sessão e abre o painel", async ({ page }) => {
  const mock = await abrirAdmin(page, "token-owner");

  await expect(page.locator(".admin-cabeca .kicker")).toContainText("Proprietário");
  await expect(page.locator(".admin-cabeca .kicker")).toContainText("owner@exemplo.pt");
  await expect(page.locator(".admin-lista .admin-item")).toHaveCount(2);
  await expect(page.locator('[data-aba="autores"]')).toBeVisible();
  await expect(page.locator('[data-aba="plataforma"]')).toBeVisible();
  expect(mock.estado.pedidos.some(function (p) {
    return p.metodo === "POST" && p.caminho === "/rest/v1/rpc/guardar_edicao_atomica_ativa";
  })).toBe(true);
});

test("cria rascunho, guarda e publica com gravação atómica", async ({ page }) => {
  const mock = await abrirAdmin(page, "token-owner");

  await page.getByRole("button", { name: "Nova edição" }).click();
  await expect(page.locator(".admin-cabeca h1")).toHaveText("Edição n.º 14");

  await page.locator('#form-editor [name="manchete"]').fill("Teste E2E: rascunho atómico");
  await page.locator('#form-editor [name="intro"]').fill("Intro do teste ponta a ponta.");
  await page.locator('[data-campo="unidades"]').fill("1");
  await page.locator('[data-campo="odd"]').fill("2.05");
  await page.locator('[data-campo="modalidade"]').selectOption("Hóquei no gelo");
  await page.locator('[data-campo="competicao"]').selectOption("NHL");
  await page.locator('[data-campo="evento"]').fill("Casa – Fora");
  await page.locator('[data-campo="eventoEm"]').fill("2099-12-31T20:00");
  await page.locator('[data-campo="mercado"]').selectOption("Total de Golos");
  await page.locator('[data-campo="selecao"]').fill("Mais de 5,5");
  await page.locator('[data-campo="horaRef"]').fill("20:00");
  await page.locator('[data-campo="tese"]').fill("Tese do teste ponta a ponta.");
  await page.getByRole("button", { name: "Guardar rascunho" }).click();

  await expect(page.locator(".admin-cabeca h1")).toHaveText("Edições");
  await expect(page.locator(".admin-msg")).toContainText("Rascunho da edição n.º 14 guardado.");
  expect(mock.estado.rpcAdminGuardarEdicao).toHaveLength(1);
  const rascunho = mock.estado.rpcAdminGuardarEdicao[0];
  expect(rascunho.modo).toBe("rascunho");
  expect(rascunho.dados).toMatchObject({
    numero: 14,
    manchete: "Teste E2E: rascunho atómico",
    intro: "Intro do teste ponta a ponta.",
    publicado: false,
    publicado_em: null
  });
  expect(rascunho.dados.tips).toHaveLength(1);
  expect(rascunho.dados.tips[0]).toMatchObject({
    id: "060",
    modalidade: "Hóquei no gelo",
    competicao_id: "hoquei-no-gelo-nhl",
    competicao: "NHL",
    evento: "Casa – Fora",
    evento_em: "2099-12-31T20:00:00.000Z",
    mercado: "Total de Golos",
    selecao: "Mais de 5,5",
    odd_ref: 2.05,
    hora_ref: "20:00",
    estado: "pendente"
  });
  let edicao = mock.estado.edicoes.find(function (e) { return e.numero === 14; });
  expect(edicao).toBeTruthy();
  expect(edicao.publicado).toBe(false);

  const item = page.locator(".admin-item", { hasText: "Teste E2E: rascunho atómico" });
  await expect(item).toContainText("Rascunho");
  await item.getByRole("button", { name: "Editar / liquidar" }).click();
  await expect(page.locator(".admin-cabeca h1")).toHaveText("Edição n.º 14");
  await expect(page.locator('#form-editor [name="manchete"]')).toHaveValue("Teste E2E: rascunho atómico");

  await page.locator("#botao-publicar").click();
  await expect(page.locator(".admin-cabeca h1")).toHaveText("Edições");
  await expect(page.locator(".admin-msg")).toContainText("Edição n.º 14 publicada. O site já está atualizado.");
  expect(mock.estado.rpcAdminGuardarEdicao).toHaveLength(2);
  const publicacao = mock.estado.rpcAdminGuardarEdicao[1];
  expect(publicacao.modo).toBe("publicar");
  expect(publicacao.dados.publicado).toBe(true);
  expect(publicacao.dados.publicado_em).toBeTruthy();
  expect(publicacao.esperado).toBeTruthy();
  edicao = mock.estado.edicoes.find(function (e) { return e.numero === 14; });
  expect(edicao.publicado).toBe(true);
  await expect(page.locator(".admin-item", { hasText: "Teste E2E: rascunho atómico" })).toContainText("Publicada");
});

test("avisa em conflito de edição concorrente sem apagar o formulário", async ({ page }) => {
  const mock = await abrirAdmin(page, "token-owner");

  const item = page.locator(".admin-item", { hasText: "Boxing Day: o City em Newcastle" });
  await item.getByRole("button", { name: "Editar / liquidar" }).click();
  await expect(page.locator(".admin-cabeca h1")).toHaveText("Edição n.º 13");
  await page.locator('#form-editor [name="manchete"]').fill("Alteração local que não deve ser perdida");

  const edicao = mock.estado.edicoes.find(function (e) { return e.numero === 13; });
  edicao.atualizado_em = "2026-12-30T12:00:00.000Z";

  await page.getByRole("button", { name: "Guardar alterações (site atualiza já)" }).click();
  await expect(page.locator("#admin-erro-editor")).toContainText("A edição foi alterada noutra sessão");
  await expect(page.locator("#admin-erro-editor")).toContainText("As tuas alterações continuam no formulário");
  await expect(page.locator(".admin-cabeca h1")).toHaveText("Edição n.º 13");
  await expect(page.locator('#form-editor [name="manchete"]')).toHaveValue("Alteração local que não deve ser perdida");
  expect(edicao.manchete).toBe("Boxing Day: o City em Newcastle");
});

test("Plataforma exporta conteúdo e recusa JSON inválido sem chamar a importação", async ({ page }) => {
  const mock = await abrirAdmin(page, "token-owner");

  await page.locator('[data-aba="plataforma"]').click();
  await expect(page.locator(".admin-cabeca h1")).toHaveText("Plataforma");
  await expect(page.locator('[data-psub="conteudo"]')).toBeVisible();
  await page.locator('[data-psub="conteudo"]').click();
  await expect(page.getByRole("button", { name: "Exportar conteúdo (JSON)" })).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Exportar conteúdo (JSON)" }).click()
  ]);
  expect(download.suggestedFilename()).toMatch(/^o-caderno-conteudo-\d{4}-\d{2}-\d{2}-\d{4}\.json$/);
  const exportado = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
  expect(exportado.formato).toBe("o-caderno-conteudo");
  expect(exportado.versao).toBe(1);
  expect(exportado.edicoes.length).toBe(2);

  await page.locator("#conteudo-ficheiro").setInputFiles({
    name: "invalido.json",
    mimeType: "application/json",
    buffer: Buffer.from("{ isto não é JSON")
  });
  await expect(page.locator(".admin-conteudo")).toContainText("O ficheiro não é JSON válido");
  await expect(page.locator("#conteudo-importar")).toBeDisabled();

  await page.locator("#conteudo-ficheiro").setInputFiles({
    name: "formato-errado.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ formato: "outro", versao: 1 }))
  });
  await expect(page.locator(".admin-conteudo")).toContainText("Este ficheiro não é uma exportação de conteúdo do O Caderno.");
  await expect(page.locator("#conteudo-importar")).toBeDisabled();

  expect(mock.estado.rpcImportarConteudo).toHaveLength(0);
  expect(mock.estado.pedidos.some(function (p) {
    return p.caminho === "/rest/v1/rpc/admin_elemento_invalido";
  })).toBe(false);
});

test("tipster só vê as suas edições e não vê Autores nem Plataforma", async ({ page }) => {
  const mock = await abrirAdmin(page, "token-tipster");

  await expect(page.locator(".admin-cabeca .kicker")).toContainText("Tipster");
  await expect(page.locator(".admin-lista .admin-item")).toHaveCount(1);
  await expect(page.locator(".admin-lista .admin-item")).toContainText("Véspera de Natal em casa");
  await expect(page.locator(".admin-lista .admin-item")).not.toContainText("Boxing Day");
  await expect(page.locator('[data-aba="autores"]')).toHaveCount(0);
  await expect(page.locator('[data-aba="plataforma"]')).toHaveCount(0);

  const pedido = mock.estado.pedidos.find(function (p) {
    return p.metodo === "GET" && p.caminho === "/rest/v1/editions";
  });
  expect(pedido.busca).toContain("autor_id=eq.tipster-1");
});

test("tipster sem edições recebe uma mensagem simples, sem instruções técnicas", async ({ page }) => {
  await abrirAdmin(page, "token-tipster", { edicoes: [] });

  const vazio = page.locator("#admin .vazio");
  await expect(vazio).toContainText("Ainda não publicaste nenhuma edição.");
  await expect(vazio).toContainText("Nova edição");
  await expect(vazio).toContainText("contacta o responsável do Caderno");
  await expect(vazio).not.toContainText("seed.sql");
  await expect(vazio).not.toContainText("supabase");
});

test("pré-visualização mostra o rascunho como leitor sem guardar nem publicar", async ({ page }) => {
  const mock = await abrirAdmin(page, "token-tipster");
  const payload = '<img src=x onerror="window.__pwned=1">Rascunho seguro';

  await page.getByRole("button", { name: "Nova edição" }).click();
  await expect(page.locator(".admin-cabeca h1")).toHaveText("Edição n.º 14");
  await page.locator('#form-editor [name="manchete"]').fill(payload);
  await page.locator('#form-editor [name="intro"]').fill("Intro do teste de pré-visualização.");
  await page.locator('[data-campo="unidades"]').fill("1");
  await page.locator('[data-campo="odd"]').fill("1.90");
  await page.locator('[data-campo="modalidade"]').selectOption("NBA");
  await page.locator('[data-campo="competicao"]').selectOption("NBA");
  await page.locator('[data-campo="evento"]').fill("Casa – Fora");
  await page.locator('[data-campo="mercado"]').selectOption("Total de Pontos");
  await page.locator('[data-campo="selecao"]').fill("Mais de 220,5");
  await page.locator('[data-campo="tese"]').fill("<script>window.__pwned=2</script>Tese de teste.");

  await page.getByRole("button", { name: "Pré-visualizar como leitor" }).click();
  const dialogo = page.locator("#dialogo-preview");
  await expect(dialogo).toBeVisible();
  await expect(dialogo).toContainText("Pré-visualização · só tu vês");
  await expect(dialogo).toContainText("Nada foi guardado nem publicado");
  await expect(dialogo.locator("h1.manchete")).toHaveText(payload);
  await expect(dialogo.locator(".tese")).toContainText("<script>window.__pwned=2</script>");
  await expect(dialogo.locator("img, svg, script")).toHaveCount(0);
  expect(await page.evaluate(function () { return window.__pwned; })).toBeUndefined();
  expect(mock.estado.rpcAdminGuardarEdicao).toHaveLength(0);

  await dialogo.getByRole("button", { name: "Voltar ao editor" }).first().click();
  await expect(page.locator("#dialogo-preview")).toHaveCount(0);
  await expect(page.locator('#form-editor [name="manchete"]')).toHaveValue(payload);
  await expect(page.locator("#admin-estado-form")).toHaveText("Tens alterações por guardar.");
  expect(mock.estado.rpcAdminGuardarEdicao).toHaveLength(0);
});

test("avisa das alterações por guardar ao voltar e só sai depois de confirmar", async ({ page }) => {
  await abrirAdmin(page, "token-owner");

  await page.locator(".admin-item", { hasText: "Boxing Day: o City em Newcastle" })
    .getByRole("button", { name: "Editar / liquidar" }).click();
  await expect(page.locator("#admin-estado-form")).toHaveText("Sem alterações por guardar.");
  await page.locator('#form-editor [name="manchete"]').fill("Alteração ainda não guardada");
  await expect(page.locator("#admin-estado-form")).toHaveText("Tens alterações por guardar.");

  await page.getByRole("button", { name: "Voltar", exact: false }).click();
  const confirmar = page.locator("#dialogo-acao");
  await expect(confirmar).toContainText("alterações por guardar");
  await confirmar.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.locator("#dialogo-acao")).toHaveCount(0);
  await expect(page.locator(".admin-cabeca h1")).toHaveText("Edição n.º 13");
  await expect(page.locator('#form-editor [name="manchete"]')).toHaveValue("Alteração ainda não guardada");

  await page.getByRole("button", { name: "Voltar", exact: false }).click();
  await page.locator("#dialogo-acao").getByRole("button", { name: "Voltar sem guardar" }).click();
  await expect(page.locator(".admin-cabeca h1")).toHaveText("Edições");
});

test("evento valida formato por modalidade e normaliza o separador", async ({ page }) => {
  await abrirAdmin(page, "token-tipster");
  await page.getByRole("button", { name: "Nova edição" }).click();

  const modalidade = page.locator('[data-campo="modalidade"]');
  const evento = page.locator('[data-campo="evento"]');
  const erro = page.locator("[data-erro-evento]");

  await evento.fill("Casa");
  await evento.blur();
  await expect(erro).toBeVisible();
  await expect(erro).toContainText('formato "Equipa A – Equipa B"');
  await expect(evento).toHaveAttribute("aria-invalid", "true");

  await evento.fill("Casa - Fora");
  await evento.blur();
  await expect(evento).toHaveValue("Casa – Fora");
  await expect(erro).toBeHidden();
  await expect(evento).not.toHaveAttribute("aria-invalid", "true");

  await evento.fill("Casa vs Casa");
  await evento.blur();
  await expect(erro).toContainText("não podem ser iguais");

  await modalidade.selectOption("NBA");
  await evento.fill("Equipa A - Equipa B");
  await evento.blur();
  await expect(evento).toHaveValue("Equipa A – Equipa B");
  await expect(erro).toBeHidden();

  await modalidade.selectOption("Ténis");
  await evento.fill("Jogador A - Jogador B");
  await evento.blur();
  await expect(evento).toHaveValue("Jogador A – Jogador B");
  await expect(erro).toBeHidden();
});

test("catálogo deixa escolher modalidade, competição e mercado e aceita outro valor", async ({ page }) => {
  await abrirAdmin(page, "token-tipster");
  await page.getByRole("button", { name: "Nova edição" }).click();

  const modalidade = page.locator('[data-campo="modalidade"]');
  const competicao = page.locator('[data-campo="competicao"]');
  const mercado = page.locator('[data-campo="mercado"]');
  const risco = page.locator('[data-campo="risco"]');

  await expect(risco.locator("option")).toHaveText(["Baixo", "Médio", "Alto"]);
  await expect(modalidade.locator("option")).toHaveText(["Futebol", "NBA", "Hóquei no gelo", "Ténis"]);
  await expect(competicao.locator("option")).toContainText(["Premier League", "La Liga", "Outro (escrever)…"]);

  const listaSelecoes = page.locator("[data-selecoes] option");
  const valoresSelecoes = async () => listaSelecoes.evaluateAll(function (els) {
    return els.map(function (e) { return e.value; });
  });

  await modalidade.selectOption("Hóquei no gelo");
  await expect(competicao.locator("option")).toContainText(["NHL", "KHL"]);
  await expect(mercado.locator("option")).toContainText(["Vencedor (3 vias)", "Total de Golos"]);

  await mercado.selectOption("Ambas Marcam");
  expect(await valoresSelecoes()).toEqual(["Sim", "Não"]);
  await mercado.selectOption("Total de Golos");
  expect(await valoresSelecoes()).toContain("Mais de 2,5");
  expect(await valoresSelecoes()).toContain("Menos de 2,5");

  await modalidade.selectOption("Ténis");
  await expect(competicao.locator("option")).toContainText(["ATP", "WTA", "Wimbledon"]);
  await expect(mercado.locator("option")).toContainText(["Vencedor do Encontro", "Total de Jogos"]);

  await mercado.selectOption("Vencedor do Encontro");
  expect(await valoresSelecoes()).toEqual(["Jogador 1", "Jogador 2"]);

  await competicao.selectOption("__outro__");
  const outroCompeticao = page.locator('[data-campo="competicaoOutro"]');
  await expect(outroCompeticao).toBeVisible();
  await outroCompeticao.fill("Liga de Teste");
  await mercado.selectOption("__outro__");
  const outroMercado = page.locator('[data-campo="mercadoOutro"]');
  await expect(outroMercado).toBeVisible();
  await outroMercado.fill("Mercado Personalizado");
  expect(await valoresSelecoes()).toEqual([]);
  await outroMercado.fill("Ambas Marcam");
  expect(await valoresSelecoes()).toEqual(["Sim", "Não"]);

  await expect(page.locator("#admin-estado-form")).toHaveText("Tens alterações por guardar.");
});

test("mostra sugestão de manchete e intro a partir dos palpites para aplicar", async ({ page }) => {
  await abrirAdmin(page, "token-tipster");
  await page.getByRole("button", { name: "Nova edição" }).click();

  const sugerir = page.getByRole("button", { name: "Sugerir manchete e intro" });
  await expect(sugerir).toBeDisabled();

  await page.locator('[data-campo="competicao"]').selectOption("Premier League");
  await page.locator('[data-campo="evento"]').fill("Newcastle - Manchester City");
  await page.locator('[data-campo="evento"]').blur();
  await page.locator('[data-campo="mercado"]').selectOption("Resultado Final");
  await page.locator('[data-campo="selecao"]').fill("Manchester City");
  await page.locator('[data-campo="odd"]').fill("1.88");
  await page.locator('[data-campo="risco"]').selectOption("médio");
  await page.locator('[data-campo="tese"]').fill("O City está em melhor forma.");
  await expect(sugerir).toBeEnabled();

  await sugerir.click();
  const painel = page.locator("#form-editor [data-sugestao]");
  await expect(painel).toBeVisible();
  await expect(painel.locator("[data-sugestao-manchete]")).toHaveText("Manchester City em Newcastle");
  await expect(painel.locator("[data-sugestao-intro]")).toHaveText(
    "Newcastle recebe Manchester City (Premier League). O palpite é Manchester City no mercado Resultado Final."
  );
  expect(await painel.locator("[data-sugestao-intro]").textContent()).not.toMatch(/[0-9]/);
  await expect(page.locator('#form-editor [name="manchete"]')).toHaveValue("");
  await expect(page.locator('#form-editor [name="intro"]')).toHaveValue("");

  await page.getByRole("button", { name: "Aplicar manchete" }).click();
  await expect(page.locator('#form-editor [name="manchete"]')).toHaveValue("Manchester City em Newcastle");
  await page.getByRole("button", { name: "Aplicar intro" }).click();
  await expect(page.locator('#form-editor [name="intro"]')).toHaveValue(
    "Newcastle recebe Manchester City (Premier League). O palpite é Manchester City no mercado Resultado Final."
  );

  await page.getByRole("button", { name: "Aplicar manchete" }).click();
  await expect(page.locator("#dialogo-acao")).toContainText("Substituir a manchete atual");
  await page.locator("#dialogo-acao").getByRole("button", { name: "Cancelar" }).click();
  await expect(page.locator('#form-editor [name="manchete"]')).toHaveValue("Manchester City em Newcastle");

  await page.locator('[data-campo="tese"]').fill("");
  await page.getByRole("button", { name: "Sugerir estrutura" }).click();
  await expect(page.locator('[data-campo="tese"]')).toHaveValue(
    "Contexto: [forma recente de Newcastle e Manchester City (Premier League)].\n" +
    "Confronto: [histórico direto e estilo de jogo].\n" +
    "Valor: [porque é que Manchester City (Resultado Final, odd 1,88, risco médio) faz sentido a esta cotação]."
  );
});

test("sugestão usa todos os palpites e avisa quando a edição muda", async ({ page }) => {
  await abrirAdmin(page, "token-tipster");
  await page.getByRole("button", { name: "Nova edição" }).click();

  await page.locator('[data-campo="competicao"]').selectOption("Premier League");
  await page.locator('[data-campo="evento"]').fill("Newcastle - Manchester City");
  await page.locator('[data-campo="evento"]').blur();
  await page.locator('[data-campo="mercado"]').selectOption("Resultado Final");
  await page.locator('[data-campo="selecao"]').fill("Manchester City");

  await page.getByRole("button", { name: "Sugerir manchete e intro" }).click();
  await page.getByRole("button", { name: "Aplicar manchete" }).click();
  await page.getByRole("button", { name: "Aplicar intro" }).click();
  const mancheteInicial = await page.locator('#form-editor [name="manchete"]').inputValue();
  const introInicial = await page.locator('#form-editor [name="intro"]').inputValue();

  await page.getByRole("button", { name: "Adicionar novo evento" }).click();
  const grupos = page.locator("#admin-palpites [data-evento-grupo]");
  await expect(grupos).toHaveCount(2);
  const segundo = grupos.nth(1);
  await segundo.locator('[data-campo="competicao"]').selectOption("Premier League");
  await segundo.locator('[data-campo="evento"]').fill("Arsenal - Chelsea");
  await segundo.locator('[data-campo="evento"]').blur();
  await segundo.locator('[data-campo="mercado"]').selectOption("Resultado Final");
  await segundo.locator('[data-campo="selecao"]').fill("Arsenal");

  const aviso = page.locator("#form-editor [data-sugestao-aviso]");
  await expect(aviso).toBeVisible();
  await expect(aviso).toContainText("A edição mudou desde a última sugestão");
  await expect(page.locator('#form-editor [name="manchete"]')).toHaveValue(mancheteInicial);
  await expect(page.locator('#form-editor [name="intro"]')).toHaveValue(introInicial);

  await page.getByRole("button", { name: "Sugerir manchete e intro" }).click();
  const painel = page.locator("#form-editor [data-sugestao]");
  await expect(aviso).toBeHidden();
  await expect(painel).toContainText("Proposta para a edição inteira");
  await expect(painel).toContainText("Baseada em todos os palpites atuais");
  await expect(painel.locator("[data-sugestao-manchete]")).toHaveText("Futebol: as leituras desta edição");
  await expect(painel.locator("[data-sugestao-intro]")).toHaveText(
    "Esta edição reúne várias leituras em Futebol. " +
    "O caderno segue encontros da mesma modalidade."
  );
  expect(await painel.locator("[data-sugestao-intro]").textContent()).not.toMatch(/[0-9]/);
  await expect(page.locator('#form-editor [name="manchete"]')).toHaveValue(mancheteInicial);
  await expect(page.locator('#form-editor [name="intro"]')).toHaveValue(introInicial);

  await page.getByRole("button", { name: "Aplicar intro" }).click();
  await expect(page.locator("#dialogo-acao")).toContainText("Substituir a intro atual");
  await page.locator("#dialogo-acao").getByRole("button", { name: "Substituir" }).click();
  await expect(page.locator('#form-editor [name="intro"]')).toHaveValue(
    "Esta edição reúne várias leituras em Futebol. " +
    "O caderno segue encontros da mesma modalidade."
  );
});

test("avisa ao reabrir edição e quando o destaque único enquadra a sugestão", async ({ page }) => {
  await abrirAdmin(page, "token-owner");
  await page.locator(".admin-item", { hasText: "Boxing Day: o City em Newcastle" })
    .getByRole("button", { name: "Editar / liquidar" }).click();

  const mancheteOriginal = await page.locator('#form-editor [name="manchete"]').inputValue();
  const introOriginal = await page.locator('#form-editor [name="intro"]').inputValue();
  const aviso = page.locator("#form-editor [data-sugestao-aviso]");
  await expect(aviso).toBeHidden();

  await page.getByRole("button", { name: "Adicionar novo evento" }).click();
  const grupos = page.locator("#admin-palpites [data-evento-grupo]");
  await expect(grupos).toHaveCount(2);
  const segundo = grupos.nth(1);
  await segundo.locator('[data-campo="competicao"]').selectOption("Premier League");
  await segundo.locator('[data-campo="evento"]').fill("Arsenal - Chelsea");
  await segundo.locator('[data-campo="evento"]').blur();
  await segundo.locator('[data-campo="mercado"]').selectOption("Resultado Final");
  await segundo.locator('[data-campo="selecao"]').fill("Arsenal");

  await expect(aviso).toBeVisible();
  await expect(aviso).toContainText("A edição mudou. A manchete e a intro são de toda a edição");
  await expect(page.locator('#form-editor [name="manchete"]')).toHaveValue(mancheteOriginal);
  await expect(page.locator('#form-editor [name="intro"]')).toHaveValue(introOriginal);

  await page.getByRole("button", { name: "Dispensar" }).click();
  await expect(aviso).toBeHidden();
  await segundo.locator('[data-campo="selecao"]').fill("Chelsea");
  await expect(aviso).toBeVisible();

  await page.getByRole("button", { name: "Sugerir agora" }).click();
  const painel = page.locator("#form-editor [data-sugestao]");
  await expect(painel).toBeVisible();
  await expect(aviso).toBeHidden();
  await expect(painel.locator("[data-sugestao-manchete]")).toHaveText("Futebol: as leituras desta edição");
  await expect(painel.locator("[data-sugestao-intro]")).toHaveText(
    "Esta edição reúne várias leituras em Futebol. " +
    "O destaque é Manchester City no mercado Resultado Final, em Newcastle – Manchester City. " +
    "A par desse destaque, o caderno segue outros encontros da mesma modalidade."
  );
  expect(await painel.locator("[data-sugestao-intro]").textContent()).not.toMatch(/[0-9]/);
  await expect(page.locator('#form-editor [name="manchete"]')).toHaveValue(mancheteOriginal);
  await expect(page.locator('#form-editor [name="intro"]')).toHaveValue(introOriginal);
});

test("destaque na edição é escolha única", async ({ page }) => {
  await abrirAdmin(page, "token-owner");
  await page.locator(".admin-item", { hasText: "Boxing Day: o City em Newcastle" })
    .getByRole("button", { name: "Editar / liquidar" }).click();

  await page.getByRole("button", { name: "Adicionar palpite neste evento" }).click();
  const blocos = page.locator("#admin-palpites [data-palpite]");
  await expect(blocos).toHaveCount(2);
  const caixas = page.locator('#admin-palpites [data-campo="destaque"]');
  await expect(caixas.nth(0)).toBeChecked();
  await expect(caixas.nth(1)).not.toBeChecked();

  await caixas.nth(1).check();
  await expect(caixas.nth(0)).not.toBeChecked();
  await expect(caixas.nth(1)).toBeChecked();
  await expect(blocos.nth(0).locator("[data-palpite-resumo]")).not.toContainText("Destaque");
  await expect(blocos.nth(1).locator("[data-palpite-resumo]")).toContainText("Destaque");

  await caixas.nth(1).uncheck();
  await expect(caixas.nth(0)).not.toBeChecked();
  await expect(caixas.nth(1)).not.toBeChecked();
});

test("duplica um palpite no mesmo evento, com ID novo e sem copiar estado nem destaque", async ({ page }) => {
  await abrirAdmin(page, "token-owner");
  await page.locator(".admin-item", { hasText: "Boxing Day: o City em Newcastle" })
    .getByRole("button", { name: "Editar / liquidar" }).click();

  const blocos = page.locator("#admin-palpites [data-palpite]");
  const original = blocos.first();
  await original.locator('[data-campo="unidades"]').fill("2");
  await original.locator('[data-campo="odd"]').fill("2.10");
  await original.locator('[data-campo="risco"]').selectOption("alto");
  await original.locator('[data-campo="estado"]').selectOption("ganha");
  await original.locator('[data-campo="notaEstado"]').fill("Palpite ganho.");

  await original.getByRole("button", { name: "Duplicar" }).click();
  await expect(blocos).toHaveCount(2);
  const novo = blocos.nth(1);
  await expect(novo).toHaveClass(/admin-palpite--aberto/);
  await expect(novo.locator('[data-campo="id"]')).toHaveValue("060");
  await expect(novo.locator('[data-campo="unidades"]')).toHaveValue("2");
  await expect(novo.locator('[data-campo="odd"]')).toHaveValue("2.10");
  await expect(novo.locator('[data-campo="mercado"]')).toHaveValue("Resultado Final");
  await expect(novo.locator('[data-campo="selecao"]')).toHaveValue("Manchester City");
  await expect(novo.locator('[data-campo="risco"]')).toHaveValue("alto");
  await expect(novo.locator('[data-campo="horaRef"]')).toHaveValue("19:20");
  await expect(novo.locator('[data-campo="tese"]')).toHaveValue("O City chega em melhor forma.");
  await expect(novo.locator('[data-campo="estado"]')).toHaveValue("pendente");
  await expect(novo.locator('[data-campo="notaEstado"]')).toHaveValue("");
  await expect(novo.locator('[data-campo="destaque"]')).not.toBeChecked();
  await expect(original.locator('[data-campo="destaque"]')).toBeChecked();
  await expect(novo.locator('[data-campo="mercado"]')).toBeFocused();
  await expect(novo.locator("[data-aviso-duplicado]")).toBeVisible();
  await expect(novo.locator('[data-campo="evento"]')).toHaveCount(0);
  await expect(page.locator("#admin-palpites [data-evento-grupo]")).toHaveCount(1);
});

test("palpites abrem em acordeão, com resumo e foco no novo ou no que tem erro", async ({ page }) => {
  const mock = await abrirAdmin(page, "token-owner");
  await page.locator(".admin-item", { hasText: "Boxing Day: o City em Newcastle" })
    .getByRole("button", { name: "Editar / liquidar" }).click();

  const blocos = page.locator("#admin-palpites [data-palpite]");
  const eventos = page.locator("#admin-palpites [data-evento-grupo]");
  await expect(eventos).toHaveCount(1);
  await expect(blocos).toHaveCount(1);
  const primeiro = blocos.nth(0);
  await expect(primeiro).toHaveClass(/admin-palpite--aberto/);
  await expect(primeiro.locator("[data-palpite-resumo]")).toHaveText(
    "Destaque · Manchester City · Resultado Final · odd 1.88 · Em aberto"
  );
  await expect(primeiro.locator("[data-palpite-corpo]")).toBeVisible();
  await expect(primeiro.locator("[data-alternar-palpite]")).toHaveAttribute("aria-expanded", "true");

  await page.getByRole("button", { name: "Adicionar palpite neste evento" }).click();
  await expect(eventos).toHaveCount(1);
  await expect(blocos).toHaveCount(2);
  const segundo = blocos.nth(1);
  await expect(primeiro).not.toHaveClass(/admin-palpite--aberto/);
  await expect(primeiro.locator("[data-palpite-corpo]")).toBeHidden();
  await expect(primeiro.locator("[data-alternar-palpite]")).toHaveAttribute("aria-expanded", "false");
  await expect(segundo).toHaveClass(/admin-palpite--aberto/);
  await expect(segundo.locator("[data-palpite-corpo]")).toBeVisible();
  await expect(segundo.locator('[data-campo="mercado"]')).toBeFocused();
  await expect(page.locator('#admin-palpites [data-campo="evento"]')).toHaveCount(1);

  await segundo.locator('[data-campo="selecao"]').fill("Casa");
  await expect(segundo.locator("[data-palpite-resumo]")).toContainText("Casa");

  await primeiro.locator("[data-alternar-palpite]").click();
  await expect(primeiro).toHaveClass(/admin-palpite--aberto/);
  await expect(segundo.locator("[data-palpite-corpo]")).toBeHidden();

  await page.getByRole("button", { name: "Guardar alterações (site atualiza já)" }).click();
  await expect(page.locator("#admin-erro-editor")).toContainText("Não foi possível guardar as alterações");
  await expect(segundo).toHaveClass(/admin-palpite--aberto/);
  await expect(segundo.locator("[data-palpite-corpo]")).toBeVisible();
  await expect(primeiro.locator("[data-palpite-corpo]")).toBeHidden();
  expect(mock.estado.rpcAdminGuardarEdicao).toHaveLength(0);
});

test("erro de publicação explica o que falta e mantém o formulário", async ({ page }) => {
  const mock = await abrirAdmin(page, "token-tipster");

  await page.getByRole("button", { name: "Nova edição" }).click();
  await page.locator("#botao-publicar").click();

  await expect(page.locator("#admin-erro-editor")).toContainText("Não foi possível publicar a edição:");
  await expect(page.locator("#admin-erro-editor")).toContainText("Falta a manchete.");
  await expect(page.locator(".admin-cabeca h1")).toHaveText("Edição n.º 14");
  await expect(page.locator("#form-editor")).toBeVisible();
  expect(mock.estado.rpcAdminGuardarEdicao).toHaveLength(0);
});

test("renomear competição no catálogo mantém o nome histórico dos palpites", async ({ page }) => {
  const mock = await abrirAdmin(page, "token-owner");

  await page.locator('[data-aba="plataforma"]').click();
  await page.locator('[data-psub="competicoes"]').click();
  await expect(page.locator(".admin-cabeca h1")).toHaveText("Plataforma");
  await page.locator('[data-editar-competicao="futebol-premier-league"]').click();
  await expect(page.locator("#form-competicao")).toContainText("Editar competição");
  await page.locator("#comp-nome").fill("Premier League Nova");
  await page.getByRole("button", { name: "Guardar competição" }).click();
  await expect(page.locator(".admin-msg")).toContainText('Competição "Premier League Nova" guardada.');
  expect(mock.estado.competicoes.find(function (c) { return c.id === "futebol-premier-league"; }).nome).toBe("Premier League Nova");

  await page.locator('[data-aba="edicoes"]').click();
  await page.locator(".admin-item", { hasText: "Boxing Day: o City em Newcastle" })
    .getByRole("button", { name: "Editar / liquidar" }).click();
  const competicao = page.locator('[data-campo="competicao"]');
  await expect(competicao).toHaveValue("Premier League");
  await expect(competicao.locator("option")).toContainText(["Premier League (nome da publicação)", "Premier League Nova (nome atual)"]);
  await page.getByRole("button", { name: "Guardar alterações (site atualiza já)" }).click();
  await expect(page.locator(".admin-cabeca h1")).toHaveText("Edições");
  expect(mock.estado.rpcAdminGuardarEdicao).toHaveLength(1);
  expect(mock.estado.rpcAdminGuardarEdicao[0].dados.tips[0]).toMatchObject({
    competicao_id: "futebol-premier-league",
    competicao: "Premier League"
  });
});

test("gere mercados em Plataforma e preserva o nome histórico dos palpites", async ({ page }) => {
  const mock = await abrirAdmin(page, "token-owner");

  await page.locator('[data-aba="plataforma"]').click();
  await page.locator('[data-psub="mercados"]').click();
  await expect(page.locator(".admin-cabeca h1")).toHaveText("Plataforma");
  await expect(page.locator(".admin-lista .admin-item")).toHaveCount(49);

  await page.locator('[data-editar-mercado="futebol-resultado-final"]').click();
  await expect(page.locator("#form-mercado")).toContainText("Editar mercado");
  await page.locator("#mercado-nome").fill("Resultado Final Atual");
  await page.getByRole("button", { name: "Guardar mercado" }).click();
  await expect(page.locator(".admin-msg")).toContainText('Mercado "Resultado Final Atual" guardado.');
  const renomeado = mock.estado.mercados.find(function (m) { return m.id === "futebol-resultado-final"; });
  expect(renomeado.nome).toBe("Resultado Final Atual");
  expect(renomeado.aliases).toContain("Resultado Final");

  await page.getByRole("button", { name: "Novo mercado" }).click();
  await page.locator("#mercado-modalidade").selectOption("Ténis");
  await page.locator("#mercado-nome").fill("Mercado de Teste");
  await page.locator("#mercado-ordem").fill("99");
  await page.locator("#mercado-aliases").fill("Nome Antigo");
  await page.getByRole("button", { name: "Guardar mercado" }).click();
  await expect(page.locator(".admin-msg")).toContainText('Mercado "Mercado de Teste" guardado.');
  const criado = mock.estado.mercados.find(function (m) { return m.nome === "Mercado de Teste"; });
  expect(criado).toMatchObject({ modalidade: "Ténis", ordem: 99, aliases: ["Nome Antigo"], ativo: true });

  await page.locator('[data-aba="edicoes"]').click();
  await page.locator(".admin-item", { hasText: "Boxing Day: o City em Newcastle" })
    .getByRole("button", { name: "Editar / liquidar" }).click();
  const mercado = page.locator('[data-campo="mercado"]');
  await expect(mercado).toHaveValue("Resultado Final");
  await expect(mercado.locator("option")).toContainText(["Resultado Final", "Resultado Final Atual"]);
  await page.getByRole("button", { name: "Guardar alterações (site atualiza já)" }).click();
  await expect(page.locator(".admin-cabeca h1")).toHaveText("Edições");
  expect(mock.estado.rpcAdminGuardarEdicao).toHaveLength(1);
  expect(mock.estado.rpcAdminGuardarEdicao[0].dados.tips[0].mercado).toBe("Resultado Final");
  expect(mock.estado.mercados.filter(function (m) { return m.nome === "Resultado Final"; })).toHaveLength(0);
});

test("mercado personalizado escrito no palpite é registado no catálogo", async ({ page }) => {
  const mock = await abrirAdmin(page, "token-owner");
  await page.getByRole("button", { name: "Nova edição" }).click();
  await page.locator('#form-editor [name="manchete"]').fill("Teste de mercado personalizado");
  await page.locator('#form-editor [name="intro"]').fill("Intro de teste.");
  await page.locator('[data-campo="unidades"]').fill("1");
  await page.locator('[data-campo="odd"]').fill("2.00");
  await page.locator('[data-campo="competicao"]').selectOption("Premier League");
  await page.locator('[data-campo="evento"]').fill("Casa - Fora");
  await page.locator('[data-campo="evento"]').blur();
  await page.locator('[data-campo="eventoEm"]').fill("2099-12-31T20:00");
  await page.locator('[data-campo="mercado"]').selectOption("__outro__");
  await page.locator('[data-campo="mercadoOutro"]').fill("Mercado Personalizado XYZ");
  await page.locator('[data-campo="selecao"]').fill("Casa");
  await page.locator('[data-campo="tese"]').fill("Tese de teste.");
  await page.getByRole("button", { name: "Guardar rascunho" }).click();
  await expect(page.locator(".admin-cabeca h1")).toHaveText("Edições");
  expect(mock.estado.mercados.some(function (m) {
    return m.modalidade === "Futebol" && m.nome === "Mercado Personalizado XYZ";
  })).toBe(true);

  await page.getByRole("button", { name: "Nova edição" }).click();
  await expect(page.locator('[data-campo="mercado"] option')).toContainText(["Mercado Personalizado XYZ"]);
  await page.locator("[data-voltar]").click();

  await page.locator('[data-aba="plataforma"]').click();
  await page.locator('[data-psub="mercados"]').click();
  await expect(page.locator(".admin-lista")).toContainText("Mercado Personalizado XYZ");
});

test("sem a migração de mercados usa o catálogo estático e avisa na Plataforma", async ({ page }) => {
  await abrirAdmin(page, "token-owner", { semMercados: true });

  await page.locator('[data-aba="plataforma"]').click();
  await page.locator('[data-psub="mercados"]').click();
  await expect(page.locator(".admin-msg--erro")).toContainText("20261231000015_mercados.sql");
  await expect(page.locator(".admin-lista")).toContainText("Resultado Final");

  await page.locator('[data-aba="edicoes"]').click();
  await page.getByRole("button", { name: "Nova edição" }).click();
  await expect(page.locator('[data-campo="mercado"] option')).toContainText(["Resultado Final", "Total de Golos"]);
});

test("erro de evento aparece junto ao campo e impede guardar", async ({ page }) => {
  const mock = await abrirAdmin(page, "token-tipster");
  await page.getByRole("button", { name: "Nova edição" }).click();
  await page.locator('#form-editor [name="manchete"]').fill("Teste de evento");
  await page.locator('#form-editor [name="intro"]').fill("Intro de teste.");
  await page.locator('[data-campo="unidades"]').fill("1");
  await page.locator('[data-campo="odd"]').fill("2.00");
  await page.locator('[data-campo="competicao"]').selectOption("Premier League");
  await page.locator('[data-campo="mercado"]').selectOption("Resultado Final");
  await page.locator('[data-campo="evento"]').fill("Casa");
  await page.locator('[data-campo="selecao"]').fill("Casa");
  await page.locator('[data-campo="risco"]').selectOption("baixo");
  await page.locator('[data-campo="tese"]').fill("Tese de teste.");

  await page.getByRole("button", { name: "Guardar rascunho" }).click();
  await expect(page.locator("[data-erro-evento]")).toContainText('formato "Equipa A – Equipa B"');
  await expect(page.locator("#admin-erro-editor")).toContainText("formato");
  expect(mock.estado.rpcAdminGuardarEdicao).toHaveLength(0);
});

test("agrupa palpites no mesmo evento, avisa repetidos e grava o evento comum", async ({ page }) => {
  const mock = await abrirAdmin(page, "token-owner");
  await page.locator(".admin-item", { hasText: "Boxing Day: o City em Newcastle" })
    .getByRole("button", { name: "Editar / liquidar" }).click();

  const eventos = page.locator("#admin-palpites [data-evento-grupo]");
  const blocos = page.locator("#admin-palpites [data-palpite]");
  await expect(eventos).toHaveCount(1);
  await expect(eventos.first().locator('[data-campo="modalidade"]')).toHaveValue("Futebol");
  await expect(eventos.first().locator('[data-campo="competicao"]')).toHaveValue("Premier League");
  await expect(eventos.first().locator('[data-campo="evento"]')).toHaveValue("Newcastle – Manchester City");

  await eventos.first().getByRole("button", { name: "Adicionar palpite neste evento" }).click();
  await expect(eventos).toHaveCount(1);
  await expect(blocos).toHaveCount(2);
  const segundo = blocos.nth(1);
  await segundo.locator('[data-campo="mercado"]').selectOption("Resultado Final");
  await segundo.locator('[data-campo="selecao"]').fill("Manchester City");
  await segundo.locator('[data-campo="odd"]').fill("1.95");
  await segundo.locator('[data-campo="tese"]').fill("Segunda entrada no mesmo jogo.");

  await expect(segundo.locator("[data-aviso-duplicado-topo]")).toBeVisible();
  await expect(segundo.locator("[data-aviso-duplicado]")).toContainText("mesmo mercado e seleção");
  await expect(segundo.locator("[data-aviso-duplicado]")).toBeVisible();

  const evento = eventos.first().locator('[data-campo="evento"]');
  await evento.fill("Casa - Fora");
  await evento.blur();
  await expect(evento).toHaveValue("Casa – Fora");
  await eventos.first().locator('[data-campo="eventoEm"]').fill("2099-12-31T20:00");
  await expect(eventos.first().locator("[data-evento-resumo]")).toContainText("Casa – Fora");
  await expect(eventos.first().locator("[data-evento-resumo]")).toContainText("2 palpites");

  await page.getByRole("button", { name: "Pré-visualizar como leitor" }).click();
  const preview = page.locator("#dialogo-preview");
  await expect(preview.locator(".evento")).toHaveCount(1);
  await expect(preview.locator(".evento .palpite-evento")).toHaveText("Casa – Fora");
  await expect(preview.locator(".evento .palpite")).toHaveCount(2);
  await expect(preview.locator(".evento-contagem")).toHaveText("2 palpites");
  await preview.getByRole("button", { name: "Voltar ao editor" }).first().click();
  await expect(preview).toHaveCount(0);

  await page.getByRole("button", { name: "Guardar alterações (site atualiza já)" }).click();
  await expect(page.locator(".admin-cabeca h1")).toHaveText("Edições");
  expect(mock.estado.rpcAdminGuardarEdicao).toHaveLength(1);
  const tips = mock.estado.rpcAdminGuardarEdicao[0].dados.tips;
  expect(tips).toHaveLength(2);
  expect(tips[0]).toMatchObject({ modalidade: "Futebol", competicao: "Premier League", evento: "Casa – Fora", evento_em: "2099-12-31T20:00:00.000Z" });
  expect(tips[1]).toMatchObject({
    modalidade: "Futebol", competicao: "Premier League", evento: "Casa – Fora", evento_em: "2099-12-31T20:00:00.000Z",
    mercado: "Resultado Final", selecao: "Manchester City", odd_ref: 1.95
  });

  await page.locator(".admin-item", { hasText: "Boxing Day: o City em Newcastle" })
    .getByRole("button", { name: "Editar / liquidar" }).click();
  await expect(eventos).toHaveCount(1);
  await expect(blocos).toHaveCount(2);
  await expect(eventos.first().locator('[data-campo="evento"]')).toHaveValue("Casa – Fora");
});

test("novo palpite exige início do evento e guarda a hora em Lisboa", async ({ page }) => {
  const mock = await abrirAdmin(page, "token-tipster");
  await page.getByRole("button", { name: "Nova edição" }).click();
  await page.locator('#form-editor [name="manchete"]').fill("Teste de início do evento");
  await page.locator('#form-editor [name="intro"]').fill("Intro de teste.");
  await page.locator('[data-campo="unidades"]').fill("1");
  await page.locator('[data-campo="odd"]').fill("2.00");
  await page.locator('[data-campo="competicao"]').selectOption("Premier League");
  await page.locator('[data-campo="evento"]').fill("Casa - Fora");
  await page.locator('[data-campo="evento"]').blur();
  await page.locator('[data-campo="mercado"]').selectOption("Resultado Final");
  await page.locator('[data-campo="selecao"]').fill("Casa");
  await page.locator('[data-campo="tese"]').fill("Tese de teste.");

  await page.getByRole("button", { name: "Guardar rascunho" }).click();
  await expect(page.locator("#admin-erro-editor")).toContainText("Falta a data e hora de início do evento.");
  await expect(page.locator("[data-erro-eventoEm]")).toContainText("Falta a data e hora de início do evento.");
  expect(mock.estado.rpcAdminGuardarEdicao).toHaveLength(0);

  await page.locator('[data-campo="eventoEm"]').fill("2099-12-31T20:00");
  await page.getByRole("button", { name: "Guardar rascunho" }).click();
  await expect(page.locator(".admin-cabeca h1")).toHaveText("Edições");
  expect(mock.estado.rpcAdminGuardarEdicao).toHaveLength(1);
  expect(mock.estado.rpcAdminGuardarEdicao[0].dados.tips[0].evento_em).toBe("2099-12-31T20:00:00.000Z");
});

test("adiciona novo evento separado e remover o último palpite remove o evento", async ({ page }) => {
  const mock = await abrirAdmin(page, "token-owner");
  await page.locator(".admin-item", { hasText: "Boxing Day: o City em Newcastle" })
    .getByRole("button", { name: "Editar / liquidar" }).click();

  const eventos = page.locator("#admin-palpites [data-evento-grupo]");
  const blocos = page.locator("#admin-palpites [data-palpite]");
  await expect(eventos).toHaveCount(1);

  await eventos.first().getByRole("button", { name: "Adicionar palpite neste evento" }).click();
  await expect(eventos).toHaveCount(1);
  await expect(blocos).toHaveCount(2);
  await blocos.nth(1).getByRole("button", { name: "Remover" }).click();
  await expect(page.locator("#dialogo-acao")).toContainText("Remover este palpite do formulário?");
  await page.locator("#dialogo-acao").getByRole("button", { name: "Remover" }).click();
  await expect(eventos).toHaveCount(1);
  await expect(blocos).toHaveCount(1);

  await page.getByRole("button", { name: "Adicionar novo evento" }).click();
  await expect(eventos).toHaveCount(2);
  await expect(blocos).toHaveCount(2);
  const novoEvento = eventos.nth(1);
  await expect(novoEvento.locator('[data-campo="modalidade"]')).toBeFocused();
  await expect(novoEvento.locator("[data-evento-resumo]")).toContainText("1 palpite");

  await novoEvento.getByRole("button", { name: "Remover" }).click();
  await expect(page.locator("#dialogo-acao")).toContainText("o evento também sai do formulário");
  await page.locator("#dialogo-acao").getByRole("button", { name: "Remover" }).click();
  await expect(eventos).toHaveCount(1);
  await expect(blocos).toHaveCount(1);
  expect(mock.estado.rpcAdminGuardarEdicao).toHaveLength(0);
});

test("pré-visualização agrupa por modalidade e filtra sem alterar o URL", async ({ page }) => {
  await abrirAdmin(page, "token-owner");
  await page.locator(".admin-item", { hasText: "Boxing Day: o City em Newcastle" })
    .getByRole("button", { name: "Editar / liquidar" }).click();

  await page.getByRole("button", { name: "Adicionar novo evento" }).click();
  const eventos = page.locator("#admin-palpites [data-evento-grupo]");
  await expect(eventos).toHaveCount(2);
  const novo = eventos.nth(1);
  await novo.locator('[data-campo="modalidade"]').selectOption("Ténis");
  await novo.locator('[data-campo="competicao"]').selectOption("ATP");
  await novo.locator('[data-campo="evento"]').fill("Alcaraz - Sinner");
  await novo.locator('[data-campo="evento"]').blur();
  await novo.locator('[data-campo="mercado"]').selectOption("Vencedor do Encontro");
  await novo.locator('[data-campo="selecao"]').fill("Jogador 1");
  await novo.locator('[data-campo="odd"]').fill("1.80");
  await novo.locator('[data-campo="tese"]').fill("Tese de ténis.");

  await page.getByRole("button", { name: "Pré-visualizar como leitor" }).click();
  const preview = page.locator("#dialogo-preview");
  await expect(preview.locator(".palpites-filtros")).toBeVisible();
  await expect(preview.locator(".modalidade")).toHaveCount(2);
  await expect(preview.locator(".modalidade-titulo")).toHaveText(["Futebol", "Ténis"]);
  await expect(preview.locator(".evento:visible")).toHaveCount(2);

  await preview.locator('[data-preview-modalidade="Ténis"]').click();
  await expect(preview.locator(".modalidade:visible")).toHaveCount(1);
  await expect(preview.locator(".modalidade:visible .modalidade-titulo")).toHaveText("Ténis");
  await expect(preview.locator(".evento:visible .palpite-evento")).toHaveText("Alcaraz – Sinner");
  await expect(preview.locator('[data-preview-modalidade="Ténis"]')).toHaveAttribute("aria-pressed", "true");
  await expect(preview.locator('[data-preview-modalidade="Ténis"]')).toBeFocused();
  expect(new URL(page.url()).searchParams.get("modalidade")).toBeNull();

  await preview.locator('[data-preview-modalidade=""]').click();
  await expect(preview.locator(".modalidade:visible")).toHaveCount(2);
  await expect(preview.locator(".evento:visible")).toHaveCount(2);
});

test("Por liquidar só lista palpites cujo evento já começou e liquida com nota", async ({ page }) => {
  const mock = mockComLiquidacao();
  await abrirAdminComMock(page, mock, "token-owner");

  await expect(page.locator(".admin-liquidar")).toBeVisible();
  await expect(page.locator("#admin-liquidar-titulo")).toContainText("Por liquidar");
  await expect(page.locator(".admin-liquidar .admin-contagem")).toHaveText("2");
  const itens = page.locator(".admin-liquidar-item");
  await expect(itens).toHaveCount(2);
  await expect(page.locator(".admin-liquidar-lista")).toContainText("Palpite 050");
  await expect(page.locator(".admin-liquidar-lista")).toContainText("Palpite 046");
  await expect(page.locator(".admin-liquidar-lista")).not.toContainText("Palpite 052");
  await expect(page.locator(".admin-liquidar-lista")).not.toContainText("Palpite 053");
  await expect(page.locator(".admin-liquidar-lista")).not.toContainText("Palpite 054");
  await expect(page.locator(".admin-liquidar-lista")).toContainText("Rubalex");

  // O filtro por autor também limita a liquidação rápida.
  await page.locator("#filtro-autor").selectOption("tipster-1");
  await expect(page.locator(".admin-liquidar-item")).toHaveCount(1);
  await expect(page.locator(".admin-liquidar-lista")).toContainText("Palpite 046");
  await expect(page.locator(".admin-liquidar-lista")).not.toContainText("Palpite 050");
  await page.locator("#filtro-autor").selectOption("todos");
  await expect(page.locator(".admin-liquidar-item")).toHaveCount(2);

  const botaoGanha050 = page.locator('[data-liquidar-tip="050"][data-liquidar-estado="ganha"]');
  await expect(page.locator('[data-liquidar-nota="050"]')).toHaveAttribute("required", "");
  await expect(botaoGanha050).toBeDisabled();
  await page.locator('[data-liquidar-nota="050"]').fill("Resultado final: 2–0. Palpite ganho.");
  await expect(botaoGanha050).toBeEnabled();
  mock.estado.atrasoLiquidar = 1000;
  await botaoGanha050.click();

  // Enquanto a RPC decorre, os botões ficam desativados.
  await expect(botaoGanha050).toBeDisabled();
  await expect(page.locator('[data-liquidar-tip="046"][data-liquidar-estado="ganha"]')).toBeDisabled();

  await expect(page.locator(".admin-msg--ok")).toContainText("Palpite 050 liquidado: Ganha.");
  expect(mock.estado.rpcAdminLiquidarPalpite).toEqual([{
    tip_id: "050", estado: "ganha", nota_estado: "Resultado final: 2–0. Palpite ganho."
  }]);
  const edicao = mock.estado.edicoes.find(function (e) { return e.numero === 13; });
  const tip = edicao.tips.find(function (t) { return t.id === "050"; });
  expect(tip).toMatchObject({ estado: "ganha", nota_estado: "Resultado final: 2–0. Palpite ganho." });
  expect(tip.liquidado_em).toBeTruthy();
  expect(mock.estado.versoes.some(function (v) {
    return v.motivo === "liquidar" && v.snapshot.tips.some(function (t) {
      return t.id === "050" && t.estado === "pendente";
    });
  })).toBe(true);
  expect(mock.estado.auditoria.some(function (a) {
    return a.acao === "palpite.atualizado" && a.entidade_id === "050";
  })).toBe(true);

  await expect(page.locator(".admin-liquidar-item")).toHaveCount(1);
  await expect(page.locator(".admin-liquidar-lista")).toContainText("Palpite 046");
  await expect(page.locator(".admin-liquidar-lista")).not.toContainText("Palpite 050");
  await expect(page.locator(".admin-item", { hasText: "Boxing Day: o City em Newcastle" })).toContainText("n.º 050 ganha");
});

test("liquidação rápida exige nota de estado antes de ativar os botões", async ({ page }) => {
  const mock = mockComLiquidacao();
  await abrirAdminComMock(page, mock, "token-owner");

  const nota = page.locator('[data-liquidar-nota="050"]');
  const botao = page.locator('[data-liquidar-tip="050"][data-liquidar-estado="ganha"]');
  await expect(page.locator(".admin-liquidar-ajuda")).toContainText("nota de estado (obrigatória)");
  await expect(botao).toBeDisabled();

  await nota.fill("   ");
  await expect(botao).toBeDisabled();

  // Mesmo forçando o clique sem nota, o cliente não chama a RPC.
  await botao.evaluate(function (b) { b.removeAttribute("disabled"); });
  await botao.click();
  await expect(page.locator(".admin-msg--erro")).toContainText("Escreve a nota de estado antes de liquidar o palpite 050.");
  await expect(page.locator('[data-liquidar-nota="050"]')).toBeFocused();
  expect(mock.estado.rpcAdminLiquidarPalpite).toEqual([]);
  await expect(page.locator(".admin-liquidar-item")).toHaveCount(2);

  await page.locator('[data-liquidar-nota="050"]').fill("Resultado final: 2–0.");
  await expect(botao).toBeEnabled();
});

test("tipster só vê e liquida palpites das suas edições na liquidação rápida", async ({ page }) => {
  const mock = mockComLiquidacao();
  await abrirAdminComMock(page, mock, "token-tipster");

  await expect(page.locator(".admin-liquidar-item")).toHaveCount(1);
  await expect(page.locator(".admin-liquidar-lista")).toContainText("Palpite 046");
  await expect(page.locator(".admin-liquidar-lista")).not.toContainText("Palpite 050");

  await page.locator('[data-liquidar-nota="046"]').fill("Resultado: 1–1.");
  await page.locator('[data-liquidar-tip="046"][data-liquidar-estado="perde"]').click();
  await expect(page.locator(".admin-msg--ok")).toContainText("Palpite 046 liquidado: Perde.");
  expect(mock.estado.rpcAdminLiquidarPalpite).toEqual([{
    tip_id: "046", estado: "perde", nota_estado: "Resultado: 1–1."
  }]);
  const tip = mock.estado.edicoes.find(function (e) { return e.numero === 12; }).tips
    .find(function (t) { return t.id === "046"; });
  expect(tip).toMatchObject({ estado: "perde", nota_estado: "Resultado: 1–1." });
  await expect(page.locator(".admin-liquidar")).toHaveCount(0);
  await expect(page.locator(".admin-item", { hasText: "Véspera de Natal em casa" })).toContainText("n.º 046 perde");
});

test("erro ao liquidar mostra a mensagem, mantém a nota e atualiza os botões", async ({ page }) => {
  const mock = mockComLiquidacao();
  await abrirAdminComMock(page, mock, "token-owner");
  mock.estado.falharLiquidar = true;

  await page.locator('[data-liquidar-nota="050"]').fill("Nota para manter");
  await page.locator('[data-liquidar-tip="050"][data-liquidar-estado="ganha"]').click();
  await expect(page.locator(".admin-msg--erro")).toContainText("Não foi possível liquidar o palpite 050: Falha simulada");
  await expect(page.locator('[data-liquidar-nota="050"]')).toHaveValue("Nota para manter");
  await expect(page.locator('[data-liquidar-tip="050"][data-liquidar-estado="ganha"]')).toBeEnabled();
  await expect(page.locator('[data-liquidar-tip="046"][data-liquidar-estado="ganha"]')).toBeDisabled();
  const tip = mock.estado.edicoes.find(function (e) { return e.numero === 13; }).tips
    .find(function (t) { return t.id === "050"; });
  expect(tip.estado).toBe("pendente");
});

test("sem a migração 14 a secção Por liquidar não aparece", async ({ page }) => {
  const mock = mockComLiquidacao();
  mock.estado.capacidades.liquidar_palpite_ativa = false;
  await abrirAdminComMock(page, mock, "token-owner");

  await expect(page.locator(".admin-liquidar")).toHaveCount(0);
  await expect(page.locator(".admin-lista .admin-item")).toHaveCount(2);
  expect(mock.estado.pedidos.some(function (p) {
    return p.metodo === "POST" && p.caminho === "/rest/v1/rpc/liquidar_palpite_ativa";
  })).toBe(true);
});
