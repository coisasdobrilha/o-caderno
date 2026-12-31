"use strict";

/*
 * Testes do gerador da cópia de emergência (data.js) a partir do conteúdo público.
 * Sem rede externa: usam respostas simuladas da API e um diretório temporário.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const {
  construirDadosPublicos,
  validarDadosEstaticos,
  avaliarRegressao,
  lerDataJs,
  serializarDados,
  verificarVersoes,
  executar
} = require("../scripts/atualizar-data.js");

const RAIZ = path.join(__dirname, "..");
const AGORA = "2026-12-30T12:00:00.000Z";

function autorBruto(id, slug, nome, extra) {
  return Object.assign({ id: id, slug: slug, nome: nome, bio: "Bio de " + nome, ativo: true }, extra || {});
}

function tipBruto(id, extra) {
  return Object.assign({
    id: id,
    edicao: 14,
    ordem: 0,
    destaque: false,
    unidades: 1,
    modalidade: "Futebol",
    competicao: "Liga",
    evento: "Casa - Fora",
    mercado: "Resultado Final",
    selecao: "Casa",
    odd_ref: 1.85,
    hora_ref: "20:00",
    risco: "médio",
    tese: "Tese do palpite.",
    estado: "pendente",
    nota_estado: "",
    liquidado_em: null,
    criado_em: "2026-12-28T10:00:00Z",
    atualizado_em: "2026-12-28T10:00:00Z"
  }, extra || {});
}

function edicaoBruta(numero, data, extra) {
  return Object.assign({
    numero: numero,
    data: data,
    hora: "19:00",
    manchete: "Manchete " + numero,
    intro: "Intro " + numero,
    nota: "Nota " + numero,
    publicado: true,
    publicado_em: "2026-12-28T19:00:00Z",
    atualizado_em: "2026-12-28T19:00:00Z",
    autor_id: "autor-ana",
    autor: autorBruto("autor-ana", "ana-silva", "Ana Silva"),
    tips: [tipBruto("05" + numero)]
  }, extra || {});
}

function respostaMock(edicoes, autores) {
  return async function (url) {
    const corpo = String(url).indexOf("/autores?") !== -1 ? autores : edicoes;
    return { ok: true, status: 200, json: async function () { return corpo; } };
  };
}

function criarDiretorioTemporario() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "caderno-fallback-"));
  for (const ficheiro of ["styles.css", "tema.js", "app.js", "admin.js", "catalogo.js", "validacao.js", "index.html", "admin.html"]) {
    fs.copyFileSync(path.join(RAIZ, ficheiro), path.join(dir, ficheiro));
  }
  // Base antiga fixa: os testes não podem depender do conteúdo real publicado.
  const base = construirDadosPublicos(
    [edicaoBruta(13, "2026-12-26")],
    [autorBruto("autor-ana", "ana-silva", "Ana Silva")],
    { agora: "2026-12-26T19:00:00.000Z" }
  ).dados;
  fs.writeFileSync(path.join(dir, "data.js"), serializarDados(base), "utf8");
  fs.writeFileSync(path.join(dir, "config.js"),
    'window.CADERNO_CONFIG = { supabaseUrl: "https://exemplo.supabase.co", supabaseAnonKey: "sb_publishable_teste" };\n',
    "utf8");
  return dir;
}

test("constrói data.js público, ordena e remove campos internos da API", () => {
  const autores = [
    autorBruto("autor-ana", "ana-silva", "Ana Silva"),
    autorBruto("autor-bruno", "bruno-costa", "Bruno Costa", { ativo: false })
  ];
  const edicoes = [
    edicaoBruta(13, "2026-12-26", { manchete: "Antiga" }),
    edicaoBruta(14, "2026-12-28", {
      manchete: "Recente",
      autor_id: "autor-bruno",
      autor: autorBruto("autor-bruno", "bruno-costa", "Bruno Costa", { ativo: false }),
      tips: [
        tipBruto("051", { ordem: 2, odd_ref: 2.1, nota_estado: "Liquidado.", evento_em: "2026-12-28T20:00:00.000Z" }),
        tipBruto("050", { ordem: 1, destaque: true, odd_ref: 1.9 })
      ]
    })
  ];

  const { dados, erros } = construirDadosPublicos(edicoes, autores, { bankrollInicial: 250, agora: AGORA });
  assert.deepEqual(erros, []);
  assert.equal(dados.bankrollInicial, 250);
  assert.equal(dados.atualizadoEm, AGORA);
  assert.deepEqual(dados.edicoes.map(function (e) { return e.numero; }), [14, 13]);
  assert.deepEqual(dados.autores.map(function (a) { return a.slug; }).sort(), ["ana-silva", "bruno-costa"]);
  assert.equal(dados.autores.find(function (a) { return a.slug === "bruno-costa"; }).ativo, false);
  assert.deepEqual(dados.edicoes[1].autor, { slug: "ana-silva", nome: "Ana Silva", bio: "Bio de Ana Silva" });
  assert.deepEqual(dados.edicoes[0].tips.map(function (t) { return t.id; }), ["050", "051"]);

  const tip = dados.edicoes[0].tips[0];
  assert.equal(tip.odd, 1.9);
  assert.equal(tip.horaRef, "20:00");
  assert.equal(tip.destaque, true);
  assert.equal(tip.notaEstado, undefined);
  for (const proibido of ["edicao", "ordem", "odd_ref", "hora_ref", "nota_estado", "liquidado_em", "criado_em", "atualizado_em"]) {
    assert.equal(Object.prototype.hasOwnProperty.call(tip, proibido), false, "campo interno exposto: " + proibido);
  }
  assert.equal(dados.edicoes[0].tips[1].notaEstado, "Liquidado.");
  assert.equal(dados.edicoes[0].tips[1].eventoEm, "2026-12-28T20:00:00.000Z");
  assert.equal(Object.prototype.hasOwnProperty.call(dados.edicoes[0].tips[1], "evento_em"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(dados.edicoes[0], "autor_id"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(dados.edicoes[0], "publicado_em"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(dados.autores[0], "id"), false);
});

test("recusa dados inválidos, vazios ou inconsistentes sem gerar dados", () => {
  assert.equal(construirDadosPublicos([], [], { agora: AGORA }).dados, null);
  assert.ok(construirDadosPublicos([], [], { agora: AGORA }).erros.length > 0);

  const semManchete = edicaoBruta(14, "2026-12-28", { manchete: "  " });
  const r1 = construirDadosPublicos([semManchete], [autorBruto("autor-ana", "ana-silva", "Ana Silva")], { agora: AGORA });
  assert.equal(r1.dados, null);
  assert.ok(r1.erros.some(function (e) { return /manchete/.test(e); }));

  const mauRisco = edicaoBruta(14, "2026-12-28", { tips: [tipBruto("050", { risco: "extremo" })] });
  const r2 = construirDadosPublicos([mauRisco], [], { agora: AGORA });
  assert.equal(r2.dados, null);
  assert.ok(r2.erros.some(function (e) { return /risco inválido/.test(e); }));

  const repetido = edicaoBruta(14, "2026-12-28", { tips: [tipBruto("050"), tipBruto("050")] });
  const r3 = construirDadosPublicos([repetido], [], { agora: AGORA });
  assert.equal(r3.dados, null);
  assert.ok(r3.erros.some(function (e) { return /repetido/.test(e); }));

  const autorInvalido = edicaoBruta(14, "2026-12-28", {
    autor: autorBruto("autor-ana", "Ana Silva!", "Ana Silva")
  });
  const r4 = construirDadosPublicos([autorInvalido], [], { agora: AGORA });
  assert.equal(r4.dados, null);
  assert.ok(r4.erros.some(function (e) { return /slug de autor inválido/.test(e); }));
});

test("deteta regressões de arquivo antes de substituir data.js", () => {
  const atual = {
    edicoes: [
      { numero: 14, data: "2026-12-28", demo: false },
      { numero: 13, data: "2026-12-26", demo: false }
    ]
  };
  const menos = { edicoes: [{ numero: 14, data: "2026-12-28", demo: false }] };
  assert.ok(avaliarRegressao(atual, menos).some(function (m) { return /menos edições/.test(m); }));

  const maisAntiga = {
    edicoes: [
      { numero: 12, data: "2026-12-20", demo: false },
      { numero: 13, data: "2026-12-26", demo: false }
    ]
  };
  assert.ok(avaliarRegressao(atual, maisAntiga).some(function (m) { return /recuou/.test(m); }));

  const maior = {
    edicoes: [
      { numero: 15, data: "2026-12-30", demo: false },
      { numero: 14, data: "2026-12-28", demo: false },
      { numero: 13, data: "2026-12-26", demo: false }
    ]
  };
  assert.deepEqual(avaliarRegressao(atual, maior), []);
  assert.ok(avaliarRegressao(atual, { edicoes: [] }).length > 0);
});

test("data.js atual passa na validação estática e deteta erros", () => {
  const dados = lerDataJs(path.join(RAIZ, "data.js"));
  assert.deepEqual(validarDadosEstaticos(dados), []);
  const invalido = JSON.parse(JSON.stringify(dados));
  invalido.edicoes[0].manchete = "";
  assert.ok(validarDadosEstaticos(invalido).some(function (e) { return /manchete/.test(e); }));
});

test("executar atualiza data.js e versões, é idempotente e recusa regressões sem --forcar", async () => {
  const dir = criarDiretorioTemporario();
  try {
    const autores = [
      autorBruto("autor-ana", "ana-silva", "Ana Silva"),
      autorBruto("autor-bruno", "bruno-costa", "Bruno Costa")
    ];
    const edicoes = [
      edicaoBruta(14, "2026-12-28", {
        manchete: "Edição nova de teste",
        autor_id: "autor-ana",
        autor: autores[0],
        tips: [tipBruto("051", { ordem: 1 }), tipBruto("052", { ordem: 2, destaque: true })]
      })
    ];
    const fetchOk = respostaMock(edicoes, autores);

    assert.equal(await executar([], { raiz: dir, fetchImpl: fetchOk, agora: AGORA }), 0);
    const dados = lerDataJs(path.join(dir, "data.js"));
    assert.equal(dados.edicoes[0].numero, 14);
    assert.equal(dados.edicoes[0].manchete, "Edição nova de teste");
    assert.equal(dados.atualizadoEm, AGORA);
    assert.deepEqual(verificarVersoes(dir), []);

    const texto1 = fs.readFileSync(path.join(dir, "data.js"), "utf8");
    assert.equal(await executar([], { raiz: dir, fetchImpl: fetchOk, agora: "2027-01-01T00:00:00.000Z" }), 0);
    assert.equal(fs.readFileSync(path.join(dir, "data.js"), "utf8"), texto1, "sem alterações não deve reescrever");

    // Mesmo com o conteúdo igual, um asset alterado tem de atualizar o ?v= no HTML.
    fs.appendFileSync(path.join(dir, "admin.js"), "\n// alteração de teste\n", "utf8");
    assert.equal(await executar([], { raiz: dir, fetchImpl: fetchOk, agora: "2027-01-01T00:00:00.000Z" }), 0);
    assert.equal(fs.readFileSync(path.join(dir, "data.js"), "utf8"), texto1, "data.js não deve ser reescrito só por mudar um asset");
    assert.deepEqual(verificarVersoes(dir), []);

    // Simula arquivo existente com duas edições e API a devolver só uma: deve recusar.
    const existente = lerDataJs(path.join(dir, "data.js"));
    existente.edicoes.push({
      numero: 13, autor: { slug: "redacao", nome: "Redação", bio: "" }, data: "2026-12-20", hora: "19:00",
      manchete: "Antiga", intro: "Intro", nota: "", demo: false,
      tips: [tipBruto("050")]
    });
    fs.writeFileSync(path.join(dir, "data.js"), serializarDados(existente), "utf8");
    const antes = fs.readFileSync(path.join(dir, "data.js"), "utf8");
    assert.equal(await executar([], { raiz: dir, fetchImpl: fetchOk, agora: AGORA }), 1);
    assert.equal(fs.readFileSync(path.join(dir, "data.js"), "utf8"), antes, "regressão não pode alterar data.js");

    // Com --forcar aceita a remoção intencional e volta a atualizar as versões.
    assert.equal(await executar(["--forcar"], { raiz: dir, fetchImpl: fetchOk, agora: AGORA }), 0);
    const depois = fs.readFileSync(path.join(dir, "data.js"), "utf8");
    assert.notEqual(depois, antes);
    assert.deepEqual(verificarVersoes(dir), []);

    // API inválida nunca toca no ficheiro.
    const antesInvalido = fs.readFileSync(path.join(dir, "data.js"), "utf8");
    assert.equal(await executar([], { raiz: dir, fetchImpl: respostaMock([], []), agora: AGORA }), 1);
    assert.equal(fs.readFileSync(path.join(dir, "data.js"), "utf8"), antesInvalido);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
