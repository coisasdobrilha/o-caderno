#!/usr/bin/env node
/*
 * Atualiza data.js a partir do conteúdo público do Supabase (chave publicável, sem segredos).
 *
 * Uso:
 *   node scripts/atualizar-data.js            atualiza data.js e os ?v= dos assets
 *   node scripts/atualizar-data.js --seco      valida e mostra o que mudava, sem escrever
 *   node scripts/atualizar-data.js --forcar    permite reduzir o arquivo ou recuar a edição mais recente
 *   node scripts/atualizar-data.js --validar-local  valida data.js e os ?v= sem aceder à rede (CI)
 *
 * Segurança: se a consulta falhar, vier vazia/inválida ou o arquivo público diminuir,
 * o script pára e deixa o data.js existente intacto. Não usa service_role nem segredos.
 */
"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const RAIZ = path.resolve(__dirname, "..");
const CAMINHO_DATA = path.join(RAIZ, "data.js");
const ESTADOS = ["pendente", "ganha", "perde", "anulada", "meia-ganha", "meia-perde"];
const RISCOS = ["baixo", "médio", "alto"];
const SLUG_AUTOR = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const RE_DATA = /^\d{4}-\d{2}-\d{2}$/;
const RE_HORA = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const RE_ID = /^[A-Za-z0-9._-]+$/;
const AUTOR_PADRAO = { slug: "redacao", nome: "Redação", bio: "Ideias e contas de quem abre O Caderno." };
const ASSETS_POR_HTML = {
  "index.html": ["styles.css", "tema.js", "config.js", "data.js", "app.js"],
  "admin.html": ["styles.css", "tema.js", "config.js", "catalogo.js", "validacao.js", "admin.js"]
};

function normalizarBase(url) {
  return String(url || "").trim().replace(/\/+$/, "").replace(/\/rest\/v1$/, "");
}

function lerConfig(caminho) {
  const alvo = caminho || path.join(RAIZ, "config.js");
  const texto = fs.readFileSync(alvo, "utf8");
  const sandbox = {};
  sandbox.window = sandbox;
  vm.runInNewContext(texto, sandbox, { filename: "config.js", timeout: 1000 });
  const cfg = sandbox.CADERNO_CONFIG || {};
  const base = normalizarBase(cfg.supabaseUrl);
  const chave = String(cfg.supabaseAnonKey || "").trim();
  if (!/^https:\/\/[^/]+$/i.test(base)) throw new Error("config.js: supabaseUrl inválido ou vazio");
  if (!chave) throw new Error("config.js: supabaseAnonKey vazio (o site está em modo estático)");
  if (/service_role|sb_secret_/i.test(chave)) throw new Error("config.js: a chave não pode ser service_role/secret");
  return { supabaseUrl: base, supabaseAnonKey: chave };
}

function lerDataJs(caminho) {
  const alvo = caminho || CAMINHO_DATA;
  if (!fs.existsSync(alvo)) return null;
  const texto = fs.readFileSync(alvo, "utf8");
  const sandbox = {};
  sandbox.window = sandbox;
  vm.runInNewContext(texto, sandbox, { filename: "data.js", timeout: 2000 });
  const dados = sandbox.CADERNO_DATA;
  if (!dados || typeof dados !== "object") throw new Error("data.js não define window.CADERNO_DATA");
  return dados;
}

function textoLimpo(v) {
  return typeof v === "string" ? v.trim() : "";
}

function validarAutor(a, ref, erros) {
  const autor = a && typeof a === "object" ? {
    slug: textoLimpo(a.slug),
    nome: textoLimpo(a.nome),
    bio: typeof a.bio === "string" ? a.bio.trim() : ""
  } : null;
  const antes = erros.length;
  if (!autor) {
    erros.push(ref + ": autor inválido");
    return null;
  }
  if (!SLUG_AUTOR.test(autor.slug) || autor.slug.length < 2 || autor.slug.length > 40) {
    erros.push(ref + ": slug de autor inválido");
  }
  if (autor.nome.length < 1 || autor.nome.length > 80) erros.push(ref + ": nome de autor inválido");
  if (autor.bio.length > 600) erros.push(ref + ": bio de autor demasiado longa");
  return erros.length === antes ? autor : null;
}

