"use strict";

/*
 * Mock controlado da API Supabase para os testes E2E (sem rede externa).
 * Intercepta os pedidos do browser ao URL de config.js e responde em memoria.
 * Cobre os percursos usados pela app publica e pelo /admin.
 */

const fs = require("node:fs");
const path = require("node:path");
const catalogo = require("../../catalogo.js");

const RAIZ = path.resolve(__dirname, "..", "..");

function competicoesDoCatalogo() {
  const lista = [];
  catalogo.CATALOGO.forEach(function (mod) {
    if (!Array.isArray(mod.competicoes)) return;
    mod.competicoes.forEach(function (nome, i) {
      lista.push({
        id: catalogo.idCompeticao(mod.nome, nome),
        modalidade: mod.nome, nome: nome, aliases: [], ativo: true, ordem: i + 1
      });
    });
  });
  return lista;
}

function mercadosDoCatalogo() {
  const lista = [];
  catalogo.CATALOGO.forEach(function (mod) {
    if (!Array.isArray(mod.mercados)) return;
    mod.mercados.forEach(function (nome, i) {
      lista.push({
        id: catalogo.idMercado(mod.nome, nome),
        modalidade: mod.nome, nome: nome, aliases: [], ativo: true, ordem: i + 1
      });
    });
  });
  return lista;
}

function normalizarMercado(texto) {
  return String(texto == null ? "" : texto)
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/\s+/g, " ").trim();
}

function urlSupabase() {
  const texto = fs.readFileSync(path.join(RAIZ, "config.js"), "utf8");
  const m = /supabaseUrl\s*:\s*"([^"]+)"/.exec(texto);
  if (!m) throw new Error("config.js sem supabaseUrl");
  return m[1].replace(/\/+$/, "").replace(/\/rest\/v1$/, "");
}

function copia(v) {
  return JSON.parse(JSON.stringify(v));
}

function hojeLisboaISO() {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Lisbon", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(new Date());
  const mapa = {};
  partes.forEach(function (p) { mapa[p.type] = p.value; });
  return mapa.year + "-" + mapa.month + "-" + mapa.day;
}

