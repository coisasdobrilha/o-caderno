#!/usr/bin/env node
/*
 * Gera data.js a partir dos ficheiros em conteudo/.
 * Uso: node scripts/gerar-data.js
 * Sem dependências externas.
 */
"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const RAIZ = path.resolve(__dirname, "..");
const DIR_CONTEUDO = path.join(RAIZ, "conteudo");
const ESTADOS = ["pendente", "ganha", "perde", "anulada", "meia-ganha", "meia-perde"];
const RISCOS = ["baixo", "médio", "alto"];
const CAMPOS_TEXTO = ["modalidade", "competicao", "evento", "mercado", "selecao", "horaRef", "tese"];
const SLUG_AUTOR = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const AUTOR_PADRAO = {
  slug: "redacao",
  nome: "Redação",
  bio: "Ideias e contas de quem abre O Caderno."
};

function normalizarAutor(a) {
  const b = a && typeof a === "object" && !Array.isArray(a) ? a : AUTOR_PADRAO;
  return {
    slug: String(b.slug || "").trim(),
    nome: String(b.nome || "").trim(),
    bio: typeof b.bio === "string" ? b.bio.trim() : ""
  };
}

function validarAutor(a, origem) {
  const erros = [];
  const exigir = (cond, msg) => { if (!cond) erros.push(origem + ": " + msg); };
  if (!a || typeof a !== "object" || Array.isArray(a)) {
    erros.push(origem + ": tem de ser um objeto com slug, nome e bio");
    return erros;
  }
  exigir(typeof a.slug === "string" && a.slug === a.slug.trim() && SLUG_AUTOR.test(a.slug) && a.slug.length >= 2 && a.slug.length <= 40,
    'slug inválido (minúsculas, números e hífens; 2 a 40 caracteres, ex.: "ana-silva")');
  exigir(typeof a.nome === "string" && a.nome.trim().length >= 1 && a.nome.trim().length <= 80,
    "nome tem de ter entre 1 e 80 caracteres");
  if (a.bio !== undefined) {
    exigir(typeof a.bio === "string" && a.bio.trim().length <= 600, "bio tem de ser texto (até 600 caracteres)");
  }
  return erros;
}

function lerJSONFicheiro(caminho) {
  // Aceita ficheiros com BOM (alguns editores no Windows acrescentam-no).
  return JSON.parse(fs.readFileSync(caminho, "utf8").replace(/^\uFEFF/, ""));
}

function lerJSON(relativo) {
  return lerJSONFicheiro(path.join(DIR_CONTEUDO, relativo));
}

function validarEdicao(ed, origem, autorPadrao) {
  const erros = [];
  const exigir = (cond, msg) => { if (!cond) erros.push(origem + ": " + msg); };
  if (!ed || typeof ed !== "object" || Array.isArray(ed)) {
    erros.push(origem + ": a edição tem de ser um objeto");
    return erros;
  }
  if (ed.rascunho === true) {
    erros.push(origem + ": ainda está marcada como rascunho — apaga a linha \"rascunho\": true quando estiver pronta a publicar");
    return erros;
  }
  erros.push.apply(erros, validarAutor(ed.autor !== undefined ? ed.autor : autorPadrao, origem + " > autor"));
  exigir(Number.isInteger(ed.numero) && ed.numero > 0, "numero tem de ser um inteiro positivo");
  exigir(typeof ed.data === "string" && /^\d{4}-\d{2}-\d{2}$/.test(ed.data), "data tem de estar no formato AAAA-MM-DD");
  exigir(typeof ed.hora === "string" && /^\d{2}:\d{2}$/.test(ed.hora), "hora tem de estar no formato HH:MM");
  exigir(typeof ed.manchete === "string" && ed.manchete.trim().length > 0, "falta a manchete");
  exigir(typeof ed.intro === "string" && ed.intro.trim().length > 0, "falta a intro");
  if (ed.nota !== undefined) exigir(typeof ed.nota === "string", "nota tem de ser texto");
  exigir(Array.isArray(ed.tips) && ed.tips.length > 0, "tips tem de ser uma lista com pelo menos um palpite");

  if (Array.isArray(ed.tips)) {
    ed.tips.forEach((t, i) => {
      const ref = origem + " > palpite " + (t && t.id ? t.id : "#" + (i + 1));
      const ex = (cond, msg) => { if (!cond) erros.push(ref + ": " + msg); };
      if (!t || typeof t !== "object" || Array.isArray(t)) {
        erros.push(ref + ": tem de ser um objeto");
        return;
      }
      ex(typeof t.id === "string" && t.id.trim().length > 0, 'falta o id (texto, ex.: "050")');
      CAMPOS_TEXTO.forEach((k) => ex(typeof t[k] === "string" && t[k].trim().length > 0, "falta " + k));
      ex(Number.isFinite(t.unidades) && t.unidades > 0, "unidades tem de ser um número positivo");
      ex(Number.isFinite(t.odd) && t.odd >= 1.01, "odd tem de ser um número igual ou superior a 1.01");
      ex(RISCOS.indexOf(t.risco) !== -1, 'risco tem de ser "baixo", "médio" ou "alto"');
      ex(ESTADOS.indexOf(t.estado) !== -1, "estado inválido: " + JSON.stringify(t.estado));
      if (t.destaque !== undefined) ex(typeof t.destaque === "boolean", "destaque tem de ser true ou false");
      if (t.notaEstado !== undefined) ex(typeof t.notaEstado === "string", "notaEstado tem de ser texto");
    });
  }
  return erros;
}