function normalizarTip(t) {
  const id = textoLimpo(t && t.id);
  const notaEstado = t && typeof t.nota_estado === "string" ? t.nota_estado.trim()
    : (t && typeof t.notaEstado === "string" ? t.notaEstado.trim() : "");
  const modalidade = textoLimpo(t && t.modalidade);
  const eventoEm = textoLimpo(t && (t.evento_em !== undefined ? t.evento_em : t.eventoEm));
  const tip = {
    id: id,
    destaque: !!(t && t.destaque),
    unidades: Number(t && t.unidades),
    modalidade: modalidade,
    competicao: textoLimpo(t && t.competicao),
    evento: textoLimpo(t && t.evento),
    mercado: textoLimpo(t && t.mercado),
    selecao: textoLimpo(t && t.selecao),
    odd: Number(t && (t.odd_ref !== undefined ? t.odd_ref : t.odd)),
    horaRef: textoLimpo(t && (t.hora_ref !== undefined ? t.hora_ref : t.horaRef)),
    risco: textoLimpo(t && t.risco),
    tese: textoLimpo(t && t.tese),
    estado: textoLimpo(t && t.estado) || "pendente"
  };
  if (notaEstado) tip.notaEstado = notaEstado;
  if (eventoEm) tip.eventoEm = eventoEm;
  return tip;
}

function validarTip(tip, ref, erros) {
  const antes = erros.length;
  if (!RE_ID.test(tip.id)) erros.push(ref + ": id inválido");
  if (!Number.isFinite(tip.unidades) || tip.unidades <= 0) erros.push(ref + ": unidades inválidas");
  if (!Number.isFinite(tip.odd) || tip.odd < 1.01) erros.push(ref + ": odd inválida");
  if (!RE_HORA.test(tip.horaRef)) erros.push(ref + ": horaRef inválida");
  if (tip.modalidade && typeof tip.modalidade !== "string") erros.push(ref + ": modalidade inválida");
  ["competicao", "evento", "mercado", "selecao", "tese"].forEach(function (campo) {
    if (!tip[campo]) erros.push(ref + ": falta " + campo);
  });
  if (RISCOS.indexOf(tip.risco) === -1) erros.push(ref + ": risco inválido");
  if (ESTADOS.indexOf(tip.estado) === -1) erros.push(ref + ": estado inválido");
  if (tip.eventoEm && !Number.isFinite(Date.parse(tip.eventoEm))) erros.push(ref + ": eventoEm inválido");
  return erros.length === antes;
}

/*
 * Constrói o objeto público de data.js a partir das respostas da API (formato PostgREST)
 * e valida tudo. Devolve { dados, erros }; se houver erros, dados é null.
 */
