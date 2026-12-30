"use strict";

/*
 * Testes de regressão sem dependências externas (Node 22, node:test).
 * Carregam app.js num DOM mínimo simulado e confirmam que conteúdo vindo da
 * base de dados (ou da cópia estática) nunca é interpretado como HTML.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const APP_JS = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
const PAYLOAD = '<img src=x onerror="window.__pwned=1"><svg onload=alert(2)>';
const PAYLOAD_ID = '"><img src=x onerror=alert(1)>';

function hojeLisboaISO() {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Lisbon", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(new Date());
  const mapa = {};
  partes.forEach((p) => { mapa[p.type] = p.value; });
  return mapa.year + "-" + mapa.month + "-" + mapa.day;
}

function criarElemento(id) {
  const listeners = {};
  return {
    id,
    innerHTML: "",
    textContent: "",
    hidden: false,
    open: false,
    value: "",
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener(tipo, fn) {
      (listeners[tipo] = listeners[tipo] || []).push(fn);
    },
    setAttribute() {},
    getAttribute() { return null; },
    removeAttribute() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    focus() {},
    showModal() { this.open = true; },
    close() { this.open = false; }
  };
}

function montarDadosMaliciosos() {
  const autor = {
    slug: "redacao",
    nome: PAYLOAD,
    bio: PAYLOAD,
    ativo: true
  };
  return {
    bankrollInicial: 200,
    autores: [autor],
    edicoes: [{
      numero: 1,
      autor: autor,
      data: hojeLisboaISO(),
      hora: PAYLOAD,
      manchete: PAYLOAD,
      intro: PAYLOAD,
      nota: PAYLOAD,
      demo: false,
      tips: [{
        id: PAYLOAD_ID,
        destaque: true,
        unidades: 1,
        modalidade: PAYLOAD,
        competicao: PAYLOAD,
        evento: PAYLOAD,
        mercado: PAYLOAD,
        selecao: PAYLOAD,
        odd: 1.88,
        horaRef: PAYLOAD,
        risco: PAYLOAD,
        tese: PAYLOAD,
        estado: "pendente",
        notaEstado: PAYLOAD
      }]
    }]
  };
}

async function carregarApp({ hash, dados, localStorageInicial, config }) {
  const elementos = {};
  for (const id of ["conteudo", "dialogo", "dialogo-corpo", "aviso", "aviso-global", "faixa-copia", "botao-tema", "botao-conta", "nav-contador"]) {
    elementos[id] = criarElemento(id);
  }
  elementos["nav-contador"].parentElement = { setAttribute() {} };

  const armazenamento = new Map(Object.entries(localStorageInicial || {}));
  const localStorage = {
    getItem(chave) { return armazenamento.has(chave) ? armazenamento.get(chave) : null; },
    setItem(chave, valor) { armazenamento.set(chave, String(valor)); },
    removeItem(chave) { armazenamento.delete(chave); }
  };

  const sandbox = {
    console,
    document: {
      title: "",
      documentElement: {
        getAttribute() { return null; },
        setAttribute() {},
        removeAttribute() {}
      },
      getElementById(id) { return elementos[id] || null; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      createElement() { return criarElemento("criado"); },
      body: { appendChild() {}, removeChild() {} }
    },
    location: { hash: hash || "#/hoje", origin: "https://example.test", pathname: "/", search: "" },
    history: { replaceState() {} },
    localStorage,
    fetch() { return Promise.reject(new Error("offline")); },
    setTimeout,
    clearTimeout,
    scrollTo() {},
    Intl,
    URL,
    URLSearchParams,
    __CADERNO_TESTE__: {}
  };
  sandbox.window = sandbox;
  sandbox.CADERNO_CONFIG = config || {};
  sandbox.CADERNO_DATA = dados;
  sandbox.addEventListener = function () {};

  vm.createContext(sandbox);
  vm.runInContext(APP_JS, sandbox, { filename: "app.js" });
  for (let i = 0; i < 8; i += 1) await new Promise((resolve) => setImmediate(resolve));

  return { sandbox, elementos, api: sandbox.__CADERNO_TESTE__ };
}

function semHtmlAtivo(html, contexto) {
  assert.doesNotMatch(html, /<img\b/i, contexto + ": apareceu um <img> não escapado");
  assert.doesNotMatch(html, /<svg\b/i, contexto + ": apareceu um <svg> não escapado");
  assert.doesNotMatch(html, /<script\b/i, contexto + ": apareceu um <script> não escapado");
}

test("site público escapa todos os campos editoriais em todas as vistas", async () => {
  const dados = montarDadosMaliciosos();

  for (const hash of ["#/hoje", "#/arquivo", "#/autores", "#/autor/redacao"]) {
    const { elementos, api } = await carregarApp({ hash, dados });
    const html = api.estado().conteudo;
    semHtmlAtivo(html, hash);
    assert.match(html, /&lt;img/, hash + ": o conteúdo malicioso devia aparecer como texto escapado");
    assert.ok(elementos.conteudo.innerHTML.length > 0, hash + ": a vista não foi renderizada");
  }
});

test("Livro escapa campos do palpite e do autor", async () => {
  const dados = montarDadosMaliciosos();
  const apostas = JSON.stringify([{
    id: "a1",
    tipId: PAYLOAD_ID,
    odd: 1.88,
    stake: 10,
    criadoEm: "2026-12-29T10:00:00.000Z"
  }]);
  const { api } = await carregarApp({
    hash: "#/livro",
    dados,
    localStorageInicial: { "caderno.v1.apostas": apostas }
  });
  const html = api.estado().conteudo;
  semHtmlAtivo(html, "#/livro");
  assert.match(html, /&lt;img/);
});

test("diálogos do talão e do recibo escapam os campos do palpite", async () => {
  const dados = montarDadosMaliciosos();
  const { api } = await carregarApp({ hash: "#/hoje", dados });

  api.abrirTalao(PAYLOAD_ID);
  semHtmlAtivo(api.estado().dialogo, "abrirTalao");
  assert.match(api.estado().dialogo, /&lt;img/);

  api.mostrarRecibo({
    id: "a1",
    tipId: PAYLOAD_ID,
    odd: 1.88,
    stake: 10,
    criadoEm: "2026-12-29T10:00:00.000Z"
  });
  semHtmlAtivo(api.estado().dialogo, "mostrarRecibo");
  assert.match(api.estado().dialogo, /&lt;img/);
});

test("não mostra nem abre talão em edição passada ou em palpite liquidado", async () => {
  const passada = montarDadosMaliciosos();
  passada.edicoes[0].data = "2020-01-01";
  const r1 = await carregarApp({ hash: "#/hoje", dados: passada });
  const html1 = r1.api.estado().conteudo;
  assert.doesNotMatch(html1, /data-registar=/);
  assert.match(html1, /Registo encerrado/);
  r1.api.abrirTalao(PAYLOAD_ID);
  assert.equal(r1.api.estado().dialogo, "");

  const liquidada = montarDadosMaliciosos();
  liquidada.edicoes[0].tips[0].estado = "perde";
  const r2 = await carregarApp({ hash: "#/hoje", dados: liquidada });
  const html2 = r2.api.estado().conteudo;
  assert.doesNotMatch(html2, /data-registar=/);
  assert.match(html2, /selo--perde/);
  r2.api.abrirTalao(PAYLOAD_ID);
  assert.equal(r2.api.estado().dialogo, "");
});

test("resultado local antigo não mascara o estado público e é limpo", async () => {
  const dados = montarDadosMaliciosos();
  const { api, sandbox } = await carregarApp({
    hash: "#/hoje",
    dados,
    localStorageInicial: { "caderno.v1.resultados": JSON.stringify({ [PAYLOAD_ID]: "ganha" }) }
  });
  const html = api.estado().conteudo;
  assert.match(html, /data-registar=/);
  assert.doesNotMatch(html, /selo--ganha/);
  assert.equal(sandbox.localStorage.getItem("caderno.v1.resultados"), null);
});

test("cópia estática data.js (camelCase) é normalizada corretamente", async () => {
  const dados = {
    bankrollInicial: 200,
    autores: [{ slug: "redacao", nome: "Redação", bio: "Bio", ativo: true }],
    edicoes: [{
      numero: 13,
      autor: { slug: "redacao", nome: "Redação", bio: "Bio" },
      data: "2026-12-26",
      hora: "19:20",
      manchete: "Manchete de recurso",
      intro: "Intro",
      nota: "Nota",
      demo: false,
      tips: [{
        id: "050",
        destaque: true,
        unidades: 1,
        competicao: "Liga",
        evento: "Casa – Fora",
        mercado: "Resultado Final",
        selecao: "Casa",
        odd: 1.88,
        horaRef: "19:20",
        risco: "médio",
        estado: "pendente",
        tese: "Tese",
        notaEstado: "Nota de estado"
      }]
    }]
  };
  const { api } = await carregarApp({ hash: "#/hoje", dados });
  const html = api.estado().conteudo;
  assert.match(html, /1\.88/);
  assert.match(html, /às 19:20/);
  assert.match(html, /Nota de estado/);
});

test("com Supabase configurado e sem rede, mostra a faixa persistente de cópia de emergência", async () => {
  const dados = Object.assign(montarDadosMaliciosos(), { atualizadoEm: "2026-12-30T02:00:00.000Z" });
  const { elementos } = await carregarApp({
    hash: "#/hoje",
    dados,
    config: { supabaseUrl: "https://exemplo.supabase.co", supabaseAnonKey: "sb_publishable_teste" }
  });
  const faixa = elementos["faixa-copia"];
  assert.equal(faixa.hidden, false);
  assert.match(faixa.textContent, /Cópia de emergência de 30\/12\/2026/);
  assert.match(faixa.textContent, /pode estar desatualizada/);
});
