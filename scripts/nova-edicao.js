#!/usr/bin/env node
/*
 * Cria um rascunho da próxima edição real em conteudo/edicoes/.
 * Uso:
 *   node scripts/nova-edicao.js                    # data de hoje
 *   node scripts/nova-edicao.js 2026-12-28         # data escolhida
 *   node scripts/nova-edicao.js --data 2026-12-28 --palpites 3
 *
 * O rascunho fica marcado com "rascunho": true e o gerador recusa publicá-lo
 * enquanto essa linha não for apagada. Sem dependências externas.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const RAIZ = path.resolve(__dirname, "..");
const DIR_CONTEUDO = path.join(RAIZ, "conteudo");
const DIR_EDICOES = path.join(DIR_CONTEUDO, "edicoes");

function lerJSON(caminho) {
  return JSON.parse(fs.readFileSync(caminho, "utf8").replace(/^\uFEFF/, ""));
}

function lerSeExistir(caminho) {
  if (!fs.existsSync(caminho)) return null;
  try {
    return lerJSON(caminho);
  } catch (e) {
    console.error("Aviso: ignorei " + path.relative(RAIZ, caminho) + " (JSON inválido: " + e.message + ")");
    return null;
  }
}

function doisDigitos(n) {
  return String(n).padStart(2, "0");
}

function hojeLocal() {
  const d = new Date();
  return d.getFullYear() + "-" + doisDigitos(d.getMonth() + 1) + "-" + doisDigitos(d.getDate());
}

function horaLocal() {
  const d = new Date();
  return doisDigitos(d.getHours()) + ":" + doisDigitos(d.getMinutes());
}

function lerArgumentos(argv) {
  const opcoes = { data: null, numero: null, palpites: 2 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--data") opcoes.data = argv[++i];
    else if (a === "--numero") opcoes.numero = Number(argv[++i]);
    else if (a === "--palpites") opcoes.palpites = Number(argv[++i]);
    else if (!a.startsWith("--")) opcoes.data = a;
    else { console.error("Opção desconhecida: " + a); process.exit(1); }
  }
  return opcoes;
}

function main() {
  const opcoes = lerArgumentos(process.argv.slice(2));
  const data = opcoes.data || hojeLocal();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) {
    console.error("Data inválida: " + JSON.stringify(data) + " (usa AAAA-MM-DD)");
    process.exit(1);
  }
  if (!Number.isInteger(opcoes.palpites) || opcoes.palpites < 1 || opcoes.palpites > 20) {
    console.error("--palpites tem de ser um inteiro entre 1 e 20");
    process.exit(1);
  }

  const destinos = [];
  if (fs.existsSync(DIR_EDICOES)) {
    fs.readdirSync(DIR_EDICOES)
      .filter((f) => f.toLowerCase().endsWith(".json"))
      .forEach((f) => destinos.push(lerSeExistir(path.join(DIR_EDICOES, f))));
  }
  if (fs.existsSync(path.join(DIR_CONTEUDO, "demo", "edicoes.json"))) {
    const demo = lerSeExistir(path.join(DIR_CONTEUDO, "demo", "edicoes.json"));
    if (Array.isArray(demo)) destinos.push.apply(destinos, demo);
  }
  const edicoes = destinos.filter((e) => e && typeof e === "object" && !Array.isArray(e));

  const numeros = edicoes.map((e) => e.numero).filter((n) => Number.isInteger(n));
  const proximoNumero = Number.isInteger(opcoes.numero)
    ? opcoes.numero
    : (numeros.length ? Math.max.apply(null, numeros) : 0) + 1;
  if (numeros.indexOf(proximoNumero) !== -1) {
    console.error("Já existe uma edição com o n.º " + proximoNumero + ".");
    process.exit(1);
  }

  const ids = [];
  edicoes.forEach((e) => {
    if (Array.isArray(e.tips)) e.tips.forEach((t) => {
      const m = t && typeof t.id === "string" && /^\d+$/.test(t.id);
      if (m) ids.push(parseInt(t.id, 10));
    });
  });
  const largura = ids.reduce((w, n) => Math.max(w, String(n).length), 3);
  let ultimoId = ids.length ? Math.max.apply(null, ids) : 0;

  const destino = path.join(DIR_EDICOES, data + ".json");
  if (fs.existsSync(destino)) {
    console.error("Já existe " + path.relative(RAIZ, destino) + ". Apaga-o ou escolhe outra data.");
    process.exit(1);
  }

  const config = lerSeExistir(path.join(DIR_CONTEUDO, "config.json")) || {};
  const autor = config.autor && typeof config.autor === "object" && !Array.isArray(config.autor)
    ? {
        slug: String(config.autor.slug || "").trim(),
        nome: String(config.autor.nome || "").trim(),
        bio: typeof config.autor.bio === "string" ? config.autor.bio.trim() : ""
      }
    : { slug: "redacao", nome: "Redação", bio: "Ideias e contas de quem abre O Caderno." };

  const hora = horaLocal();
  const tips = [];
  for (let i = 0; i < opcoes.palpites; i++) {
    ultimoId += 1;
    const exemplo = i === 0;
    const tip = {
      id: String(ultimoId).padStart(largura, "0"),
      unidades: exemplo ? 2 : 1,
      modalidade: "Futebol",
      competicao: "Competição",
      evento: "Equipa A – Equipa B",
      mercado: "Mercado",
      selecao: "Seleção",
      odd: exemplo ? 2.0 : 1.9,
      horaRef: hora,
      risco: exemplo ? "médio" : "baixo",
      estado: "pendente",
      tese: "A tese do palpite, em duas ou três frases. Substitui este texto."
    };
    if (exemplo) tip.destaque = true;
    tips.push(tip);
  }

  const rascunho = {
    rascunho: true,
    numero: proximoNumero,
    autor: autor,
    data: data,
    hora: hora,
    manchete: "A manchete da edição de " + data + ".",
    intro: "A entrada da edição: duas ou três frases que resumem o dia e o raciocínio geral.",
    nota: "Rodapé da edição: um jogo que ficou de fora, uma regra, uma correção. Apaga esta linha se não fizer falta.",
    tips: tips
  };

  fs.mkdirSync(DIR_EDICOES, { recursive: true });
  fs.writeFileSync(destino, JSON.stringify(rascunho, null, 2) + "\n", "utf8");

  console.log("Rascunho criado: " + path.relative(RAIZ, destino));
  console.log("  Edição n.º " + proximoNumero + " · por " + (autor.nome || autor.slug) + " · " + tips.length + " palpite(s) " + tips[0].id + "–" + tips[tips.length - 1].id);
  console.log("");
  console.log("Próximos passos:");
  console.log("  1. Edita o ficheiro e substitui os textos de exemplo (manchete, intro, equipas, tese…).");
  console.log("  2. Apaga a linha \"rascunho\": true — o gerador recusa publicar rascunhos.");
  console.log("  3. Corre: node scripts/gerar-data.js");
  console.log("  4. Confirma no browser e faz commit + push.");
}

main();