function construirDadosPublicos(linhasEdicoes, linhasAutores, opcoes) {
  const opts = opcoes || {};
  const erros = [];
  const agora = opts.agora || new Date().toISOString();
  const padrao = opts.autorPadrao || AUTOR_PADRAO;
  const banca = Number.isFinite(Number(opts.bankrollInicial)) && Number(opts.bankrollInicial) > 0
    ? Number(opts.bankrollInicial) : 200;

  if (!Array.isArray(linhasEdicoes)) {
    return { dados: null, erros: ["Resposta de edições inválida (não é uma lista)."] };
  }
  if (!Array.isArray(linhasAutores)) linhasAutores = [];

  const autores = [];
  const autoresPorSlug = new Map();
  const autoresPorId = new Map();

  function juntarAutor(bruto, ref) {
    const valido = validarAutor(bruto, ref, erros);
    if (!valido) return null;
    const existente = autoresPorSlug.get(valido.slug);
    if (existente) {
      if (existente.nome !== valido.nome || existente.bio !== valido.bio) {
        erros.push(ref + ": autor \"" + valido.slug + "\" tem nome/bio diferente noutro registo");
      }
      return existente;
    }
    const registo = {
      slug: valido.slug,
      nome: valido.nome,
      bio: valido.bio,
      ativo: bruto && bruto.ativo === false ? false : true
    };
    autoresPorSlug.set(registo.slug, registo);
    autores.push(registo);
    return registo;
  }

  for (const bruto of linhasAutores) {
    if (!bruto || typeof bruto !== "object") {
      erros.push("autores: registo inválido");
      continue;
    }
    const registo = juntarAutor(bruto, "autor " + (bruto.slug || bruto.id || "?"));
    if (registo && bruto.id) autoresPorId.set(String(bruto.id), registo);
  }

  const edicoes = [];
  const numeros = new Map();
  const idsTips = new Map();

  linhasEdicoes.forEach(function (e, indice) {
    const ref = "edição " + ((e && e.numero) || "#" + (indice + 1));
    if (!e || typeof e !== "object" || Array.isArray(e)) {
      erros.push(ref + ": registo inválido");
      return;
    }
    const numero = Number(e.numero);
    const data = textoLimpo(e.data);
    const hora = textoLimpo(e.hora);
    const manchete = textoLimpo(e.manchete);
    const intro = textoLimpo(e.intro);
    const nota = typeof e.nota === "string" ? e.nota.trim() : "";
    if (!Number.isInteger(numero) || numero <= 0) erros.push(ref + ": número inválido");
    if (!RE_DATA.test(data) || Number.isNaN(Date.parse(data + "T00:00:00Z"))) erros.push(ref + ": data inválida");
    if (!RE_HORA.test(hora)) erros.push(ref + ": hora inválida");
    if (!manchete) erros.push(ref + ": falta manchete");
    if (!intro) erros.push(ref + ": falta intro");
    if (numeros.has(numero)) erros.push(ref + ": número repetido");
    else numeros.set(numero, true);

    let autorBruto = Array.isArray(e.autor) ? e.autor[0] : e.autor;
    if (!autorBruto && e.autor_id && autoresPorId.has(String(e.autor_id))) {
      autorBruto = autoresPorId.get(String(e.autor_id));
    }
    if (!autorBruto && !e.autor_id) autorBruto = padrao;
    let autor = null;
    if (autorBruto) {
      autor = juntarAutor(autorBruto, ref + " > autor");
      if (autor) autor = { slug: autor.slug, nome: autor.nome, bio: autor.bio };
    } else {
      erros.push(ref + ": autor em falta");
    }

    const tipsBrutos = Array.isArray(e.tips) ? e.tips.slice() : [];
    if (!tipsBrutos.length) erros.push(ref + ": sem palpites");
    tipsBrutos.sort(function (a, b) {
      return (Number(a && a.ordem) || 0) - (Number(b && b.ordem) || 0) ||
        String(a && a.id).localeCompare(String(b && b.id));
    });
    const tips = [];
    tipsBrutos.forEach(function (t, i) {
      const tip = normalizarTip(t);
      const refTip = ref + " > palpite " + (tip.id || "#" + (i + 1));
      validarTip(tip, refTip, erros);
      if (idsTips.has(tip.id)) erros.push(refTip + ": id de palpite repetido");
      else idsTips.set(tip.id, true);
      tips.push(tip);
    });

    edicoes.push({
      numero: numero,
      autor: autor || padrao,
      data: data,
      hora: hora,
      manchete: manchete,
      intro: intro,
      nota: nota,
      demo: false,
      tips: tips
    });
  });

  if (!edicoes.length) erros.push("A consulta pública não devolveu nenhuma edição.");

  edicoes.sort(function (a, b) {
    return String(b.data).localeCompare(String(a.data)) || b.numero - a.numero;
  });
  autores.sort(function (a, b) { return a.nome.localeCompare(b.nome, "pt"); });

  if (erros.length) return { dados: null, erros: erros };

  return {
    dados: {
      bankrollInicial: banca,
      atualizadoEm: agora,
      autores: autores,
      edicoes: edicoes
    },
    erros: []
  };
}