function main() {
  const erros = [];
  let config;
  try {
    config = lerJSON("config.json");
  } catch (e) {
    config = {};
    erros.push("conteudo/config.json: não foi possível ler (" + e.message + ")");
  }
  const bancaInicial = Number.isFinite(config.bancaInicial) && config.bancaInicial > 0 ? config.bancaInicial : 200;
  const incluirDemos = config.incluirDemos !== false;

  // Autor por omissão (usado nas edições que não trazem o seu próprio bloco "autor").
  let autorPadrao = AUTOR_PADRAO;
  if (config && config.autor !== undefined) {
    const problemasAutor = validarAutor(config.autor, "conteudo/config.json > autor");
    if (problemasAutor.length) erros.push.apply(erros, problemasAutor);
    else autorPadrao = normalizarAutor(config.autor);
  }

  const edicoes = [];

  if (incluirDemos) {
    try {
      const demo = lerJSON(path.join("demo", "edicoes.json"));
      if (!Array.isArray(demo)) erros.push("conteudo/demo/edicoes.json: tem de ser uma lista de edições");
      else {
        demo.forEach((ed, i) => {
          const origem = "conteudo/demo/edicoes.json [edição " + ((ed && ed.numero) || "#" + (i + 1)) + "]";
          const problemas = validarEdicao(ed, origem, autorPadrao);
          if (problemas.length) erros.push.apply(erros, problemas);
          else edicoes.push(Object.assign({}, ed, {
            demo: true,
            autor: normalizarAutor(ed.autor !== undefined ? ed.autor : autorPadrao)
          }));
        });
      }
    } catch (e) {
      erros.push("conteudo/demo/edicoes.json: não foi possível ler (" + e.message + ")");
    }
  }

  const dirReais = path.join(DIR_CONTEUDO, "edicoes");
  if (fs.existsSync(dirReais)) {
    const ficheiros = fs.readdirSync(dirReais).filter((f) => f.toLowerCase().endsWith(".json")).sort();
    ficheiros.forEach((f) => {
      let ed;
      try {
        ed = lerJSONFicheiro(path.join(dirReais, f));
      } catch (e) {
        erros.push("conteudo/edicoes/" + f + ": JSON inválido (" + e.message + ")");
        return;
      }
      const problemas = validarEdicao(ed, "conteudo/edicoes/" + f, autorPadrao);
      if (problemas.length) erros.push.apply(erros, problemas);
      else edicoes.push(Object.assign({}, ed, {
        demo: false,
        autor: normalizarAutor(ed.autor !== undefined ? ed.autor : autorPadrao)
      }));
    });
  }

  // Unicidade de números de edição e de IDs de palpites.
  const numeros = new Map();
  const ids = new Map();
  edicoes.forEach((ed) => {
    if (numeros.has(ed.numero)) erros.push("Número de edição repetido: n.º " + ed.numero + " (" + numeros.get(ed.numero) + " e " + (ed.demo ? "demo" : "real") + ")");
    else numeros.set(ed.numero, ed.demo ? "demo" : "real");
    ed.tips.forEach((t) => {
      if (ids.has(t.id)) erros.push("ID de palpite repetido: n.º " + t.id + " (edição " + ids.get(t.id) + " e edição " + ed.numero + ")");
      else ids.set(t.id, ed.numero);
    });
  });

  // Lista de autores para o diretório público (fallback). Um slug = um perfil.
  const autores = [];
  const autoresPorSlug = new Map();
  edicoes.forEach((ed) => {
    const a = ed.autor;
    const existente = autoresPorSlug.get(a.slug);
    if (!existente) {
      const copia = { slug: a.slug, nome: a.nome, bio: a.bio, ativo: true };
      autoresPorSlug.set(a.slug, copia);
      autores.push(copia);
    } else if (existente.nome !== a.nome || existente.bio !== a.bio) {
      erros.push("Autor com o slug \"" + a.slug + "\" tem nome ou bio diferentes entre edições (" +
        existente.nome + " / " + a.nome + "). Usa o mesmo perfil em todas as edições.");
    }
  });

  if (erros.length) {
    console.error("Não foi possível gerar data.js. Corrige:");
    erros.forEach((e) => console.error("  - " + e));
    process.exit(1);
  }

  edicoes.sort((a, b) => String(b.data).localeCompare(String(a.data)) || b.numero - a.numero);
  autores.sort((a, b) => a.nome.localeCompare(b.nome, "pt"));

  const dados = { bankrollInicial: bancaInicial, autores: autores, edicoes: edicoes };
  const cabecalho = [
    "/* GERADO AUTOMATICAMENTE por scripts/gerar-data.js — não editar à mão.",
    "   Cópia estática de emergência (fallback) e semente: conteudo/config.json e conteudo/edicoes/*.json",
    "   Com o Supabase configurado, o site público lê as edições da base de dados; este ficheiro só é usado se a base falhar.",
    "   Para atualizar: node scripts/gerar-data.js */"
  ].join("\n");
  fs.writeFileSync(path.join(RAIZ, "data.js"), cabecalho + "\nwindow.CADERNO_DATA = " + JSON.stringify(dados, null, 2) + ";\n", "utf8");

  // Cache busting: o GitHub Pages guarda cada ficheiro até 10 minutos. Ao mudar
  // o hash na query (?v=…) dos assets no index.html e no admin.html, cada
  // publicação passa a ser um URL novo para o browser e para o CDN.
  const versaoAsset = (nome) => crypto.createHash("sha256").update(fs.readFileSync(path.join(RAIZ, nome))).digest("hex").slice(0, 10);
  function atualizarVersoes(ficheiroHtml, nomes) {
    const caminho = path.join(RAIZ, ficheiroHtml);
    if (!fs.existsSync(caminho)) return;
    let html = fs.readFileSync(caminho, "utf8");
    nomes.forEach((nome) => {
      const re = new RegExp('((?:href|src)="' + nome.replace(/\./g, "\\.") + ')(?:\\?v=[^"]*)?(")');
      if (re.test(html)) html = html.replace(re, "$1?v=" + versaoAsset(nome) + "$2");
    });
    fs.writeFileSync(caminho, html, "utf8");
  }
  atualizarVersoes("index.html", ["styles.css", "tema.js", "config.js", "data.js", "app.js"]);
  atualizarVersoes("admin.html", ["styles.css", "tema.js", "config.js", "catalogo.js", "validacao.js", "admin.js"]);

  const reais = edicoes.filter((e) => !e.demo);
  const demos = edicoes.filter((e) => e.demo);
  const palpites = edicoes.reduce((n, e) => n + e.tips.length, 0);
  console.log("data.js gerado: " + reais.length + " edição(ões) real(is), " + demos.length + " demo, " +
    palpites + " palpites, " + autores.length + " autor(es).");
  if (reais.length === 0) console.log("Ainda não há edições reais em conteudo/edicoes/ — copia conteudo/modelo-edicao.json para começar.");
}

main();
