/* O Caderno — aplicação (sem dependências, sem build) */
(function () {
  "use strict";

  var DADOS = null;
  var CONFIG = window.CADERNO_CONFIG || {};
  var API = String(CONFIG.supabaseUrl || "").trim().replace(/\/+$/, "").replace(/\/rest\/v1$/, "");
  var KEY = String(CONFIG.supabaseAnonKey || "").trim();
  var CHAVES = {
    apostas: "caderno.v1.apostas",
    tema: "caderno.v1.tema",
    banca: "caderno.v1.banca",
    sessaoLeitor: "caderno.v1.leitor.sessao"
  };
  var CHAVE_MIGRACAO = "caderno.v1.leitor.migracao.";
  var CHAVE_RESULTADOS_ANTIGA = "caderno.v1.resultados";

  var el = {
    conteudo: document.getElementById("conteudo"),
    dialogo: document.getElementById("dialogo"),
    dialogoCorpo: document.getElementById("dialogo-corpo"),
    aviso: document.getElementById("aviso"),
    avisoGlobal: document.getElementById("aviso-global"),
    faixaCopia: document.getElementById("faixa-copia"),
    botaoTema: document.getElementById("botao-tema"),
    botaoConta: document.getElementById("botao-conta"),
    contador: document.getElementById("nav-contador")
  };

  /* Conta de leitor (opcional): sessão, perfil e Livro sincronizado.
     Sem conta, o Livro continua a viver apenas no localStorage deste navegador. */
  var leitor = {
    sessao: null,
    perfil: null,
    apostas: [],
    email: "",
    disponivel: null,       // true / false (migração em falta) / null (sem rede)
    carregando: false,
    erroRede: false,
    mensagem: null,
    migracaoIgnorada: false
  };
  var envioTalao = false;
  var envioLink = false;
  var migracaoEmCurso = false;
  var contaOperacao = false;
  var refrescarLeitorEmCurso = null;
  var palpiteAlvoAtual = "";
  var temporizadorDestaque = null;

  /* Definições do site (aviso global e manutenção), lidas da tabela definicoes.
     Se a tabela ainda não existir ou a leitura falhar, ficam os valores por omissão. */
  var DEFINICOES = {
    aviso_global: { ativo: false, texto: "", nivel: "info" },
    manutencao: { ativa: false, titulo: "Voltamos já.", texto: "O Caderno está em manutenção. As edições voltam a estar disponíveis em breve." }
  };

  function escaparHtml(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  var dialogoAcao = null;

  function fecharDialogoAcao(resultado) {
    var d = dialogoAcao;
    if (!d) return;
    dialogoAcao = null;
    if (d._resolver) { var r = d._resolver; d._resolver = null; r(resultado); }
    try { if (d.open) d.close(); } catch (e) {}
    if (d.parentNode) d.parentNode.removeChild(d);
  }

  function abrirDialogoAcao(opcoes) {
    return new Promise(function (resolve) {
      if (dialogoAcao) fecharDialogoAcao(null);
      var dialog = document.createElement("dialog");
      dialog.id = "dialogo-acao";
      dialog.className = "dialogo dialogo-acao";
      dialog.setAttribute("aria-labelledby", "dlg-acao-titulo");
      var texto = escaparHtml(opcoes.mensagem || "").replace(/\n/g, "<br>");
      var campo = opcoes.campo
        ? '<div class="campo"><label for="dlg-acao-campo">' + escaparHtml(opcoes.campoRotulo || "Confirmação") + '</label>' +
          '<input id="dlg-acao-campo" type="text" autocomplete="off" spellcheck="false" value="' + escaparHtml(opcoes.valorInicial || "") + '" placeholder="' + escaparHtml(opcoes.placeholder || "") + '"></div>'
        : "";
      dialog.innerHTML = '<div class="dialogo-corpo">' +
        '<div class="dialogo-topo"><span class="kicker kicker--acento">O Caderno</span>' +
        '<button class="dialogo-fechar" type="button" data-acao-cancelar>Fechar</button></div>' +
        '<h2 id="dlg-acao-titulo" tabindex="-1">' + escaparHtml(opcoes.titulo || "Confirmar") + '</h2>' +
        '<p class="dialogo-sub">' + texto + '</p>' +
        campo +
        '<div class="dialogo-acoes">' +
          '<button class="botao botao--texto" type="button" data-acao-cancelar>Cancelar</button>' +
          '<button class="botao ' + (opcoes.perigo ? "botao--perigo" : "botao--acento") + '" type="button" data-acao-confirmar>' + escaparHtml(opcoes.confirmar || "Confirmar") + '</button>' +
        '</div></div>';
      dialog._resolver = resolve;
      dialog.addEventListener("click", function (ev) {
        if (ev.target === dialog || (ev.target.closest && ev.target.closest("[data-acao-cancelar]"))) {
          fecharDialogoAcao(opcoes.campo ? null : false);
        } else if (ev.target.closest && ev.target.closest("[data-acao-confirmar]")) {
          var valor = opcoes.campo ? String((dialog.querySelector("#dlg-acao-campo") || {}).value || "").trim() : true;
          fecharDialogoAcao(valor);
        }
      });
      dialog.addEventListener("cancel", function (ev) {
        ev.preventDefault();
        fecharDialogoAcao(opcoes.campo ? null : false);
      });
      document.body.appendChild(dialog);
      dialogoAcao = dialog;
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
      var inp = dialog.querySelector("#dlg-acao-campo");
      if (inp) { inp.focus(); inp.select(); }
      else { var btn = dialog.querySelector("[data-acao-confirmar]"); if (btn) btn.focus(); }
    });
  }

  function confirmar(mensagem, opcoes) {
    opcoes = opcoes || {};
    return abrirDialogoAcao({
      titulo: opcoes.titulo || "Confirmar",
      mensagem: mensagem,
      confirmar: opcoes.confirmar || "Confirmar",
      perigo: !!opcoes.perigo
    });
  }

  function pedirTexto(opcoes) {
    return abrirDialogoAcao({
      titulo: opcoes.titulo || "Confirmar",
      mensagem: opcoes.mensagem || "",
      campo: true,
      campoRotulo: opcoes.campoRotulo || "Confirmação",
      valorInicial: opcoes.valorInicial || "",
      placeholder: opcoes.placeholder || "",
      confirmar: opcoes.confirmar || "Confirmar",
      perigo: !!opcoes.perigo
    });
  }

  function normalizarDefinicoes(linhas) {
    var defs = {
      aviso_global: { ativo: false, texto: "", nivel: "info" },
      manutencao: { ativa: false, titulo: "Voltamos já.", texto: "O Caderno está em manutenção. As edições voltam a estar disponíveis em breve." }
    };
    (Array.isArray(linhas) ? linhas : []).forEach(function (linha) {
      if (!linha || typeof linha !== "object") return;
      var valor = linha.valor;
      if (valor === null || typeof valor !== "object" || Array.isArray(valor)) return;
      if (linha.chave === "aviso_global") {
        var textoAviso = typeof valor.texto === "string" ? valor.texto.trim() : "";
        defs.aviso_global = {
          ativo: valor.ativo === true && textoAviso !== "",
          texto: textoAviso,
          nivel: valor.nivel === "destaque" ? "destaque" : "info"
        };
      } else if (linha.chave === "manutencao") {
        var titulo = typeof valor.titulo === "string" && valor.titulo.trim() ? valor.titulo.trim() : defs.manutencao.titulo;
        var texto = typeof valor.texto === "string" && valor.texto.trim() ? valor.texto.trim() : defs.manutencao.texto;
        defs.manutencao = { ativa: valor.ativa === true, titulo: titulo, texto: texto };
      }
    });
    return defs;
  }

  var ESTADOS = {
    pendente: { selo: "Em aberto", classe: "pendente", rotulo: "em aberto" },
    ganha: { selo: "Ganha", classe: "ganha", rotulo: "ganha" },
    perde: { selo: "Perde", classe: "perde", rotulo: "perde" },
    anulada: { selo: "Anulada", classe: "anulada", rotulo: "anulada" },
    "meia-ganha": { selo: "Meia-ganha", classe: "meia-ganha", rotulo: "meia-ganha" },
    "meia-perde": { selo: "Meia-perde", classe: "meia-perde", rotulo: "meia-perde" }
  };

  var BLOCOS = "▁▂▃▄▅▆▇█";

  /* ---------- Armazenamento local (com memória de recurso) ---------- */

  var memoria = {};
  function ler(chave) {
    try { return window.localStorage.getItem(chave); } catch (e) { return memoria[chave] || null; }
  }
  function gravar(chave, valor) {
    memoria[chave] = String(valor);
    try { window.localStorage.setItem(chave, String(valor)); } catch (e) { /* sem persistência */ }
  }

  /* ---------- Índices e estado ---------- */

  var todasTips = new Map();
  var apostas = [];
  var bancaInicial = 200;
  var filtroLivro = "todas";
  var talao = null;
  var pronta = false;

  function carregarApostas() {
    try {
      var bruto = JSON.parse(ler(CHAVES.apostas) || "[]");
      if (!Array.isArray(bruto)) return [];
      return bruto.filter(function (a) {
        return a && typeof a.id === "string" && todasTips.has(a.tipId) &&
          Number.isFinite(a.odd) && Number.isFinite(a.stake) && a.odd > 1 && a.stake > 0;
      }).map(function (a) {
        return { id: a.id, tipId: a.tipId, odd: a.odd, stake: a.stake, criadoEm: a.criadoEm || new Date().toISOString() };
      });
    } catch (e) { return []; }
  }
  function guardarApostas() {
    if (leitorAtivo()) return; // com conta, os talões vivem na base de dados
    gravar(CHAVES.apostas, JSON.stringify(apostas));
  }

  function carregarBanca() {
    var n = parseFloat(ler(CHAVES.banca));
    if (Number.isFinite(n) && n > 0) return n;
    return DADOS && Number.isFinite(DADOS.bankrollInicial) && DADOS.bankrollInicial > 0 ? DADOS.bankrollInicial : 200;
  }

  function limparResultadosAntigos() {
    try { window.localStorage.removeItem(CHAVE_RESULTADOS_ANTIGA); } catch (e) {}
  }

  function estadoTip(tip) {
    return (tip && tip.estado) || "pendente";
  }

  /* O registo de talões fecha quando o palpite é liquidado e a partir do dia
     seguinte à data da edição (jogo já realizado, hora de Lisboa). */
  function hojeLisboaISO() {
    try {
      var partes = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Europe/Lisbon", year: "numeric", month: "2-digit", day: "2-digit"
      }).formatToParts(new Date());
      var mapa = {};
      partes.forEach(function (p) { mapa[p.type] = p.value; });
      if (mapa.year && mapa.month && mapa.day) return mapa.year + "-" + mapa.month + "-" + mapa.day;
    } catch (e) {}
    var d = new Date();
    return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
  }

  function edicaoAceitaRegistos(ed) {
    if (!ed || !ed.data) return false;
    var data = String(ed.data).slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(data) && data >= hojeLisboaISO();
  }

  function eventoComecou(tip) {
    if (!tip || !tip.eventoEm) return false;
    var t = Date.parse(tip.eventoEm);
    return Number.isFinite(t) && Date.now() >= t;
  }

  function horaInicioEvento(tip) {
    if (!tip || !tip.eventoEm) return "";
    var d = new Date(tip.eventoEm);
    if (isNaN(d.getTime())) return "";
    return fmtHoraEvento.format(d);
  }

  function inicioEventoTexto(tip) {
    if (!tip || !tip.eventoEm) return "";
    var d = new Date(tip.eventoEm);
    if (isNaN(d.getTime())) return "";
    return fmtDiaMesEvento.format(d) + " às " + fmtHoraEvento.format(d);
  }

  function registoAberto(tip, ed) {
    return !!tip && estadoTip(tip) === "pendente" && edicaoAceitaRegistos(ed) && !eventoComecou(tip);
  }

  /* ---------- Conteúdo: Supabase em tempo real, com data.js como cópia de recurso ---------- */

  var AUTOR_FALLBACK = { slug: "redacao", nome: "Redação", bio: "Ideias e contas de quem abre O Caderno." };

  function normalizarAutor(a) {
    if (!a || typeof a !== "object") return null;
    var slug = String(a.slug || "").trim();
    var nome = String(a.nome || "").trim();
    if (!slug || !nome) return null;
    var autor = { slug: slug, nome: nome, bio: typeof a.bio === "string" ? a.bio : "" };
    if (a.ativo === false) autor.ativo = false;
    else if (a.ativo === true) autor.ativo = true;
    return autor;
  }

  function autorDeEdicao(ed) {
    return (ed && ed.autor) || AUTOR_FALLBACK;
  }

  function hrefAutor(slug) {
    return "#/autor/" + encodeURIComponent(String(slug || ""));
  }

  function ordenarAutores(autores) {
    return autores.sort(function (a, b) { return a.nome.localeCompare(b.nome, "pt"); });
  }

  function derivarAutores(edicoes) {
    var vistos = {};
    var autores = [];
    (edicoes || []).forEach(function (ed) {
      var a = autorDeEdicao(ed);
      if (vistos[a.slug]) return;
      vistos[a.slug] = true;
      autores.push({ slug: a.slug, nome: a.nome, bio: a.bio || "", ativo: a.ativo === false ? false : true });
    });
    return ordenarAutores(autores);
  }

  function normalizarAutores(linhas) {
    var vistos = {};
    var autores = [];
    (Array.isArray(linhas) ? linhas : []).forEach(function (a) {
      var autor = normalizarAutor(a);
      if (!autor || vistos[autor.slug]) return;
      vistos[autor.slug] = true;
      if (autor.ativo === undefined) autor.ativo = true;
      autores.push(autor);
    });
    return ordenarAutores(autores);
  }

  function normalizarDados(linhas, autoresLinhas, bankroll) {
    var edicoes = (Array.isArray(linhas) ? linhas : []).map(function (e) {
      var infoAutor = Array.isArray(e.autor) ? e.autor[0] : e.autor;
      var autorEdicao = normalizarAutor(infoAutor) || AUTOR_FALLBACK;
      var tips = (Array.isArray(e.tips) ? e.tips : []).slice().sort(function (a, b) {
        return (Number(a.ordem) || 0) - (Number(b.ordem) || 0) || String(a.id).localeCompare(String(b.id));
      }).map(function (t) {
        var tip = {
          id: String(t.id),
          destaque: !!t.destaque,
          unidades: Number(t.unidades),
          modalidade: t.modalidade || "",
          competicao: t.competicao,
          evento: t.evento,
          eventoEm: String(t.evento_em !== undefined ? (t.evento_em || "") : (t.eventoEm || "")).trim(),
          mercado: t.mercado,
          selecao: t.selecao,
          // A API devolve snake_case (odd_ref/hora_ref/nota_estado); a cópia estática
          // data.js usa camelCase (odd/horaRef/notaEstado). Aceitam-se as duas formas.
          odd: Number(t.odd_ref !== undefined ? t.odd_ref : t.odd),
          horaRef: t.hora_ref !== undefined ? (t.hora_ref || "") : (t.horaRef || ""),
          risco: t.risco,
          tese: t.tese,
          estado: t.estado || "pendente"
        };
        var notaEstado = t.nota_estado !== undefined ? t.nota_estado : t.notaEstado;
        if (notaEstado) tip.notaEstado = notaEstado;
        return tip;
      });
      return {
        numero: Number(e.numero), data: String(e.data), hora: e.hora || "",
        manchete: e.manchete, intro: e.intro, nota: e.nota || "", demo: false,
        autor: autorEdicao, tips: tips
      };
    }).filter(function (e) { return Number.isFinite(e.numero) && e.tips.length > 0; });

    edicoes.sort(function (a, b) { return String(b.data).localeCompare(String(a.data)) || b.numero - a.numero; });

    var autores = normalizarAutores(autoresLinhas);
    if (!autores.length) autores = derivarAutores(edicoes);
    var conhecidos = {};
    autores.forEach(function (a) { conhecidos[a.slug] = true; });
    edicoes.forEach(function (ed) {
      var a = ed.autor;
      if (conhecidos[a.slug]) return;
      conhecidos[a.slug] = true;
      autores.push({ slug: a.slug, nome: a.nome, bio: a.bio || "", ativo: a.ativo === false ? false : true });
    });
    ordenarAutores(autores);

    var valorBanca = bankroll !== undefined ? bankroll : (window.CADERNO_DATA && window.CADERNO_DATA.bankrollInicial);
    var banca = Number(valorBanca);
    return {
      bankrollInicial: Number.isFinite(banca) && banca > 0 ? banca : 200,
      autores: autores,
      edicoes: edicoes
    };
  }

  function carregarRemoto() {
    if (!CONFIG.supabaseUrl || !CONFIG.supabaseAnonKey || typeof window.fetch !== "function") {
      return Promise.reject(new Error("Supabase não configurado"));
    }
    var base = String(CONFIG.supabaseUrl).trim().replace(/\/+$/, "").replace(/\/rest\/v1$/, "") + "/rest/v1/";
    var query = "&publicado=eq.true&order=data.desc,numero.desc";
    var urlComAutor = base + "editions?select=numero,data,hora,manchete,intro,nota,autor_id,autor:autores(id,slug,nome,bio,ativo),tips(*)" + query;
    var urlLegado = base + "editions?select=numero,data,hora,manchete,intro,nota,tips(*)" + query;
    var urlAutores = base + "autores?select=slug,nome,bio,ativo&order=nome.asc";
    var urlDefinicoes = base + "definicoes?select=chave,valor&publico=eq.true";
    var cabecalhos = { apikey: String(CONFIG.supabaseAnonKey).trim(), Accept: "application/json" };
    if (cabecalhos.apikey.indexOf("eyJ") === 0) cabecalhos.Authorization = "Bearer " + cabecalhos.apikey;
    var controlador = typeof window.AbortController === "function" ? new window.AbortController() : null;
    var limite = window.setTimeout(function () { if (controlador) controlador.abort(); }, 6000);

    function buscar(url) {
      return window.fetch(url, {
        headers: cabecalhos,
        cache: "no-store",
        signal: controlador ? controlador.signal : undefined
      }).then(function (resposta) {
        if (!resposta.ok) throw new Error("HTTP " + resposta.status);
        return resposta.json();
      });
    }

    // A consulta com autor falha (400) enquanto a migração de autores não estiver
    // aplicada; nesse caso tenta a consulta antiga, sem byline na base de dados.
    var pedidoEdicoes = buscar(urlComAutor).catch(function () { return buscar(urlLegado); });
    var pedidoAutores = buscar(urlAutores).catch(function () { return []; });
    // As definições são independentes: se a migração da Plataforma ainda não estiver
    // aplicada (ou a leitura falhar), o site continua com os valores por omissão.
    var pedidoDefinicoes = buscar(urlDefinicoes).catch(function () { return []; });

    return Promise.all([pedidoEdicoes, pedidoAutores, pedidoDefinicoes]).then(function (res) {
      window.clearTimeout(limite);
      if (!Array.isArray(res[0])) throw new Error("Resposta inválida");
      return {
        dados: normalizarDados(res[0], Array.isArray(res[1]) ? res[1] : []),
        definicoes: normalizarDefinicoes(res[2])
      };
    }, function (erro) {
      window.clearTimeout(limite);
      throw erro;
    });
  }

  function aplicarDados(dados, definicoes) {
    DADOS = dados;
    DEFINICOES = definicoes || normalizarDefinicoes([]);
    if (!Array.isArray(DADOS.autores)) DADOS.autores = [];
    todasTips = new Map();
    DADOS.edicoes.forEach(function (ed) {
      ed.tips.forEach(function (tip) { todasTips.set(tip.id, { tip: tip, edicao: ed }); });
    });
    sincronizarEstadoLivro();
  }

  /* Escolhe a fonte do Livro: a conta (se houver sessão ativa) ou o navegador. */
  function sincronizarEstadoLivro() {
    if (leitorAtivo()) {
      apostas = leitor.apostas.slice();
      bancaInicial = Number(leitor.perfil.banca_inicial) || 200;
    } else {
      apostas = carregarApostas();
      bancaInicial = carregarBanca();
    }
  }

  /* ---------- Formatação e cálculo ---------- */

  var eur = new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" });
  var num1 = new Intl.NumberFormat("pt-PT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  var num2 = new Intl.NumberFormat("pt-PT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  var fmtDataCurta = new Intl.DateTimeFormat("pt-PT", { day: "2-digit", month: "2-digit", year: "numeric" });
  var fmtHora = new Intl.DateTimeFormat("pt-PT", { hour: "2-digit", minute: "2-digit" });
  var fmtDataEdicao = new Intl.DateTimeFormat("pt-PT", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  var fmtMes = new Intl.DateTimeFormat("pt-PT", { month: "long", year: "numeric" });
  var fmtHoraEvento = new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  var fmtDiaMesEvento = new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", day: "2-digit", month: "2-digit" });

  function fmtEur(n) { return eur.format(n); }
  function fmtOdd(n) { return Number(n).toFixed(2); }
  function fmtMoedaInput(n) { return num2.format(n).replace(/[\u00a0\u202f]/g, ""); }
  function capitalizar(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function cents(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }
  function parseNumero(v) {
    var n = Number(String(v).trim().replace(",", "."));
    return Number.isFinite(n) ? n : NaN;
  }
  function sinalNumerico(n) { return n > 0 ? "+" : n < 0 ? "−" : ""; }
  function fmtLucro(n) { return sinalNumerico(n) + fmtEur(Math.abs(n)); }
  function fmtPercentagem(n) { return sinalNumerico(n) + num1.format(Math.abs(n)) + " %"; }
  function fmtUnidades(n) { return sinalNumerico(n) + num2.format(Math.abs(n)) + "u"; }

  function calcular(estado, odd, stake) {
    var lucro;
    switch (estado) {
      case "ganha": lucro = stake * (odd - 1); break;
      case "perde": lucro = -stake; break;
      case "anulada": lucro = 0; break;
      case "meia-ganha": lucro = stake * (odd - 1) / 2; break;
      case "meia-perde": lucro = -stake / 2; break;
      default: return { liquidada: false, lucro: null, retorno: cents(stake * odd) };
    }
    lucro = cents(lucro);
    return { liquidada: true, lucro: lucro, retorno: cents(stake + lucro) };
  }

  function infoAposta(aposta) {
    var info = todasTips.get(aposta.tipId);
    var estado = info ? estadoTip(info.tip) : "pendente";
    var r = calcular(estado, aposta.odd, aposta.stake);
    return { info: info, estado: estado, selo: ESTADOS[estado] || ESTADOS.pendente, calculo: r };
  }

  function apostasDoPalpite(tipId) {
    var id = String(tipId);
    return apostas.filter(function (a) { return String(a.tipId) === id; })
      .slice()
      .sort(function (x, y) { return String(x.criadoEm).localeCompare(String(y.criadoEm)); });
  }

  function textoQuantidadeTalao(n) {
    return n === 1 ? "1 talão" : n + " talões";
  }

  function rotuloConfirmarTalao(tipId) {
    return apostasDoPalpite(tipId).length ? "Registar outro talão" : "Confirmar talão";
  }

  function resumoLivro() {
    var liquidadas = [], abertas = 0, emAberto = 0, retornoPotencial = 0, apostadoLiquidado = 0, lucroFechado = 0;
    apostas.forEach(function (a) {
      var d = infoAposta(a);
      if (d.calculo.liquidada) {
        lucroFechado += d.calculo.lucro;
        apostadoLiquidado += a.stake;
        liquidadas.push({ criadoEm: a.criadoEm, lucro: d.calculo.lucro });
      } else {
        abertas += 1; emAberto += a.stake; retornoPotencial += d.calculo.retorno;
      }
    });
    lucroFechado = cents(lucroFechado);
    emAberto = cents(emAberto);
    retornoPotencial = cents(retornoPotencial);
    apostadoLiquidado = cents(apostadoLiquidado);
    liquidadas.sort(function (x, y) { return String(x.criadoEm).localeCompare(String(y.criadoEm)); });
    var pontos = [bancaInicial];
    var acumulado = bancaInicial;
    liquidadas.forEach(function (l) { acumulado = cents(acumulado + l.lucro); pontos.push(acumulado); });
    return {
      saldo: cents(bancaInicial + lucroFechado),
      lucroFechado: lucroFechado,
      emAberto: emAberto,
      retornoPotencial: retornoPotencial,
      apostadoLiquidado: apostadoLiquidado,
      rendimento: apostadoLiquidado > 0 ? (lucroFechado / apostadoLiquidado) * 100 : null,
      abertas: abertas,
      liquidadas: liquidadas.length,
      pontos: pontos
    };
  }

  function sparkline(pontos) {
    if (pontos.length < 2) return "";
    var min = Math.min.apply(null, pontos), max = Math.max.apply(null, pontos), amp = max - min;
    return pontos.map(function (p) {
      return BLOCOS[amp === 0 ? 3 : Math.round(((p - min) / amp) * (BLOCOS.length - 1))];
    }).join("");
  }

  /* ---------- Vistas ---------- */

  function semEdicoesHTML() {
    document.title = "O Caderno — primeira edição em breve";
    return '' +
      '<div class="vista-cabeca"><h1>O Caderno</h1><p class="kicker">Palpites em prosa. Contas em linha.</p></div>' +
      '<div class="vazio"><p>Ainda não há edições publicadas.</p>' +
      '<p>A primeira edição está a caminho. Entretanto, podes ler o <a href="#/expediente">Expediente</a>.</p></div>';
  }

  function vistaEdicao(numero, palpiteAlvo) {
    var edicoes = DADOS.edicoes;
    var atual = edicoes[0] || null;
    var ed = numero === null ? atual : edicoes.find(function (e) { return e.numero === numero; });
    if (!ed) {
      return numero === null ? semEdicoesHTML() : naoEncontradaHTML("Essa edição não existe no arquivo.");
    }
    var ehUltima = !!atual && ed.numero === atual.numero;
    var ehHoje = String(ed.data || "").slice(0, 10) === hojeLisboaISO();
    var rotuloEdicao = ehHoje ? " · edição de hoje" : (ehUltima ? " · última edição" : " · arquivo");
    var autor = autorDeEdicao(ed);
    document.title = "Edição n.º " + ed.numero + " — O Caderno";

    var palpites;
    var eventos = agruparTipsPorEvento(ed.tips);
    var modulos = agruparEventosPorModalidade(eventos);
    if (modulos.length > 1) {
      // Um link direto para um palpite mostra sempre a edição completa, sem filtro.
      var ativa = palpiteAlvo ? "" : modalidadeAtiva(modulos, modalidadeDaURL());
      palpites = filtroModalidadesHTML(modulos, ed.tips.length, ativa) +
        modulos.map(function (modulo, indice) {
          return secaoModalidadeHTML(modulo, ed, ativa, indice);
        }).join("");
    } else {
      palpites = eventos.map(function (grupo) { return eventoHTML(grupo, ed); }).join("");
    }
    return '' +
      (ehUltima ? "" :
        '<p class="aviso-arquivo">Arquivo · edição n.º ' + escaparHtml(ed.numero) + ' · <a href="#/hoje">ir para a última edição →</a></p>') +
      (ed.demo ? '<p class="aviso-demo">Edição de demonstração · conteúdo e resultados fictícios</p>' : "") +
      '<article class="edicao">' +
        '<header class="edicao-cabeca">' +
          '<div class="edicao-linha">' +
            '<p class="kicker kicker--acento">Edição n.º ' + escaparHtml(ed.numero) + rotuloEdicao + '</p>' +
            '<p class="edicao-data">' + escaparHtml(capitalizar(fmtDataEdicao.format(new Date(ed.data + "T12:00:00")))) + ' · ' + escaparHtml(ed.hora) + '</p>' +
          '</div>' +
          '<h1 class="manchete">' + escaparHtml(ed.manchete) + '</h1>' +
          '<p class="entrada' + (ehUltima ? " entrada--capitular" : "") + '">' + escaparHtml(ed.intro) + '</p>' +
          '<p class="byline">Por <a href="' + escaparHtml(hrefAutor(autor.slug)) + '">' + escaparHtml(autor.nome) + '</a></p>' +
        '</header>' +
        guiaLeituraHTML() +
        '<section class="palpites" aria-label="Palpites desta edição">' + palpites + '</section>' +
        (ed.nota ? '<p class="edicao-nota">' + escaparHtml(ed.nota) + '</p>' : "") +
      '</article>';
  }

  function guiaLeituraHTML() {
    var valorUnidade = fmtEur(bancaInicial * 0.01);
    return '' +
      '<aside class="guia-leitura" id="guia-leitura" aria-labelledby="guia-leitura-titulo">' +
        '<p class="guia-leitura-titulo" id="guia-leitura-titulo">Como ler esta edição</p>' +
        '<p class="guia-leitura-texto">Cada palpite é uma opinião argumentada. <strong>1u</strong> é 1% da tua banca (<strong>' + escaparHtml(valorUnidade) + '</strong> agora; podes <a href="#/livro">ajustar a banca no Livro</a>); <strong>Odd ref.</strong> é a odd à hora da publicação; <strong>Risco</strong> é uma leitura qualitativa. <strong>Registar no talão</strong> guarda o palpite no teu Livro pessoal — não estás a apostar aqui.</p>' +
        '<p class="guia-leitura-ligacoes"><a href="#/expediente">Como se lê e liquida</a></p>' +
      '</aside>';
  }

  // O valor recebido em `valorHtml` tem de vir já escapado (pode incluir <strong>/<small>).
  function dadoHTML(rotulo, valorHtml, extra) {
    return '<div class="dado' + (extra ? " " + extra : "") + '"><dt>' + escaparHtml(rotulo) + '</dt>' +
      '<span class="pontos" aria-hidden="true"></span><dd>' + valorHtml + '</dd></div>';
  }

  function chaveEventoPublico(tip) {
    var evento = String(tip.evento || "").trim();
    if (!evento) return "__palpite__" + String(tip.id || "");
    return [
      String(tip.modalidade || "").trim(),
      String(tip.competicao || "").trim(),
      evento
    ].join("|");
  }

  function agruparTipsPorEvento(tips) {
    var grupos = [];
    var porChave = {};
    (tips || []).forEach(function (tip) {
      var chave = chaveEventoPublico(tip);
      var grupo = porChave[chave];
      if (!grupo) {
        grupo = {
          modalidade: tip.modalidade || "",
          competicao: tip.competicao || "",
          evento: tip.evento || "",
          tips: []
        };
        porChave[chave] = grupo;
        grupos.push(grupo);
      }
      grupo.tips.push(tip);
    });
    return grupos;
  }

  function normalizarTextoModalidade(valor) {
    var texto = String(valor == null ? "" : valor).trim().toLowerCase();
    if (texto.normalize) texto = texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return texto;
  }

  function agruparEventosPorModalidade(eventos) {
    var modulos = [];
    var porChave = {};
    (eventos || []).forEach(function (grupo) {
      var nome = String(grupo.modalidade || "").trim() || "Outra modalidade";
      var chave = normalizarTextoModalidade(nome);
      if (!porChave[chave]) {
        porChave[chave] = { modalidade: nome, eventos: [] };
        modulos.push(porChave[chave]);
      }
      porChave[chave].eventos.push(grupo);
    });
    return modulos;
  }

  function modalidadeDaURL() {
    try {
      return new URLSearchParams(location.search).get("modalidade") || "";
    } catch (e) {
      return "";
    }
  }

  function definirModalidadeURL(modalidade) {
    var params;
    try {
      params = new URLSearchParams(location.search);
    } catch (e) {
      return;
    }
    if (modalidade) params.set("modalidade", modalidade);
    else params.delete("modalidade");
    var query = params.toString();
    var endereco = location.pathname + (query ? "?" + query : "") + location.hash;
    try {
      history.replaceState(null, "", endereco);
    } catch (e) {}
  }

  function modalidadeAtiva(modulos, pedida) {
    if (!pedida) return "";
    var chave = normalizarTextoModalidade(pedida);
    for (var i = 0; i < modulos.length; i++) {
      if (normalizarTextoModalidade(modulos[i].modalidade) === chave) {
        return modulos[i].modalidade;
      }
    }
    return "";
  }

  function contagemPalpites(modulo) {
    var total = 0;
    modulo.eventos.forEach(function (grupo) { total += grupo.tips.length; });
    return total;
  }

  function filtroModalidadesHTML(modulos, total, ativa) {
    function botao(valor, rotulo, contagem) {
      return '<button class="filtro" type="button" data-filtro-modalidade="' + escaparHtml(valor) + '" aria-pressed="' +
        (ativa === valor ? "true" : "false") + '">' + escaparHtml(rotulo) + '<sup>' + contagem + '</sup></button>';
    }
    var botoes = botao("", "Todas", total);
    modulos.forEach(function (modulo) {
      botoes += botao(modulo.modalidade, modulo.modalidade, contagemPalpites(modulo));
    });
    return '<div class="palpites-filtros">' +
      '<p class="palpites-filtros-rotulo">Modalidade</p>' +
      '<div class="filtros" role="group" aria-label="Filtrar palpites por modalidade">' + botoes + '</div>' +
      '</div>';
  }

  function secaoModalidadeHTML(modulo, ed, ativa, indice) {
    var oculto = !!ativa && ativa !== modulo.modalidade;
    var contagem = contagemPalpites(modulo);
    var id = "modalidade-" + indice;
    return '<section class="modalidade"' + (oculto ? " hidden" : "") + ' aria-labelledby="' + id + '">' +
      '<header class="modalidade-cabeca">' +
        '<h2 class="modalidade-titulo" id="' + id + '">' + escaparHtml(modulo.modalidade) + '</h2>' +
        '<p class="modalidade-contagem">' + contagem + (contagem === 1 ? " palpite" : " palpites") + '</p>' +
      '</header>' +
      modulo.eventos.map(function (grupo) { return eventoHTML(grupo, ed); }).join("") +
      '</section>';
  }

  function eventoHTML(grupo, ed) {
    var kicker = [grupo.modalidade, grupo.competicao].filter(Boolean).join(" · ");
    var contagem = grupo.tips.length > 1
      ? '<p class="evento-contagem">' + grupo.tips.length + ' palpites</p>'
      : "";
    var inicio = "";
    for (var i = 0; i < grupo.tips.length; i++) {
      if (grupo.tips[i] && grupo.tips[i].eventoEm) { inicio = inicioEventoTexto(grupo.tips[i]); break; }
    }
    return '' +
      '<article class="evento">' +
        '<header class="evento-topo">' +
          '<div class="evento-cabeca">' +
            '<p class="palpite-kicker">' + escaparHtml(kicker) + '</p>' +
            '<h2 class="palpite-evento">' + escaparHtml(grupo.evento) + '</h2>' +
            (inicio ? '<p class="evento-inicio">Início: ' + escaparHtml(inicio) + '</p>' : '') +
          '</div>' +
          contagem +
        '</header>' +
        '<div class="evento-palpites">' +
          grupo.tips.map(function (tip) { return palpiteHTML(tip, ed); }).join("") +
        '</div>' +
      '</article>';
  }

  function palpiteHTML(tip, ed) {
    var estado = estadoTip(tip);
    var est = ESTADOS[estado] || ESTADOS.pendente;
    var pendente = estado === "pendente";
    var aberto = registoAberto(tip, ed);
    var meusTaloes = apostasDoPalpite(tip.id).length;
    var textoEncerrado = eventoComecou(tip)
      ? "Registo encerrado · evento começou às " + horaInicioEvento(tip)
      : "Registo encerrado · aguarda liquidação";
    var id = escaparHtml(tip.id);
    return '' +
      '<article class="palpite' + (tip.destaque ? " palpite--destaque" : "") + '" data-palpite="' + id + '" aria-labelledby="palpite-' + id + '-titulo">' +
        '<header class="palpite-topo">' +
          '<span class="palpite-num">Palpite n.º ' + id + '</span>' +
          '<span class="palpite-unidades" title="unidades sugeridas (1u = 1% da banca)" aria-label="unidades sugeridas: ' + escaparHtml(String(tip.unidades).replace(".", ",")) + 'u, 1u = 1% da banca">' + escaparHtml(String(tip.unidades).replace(".", ",")) + 'u</span>' +
        '</header>' +
        '<div class="palpite-corpo">' +
          '<div class="palpite-prosa">' +
            '<p class="palpite-mercado">' + escaparHtml(tip.mercado) + '</p>' +
            '<h3 class="palpite-selecao" id="palpite-' + id + '-titulo">' + escaparHtml(tip.selecao) + '</h3>' +
            '<p class="tese">' + escaparHtml(tip.tese) + '</p>' +
          '</div>' +
          '<aside class="palpite-ficha" aria-label="Ficha do palpite n.º ' + id + '">' +
            '<dl class="dados">' +
              dadoHTML("Odd ref.", escaparHtml(fmtOdd(tip.odd)) + "<small>às " + escaparHtml(tip.horaRef) + "</small>", "dado--odd") +
              dadoHTML("Risco", escaparHtml(capitalizar(String(tip.risco || "")))) +
            '</dl>' +
            '<div class="palpite-acoes">' +
              (pendente
                ? (aberto
                  ? '<button class="botao botao--acento" type="button" data-registar="' + id + '">' +
                      (meusTaloes ? "Registar outro talão" : "Registar no talão") + '</button>' +
                    (meusTaloes ? '<span class="palpite-ja-registado">Já tens ' + escaparHtml(textoQuantidadeTalao(meusTaloes)) + ' neste palpite</span>' : "")
                  : '<span class="palpite-encerrado">' + escaparHtml(textoEncerrado) + '</span>')
                : '<span class="selo selo--' + escaparHtml(est.classe) + '">' + escaparHtml(est.selo) + '</span>') +
              '<button class="botao botao--copiar" type="button" data-copiar-link="' + id + '">Copiar link</button>' +
            '</div>' +
          '</aside>' +
        '</div>' +
        (tip.notaEstado ? '<p class="nota-estado">' + escaparHtml(tip.notaEstado) + '</p>' : "") +
      '</article>';
  }

  function unidadesEdicao(ed) {
    var total = 0, liquidadas = 0;
    ed.tips.forEach(function (t) {
      var estado = estadoTip(t);
      if (estado === "pendente") return;
      liquidadas += 1;
      if (estado === "ganha") total += t.unidades * (t.odd - 1);
      else if (estado === "perde") total -= t.unidades;
      else if (estado === "meia-ganha") total += t.unidades * (t.odd - 1) / 2;
      else if (estado === "meia-perde") total -= t.unidades / 2;
    });
    return { total: cents(total), liquidadas: liquidadas };
  }

  function arquivoItemHTML(ed, ehAtual) {
    var contagem = {};
    var ordem = [];
    var nomes = {
      pendente: ["em aberto", "em aberto"],
      ganha: ["ganha", "ganhas"],
      perde: ["perdida", "perdidas"],
      anulada: ["anulada", "anuladas"],
      "meia-ganha": ["meia-ganha", "meias-ganhas"],
      "meia-perde": ["meia-perdida", "meias-perdidas"]
    };
    ed.tips.forEach(function (t) {
      var chaveEstado = estadoTip(t);
      if (!contagem[chaveEstado]) { contagem[chaveEstado] = 0; ordem.push(chaveEstado); }
      contagem[chaveEstado] += 1;
    });
    var partes = ordem.map(function (chave) {
      var par = nomes[chave] || [chave, chave];
      return contagem[chave] + " " + (contagem[chave] === 1 ? par[0] : par[1]);
    });
    var u = unidadesEdicao(ed);
    var resumo = ed.tips.length + " palpite" + (ed.tips.length === 1 ? "" : "s") + " · " + partes.join(" · ");
    if (u.liquidadas > 0) resumo += " · " + fmtUnidades(u.total);
    var autor = autorDeEdicao(ed);
    var numero = escaparHtml(ed.numero);
    var ehHoje = String(ed.data || "").slice(0, 10) === hojeLisboaISO();
    return '' +
      '<li class="arquivo-item">' +
        '<div>' +
          '<span class="arquivo-num">N.º ' + numero + (ed.demo ? " · demo" : "") + (ehHoje ? " · hoje" : (ehAtual ? " · última" : "")) + '</span>' +
          '<span class="arquivo-data">' + escaparHtml(fmtDataCurta.format(new Date(ed.data + "T12:00:00"))) + '</span>' +
        '</div>' +
        '<div class="arquivo-corpo">' +
          '<h2 class="arquivo-titulo"><a href="#/edicao/' + numero + '">' + escaparHtml(ed.manchete) + '</a></h2>' +
          '<p class="arquivo-autor">Por <a href="' + escaparHtml(hrefAutor(autor.slug)) + '">' + escaparHtml(autor.nome) + '</a></p>' +
          '<p class="arquivo-resumo">' + escaparHtml(resumo) + '</p>' +
        '</div>' +
        '<a class="arquivo-seta" href="#/edicao/' + numero + '" aria-label="Abrir edição n.º ' + numero + '">Abrir →</a>' +
      '</li>';
  }

  function itensArquivoHTML(edicoes) {
    var atual = DADOS.edicoes[0] || null;
    return edicoes.map(function (ed) {
      return arquivoItemHTML(ed, !!atual && ed.numero === atual.numero);
    }).join("");
  }

  function vistaArquivo() {
    document.title = "Arquivo — O Caderno";
    var totalTips = 0;
    DADOS.edicoes.forEach(function (ed) { totalTips += ed.tips.length; });
    return '' +
      '<div class="vista-cabeca"><h1>Arquivo</h1>' +
      '<p class="kicker">' + DADOS.edicoes.length + ' edições · ' + totalTips + ' palpites</p></div>' +
      '<ol class="arquivo-lista">' + itensArquivoHTML(DADOS.edicoes) + '</ol>';
  }

  function vistaAutores() {
    document.title = "Autores — O Caderno";
    var ativos = DADOS.autores.filter(function (a) { return a.ativo !== false; });
    var cabeca = '<div class="vista-cabeca"><h1>Autores</h1>' +
      '<p class="kicker">' + (ativos.length === 1 ? "1 autor" : ativos.length + " autores") + ' · quem assina o caderno</p></div>';
    if (!ativos.length) {
      return cabeca + '<div class="vazio"><p>Ainda não há autores para mostrar.</p><p><a href="#/hoje">Ir para a edição de hoje</a></p></div>';
    }
    var itens = ativos.map(function (a) {
      var total = DADOS.edicoes.filter(function (ed) { return autorDeEdicao(ed).slug === a.slug; }).length;
      var href = escaparHtml(hrefAutor(a.slug));
      return '' +
        '<li class="autor-cartao">' +
          '<div class="autor-cartao-topo">' +
            '<h2><a href="' + href + '">' + escaparHtml(a.nome) + '</a></h2>' +
            '<span class="kicker">' + (total === 1 ? "1 edição" : total + " edições") + '</span>' +
          '</div>' +
          (a.bio ? '<p class="autor-bio">' + escaparHtml(a.bio) + '</p>' : '') +
          '<a class="arquivo-seta" href="' + href + '">Ver edições →</a>' +
        '</li>';
    }).join("");
    return cabeca + '<ol class="autores-lista">' + itens + '</ol>';
  }

  function vistaAutor(slug) {
    var autor = null;
    for (var i = 0; i < DADOS.autores.length; i++) {
      if (DADOS.autores[i].slug === slug) { autor = DADOS.autores[i]; break; }
    }
    var edicoesAutor = DADOS.edicoes.filter(function (ed) { return autorDeEdicao(ed).slug === slug; });
    if (!autor && edicoesAutor.length) autor = autorDeEdicao(edicoesAutor[0]);
    if (!autor) return naoEncontradaHTML("Esse autor não existe.");
    document.title = autor.nome + " — O Caderno";
    var arquivado = autor.ativo === false;
    var total = edicoesAutor.length;
    var corpo = total
      ? '<ol class="arquivo-lista">' + itensArquivoHTML(edicoesAutor) + '</ol>'
      : '<div class="vazio"><p>Este autor ainda não tem edições publicadas.</p><p><a href="#/autores">Ver todos os autores</a></p></div>';
    return '' +
      '<p class="aviso-arquivo"><a href="#/autores">← Todos os autores</a></p>' +
      '<div class="vista-cabeca">' +
        '<h1>' + escaparHtml(autor.nome) + '</h1>' +
        '<p class="kicker">' + (arquivado ? "Perfil arquivado · " : "") + (total === 1 ? "1 edição" : total + " edições") + '</p>' +
      '</div>' +
      (autor.bio ? '<p class="autor-bio autor-bio--destaque">' + escaparHtml(autor.bio) + '</p>' : '') +
      corpo;
  }

  function vistaLivro() {
    document.title = "O Livro — O Caderno";
    var r = resumoLivro();
    var spark = sparkline(r.pontos);
    var variacaoSaldo = r.pontos.length > 1 ? r.pontos[r.pontos.length - 1] - r.pontos[0] : 0;

    var resumoHTML = '' +
      '<section class="livro-resumo" aria-label="Resumo do livro">' +
        '<div class="resumo-item resumo-item--destaque"><span class="resumo-rotulo">Saldo corrente</span>' +
          '<span class="resumo-valor resumo-valor--grande">' + fmtEur(r.saldo) + '</span></div>' +
        '<div class="resumo-item"><span class="resumo-rotulo">Banca inicial</span>' +
          '<span class="resumo-valor">' + fmtEur(bancaInicial) + '</span></div>' +
        '<div class="resumo-item"><span class="resumo-rotulo">Lucro fechado</span>' +
          '<span class="resumo-valor ' + (r.lucroFechado > 0 ? "positivo" : r.lucroFechado < 0 ? "negativo" : "") + '">' + fmtLucro(r.lucroFechado) + '</span></div>' +
        '<div class="resumo-item"><span class="resumo-rotulo">Rendimento</span>' +
          '<span class="resumo-valor ' + (r.rendimento > 0 ? "positivo" : r.rendimento < 0 ? "negativo" : "") + '">' +
          (r.rendimento === null ? "—" : fmtPercentagem(r.rendimento)) + '</span></div>' +
      '</section>' +
      '<p class="resumo-nota">' +
        '<span>Em aberto: <strong>' + fmtEur(r.emAberto) + '</strong> · retorno potencial <strong>' + fmtEur(r.retornoPotencial) + '</strong></span>' +
        '<span>Apostado e liquidado: <strong>' + fmtEur(r.apostadoLiquidado) + '</strong></span>' +
        (spark
          ? '<span>Saldo: <span class="sparkline" role="img" aria-label="Evolução do saldo em ' + r.pontos.length + ' pontos, de ' + fmtEur(r.pontos[0]) + ' para ' + fmtEur(r.pontos[r.pontos.length - 1]) + '">' + spark + '</span></span>'
          : "") +
      '</p>';

    var contagem = { todas: apostas.length, abertas: 0, liquidadas: 0 };
    apostas.forEach(function (a) {
      if (infoAposta(a).calculo.liquidada) contagem.liquidadas += 1; else contagem.abertas += 1;
    });

    function botaoFiltro(chave, rotulo) {
      return '<button class="filtro" type="button" data-filtro="' + chave + '" aria-pressed="' + (filtroLivro === chave ? "true" : "false") + '">' +
        rotulo + '<sup>' + contagem[chave] + '</sup></button>';
    }

    var barraHTML = '' +
      '<div class="livro-barra">' +
        '<div class="filtros" role="group" aria-label="Filtrar lançamentos">' +
          botaoFiltro("todas", "Todas") + botaoFiltro("abertas", "Em aberto") + botaoFiltro("liquidadas", "Liquidadas") +
        '</div>' +
        '<div class="livro-ferramentas">' +
          '<button class="botao botao--texto" type="button" data-exportar>Exportar</button>' +
          '<button class="botao botao--texto" type="button" data-banca>Ajustar banca</button>' +
        '</div>' +
      '</div>';

    var listaHTML;
    if (apostas.length === 0) {
      listaHTML = '<div class="vazio"><p>O livro está vazio. Vai à <a href="#/hoje">edição de hoje</a>, escolhe um palpite e regista o teu primeiro talão.</p>' +
        '<p>O estado de cada talão (em aberto, ganha, perde…) atualiza-se quando o autor liquida o palpite.</p></div>';
    } else {
      var filtradas = apostas.filter(function (a) {
        var liq = infoAposta(a).calculo.liquidada;
        return filtroLivro === "todas" || (filtroLivro === "liquidadas" ? liq : !liq);
      });
      if (filtradas.length === 0) {
        listaHTML = '<div class="vazio"><p>Não há lançamentos neste filtro.</p></div>';
      } else {
        var grupos = {};
        filtradas.forEach(function (a) {
          var chave = String(a.criadoEm).slice(0, 7);
          if (!grupos[chave]) grupos[chave] = [];
          grupos[chave].push(a);
        });
        var meses = Object.keys(grupos).sort().reverse();
        var taloesPorPalpite = {};
        apostas.forEach(function (a) { taloesPorPalpite[a.tipId] = (taloesPorPalpite[a.tipId] || 0) + 1; });
        listaHTML = meses.map(function (mes) {
          var itens = grupos[mes].slice().sort(function (x, y) { return String(y.criadoEm).localeCompare(String(x.criadoEm)); });
          var linhas = itens.map(function (a) {
            var d = infoAposta(a);
            var tip = d.info ? d.info.tip : null;
            var autorAposta = d.info ? autorDeEdicao(d.info.edicao) : null;
            var quando = fmtDataCurta.format(new Date(a.criadoEm)) + ", " + fmtHora.format(new Date(a.criadoEm));
            var totalNoPalpite = taloesPorPalpite[a.tipId] || 1;
            var detalhe = (autorAposta ? "Por " + escaparHtml(autorAposta.nome) + " · " : "") +
              (tip ? escaparHtml(tip.selecao) + " · " + escaparHtml(tip.mercado) + " · " : "") +
              "odd " + escaparHtml(fmtOdd(a.odd)) + " · " + escaparHtml(fmtEur(a.stake)) + " · " + escaparHtml(quando) +
              (totalNoPalpite > 1
                ? ' · <span class="lanc-repetido">' + escaparHtml(textoQuantidadeTalao(totalNoPalpite)) + ' neste palpite</span>'
                : "");
            var lucroHTML;
            if (d.calculo.liquidada) {
              var cls = d.calculo.lucro > 0 ? "positivo" : d.calculo.lucro < 0 ? "negativo" : "";
              lucroHTML = '<span class="lanc-lucro ' + cls + '">' + escaparHtml(fmtLucro(d.calculo.lucro)) +
                '<small>retorno ' + escaparHtml(fmtEur(d.calculo.retorno)) + '</small></span>';
            } else {
              lucroHTML = '<span class="lanc-lucro">em aberto<small>retorno ' + escaparHtml(fmtEur(d.calculo.retorno)) + '</small></span>';
            }
            var tipIdHtml = escaparHtml(tip ? tip.id : "?");
            var podeRemover = !d.info || (tip && d.info && registoAberto(tip, d.info.edicao));
            return '' +
              '<li class="lancamento">' +
                '<div class="lanc-desc">' +
                  '<div class="lanc-topo">' +
                    '<span class="lanc-num">Talão · palpite n.º ' + tipIdHtml + '</span>' +
                    '<span class="lanc-evento">' + (tip ? escaparHtml(tip.evento) : "Palpite removido") + '</span>' +
                  '</div>' +
                  '<span class="lanc-detalhe">' + detalhe + '</span>' +
                '</div>' +
                '<span class="selo selo--pequeno selo--' + escaparHtml(d.selo.classe) + '">' + escaparHtml(d.selo.selo) + '</span>' +
                lucroHTML +
                '<div class="lanc-acoes">' +
                  (tip && d.info && registoAberto(tip, d.info.edicao)
                    ? '<button class="lanc-editar" type="button" data-editar="' + escaparHtml(a.id) + '" aria-label="Editar talão do palpite n.º ' + tipIdHtml + '" title="Editar odd ou valor">Editar</button>'
                    : '') +
                  (podeRemover
                    ? '<button class="lanc-remover" type="button" data-remover="' + escaparHtml(a.id) + '" aria-label="Remover talão do palpite n.º ' + tipIdHtml + '" title="Remover do livro">×</button>'
                    : '') +
                '</div>' +
              '</li>';
          }).join("");
          return '<h2 class="livro-mes">' + capitalizar(fmtMes.format(new Date(mes + "-01T12:00:00"))) + '</h2>' +
            '<ul class="lancamentos">' + linhas + '</ul>';
        }).join("");
      }
    }

    return '' +
      '<div class="vista-cabeca"><h1>O Livro</h1>' +
      '<p class="kicker">As tuas apostas, em conta corrente</p></div>' +
      estadoLivroContaHTML() +
      htmlAvisoMigracao(false) +
      resumoHTML + barraHTML + listaHTML;
  }

  function vistaExpediente() {
    document.title = "Expediente — O Caderno";
    return '' +
      '<div class="vista-cabeca"><h1>Expediente</h1><p class="kicker">Quem escreve, como se lê, como se liquida</p></div>' +
      '<div class="expediente">' +
        '<section class="expediente-secao">' +
          '<span class="kicker kicker--acento">Quem escreve</span>' +
          '<h2>Vários autores, assinaturas próprias</h2>' +
          '<p>O Caderno reúne vários tipsters. Cada edição é assinada por quem a escreveu, com nome e biografia na <a href="#/autores">página dos autores</a>. Não há sinais comprados nem promessas de rendimento: cada palpite é uma opinião argumentada, publicada antes do jogo e revista depois — ganhe ou perca.</p>' +
          '<p>Cada autor publica apenas as suas edições. As edições não se apagam. Se um palpite for corrigido, a correção fica visível com a hora.</p>' +
        '</section>' +
        '<section class="expediente-secao">' +
          '<span class="kicker kicker--acento">Como se lê um palpite</span>' +
          '<h2>Unidades, risco e odd de referência</h2>' +
          '<ul>' +
            '<li><strong>Unidades (u):</strong> 1u corresponde a 1% da banca. Uma sugestão de 2u é o dobro do tamanho de uma de 1u.</li>' +
            '<li><strong>Risco:</strong> baixo, médio ou alto — uma leitura qualitativa, não uma probabilidade.</li>' +
            '<li><strong>Odd de referência:</strong> a odd no momento da publicação, com a hora. Não é garantida nem comparada com casas de apostas: se apanhaste outra, regista a tua.</li>' +
          '</ul>' +
        '</section>' +
        '<section class="expediente-secao">' +
          '<span class="kicker kicker--acento">Como se regista</span>' +
          '<h2>Do palpite ao talão, em dois campos</h2>' +
          '<p>Escolhes o palpite, abres o talão, confirmas a odd que apanhaste e o valor que jogaste. O talão fica no Livro com o estado do palpite: em aberto, ganha, perde, anulada, meia-ganha ou meia-perde.</p>' +
          '<p>O valor sai sempre da tua banca e é registado por ti. O Caderno não recebe apostas, não intermedeia pagamentos e não se liga a nenhuma casa.</p>' +
        '</section>' +
        '<section class="expediente-secao">' +
          '<span class="kicker kicker--acento">Como se liquida</span>' +
          '<h2>Regras de contas</h2>' +
          '<ul>' +
            '<li><strong>Ganha:</strong> retorno = valor × odd. <strong>Perde:</strong> retorno = 0.</li>' +
            '<li><strong>Anulada:</strong> o valor volta à banca (lucro zero).</li>' +
            '<li><strong>Meia-ganha:</strong> metade do lucro. <strong>Meia-perde:</strong> metade do valor perdido — habitual no handicap asiático de meia-linha.</li>' +
            '<li><strong>Rendimento:</strong> lucro fechado a dividir pelo total apostado e já liquidado.</li>' +
            '<li>O saldo corrente é a banca inicial mais o lucro de todos os talões liquidados. Apostas em aberto não contam para o saldo; contam para a exposição e para o retorno potencial.</li>' +
          '</ul>' +
        '</section>' +
        '<section class="expediente-secao">' +
          '<span class="kicker kicker--acento">Regras do Caderno</span>' +
          '<h2>Sem promessas, sem atalhos</h2>' +
          '<ul>' +
            '<li>Nenhum palpite é publicado depois do início do jogo.</li>' +
            '<li>Não há promessas de lucro nem "tips certas". Amostras pequenas enganam — olha para o histórico todo.</li>' +
            '<li>Apostar envolve risco. Só para maiores de 18 anos. Se o jogo deixou de ser diversão, procura ajuda (SNS 24 · SICAD).</li>' +
          '</ul>' +
        '</section>' +
        '<section class="expediente-secao">' +
          '<span class="kicker kicker--acento">Contacto</span>' +
          '<h2>Falar com a redação</h2>' +
          '<p>Dúvidas, correções ou pedidos sobre dados: <a href="mailto:ocadernodeapostas@gmail.com"><strong>ocadernodeapostas@gmail.com</strong></a>.</p>' +
        '</section>' +
        '<section class="expediente-secao">' +
          '<span class="kicker kicker--acento">Sobre este caderno</span>' +
          '<h2>O que é público e o que fica no teu navegador</h2>' +
          '<p>As edições e os palpites são publicados pelos autores numa base de dados (Supabase) e aparecem aqui assim que são publicados. O ficheiro <code>data.js</code> fica como cópia estática de emergência, usada apenas se a base de dados não responder. Sem conta, os teus talões e a tua banca ficam guardados apenas neste navegador (localStorage) e nunca saem daqui. Com uma conta de leitor, ficam associados ao teu email e sincronizam-se entre dispositivos. Usa <strong>Exportar</strong>, no Livro, para guardares uma cópia em JSON.</p>' +
          '<p>O carimbo de cada palpite (em aberto, ganha, perde…) é definido pelo autor da edição e aplica-se a todos os leitores. Não é possível registar talões num palpite já liquidado nem depois do dia do jogo.</p>' +
          '<p class="expediente-nota">A conta de leitor é opcional e gratuita, por ligação mágica enviada ao teu email, na página <a href="#/conta">A minha conta</a>. Podes exportar ou apagar os teus dados a qualquer momento.</p>' +
        '</section>' +
      '</div>';
  }

  var PAGINAS_LEGAIS = {
    termos: {
      h1: "Termos",
      kicker: "Termos de utilização",
      secoes: [
        ["1 · O que é o Caderno", "Um jornal de opinião, não uma casa de apostas",
          "<p>O Caderno é uma publicação editorial de sugestões de apostas desportivas. Cada palpite é uma opinião argumentada do seu autor, publicada antes do evento, e não uma garantia de resultado.</p>" +
          "<p>O Caderno não é um operador de jogo, não recebe apostas, não intermedeia pagamentos e não executa qualquer aposta por conta do utilizador. Quem aposta fá-lo por conta própria, junto de entidades licenciadas.</p>"],
        ["2 · Elegibilidade", "Só para maiores de 18 anos",
          "<p>Este conteúdo destina-se exclusivamente a maiores de 18 anos. Ao utilizá-lo, confirmas que tens idade legal para apostar e que o acesso a conteúdo de apostas é permitido na tua jurisdição.</p>" +
          "<p>A conta de leitor é opcional, pessoal e gratuita. És responsável por manter o acesso ao teu email; podes sair ou apagar a conta a qualquer momento.</p>"],
        ["3 · Registo de talões e banca", "O talão é um registo pessoal",
          "<p>As odds, os valores e a banca são introduzidos por ti e guardados no teu navegador ou, se optares por uma conta de leitor, associados a essa conta. O talão é um instrumento de acompanhamento: não é um bilhete de aposta nem um comprovativo de pagamento, e não cria qualquer direito sobre prémios.</p>" +
          "<p>A liquidação dos palpites e o cálculo de lucros seguem as regras publicadas no Expediente.</p>"],
        ["4 · Conteúdo", "Textos, marca e identidade",
          "<p>Os textos são da responsabilidade de quem os assina. A marca e a identidade visual do Caderno pertencem ao seu proprietário. Podes ler e partilhar ligações; não podes republicar o conteúdo comercialmente nem apresentá-lo como teu.</p>"],
        ["5 · Sem garantias", "Risco e responsabilidade",
          "<p>Não há promessa nem garantia de lucro. Resultados passados não garantem resultados futuros. Os autores e o proprietário do Caderno não respondem por decisões de aposta tomadas com base no conteúdo, nem por alterações de odds, mercados ou regras feitas pelas casas de apostas.</p>"],
        ["6 · Alterações, lei e contacto", "Condições gerais",
          "<p>Estes termos podem ser atualizados; a data da última revisão aparece no fim da página. Aplica-se a lei portuguesa. Para questões sobre estes termos, usa o contacto indicado no Expediente.</p>"]
      ]
    },
    privacidade: {
      h1: "Privacidade",
      kicker: "Política de privacidade",
      secoes: [
        ["1 · Resumo", "O Livro pode ficar no teu navegador ou na tua conta",
          "<p>O Caderno não exige conta para ser lido. Sem conta, os teus talões, a banca inicial e a preferência de tema ficam guardados apenas no teu dispositivo, em <code>localStorage</code>, e não são enviados aos autores. Se optares por criar uma conta de leitor, guardamos o teu email e os dados do teu Livro para o sincronizar entre dispositivos. O conteúdo editorial (edições, palpites, nomes e biografias dos autores) é servido por uma base de dados alojada na Supabase.</p>"],
        ["2 · Dados no teu dispositivo", "O que é guardado localmente",
          "<ul><li>Talões: palpite associado, odd, valor e data de registo (sem conta ou como cópia de trabalho).</li><li>Banca inicial.</li><li>Preferência de tema claro ou escuro.</li><li>Se tiveres conta: a sessão de entrada no teu navegador.</li></ul>" +
          "<p>Se limpares os dados do navegador, perdes o acesso a esses dados locais. Usa o botão <strong>Exportar</strong>, no Livro, para guardares uma cópia em JSON.</p>"],
        ["3 · Conta de leitor", "O que guardamos se criares conta",
          "<p>A conta é opcional e usa autenticação por ligação mágica enviada por email, sem palavras-passe. Guardamos: o teu email; o nome de perfil (se o indicares); a banca inicial; os talões que registas (palpite, odd, valor e data); e as datas de criação e atualização da conta. Finalidade: prestar o serviço de sincronização do Livro entre dispositivos. Base legal: execução do contrato. Os dados não são vendidos nem usados para publicidade.</p>" +
          "<p>Os emails dos autores servem apenas para a autenticação da área de administração e nunca são mostrados no site.</p>"],
        ["4 · Conservação, direitos e eliminação", "Exportar, apagar e reclamar",
          "<p>Podes exportar os dados da tua conta em JSON ou apagá-la a qualquer momento na página <strong>A minha conta</strong>. Apagar a conta elimina de imediato o email, o perfil e todos os talões sincronizados. As cópias de segurança encriptadas usadas para proteger o serviço podem conservar esses dados até 30 dias após a eliminação; são guardadas fora do site, encriptadas com AES-256, e destruídas ao fim desse prazo. Podes também pedir acesso, retificação, eliminação ou portabilidade dos dados através do contacto indicado no Expediente, e reclamar junto da CNPD.</p>"],
        ["5 · Alojamento e subcontratantes", "Quem trata os dados por nós",
          "<p>O site é alojado no GitHub Pages (GitHub). O conteúdo editorial, as contas de leitor e os talões são servidos e autenticados através da Supabase (base de dados e autenticação). O envio dos emails de acesso por ligação mágica é feito pela Brevo, que recebe o teu endereço de email e os dados técnicos necessários ao envio. As cópias de segurança completas, encriptadas com AES-256, são guardadas no OneDrive pessoal do proprietário (Microsoft); a frase-senha é guardada separadamente num gestor de palavras-passe e não é enviada para a nuvem. Estes fornecedores podem registar dados técnicos habituais (endereço IP, tipo de navegador, data e hora dos pedidos) por razões de segurança e funcionamento, nos termos das respetivas políticas de privacidade. O acesso aos dados na Supabase é limitado por regras de segurança ao nível da linha e as chaves administrativas secretas nunca são colocadas no site.</p>"],
        ["6 · Cookies e analítica", "Sem rastreadores",
          "<p>Esta versão não usa cookies, pixéis nem ferramentas de analítica. O tema e o Livro local usam o armazenamento local do navegador; a sessão de leitor e a sessão de administração guardam apenas os tokens de entrada nesse armazenamento.</p>"],
        ["7 · Alterações", "Revisão desta política",
          "<p>Esta política é revista sempre que o tratamento de dados mude. A data da última revisão aparece no fim da página.</p>"]
      ]
    },
    "jogo-responsavel": {
      h1: "Jogo responsável",
      kicker: "Apostar é um risco, não um rendimento",
      secoes: [
        ["1 · A regra", "Só para maiores de 18 anos",
          "<p>Aposta apenas dinheiro que podes perder sem afetar a tua vida. O jogo com dinheiro é interdito a menores. Se há menores em casa, considera bloquear o acesso a sites de apostas neste dispositivo.</p>"],
        ["2 · O que o Caderno é e não é", "Opinião, não certeza",
          "<p>Um palpite é uma opinião argumentada. Nenhuma análise, por boa que seja, elimina o risco. Não há tips certas nem lucro garantido. As unidades servem para dimensionar o risco, não para prometer ganhos.</p>" +
          "<p>Não aumentes os valores para recuperar perdas, não sigas palpites em direto e compara sempre o risco com a tua banca real.</p>"],
        ["3 · Sinais de alerta", "Vale a pena parar se…",
          "<ul><li>apostas para recuperar o que perdeste;</li><li>escondes o tempo ou o dinheiro que gastas em jogo;</li><li>pedes dinheiro emprestado ou ficas com dívidas por causa das apostas;</li><li>o jogo tira-te sono, concentração ou tempo com quem gostas;</li><li>tentas parar e não consegues.</li></ul>"],
        ["4 · Ferramentas e apoio", "Pedir ajuda é sinal de força",
          "<p>Define um limite de valor e de tempo antes de começares e respeita-o. Faz pausas. Se precisares de ajuda, fala com alguém de confiança ou contacta a <strong>SNS 24 (808 24 24 24)</strong>; o <strong>SICAD</strong> (sicad.pt) reúne informação e respostas no domínio das dependências, incluindo o jogo. As casas de apostas licenciadas disponibilizam mecanismos de autoexclusão — podes pedi-los diretamente.</p>"],
        ["5 · Compromisso do Caderno", "Sem promessas, sem atalhos",
          "<p>O Caderno nunca promete lucros, não esconde perdas do histórico e publica o registo completo das edições, ganhas e perdidas.</p>"]
      ]
    }
  };

  function vistaLegal(chave) {
    var p = PAGINAS_LEGAIS[chave];
    if (!p) return naoEncontradaHTML("Esta página não existe.");
    document.title = p.h1 + " — O Caderno";
    var secoes = p.secoes.map(function (s) {
      return '<section class="expediente-secao">' +
        '<span class="kicker kicker--acento">' + s[0] + '</span>' +
        '<h2>' + s[1] + '</h2>' + s[2] + '</section>';
    }).join("");
    return '' +
      '<div class="vista-cabeca"><h1>' + p.h1 + '</h1><p class="kicker">' + p.kicker + '</p></div>' +
      '<div class="expediente">' + secoes +
        '<p class="expediente-nota">Última atualização: dezembro de 2026. Contacto: <a href="mailto:ocadernodeapostas@gmail.com">ocadernodeapostas@gmail.com</a>. Estes textos são informativos e devem ser revistos com apoio jurídico antes do lançamento comercial.</p>' +
      '</div>';
  }

  function naoEncontradaHTML(mensagem) {
    document.title = "Página não encontrada — O Caderno";
    return '' +
      '<div class="vista-cabeca"><h1>Página não encontrada</h1><p class="kicker">Fora do caderno</p></div>' +
      '<div class="vazio"><p>' + escaparHtml(mensagem || "Esta página não existe.") + '</p>' +
      '<p><a href="#/hoje">Voltar à edição de hoje</a></p></div>';
  }

  function palpiteIndisponivelHTML() {
    document.title = "Palpite não disponível — O Caderno";
    return '' +
      '<div class="vista-cabeca"><h1>Palpite não disponível</h1><p class="kicker">Fora do caderno</p></div>' +
      '<div class="vazio"><p>Este palpite não está disponível. Pode ter sido removido ou o link está incompleto.</p>' +
      '<p><a href="#/hoje">Ir para a edição de hoje</a></p></div>';
  }

  function encontrarPalpitePorId(id) {
    var alvo = String(id == null ? "" : id);
    if (!alvo || !DADOS || !Array.isArray(DADOS.edicoes)) return null;
    for (var i = 0; i < DADOS.edicoes.length; i++) {
      var ed = DADOS.edicoes[i];
      var tips = (ed && ed.tips) || [];
      for (var j = 0; j < tips.length; j++) {
        if (String(tips[j].id) === alvo) return { ed: ed, tip: tips[j] };
      }
    }
    return null;
  }

  function linkPalpite(id) {
    var base = location.origin && location.origin !== "null"
      ? location.origin + location.pathname
      : location.pathname;
    return base + "#/palpite/" + encodeURIComponent(String(id));
  }

  function copiarTextoFallback(texto) {
    try {
      var area = document.createElement("textarea");
      area.value = texto;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.top = "0";
      area.style.left = "-9999px";
      document.body.appendChild(area);
      area.select();
      var ok = typeof document.execCommand === "function" && document.execCommand("copy");
      document.body.removeChild(area);
      return !!ok;
    } catch (e) {
      return false;
    }
  }

  function copiarTexto(texto) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(texto).then(function () {
        return true;
      }, function () {
        return copiarTextoFallback(texto);
      });
    }
    return Promise.resolve(copiarTextoFallback(texto));
  }

  function copiarLinkPalpite(id) {
    var link = linkPalpite(id);
    copiarTexto(link).then(function (ok) {
      if (ok) mostrarAviso("Link copiado.");
      else mostrarAviso("Não foi possível copiar. O link é: " + link);
    });
  }

  function partilharPalpite(id) {
    var link = linkPalpite(id);
    var ecraEstreito = !!(window.matchMedia && window.matchMedia("(max-width: 640px)").matches);
    if (ecraEstreito && navigator.share && typeof navigator.share === "function") {
      navigator.share({ title: "Palpite n.º " + id + " — O Caderno", url: link }).then(function () {
        mostrarAviso("Link partilhado.");
      }, function (erro) {
        if (erro && erro.name === "AbortError") return;
        copiarLinkPalpite(id);
      });
      return;
    }
    copiarLinkPalpite(id);
  }

  function aplicarFocoPalpite(id) {
    var cartoes = el.conteudo.querySelectorAll(".palpite[data-palpite]");
    var alvo = null;
    for (var i = 0; i < cartoes.length; i++) {
      if (String(cartoes[i].getAttribute("data-palpite")) === String(id)) { alvo = cartoes[i]; break; }
    }
    if (!alvo) return;
    alvo.classList.add("palpite--alvo");
    var titulo = alvo.querySelector(".palpite-selecao");
    if (titulo) {
      titulo.setAttribute("tabindex", "-1");
      titulo.focus({ preventScroll: true });
    }
    var suave = !(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    try {
      alvo.scrollIntoView({ block: "center", behavior: suave ? "smooth" : "auto" });
    } catch (e) {
      if (typeof alvo.scrollIntoView === "function") alvo.scrollIntoView();
    }
    if (temporizadorDestaque) window.clearTimeout(temporizadorDestaque);
    temporizadorDestaque = window.setTimeout(function () {
      alvo.classList.remove("palpite--alvo");
    }, 3200);
  }

  /* ---------- Conta de leitor (sincronização opcional do Livro) ---------- */

  function leitorAtivo() {
    return !!(leitor.sessao && leitor.perfil && leitor.email);
  }

  function lerSessaoLeitor() {
    try {
      var s = JSON.parse(ler(CHAVES.sessaoLeitor) || "null");
      if (s && typeof s.access_token === "string" && s.access_token) return s;
    } catch (e) {}
    return null;
  }

  function guardarSessaoLeitor(s) {
    leitor.sessao = s;
    if (s) {
      gravar(CHAVES.sessaoLeitor, JSON.stringify(s));
    } else {
      delete memoria[CHAVES.sessaoLeitor];
      try { window.localStorage.removeItem(CHAVES.sessaoLeitor); } catch (e) {}
    }
  }

  function extrairSessaoLeitorDoHash() {
    var hash = location.hash && location.hash.charAt(0) === "#" ? location.hash.slice(1) : "";
    if (!hash || (hash.indexOf("access_token=") === -1 && hash.indexOf("error_description=") === -1 && hash.indexOf("error=") === -1)) return false;
    var p = new URLSearchParams(hash);
    var access = p.get("access_token");
    var refresh = p.get("refresh_token");
    var erro = p.get("error_description") || p.get("error");
    if (access) {
      guardarSessaoLeitor({
        access_token: access,
        refresh_token: refresh || "",
        expires_at: Date.now() + (Number(p.get("expires_in")) || 3600) * 1000
      });
      try { history.replaceState(null, "", location.pathname + location.search + "#/livro"); } catch (e) { location.hash = "#/livro"; }
      return "ok";
    }
    if (erro) {
      leitor.mensagem = { tipo: "erro", texto: "Não foi possível entrar: " + erro + ". Pede um novo link." };
      try { history.replaceState(null, "", location.pathname + location.search + "#/conta"); } catch (e) { location.hash = "#/conta"; }
      return "erro";
    }
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
    return false;
  }

  function cabecalhosLeitor(extra, semAuth) {
    var h = { apikey: KEY, "Content-Type": "application/json", Accept: "application/json" };
    var token = leitor.sessao && leitor.sessao.access_token && !semAuth ? leitor.sessao.access_token : "";
    if (token) h.Authorization = "Bearer " + token;
    if (extra) Object.keys(extra).forEach(function (k) { h[k] = extra[k]; });
    return h;
  }

  async function lerRespostaLeitor(res) {
    var texto = await res.text();
    var corpo = null;
    if (texto) {
      try { corpo = JSON.parse(texto); } catch (e) { corpo = texto; }
    }
    if (!res.ok) {
      var msg = corpo && (corpo.message || corpo.msg || corpo.error_description || corpo.error || corpo.hint);
      if (corpo && corpo.details && corpo.message) msg += " (" + corpo.details + ")";
      if (!msg && typeof corpo === "string") msg = corpo.slice(0, 200);
      var erro = new Error(msg || ("HTTP " + res.status));
      erro.status = res.status;
      if (corpo && corpo.code) erro.code = corpo.code;
      throw erro;
    }
    return corpo;
  }

  function podeRenovarLeitor(caminho) {
    return caminho.indexOf("/auth/v1/token") !== 0 && caminho.indexOf("/auth/v1/otp") !== 0;
  }

  async function pedirHttpLeitor(url, opcoes) {
    var controlador = typeof window.AbortController === "function" ? new window.AbortController() : null;
    var limite = window.setTimeout(function () { if (controlador) controlador.abort(); }, 8000);
    try {
      return await window.fetch(url, Object.assign({
        cache: "no-store",
        signal: controlador ? controlador.signal : undefined
      }, opcoes || {}));
    } catch (e) {
      if (e && (e.name === "AbortError" || /aborted|timeout/i.test(String(e.message || "")))) {
        throw new Error("A ligação demorou demasiado. Tenta novamente.");
      }
      throw new Error("Sem ligação à base de dados. Verifica a internet.");
    } finally {
      window.clearTimeout(limite);
    }
  }

  function refrescarSessaoLeitor() {
    if (refrescarLeitorEmCurso) return refrescarLeitorEmCurso;
    if (!leitor.sessao || !leitor.sessao.refresh_token) return Promise.reject(new Error("Sessão expirada."));
    var refreshToken = leitor.sessao.refresh_token;
    refrescarLeitorEmCurso = (async function () {
      var res = await pedirHttpLeitor(API + "/auth/v1/token?grant_type=refresh_token", {
        method: "POST",
        headers: { apikey: KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: refreshToken })
      });
      var corpo = await lerRespostaLeitor(res);
      if (!corpo || !corpo.access_token) throw new Error("Sessão expirada.");
      guardarSessaoLeitor({
        access_token: corpo.access_token,
        refresh_token: corpo.refresh_token || refreshToken,
        expires_at: Date.now() + (Number(corpo.expires_in) || 3600) * 1000
      });
    })();
    refrescarLeitorEmCurso.catch(function () {}).then(function () {
      refrescarLeitorEmCurso = null;
    });
    return refrescarLeitorEmCurso;
  }

  async function pedirLeitor(caminho, opcoes, jaTentou) {
    opcoes = opcoes || {};
    if (!API || !KEY) throw new Error("As contas de leitor não estão configuradas.");
    var semAuth = opcoes.semAuth === true;
    if (!semAuth && leitor.sessao && leitor.sessao.expires_at && Date.now() > leitor.sessao.expires_at - 60000 && podeRenovarLeitor(caminho)) {
      try { await refrescarSessaoLeitor(); }
      catch (e) { guardarSessaoLeitor(null); throw new Error("Sessão expirada. Entra de novo."); }
    }
    var res = await pedirHttpLeitor(API + caminho, {
      method: opcoes.method || "GET",
      headers: cabecalhosLeitor(opcoes.headers, semAuth),
      body: opcoes.body
    });
    if (res.status === 401 && jaTentou !== true && !semAuth && podeRenovarLeitor(caminho) && leitor.sessao && leitor.sessao.refresh_token) {
      try { await refrescarSessaoLeitor(); }
      catch (e) { guardarSessaoLeitor(null); throw new Error("Sessão expirada. Entra de novo."); }
      return await pedirLeitor(caminho, opcoes, true);
    }
    return lerRespostaLeitor(res);
  }

  async function verificarContas() {
    if (leitor.disponivel !== null) return leitor.disponivel;
    if (!API || !KEY) { leitor.disponivel = false; return false; }
    try {
      var ativo = await pedirLeitor("/rest/v1/rpc/contas_ativas", { method: "POST", body: "{}", semAuth: true });
      leitor.disponivel = ativo === true;
    } catch (e) {
      if (e && (e.status === 404 || /could not find|does not exist|schema cache|PGRST202/i.test(e.message || ""))) leitor.disponivel = false;
      else leitor.disponivel = null;
    }
    return leitor.disponivel;
  }

  function apostaDeLinha(linha) {
    if (!linha || !linha.tip_id) return null;
    var odd = Number(linha.odd);
    var valor = Number(linha.valor);
    if (!Number.isFinite(odd) || odd <= 1 || !Number.isFinite(valor) || valor <= 0) return null;
    return {
      id: String(linha.id),
      tipId: String(linha.tip_id),
      odd: odd,
      stake: valor,
      criadoEm: linha.criado_em || new Date().toISOString()
    };
  }

  function migracaoIgnoradaGuardada(id) {
    try { return window.localStorage.getItem(CHAVE_MIGRACAO + id) === "1"; } catch (e) { return false; }
  }

  function limparEstadoLeitor(mensagem) {
    guardarSessaoLeitor(null);
    leitor.perfil = null;
    leitor.apostas = [];
    leitor.email = "";
    leitor.erroRede = false;
    leitor.migracaoIgnorada = false;
    if (mensagem) leitor.mensagem = { tipo: "erro", texto: mensagem };
    sincronizarEstadoLivro();
  }

  async function restaurarLeitor() {
    if (!leitor.sessao) return;
    leitor.carregando = true;
    try {
      var disponivel = await verificarContas();
      if (disponivel !== true) {
        leitor.perfil = null; leitor.apostas = []; leitor.email = "";
        leitor.erroRede = disponivel === null;
        if (!leitor.mensagem) {
          leitor.mensagem = disponivel === false
            ? { tipo: "erro", texto: "As contas de leitor ainda não estão ativas. Falta aplicar a migração supabase/migrations/20261228000005_contas_leitor.sql no Supabase." }
            : { tipo: "erro", texto: "Sem ligação à base de dados. Não foi possível carregar a tua conta." };
        }
        return;
      }
      var user = await pedirLeitor("/auth/v1/user");
      if (!user || !user.id) throw new Error("Sessão inválida.");
      var res = await Promise.all([
        pedirLeitor("/rest/v1/profiles?select=id,nome,banca_inicial,criado_em&id=eq." + encodeURIComponent(user.id)),
        pedirLeitor("/rest/v1/bets?select=id,tip_id,odd,valor,criado_em&order=criado_em.asc")
      ]);
      var perfil = Array.isArray(res[0]) && res[0][0] ? res[0][0] : null;
      if (!perfil) throw new Error("Perfil não encontrado. Contacta ocadernodeapostas@gmail.com.");
      leitor.email = String(user.email || "");
      leitor.perfil = {
        id: perfil.id,
        nome: perfil.nome || "",
        banca_inicial: Number(perfil.banca_inicial) || 200,
        criado_em: perfil.criado_em || ""
      };
      leitor.apostas = (Array.isArray(res[1]) ? res[1] : []).map(apostaDeLinha).filter(Boolean);
      leitor.erroRede = false;
      leitor.migracaoIgnorada = migracaoIgnoradaGuardada(leitor.perfil.id);
      leitor.mensagem = null;
    } catch (e) {
      var msg = e && e.message ? e.message : "erro desconhecido";
      if (/Sessão expirada/.test(msg) || (e && e.status === 401)) {
        limparEstadoLeitor("A sessão expirou. Pede um novo link de entrada.");
        mostrarAviso("A sessão expirou. Entra de novo em A minha conta.");
      } else {
        leitor.perfil = null; leitor.apostas = []; leitor.email = "";
        leitor.erroRede = true;
        leitor.mensagem = { tipo: "erro", texto: "Não foi possível carregar a tua conta: " + msg };
      }
    } finally {
      leitor.carregando = false;
      sincronizarEstadoLivro();
    }
  }

  async function tentarContaDeNovo() {
    leitor.mensagem = null;
    leitor.disponivel = null;
    if (leitor.sessao) {
      await restaurarLeitor();
    } else {
      await verificarContas();
    }
    render();
  }

  async function pedirLinkLeitor(email) {
    if (envioLink) return;
    var limpo = String(email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(limpo)) {
      leitor.mensagem = { tipo: "erro", texto: "Escreve um email válido." };
      render();
      return;
    }
    envioLink = true;
    leitor.mensagem = null;
    render();
    try {
      var alvo = location.origin + location.pathname;
      await pedirLeitor("/auth/v1/otp?redirect_to=" + encodeURIComponent(alvo), {
        method: "POST",
        semAuth: true,
        body: JSON.stringify({ email: limpo, create_user: true, data: {} })
      });
      leitor.mensagem = { tipo: "ok", texto: "Link enviado para " + limpo + ". Abre o email neste dispositivo e clica na ligação." };
    } catch (e) {
      var m = e.message || "erro desconhecido";
      if (/rate limit|only request this after|security purposes|too many/i.test(m)) m = "Demasiados pedidos seguidos. Espera um minuto e tenta outra vez.";
      else if (/invalid.*email|unable to validate email/i.test(m)) m = "Email inválido.";
      else if (/redirect/i.test(m)) m = "O endereço de retorno não está autorizado na Supabase (Authentication → URL Configuration → Redirect URLs).";
      leitor.mensagem = { tipo: "erro", texto: "Não foi possível enviar o link: " + m };
    } finally {
      envioLink = false;
    }
    render();
  }

  function sairLeitor() {
    if (leitor.sessao && leitor.sessao.access_token && API && KEY) {
      try {
        fetch(API + "/auth/v1/logout?scope=local", {
          method: "POST",
          headers: { apikey: KEY, Authorization: "Bearer " + leitor.sessao.access_token }
        }).catch(function () {});
      } catch (e) {}
    }
    guardarSessaoLeitor(null);
    leitor.perfil = null;
    leitor.apostas = [];
    leitor.email = "";
    leitor.erroRede = false;
    leitor.migracaoIgnorada = false;
    leitor.mensagem = { tipo: "ok", texto: "Saíste da conta. O Livro voltou a ficar guardado apenas neste navegador." };
    sincronizarEstadoLivro();
    render();
  }

  async function apagarContaLeitor() {
    if (!leitorAtivo() || contaOperacao) return;
    var resposta = await pedirTexto({
      titulo: "Apagar conta",
      mensagem: "Apagar a conta é definitivo: elimina o teu email, o perfil e todos os talões sincronizados. Os talões guardados apenas neste navegador também são apagados.\n\nEscreve APAGAR para confirmar:",
      campoRotulo: "Confirmação",
      placeholder: "APAGAR",
      confirmar: "Apagar conta",
      perigo: true
    });
    if (resposta === null) return;
    if (resposta.trim().toUpperCase() !== "APAGAR") {
      leitor.mensagem = { tipo: "erro", texto: "Confirmação inválida. A conta não foi apagada." };
      render();
      return;
    }
    contaOperacao = true;
    leitor.mensagem = { tipo: "ok", texto: "A apagar a conta…" };
    render();
    try {
      await pedirLeitor("/rest/v1/rpc/apagar_conta", { method: "POST", body: "{}" });
      guardarSessaoLeitor(null);
      leitor.perfil = null;
      leitor.apostas = [];
      leitor.email = "";
      leitor.erroRede = false;
      leitor.migracaoIgnorada = false;
      try {
        window.localStorage.removeItem(CHAVES.apostas);
        window.localStorage.removeItem(CHAVES.banca);
        window.localStorage.removeItem(CHAVE_RESULTADOS_ANTIGA);
      } catch (e) {}
      memoria[CHAVES.apostas] = "[]";
      memoria[CHAVES.banca] = "";
      sincronizarEstadoLivro();
      leitor.mensagem = { tipo: "ok", texto: "Conta apagada. Os teus dados foram eliminados." };
      if (location.hash !== "#/conta") location.hash = "#/conta";
    } catch (e) {
      if (/Sessão expirada/.test(e.message || "")) {
        limparEstadoLeitor("A sessão expirou. Pede um novo link para apagar a conta.");
      } else {
        leitor.mensagem = { tipo: "erro", texto: "Não foi possível apagar a conta: " + (e.message || "erro desconhecido") };
      }
    } finally {
      contaOperacao = false;
      render();
    }
  }

  function descarregarJson(nomeFicheiro, dados) {
    var blob = new Blob([JSON.stringify(dados, null, 2)], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = nomeFicheiro;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  async function exportarContaLeitor() {
    if (!leitorAtivo()) return;
    leitor.mensagem = { tipo: "ok", texto: "A preparar a exportação…" };
    render();
    try {
      var res = await Promise.all([
        pedirLeitor("/rest/v1/profiles?select=id,nome,banca_inicial,moeda,fuso,criado_em,atualizado_em&id=eq." + encodeURIComponent(leitor.perfil.id)),
        pedirLeitor("/rest/v1/bets?select=id,user_id,tip_id,odd,valor,criado_em&order=criado_em.asc")
      ]);
      var dados = {
        caderno: "O Caderno",
        exportadoEm: new Date().toISOString(),
        conta: {
          email: leitor.email,
          perfil: Array.isArray(res[0]) && res[0][0] ? res[0][0] : null
        },
        apostas: Array.isArray(res[1]) ? res[1] : []
      };
      descarregarJson("o-caderno-conta.json", dados);
      leitor.mensagem = { tipo: "ok", texto: "Dados da conta exportados em JSON." };
    } catch (e) {
      leitor.mensagem = { tipo: "erro", texto: "Não foi possível exportar: " + (e.message || "erro desconhecido") };
    }
    render();
  }

  function estadoLivroContaHTML() {
    if (leitorAtivo()) {
      return '<p class="livro-conta">Livro sincronizado com <strong>' + escaparHtml(leitor.email) + '</strong> · <a href="#/conta">A minha conta</a></p>';
    }
    if (leitor.sessao && leitor.erroRede) {
      return '<p class="livro-conta livro-conta--aviso">Sem ligação à conta: a mostrar o livro guardado neste navegador · <a href="#/conta">Tentar novamente</a></p>';
    }
    if (leitor.sessao && leitor.disponivel === false) {
      return '<p class="livro-conta livro-conta--aviso">Conta indisponível: falta aplicar a migração das contas de leitor no Supabase · <a href="#/conta">Ver detalhes</a></p>';
    }
    return '<p class="livro-conta">Livro guardado apenas neste navegador · <a href="#/conta">Entrar para sincronizar</a></p>';
  }

  function htmlAvisoMigracao(forcar) {
    if (!leitorAtivo() || migracaoEmCurso) return "";
    if (!forcar && leitor.migracaoIgnorada) return "";
    var locais = carregarApostas();
    if (!locais.length) return "";
    var n = locais.length;
    var texto = n === 1
      ? "<strong>Há 1 talão guardado neste navegador.</strong> Queres juntá-lo à tua conta para ficares com tudo num só Livro?"
      : "<strong>Há " + n + " talões guardados neste navegador.</strong> Queres juntá-los à tua conta para ficares com tudo num só Livro?";
    return '<div class="conta-migrar" role="status">' +
      '<p>' + texto + '</p>' +
      '<div class="conta-migrar-acoes">' +
        '<button class="botao botao--acento" type="button" data-migrar-locais' + (migracaoEmCurso ? " disabled" : "") + '>Migrar ' + (n === 1 ? "talão" : n + " talões") + '</button>' +
        (forcar && leitor.migracaoIgnorada ? "" : '<button class="botao botao--texto" type="button" data-dispensar-migracao>Manter só neste navegador</button>') +
      '</div>' +
    '</div>';
  }

  function dispensarMigracao() {
    if (!leitor.perfil) return;
    leitor.migracaoIgnorada = true;
    try { window.localStorage.setItem(CHAVE_MIGRACAO + leitor.perfil.id, "1"); } catch (e) {}
    render();
  }

  async function migrarLocais() {
    if (!leitorAtivo() || migracaoEmCurso) return;
    var locais = carregarApostas();
    if (!locais.length) { render(); return; }
    migracaoEmCurso = true;
    render();
    var migrados = 0, jaExistiam = 0, falhados = 0, erroDetalhe = "";
    try {
      var remotasAgora = await pedirLeitor("/rest/v1/bets?select=id,tip_id,odd,valor,criado_em&order=criado_em.asc");
      leitor.apostas = (Array.isArray(remotasAgora) ? remotasAgora : []).map(apostaDeLinha).filter(Boolean);
    } catch (e) { /* usa o estado já carregado */ }

    function jaExiste(local) {
      var tLocal = Date.parse(local.criadoEm) || 0;
      return leitor.apostas.some(function (r) {
        if (r.tipId !== local.tipId) return false;
        if (Math.abs(r.odd - local.odd) > 0.0006) return false;
        if (Math.abs(r.stake - local.stake) > 0.006) return false;
        var tRem = Date.parse(r.criadoEm) || 0;
        if (tLocal && tRem) return Math.abs(tRem - tLocal) < 1000;
        return r.id === local.id;
      });
    }

    var restantes = [];
    for (var i = 0; i < locais.length; i++) {
      var local = locais[i];
      if (jaExiste(local)) { jaExistiam += 1; continue; }
      var corpo = { tip_id: local.tipId, odd: local.odd, valor: local.stake };
      if (local.criadoEm) corpo.criado_em = local.criadoEm;
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(local.id)) corpo.id = local.id;
      try {
        var criada = await pedirLeitor("/rest/v1/bets?select=id,tip_id,odd,valor,criado_em", {
          method: "POST",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify(corpo)
        });
        var linha = Array.isArray(criada) ? criada[0] : criada;
        if (linha) {
          var convertida = apostaDeLinha(linha);
          if (convertida) leitor.apostas.push(convertida);
        }
        migrados += 1;
      } catch (e) {
        if (e && (e.code === "23505" || e.status === 409)) { jaExistiam += 1; continue; }
        if (/Sessão expirada/.test((e && e.message) || "") || (e && e.status === 401)) {
          migracaoEmCurso = false;
          limparEstadoLeitor("A sessão expirou. Entra de novo para migrar os talões.");
          render();
          return;
        }
        falhados += 1;
        if (!erroDetalhe) {
          erroDetalhe = e && e.code === "42501"
            ? "o palpite já não está publicado"
            : ((e && e.message) || "erro desconhecido");
        }
        restantes.push(local);
      }
    }

    var bancaMigrada = false;
    if (falhados === 0) {
      var bancaLocal = parseFloat(ler(CHAVES.banca));
      if (Number.isFinite(bancaLocal) && bancaLocal > 0 && Math.abs(bancaLocal - leitor.perfil.banca_inicial) > 0.005) {
        try {
          var atualizado = await pedirLeitor("/rest/v1/profiles?id=eq." + encodeURIComponent(leitor.perfil.id) + "&select=id,nome,banca_inicial,criado_em", {
            method: "PATCH",
            headers: { Prefer: "return=representation" },
            body: JSON.stringify({ banca_inicial: bancaLocal })
          });
          var perfilNovo = Array.isArray(atualizado) ? atualizado[0] : atualizado;
          if (perfilNovo) leitor.perfil.banca_inicial = Number(perfilNovo.banca_inicial) || leitor.perfil.banca_inicial;
          bancaMigrada = true;
        } catch (e) { /* a banca local fica guardada para nova tentativa */ }
      } else {
        bancaMigrada = true;
      }
    }

    gravar(CHAVES.apostas, JSON.stringify(restantes));
    if (restantes.length === 0 && bancaMigrada) gravar(CHAVES.banca, String(leitor.perfil.banca_inicial));
    migracaoEmCurso = false;
    if (falhados === 0) {
      var partes = [];
      if (migrados > 0) partes.push(migrados === 1 ? "1 talão migrado para a tua conta" : migrados + " talões migrados para a tua conta");
      if (jaExistiam > 0) partes.push(jaExistiam === 1 ? "1 já estava na conta" : jaExistiam + " já estavam na conta");
      leitor.mensagem = {
        tipo: "ok",
        texto: (partes.length ? partes.join("; ") : "Não havia talões para migrar") + "."
      };
    } else {
      var resumo = [];
      if (migrados > 0) resumo.push(migrados === 1 ? "1 talão migrado" : migrados + " talões migrados");
      if (jaExistiam > 0) resumo.push(jaExistiam === 1 ? "1 já estava na conta" : jaExistiam + " já estavam na conta");
      resumo.push((falhados === 1 ? "1 talão falhou" : falhados + " talões falharam") + (erroDetalhe ? " (" + erroDetalhe + ")" : ""));
      leitor.mensagem = {
        tipo: "erro",
        texto: resumo.join("; ") + ". " + (falhados === 1 ? "O talão que falhou ficou" : "Os que falharam ficaram") + " neste navegador."
      };
    }
    sincronizarEstadoLivro();
    render();
    mostrarAviso(leitor.mensagem.texto);
  }

  function htmlMensagemConta() {
    if (!leitor.mensagem) return "";
    var ok = leitor.mensagem.tipo === "ok";
    return '<div class="conta-mensagem ' + (ok ? "conta-mensagem--ok" : "conta-mensagem--erro") + '" role="' + (ok ? "status" : "alert") + '">' +
      escaparHtml(leitor.mensagem.texto) + '</div>';
  }

  function vistaContaConteudo() {
    document.title = "A minha conta — O Caderno";
    var cabeca = '<div class="vista-cabeca"><h1>A minha conta</h1>' +
      '<p class="kicker">' + (leitorAtivo() ? escaparHtml(leitor.email) : "Conta de leitor · opcional") + '</p></div>';

    if (!API || !KEY) {
      return cabeca + '<div class="vazio"><p>As contas de leitor precisam da base de dados configurada. Sem conta, o Livro continua a funcionar neste navegador.</p></div>';
    }
    if (leitor.disponivel === false) {
      return cabeca + '<div class="vazio"><p><strong>Contas de leitor indisponíveis.</strong> Falta aplicar a migração <code>supabase/migrations/20261228000005_contas_leitor.sql</code> no Supabase.</p><p>Entretanto, o Livro continua a funcionar neste navegador. <a href="#/livro">Ir para o Livro</a>.</p></div>';
    }
    if (leitor.disponivel === null) {
      return cabeca + '<div class="vazio"><p>Não foi possível confirmar o estado das contas de leitor. Verifica a ligação e tenta novamente.</p>' +
        '<p><button class="botao" type="button" data-tentar-conta>Tentar novamente</button></p></div>';
    }
    var msg = htmlMensagemConta();
    if (leitor.carregando) {
      return cabeca + msg + '<div class="vazio"><p class="kicker">A validar a sessão…</p></div>';
    }
    if (!leitorAtivo()) {
      return cabeca + msg +
        '<section class="conta-cartao">' +
          '<h2>Entrar com uma ligação mágica</h2>' +
          '<p>Sem conta, o Livro fica guardado apenas neste navegador. Com conta, os talões e a banca acompanham-te em qualquer dispositivo.</p>' +
          '<p>Escreve o teu email e recebes uma ligação de entrada. Não há palavras-passe nem dados de pagamento.</p>' +
          '<form class="conta-form" id="conta-form" novalidate>' +
            '<label for="conta-email">Email</label>' +
            '<div class="conta-form-linha">' +
              '<input id="conta-email" name="email" type="email" inputmode="email" autocomplete="email" spellcheck="false" placeholder="nome@exemplo.pt" required' + (envioLink ? " disabled" : "") + '>' +
              '<button class="botao botao--acento" type="submit"' + (envioLink ? " disabled" : "") + '>' + (envioLink ? "A enviar…" : "Receber ligação") + '</button>' +
            '</div>' +
            '<p class="campo-ajuda">Só para maiores de 18 anos. Ao entrar aceitas os <a href="#/termos">Termos</a> e a <a href="#/privacidade">Política de Privacidade</a>.</p>' +
          '</form>' +
        '</section>' +
        '<p class="conta-nota">O Caderno nunca te pede dados de pagamento. Podes sair ou apagar a conta a qualquer momento.</p>';
    }
    var criada = leitor.perfil.criado_em ? fmtDataCurta.format(new Date(leitor.perfil.criado_em)) : "";
    return cabeca + msg +
      htmlAvisoMigracao(true) +
      '<section class="conta-cartao">' +
        '<h2>Conta sincronizada</h2>' +
        '<dl class="dados conta-dados">' +
          '<div class="dado"><dt>Email</dt><span class="pontos" aria-hidden="true"></span><dd>' + escaparHtml(leitor.email) + '</dd></div>' +
          '<div class="dado"><dt>Talões</dt><span class="pontos" aria-hidden="true"></span><dd>' + apostas.length + '</dd></div>' +
          '<div class="dado"><dt>Banca inicial</dt><span class="pontos" aria-hidden="true"></span><dd>' + fmtEur(Number(leitor.perfil.banca_inicial) || 200) + '</dd></div>' +
          (criada ? '<div class="dado"><dt>Conta criada</dt><span class="pontos" aria-hidden="true"></span><dd>' + criada + '</dd></div>' : "") +
        '</dl>' +
        '<p>O teu Livro é sincronizado com esta conta: os talões registados num dispositivo aparecem nos outros, e os resultados vêm dos palpites publicados.</p>' +
        '<div class="conta-acoes">' +
          '<button class="botao" type="button" data-exportar-conta' + (contaOperacao ? " disabled" : "") + '>Exportar os meus dados</button>' +
          '<button class="botao botao--texto" type="button" data-sair-conta' + (contaOperacao ? " disabled" : "") + '>Sair da conta</button>' +
          '<button class="botao botao--texto botao--perigo" type="button" data-apagar-conta' + (contaOperacao ? " disabled" : "") + '>Apagar conta</button>' +
        '</div>' +
        '<p class="campo-ajuda">“Apagar conta” elimina o email, o perfil e todos os talões sincronizados. É definitivo.</p>' +
      '</section>';
  }

  function vistaConta() {
    return vistaContaConteudo() +
      '<p class="conta-nota conta-nota--admin"><a href="admin.html">Abrir administração</a></p>';
  }

  function atualizarBotaoConta() {
    if (!el.botaoConta) return;
    if (leitorAtivo()) {
      el.botaoConta.textContent = "A minha conta";
      el.botaoConta.setAttribute("aria-label", "A minha conta (" + leitor.email + ")");
    } else {
      el.botaoConta.textContent = "Entrar";
      el.botaoConta.setAttribute("aria-label", "Entrar na conta de leitor");
    }
  }

  /* ---------- Navegação e contador ---------- */

  function marcarNav(chave) {
    document.querySelectorAll("[data-nav]").forEach(function (a) {
      if (a.getAttribute("data-nav") === chave) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
  }

  function atualizarContador() {
    var n = apostas.filter(function (a) { return !infoAposta(a).calculo.liquidada; }).length;
    el.contador.hidden = n === 0;
    el.contador.textContent = String(n);
    var link = el.contador.parentElement;
    if (link) link.setAttribute("aria-label", n === 0 ? "O Livro" : "O Livro, " + n + " em aberto");
  }

  function atualizarAvisoGlobal(esconder) {
    if (!el.avisoGlobal) return;
    var aviso = DEFINICOES.aviso_global;
    if (esconder || !aviso.ativo || !aviso.texto) {
      el.avisoGlobal.hidden = true;
      el.avisoGlobal.innerHTML = "";
      el.avisoGlobal.classList.remove("aviso-global--destaque");
      return;
    }
    el.avisoGlobal.classList.toggle("aviso-global--destaque", aviso.nivel === "destaque");
    el.avisoGlobal.innerHTML = '<span class="aviso-global-selo">Aviso</span>' +
      '<span class="aviso-global-texto">' + escaparHtml(aviso.texto) + "</span>";
    el.avisoGlobal.hidden = false;
  }

  function vistaManutencao() {
    var m = DEFINICOES.manutencao;
    document.title = "Em manutenção — O Caderno";
    return '' +
      '<div class="vista-cabeca"><h1>' + escaparHtml(m.titulo) + '</h1><p class="kicker">Manutenção</p></div>' +
      '<div class="manutencao-cartao">' +
        '<p class="manutencao-texto">' + escaparHtml(m.texto).replace(/\r?\n/g, "<br>") + "</p>" +
        '<p class="manutencao-nota">O site público volta assim que a manutenção terminar. A área de administração continua disponível para os autores.</p>' +
        '<p class="manutencao-nota"><a href="admin.html">Entrar na administração</a></p>' +
      "</div>";
  }

  function render() {
    if (!pronta) return;
    atualizarBotaoConta();
    // Em manutenção o site público mostra só a página de manutenção (cabeçalho e
    // rodapé mantêm-se). O /admin continua a funcionar normalmente.
    if (DEFINICOES.manutencao.ativa) {
      atualizarAvisoGlobal(true);
      el.conteudo.innerHTML = vistaManutencao();
      marcarNav("");
      atualizarContador();
      return;
    }
    atualizarAvisoGlobal(false);
    var hash = location.hash && location.hash.indexOf("#/") === 0 ? location.hash.slice(2) : "";
    var partes = hash.split("/").filter(Boolean);
    var vista = partes[0] || "hoje";
    var html, ativo = "";
    palpiteAlvoAtual = "";

    if (vista === "hoje") { html = vistaEdicao(null); ativo = "edicao"; }
    else if (vista === "edicao") {
      var numero = parseInt(partes[1], 10);
      if (Number.isFinite(numero)) { html = vistaEdicao(numero); ativo = "edicao"; }
      else { html = naoEncontradaHTML("Edição inválida."); }
    }
    else if (vista === "palpite") {
      var idPalpite = "";
      try { idPalpite = decodeURIComponent(partes[1] || ""); } catch (e) { idPalpite = partes[1] || ""; }
      if (modalidadeDaURL()) definirModalidadeURL("");
      var encontrado = idPalpite ? encontrarPalpitePorId(idPalpite) : null;
      if (encontrado) {
        html = vistaEdicao(encontrado.ed.numero, idPalpite);
        ativo = "edicao";
        palpiteAlvoAtual = idPalpite;
      } else {
        html = palpiteIndisponivelHTML();
        ativo = "edicao";
      }
    }
    else if (vista === "arquivo") { html = vistaArquivo(); ativo = "arquivo"; }
    else if (vista === "autores") { html = vistaAutores(); ativo = "autores"; }
    else if (vista === "autor") {
      var slugAutor = "";
      try { slugAutor = decodeURIComponent(partes[1] || ""); } catch (e) { slugAutor = ""; }
      if (slugAutor) { html = vistaAutor(slugAutor); ativo = "autores"; }
      else { html = naoEncontradaHTML("Autor inválido."); ativo = "autores"; }
    }
    else if (vista === "livro") { html = vistaLivro(); ativo = "livro"; }
    else if (vista === "conta") { html = vistaConta(); ativo = ""; }
    else if (vista === "expediente") { html = vistaExpediente(); ativo = "expediente"; }
    else if (vista === "termos" || vista === "privacidade" || vista === "jogo-responsavel") {
      html = vistaLegal(vista); ativo = "expediente";
    }
    else { html = naoEncontradaHTML("Esta página não existe."); }

    el.conteudo.innerHTML = html;
    marcarNav(ativo);
    atualizarContador();
    if (palpiteAlvoAtual) aplicarFocoPalpite(palpiteAlvoAtual);
  }

  /* ---------- Tema ---------- */

  function aplicarBotaoTema() {
    var escuro = document.documentElement.getAttribute("data-tema") === "escuro";
    el.botaoTema.textContent = escuro ? "Página clara" : "Página escura";
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", escuro ? "#16130f" : "#f2ecdf");
  }

  el.botaoTema.addEventListener("click", function () {
    var escuro = document.documentElement.getAttribute("data-tema") === "escuro";
    if (escuro) {
      document.documentElement.removeAttribute("data-tema");
      gravar(CHAVES.tema, "claro");
    } else {
      document.documentElement.setAttribute("data-tema", "escuro");
      gravar(CHAVES.tema, "escuro");
    }
    aplicarBotaoTema();
  });

  /* Faixa discreta e persistente quando o site cai para a cópia estática data.js. */
  function atualizarFaixaCopia(ativa) {
    if (!el.faixaCopia) return;
    if (!ativa) {
      el.faixaCopia.hidden = true;
      el.faixaCopia.textContent = "";
      return;
    }
    var estatico = window.CADERNO_DATA || {};
    var texto = "Sem ligação à base de dados. Cópia de emergência";
    var quando = estatico.atualizadoEm ? new Date(estatico.atualizadoEm) : null;
    if (quando && Number.isFinite(quando.getTime())) {
      texto += " de " + fmtDataCurta.format(quando);
    }
    texto += " — pode estar desatualizada.";
    el.faixaCopia.textContent = texto;
    el.faixaCopia.hidden = false;
  }

  /* ---------- Aviso ---------- */

  var temporizadorAviso = null;
  function mostrarAviso(texto) {
    el.aviso.textContent = texto;
    el.aviso.classList.add("visivel");
    window.clearTimeout(temporizadorAviso);
    temporizadorAviso = window.setTimeout(function () { el.aviso.classList.remove("visivel"); }, 2800);
  }

  /* ---------- Talão: formulário, prévia, recibo ---------- */

  function novoId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
    return "t-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }

  function abrirTalao(tipId) {
    var info = todasTips.get(tipId);
    if (!info) return;
    if (estadoTip(info.tip) !== "pendente") {
      mostrarAviso("Este palpite já foi liquidado.");
      return;
    }
    if (eventoComecou(info.tip)) {
      mostrarAviso("O evento já começou. O registo está encerrado.");
      return;
    }
    if (!edicaoAceitaRegistos(info.edicao)) {
      mostrarAviso("O registo neste palpite já está encerrado.");
      return;
    }
    talao = { tipId: tipId };
    var tip = info.tip;
    var existentes = apostasDoPalpite(tipId);
    var avisoRepetido = "";
    if (existentes.length) {
      var linhasRepetidas = existentes.map(function (a) {
        var quando = fmtDataCurta.format(new Date(a.criadoEm)) + ", " + fmtHora.format(new Date(a.criadoEm));
        var leitura = "odd " + fmtOdd(a.odd) + " · " + fmtEur(a.stake) + " · " + quando;
        return '<li>' +
          '<span class="talao-repetido-dados">' + escaparHtml(leitura) + '</span>' +
          '<button class="botao botao--texto" type="button" data-editar-talao-existente="' + escaparHtml(a.id) + '" ' +
            'aria-label="Editar talão de ' + escaparHtml(fmtEur(a.stake)) + ' a odd ' + escaparHtml(fmtOdd(a.odd)) + ' registado em ' + escaparHtml(quando) + '">Editar este talão</button>' +
        '</li>';
      }).join("");
      avisoRepetido = '' +
        '<section class="talao-repetido" aria-label="Talões já registados neste palpite">' +
          '<p class="talao-repetido-titulo">Já tens ' + escaparHtml(textoQuantidadeTalao(existentes.length)) + ' neste palpite</p>' +
          '<ul class="talao-repetido-lista">' + linhasRepetidas + '</ul>' +
          '<p class="talao-repetido-ajuda">' +
            (existentes.length === 1
              ? "Podes editar a odd ou o valor do talão que já tens, ou confirmar para registar um segundo talão."
              : "Podes editar a odd ou o valor de qualquer talão que já tens, ou confirmar para registar outro talão.") +
          '</p>' +
        '</section>';
    }

    el.dialogoCorpo.innerHTML = '' +
      '<div class="dialogo-topo">' +
        '<span class="kicker kicker--acento">Talão de registo</span>' +
        '<button class="dialogo-fechar" type="button" data-fechar-dialogo>Fechar</button>' +
      '</div>' +
      '<h2 id="dlg-titulo" tabindex="-1">Palpite n.º ' + escaparHtml(tip.id) + '</h2>' +
      '<p class="dialogo-sub">' + escaparHtml(tip.evento) + ' · ' + escaparHtml(tip.competicao) + '</p>' +
      '<p class="dialogo-nota">Registo pessoal: fica no teu Livro. O Caderno não recebe apostas nem intermedeia pagamentos.</p>' +
      avisoRepetido +
      '<div class="talao-resumo">' +
        '<div><span>Seleção</span> <strong>' + escaparHtml(tip.selecao) + '</strong></div>' +
        '<div><span>Mercado</span> ' + escaparHtml(tip.mercado) + '</div>' +
        '<div><span>Odd de referência</span> ' + escaparHtml(fmtOdd(tip.odd)) + ' <span>· publicada às ' + escaparHtml(tip.horaRef) + '</span></div>' +
      '</div>' +
      '<div class="campos">' +
        '<div class="campo">' +
          '<label for="campo-odd">Odd que apanhaste</label>' +
          '<input id="campo-odd" name="odd" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" value="' + escaparHtml(fmtOdd(tip.odd)) + '" aria-describedby="ajuda-odd">' +
          '<span class="campo-ajuda" id="ajuda-odd">A que tens no boletim.</span>' +
        '</div>' +
        '<div class="campo">' +
          '<label for="campo-valor">Valor da aposta (€)</label>' +
          '<input id="campo-valor" name="valor" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" value="10" aria-describedby="ajuda-valor">' +
          '<span class="campo-ajuda" id="ajuda-valor">Sai da tua banca.</span>' +
        '</div>' +
      '</div>' +
      '<div class="atalhos-valor" role="group" aria-label="Valores rápidos">' +
        '<span class="kicker">Rápido</span>' +
        [5, 10, 20, 50].map(function (v) {
          return '<button class="atalho" type="button" data-stake="' + v + '">' + v + ' €</button>';
        }).join("") +
      '</div>' +
      '<div class="previa" id="previa" aria-live="polite"></div>' +
      '<p class="erro" id="erro-talao" role="alert"></p>' +
      '<div class="dialogo-acoes">' +
        '<button class="botao botao--texto" type="button" data-fechar-dialogo>Cancelar</button>' +
        '<button class="botao botao--acento" type="button" data-confirmar>' +
          (existentes.length ? "Registar outro talão" : "Confirmar talão") + '</button>' +
      '</div>';

    if (typeof el.dialogo.showModal === "function") el.dialogo.showModal();
    else el.dialogo.setAttribute("open", "");

    atualizarPrevia();
    if (existentes.length) {
      var botaoEditarExistente = el.dialogoCorpo.querySelector("[data-editar-talao-existente]");
      if (botaoEditarExistente) botaoEditarExistente.focus({ preventScroll: true });
    } else {
      var campoValor = el.dialogoCorpo.querySelector("#campo-valor");
      if (campoValor) { campoValor.focus({ preventScroll: true }); campoValor.select(); }
    }
  }

  function lerCamposTalao() {
    var oddEl = el.dialogoCorpo.querySelector("#campo-odd");
    var valorEl = el.dialogoCorpo.querySelector("#campo-valor");
    return {
      oddEl: oddEl, valorEl: valorEl,
      odd: oddEl ? parseNumero(oddEl.value) : NaN,
      valor: valorEl ? parseNumero(valorEl.value) : NaN
    };
  }

  function atualizarPrevia() {
    var previa = el.dialogoCorpo.querySelector("#previa");
    if (!previa) return;
    var c = lerCamposTalao();
    if (c.odd >= 1.01 && c.valor > 0) {
      var retorno = c.valor * c.odd;
      var lucro = c.valor * (c.odd - 1);
      previa.innerHTML = '' +
        '<div class="previa-linha"><span>Retorno potencial</span><strong>' + fmtEur(retorno) + '</strong></div>' +
        '<div class="previa-linha previa-linha--total"><span>Lucro se ganhar</span><strong>+' + fmtEur(lucro) + '</strong></div>';
    } else {
      previa.innerHTML = '' +
        '<div class="previa-linha"><span>Retorno potencial</span><strong>—</strong></div>' +
        '<div class="previa-linha previa-linha--total"><span>Lucro se ganhar</span><strong>—</strong></div>';
    }
  }

  function confirmarTalao() {
    if (!talao || envioTalao) return;
    var infoTalao = todasTips.get(talao.tipId);
    if (!infoTalao || !registoAberto(infoTalao.tip, infoTalao.edicao)) {
      if (el.dialogo.open) el.dialogo.close();
      talao = null;
      render();
      mostrarAviso("O registo neste palpite já está encerrado.");
      return;
    }
    var c = lerCamposTalao();
    var erro = el.dialogoCorpo.querySelector("#erro-talao");
    if (!(c.odd >= 1.01 && c.odd <= 1000)) {
      if (erro) erro.textContent = "A odd tem de ser um número igual ou superior a 1,01.";
      if (c.oddEl) c.oddEl.focus();
      return;
    }
    if (!(c.valor > 0) || c.valor > 1000000) {
      if (erro) erro.textContent = "O valor da aposta tem de ser maior do que zero.";
      if (c.valorEl) c.valorEl.focus();
      return;
    }
    var aposta = {
      id: novoId(),
      tipId: talao.tipId,
      odd: cents(c.odd),
      stake: cents(c.valor),
      criadoEm: new Date().toISOString()
    };
    if (!leitorAtivo()) {
      apostas.push(aposta);
      guardarApostas();
      mostrarRecibo(aposta);
      render();
      return;
    }
    // Com conta: guardar na base de dados (o Livro sincroniza-se a partir daí).
    envioTalao = true;
    var botoes = el.dialogoCorpo.querySelectorAll("[data-confirmar]");
    botoes.forEach(function (b) { b.disabled = true; b.textContent = "A guardar…"; });
    pedirLeitor("/rest/v1/bets?select=id,tip_id,odd,valor,criado_em", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ tip_id: aposta.tipId, odd: aposta.odd, valor: aposta.stake, criado_em: aposta.criadoEm })
    }).then(function (resposta) {
      envioTalao = false;
      var linha = Array.isArray(resposta) ? resposta[0] : resposta;
      var guardada = linha ? apostaDeLinha(linha) : null;
      if (!guardada) throw new Error("Resposta inválida da base de dados.");
      leitor.apostas.push(guardada);
      sincronizarEstadoLivro();
      mostrarRecibo(guardada);
      render();
      mostrarAviso("Talão guardado na tua conta.");
    }, function (e) {
      envioTalao = false;
      var msg = e && e.message ? e.message : "erro desconhecido";
      if (/Sessão expirada/.test(msg) || (e && e.status === 401)) {
        envioTalao = false;
        if (el.dialogo.open) el.dialogo.close();
        limparEstadoLeitor("A sessão expirou. Pede um novo link de entrada.");
        if (location.hash !== "#/conta") location.hash = "#/conta";
        render();
        return;
      }
      if (e && e.code === "42501") msg = "O palpite já não está disponível para registo.";
      var erroEl = el.dialogoCorpo.querySelector("#erro-talao");
      if (erroEl) erroEl.textContent = "Não foi possível guardar na conta: " + msg;
      botoes.forEach(function (b) { b.disabled = false; b.textContent = rotuloConfirmarTalao(talao ? talao.tipId : ""); });
    }).catch(function (e) {
      envioTalao = false;
      var erroEl = el.dialogoCorpo.querySelector("#erro-talao");
      if (erroEl) erroEl.textContent = "Não foi possível guardar na conta: " + ((e && e.message) || "erro desconhecido");
      botoes.forEach(function (b) { b.disabled = false; b.textContent = rotuloConfirmarTalao(talao ? talao.tipId : ""); });
    });
  }

  function linhaRecibo(rotulo, valor, forte) {
    return '<div class="talao-linha' + (forte ? " talao-linha--forte" : "") + '"><dt>' + escaparHtml(rotulo) + '</dt>' +
      '<span class="pontos" aria-hidden="true"></span><dd>' + escaparHtml(valor) + '</dd></div>';
  }

  function mostrarRecibo(aposta) {
    var d = infoAposta(aposta);
    var tip = d.info ? d.info.tip : null;
    el.dialogoCorpo.innerHTML = '' +
      '<div class="dialogo-topo">' +
        '<span class="kicker kicker--acento">Talão registado</span>' +
        '<button class="dialogo-fechar" type="button" data-fechar-dialogo>Fechar</button>' +
      '</div>' +
      '<div class="talao-recibo">' +
        '<div class="talao-recibo-cabeca">' +
          '<span class="marca-recibo">O Caderno<span style="color:var(--acento)">.</span></span>' +
          '<span>Talão de registo · ' + escaparHtml(fmtDataCurta.format(new Date(aposta.criadoEm))) + ', ' + escaparHtml(fmtHora.format(new Date(aposta.criadoEm))) + '</span>' +
        '</div>' +
        '<h2 id="dlg-titulo" tabindex="-1">Palpite n.º ' + escaparHtml(tip ? tip.id : "?") + '</h2>' +
        '<dl class="talao-recibo-dados">' +
          linhaRecibo("Autor", d.info ? autorDeEdicao(d.info.edicao).nome : "—") +
          linhaRecibo("Evento", tip ? tip.evento : "—") +
          linhaRecibo("Seleção", tip ? tip.selecao : "—") +
          linhaRecibo("Mercado", tip ? tip.mercado : "—") +
          linhaRecibo("Odd registada", fmtOdd(aposta.odd)) +
          linhaRecibo("Valor", fmtEur(aposta.stake)) +
          linhaRecibo("Retorno potencial", fmtEur(d.calculo.retorno), true) +
        '</dl>' +
        '<div class="picotado" aria-hidden="true"></div>' +
        '<div class="talao-selo"><span class="selo selo--' + escaparHtml(d.selo.classe) + '">' + escaparHtml(d.selo.selo) + '</span></div>' +
        '<p class="talao-nota">Guarda este talão no teu Livro. Não é um bilhete de aposta nem um comprovativo de pagamento.</p>' +
      '</div>' +
      '<div class="dialogo-acoes" style="margin-top:1rem">' +
        '<button class="botao botao--texto" type="button" data-fechar-dialogo>Fechar</button>' +
        '<button class="botao" type="button" data-ir-livro>Ver no Livro →</button>' +
      '</div>';
    var titulo = el.dialogoCorpo.querySelector("#dlg-titulo");
    if (titulo) titulo.focus({ preventScroll: true });
  }

  /* ---------- Livro: editar, remover, exportar, banca ---------- */

  function abrirDialogoEditarTalao(aposta, d) {
    return new Promise(function (resolve) {
      var tip = d.info ? d.info.tip : null;
      var dialog = document.createElement("dialog");
      dialog.id = "dialogo-editar-talao";
      dialog.className = "dialogo dialogo-acao dialogo-editar";
      dialog.setAttribute("aria-labelledby", "dlg-editar-titulo");
      var sub = tip
        ? "Palpite n.º " + escaparHtml(tip.id) + " · " + escaparHtml(tip.evento)
        : "Palpite removido";
      dialog.innerHTML = '' +
        '<div class="dialogo-corpo">' +
          '<div class="dialogo-topo"><span class="kicker kicker--acento">Editar talão</span>' +
          '<button class="dialogo-fechar" type="button" data-editar-cancelar>Fechar</button></div>' +
          '<h2 id="dlg-editar-titulo" tabindex="-1">Alterar odd ou valor</h2>' +
          '<p class="dialogo-sub">' + sub + '</p>' +
          '<div class="campos">' +
            '<div class="campo">' +
              '<label for="editar-odd">Odd que apanhaste</label>' +
              '<input id="editar-odd" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" value="' + escaparHtml(fmtOdd(aposta.odd)) + '">' +
              '<span class="campo-ajuda">A que tens no boletim.</span>' +
            '</div>' +
            '<div class="campo">' +
              '<label for="editar-valor">Valor da aposta (€)</label>' +
              '<input id="editar-valor" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" value="' + escaparHtml(fmtMoedaInput(aposta.stake)) + '">' +
              '<span class="campo-ajuda">Sai da tua banca.</span>' +
            '</div>' +
          '</div>' +
          '<div class="previa" id="previa-editar" aria-live="polite"></div>' +
          '<p class="erro" id="erro-editar" role="alert"></p>' +
          '<div class="dialogo-acoes">' +
            '<button class="botao botao--texto" type="button" data-editar-cancelar>Cancelar</button>' +
            '<button class="botao botao--acento" type="button" data-editar-confirmar>Guardar alterações</button>' +
          '</div>' +
        '</div>';
      var oddEl = dialog.querySelector("#editar-odd");
      var valorEl = dialog.querySelector("#editar-valor");
      var erroEl = dialog.querySelector("#erro-editar");
      var previaEl = dialog.querySelector("#previa-editar");
      var fechado = false;

      function fechar(resultado) {
        if (fechado) return;
        fechado = true;
        try { if (dialog.open) dialog.close(); } catch (e) {}
        if (dialog.parentNode) dialog.parentNode.removeChild(dialog);
        resolve(resultado);
      }

      function atualizarPrevia() {
        if (!previaEl) return;
        var odd = oddEl ? parseNumero(oddEl.value) : NaN;
        var valor = valorEl ? parseNumero(valorEl.value) : NaN;
        if (odd >= 1.01 && valor > 0) {
          previaEl.innerHTML = '' +
            '<div class="previa-linha"><span>Retorno potencial</span><strong>' + fmtEur(valor * odd) + '</strong></div>' +
            '<div class="previa-linha previa-linha--total"><span>Lucro se ganhar</span><strong>+' + fmtEur(valor * (odd - 1)) + '</strong></div>';
        } else {
          previaEl.innerHTML = '' +
            '<div class="previa-linha"><span>Retorno potencial</span><strong>-</strong></div>' +
            '<div class="previa-linha previa-linha--total"><span>Lucro se ganhar</span><strong>-</strong></div>';
        }
      }

      dialog.addEventListener("input", atualizarPrevia);
      dialog.addEventListener("click", function (ev) {
        if (ev.target === dialog || (ev.target.closest && ev.target.closest("[data-editar-cancelar]"))) {
          fechar(null);
        } else if (ev.target.closest && ev.target.closest("[data-editar-confirmar]")) {
          var odd = oddEl ? parseNumero(oddEl.value) : NaN;
          var valor = valorEl ? parseNumero(valorEl.value) : NaN;
          if (!(odd >= 1.01 && odd <= 1000)) {
            if (erroEl) erroEl.textContent = "A odd tem de ser um número igual ou superior a 1,01.";
            if (oddEl) oddEl.focus();
            return;
          }
          if (!(valor > 0) || valor > 1000000) {
            if (erroEl) erroEl.textContent = "O valor da aposta tem de ser maior do que zero.";
            if (valorEl) valorEl.focus();
            return;
          }
          fechar({ odd: cents(odd), stake: cents(valor) });
        }
      });
      dialog.addEventListener("cancel", function (ev) {
        ev.preventDefault();
        fechar(null);
      });
      document.body.appendChild(dialog);
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
      atualizarPrevia();
      if (valorEl) { valorEl.focus(); valorEl.select(); }
    });
  }

  async function editarAposta(id) {
    var aposta = apostas.find(function (a) { return a.id === id; });
    if (!aposta) return;
    var d = infoAposta(aposta);
    if (!d.info) { mostrarAviso("Este palpite já não está disponível."); return; }
    if (!registoAberto(d.info.tip, d.info.edicao)) {
      mostrarAviso(eventoComecou(d.info.tip)
        ? "O evento já começou. Não é possível editar este talão."
        : "O prazo para editar este talão já terminou.");
      return;
    }
    var novo = await abrirDialogoEditarTalao(aposta, d);
    if (!novo) return;
    if (Math.abs(novo.odd - aposta.odd) < 0.0006 && Math.abs(novo.stake - aposta.stake) < 0.006) {
      mostrarAviso("O talão não mudou.");
      return;
    }
    if (!leitorAtivo()) {
      aposta.odd = novo.odd;
      aposta.stake = novo.stake;
      guardarApostas();
      render();
      mostrarAviso("Talão atualizado.");
      return;
    }
    try {
      var resposta = await pedirLeitor("/rest/v1/bets?id=eq." + encodeURIComponent(aposta.id) + "&select=id,tip_id,odd,valor,criado_em", {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ odd: novo.odd, valor: novo.stake })
      });
      var linha = Array.isArray(resposta) ? resposta[0] : resposta;
      var atualizada = linha ? apostaDeLinha(linha) : null;
      if (!atualizada) throw new Error("Resposta inválida da base de dados.");
      for (var i = 0; i < leitor.apostas.length; i++) {
        if (leitor.apostas[i].id === aposta.id) { leitor.apostas[i] = atualizada; break; }
      }
      sincronizarEstadoLivro();
      render();
      mostrarAviso("Talão atualizado.");
    } catch (e) {
      if (/Sessão expirada/.test((e && e.message) || "") || (e && e.status === 401)) {
        limparEstadoLeitor("A sessão expirou. Pede um novo link de entrada.");
        if (location.hash !== "#/conta") location.hash = "#/conta";
        render();
        return;
      }
      mostrarAviso("Não foi possível atualizar o talão: " + ((e && e.message) || "erro desconhecido"));
    }
  }

  async function removerAposta(id) {
    var aposta = apostas.find(function (a) { return a.id === id; });
    if (!aposta) return;
    var d = infoAposta(aposta);
    if (d.info && !registoAberto(d.info.tip, d.info.edicao)) {
      mostrarAviso(eventoComecou(d.info.tip)
        ? "O evento já começou. Não é possível remover este talão."
        : (estadoTip(d.info.tip) !== "pendente"
          ? "O palpite já foi liquidado. Não é possível remover este talão."
          : "O prazo para remover este talão já terminou."));
      return;
    }
    var nome = d.info ? " do palpite n.º " + d.info.tip.id : "";
    if (!(await confirmar("Remover o talão" + nome + " do Livro?", { titulo: "Remover talão", confirmar: "Remover", perigo: true }))) return;
    if (!leitorAtivo()) {
      apostas = apostas.filter(function (a) { return a.id !== id; });
      guardarApostas();
      render();
      mostrarAviso("Talão removido do Livro.");
      return;
    }
    pedirLeitor("/rest/v1/bets?id=eq." + encodeURIComponent(aposta.id), {
      method: "DELETE",
      headers: { Prefer: "return=representation" }
    }).then(function (resposta) {
      var linhas = Array.isArray(resposta) ? resposta : (resposta ? [resposta] : []);
      if (!linhas.length) {
        render();
        mostrarAviso("Este talão já não pode ser removido.");
        return;
      }
      leitor.apostas = leitor.apostas.filter(function (a) { return a.id !== aposta.id; });
      sincronizarEstadoLivro();
      render();
      mostrarAviso("Talão removido do Livro.");
    }, function (e) {
      if (/Sessão expirada/.test((e && e.message) || "") || (e && e.status === 401)) {
        limparEstadoLeitor("A sessão expirou. Pede um novo link de entrada.");
        if (location.hash !== "#/conta") location.hash = "#/conta";
        render();
        return;
      }
      mostrarAviso("Não foi possível remover o talão: " + ((e && e.message) || "erro desconhecido"));
    });
  }

  function exportarLivro() {
    var dados = {
      caderno: "O Caderno",
      exportadoEm: new Date().toISOString(),
      bancaInicial: bancaInicial,
      apostas: apostas
    };
    if (leitorAtivo()) {
      dados.conta = { email: leitor.email, id: leitor.perfil.id, sincronizado: true };
    }
    descarregarJson("o-caderno-livro.json", dados);
    mostrarAviso("Livro exportado em JSON.");
  }

  async function ajustarBanca() {
    var resposta = await pedirTexto({
      titulo: "Ajustar banca",
      mensagem: "Banca inicial (€):",
      campoRotulo: "Valor (€)",
      valorInicial: fmtMoedaInput(bancaInicial),
      confirmar: "Guardar banca"
    });
    if (resposta === null) return;
    var n = parseNumero(resposta);
    if (!(n > 0) || n > 100000000) { mostrarAviso("Valor inválido. A banca inicial não mudou."); return; }
    var valor = cents(n);
    if (!leitorAtivo()) {
      bancaInicial = valor;
      gravar(CHAVES.banca, String(bancaInicial));
      render();
      mostrarAviso("Banca inicial atualizada.");
      return;
    }
    pedirLeitor("/rest/v1/profiles?id=eq." + encodeURIComponent(leitor.perfil.id) + "&select=id,nome,banca_inicial,criado_em", {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ banca_inicial: valor })
    }).then(function (respostaPerfil) {
      var perfil = Array.isArray(respostaPerfil) ? respostaPerfil[0] : respostaPerfil;
      leitor.perfil.banca_inicial = perfil ? (Number(perfil.banca_inicial) || valor) : valor;
      sincronizarEstadoLivro();
      render();
      mostrarAviso("Banca inicial atualizada.");
    }, function (e) {
      if (/Sessão expirada/.test((e && e.message) || "") || (e && e.status === 401)) {
        limparEstadoLeitor("A sessão expirou. Pede um novo link de entrada.");
        if (location.hash !== "#/conta") location.hash = "#/conta";
        render();
        return;
      }
      mostrarAviso("Não foi possível atualizar a banca: " + ((e && e.message) || "erro desconhecido"));
    });
  }

  /* ---------- Eventos ---------- */

  el.conteudo.addEventListener("click", function (e) {
    var alvo;
    if ((alvo = e.target.closest("[data-registar]"))) { abrirTalao(alvo.getAttribute("data-registar")); return; }
    if ((alvo = e.target.closest("[data-copiar-link]"))) { partilharPalpite(alvo.getAttribute("data-copiar-link")); return; }
    if ((alvo = e.target.closest("[data-editar]"))) { editarAposta(alvo.getAttribute("data-editar")); return; }
    if ((alvo = e.target.closest("[data-remover]"))) { removerAposta(alvo.getAttribute("data-remover")); return; }
    if ((alvo = e.target.closest("[data-filtro-modalidade]"))) {
      var modalidade = alvo.getAttribute("data-filtro-modalidade") || "";
      var partesRota = location.hash && location.hash.indexOf("#/") === 0 ? location.hash.slice(2).split("/").filter(Boolean) : [];
      if (partesRota[0] === "palpite") {
        var idRota = "";
        try { idRota = decodeURIComponent(partesRota[1] || ""); } catch (err) { idRota = partesRota[1] || ""; }
        var achadoRota = encontrarPalpitePorId(idRota);
        definirModalidadeURL(modalidade);
        if (achadoRota) {
          var edAtual = DADOS.edicoes[0] || null;
          location.hash = edAtual && achadoRota.ed.numero === edAtual.numero ? "#/hoje" : "#/edicao/" + achadoRota.ed.numero;
          return;
        }
      }
      definirModalidadeURL(modalidade);
      render();
      var botoesModalidade = el.conteudo.querySelectorAll("[data-filtro-modalidade]");
      for (var i = 0; i < botoesModalidade.length; i++) {
        if ((botoesModalidade[i].getAttribute("data-filtro-modalidade") || "") === modalidade) {
          botoesModalidade[i].focus({ preventScroll: true });
          break;
        }
      }
      return;
    }
    if ((alvo = e.target.closest("[data-filtro]"))) {
      filtroLivro = alvo.getAttribute("data-filtro");
      render();
      var botaoAtivo = el.conteudo.querySelector('[data-filtro="' + filtroLivro + '"]');
      if (botaoAtivo) botaoAtivo.focus({ preventScroll: true });
      return;
    }
    if (e.target.closest("[data-exportar]")) { exportarLivro(); return; }
    if (e.target.closest("[data-banca]")) { ajustarBanca(); return; }
    if (e.target.closest("[data-migrar-locais]")) { migrarLocais(); return; }
    if (e.target.closest("[data-dispensar-migracao]")) { dispensarMigracao(); return; }
    if (e.target.closest("[data-sair-conta]")) { sairLeitor(); return; }
    if (e.target.closest("[data-exportar-conta]")) { exportarContaLeitor(); return; }
    if (e.target.closest("[data-apagar-conta]")) { apagarContaLeitor(); return; }
    if (e.target.closest("[data-tentar-conta]")) { tentarContaDeNovo(); return; }
  });

  el.conteudo.addEventListener("submit", function (e) {
    if (e.target && e.target.id === "conta-form") {
      e.preventDefault();
      var campo = e.target.querySelector("#conta-email");
      pedirLinkLeitor(campo ? campo.value : "");
    }
  });

  if (el.botaoConta) {
    el.botaoConta.addEventListener("click", function () {
      if (location.hash === "#/conta") window.scrollTo(0, 0);
      else location.hash = "#/conta";
    });
  }

  el.dialogoCorpo.addEventListener("click", function (e) {
    var alvo;
    if (e.target.closest("[data-fechar-dialogo]")) { el.dialogo.close(); return; }
    if ((alvo = e.target.closest("[data-stake]"))) {
      var campoValor = el.dialogoCorpo.querySelector("#campo-valor");
      if (campoValor) {
        campoValor.value = alvo.getAttribute("data-stake");
        campoValor.focus({ preventScroll: true });
        atualizarPrevia();
      }
      return;
    }
    if ((alvo = e.target.closest("[data-editar-talao-existente]"))) {
      var idExistente = alvo.getAttribute("data-editar-talao-existente");
      if (el.dialogo.open) el.dialogo.close();
      else el.dialogo.removeAttribute("open");
      talao = null;
      editarAposta(idExistente);
      return;
    }
    if (e.target.closest("[data-confirmar]")) { confirmarTalao(); return; }
    if (e.target.closest("[data-ir-livro]")) {
      el.dialogo.close();
      location.hash = "#/livro";
      return;
    }
  });

  el.dialogoCorpo.addEventListener("input", function (e) {
    if (e.target && (e.target.id === "campo-odd" || e.target.id === "campo-valor")) atualizarPrevia();
  });

  el.dialogo.addEventListener("click", function (e) {
    if (e.target === el.dialogo) el.dialogo.close();
  });

  el.dialogo.addEventListener("close", function () { talao = null; });

  window.addEventListener("hashchange", function () {
    render();
    if (palpiteAlvoAtual) return;
    window.scrollTo(0, 0);
    el.conteudo.focus({ preventScroll: true });
  });

  // Gancho mínimo para os testes automáticos em Node (não existe no browser normal).
  if (window.__CADERNO_TESTE__ && typeof window.__CADERNO_TESTE__ === "object") {
    window.__CADERNO_TESTE__.render = render;
    window.__CADERNO_TESTE__.abrirTalao = abrirTalao;
    window.__CADERNO_TESTE__.mostrarRecibo = mostrarRecibo;
    window.__CADERNO_TESTE__.estado = function () {
      return { conteudo: el.conteudo.innerHTML, dialogo: el.dialogoCorpo.innerHTML };
    };
  }

  /* ---------- Arranque ---------- */

  limparResultadosAntigos();
  aplicarBotaoTema();
  leitor.sessao = lerSessaoLeitor();
  var entrouAgora = extrairSessaoLeitorDoHash() === "ok";
  el.conteudo.innerHTML = '<div class="vazio"><p class="kicker">A abrir a edição…</p></div>';

  var pedidoPublico = carregarRemoto().then(function (res) {
    return { ok: true, res: res };
  }, function () {
    return { ok: false };
  });
  var pedidoContas = leitor.sessao ? Promise.resolve() : verificarContas();
  var pedidoSessao = leitor.sessao ? restaurarLeitor() : Promise.resolve();

  Promise.all([pedidoPublico, pedidoContas, pedidoSessao]).then(function (res) {
    var pub = res[0];
    if (pub.ok) {
      aplicarDados(pub.res.dados, pub.res.definicoes);
    } else {
      var estatico = window.CADERNO_DATA || { bankrollInicial: 200, edicoes: [] };
      aplicarDados(normalizarDados(estatico.edicoes || [], estatico.autores || [], estatico.bankrollInicial), null);
    }
    pronta = true;
    render();
    var semBase = !pub.ok && CONFIG.supabaseUrl && CONFIG.supabaseAnonKey;
    if (semBase) {
      mostrarAviso("Sem ligação à base de dados. A mostrar a cópia de emergência.");
    } else if (entrouAgora && leitorAtivo()) {
      mostrarAviso("Sessão iniciada. O teu Livro está sincronizado.");
    }
    atualizarFaixaCopia(semBase);
  });
})();