function validarDadosEstaticos(dados) {
  const erros = [];
  if (!dados || typeof dados !== "object" || Array.isArray(dados)) {
    return ["data.js: objeto inválido"];
  }
  if (!Number.isFinite(Number(dados.bankrollInicial)) || Number(dados.bankrollInicial) <= 0) {
    erros.push("data.js: bankrollInicial inválido");
  }
  if (dados.atualizadoEm !== undefined && (typeof dados.atualizadoEm !== "string" || Number.isNaN(Date.parse(dados.atualizadoEm)))) {
    erros.push("data.js: atualizadoEm inválido");
  }
  const autores = Array.isArray(dados.autores) ? dados.autores : [];
  if (!autores.length) erros.push("data.js: sem autores");
  autores.forEach(function (a, i) {
    validarAutor(a, "data.js > autor #" + (i + 1), erros);
  });
  const edicoes = Array.isArray(dados.edicoes) ? dados.edicoes : [];
  if (!edicoes.length) erros.push("data.js: sem edições");
  const numeros = new Map();
  const idsTips = new Map();
  edicoes.forEach(function (e, i) {
    const ref = "data.js > edição " + ((e && e.numero) || "#" + (i + 1));
    if (!e || typeof e !== "object" || Array.isArray(e)) {
      erros.push(ref + ": registo inválido");
      return;
    }
    if (!Number.isInteger(Number(e.numero)) || Number(e.numero) <= 0) erros.push(ref + ": número inválido");
    if (!RE_DATA.test(String(e.data))) erros.push(ref + ": data inválida");
    if (!RE_HORA.test(String(e.hora))) erros.push(ref + ": hora inválida");
    if (!textoLimpo(e.manchete)) erros.push(ref + ": falta manchete");
    if (!textoLimpo(e.intro)) erros.push(ref + ": falta intro");
    if (numeros.has(Number(e.numero))) erros.push(ref + ": número repetido");
    else numeros.set(Number(e.numero), true);
    validarAutor(e.autor, ref + " > autor", erros);
    if (e.demo !== undefined && typeof e.demo !== "boolean") erros.push(ref + ": demo inválido");
    if (!Array.isArray(e.tips) || !e.tips.length) erros.push(ref + ": sem palpites");
    (Array.isArray(e.tips) ? e.tips : []).forEach(function (t, j) {
      const tip = normalizarTip(t);
      const refTip = ref + " > palpite " + (tip.id || "#" + (j + 1));
      validarTip(tip, refTip, erros);
      if (idsTips.has(tip.id)) erros.push(refTip + ": id de palpite repetido");
      else idsTips.set(tip.id, true);
    });
  });
  for (let i = 1; i < edicoes.length; i += 1) {
    const a = edicoes[i - 1];
    const b = edicoes[i];
    const ordem = String(b.data).localeCompare(String(a.data)) || Number(b.numero) - Number(a.numero);
    if (ordem > 0) {
      erros.push("data.js: edições fora de ordem (data desc, número desc)");
      break;
    }
  }
  return erros;
}

function edicaoMaisRecente(edicoes) {
  return edicoes.slice().sort(function (a, b) {
    return String(b.data).localeCompare(String(a.data)) || Number(b.numero) - Number(a.numero);
  })[0] || null;
}