function criarMock(opcoes) {
  opcoes = opcoes || {};
  const agora = Date.now();
  const agoraISO = new Date(agora).toISOString();
  let relogio = agora;
  function carimbo() {
    relogio = Math.max(agora, relogio + 1);
    return new Date(relogio).toISOString();
  }

  const owner = {
    id: "owner-1",
    slug: "redacao",
    nome: "Redação",
    bio: "Ideias e contas de quem abre O Caderno.",
    ativo: true,
    email: "owner@exemplo.pt",
    papel: "proprietario",
    capacidades: ["plataforma.ver", "plataforma.conteudo", "autores.papel"]
  };
  const tipster = {
    id: "tipster-1",
    slug: "rubalex",
    nome: "Rubalex",
    bio: "Apostas com método.",
    ativo: true,
    email: "tipster@exemplo.pt",
    papel: "tipster",
    capacidades: []
  };

  const estado = {
    autores: [owner, tipster],
    edicoes: [
      {
        numero: 13,
        autor_id: owner.id,
        data: hojeLisboaISO(),
        hora: "19:20",
        manchete: "Boxing Day: o City em Newcastle",
        intro: "Uma entrada para fechar o dia.",
        nota: "",
        publicado: true,
        publicado_em: "2026-12-26T19:20:00.000Z",
        atualizado_em: "2026-12-26T19:20:00.000Z",
        eliminado_em: null,
        tips: [
          {
            id: "050",
            edicao: 13,
            ordem: 0,
            destaque: true,
            unidades: 1,
            modalidade: "Futebol",
            competicao_id: "futebol-premier-league",
            competicao: "Premier League",
            evento: "Newcastle – Manchester City",
            mercado: "Resultado Final",
            selecao: "Manchester City",
            odd_ref: 1.88,
            hora_ref: "19:20",
            risco: "médio",
            tese: "O City chega em melhor forma.",
            estado: "pendente",
            nota_estado: ""
          }
        ]
      },
      {
        numero: 12,
        autor_id: tipster.id,
        data: "2026-12-24",
        hora: "18:00",
        manchete: "Véspera de Natal em casa",
        intro: "Um palpite para a noite.",
        nota: "",
        publicado: true,
        publicado_em: "2026-12-24T18:00:00.000Z",
        atualizado_em: "2026-12-24T18:00:00.000Z",
        eliminado_em: null,
        tips: [
          {
            id: "045",
            edicao: 12,
            ordem: 0,
            destaque: false,
            unidades: 1,
            modalidade: "Futebol",
            competicao_id: "futebol-liga-portugal",
            competicao: "Liga Portugal",
            evento: "Casa – Fora",
            mercado: "Ambas marcam",
            selecao: "Sim",
            odd_ref: 1.75,
            hora_ref: "18:00",
            risco: "médio",
            tese: "Tese de exemplo.",
            estado: "ganha",
            nota_estado: "Palpite ganho."
          }
        ]
      }
    ],
    definicoes: [],
    competicoes: competicoesDoCatalogo(),
    mercados: mercadosDoCatalogo(),
    leitor: {
      id: "leitor-1",
      email: "leitor@exemplo.pt",
      nome: "Leitor Teste",
      banca_inicial: 200,
      moeda: "EUR",
      fuso: "Europe/Lisbon",
      criado_em: "2026-12-20T10:00:00.000Z",
      atualizado_em: "2026-12-20T10:00:00.000Z"
    },
    bets: [],
    proximoId: 60,
    versoes: [],
    auditoria: [],
    lixeira: [],
    tokens: {
      "token-leitor": "leitor-1",
      "token-owner": owner.id,
      "token-tipster": tipster.id
    },
    utilizadores: {
      "leitor-1": { id: "leitor-1", email: "leitor@exemplo.pt" },
      "owner-1": { id: "owner-1", email: "owner@exemplo.pt" },
      "tipster-1": { id: "tipster-1", email: "tipster@exemplo.pt" }
    },
    pedidos: [],
    otpPedidos: [],
    rpcAdminGuardarEdicao: [],
    rpcAdminLiquidarPalpite: [],
    rpcImportarConteudo: [],
    falhar: !!opcoes.falhar,
    semMercados: !!opcoes.semMercados,
    falharLiquidar: false,
    atrasoLiquidar: 0,
    capacidades: Object.assign({
      multi_autor_ativo: true,
      plataforma_ativa: true,
      plataforma_conteudo_ativa: true,
      guardar_edicao_atomica_ativa: true,
      agendamento_ativo: true,
      contas_ativas: true,
      liquidar_palpite_ativa: true
    }, opcoes.capacidades || {}),
    _seq: 0
  };

  if (Array.isArray(opcoes.edicoes)) estado.edicoes = copia(opcoes.edicoes);
  if (Array.isArray(opcoes.definicoes)) estado.definicoes = copia(opcoes.definicoes);
  if (Array.isArray(opcoes.competicoes)) estado.competicoes = copia(opcoes.competicoes);
  if (Array.isArray(opcoes.mercados)) estado.mercados = copia(opcoes.mercados);
  if (Array.isArray(opcoes.autores)) estado.autores = copia(opcoes.autores);
  if (Array.isArray(opcoes.bets)) estado.bets = copia(opcoes.bets);
  if (opcoes.leitor) estado.leitor = Object.assign(estado.leitor, opcoes.leitor);

  function autorPorId(id) {
    return estado.autores.find(function (a) { return a.id === id; }) || null;
  }

  function registarMercado(modalidade, nome) {
    const mod = String(modalidade || "").trim();
    if (["Futebol", "NBA", "Hóquei no gelo", "Ténis"].indexOf(mod) === -1) return;
    const nomeLimpo = String(nome || "").trim().slice(0, 120);
    if (!nomeLimpo) return;
    const modN = normalizarMercado(mod);
    const nomeN = normalizarMercado(nomeLimpo);
    const existe = estado.mercados.some(function (m) {
      return normalizarMercado(m.modalidade) === modN && (
        normalizarMercado(m.nome) === nomeN ||
        (Array.isArray(m.aliases) && m.aliases.some(function (a) { return normalizarMercado(a) === nomeN; }))
      );
    });
    if (existe) return;
    const ordem = estado.mercados.reduce(function (mx, m) {
      return normalizarMercado(m.modalidade) === modN ? Math.max(mx, Number(m.ordem) || 0) : mx;
    }, 0) + 1;
    estado.mercados.push({
      id: "mercado-" + String(estado.mercados.length + 1),
      modalidade: mod, nome: nomeLimpo, aliases: [], ativo: true, ordem: ordem
    });
  }

  function tokenDoPedido(req) {
    const h = req.headers()["authorization"] || "";
    const m = /^Bearer\s+(.+)$/i.exec(h);
    return m ? m[1] : "";
  }

  function utilizadorDoPedido(req) {
    const token = tokenDoPedido(req);
    const id = estado.tokens[token];
    return id ? estado.utilizadores[id] || null : null;
  }

  function edicaoPublica(ed) {
    if (ed.eliminado_em) return false;
    if (!ed.publicado) return false;
    if (ed.publicado_em && Date.parse(ed.publicado_em) > Date.now()) return false;
    return true;
  }

  function palpiteRegistavel(tipId) {
    for (const ed of estado.edicoes) {
      const tip = (ed.tips || []).find(function (t) { return String(t.id) === String(tipId); });
      if (!tip) continue;
      const eventoOk = !tip.evento_em || Date.parse(tip.evento_em) > Date.now();
      return edicaoPublica(ed) && String(ed.data) >= hojeLisboaISO() &&
        tip.estado === "pendente" && eventoOk;
    }
    return false;
  }

  function palpiteVisivelPublicamente(tipId) {
    return estado.edicoes.some(function (ed) {
      return edicaoPublica(ed) && (ed.tips || []).some(function (t) {
        return String(t.id) === String(tipId);
      });
    });
  }

  function palpiteRemovivel(tipId) {
    return !palpiteVisivelPublicamente(tipId) || palpiteRegistavel(tipId);
  }

  function comRelacoes(ed) {
    const autor = autorPorId(ed.autor_id);
    return {
      numero: ed.numero,
      autor_id: ed.autor_id,
      data: ed.data,
      hora: ed.hora,
      manchete: ed.manchete,
      intro: ed.intro,
      nota: ed.nota || "",
      publicado: !!ed.publicado,
      publicado_em: ed.publicado_em || null,
      atualizado_em: ed.atualizado_em,
      eliminado_em: ed.eliminado_em || null,
      autor: autor ? copia(autor) : null,
      tips: copia(ed.tips || [])
    };
  }

  function corpoJSON(route) {
    const texto = route.request().postData();
    if (!texto) return null;
    try { return JSON.parse(texto); } catch (e) { return null; }
  }

  function cors() {
    return {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS",
      "access-control-allow-headers": "apikey,authorization,content-type,prefer,accept",
      "access-control-max-age": "600"
    };
  }

  function json(route, status, corpo) {
    return route.fulfill({
      status,
      contentType: "application/json; charset=utf-8",
      headers: cors(),
      body: corpo === undefined ? "" : JSON.stringify(corpo)
    });
  }

  function vazio(route, status) {
    return route.fulfill({ status: status || 204, headers: cors(), body: "" });
  }

  function erro(route, status, message, code) {
    return json(route, status, { message: message || "Erro", code: code || "" });
  }

  function igual(search, chave) {
    const v = search.get(chave);
    if (!v || v.indexOf("eq.") !== 0) return null;
    return v.slice(3);
  }

  async function rpc(route, nome, body, user) {
    if (Object.prototype.hasOwnProperty.call(estado.capacidades, nome)) {
      return json(route, 200, !!estado.capacidades[nome]);
    }
    if (nome === "eu_autor") {
      if (!user) return json(route, 200, null);
      const a = autorPorId(user.id);
      if (!a || !a.ativo) return json(route, 200, null);
      return json(route, 200, {
        id: a.id, slug: a.slug, nome: a.nome, bio: a.bio,
        email: a.email, papel: a.papel, capacidades: copia(a.capacidades || [])
      });
    }
    if (nome === "proximo_numero_edicao") {
      const max = estado.edicoes.reduce(function (m, e) { return Math.max(m, Number(e.numero) || 0); }, 0);
      return json(route, 200, max + 1);
    }
    if (nome === "proximo_id_palpite") {
      const id = String(estado.proximoId).padStart(3, "0");
      estado.proximoId += 1;
      return json(route, 200, id);
    }
    if (nome === "admin_listar_autores") {
      return json(route, 200, estado.autores.map(function (a) {
        return {
          id: a.id, slug: a.slug, nome: a.nome, bio: a.bio || "",
          ativo: !!a.ativo, email: a.email || "", papel: a.papel || "tipster",
          edicoes: estado.edicoes.filter(function (e) { return !e.eliminado_em && e.autor_id === a.id; }).length,
          criado_em: "2026-12-01T10:00:00.000Z"
        };
      }));
    }
    if (nome === "admin_guardar_edicao") {
      const dados = body && body.p_dados ? body.p_dados : {};
      const modo = body && body.p_modo ? body.p_modo : "guardar";
      const esperado = body ? body.p_esperado : null;
      estado.rpcAdminGuardarEdicao.push({ dados: copia(dados), modo: modo, esperado: esperado });
      const existente = estado.edicoes.find(function (e) { return Number(e.numero) === Number(dados.numero); });
      if (existente && esperado && existente.atualizado_em !== esperado) {
        return erro(route, 409, "A edição foi alterada noutra sessão. Recarrega antes de guardar.", "40001");
      }
      const publicadoEm = dados.publicado_em || null;
      const campos = {
        autor_id: dados.autor_id,
        data: dados.data,
        hora: dados.hora,
        manchete: dados.manchete,
        intro: dados.intro,
        nota: dados.nota || "",
        publicado: !!dados.publicado,
        publicado_em: publicadoEm,
        atualizado_em: carimbo(),
        eliminado_em: existente ? existente.eliminado_em || null : null,
        tips: (Array.isArray(dados.tips) ? dados.tips : []).map(function (t, i) {
          return {
            id: String(t.id), edicao: Number(dados.numero), ordem: i,
            destaque: !!t.destaque, unidades: Number(t.unidades),
            modalidade: t.modalidade || "Futebol",
            competicao_id: t.competicao_id || null,
            competicao: t.competicao, evento: t.evento,
            evento_em: t.evento_em || null,
            mercado: t.mercado,
            selecao: t.selecao, odd_ref: Number(t.odd_ref), hora_ref: t.hora_ref,
            risco: t.risco, tese: t.tese, estado: t.estado, nota_estado: t.nota_estado || ""
          };
        })
      };
      campos.tips.forEach(function (t) { registarMercado(t.modalidade, t.mercado); });
      if (existente) Object.assign(existente, campos);
      else estado.edicoes.push(Object.assign({ numero: Number(dados.numero) }, campos));
      estado.auditoria.push({
        id: estado.auditoria.length + 1, criado_em: campos.atualizado_em,
        ator_email: user ? user.email : "", acao: "edicao.guardar", entidade: "edition",
        entidade_id: String(dados.numero), dados_antes: null, dados_depois: null
      });
      return json(route, 200, { ok: true, numero: Number(dados.numero), atualizado_em: campos.atualizado_em, modo: modo });
    }
    if (nome === "admin_liquidar_palpite") {
      const b = body || {};
      const tipId = String(b.p_tip_id == null ? "" : b.p_tip_id).trim();
      const estadoNovo = String(b.p_estado == null ? "" : b.p_estado).trim().toLowerCase();
      const nota = String(b.p_nota_estado == null ? "" : b.p_nota_estado).trim();
      estado.rpcAdminLiquidarPalpite.push({ tip_id: tipId, estado: estadoNovo, nota_estado: nota });
      if (estado.falharLiquidar) return erro(route, 500, "Falha simulada", "XX000");
      const autor = user ? autorPorId(user.id) : null;
      if (!autor || !autor.ativo) {
        return erro(route, 403, "Sessão sem autor ativo.", "42501");
      }
      const estadosValidos = ["ganha", "perde", "anulada", "meia-ganha", "meia-perde"];
      if (estadosValidos.indexOf(estadoNovo) === -1) {
        return erro(route, 400, "Estado inválido. Usa ganha, perde, anulada, meia-ganha ou meia-perde.", "22023");
      }
      if (!tipId) return erro(route, 400, "Palpite inválido.", "22023");
      let ed = null;
      let tip = null;
      for (const e of estado.edicoes) {
        const t = (e.tips || []).find(function (x) { return String(x.id) === tipId; });
        if (t) { ed = e; tip = t; break; }
      }
      if (!tip) return erro(route, 404, "Palpite " + tipId + " não encontrado.", "P0002");
      if (ed.eliminado_em) {
        return erro(route, 400, "A edição n.º " + ed.numero + " está na lixeira. Restaura-a primeiro.", "22023");
      }
      const ehProprietario = autor.papel === "proprietario";
      if (!(ehProprietario || ed.autor_id === autor.id)) {
        return erro(route, 403, "Sem permissão para liquidar o palpite " + tipId + " da edição n.º " + ed.numero + ".", "42501");
      }
      if (tip.estado !== "pendente") {
        return erro(route, 400, "O palpite " + tip.id + " já está liquidado (" + tip.estado + "). Corrige-o em Editar / liquidar.", "22023");
      }
      const comecou = tip.evento_em
        ? Date.parse(tip.evento_em) <= Date.now()
        : String(ed.data) < hojeLisboaISO();
      if (!comecou) {
        return erro(route, 400, "O evento do palpite " + tip.id + " ainda não começou.", "22023");
      }
      if (!nota) {
        return erro(route, 400, "Escreve a nota de estado para liquidar o palpite " + tip.id + ".", "22023");
      }
      const antes = copia(tip);
      const edicaoAntes = {};
      Object.keys(ed).forEach(function (k) { if (k !== "tips") edicaoAntes[k] = copia(ed[k]); });
      const snapshot = { edicao: edicaoAntes, tips: copia(ed.tips || []) };
      const versao = {
        id: estado.versoes.length + 1,
        edicao_numero: ed.numero,
        motivo: "liquidar",
        criado_em: carimbo(),
        criado_por_email: user ? user.email : "",
        snapshot: snapshot,
        tips: copia(ed.tips || [])
      };
      estado.versoes.push(versao);
      tip.estado = estadoNovo;
      tip.nota_estado = nota;
      tip.liquidado_em = versao.criado_em;
      const atualizadoEm = carimbo();
      ed.atualizado_em = atualizadoEm;
      estado.auditoria.push({
        id: estado.auditoria.length + 1, criado_em: atualizadoEm,
        ator_email: user ? user.email : "", acao: "palpite.atualizado", entidade: "tip",
        entidade_id: tip.id, edicao_id: ed.numero,
        dados_antes: { estado: antes.estado, nota_estado: antes.nota_estado },
        dados_depois: { estado: tip.estado, nota_estado: tip.nota_estado }
      });
      if (estado.atrasoLiquidar > 0) {
        await new Promise(function (resolve) { setTimeout(resolve, estado.atrasoLiquidar); });
      }
      return json(route, 200, {
        tip_id: tip.id,
        edicao: ed.numero,
        estado: estadoNovo,
        nota_estado: nota,
        versao_id: versao.id,
        atualizado_em: atualizadoEm
      });
    }
    if (nome === "admin_guardar_versao") {
      estado.versoes.push({ id: estado.versoes.length + 1, numero: Number(body && body.p_numero), criado_em: carimbo() });
      return json(route, 200, null);
    }
    if (nome === "admin_exportar_conteudo") {
      return json(route, 200, {
        formato: "o-caderno-conteudo",
        versao: 1,
        exportado_em: agoraISO,
        exportado_por: user ? user.email : "",
        autores: estado.autores.map(function (a) {
          return { slug: a.slug, nome: a.nome, bio: a.bio || "", ativo: !!a.ativo };
        }),
        definicoes: estado.definicoes.map(function (d) { return { chave: d.chave, valor: d.valor }; }),
        edicoes: estado.edicoes.map(function (e) {
          const c = comRelacoes(e);
          return {
            numero: c.numero, autor_slug: autorPorId(c.autor_id) ? autorPorId(c.autor_id).slug : null,
            data: c.data, hora: c.hora, manchete: c.manchete, intro: c.intro, nota: c.nota,
            publicado: c.publicado, publicado_em: c.publicado_em, eliminado_em: c.eliminado_em,
            tips: c.tips
          };
        })
      });
    }
    if (nome === "admin_importar_conteudo") {
      estado.rpcImportarConteudo.push(copia(body));
      return json(route, 200, {
        modo: (body && body.p_modo) || "atualizar", autores: {}, definicoes: {},
        edicoes: {}, palpites: {}, versoes_guardadas: 0
      });
    }
    if (nome === "admin_painel_estado") {
      return json(route, 200, {
        autores: { ativos: estado.autores.filter(function (a) { return a.ativo; }).length, inativos: 0 },
        edicoes: {
          publicadas: estado.edicoes.filter(edicaoPublica).length,
          agendadas: 0,
          rascunhos: estado.edicoes.filter(function (e) { return !e.publicado && !e.eliminado_em; }).length,
          lixeira: estado.lixeira.length
        },
        palpites: { abertos: 1, liquidados: 1 },
        versoes: estado.versoes.length,
        auditoria_total: estado.auditoria.length,
        atividade: []
      });
    }
    if (nome === "admin_listar_lixeira") return json(route, 200, copia(estado.lixeira));
    if (nome === "admin_listar_definicoes") return json(route, 200, copia(estado.definicoes));
    if (nome === "admin_listar_auditoria") {
      return json(route, 200, { itens: copia(estado.auditoria), total: estado.auditoria.length });
    }
    if (nome === "admin_listar_versoes") return json(route, 200, copia(estado.versoes));
    if (nome === "admin_pesquisar") return json(route, 200, { edicoes: [], autores: [] });
    if (nome === "admin_guardar_definicao") return json(route, 200, null);
    if (nome === "competicoes_ativa") return json(route, 200, true);
    if (nome === "admin_guardar_competicao") {
      const autor = user ? autorPorId(user.id) : null;
      if (!autor || !(autor.papel === "proprietario" || (Array.isArray(autor.capacidades) && autor.capacidades.indexOf("plataforma.ver") !== -1))) {
        return erro(route, 403, "Sem permissão para gerir competições.", "42501");
      }
      const b = body || {};
      const modalidadesValidas = ["Futebol", "NBA", "Hóquei no gelo", "Ténis"];
      if (modalidadesValidas.indexOf(String(b.p_modalidade || "").trim()) === -1) {
        return erro(route, 400, "Escolhe uma modalidade disponível: Futebol, NBA, Hóquei no gelo ou Ténis.", "22023");
      }
      const id = b.p_id ? String(b.p_id) : "comp-" + String(estado.competicoes.length + 1);
      let c = estado.competicoes.find(function (x) { return x.id === id; });
      const campos = {
        id: id,
        modalidade: String(b.p_modalidade || "").trim(),
        nome: String(b.p_nome || "").trim(),
        aliases: Array.isArray(b.p_aliases) ? copia(b.p_aliases) : [],
        ativo: b.p_ativo !== false,
        ordem: Number(b.p_ordem) || 0
      };
      if (!campos.modalidade || !campos.nome) return erro(route, 400, "Dados inválidos.", "22023");
      if (!c) { c = campos; estado.competicoes.push(c); }
      else Object.assign(c, campos);
      return json(route, 200, copia(c));
    }
    if (nome === "mercados_ativa") return json(route, 200, true);
    if (nome === "admin_guardar_mercado") {
      const autor = user ? autorPorId(user.id) : null;
      if (!autor || !(autor.papel === "proprietario" || (Array.isArray(autor.capacidades) && autor.capacidades.indexOf("plataforma.ver") !== -1))) {
        return erro(route, 403, "Sem permissão para gerir mercados.", "42501");
      }
      const b = body || {};
      const modalidadesValidas = ["Futebol", "NBA", "Hóquei no gelo", "Ténis"];
      const modalidade = String(b.p_modalidade || "").trim();
      const nomeMercado = String(b.p_nome || "").trim();
      if (modalidadesValidas.indexOf(modalidade) === -1) {
        return erro(route, 400, "Escolhe uma modalidade disponível: Futebol, NBA, Hóquei no gelo ou Ténis.", "22023");
      }
      if (!nomeMercado || nomeMercado.length > 120) {
        return erro(route, 400, "O nome do mercado tem de ter entre 1 e 120 caracteres.", "22023");
      }
      const id = b.p_id ? String(b.p_id) : "mercado-" + String(estado.mercados.length + 1);
      const duplicado = estado.mercados.some(function (m) {
        return m.id !== id &&
          normalizarMercado(m.modalidade) === normalizarMercado(modalidade) &&
          normalizarMercado(m.nome) === normalizarMercado(nomeMercado);
      });
      if (duplicado) return erro(route, 409, "Já existe um mercado com esse nome nessa modalidade.", "23505");
      let m = estado.mercados.find(function (x) { return x.id === id; });
      const aliases = Array.isArray(b.p_aliases) ? copia(b.p_aliases) : [];
      if (m && normalizarMercado(m.nome) !== normalizarMercado(nomeMercado)) {
        const antigo = String(m.nome || "").trim();
        if (antigo && !aliases.some(function (a) { return normalizarMercado(a) === normalizarMercado(antigo); })) {
          aliases.push(antigo);
        }
      }
      const campos = {
        id: id,
        modalidade: modalidade,
        nome: nomeMercado,
        aliases: aliases,
        ativo: b.p_ativo !== false,
        ordem: Number(b.p_ordem) || 0
      };
      if (!m) { m = campos; estado.mercados.push(m); }
      else Object.assign(m, campos);
      return json(route, 200, copia(m));
    }
    if (nome === "apagar_conta") {
      if (!user) return erro(route, 401, "Sessão expirada");
      estado.bets = estado.bets.filter(function (b) { return b.user_id !== user.id; });
      return json(route, 200, null);
    }
    return erro(route, 404, "RPC não mapeada no mock: " + nome, "PGRST202");
  }

  async function tratar(route) {
    const req = route.request();
    const url = new URL(req.url());
    const metodo = req.method();
    const caminho = url.pathname;
    const user = utilizadorDoPedido(req);
    const body = ["POST", "PATCH", "PUT"].indexOf(metodo) !== -1 ? corpoJSON(route) : null;
    estado.pedidos.push({
      metodo: metodo, caminho: caminho, busca: url.search,
      corpo: req.postData() || "", utilizador: user ? user.id : null,
      prefer: req.headers()["prefer"] || ""
    });

    if (metodo === "OPTIONS") return vazio(route, 204);

    if (caminho === "/auth/v1/otp" && metodo === "POST") {
      estado.otpPedidos.push({
        email: body && body.email ? body.email : "",
        redirectTo: url.searchParams.get("redirect_to") || ""
      });
      return json(route, 200, {});
    }
    if (caminho === "/auth/v1/logout") return vazio(route, 204);
    if (caminho === "/auth/v1/token" && metodo === "POST") {
      const refresh = body && body.refresh_token ? body.refresh_token : "";
      const id = estado.tokens[refresh] || estado.tokens[tokenDoPedido(req)];
      if (!id) return erro(route, 400, "Refresh token inválido", "invalid_grant");
      const token = Object.keys(estado.tokens).find(function (t) { return estado.tokens[t] === id; }) || "token-" + id;
      return json(route, 200, {
        access_token: token, refresh_token: refresh || token, expires_in: 3600, token_type: "bearer",
        user: estado.utilizadores[id]
      });
    }
    if (caminho === "/auth/v1/user" && metodo === "GET") {
      if (!user) return erro(route, 401, "JWT inválido", "bad_jwt");
      return json(route, 200, user);
    }

    if (caminho.indexOf("/rest/v1/rpc/") === 0 && metodo === "POST") {
      return rpc(route, caminho.slice("/rest/v1/rpc/".length), body, user);
    }

    if (caminho === "/rest/v1/editions" && metodo === "GET") {
      const publico = url.searchParams.get("publicado") === "eq.true";
      const autorFiltro = igual(url.searchParams, "autor_id");
      const incluirEliminadas = url.searchParams.get("eliminado_em") === "is.null";
      let lista = estado.edicoes.filter(function (e) {
        if (publico && !edicaoPublica(e)) return false;
        if (incluirEliminadas && e.eliminado_em) return false;
        if (autorFiltro && e.autor_id !== autorFiltro) return false;
        return true;
      });
      lista = lista.slice().sort(function (a, b) {
        return String(b.data).localeCompare(String(a.data)) || Number(b.numero) - Number(a.numero);
      });
      return json(route, 200, lista.map(comRelacoes));
    }
    if (caminho === "/rest/v1/editions" && metodo === "PATCH") {
      const numero = igual(url.searchParams, "numero");
      const ed = estado.edicoes.find(function (e) { return String(e.numero) === String(numero); });
      if (!ed) return json(route, 200, []);
      Object.assign(ed, body || {}, { atualizado_em: carimbo() });
      return json(route, 200, [comRelacoes(ed)]);
    }
    if (caminho === "/rest/v1/editions" && metodo === "POST") {
      const nova = Object.assign({
        numero: (body && body.numero) || 1,
        autor_id: body && body.autor_id, data: body && body.data, hora: body && body.hora,
        manchete: body && body.manchete, intro: body && body.intro, nota: (body && body.nota) || "",
        publicado: !!(body && body.publicado), publicado_em: (body && body.publicado_em) || null,
        atualizado_em: carimbo(), eliminado_em: null, tips: []
      });
      estado.edicoes.push(nova);
      return json(route, 201, [comRelacoes(nova)]);
    }
    if (caminho === "/rest/v1/tips" && (metodo === "POST" || metodo === "PATCH" || metodo === "DELETE")) {
      return json(route, 200, []);
    }
    if (caminho === "/rest/v1/competicoes" && metodo === "GET") {
      const lista = estado.competicoes.slice().sort(function (a, b) {
        return String(a.modalidade).localeCompare(String(b.modalidade)) ||
          Number(a.ordem) - Number(b.ordem) ||
          String(a.nome).localeCompare(String(b.nome));
      });
      return json(route, 200, copia(lista));
    }
    if (caminho === "/rest/v1/mercados" && metodo === "GET") {
      if (estado.semMercados) return erro(route, 404, 'relation "public.mercados" does not exist', "42P01");
      const lista = estado.mercados.slice().sort(function (a, b) {
        return String(a.modalidade).localeCompare(String(b.modalidade)) ||
          Number(a.ordem) - Number(b.ordem) ||
          String(a.nome).localeCompare(String(b.nome));
      });
      return json(route, 200, copia(lista));
    }
    if (caminho === "/rest/v1/autores" && metodo === "GET") {
      return json(route, 200, estado.autores.filter(function (a) { return a.ativo !== false; }).map(function (a) {
        return { slug: a.slug, nome: a.nome, bio: a.bio || "", ativo: a.ativo !== false };
      }));
    }
    if (caminho === "/rest/v1/definicoes" && metodo === "GET") {
      return json(route, 200, estado.definicoes.filter(function (d) { return d.publico !== false; }).map(function (d) {
        return { chave: d.chave, valor: copia(d.valor) };
      }));
    }
    if (caminho === "/rest/v1/profiles" && metodo === "GET") {
      if (!user) return erro(route, 401, "JWT inválido", "bad_jwt");
      const id = igual(url.searchParams, "id");
      if (user.id !== estado.leitor.id || (id && id !== estado.leitor.id)) return json(route, 200, []);
      return json(route, 200, [copia(estado.leitor)]);
    }
    if (caminho === "/rest/v1/profiles" && metodo === "PATCH") {
      if (!user) return erro(route, 401, "JWT inválido", "bad_jwt");
      const id = igual(url.searchParams, "id");
      if (id !== estado.leitor.id || user.id !== estado.leitor.id) return json(route, 200, []);
      Object.assign(estado.leitor, body || {}, { atualizado_em: carimbo() });
      return json(route, 200, [copia(estado.leitor)]);
    }
    if (caminho === "/rest/v1/bets" && metodo === "GET") {
      if (!user) return erro(route, 401, "JWT inválido", "bad_jwt");
      const lista = estado.bets.filter(function (b) { return b.user_id === user.id; })
        .slice().sort(function (a, b) { return String(a.criado_em).localeCompare(String(b.criado_em)); });
      return json(route, 200, copia(lista));
    }
    if (caminho === "/rest/v1/bets" && metodo === "PATCH") {
      if (!user) return erro(route, 401, "JWT inválido", "bad_jwt");
      const id = igual(url.searchParams, "id");
      const row = estado.bets.find(function (b) { return b.id === id && b.user_id === user.id; });
      if (!row) return json(route, 200, []);
      if (!palpiteRegistavel(row.tip_id)) {
        return erro(route, 403, 'new row violates row-level security policy for table "bets"', "42501");
      }
      const odd = Number(body && body.odd);
      const valor = Number(body && body.valor);
      if (!(odd >= 1.01 && odd <= 1000) || !(valor > 0)) {
        return erro(route, 400, 'new row for relation "bets" violates check constraint', "23514");
      }
      row.odd = odd;
      row.valor = valor;
      return json(route, 200, [copia(row)]);
    }
    if (caminho === "/rest/v1/bets" && metodo === "POST") {
      if (!user) return erro(route, 401, "JWT inválido", "bad_jwt");
      const tipId = String(body && body.tip_id);
      if (!palpiteRegistavel(tipId)) {
        return erro(route, 403, 'new row violates row-level security policy for table "bets"', "42501");
      }
      estado._seq += 1;
      const row = {
        id: "bet-" + estado._seq,
        user_id: user.id,
        tip_id: String(body && body.tip_id),
        odd: Number(body && body.odd),
        valor: Number(body && body.valor),
        criado_em: (body && body.criado_em) || carimbo()
      };
      estado.bets.push(row);
      return json(route, 201, [copia(row)]);
    }
    if (caminho === "/rest/v1/bets" && metodo === "DELETE") {
      if (!user) return erro(route, 401, "JWT inválido", "bad_jwt");
      const id = igual(url.searchParams, "id");
      const row = estado.bets.find(function (b) { return b.id === id && b.user_id === user.id; });
      const prefer = req.headers()["prefer"] || "";
      let apagadas = [];
      if (row && palpiteRemovivel(row.tip_id)) {
        estado.bets = estado.bets.filter(function (b) { return b !== row; });
        apagadas = [copia(row)];
      }
      if (/return=representation/i.test(prefer)) return json(route, 200, apagadas);
      return vazio(route, 204);
    }
    return erro(route, 404, "Pedido não mapeado no mock: " + metodo + " " + caminho, "PGRST404");
  }

  return {
    estado,
    instalar: async function (contexto) {
      await contexto.route(function (url) {
        return url.origin === new URL(urlSupabase()).origin;
      }, async function (route) {
        if (estado.falhar) {
          await route.abort("failed");
          return;
        }
        await tratar(route);
      });
    }
  };
}

module.exports = { criarMock, urlSupabase };