/* Impede substituir silenciosamente o arquivo por uma versão mais pobre/antiga. */
function avaliarRegressao(atual, novo) {
  const motivos = [];
  if (!novo || !Array.isArray(novo.edicoes) || !novo.edicoes.length) {
    motivos.push("o novo conteúdo não tem edições");
    return motivos;
  }
  if (!atual || !Array.isArray(atual.edicoes) || !atual.edicoes.length) return motivos;
  const atuais = atual.edicoes.filter(function (e) { return e && e.demo !== true; });
  const novos = novo.edicoes.filter(function (e) { return e && e.demo !== true; });
  if (novos.length < atuais.length) {
    motivos.push("o novo arquivo tem menos edições (" + novos.length + " < " + atuais.length + ")");
  }
  const recenteAtual = edicaoMaisRecente(atuais);
  const recenteNovo = edicaoMaisRecente(novos);
  if (recenteAtual && recenteNovo) {
    const chave = function (e) { return String(e.data) + "|" + String(Number(e.numero)).padStart(8, "0"); };
    if (chave(recenteNovo) < chave(recenteAtual)) {
      motivos.push("a edição mais recente recuou (novo " + recenteNovo.data + " n.º " + recenteNovo.numero +
        " < atual " + recenteAtual.data + " n.º " + recenteAtual.numero + ")");
    }
  }
  return motivos;
}

function conteudoSemTimestamp(dados) {
  if (!dados) return null;
  return { bankrollInicial: dados.bankrollInicial, autores: dados.autores, edicoes: dados.edicoes };
}

function serializarDados(dados) {
  const cabecalho = [
    "/* GERADO AUTOMATICAMENTE por scripts/atualizar-data.js — não editar à mão.",
    "   Cópia estática de emergência (fallback) do conteúdo público do Supabase.",
    "   Com o Supabase configurado, o site público lê as edições da base de dados; este ficheiro só é usado se a base falhar.",
    "   Para atualizar: node scripts/atualizar-data.js */"
  ].join("\n");
  return cabecalho + "\nwindow.CADERNO_DATA = " + JSON.stringify(dados, null, 2) + ";\n";
}

function versaoAsset(raiz, nome) {
  return crypto.createHash("sha256").update(fs.readFileSync(path.join(raiz, nome))).digest("hex").slice(0, 10);
}

function verificarVersoes(raiz) {
  const erros = [];
  Object.keys(ASSETS_POR_HTML).forEach(function (htmlNome) {
    const caminho = path.join(raiz, htmlNome);
    if (!fs.existsSync(caminho)) return;
    const html = fs.readFileSync(caminho, "utf8");
    ASSETS_POR_HTML[htmlNome].forEach(function (asset) {
      const esperado = versaoAsset(raiz, asset);
      const re = new RegExp('(?:href|src)="' + asset.replace(/\./g, "\\.") + '(?:\\?v=([^"]*))?"');
      const m = html.match(re);
      if (!m) {
        erros.push(htmlNome + ": falta referência a " + asset);
      } else if (m[1] !== esperado) {
        erros.push(htmlNome + ": " + asset + " tem ?v=" + (m[1] || "(nenhum)") + " mas o hash atual é " + esperado);
      }
    });
  });
  return erros;
}

function atualizarVersoes(raiz) {
  const alterados = [];
  Object.keys(ASSETS_POR_HTML).forEach(function (htmlNome) {
    const caminho = path.join(raiz, htmlNome);
    if (!fs.existsSync(caminho)) return;
    const original = fs.readFileSync(caminho, "utf8");
    let html = original;
    ASSETS_POR_HTML[htmlNome].forEach(function (asset) {
      const re = new RegExp('((?:href|src)="' + asset.replace(/\./g, "\\.") + ')(?:\\?v=[^"]*)?(")');
      if (re.test(html)) html = html.replace(re, "$1?v=" + versaoAsset(raiz, asset) + "$2");
    });
    if (html !== original) {
      const tmp = caminho + ".tmp-" + process.pid;
      fs.writeFileSync(tmp, html, "utf8");
      fs.renameSync(tmp, caminho);
      alterados.push(htmlNome);
    }
  });
  return alterados;
}

function cabecalhosApi(config) {
  const c = { apikey: config.supabaseAnonKey, Accept: "application/json" };
  if (/^eyJ/.test(config.supabaseAnonKey)) c.Authorization = "Bearer " + config.supabaseAnonKey;
  return c;
}

async function buscarDadosPublicos(config, opcoes) {
  const opts = opcoes || {};
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  if (typeof fetchImpl !== "function") throw new Error("fetch indisponível (Node >= 18)");
  const base = normalizarBase(config.supabaseUrl) + "/rest/v1/";
  const headers = cabecalhosApi(config);
  const limiteMs = Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : 15000;

  async function buscar(url) {
    const controlador = new AbortController();
    const timer = setTimeout(function () { controlador.abort(); }, limiteMs);
    try {
      const resposta = await fetchImpl(url, { headers: headers, signal: controlador.signal });
      if (!resposta.ok) throw new Error("HTTP " + resposta.status);
      return await resposta.json();
    } finally {
      clearTimeout(timer);
    }
  }

  const query = "&publicado=eq.true&order=data.desc,numero.desc";
  const urlModerna = base + "editions?select=numero,data,hora,manchete,intro,nota,autor_id,autor:autores(id,slug,nome,bio,ativo),tips(*)" + query;
  const urlLegado = base + "editions?select=numero,data,hora,manchete,intro,nota,tips(*)" + query;
  let edicoes;
  try {
    edicoes = await buscar(urlModerna);
  } catch (erro) {
    if (!/^HTTP /.test(String((erro && erro.message) || ""))) throw erro;
    edicoes = await buscar(urlLegado);
  }
  let autores;
  try {
    autores = await buscar(base + "autores?select=id,slug,nome,bio,ativo&order=nome.asc");
  } catch (erro) {
    if (!/^HTTP /.test(String((erro && erro.message) || ""))) throw erro;
    autores = [];
  }
  return { edicoes: edicoes, autores: autores };
}

function imprimirResumo(dados) {
  const palpites = dados.edicoes.reduce(function (n, e) { return n + e.tips.length; }, 0);
  console.log("Conteúdo público: " + dados.edicoes.length + " edição(ões), " + palpites + " palpite(s), " +
    dados.autores.length + " autor(es).");
  if (dados.edicoes.length) {
    const top = dados.edicoes[0];
    console.log("Mais recente: n.º " + top.numero + " (" + top.data + ") — " + top.manchete);
  }
}

async function executar(argv, dependencias) {
  const deps = dependencias || {};
  const args = Array.isArray(argv) ? argv : process.argv.slice(2);
  const raiz = deps.raiz || RAIZ;
  const caminhoData = path.join(raiz, "data.js");
  const flags = new Set(args);
  for (const arg of args) {
    if (["--seco", "--forcar", "--validar-local", "--ajuda"].indexOf(arg) === -1) {
      throw new Error("Opção desconhecida: " + arg + " (usa --ajuda)");
    }
  }
  if (flags.has("--ajuda")) {
    console.log("Uso: node scripts/atualizar-data.js [--seco] [--forcar] | --validar-local | --ajuda");
    return 0;
  }

  if (flags.has("--validar-local")) {
    const dados = lerDataJs(caminhoData);
    const erros = validarDadosEstaticos(dados);
    erros.push.apply(erros, verificarVersoes(raiz));
    if (erros.length) {
      console.error("Falha na validação local de data.js/versões:");
      erros.forEach(function (e) { console.error("  - " + e); });
      return 1;
    }
    const palpites = dados.edicoes.reduce(function (n, e) { return n + e.tips.length; }, 0);
    console.log("data.js e versões dos assets válidos: " + dados.edicoes.length + " edição(ões), " +
      palpites + " palpite(s), " + dados.autores.length + " autor(es).");
    return 0;
  }

  const config = lerConfig(path.join(raiz, "config.js"));
  const atual = lerDataJs(caminhoData);
  const resp = await buscarDadosPublicos(config, {
    fetchImpl: deps.fetchImpl || globalThis.fetch,
    timeoutMs: deps.timeoutMs
  });
  const bancaAtual = atual && Number.isFinite(Number(atual.bankrollInicial)) && Number(atual.bankrollInicial) > 0
    ? Number(atual.bankrollInicial) : 200;
  const agora = deps.agora || new Date().toISOString();
  const resultado = construirDadosPublicos(resp.edicoes, resp.autores, {
    bankrollInicial: bancaAtual,
    agora: agora
  });
  if (resultado.erros.length) {
    console.error("A resposta pública não passou a validação; data.js NÃO foi alterado:");
    resultado.erros.forEach(function (e) { console.error("  - " + e); });
    return 1;
  }
  const novo = resultado.dados;

  const regressoes = avaliarRegressao(atual, novo);
  if (regressoes.length && !flags.has("--forcar")) {
    console.error("Substituição recusada para não empobrecer o arquivo; data.js NÃO foi alterado:");
    regressoes.forEach(function (e) { console.error("  - " + e); });
    console.error("Se a remoção for intencional, corre com --forcar.");
    return 1;
  }

  imprimirResumo(novo);
  const igual = atual && JSON.stringify(conteudoSemTimestamp(atual)) === JSON.stringify(conteudoSemTimestamp(novo));
  if (igual) {
    if (flags.has("--seco")) {
      const versoesPendentes = verificarVersoes(raiz);
      console.log(versoesPendentes.length
        ? "Modo seco: data.js já está atualizado; há versões (?v=) de assets a corrigir (nada foi escrito)."
        : "data.js já está atualizado; nada foi escrito.");
      return 0;
    }
    const versoesAlteradas = atualizarVersoes(raiz);
    if (versoesAlteradas.length) {
      console.log("data.js já está atualizado; versões (?v=) atualizadas em: " + versoesAlteradas.join(", ") + ".");
    } else {
      console.log("data.js já está atualizado; nada foi escrito.");
    }
    return 0;
  }
  if (flags.has("--seco")) {
    console.log("Modo seco: data.js e HTML seriam atualizados (nada foi escrito).");
    return 0;
  }
  if (regressoes.length) console.log("Aviso: --forcar ativo (" + regressoes.join("; ") + ").");

  const texto = serializarDados(novo);
  if (Buffer.byteLength(texto, "utf8") > 3 * 1024 * 1024) {
    console.error("data.js ficaria com mais de 3 MB; escreve só a partir de um limiar revisto.");
    return 1;
  }
  const tmp = caminhoData + ".tmp-" + process.pid;
  fs.writeFileSync(tmp, texto, "utf8");
  fs.renameSync(tmp, caminhoData);
  const htmlAlterados = atualizarVersoes(raiz);
  console.log("data.js atualizado (" + Buffer.byteLength(texto, "utf8") + " bytes, atualizadoEm=" + novo.atualizadoEm + ").");
  if (htmlAlterados.length) console.log("Versões (?v=) atualizadas em: " + htmlAlterados.join(", ") + ".");
  return 0;
}

if (require.main === module) {
  executar(process.argv.slice(2)).then(function (codigo) {
    process.exitCode = codigo;
  }, function (erro) {
    console.error("Erro: " + ((erro && erro.message) || erro));
    process.exitCode = 1;
  });
}

module.exports = {
  construirDadosPublicos,
  validarDadosEstaticos,
  avaliarRegressao,
  lerDataJs,
  serializarDados,
  buscarDadosPublicos,
  verificarVersoes,
  atualizarVersoes,
  executar,
  AUTOR_PADRAO
};
