/* O Caderno — área de administração (sem dependências, sem build) */
(function () {
  "use strict";

  var CONFIG = window.CADERNO_CONFIG || {};
  var API = String(CONFIG.supabaseUrl || "").trim().replace(/\/+$/, "").replace(/\/rest\/v1$/, "");
  var KEY = String(CONFIG.supabaseAnonKey || "").trim();
  var CHAVE_SESSAO = "caderno.v1.admin.sessao";
  var CHAVE_TEMA = "caderno.v1.tema";

  var el = {
    admin: document.getElementById("admin"),
    aviso: document.getElementById("aviso"),
    botaoTema: document.getElementById("botao-tema")
  };

  var ESTADOS = ["pendente", "ganha", "perde", "anulada", "meia-ganha", "meia-perde"];
  var NOMES_ESTADO = {
    pendente: "Em aberto",
    ganha: "Ganha",
    perde: "Perde",
    anulada: "Anulada",
    "meia-ganha": "Meia-ganha",
    "meia-perde": "Meia-perde"
  };
  var RISCOS = ["baixo", "médio", "alto"];
  var NOMES_RISCO = { baixo: "Baixo", médio: "Médio", alto: "Alto" };

  var sessao = lerSessao();
  var emailAdmin = "";
  var emailLogin = "";
  var autorAtual = null;
  var autores = [];
  var competicoesCatalogo = [];
  var competicoesDisponiveis = false;
  var competicaoForm = null;
  var guardandoCompeticao = false;
  var mercadosCatalogo = [];
  var mercadosDisponiveis = false;
  var mercadoForm = null;
  var guardandoMercado = false;
  var filtroAutor = "todos";
  var autorForm = null;
  var aba = "edicoes";
  var edicoes = [];
  var rascunho = null;
  var vista = "carregando";
  var mensagem = null;
  var criandoEdicao = false;
  var adicionandoPalpite = false;
  var sugestaoAtual = null;
  var assinaturaBaseEdicao = "";
  var avisoDispensadoEm = "";
  var tinhaTextoEdicao = false;
  var guardandoAutor = false;
  var formularioBase = "";
  var dialogoPreview = null;
  var previewModalidade = "";

  // Plataforma (só proprietário / capacidade plataforma.ver)
  var migracaoEmFalta = "";
  var pSub = "painel";
  var pPainel = null;
  var pLixeira = [];
  var pAuditoria = { itens: [], total: 0, entidade: "", termo: "", limite: 50 };
  var pDefinicoes = [];
  var pVersoes = { numero: null, itens: [], carregando: false };
  var pPesquisa = { termo: "", resultados: null, carregando: false };
  var pCarregando = false;
  var guardandoDefinicao = false;
  var plataformaConteudoDisponivel = false;
  var edicaoAtomicaDisponivel = false;
  var liquidarDisponivel = false;
  var notasLiquidar = {};
  var liquidando = false;
  function novoEstadoConteudo() {
    return {
      exportando: false, importando: false,
      ficheiroNome: "", ficheiroObj: null, resumoFicheiro: null, erroFicheiro: "",
      lendoFicheiro: false, seq: 0,
      modo: "atualizar", confirmacao: "", erroImportacao: "",
      resultado: null, ultimaExportacao: null, erroExportacao: ""
    };
  }
  var pConteudo = novoEstadoConteudo();

  var NOMES_ENTIDADE = {
    edition: "Edição", tip: "Palpite", autor: "Autor", admin_email: "Email",
    definicao: "Definição", plataforma: "Plataforma", conteudo: "Conteúdo"
  };
  var NOMES_ACAO = {
    "edicao.criada": "Edição criada",
    "edicao.atualizada": "Edição atualizada",
    "edicao.eliminada": "Edição enviada para a lixeira",
    "edicao.restaurada": "Edição restaurada da lixeira",
    "edicao.eliminada_definitivamente": "Edição eliminada definitivamente",
    "edicao.apagada": "Edição apagada",
    "edicao.versao_restaurada": "Versão restaurada",
    "palpite.criado": "Palpite criado",
    "palpite.atualizado": "Palpite atualizado",
    "palpite.apagado": "Palpite apagado",
    "autor.criado": "Autor criado",
    "autor.atualizado": "Autor atualizado",
    "autor.apagado": "Autor apagado",
    "autor.papel_alterado": "Papel alterado",
    "email.adicionado": "Email adicionado",
    "email.atualizado": "Email atualizado",
    "email.removido": "Email removido",
    "definicao.criada": "Definição criada",
    "definicao.atualizada": "Definição atualizada",
    "definicao.apagada": "Definição apagada",
    "conteudo.exportado": "Conteúdo exportado",
    "conteudo.importado": "Conteúdo importado"
  };
  var NOMES_MOTIVO = {
    guardar: "Antes de guardar alterações",
    antes_eliminar: "Antes de ir para a lixeira",
    antes_restaurar: "Antes de restaurar",
    antes_importar: "Antes de importar conteúdo",
    liquidar: "Antes de liquidar"
  };

  /* ---------- Utilitários ---------- */

  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function numTexto(v) {
    var n = Number(v);
    return Number.isFinite(n) ? String(n) : "";
  }

  function fmtDataISO(iso) {
    var p = String(iso || "").split("-");
    return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : String(iso || "");
  }

  function hojeLisboa() {
    try { return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(new Date()); }
    catch (e) { return new Date().toISOString().slice(0, 10); }
  }

  function horaLisboa() {
    try {
      return new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Lisbon", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
    } catch (e) { return new Date().toTimeString().slice(0, 5); }
  }

  function slugValido(s) {
    return typeof s === "string" && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s) && s.length >= 2 && s.length <= 40;
  }

  function emailValido(s) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || "").trim());
  }

  function rotuloPapel(papel) {
    return papel === "proprietario" ? "Proprietário" : "Tipster";
  }

  function autorDeEdicao(ed) {
    if (ed && ed.autor) return ed.autor;
    return { id: (ed && ed.autor_id) || "", slug: "", nome: "—" };
  }

  function autorAtualEhProprietario() {
    return !!(autorAtual && autorAtual.papel === "proprietario");
  }

  function autorAtualTemCapacidade(cap) {
    if (!autorAtual) return false;
    if (Array.isArray(autorAtual.capacidades)) return autorAtual.capacidades.indexOf(cap) !== -1;
    return autorAtual.papel === "proprietario";
  }

  function podePlataforma() {
    return autorAtualTemCapacidade("plataforma.ver") || autorAtualEhProprietario();
  }

  function podeConteudo() {
    return plataformaConteudoDisponivel && (autorAtualTemCapacidade("plataforma.conteudo") || autorAtualEhProprietario());
  }

  function fmtQuando(iso) {
    var d = new Date(iso);
    if (!iso || isNaN(d.getTime())) return "";
    var p = partesLisboa(d);
    return p.day + "/" + p.month + "/" + p.year + " às " + p.hour + ":" + p.minute;
  }

  function rotuloAcao(acao) {
    return NOMES_ACAO[acao] || String(acao || "");
  }

  function rotuloEntidade(ent) {
    return NOMES_ENTIDADE[ent] || String(ent || "");
  }

  function estadoEdicao(ed) {
    if (ed && ed.eliminado_em) return "lixeira";
    var e = estadoPublicacao(ed);
    return e === "publicada" ? "publicada" : e === "agendada" ? "agendada" : "rascunho";
  }

  function etiquetaEstado(ed) {
    var e = estadoEdicao(ed);
    var mapa = {
      publicada: ["publicada", "Publicada"],
      agendada: ["agendada", "Agendada"],
      rascunho: ["rascunho", "Rascunho"],
      lixeira: ["lixeira", "Na lixeira"]
    };
    var par = mapa[e] || ["rascunho", e];
    return '<span class="admin-etiqueta admin-etiqueta--' + par[0] + '">' + par[1] + "</span>";
  }

  function alvoAuditoria(item) {
    if (!item) return "";
    var partes = [];
    if (item.entidade === "edition" && item.entidade_id) partes.push("Edição n.º " + item.entidade_id);
    else if (item.entidade === "tip") partes.push("Palpite " + item.entidade_id + (item.edicao_id ? " (edição n.º " + item.edicao_id + ")" : ""));
    else if (item.entidade === "autor") partes.push("Autor " + (item.ator_nome || item.entidade_id || ""));
    else if (item.entidade === "definicao") partes.push("Definição " + (item.entidade_id || ""));
    else if (item.entidade === "admin_email") partes.push("Email " + (item.entidade_id || ""));
    else if (item.entidade === "conteudo") partes.push("Conteúdo editorial");
    else partes.push(rotuloEntidade(item.entidade) + (item.entidade_id ? " " + item.entidade_id : ""));
    if (item.entidade !== "edition" && item.edicao_id && item.entidade !== "tip") partes.push("edição n.º " + item.edicao_id);
    return partes.join(" · ");
  }

  function atorAuditoria(item) {
    if (item.ator_nome) return item.ator_nome + (item.ator_email ? " (" + item.ator_email + ")" : "");
    return item.ator_email || "Sistema / SQL Editor";
  }

  /* ---------- Datas em Europe/Lisbon (o agendamento é sempre hora de Lisboa) ---------- */

  var FUSO = "Europe/Lisbon";

  function partesLisboa(data) {
    try {
      var fmt = new Intl.DateTimeFormat("en-GB", {
        timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
      });
      if (typeof fmt.formatToParts === "function") {
        var partes = {};
        fmt.formatToParts(data).forEach(function (p) {
          if (p.type !== "literal") partes[p.type] = p.value;
        });
        if (partes.year && partes.month && partes.day) return partes;
      }
    } catch (e) {}
    function dois(n) { return (n < 10 ? "0" : "") + n; }
    return {
      year: String(data.getFullYear()), month: dois(data.getMonth() + 1), day: dois(data.getDate()),
      hour: dois(data.getHours()), minute: dois(data.getMinutes()), second: dois(data.getSeconds())
    };
  }

  // Diferença (em ms) entre a hora de Lisboa e o UTC no instante dado.
  function desvioLisboa(ms) {
    var p = partesLisboa(new Date(ms));
    var base = Math.floor(ms / 1000) * 1000;
    var comoSeFosseUTC = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
    return comoSeFosseUTC - base;
  }

  // Converte o valor de <input type="datetime-local"> (hora de Lisboa) para ISO UTC.
  function lisboaInputParaISO(valor) {
    var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2})?$/.exec(String(valor || "").trim());
    if (!m) return { ok: false, erro: "Data de publicação inválida." };
    var alvo = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
    var ms = alvo - desvioLisboa(alvo);
    ms = alvo - desvioLisboa(ms);
    var p = partesLisboa(new Date(ms));
    var volta = p.year + "-" + p.month + "-" + p.day + "T" + p.hour + ":" + p.minute;
    var pedido = m[1] + "-" + m[2] + "-" + m[3] + "T" + m[4] + ":" + m[5];
    if (volta !== pedido) {
      return { ok: false, erro: "Essa data/hora não é válida em Lisboa (pode não existir na mudança de hora). Escolhe outra." };
    }
    return { ok: true, iso: new Date(ms).toISOString() };
  }

  function isoParaInputLisboa(iso) {
    var d = new Date(iso);
    if (!iso || isNaN(d.getTime())) return "";
    var p = partesLisboa(d);
    return p.year + "-" + p.month + "-" + p.day + "T" + p.hour + ":" + p.minute;
  }

  function fmtLisboa(iso, curto) {
    var d = new Date(iso);
    if (!iso || isNaN(d.getTime())) return "";
    var p = partesLisboa(d);
    return p.day + "/" + p.month + (curto ? "" : "/" + p.year) + " às " + p.hour + ":" + p.minute;
  }

  // rascunho (não publicado) · agendada (publicado_em no futuro) · publicada (no ar)
  function estadoPublicacao(ed) {
    if (!ed || !ed.publicado) return "rascunho";
    var t = new Date(ed.publicado_em || "").getTime();
    return Number.isFinite(t) && t > Date.now() ? "agendada" : "publicada";
  }

  function msgHTML() {
    if (!mensagem) return "";
    var ok = mensagem.tipo === "ok";
    var html = '<p class="admin-msg admin-msg--' + (ok ? "ok" : "erro") + '" role="' + (ok ? "status" : "alert") + '">' + esc(mensagem.texto) + "</p>";
    mensagem = null;
    return html;
  }

  var temporizadorAviso = null;
  function mostrarAviso(texto) {
    el.aviso.textContent = texto;
    el.aviso.classList.add("visivel");
    window.clearTimeout(temporizadorAviso);
    temporizadorAviso = window.setTimeout(function () { el.aviso.classList.remove("visivel"); }, 3000);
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
      try { localStorage.setItem(CHAVE_TEMA, "claro"); } catch (e) {}
    } else {
      document.documentElement.setAttribute("data-tema", "escuro");
      try { localStorage.setItem(CHAVE_TEMA, "escuro"); } catch (e) {}
    }
    aplicarBotaoTema();
  });

  /* ---------- Sessão ---------- */

  function lerSessao() {
    try {
      var s = JSON.parse(localStorage.getItem(CHAVE_SESSAO) || "null");
      if (s && typeof s.access_token === "string" && s.access_token) return s;
    } catch (e) {}
    return null;
  }

  function guardarSessao(s) {
    sessao = s;
    try {
      if (s) localStorage.setItem(CHAVE_SESSAO, JSON.stringify(s));
      else localStorage.removeItem(CHAVE_SESSAO);
    } catch (e) {}
  }

  function extrairSessaoDoHash() {
    var hash = location.hash && location.hash.charAt(0) === "#" ? location.hash.slice(1) : "";
    if (!hash) return null;
    var p = new URLSearchParams(hash);
    var access = p.get("access_token");
    var refresh = p.get("refresh_token");
    var erro = p.get("error_description") || p.get("error");
    if (access) {
      try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
      return {
        access_token: access,
        refresh_token: refresh || "",
        expires_at: Date.now() + (Number(p.get("expires_in")) || 3600) * 1000
      };
    }
    if (erro) {
      try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
      mensagem = { tipo: "erro", texto: "Não foi possível entrar: " + erro + ". Pede um novo link." };
    }
    return null;
  }

  /* ---------- HTTP (Supabase REST/Auth) ---------- */

  function cabecalhos(extra) {
    var h = { apikey: KEY, "Content-Type": "application/json", Accept: "application/json" };
    var token = sessao && sessao.access_token ? sessao.access_token : (KEY.indexOf("eyJ") === 0 ? KEY : "");
    if (token) h.Authorization = "Bearer " + token;
    if (extra) Object.keys(extra).forEach(function (k) { h[k] = extra[k]; });
    return h;
  }

  async function lerResposta(res) {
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

  function podeRenovar(caminho) {
    return caminho.indexOf("/auth/v1/token") !== 0 && caminho.indexOf("/auth/v1/otp") !== 0;
  }

  async function refrescarSessao() {
    if (!sessao || !sessao.refresh_token) throw new Error("Sessão expirada.");
    var res = await fetch(API + "/auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      headers: { apikey: KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: sessao.refresh_token })
    });
    var corpo = await lerResposta(res);
    if (!corpo || !corpo.access_token) throw new Error("Sessão expirada.");
    guardarSessao({
      access_token: corpo.access_token,
      refresh_token: corpo.refresh_token || sessao.refresh_token,
      expires_at: Date.now() + (Number(corpo.expires_in) || 3600) * 1000
    });
  }

  async function pedir(caminho, opcoes, jaTentou) {
    opcoes = opcoes || {};
    if (sessao && sessao.expires_at && Date.now() > sessao.expires_at - 60000 && podeRenovar(caminho)) {
      try { await refrescarSessao(); }
      catch (e) { guardarSessao(null); throw new Error("Sessão expirada. Entra de novo."); }
    }
    var res = await fetch(API + caminho, {
      method: opcoes.method || "GET",
      headers: cabecalhos(opcoes.headers),
      body: opcoes.body
    });
    if (res.status === 401 && jaTentou !== true && podeRenovar(caminho) && sessao && sessao.refresh_token) {
      try {
        await refrescarSessao();
        return await pedir(caminho, opcoes, true);
      } catch (e) {
        guardarSessao(null);
        throw new Error("Sessão expirada. Entra de novo.");
      }
    }
    return lerResposta(res);
  }

  function falha(e, fallback) {
    if (!sessao || /Sessão expirada/.test(e.message || "")) {
      guardarSessao(null);
      fecharPrevisualizacao();
      formularioBase = "";
      rascunho = null;
      vista = "login";
      mensagem = { tipo: "erro", texto: "A sessão expirou. Pede um novo link de entrada." };
      render();
      return;
    }
    mensagem = { tipo: "erro", texto: (fallback || "Não foi possível concluir a operação.") + " " + (e.message || "") };
    render();
  }

  /* ---------- Arranque / autenticação ---------- */

  async function multiAutorDisponivel() {
    try {
      var ativo = await pedir("/rest/v1/rpc/multi_autor_ativo", { method: "POST", body: "{}" });
      return ativo === true;
    } catch (e) {
      if (e && (e.status === 404 || /could not find|does not exist|schema cache|PGRST202/i.test(e.message || ""))) return false;
      throw e;
    }
  }

  async function plataformaDisponivel() {
    try {
      var ativo = await pedir("/rest/v1/rpc/plataforma_ativa", { method: "POST", body: "{}" });
      return ativo === true;
    } catch (e) {
      if (e && (e.status === 404 || /could not find|does not exist|schema cache|PGRST202/i.test(e.message || ""))) return false;
      throw e;
    }
  }

  async function conteudoDisponivel() {
    try {
      var ativo = await pedir("/rest/v1/rpc/plataforma_conteudo_ativa", { method: "POST", body: "{}" });
      return ativo === true;
    } catch (e) {
      if (e && (e.status === 404 || /could not find|does not exist|schema cache|PGRST202/i.test(e.message || ""))) return false;
      throw e;
    }
  }

  async function guardarAtomicaDisponivel() {
    try {
      var ativo = await pedir("/rest/v1/rpc/guardar_edicao_atomica_ativa", { method: "POST", body: "{}" });
      return ativo === true;
    } catch (e) {
      if (e && (e.status === 404 || /could not find|does not exist|schema cache|PGRST202/i.test(e.message || ""))) return false;
      throw e;
    }
  }

  async function liquidarPalpiteDisponivel() {
    try {
      var ativo = await pedir("/rest/v1/rpc/liquidar_palpite_ativa", { method: "POST", body: "{}" });
      return ativo === true;
    } catch (e) {
      if (e && (e.status === 404 || /could not find|does not exist|schema cache|PGRST202/i.test(e.message || ""))) return false;
      throw e;
    }
  }

  function limparEstadoPlataforma() {
    pSub = "painel";
    competicaoForm = null;
    mercadoForm = null;
    pPainel = null;
    pLixeira = [];
    pAuditoria = { itens: [], total: 0, entidade: "", termo: "", limite: 50 };
    pDefinicoes = [];
    pVersoes = { numero: null, itens: [], carregando: false };
    pPesquisa = { termo: "", resultados: null, carregando: false };
    pConteudo = novoEstadoConteudo();
  }

  async function iniciar() {
    if (!API || !KEY) { vista = "sem-config"; render(); return; }
    var doHash = extrairSessaoDoHash();
    if (doHash) guardarSessao(doHash);
    if (!sessao) { vista = "login"; render(); return; }
    vista = "carregando";
    render();
    try {
      var user = await pedir("/auth/v1/user");
      emailAdmin = (user && user.email) || "";
      migracaoEmFalta = "";
      if (!(await multiAutorDisponivel())) {
        autorAtual = null;
        migracaoEmFalta = "multi";
        vista = "sem-migracao";
        render();
        return;
      }
      if (!(await plataformaDisponivel())) {
        autorAtual = null;
        migracaoEmFalta = "plataforma";
        vista = "sem-migracao";
        render();
        return;
      }
      var eu = await pedir("/rest/v1/rpc/eu_autor", { method: "POST", body: "{}" });
      if (!eu || !eu.id) {
        autorAtual = null;
        vista = "sem-permissao";
        render();
        return;
      }
      autorAtual = eu;
      emailAdmin = eu.email || emailAdmin;
      plataformaConteudoDisponivel = await conteudoDisponivel();
      edicaoAtomicaDisponivel = await guardarAtomicaDisponivel();
      liquidarDisponivel = await liquidarPalpiteDisponivel();
      await Promise.all([carregarEdicoes(), carregarCompeticoes(), carregarMercados()]);
      if (autorAtualEhProprietario()) await carregarAutores();
      else autores = [];
      filtroAutor = "todos";
      autorForm = null;
      aba = "edicoes";
      limparEstadoPlataforma();
      mensagem = null;
      vista = "painel";
      render();
    } catch (e) {
      guardarSessao(null);
      vista = "login";
      mensagem = { tipo: "erro", texto: "Não foi possível validar a sessão: " + (e.message || "erro desconhecido") };
      render();
    }
  }

  async function pedirLink(email) {
    emailLogin = email;
    var alvo = location.origin + location.pathname;
    try {
      // O GoTrue espera o redirect_to na query string (não no corpo).
      await pedir("/auth/v1/otp?redirect_to=" + encodeURIComponent(alvo), {
        method: "POST",
        body: JSON.stringify({ email: email, create_user: true, data: {} })
      });
      mensagem = { tipo: "ok", texto: "Link enviado para " + email + ". Abre o email neste dispositivo e clica na ligação." };
    } catch (e) {
      var m = e.message || "erro desconhecido";
      if (/rate limit|only request this after|security purposes|too many/i.test(m)) m = "Demasiados pedidos seguidos. Espera um minuto e tenta outra vez.";
      else if (/invalid.*email|unable to validate email/i.test(m)) m = "Email inválido.";
      else if (/redirect/i.test(m)) m = "O endereço de retorno não está autorizado na Supabase (Authentication → URL Configuration → Redirect URLs).";
      mensagem = { tipo: "erro", texto: "Não foi possível enviar o link: " + m };
    }
    render();
  }

  function sair() {
    // Termina a sessão também no servidor (revoga o refresh token), sem bloquear a saída local.
    if (sessao && sessao.access_token && API && KEY) {
      try {
        fetch(API + "/auth/v1/logout?scope=local", {
          method: "POST",
          headers: { apikey: KEY, Authorization: "Bearer " + sessao.access_token }
        }).catch(function () {});
      } catch (e) {}
    }
    guardarSessao(null);
    fecharPrevisualizacao();
    formularioBase = "";
    emailAdmin = "";
    autorAtual = null;
    autores = [];
    filtroAutor = "todos";
    autorForm = null;
    aba = "edicoes";
    rascunho = null;
    edicoes = [];
    migracaoEmFalta = "";
    plataformaConteudoDisponivel = false;
    edicaoAtomicaDisponivel = false;
    liquidarDisponivel = false;
    notasLiquidar = {};
    liquidando = false;
    limparEstadoPlataforma();
    vista = "login";
    mensagem = null;
    render();
  }

  /* ---------- Dados ---------- */

  async function carregarEdicoes() {
    var souProprietario = autorAtualEhProprietario();
    var filtro = "";
    if (!souProprietario && autorAtual && autorAtual.id) {
      filtro = "&autor_id=eq." + encodeURIComponent(autorAtual.id);
    }
    var linhas = await pedir("/rest/v1/editions?select=*,autor:autores(id,slug,nome,bio,ativo),tips(*)&eliminado_em=is.null&order=numero.desc" + filtro);
    edicoes = (Array.isArray(linhas) ? linhas : []).filter(function (e) {
      return souProprietario || !autorAtual || e.autor_id === autorAtual.id;
    }).map(function (e) {
      var tips = (Array.isArray(e.tips) ? e.tips : []).slice().sort(function (a, b) {
        return (Number(a.ordem) || 0) - (Number(b.ordem) || 0) || String(a.id).localeCompare(String(b.id));
      });
      var infoAutor = Array.isArray(e.autor) ? e.autor[0] : e.autor;
      return Object.assign({}, e, { autor: infoAutor || null, tips: tips });
    });
  }

  async function carregarAutores() {
    if (!autorAtualEhProprietario()) { autores = []; return; }
    var linhas = await pedir("/rest/v1/rpc/admin_listar_autores", { method: "POST", body: "{}" });
    autores = (Array.isArray(linhas) ? linhas : []).map(function (a) {
      return {
        id: a.id, slug: a.slug, nome: a.nome, bio: a.bio || "",
        ativo: !!a.ativo, email: a.email || "", papel: a.papel || "tipster",
        edicoes: Number(a.edicoes) || 0, criado_em: a.criado_em
      };
    });
  }

  function chaveTexto(v) {
    return String(v == null ? "" : v)
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  }

  function competicoesFallback() {
    var lista = [];
    if (!CATALOGO || !CATALOGO.modalidades) return lista;
    CATALOGO.modalidades().forEach(function (modalidade) {
      var comps = CATALOGO.competicoesDe ? CATALOGO.competicoesDe(modalidade) : [];
      comps.forEach(function (nome, i) {
        lista.push({
          id: CATALOGO.idCompeticao ? CATALOGO.idCompeticao(modalidade, nome) : "",
          modalidade: modalidade, nome: nome, aliases: [], ativo: true, ordem: i + 1
        });
      });
    });
    return lista;
  }

  async function carregarCompeticoes() {
    try {
      var linhas = await pedir("/rest/v1/competicoes?select=id,modalidade,nome,aliases,ativo,ordem&order=modalidade.asc,ordem.asc,nome.asc");
      if (Array.isArray(linhas) && linhas.length) {
        competicoesCatalogo = linhas.map(function (c) {
          return {
            id: String(c.id || ""), modalidade: String(c.modalidade || ""),
            nome: String(c.nome || ""), aliases: Array.isArray(c.aliases) ? c.aliases : [],
            ativo: c.ativo !== false, ordem: Number(c.ordem) || 0
          };
        }).filter(function (c) { return c.id && c.nome && c.modalidade; });
        competicoesDisponiveis = competicoesCatalogo.length > 0;
        return;
      }
    } catch (e) { /* tabela ainda não existe: usa o catálogo estático */ }
    competicoesCatalogo = competicoesFallback();
    competicoesDisponiveis = false;
  }

  function modalidadesLista() {
    return CATALOGO.modalidades ? CATALOGO.modalidades().slice() : [];
  }

  function competicoesDeModalidade(modalidade) {
    var alvo = chaveTexto(modalidade);
    return competicoesCatalogo.filter(function (c) {
      return chaveTexto(c.modalidade) === alvo;
    }).sort(function (a, b) {
      return (Number(a.ordem) || 0) - (Number(b.ordem) || 0) || a.nome.localeCompare(b.nome, "pt");
    });
  }

  function mercadosFallback() {
    var lista = [];
    if (!CATALOGO || !CATALOGO.modalidades) return lista;
    CATALOGO.modalidades().forEach(function (modalidade) {
      var mercs = CATALOGO.mercadosDe ? CATALOGO.mercadosDe(modalidade) : [];
      mercs.forEach(function (nome, i) {
        lista.push({
          id: CATALOGO.idMercado ? CATALOGO.idMercado(modalidade, nome) : "",
          modalidade: modalidade, nome: nome, aliases: [], ativo: true, ordem: i + 1
        });
      });
    });
    return lista;
  }

  async function carregarMercados() {
    try {
      var linhas = await pedir("/rest/v1/mercados?select=id,modalidade,nome,aliases,ativo,ordem&order=modalidade.asc,ordem.asc,nome.asc");
      if (Array.isArray(linhas) && linhas.length) {
        mercadosCatalogo = linhas.map(function (m) {
          return {
            id: String(m.id || ""), modalidade: String(m.modalidade || ""),
            nome: String(m.nome || ""), aliases: Array.isArray(m.aliases) ? m.aliases : [],
            ativo: m.ativo !== false, ordem: Number(m.ordem) || 0
          };
        }).filter(function (m) { return m.id && m.nome && m.modalidade; });
        mercadosDisponiveis = mercadosCatalogo.length > 0;
        return;
      }
    } catch (e) { /* tabela ainda não existe: usa o catálogo estático */ }
    mercadosCatalogo = mercadosFallback();
    mercadosDisponiveis = false;
  }

  function mercadosDeModalidade(modalidade) {
    var alvo = chaveTexto(modalidade);
    return mercadosCatalogo.filter(function (m) {
      return chaveTexto(m.modalidade) === alvo;
    }).sort(function (a, b) {
      return (Number(a.ordem) || 0) - (Number(b.ordem) || 0) || a.nome.localeCompare(b.nome, "pt");
    });
  }

  function mercadosAtivosDeModalidade(modalidade) {
    return mercadosDeModalidade(modalidade).filter(function (m) {
      return m.ativo !== false;
    }).map(function (m) { return m.nome; });
  }

  function edicoesVisiveis() {
    if (!autorAtualEhProprietario() || filtroAutor === "todos") return edicoes;
    return edicoes.filter(function (ed) {
      return (ed.autor_id || autorDeEdicao(ed).id) === filtroAutor;
    });
  }

  function tipComecou(ed, tip) {
    if (tip && tip.evento_em) {
      var t = Date.parse(tip.evento_em);
      return Number.isFinite(t) && t <= Date.now();
    }
    return String((ed && ed.data) || "").slice(0, 10) < hojeLisboa();
  }

  function palpitesPorLiquidar() {
    var lista = [];
    edicoesVisiveis().forEach(function (ed) {
      if (!ed || ed.eliminado_em) return;
      (ed.tips || []).forEach(function (tip) {
        if (!tip || tip.estado !== "pendente") return;
        if (!tipComecou(ed, tip)) return;
        lista.push({ edicao: ed, tip: tip });
      });
    });
    return lista;
  }

  function htmlPorLiquidar() {
    if (!liquidarDisponivel) return "";
    var itens = palpitesPorLiquidar();
    if (!itens.length) return "";
    var opcoesEstado = [
      ["ganha", "Ganha"], ["perde", "Perde"], ["anulada", "Anulada"],
      ["meia-ganha", "Meia-ganha"], ["meia-perde", "Meia-perde"]
    ];
    var desativadoCampo = liquidando ? " disabled" : "";
    var linhas = itens.map(function (par) {
      var ed = par.edicao;
      var tip = par.tip;
      var autor = autorDeEdicao(ed);
      var inicio = tip.evento_em ? "início " + fmtLisboa(tip.evento_em) : "edição de " + fmtDataISO(ed.data);
      var detalhe = [
        tip.modalidade, tip.competicao, tip.evento,
        tip.mercado, tip.selecao,
        "odd " + Number(tip.odd_ref || 0).toFixed(2)
      ].filter(Boolean).join(" · ");
      var nota = notasLiquidar[String(tip.id)] || "";
      var semNota = !String(nota).trim();
      var desativadoBotao = liquidando || semNota ? " disabled" : "";
      var botoes = opcoesEstado.map(function (op) {
        return '<button class="botao admin-liquidar-btn admin-liquidar-btn--' + op[0] + '" type="button"' +
          ' data-liquidar-tip="' + esc(tip.id) + '" data-liquidar-estado="' + op[0] + '"' + desativadoBotao + '>' + op[1] + "</button>";
      }).join("");
      return '<li class="admin-item admin-liquidar-item">' +
        '<div class="admin-item-info">' +
          '<p class="kicker">Edição n.º ' + esc(ed.numero) + ' · Por ' + esc(autor.nome || "—") + ' · ' + esc(inicio) + '</p>' +
          '<h3 class="admin-liquidar-titulo">Palpite ' + esc(tip.id) + ' · ' + esc(tip.evento || "(sem evento)") + '</h3>' +
          '<p class="admin-item-meta">' + esc(detalhe) + '</p>' +
        '</div>' +
        '<div class="admin-liquidar-acoes">' +
          '<div class="campo admin-liquidar-nota">' +
            '<label for="liquidar-nota-' + esc(tip.id) + '">Nota de estado (obrigatória)</label>' +
            '<textarea id="liquidar-nota-' + esc(tip.id) + '" data-liquidar-nota="' + esc(tip.id) + '" rows="2" required aria-required="true" placeholder="Resultado final: … Palpite ganho."' + desativadoCampo + '>' + esc(nota) + '</textarea>' +
          '</div>' +
          '<div class="admin-liquidar-botoes" role="group" aria-label="Liquidar palpite ' + esc(tip.id) + '">' + botoes + '</div>' +
        '</div>' +
      '</li>';
    }).join("");

    return '<section class="admin-liquidar" aria-labelledby="admin-liquidar-titulo">' +
      '<div class="admin-secao-cabeca">' +
        '<div><p class="kicker kicker--acento">Liquidação rápida</p>' +
          '<h2 id="admin-liquidar-titulo">Por liquidar <span class="admin-contagem">' + itens.length + '</span></h2></div>' +
        '<p class="admin-liquidar-ajuda">Só aparecem palpites cujo evento já começou. Escreve primeiro a nota de estado (obrigatória) e escolhe o estado: o palpite fica liquidado de imediato e a nota aparece no site por baixo do palpite.</p>' +
      '</div>' +
      '<ul class="admin-lista admin-liquidar-lista">' + linhas + '</ul>' +
    '</section>';
  }

  var sequenciaGrupo = 0;

  function novoGrupoId() {
    sequenciaGrupo += 1;
    return "grupo-" + sequenciaGrupo;
  }

  function chaveEvento(tip) {
    return [
      modalidadeDe(tip),
      String(tip && tip.competicaoId || "").trim(),
      String(tip && tip.competicao || "").trim(),
      String(tip && tip.evento || "").trim()
    ].join("|");
  }

  function atribuirGruposPorEvento(tips) {
    var porChave = {};
    return (tips || []).map(function (tip) {
      var chave = chaveEvento(tip);
      if (!porChave[chave]) porChave[chave] = novoGrupoId();
      tip._grupo = porChave[chave];
      return tip;
    });
  }

  function agruparTips(tips) {
    var grupos = [];
    var porId = {};
    (tips || []).forEach(function (tip) {
      var id = tip._grupo || ("evento:" + chaveEvento(tip));
      tip._grupo = id;
      var grupo = porId[id];
      if (!grupo) {
        grupo = {
          id: id,
          modalidade: modalidadeDe(tip),
          competicaoId: tip.competicaoId || "",
          competicao: tip.competicao || "",
          evento: tip.evento || "",
          eventoEm: tip.eventoEm || "",
          tips: []
        };
        porId[id] = grupo;
        grupos.push(grupo);
      }
      grupo.tips.push(tip);
    });
    return grupos;
  }

  function novaTip(id, horaRef, grupoId) {
    return {
      id: id, destaque: false, unidades: "1", modalidade: "Futebol", competicaoId: "", competicao: "", evento: "", eventoEm: "", mercado: "", selecao: "",
      odd: "", horaRef: horaRef || horaLisboa(), risco: "médio", tese: "", estado: "pendente", notaEstado: "",
      _grupo: grupoId || novoGrupoId()
    };
  }

  async function novoRascunho() {
    if (criandoEdicao) return;
    criandoEdicao = true;
    try {
      // A base de dados atribui os números (globais) para não haver colisões entre autores.
      var res = await Promise.all([
        pedir("/rest/v1/rpc/proximo_numero_edicao", { method: "POST", body: "{}" }),
        pedir("/rest/v1/rpc/proximo_id_palpite", { method: "POST", body: "{}" })
      ]);
      var numero = Number(res[0]);
      var idPalpite = String(res[1] || "");
      if (!Number.isFinite(numero) || !idPalpite) throw new Error("A base de dados não devolveu a numeração.");

      var autorId = autorAtual.id;
      if (autorAtualEhProprietario() && filtroAutor !== "todos") {
        var escolhido = autores.find(function (a) { return a.id === filtroAutor && a.ativo; });
        if (escolhido) autorId = escolhido.id;
      }

      rascunho = {
        numero: numero,
        autor_id: autorId,
        data: hojeLisboa(),
        hora: horaLisboa(),
        manchete: "", intro: "", nota: "",
        publicado: false, publicado_em: null, agendarPara: "",
        tips: [novaTip(idPalpite)],
        _novo: true,
        _versao: null
      };
      sugestaoAtual = null;
      assinaturaBaseEdicao = assinaturaSugestao(rascunho);
      avisoDispensadoEm = "";
      tinhaTextoEdicao = false;
      vista = "editor";
      mensagem = null;
      criandoEdicao = false;
      render();
      marcarFormularioGuardado();
    } catch (e) {
      criandoEdicao = false;
      if (!sessao || /Sessão expirada/.test(e.message || "")) { falha(e, ""); return; }
      var texto = e.message || "erro desconhecido";
      if (/row-level security|permission denied/i.test(texto)) texto = "A tua conta não tem permissão para criar edições.";
      mensagem = { tipo: "erro", texto: "Não foi possível criar a edição: " + texto };
      render();
    }
  }

  function editarEdicao(numero) {
    var ed = edicoes.find(function (e) { return Number(e.numero) === Number(numero); });
    if (!ed) return;
    rascunho = {
      numero: Number(ed.numero),
      autor_id: ed.autor_id || (ed.autor && ed.autor.id) || "",
      data: ed.data,
      hora: ed.hora,
      manchete: ed.manchete,
      intro: ed.intro,
      nota: ed.nota || "",
      publicado: !!ed.publicado,
      publicado_em: ed.publicado_em || null,
      agendarPara: estadoPublicacao(ed) === "agendada" ? isoParaInputLisboa(ed.publicado_em) : "",
      tips: atribuirGruposPorEvento((ed.tips || []).map(function (t) {
        return {
          id: String(t.id), destaque: !!t.destaque, unidades: numTexto(t.unidades),
          modalidade: modalidadeDe(t),
          competicaoId: t.competicao_id || "",
          competicao: t.competicao, evento: t.evento,
          eventoEm: t.evento_em ? isoParaInputLisboa(t.evento_em) : "",
          mercado: t.mercado, selecao: t.selecao,
          odd: numTexto(t.odd_ref), horaRef: t.hora_ref, risco: t.risco, tese: t.tese,
          estado: t.estado, notaEstado: t.nota_estado || ""
        };
      })),
      _novo: false,
      _versao: ed.atualizado_em || null
    };
    sugestaoAtual = null;
    assinaturaBaseEdicao = assinaturaSugestao(rascunho);
    avisoDispensadoEm = "";
    tinhaTextoEdicao = !!(String(rascunho.manchete || "").trim() && String(rascunho.intro || "").trim());
    vista = "editor";
    mensagem = null;
    render();
    marcarFormularioGuardado();
  }

  /* ---------- Vistas ---------- */

  function htmlSemConfig() {
    return '' +
      '<div class="vista-cabeca"><h1>Administração</h1><p class="kicker">Falta ligar a base de dados</p></div>' +
      '<div class="admin-cartao">' +
        '<p>Esta área publica edições numa base de dados Supabase. Para a ligar:</p>' +
        '<ol class="admin-passos">' +
          '<li>Cria um projeto em <strong>supabase.com</strong> (plano gratuito).</li>' +
          '<li>No <strong>SQL Editor</strong>, corre as migrações por ordem (<code>20261226000001_esquema_inicial.sql</code>, <code>20261227000002_agendamento.sql</code>, <code>20261227000003_autores.sql</code>, <code>20261227000004_plataforma.sql</code>, <code>20261228000005_contas_leitor.sql</code>, <code>20261229000006_exportar_restaurar.sql</code>, <code>20261230000007_gravacao_atomica.sql</code>, <code>20261230000008_taloes_so_abertos.sql</code>, <code>20261230000009_modalidade_palpites.sql</code>, <code>20261230000010_validacao_evento.sql</code>, <code>20261230000011_competicoes.sql</code>, <code>20261231000012_modalidades_permitidas.sql</code>, <code>20261231000013_inicio_evento.sql</code> e <code>20261231000014_liquidacao_rapida_e_remocao.sql</code>) e depois <code>supabase/seed.sql</code>.</li>' +
          '<li>Em <strong>Authentication → URL Configuration</strong>, adiciona como Redirect URL o endereço desta página (<code>admin.html</code>).</li>' +
          '<li>Em <strong>Project Settings → API</strong>, copia o <em>Project URL</em> e a chave <em>anon / publishable</em> para <code>config.js</code>.</li>' +
        '</ol>' +
        '<p>O guia detalhado está em <code>supabase/README.md</code>. Enquanto os campos estiverem vazios, o site público continua a funcionar com a cópia estática <code>data.js</code>.</p>' +
      '</div>';
  }

  function htmlLogin() {
    return '' +
      '<div class="vista-cabeca"><h1>Entrada</h1><p class="kicker">Só autores autorizados publicam</p></div>' +
      '<div class="admin-cartao">' +
        '<p>Entra com o teu email. Recebes uma ligação mágica da Supabase; ao abri-la neste dispositivo, esta página fica com a sessão iniciada.</p>' +
        msgHTML() +
        '<form id="form-login" class="admin-form" novalidate>' +
          '<div class="campo"><label for="email-admin">Email</label>' +
            '<input id="email-admin" name="email" type="email" autocomplete="email" inputmode="email" required placeholder="nome@exemplo.com" value="' + esc(emailLogin) + '"></div>' +
          '<div class="admin-form-acoes"><button class="botao botao--acento" type="submit">Enviar link de entrada</button></div>' +
        '</form>' +
        '<p class="campo-ajuda">O email tem de estar registado como autor pelo proprietário do Caderno (separador <strong>Autores</strong>). O link abre esta página e inicia sessão; se não chegar, confirma o spam.</p>' +
      '</div>';
  }

  function htmlSemPermissao() {
    return '' +
      '<div class="vista-cabeca"><h1>Sem permissão</h1><p class="kicker">Conta não autorizada</p></div>' +
      '<div class="admin-cartao">' +
        '<p>A conta <strong>' + esc(emailAdmin || "(desconhecida)") + '</strong> não está ligada a nenhum autor ativo.</p>' +
        '<p>Pede ao proprietário do Caderno para adicionar ou reativar o teu email no separador <strong>Autores</strong> (ou confirma <code>admin_emails</code> no SQL Editor) e volta a entrar.</p>' +
        '<div class="admin-form-acoes"><button class="botao" type="button" data-sair>Sair</button></div>' +
      '</div>';
  }

  function htmlSemMigracao() {
    var plataforma = migracaoEmFalta === "plataforma";
    var ficheiro = plataforma ? "supabase/migrations/20261227000004_plataforma.sql" : "supabase/migrations/20261227000003_autores.sql";
    var falta = plataforma
      ? "a camada da Plataforma (painel, lixeira, versões, auditoria e definições do site)"
      : "o suporte a vários autores";
    return '' +
      '<div class="vista-cabeca"><h1>Falta uma migração</h1><p class="kicker">Área de administração por atualizar</p></div>' +
      '<div class="admin-cartao">' +
        '<p>A base de dados ainda não tem ' + falta + '. No <strong>SQL Editor</strong> da Supabase, corre o ficheiro <code>' + ficheiro + '</code> e volta a entrar.</p>' +
        '<p>Nada foi alterado e o site público continua a funcionar.</p>' +
        '<div class="admin-form-acoes"><button class="botao" type="button" data-sair>Sair</button></div>' +
      '</div>';
  }

  function resumoPalpites(ed) {
    var tips = ed.tips || [];
    if (!tips.length) return "Sem palpites";
    var partes = tips.map(function (t) { return "n.º " + t.id + " " + (NOMES_ESTADO[t.estado] || t.estado).toLowerCase(); });
    return tips.length + " palpite" + (tips.length === 1 ? "" : "s") + " · " + partes.join(" · ");
  }

  function htmlAbas() {
    if (!autorAtualEhProprietario() && !podePlataforma()) return "";
    function botao(id, rotulo) {
      var ativa = aba === id;
      return '<button class="admin-aba' + (ativa ? " admin-aba--ativa" : "") + '" type="button" data-aba="' + id + '" aria-pressed="' + (ativa ? "true" : "false") + '">' + rotulo + "</button>";
    }
    return '<nav class="admin-abas" aria-label="Secções da administração">' +
      botao("edicoes", "Edições") +
      (autorAtualEhProprietario() ? botao("autores", "Autores") : "") +
      (podePlataforma() ? botao("plataforma", "Plataforma") : "") +
      "</nav>";
  }

  function htmlAbaEdicoes() {
    var lista = edicoesVisiveis();
    var souProprietario = autorAtualEhProprietario();
    var itens = lista.map(function (ed) {
      var estado = estadoPublicacao(ed);
      var autor = autorDeEdicao(ed);
      var nomeAutor = autor.nome || "—";
      var classeItem = "", etiqueta = "", meta = "", acoes = "";
      if (estado === "publicada") {
        etiqueta = '<span class="admin-etiqueta admin-etiqueta--publicada">Publicada</span>';
        acoes = '<button class="botao" type="button" data-editar="' + esc(ed.numero) + '">Editar / liquidar</button>' +
          '<button class="botao botao--texto" type="button" data-despublicar="' + esc(ed.numero) + '">Despublicar</button>' +
          '<a class="botao botao--texto" href="index.html#/edicao/' + encodeURIComponent(ed.numero) + '" target="_blank" rel="noopener">Ver no site ↗</a>';
      } else if (estado === "agendada") {
        classeItem = " admin-item--agendada";
        etiqueta = '<span class="admin-etiqueta admin-etiqueta--agendada">Agendada</span>';
        meta = " · Agendada para " + esc(fmtLisboa(ed.publicado_em)) + " (hora de Lisboa)";
        acoes = '<button class="botao" type="button" data-editar="' + esc(ed.numero) + '">Editar / liquidar</button>' +
          '<button class="botao botao--texto" type="button" data-publicar-agora="' + esc(ed.numero) + '">Publicar agora</button>' +
          '<button class="botao botao--texto" type="button" data-cancelar-agendamento="' + esc(ed.numero) + '">Cancelar agendamento</button>';
      } else {
        classeItem = " admin-item--rascunho";
        etiqueta = '<span class="admin-etiqueta admin-etiqueta--rascunho">Rascunho</span>';
        acoes = '<button class="botao" type="button" data-editar="' + esc(ed.numero) + '">Editar / liquidar</button>' +
          '<button class="botao botao--acento" type="button" data-publicar="' + esc(ed.numero) + '">Publicar</button>';
      }
      return '' +
        '<li class="admin-item' + classeItem + '">' +
          '<div class="admin-item-info">' +
            '<p class="kicker">Edição n.º ' + esc(ed.numero) + ' · Por ' + esc(nomeAutor) + ' · ' + esc(fmtDataISO(ed.data)) + ' · ' + esc(ed.hora) + '</p>' +
            "<h2>" + esc(ed.manchete || "(sem manchete)") + "</h2>" +
            '<p class="admin-item-meta">' + etiqueta + ' ' + esc(resumoPalpites(ed)) + meta + "</p>" +
          "</div>" +
          '<div class="admin-item-acoes">' + acoes + "</div>" +
        "</li>";
    }).join("");

    var filtro = "";
    if (souProprietario && autores.length > 1) {
      var opcoes = '<option value="todos"' + (filtroAutor === "todos" ? " selected" : "") + '>Todos os autores</option>' +
        autores.map(function (a) {
          return '<option value="' + esc(a.id) + '"' + (filtroAutor === a.id ? " selected" : "") + ">" +
            esc(a.nome) + (a.ativo ? "" : " (inativo)") + "</option>";
        }).join("");
      filtro = '<div class="admin-filtro-autor"><label for="filtro-autor">Filtrar por autor</label>' +
        '<select id="filtro-autor">' + opcoes + "</select></div>";
    }

    var intro = souProprietario
      ? "Publica uma edição nova, agenda-a, corrige uma existente ou gere quem escreve. Vês as edições de todos os autores; cada tipster só vê e edita as suas. O site público lê esta lista em tempo real; as edições agendadas só aparecem à hora marcada."
      : "Publica uma edição nova, agenda-a para uma data futura ou abre uma existente para corrigir a odd, liquidar palpites ou despublicar. Só vês e editas as tuas edições. O site público lê esta lista em tempo real; as edições agendadas só aparecem à hora marcada.";

    var vazio;
    if (souProprietario && filtroAutor !== "todos") {
      vazio = '<div class="vazio"><p>Este autor ainda não tem edições.</p><p>Cria a primeira com <strong>Nova edição</strong>.</p></div>';
    } else if (!souProprietario) {
      vazio = '<div class="vazio"><p>Ainda não publicaste nenhuma edição.</p><p>Cria a primeira com <strong>Nova edição</strong>. Se precisares de ajuda, contacta o responsável do Caderno.</p></div>';
    } else {
      vazio = '<div class="vazio"><p>Ainda não há edições na base de dados.</p><p>Cria a primeira com <strong>Nova edição</strong>.</p></div>';
    }

    return '<p class="admin-intro">' + intro + "</p>" + filtro + htmlPorLiquidar() +
      (lista.length ? '<ul class="admin-lista">' + itens + "</ul>" : vazio);
  }

  function htmlAutorForm() {
    var f = autorForm;
    var editando = !!f.id;
    var ehProprio = editando && f.id === autorAtual.id;
    var ehOwner = f.papel === "proprietario";
    return '' +
      '<form id="form-autor" class="admin-autor-form admin-form" novalidate>' +
        "<h2>" + (editando ? "Editar autor" : "Novo autor") + "</h2>" +
        '<div class="admin-grelha admin-grelha--2">' +
          '<div class="campo"><label for="autor-nome">Nome (assinatura)</label>' +
            '<input id="autor-nome" name="nome" type="text" required maxlength="80" autocomplete="off" value="' + esc(f.nome) + '" placeholder="Nome do autor"></div>' +
          '<div class="campo"><label for="autor-slug">Slug (endereço público)</label>' +
            '<input id="autor-slug" name="slug" type="text" required maxlength="40" autocomplete="off" spellcheck="false" value="' + esc(f.slug) + '" placeholder="ana-silva"></div>' +
          '<div class="campo"><label for="autor-email">Email (entrada no /admin)</label>' +
            '<input id="autor-email" name="email" type="email" required autocomplete="off" spellcheck="false" value="' + esc(f.email) + '" placeholder="ana@exemplo.com"' + (ehProprio ? " readonly" : "") + '></div>' +
          '<div class="campo"><label for="autor-bio">Biografia curta (opcional)</label>' +
            '<textarea id="autor-bio" name="bio" rows="2" maxlength="600" placeholder="Uma ou duas frases sobre o autor.">' + esc(f.bio) + "</textarea></div>" +
        "</div>" +
        (editando
          ? '<div class="campo admin-campo-check"><label class="admin-check"><input name="ativo" type="checkbox"' + (f.ativo ? " checked" : "") + (ehOwner ? " disabled" : "") + "> Autor ativo (pode entrar e publicar)</label></div>"
          : "") +
        '<p class="campo-ajuda">O slug é o endereço público: <code>#/autor/</code> + slug. O email nunca aparece no site; serve apenas para o autor pedir a ligação mágica de entrada.' +
          (ehProprio ? " Para mudar o teu próprio email, altera <code>admin_emails</code> no SQL Editor e volta a entrar." : "") + "</p>" +
        '<p class="erro" id="admin-erro-autor" role="alert"></p>' +
        '<div class="admin-form-acoes">' +
          '<button class="botao botao--acento" type="submit"' + (guardandoAutor ? " disabled" : "") + ">" + (editando ? "Guardar alterações" : "Criar autor") + "</button>" +
          '<button class="botao botao--texto" type="button" data-fechar-autor>Cancelar</button>' +
        "</div>" +
      "</form>";
  }

  function htmlAbaAutores() {
    var formulario = autorForm ? htmlAutorForm() : "";
    var itens = autores.map(function (a) {
      var ehProprio = a.papel === "proprietario";
      var acoes = '<button class="botao" type="button" data-editar-autor="' + esc(a.id) + '">Editar</button>';
      if (!ehProprio) {
        acoes += '<button class="botao botao--texto" type="button" data-alternar-autor="' + esc(a.id) + '">' + (a.ativo ? "Desativar" : "Reativar") + "</button>";
      }
      if (autorAtualTemCapacidade("autores.papel")) {
        acoes += '<button class="botao botao--texto" type="button" data-papel-autor="' + esc(a.id) + '" data-papel-alvo="' + (ehProprio ? "tipster" : "proprietario") + '">' +
          (ehProprio ? "Tornar tipster" : "Tornar proprietário") + "</button>";
      }
      acoes += '<a class="botao botao--texto" href="index.html#/autor/' + encodeURIComponent(a.slug) + '" target="_blank" rel="noopener">Ver no site ↗</a>';
      return '' +
        '<li class="admin-item admin-item--autor' + (a.ativo ? "" : " admin-item--inativo") + '">' +
          '<div class="admin-item-info">' +
            '<p class="kicker">' + (a.edicoes === 1 ? "1 edição" : a.edicoes + " edições") + "</p>" +
            "<h2>" + esc(a.nome) + "</h2>" +
            '<p class="admin-autor-perfil">' +
              '<span class="admin-etiqueta ' + (ehProprio ? "admin-etiqueta--proprietario" : "admin-etiqueta--tipster") + '">' + esc(rotuloPapel(a.papel)) + "</span>" +
              (a.ativo ? "" : '<span class="admin-etiqueta admin-etiqueta--inativo">Inativo</span>') +
              '<span class="admin-autor-slug">#' + esc(a.slug) + ' · <a href="mailto:' + esc(a.email) + '">' + esc(a.email) + "</a></span>" +
            "</p>" +
            (a.bio ? '<p class="autor-bio">' + esc(a.bio) + "</p>" : "") +
          "</div>" +
          '<div class="admin-item-acoes">' + acoes + "</div>" +
        "</li>";
    }).join("");

    return formulario +
      '<p class="admin-intro">Cada autor tem um perfil público (nome, slug e biografia) e um email de entrada. Os tipsters só veem e editam as suas edições; os proprietários veem e editam tudo. Podes promover outro autor a proprietário (ou torná-lo tipster), mas o Caderno nunca fica sem um proprietário ativo. Os emails nunca aparecem no site público. Para convidar alguém, cria aqui o autor e diz-lhe para pedir a ligação mágica em <code>admin.html</code> com esse email.</p>' +
      (autores.length
        ? '<ul class="admin-lista">' + itens + "</ul>"
        : '<div class="vazio"><p>Ainda não há autores.</p></div>');
  }

  function htmlPainel() {
    var souProprietario = autorAtualEhProprietario();
    var naAbaAutores = souProprietario && aba === "autores";
    var naAbaPlataforma = podePlataforma() && aba === "plataforma";
    var acoesCabeca;
    if (naAbaAutores) {
      acoesCabeca = '<button class="botao botao--acento" type="button" data-novo-autor>Novo autor</button>' +
        '<button class="botao botao--texto" type="button" data-sair>Sair</button>';
    } else if (naAbaPlataforma) {
      acoesCabeca = '<button class="botao" type="button" data-atualizar-plataforma' + (pCarregando ? " disabled" : "") + ">" + (pCarregando ? "A atualizar…" : "Atualizar") + "</button>" +
        '<button class="botao botao--texto" type="button" data-sair>Sair</button>';
    } else {
      acoesCabeca = '<button class="botao botao--acento" type="button" data-nova>' + (criandoEdicao ? "A criar…" : "Nova edição") + "</button>" +
        '<button class="botao botao--texto" type="button" data-sair>Sair</button>';
    }
    var titulo = naAbaAutores ? "Autores" : naAbaPlataforma ? "Plataforma" : "Edições";
    return '' +
      '<div class="admin-cabeca">' +
        '<div><p class="kicker kicker--acento">' + esc(rotuloPapel(autorAtual.papel)) + " · " + esc(autorAtual.nome) + " · " + esc(emailAdmin) + "</p>" +
          "<h1>" + titulo + "</h1></div>" +
        '<div class="admin-acoes">' + acoesCabeca + "</div>" +
      "</div>" +
      htmlAbas() +
      msgHTML() +
      (naAbaAutores ? htmlAbaAutores() : naAbaPlataforma ? htmlAbaPlataforma() : htmlAbaEdicoes());
  }

  function opcoesHTML(lista, atual, rotulos) {
    return lista.map(function (v) {
      return '<option value="' + esc(v) + '"' + (v === atual ? " selected" : "") + ">" + esc(rotulos ? rotulos[v] || v : v) + "</option>";
    }).join("");
  }

  var CATALOGO = window.CADERNO_CATALOGO || {
    modalidades: function () { return ["Futebol", "NBA", "Hóquei no gelo", "Ténis"]; },
    competicoesDe: function () { return []; },
    mercadosDe: function () { return []; },
    selecoesDe: function () { return []; },
    inferirModalidade: function () { return "Futebol"; }
  };
  var VALIDACAO = window.CADERNO_VALIDACAO || {
    modalidadeEhConfronto: function () { return false; },
    normalizarEvento: function (m, v) { return String(v == null ? "" : v).trim(); },
    validarEvento: function (m, v) {
      var t = String(v == null ? "" : v).trim();
      return { ok: !!t, valor: t, erro: t ? "" : "Falta o evento." };
    },
    dicaEvento: function () { return "Texto descritivo do evento."; },
    placeholderEvento: function () { return "Nome do evento"; }
  };
  var VALOR_OUTRO = "__outro__";
  var sequenciaDatalist = 0;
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
      var titulo = opcoes.titulo || "Confirmar";
      var texto = esc(opcoes.mensagem || "").replace(/\n/g, "<br>");
      var campo = opcoes.campo
        ? '<div class="campo"><label for="dlg-acao-campo">' + esc(opcoes.campoRotulo || "Confirmação") + '</label>' +
          '<input id="dlg-acao-campo" type="text" autocomplete="off" spellcheck="false" value="' + esc(opcoes.valorInicial || "") + '" placeholder="' + esc(opcoes.placeholder || "") + '"></div>'
        : "";
      dialog.innerHTML = '<div class="dialogo-corpo">' +
        '<div class="dialogo-topo"><span class="kicker kicker--acento">O Caderno</span>' +
        '<button class="dialogo-fechar" type="button" data-acao-cancelar>Fechar</button></div>' +
        '<h2 id="dlg-acao-titulo" tabindex="-1">' + esc(titulo) + '</h2>' +
        '<p class="dialogo-sub">' + texto + '</p>' +
        campo +
        '<div class="dialogo-acoes">' +
          '<button class="botao botao--texto" type="button" data-acao-cancelar>Cancelar</button>' +
          '<button class="botao ' + (opcoes.perigo ? "botao--perigo" : "botao--acento") + '" type="button" data-acao-confirmar>' + esc(opcoes.confirmar || "Confirmar") + '</button>' +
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

  function modalidadeDe(tip) {
    if (tip && tip.modalidade) return String(tip.modalidade);
    return CATALOGO.inferirModalidade ? CATALOGO.inferirModalidade(tip || {}) : "Futebol";
  }

  function opcoesModalidade(atual) {
    var lista = modalidadesLista();
    if (atual && lista.indexOf(atual) === -1) lista.push(atual);
    return lista.map(function (v) {
      return '<option value="' + esc(v) + '"' + (v === atual ? " selected" : "") + ">" + esc(v) + "</option>";
    }).join("");
  }

  function campoCompeticaoHTML(modalidade, tip) {
    tip = tip || {};
    var idAtual = tip.competicaoId || "";
    var nomeAtual = tip.competicao || "";
    var lista = competicoesDeModalidade(modalidade);
    var compAtual = idAtual ? competicoesCatalogo.find(function (c) { return c.id === idAtual; }) : null;
    if (compAtual && !lista.some(function (c) { return c.id === compAtual.id; })) lista.push(compAtual);
    lista = lista.filter(function (c) {
      return c.ativo !== false || c.id === idAtual || c.nome === nomeAtual;
    });
    var itens = [];
    if (nomeAtual) {
      var ligado = compAtual || lista.find(function (c) { return c.nome === nomeAtual; });
      if (ligado && ligado.nome !== nomeAtual) {
        itens.push({ valor: nomeAtual, nome: nomeAtual, id: ligado.id, rotulo: nomeAtual + " (nome da publicação)" });
      }
    }
    lista.forEach(function (c) {
      var renomeada = idAtual === c.id && nomeAtual && nomeAtual !== c.nome;
      itens.push({
        valor: c.nome, nome: c.nome, id: c.id,
        rotulo: c.nome + (renomeada ? " (nome atual)" : "")
      });
    });
    if (nomeAtual && !itens.some(function (o) { return o.valor === nomeAtual; })) {
      var idLigado = compAtual ? compAtual.id : (idAtual || "");
      itens.push({
        valor: nomeAtual, nome: nomeAtual, id: idLigado,
        rotulo: nomeAtual + (idLigado ? " (nome da publicação)" : "")
      });
    }
    var opcoes = '<option value=""' + (!nomeAtual ? " selected" : "") + '>Escolhe…</option>';
    opcoes += itens.map(function (o) {
      return '<option value="' + esc(o.valor) + '" data-id="' + esc(o.id) + '" data-nome="' + esc(o.nome) + '"' +
        (o.valor === nomeAtual ? " selected" : "") + '>' + esc(o.rotulo) + "</option>";
    }).join("");
    opcoes += '<option value="' + VALOR_OUTRO + '">Outro (escrever)…</option>';
    return '<div class="campo"><label>Competição</label>' +
      '<select data-campo="competicao" required>' + opcoes + '</select>' +
      '<input data-campo="competicaoOutro" type="text" required maxlength="120" value="" placeholder="Premier League" hidden>' +
      '</div>';
  }

  function campoCatalogoHTML(campoNome, rotulo, lista, atual, placeholder) {
    lista = Array.isArray(lista) ? lista.slice() : [];
    atual = atual ? String(atual) : "";
    if (!atual && !lista.length) atual = VALOR_OUTRO;
    var outroVisivel = atual === VALOR_OUTRO;
    if (atual && atual !== VALOR_OUTRO && lista.indexOf(atual) === -1) lista.unshift(atual);
    var opcoes = '<option value=""' + (!atual ? " selected" : "") + '>Escolhe…</option>';
    opcoes += lista.map(function (v) {
      return '<option value="' + esc(v) + '"' + (v === atual ? " selected" : "") + ">" + esc(v) + "</option>";
    }).join("");
    opcoes += '<option value="' + VALOR_OUTRO + '"' + (outroVisivel ? " selected" : "") + '>Outro (escrever)…</option>';
    return '<div class="campo"><label>' + esc(rotulo) + '</label>' +
      '<select data-campo="' + campoNome + '" required>' + opcoes + '</select>' +
      '<input data-campo="' + campoNome + 'Outro" type="text" required maxlength="120" value="" placeholder="' + esc(placeholder) + '"' + (outroVisivel ? "" : " hidden") + '>' +
      '</div>';
  }

  function atualizarCampoOutro(bloco, campoNome) {
    var select = bloco.querySelector('[data-campo="' + campoNome + '"]');
    var outro = bloco.querySelector('[data-campo="' + campoNome + 'Outro"]');
    if (!select || !outro) return;
    var mostrar = select.value === VALOR_OUTRO;
    outro.hidden = !mostrar;
    outro.required = mostrar;
    if (mostrar) outro.focus();
  }

  function opcoesDatalistHTML(lista) {
    return (Array.isArray(lista) ? lista : []).map(function (v) {
      return '<option value="' + esc(v) + '"></option>';
    }).join("");
  }

  function mercadoEscolhido(bloco) {
    var select = bloco.querySelector('[data-campo="mercado"]');
    if (!select) return "";
    if (select.value === VALOR_OUTRO) {
      var outro = bloco.querySelector('[data-campo="mercadoOutro"]');
      return outro ? outro.value.trim() : "";
    }
    return select.value.trim();
  }

  function atualizarSelecoes(bloco) {
    var lista = bloco.querySelector("[data-selecoes]");
    if (!lista) return;
    var mercado = mercadoEscolhido(bloco);
    var sugestoes = CATALOGO.selecoesDe ? CATALOGO.selecoesDe(mercado) : [];
    lista.innerHTML = opcoesDatalistHTML(sugestoes);
  }

  function normalizarTexto(s) {
    return String(s == null ? "" : s)
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  }

  function dividirEvento(evento) {
    var partes = String(evento || "").split(/\s+(?:–|—|-|vs\.?|v\.?)\s+/i)
      .map(function (p) { return p.trim(); }).filter(Boolean);
    return partes.length === 2 ? partes : null;
  }

  function fraseEvento(t) {
    if (!t.evento) return "";
    var partes = dividirEvento(t.evento);
    var frase = partes ? partes[0] + " recebe " + partes[1] : t.evento;
    if (t.competicao) frase += " (" + t.competicao + ")";
    return frase + ".";
  }

  function mancheteDe(t) {
    var sel = (t.selecao || "").trim();
    var partes = dividirEvento(t.evento);
    if (partes && sel) {
      var alvo = normalizarTexto(sel);
      if (alvo === normalizarTexto(partes[0])) return sel + " em casa";
      if (alvo === normalizarTexto(partes[1])) return sel + " em " + partes[0];
    }
    if (t.evento && sel) return t.evento + ": " + sel;
    if (sel) return sel + " em destaque";
    return t.evento || "";
  }

  function tipsParaSugestao(dados) {
    return ((dados && dados.tips) || []).filter(function (t) {
      return t && (String(t.selecao || "").trim() || String(t.evento || "").trim());
    });
  }

  function contarValoresUnicos(lista) {
    var vistos = {};
    var total = 0;
    (lista || []).forEach(function (v) {
      var chave = normalizarTexto(v);
      if (!chave || vistos[chave]) return;
      vistos[chave] = true;
      total += 1;
    });
    return total;
  }

  function valorUnico(lista) {
    var vistos = {};
    var unico = "";
    var total = 0;
    (lista || []).forEach(function (v) {
      var texto = String(v || "").trim();
      var chave = normalizarTexto(texto);
      if (!texto || !chave || vistos[chave]) return;
      vistos[chave] = true;
      total += 1;
      unico = texto;
    });
    return total === 1 ? unico : "";
  }

  function chaveEventoSugestao(t) {
    var evento = String(t && t.evento || "").trim();
    if (!evento) return "__" + String(t && t.id || "");
    return [t.modalidade || "", t.competicao || "", evento].map(function (v) {
      return String(v).trim().toLowerCase();
    }).join("|");
  }

  function assinaturaSugestao(dados) {
    return JSON.stringify(tipsParaSugestao(dados).map(function (t) {
      return [
        String(t.id || ""),
        t.destaque ? "1" : "0",
        String(t.modalidade || "").trim(),
        String(t.competicao || "").trim(),
        String(t.evento || "").trim(),
        String(t.mercado || "").trim(),
        String(t.selecao || "").trim()
      ];
    }));
  }

  function gerarSugestaoTexto(dados) {
    var tips = tipsParaSugestao(dados);
    if (!tips.length) return null;
    var destaques = tips.filter(function (t) { return t.destaque; });
    var destaqueUnico = destaques.length === 1 ? destaques[0] : null;
    var totalEventos = contarValoresUnicos(tips.map(chaveEventoSugestao));
    var modalidadeUnica = valorUnico(tips.map(function (t) { return t.modalidade; }));
    var totalModalidades = contarValoresUnicos(tips.map(function (t) { return t.modalidade; }));
    var frases = [];
    var manchete;

    if (totalEventos <= 1) {
      var ancora = destaqueUnico || tips[0];
      var evento = fraseEvento(ancora);
      if (evento) frases.push(evento);
      else if (ancora.evento || ancora.selecao) {
        frases.push("Esta edição centra-se em " + String(ancora.evento || ancora.selecao).trim() + ".");
      }
      if (ancora.selecao) {
        var inicio = destaqueUnico ? "O destaque é " : (tips.length === 1 ? "O palpite é " : "Em foco está ");
        frases.push(inicio + ancora.selecao +
          (ancora.mercado ? " no mercado " + ancora.mercado : "") + ".");
      }
      if (tips.length > 1) frases.push("O mesmo encontro reúne mais do que uma leitura.");
      manchete = mancheteDe(ancora);
    } else {
      if (modalidadeUnica) {
        manchete = modalidadeUnica + ": as leituras desta edição";
        frases.push("Esta edição reúne várias leituras em " + modalidadeUnica + ".");
      } else if (totalModalidades > 1) {
        manchete = "Várias modalidades: as leituras desta edição";
        frases.push("Esta edição cruza várias modalidades.");
      } else {
        manchete = "As leituras desta edição";
        frases.push("Esta edição reúne várias leituras.");
      }
      if (destaqueUnico) {
        if (destaqueUnico.selecao) {
          var fraseDestaque = "O destaque é " + destaqueUnico.selecao;
          if (destaqueUnico.mercado) fraseDestaque += " no mercado " + destaqueUnico.mercado;
          if (destaqueUnico.evento) fraseDestaque += ", em " + destaqueUnico.evento;
          frases.push(fraseDestaque + ".");
        }
        frases.push("A par desse destaque, o caderno segue outros encontros" +
          (modalidadeUnica ? " da mesma modalidade." : (totalModalidades > 1 ? " e modalidades." : ".")));
      } else if (destaques.length > 1) {
        frases.push("A edição tem mais do que um palpite em destaque.");
        frases.push(modalidadeUnica ? "O caderno segue outros encontros da mesma modalidade."
          : (totalModalidades > 1 ? "O caderno segue encontros de várias modalidades." : "O caderno segue outras leituras."));
      } else {
        frases.push(modalidadeUnica ? "O caderno segue encontros da mesma modalidade."
          : (totalModalidades > 1 ? "O caderno segue encontros de várias modalidades." : "O caderno segue outras leituras."));
      }
    }

    return {
      manchete: String(manchete || "").slice(0, 180),
      intro: frases.join(" ")
    };
  }

  function estruturaTese(t) {
    var lados = dividirEvento(t.evento);
    var alvo = lados ? lados[0] + " e " + lados[1] : (t.evento || "[equipas/jogadores]");
    var comp = t.competicao ? " (" + t.competicao + ")" : "";
    var detalhes = [];
    if (t.mercado) detalhes.push(t.mercado);
    if (t.odd) detalhes.push("odd " + String(t.odd).replace(".", ","));
    if (t.risco) detalhes.push("risco " + t.risco);
    var selecao = t.selecao || "[seleção]";
    return "Contexto: [forma recente de " + alvo + comp + "].\n" +
      "Confronto: [histórico direto e estilo de jogo].\n" +
      "Valor: [porque é que " + selecao + (detalhes.length ? " (" + detalhes.join(", ") + ")" : "") + " faz sentido a esta cotação].";
  }

  function atualizarSugestaoInterface() {
    var form = document.getElementById("form-editor");
    if (!form) return;
    var dados = lerFormulario();
    var temPalpites = !!(dados && tipsParaSugestao(dados).length);
    var botao = form.querySelector("[data-sugerir-texto]");
    if (botao) {
      botao.disabled = !temPalpites;
      botao.title = temPalpites ? "" : "Preenche o evento ou a seleção de pelo menos um palpite.";
    }
    var painel = form.querySelector("[data-sugestao]");
    if (painel) {
      painel.hidden = !(sugestaoAtual && sugestaoAtual.mostrada);
      var campoManchete = painel.querySelector("[data-sugestao-manchete]");
      var campoIntro = painel.querySelector("[data-sugestao-intro]");
      if (campoManchete) campoManchete.textContent = sugestaoAtual ? sugestaoAtual.manchete : "";
      if (campoIntro) campoIntro.textContent = sugestaoAtual ? sugestaoAtual.intro : "";
    }
    var assinaturaAtual = dados ? assinaturaSugestao(dados) : "";
    var mudouSugestao = !!(sugestaoAtual && dados && assinaturaAtual !== sugestaoAtual.assinatura);
    var textoPreenchido = !!(dados && String(dados.manchete || "").trim() && String(dados.intro || "").trim());
    var mudouBase = !!(dados && textoPreenchido && assinaturaBaseEdicao !== assinaturaAtual);
    var painelAtual = !!(sugestaoAtual && sugestaoAtual.mostrada && !mudouSugestao);
    var mostrarAviso = !painelAtual && (mudouSugestao || mudouBase) && avisoDispensadoEm !== assinaturaAtual;
    var aviso = form.querySelector("[data-sugestao-aviso]");
    if (aviso) {
      aviso.hidden = !mostrarAviso;
      var textoAviso = aviso.querySelector("[data-sugestao-aviso-texto]");
      if (textoAviso) {
        textoAviso.textContent = mostrarAviso
          ? (mudouSugestao && sugestaoAtual
            ? "A edição mudou desde a última sugestão — revê a manchete e a intro."
            : "A edição mudou. A manchete e a intro são de toda a edição — revê o texto ou gera nova sugestão.")
          : "";
      }
    }
  }

  async function aplicarSugestaoCampo(campo, texto, mensagemConfirmacao, titulo) {
    if (!campo || !texto) return false;
    if (campo.value.trim()) {
      var ok = await confirmar(mensagemConfirmacao, {
        titulo: titulo,
        confirmar: "Substituir",
        perigo: true
      });
      if (!ok) return false;
    }
    campo.value = texto;
    mostrarErroEditor("");
    campo.focus();
    if (vista === "editor") atualizarEstadoFormulario();
    return true;
  }

  function mostrarSugestaoTexto() {
    var dados = lerFormulario();
    if (!dados) return;
    var sugestao = gerarSugestaoTexto(dados);
    if (!sugestao || !sugestao.manchete || !sugestao.intro) {
      mostrarErroEditor("Preenche o evento ou a seleção de pelo menos um palpite para gerar a sugestão.");
      return;
    }
    sugestaoAtual = {
      manchete: sugestao.manchete,
      intro: sugestao.intro,
      assinatura: assinaturaSugestao(dados),
      mostrada: true
    };
    avisoDispensadoEm = "";
    mostrarErroEditor("");
    atualizarSugestaoInterface();
    var painel = document.querySelector("#form-editor [data-sugestao]");
    if (painel && painel.scrollIntoView) painel.scrollIntoView({ block: "nearest" });
  }

  function alinharBaseTextoComSugestao() {
    if (!sugestaoAtual) return;
    var cm = document.getElementById("ed-manchete");
    var ci = document.getElementById("ed-intro");
    assinaturaBaseEdicao = sugestaoAtual.assinatura;
    avisoDispensadoEm = "";
    tinhaTextoEdicao = !!(String(cm && cm.value || "").trim() && String(ci && ci.value || "").trim());
    atualizarSugestaoInterface();
  }

  async function aplicarSugestaoManchete() {
    if (!sugestaoAtual) return;
    var ok = await aplicarSugestaoCampo(
      document.getElementById("ed-manchete"),
      sugestaoAtual.manchete,
      "Substituir a manchete atual pela sugestão?",
      "Aplicar manchete"
    );
    if (ok) alinharBaseTextoComSugestao();
  }

  async function aplicarSugestaoIntro() {
    if (!sugestaoAtual) return;
    var ok = await aplicarSugestaoCampo(
      document.getElementById("ed-intro"),
      sugestaoAtual.intro,
      "Substituir a intro atual pela sugestão?",
      "Aplicar intro"
    );
    if (ok) alinharBaseTextoComSugestao();
  }

  async function sugerirEstruturaTese(bloco) {
    if (!bloco) return;
    var dados = lerFormulario();
    if (!dados) return;
    var campoId = bloco.querySelector('[data-campo="id"]');
    var id = campoId ? campoId.value.trim() : "";
    var tip = dados.tips.find(function (t) { return t.id === id; }) || {};
    var campo = bloco.querySelector('[data-campo="tese"]');
    await aplicarSugestaoCampo(
      campo,
      estruturaTese(tip),
      "Substituir a tese atual pela estrutura sugerida?",
      "Sugerir estrutura da tese"
    );
  }

  function atualizarCatalogoModalidade(grupo) {
    var selModalidade = grupo.querySelector('[data-campo="modalidade"]');
    if (!selModalidade) return;
    var modalidade = selModalidade.value;

    var compSelect = grupo.querySelector('[data-campo="competicao"]');
    var compOutro = grupo.querySelector('[data-campo="competicaoOutro"]');
    if (compSelect) {
      var tmpComp = document.createElement("div");
      tmpComp.innerHTML = campoCompeticaoHTML(modalidade, {});
      var novoComp = tmpComp.querySelector('[data-campo="competicao"]');
      if (novoComp) compSelect.innerHTML = novoComp.innerHTML;
      if (compOutro) {
        compOutro.value = "";
        compOutro.hidden = true;
        compOutro.required = false;
      }
    }

    var mercadoLista = mercadosAtivosDeModalidade(modalidade);
    Array.prototype.forEach.call(grupo.querySelectorAll("[data-palpite]"), function (bloco) {
      var selectMercado = bloco.querySelector('[data-campo="mercado"]');
      var outroMercado = bloco.querySelector('[data-campo="mercadoOutro"]');
      if (selectMercado) {
        var tmpMercado = document.createElement("div");
        tmpMercado.innerHTML = campoCatalogoHTML("mercado", "Mercado", mercadoLista, "", "Resultado Final");
        var novoMercado = tmpMercado.querySelector('[data-campo="mercado"]');
        var novoOutroMercado = tmpMercado.querySelector('[data-campo="mercadoOutro"]');
        if (novoMercado) selectMercado.innerHTML = novoMercado.innerHTML;
        if (outroMercado && novoOutroMercado) {
          outroMercado.value = "";
          outroMercado.hidden = novoOutroMercado.hidden;
          outroMercado.required = novoOutroMercado.required;
        }
      }
      atualizarSelecoes(bloco);
      atualizarResumoPalpite(bloco);
    });

    atualizarAjudaEvento(grupo);
    validarEventoBloco(grupo, false, false);
    atualizarResumoEvento(grupo);
    atualizarAvisosDuplicados(grupo);
  }

  function atualizarAjudaEvento(bloco) {
    var sel = bloco.querySelector('[data-campo="modalidade"]');
    var modalidade = sel ? sel.value : "";
    var input = bloco.querySelector('[data-campo="evento"]');
    var ajuda = bloco.querySelector("[data-ajuda-evento]");
    if (ajuda) ajuda.textContent = VALIDACAO.dicaEvento(modalidade);
    if (input) input.placeholder = VALIDACAO.placeholderEvento(modalidade);
  }

  function mostrarErroEvento(bloco, texto) {
    var input = bloco.querySelector('[data-campo="evento"]');
    var erro = bloco.querySelector("[data-erro-evento]");
    if (erro) {
      erro.textContent = texto || "";
      erro.hidden = !texto;
    }
    if (input) {
      if (texto) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    }
  }

  function validarEventoBloco(bloco, normalizar, mostrarVazio) {
    var sel = bloco.querySelector('[data-campo="modalidade"]');
    var input = bloco.querySelector('[data-campo="evento"]');
    if (!input) return { ok: true, valor: "", erro: "" };
    var res = VALIDACAO.validarEvento(sel ? sel.value : "", input.value);
    if (normalizar && res.ok) input.value = res.valor;
    var erro = res.ok ? "" : ((input.value.trim() || mostrarVazio) ? res.erro : "");
    mostrarErroEvento(bloco, erro);
    return res;
  }

  function mostrarErroInicioEvento(grupo, texto) {
    var input = grupo.querySelector('[data-campo="eventoEm"]');
    var erro = grupo.querySelector("[data-erro-eventoEm]");
    if (erro) {
      erro.textContent = texto || "";
      erro.hidden = !texto;
    }
    if (input) {
      if (texto) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    }
  }

  function validarInicioEventoBloco(grupo) {
    var input = grupo ? grupo.querySelector('[data-campo="eventoEm"]') : null;
    if (!input) return { ok: true, valor: "" };
    var valor = String(input.value || "").trim();
    if (!valor) { mostrarErroInicioEvento(grupo, ""); return { ok: true, valor: "" }; }
    var conv = lisboaInputParaISO(valor);
    mostrarErroInicioEvento(grupo, conv.ok ? "" : conv.erro);
    return conv;
  }

  function tipEhNovo(id, numero) {
    var ed = (edicoes || []).find(function (e) { return Number(e.numero) === Number(numero); });
    if (!ed) return true;
    return !(ed.tips || []).some(function (t) { return String(t.id) === String(id); });
  }

  function erroInicioEventoTip(t, numero) {
    var valor = String(t && t.eventoEm || "").trim();
    if (!valor) return tipEhNovo(t && t.id, numero) ? "Falta a data e hora de início do evento." : "";
    var conv = lisboaInputParaISO(valor);
    return conv.ok ? "" : conv.erro;
  }

  function marcarErrosEvento(dados) {
    var grupos = document.querySelectorAll("#admin-palpites [data-evento-grupo]");
    Array.prototype.forEach.call(grupos, function (grupo) {
      var sel = grupo.querySelector('[data-campo="modalidade"]');
      var input = grupo.querySelector('[data-campo="evento"]');
      var res = VALIDACAO.validarEvento(sel ? sel.value : "", input ? input.value : "");
      mostrarErroEvento(grupo, res.ok ? "" : res.erro);
      var grupoId = grupo.getAttribute("data-evento-grupo") || "";
      var erroInicio = "";
      (dados.tips || []).forEach(function (t) {
        if (erroInicio || (t._grupo || "") !== grupoId) return;
        erroInicio = erroInicioEventoTip(t, dados.numero);
      });
      mostrarErroInicioEvento(grupo, erroInicio);
    });
  }

  function resumoPalpiteTexto(t) {
    var partes = [];
    if (t.destaque) partes.push("Destaque");
    if (t.selecao) partes.push(t.selecao);
    if (t.mercado) partes.push(t.mercado);
    if (t.odd) partes.push("odd " + t.odd);
    if (t.estado) partes.push(NOMES_ESTADO[t.estado] || t.estado);
    return partes.length ? partes.join(" · ") : "Sem dados ainda";
  }

  function atualizarResumoPalpite(bloco) {
    var alvo = bloco.querySelector("[data-palpite-resumo]");
    if (!alvo) return;
    function valor(nome) {
      var c = bloco.querySelector('[data-campo="' + nome + '"]');
      return c ? c.value.trim() : "";
    }
    var destaque = bloco.querySelector('[data-campo="destaque"]');
    alvo.textContent = resumoPalpiteTexto({
      destaque: !!(destaque && destaque.checked),
      selecao: valor("selecao"),
      mercado: mercadoEscolhido(bloco),
      odd: valor("odd"),
      estado: valor("estado")
    });
  }

  function atualizarResumosDoGrupo(grupo) {
    Array.prototype.forEach.call(grupo.querySelectorAll("[data-palpite]"), atualizarResumoPalpite);
  }

  function resumoEventoTexto(t) {
    var partes = [];
    if (t.modalidade) partes.push(t.modalidade);
    if (t.competicao) partes.push(t.competicao);
    partes.push(t.evento || "Sem evento");
    partes.push(t.total + " " + (t.total === 1 ? "palpite" : "palpites"));
    return partes.join(" · ");
  }

  function atualizarResumoEvento(grupo) {
    var alvo = grupo.querySelector("[data-evento-resumo]");
    if (!alvo) return;
    var selModalidade = grupo.querySelector('[data-campo="modalidade"]');
    var selComp = grupo.querySelector('[data-campo="competicao"]');
    var compOutro = grupo.querySelector('[data-campo="competicaoOutro"]');
    var evento = grupo.querySelector('[data-campo="evento"]');
    var competicao = "";
    if (selComp) {
      if (selComp.value === VALOR_OUTRO) competicao = compOutro ? compOutro.value.trim() : "";
      else competicao = selComp.value.trim();
    }
    alvo.textContent = resumoEventoTexto({
      modalidade: selModalidade ? selModalidade.value.trim() : "",
      competicao: competicao,
      evento: evento ? evento.value.trim() : "",
      total: grupo.querySelectorAll("[data-palpite]").length
    });
  }

  function atualizarAvisosDuplicados(grupo) {
    if (!grupo) return;
    var blocos = Array.prototype.slice.call(grupo.querySelectorAll("[data-palpite]"));
    var contagem = {};
    var chaves = [];
    blocos.forEach(function (bloco) {
      var sel = bloco.querySelector('[data-campo="selecao"]');
      var mercado = mercadoEscolhido(bloco);
      var selecao = sel ? sel.value.trim() : "";
      var chave = mercado && selecao ? normalizarTexto(mercado) + "|" + normalizarTexto(selecao) : "";
      chaves.push(chave);
      if (chave) contagem[chave] = (contagem[chave] || 0) + 1;
    });
    blocos.forEach(function (bloco, i) {
      var repetido = !!chaves[i] && contagem[chaves[i]] > 1;
      var aviso = bloco.querySelector("[data-aviso-duplicado]");
      var avisoTopo = bloco.querySelector("[data-aviso-duplicado-topo]");
      if (aviso) aviso.hidden = !repetido;
      if (avisoTopo) avisoTopo.hidden = !repetido;
    });
  }

  function lerCamposEvento(grupo) {
    function campo(nome) { return grupo.querySelector('[data-campo="' + nome + '"]'); }
    function campoCompeticao() {
      var select = campo("competicao");
      if (!select) return { id: "", nome: "" };
      if (select.value === VALOR_OUTRO) {
        var outro = campo("competicaoOutro");
        return { id: "", nome: outro ? outro.value.trim() : "" };
      }
      var opcao = select.options[select.selectedIndex];
      return {
        id: opcao ? String(opcao.getAttribute("data-id") || "") : "",
        nome: opcao ? String(opcao.getAttribute("data-nome") || select.value || "").trim() : select.value.trim()
      };
    }
    var selModalidade = campo("modalidade");
    var modalidade = selModalidade ? selModalidade.value.trim() : "";
    var inputEvento = campo("evento");
    var eventoBruto = inputEvento ? inputEvento.value.trim() : "";
    var resEvento = VALIDACAO.validarEvento(modalidade, eventoBruto);
    var inputInicio = campo("eventoEm");
    var competicaoEscolhida = campoCompeticao();
    return {
      modalidade: modalidade,
      competicaoId: competicaoEscolhida.id,
      competicao: competicaoEscolhida.nome,
      evento: resEvento.ok ? resEvento.valor : eventoBruto,
      eventoEm: inputInicio ? inputInicio.value.trim() : ""
    };
  }

  function definirPalpiteAberto(bloco, rolar) {
    var blocos = document.querySelectorAll("#admin-palpites [data-palpite]");
    Array.prototype.forEach.call(blocos, function (b) {
      var aberto = b === bloco;
      b.classList.toggle("admin-palpite--aberto", aberto);
      var botao = b.querySelector("[data-alternar-palpite]");
      if (botao) botao.setAttribute("aria-expanded", aberto ? "true" : "false");
      var corpo = b.querySelector("[data-palpite-corpo]");
      if (corpo) corpo.hidden = !aberto;
      var alternar = b.querySelector("[data-palpite-alternar]");
      if (alternar) alternar.textContent = aberto ? "Fechar" : "Editar";
    });
    if (bloco && rolar && bloco.scrollIntoView) bloco.scrollIntoView({ block: "nearest" });
  }

  function palpiteInvalido(t, numero) {
    if (!t || !t.id || !/^[A-Za-z0-9._-]+$/.test(t.id)) return true;
    if (!t.modalidade || !t.competicao) return true;
    if (!VALIDACAO.validarEvento(t.modalidade, t.evento).ok) return true;
    if (erroInicioEventoTip(t, numero)) return true;
    if (!t.mercado || !t.selecao || !t.tese) return true;
    if (!(Number(t.unidades) > 0)) return true;
    if (!(Number(t.odd) >= 1.01)) return true;
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t.horaRef)) return true;
    if (RISCOS.indexOf(t.risco) === -1) return true;
    if (ESTADOS.indexOf(t.estado) === -1) return true;
    return false;
  }

  function abrirPrimeiroPalpiteComErro(dados) {
    var blocos = document.querySelectorAll("#admin-palpites [data-palpite]");
    if (!blocos.length) return;
    var alvo = null;
    for (var i = 0; i < blocos.length; i++) {
      if (dados.tips[i] && palpiteInvalido(dados.tips[i], dados.numero)) {
        alvo = blocos[i];
        break;
      }
    }
    if (!alvo) {
      for (var j = 0; j < blocos.length; j++) {
        var grupo = blocos[j].closest ? blocos[j].closest("[data-evento-grupo]") : null;
        if (grupo && grupo.querySelector("[data-erro-evento]:not([hidden]), [data-erro-eventoEm]:not([hidden])")) {
          alvo = blocos[j];
          break;
        }
      }
    }
    if (!alvo) alvo = blocos[0];
    definirPalpiteAberto(alvo, true);
    if (alvo.scrollIntoView) alvo.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  function tipFormHTML(tip) {
    var mercados = mercadosAtivosDeModalidade(modalidadeDe(tip));
    var selecoes = CATALOGO.selecoesDe ? CATALOGO.selecoesDe(tip.mercado) : [];
    var seqPalpite = ++sequenciaDatalist;
    var idDatalistSelecoes = "selecoes-mercado-" + seqPalpite;
    var idCorpoPalpite = "palpite-corpo-" + seqPalpite;
    return '' +
      '<article class="admin-palpite" data-palpite data-palpite-id="' + esc(tip.id || "") + '">' +
        '<header class="admin-palpite-topo">' +
          '<button class="admin-palpite-resumo" type="button" data-alternar-palpite aria-expanded="false" aria-controls="' + idCorpoPalpite + '">' +
            '<span class="kicker kicker--acento">Palpite <span data-palpite-numero>' + esc(tip.id || "—") + '</span></span>' +
            '<span class="admin-palpite-resumo-texto" data-palpite-resumo>' + esc(resumoPalpiteTexto(tip)) + '</span>' +
            '<span class="admin-palpite-aviso-duplicado" data-aviso-duplicado-topo hidden>Repetido</span>' +
            '<span class="admin-palpite-alternar" data-palpite-alternar>Editar</span>' +
          '</button>' +
          '<div class="admin-palpite-acoes">' +
            '<button class="botao botao--texto" type="button" data-duplicar-palpite>Duplicar</button>' +
            '<button class="botao botao--texto" type="button" data-remover-palpite>Remover</button>' +
          '</div>' +
        '</header>' +
        '<div class="admin-palpite-corpo" id="' + idCorpoPalpite + '" data-palpite-corpo>' +
        '<div class="admin-grelha admin-grelha--3">' +
          '<div class="campo"><label>ID (automático)</label><input data-campo="id" type="text" required maxlength="20" value="' + esc(tip.id) + '" readonly></div>' +
          '<div class="campo"><label>Unidades (u)</label><input data-campo="unidades" type="number" step="0.01" min="0.01" required value="' + esc(tip.unidades) + '"></div>' +
          '<div class="campo"><label>Odd de referência</label><input data-campo="odd" type="number" step="0.01" min="1.01" required value="' + esc(tip.odd) + '" placeholder="1.88"></div>' +
        '</div>' +
        '<div class="admin-grelha admin-grelha--2">' +
          campoCatalogoHTML("mercado", "Mercado", mercados, tip.mercado, "Resultado Final") +
          '<div class="campo"><label>Seleção</label><input data-campo="selecao" type="text" required list="' + idDatalistSelecoes + '" autocomplete="off" value="' + esc(tip.selecao) + '" placeholder="Equipa ou mercado">' +
            '<datalist id="' + idDatalistSelecoes + '" data-selecoes>' + opcoesDatalistHTML(selecoes) + '</datalist>' +
            '<span class="campo-aviso" data-aviso-duplicado hidden>Já existe neste evento um palpite com o mesmo mercado e seleção. Podes guardar na mesma.</span></div>' +
          '<div class="campo"><label>Risco</label><select data-campo="risco">' + opcoesHTML(RISCOS, tip.risco, NOMES_RISCO) + '</select></div>' +
          '<div class="campo"><label>Hora da odd</label><input data-campo="horaRef" type="time" required value="' + esc(tip.horaRef) + '"></div>' +
          '<div class="campo"><label>Estado</label><select data-campo="estado">' + opcoesHTML(ESTADOS, tip.estado, NOMES_ESTADO) + '</select></div>' +
          '<div class="campo admin-campo-check"><label class="admin-check"><input data-campo="destaque" type="checkbox"' + (tip.destaque ? " checked" : "") + '> Destaque na edição</label>' +
            '<span class="campo-ajuda">Escolha única: um só destaque por edição; serve de âncora à sugestão de manchete e intro.</span></div>' +
        '</div>' +
        '<div class="campo"><div class="campo-topo"><label>Tese</label><button class="botao botao--texto campo-sugerir" type="button" data-sugerir-tese>Sugerir estrutura</button></div><textarea data-campo="tese" rows="4" required placeholder="Porque é que este palpite faz sentido?">' + esc(tip.tese) + '</textarea>' +
          '<span class="campo-ajuda">Checklist rápido: forma recente · confronto direto · ausências/lesões · motivação · valor da odd face ao risco.</span></div>' +
        '<div class="campo"><label>Nota de estado (opcional — aparece por baixo do palpite)</label><textarea data-campo="notaEstado" rows="2" placeholder="Resultado final: … Palpite ganho.">' + esc(tip.notaEstado) + '</textarea></div>' +
        '</div>' +
      '</article>';
  }

  function eventoGrupoHTML(grupo) {
    var modalidade = grupo.modalidade || "Futebol";
    var dicaEvento = VALIDACAO.dicaEvento(modalidade);
    var placeholderEvento = VALIDACAO.placeholderEvento(modalidade);
    return '' +
      '<section class="admin-evento" data-evento-grupo="' + esc(grupo.id) + '">' +
        '<header class="admin-evento-topo">' +
          '<span class="kicker kicker--acento">Evento</span>' +
          '<span class="admin-evento-resumo" data-evento-resumo>' +
            esc(resumoEventoTexto({ modalidade: modalidade, competicao: grupo.competicao || "", evento: grupo.evento || "", total: grupo.tips.length })) +
          '</span>' +
        '</header>' +
        '<div class="admin-evento-campos admin-grelha admin-grelha--2">' +
          '<div class="campo"><label>Modalidade</label><select data-campo="modalidade" required>' + opcoesModalidade(modalidade) + '</select></div>' +
          campoCompeticaoHTML(modalidade, { competicaoId: grupo.competicaoId, competicao: grupo.competicao }) +
          '<div class="campo"><label>Evento</label><input data-campo="evento" type="text" required maxlength="120" value="' + esc(grupo.evento) + '" placeholder="' + esc(placeholderEvento) + '">' +
            '<span class="campo-ajuda" data-ajuda-evento>' + esc(dicaEvento) + '</span>' +
            '<span class="campo-erro" data-erro-evento role="alert" hidden></span></div>' +
          '<div class="campo"><label>Início do evento</label><input data-campo="eventoEm" type="datetime-local" value="' + esc(grupo.eventoEm || "") + '" aria-describedby="ajuda-inicio-' + esc(grupo.id) + '">' +
            '<span class="campo-ajuda" id="ajuda-inicio-' + esc(grupo.id) + '">Data e hora de Lisboa. Registo e edição de talões fecham nesta hora.</span>' +
            '<span class="campo-erro" data-erro-eventoEm role="alert" hidden></span></div>' +
        '</div>' +
        '<div class="admin-evento-palpites">' + grupo.tips.map(tipFormHTML).join("") + '</div>' +
        '<div class="admin-evento-acoes"><button class="botao botao--texto" type="button" data-adicionar-palpite-no-evento>Adicionar palpite neste evento</button></div>' +
      '</section>';
  }

  function htmlEditor() {
    var r = rascunho;
    var estado = estadoPublicacao(r);
    var publicada = estado === "publicada";
    var agendada = estado === "agendada";
    var rotuloEstado = publicada ? "Edição publicada" : agendada ? "Edição agendada" : (r._novo ? "Nova edição" : "Rascunho");
    var acoes;
    var botaoLixeira = (!r._novo && (autorAtualEhProprietario() || estado === "rascunho"))
      ? '<button class="botao botao--texto botao--perigo" type="button" data-apagar-edicao>Enviar para a lixeira</button>'
      : "";
    if (publicada) {
      acoes = '<button class="botao botao--acento" type="button" data-guardar="guardar">Guardar alterações (site atualiza já)</button>' +
        '<button class="botao botao--texto" type="button" data-guardar="despublicar">Despublicar</button>' + botaoLixeira;
    } else if (agendada) {
      acoes = '<button class="botao botao--acento" type="button" data-guardar="guardar">Guardar alterações</button>' +
        '<button class="botao" type="button" data-guardar="publicar_agora">Publicar agora</button>' +
        '<button class="botao botao--texto" type="button" data-guardar="cancelar_agendamento">Cancelar agendamento</button>' + botaoLixeira;
    } else {
      acoes = '<button class="botao" type="button" data-guardar="rascunho">Guardar rascunho</button>' +
        '<button class="botao botao--acento" type="button" data-guardar="publicar" id="botao-publicar">' + (r.agendarPara ? "Agendar publicação" : "Publicar edição") + '</button>' + botaoLixeira;
    }
    var publicacaoHTML;
    if (publicada) {
      publicacaoHTML = '<p class="admin-nota-publicacao">No ar desde <strong>' + esc(fmtLisboa(r.publicado_em)) + '</strong> (hora de Lisboa). Para agendar de novo, despublica primeiro.</p>';
    } else if (agendada) {
      publicacaoHTML = '' +
        '<div class="campo admin-agendamento">' +
          '<label for="ed-publicar-em">Publicar em (hora de Lisboa)</label>' +
          '<input id="ed-publicar-em" name="publicarEm" type="datetime-local" value="' + esc(r.agendarPara || "") + '" aria-describedby="ajuda-publicar-em">' +
          '<span class="campo-ajuda" id="ajuda-publicar-em">Esta edição está agendada e ainda não aparece no site. Muda a data/hora para reagendar (a Data e a Hora da edição acompanham); <strong>Guardar alterações</strong> mantém o agendamento. Para publicar já, usa <strong>Publicar agora</strong>.</span>' +
        '</div>';
    } else {
      publicacaoHTML = '' +
        '<div class="campo admin-agendamento">' +
          '<label for="ed-publicar-em">Publicar em (opcional — hora de Lisboa)</label>' +
          '<input id="ed-publicar-em" name="publicarEm" type="datetime-local" value="' + esc(r.agendarPara || "") + '" aria-describedby="ajuda-publicar-em">' +
          '<span class="campo-ajuda" id="ajuda-publicar-em">Escolhe uma data futura para a edição aparecer sozinha à hora marcada; a Data e a Hora da edição acompanham. Vazio ou no passado: publica assim que guardares.</span>' +
        '</div>';
    }
    var autorHTML;
    if (autorAtualEhProprietario()) {
      var autorEdicao = r.autor_id || "";
      var opcoesAutor = autores.filter(function (a) { return a.ativo || a.id === autorEdicao; }).map(function (a) {
        return '<option value="' + esc(a.id) + '"' + (a.id === autorEdicao ? " selected" : "") + ">" +
          esc(a.nome) + " — " + esc(rotuloPapel(a.papel)) + (a.ativo ? "" : " (inativo)") + "</option>";
      }).join("");
      autorHTML = '<div class="campo"><label for="ed-autor">Autor (assinatura)</label>' +
        '<select id="ed-autor" name="autorId" required>' + opcoesAutor + "</select>" +
        '<span class="campo-ajuda">A edição é assinada por este autor e aparece com o nome dele no site.</span></div>';
    } else {
      var nomeProprio = autorDeEdicao({ autor: autorAtual }).nome || autorAtual.nome;
      autorHTML = '<p class="admin-byline">Assinada por <strong>' + esc(nomeProprio) + "</strong> · o teu perfil público é " +
        '<a href="index.html#/autor/' + encodeURIComponent(autorAtual.slug) + '" target="_blank" rel="noopener">#' + esc(autorAtual.slug) + " ↗</a></p>";
    }
    return '' +
      '<form id="form-editor" class="admin-form" novalidate>' +
        '<div class="admin-cabeca">' +
          '<div>' +
            '<p class="kicker kicker--acento">' + rotuloEstado + '</p>' +
            '<h1>Edição n.º ' + esc(r.numero) + '</h1>' +
          '</div>' +
          '<div class="admin-acoes"><button class="botao" type="button" data-previsualizar>Pré-visualizar como leitor</button><button class="botao botao--texto" type="button" data-voltar>← Voltar</button></div>' +
        '</div>' +
        msgHTML() +
        '<div class="admin-cartao">' +
          '<div class="admin-grelha admin-grelha--3">' +
            '<div class="campo"><label for="ed-numero">Número</label><input id="ed-numero" type="text" value="' + esc(r.numero) + '" readonly></div>' +
            '<div class="campo"><label for="ed-data">Data</label><input id="ed-data" name="data" type="date" required value="' + esc(r.data) + '"></div>' +
            '<div class="campo"><label for="ed-hora">Hora</label><input id="ed-hora" name="hora" type="time" required value="' + esc(r.hora) + '"></div>' +
          '</div>' +
          autorHTML +
          publicacaoHTML +
          '<div class="campo"><div class="campo-topo"><label for="ed-manchete">Manchete</label><button class="botao botao--texto campo-sugerir" type="button" data-sugerir-texto>Sugerir manchete e intro</button></div><input id="ed-manchete" name="manchete" type="text" required maxlength="180" value="' + esc(r.manchete) + '" placeholder="Uma frase que abre a edição."></div>' +
          '<div class="campo"><label for="ed-intro">Intro</label><textarea id="ed-intro" name="intro" rows="3" required placeholder="O parágrafo de abertura.">' + esc(r.intro) + '</textarea>' +
            '<span class="campo-ajuda">A manchete e a intro apresentam a edição toda, não um palpite isolado. Se a edição mudar, revê o texto ou gera nova sugestão.</span></div>' +
          '<div class="admin-sugestao-aviso" data-sugestao-aviso role="status" hidden>' +
            '<span data-sugestao-aviso-texto></span>' +
            '<span class="admin-sugestao-aviso-acoes">' +
              '<button class="botao botao--texto" type="button" data-sugerir-do-aviso>Sugerir agora</button>' +
              '<button class="botao botao--texto" type="button" data-dispensar-aviso>Dispensar</button>' +
            '</span>' +
          '</div>' +
          '<div class="admin-sugestao" data-sugestao aria-live="polite" hidden>' +
            '<div class="admin-sugestao-cabeca">' +
              '<div><p class="kicker kicker--acento">Proposta para a edição inteira</p><p class="admin-sugestao-sub">Baseada em todos os palpites atuais</p></div>' +
              '<button class="botao botao--texto" type="button" data-fechar-sugestao>Fechar</button>' +
            '</div>' +
            '<div class="admin-sugestao-item"><div class="admin-sugestao-topo"><span class="admin-sugestao-rotulo">Manchete</span><button class="botao botao--texto" type="button" data-aplicar-sugestao-manchete>Aplicar manchete</button></div><p class="admin-sugestao-texto" data-sugestao-manchete></p></div>' +
            '<div class="admin-sugestao-item"><div class="admin-sugestao-topo"><span class="admin-sugestao-rotulo">Intro</span><button class="botao botao--texto" type="button" data-aplicar-sugestao-intro>Aplicar intro</button></div><p class="admin-sugestao-texto" data-sugestao-intro></p></div>' +
          '</div>' +
          '<div class="campo"><label for="ed-nota">Nota da edição (opcional)</label><textarea id="ed-nota" name="nota" rows="2">' + esc(r.nota) + '</textarea></div>' +
        '</div>' +
        '<div class="admin-secao-cabeca">' +
          '<h2>Eventos e palpites</h2>' +
          '<button class="botao" type="button" data-adicionar-evento>Adicionar novo evento</button>' +
        '</div>' +
        '<div id="admin-palpites">' + agruparTips(r.tips).map(eventoGrupoHTML).join("") + '</div>' +
        '<p class="erro" id="admin-erro-editor" role="alert"></p>' +
        '<p class="admin-estado-form" id="admin-estado-form" role="status" aria-live="polite"></p>' +
        '<div class="admin-acoes admin-acoes--fim">' + acoes + '</div>' +
        '<p class="campo-ajuda">Ao publicar, o site mostra a alteração de imediato; se escolheres uma data futura em <strong>Publicar em</strong>, a edição fica agendada e aparece sozinha à hora marcada. Rascunhos e edições agendadas ficam só visíveis aqui. Para liquidar um palpite, muda o campo <strong>Estado</strong> (e escreve a nota de estado) e guarda. Os números das edições e os IDs dos palpites são atribuídos automaticamente pela base de dados para não colidirem entre autores.</p>' +
        '<p class="campo-ajuda">Usa <strong>Pré-visualizar como leitor</strong> antes de publicar. Guia rápido em <code>docs/guia-tipsters.md</code> · dúvidas: <a href="mailto:ocadernodeapostas@gmail.com">ocadernodeapostas@gmail.com</a>.</p>' +
      '</form>';
  }

  function render() {
    if (vista === "sem-config") el.admin.innerHTML = htmlSemConfig();
    else if (vista === "carregando") el.admin.innerHTML = '<div class="vazio"><p class="kicker">A abrir a administração…</p></div>';
    else if (vista === "login") el.admin.innerHTML = htmlLogin();
    else if (vista === "sem-permissao") el.admin.innerHTML = htmlSemPermissao();
    else if (vista === "sem-migracao") el.admin.innerHTML = htmlSemMigracao();
    else if (vista === "painel") el.admin.innerHTML = htmlPainel();
    else if (vista === "editor") el.admin.innerHTML = htmlEditor();
    else el.admin.innerHTML = "";
    if (vista === "editor") {
      atualizarBotaoPublicar();
      atualizarEstadoFormulario();
      document.querySelectorAll("#admin-palpites [data-evento-grupo]").forEach(function (grupo) {
        atualizarResumoEvento(grupo);
        atualizarAvisosDuplicados(grupo);
      });
      var primeiroPalpite = document.querySelector("#admin-palpites [data-palpite]");
      if (primeiroPalpite) definirPalpiteAberto(primeiroPalpite, false);
    }
  }

  function atualizarBotaoPublicar() {
    var botao = document.getElementById("botao-publicar");
    if (!botao) return;
    var campo = document.getElementById("ed-publicar-em");
    var valor = campo ? campo.value : "";
    if (!valor) { botao.textContent = "Publicar edição"; return; }
    var conv = lisboaInputParaISO(valor);
    if (!conv.ok) { botao.textContent = "Agendar publicação"; return; }
    botao.textContent = new Date(conv.iso).getTime() > Date.now()
      ? "Agendar para " + fmtLisboa(conv.iso, true)
      : "Publicar edição";
  }

  /* ---------- Alterações não guardadas e pré-visualização ---------- */

  function instantaneoFormulario() {
    var dados = lerFormulario();
    return dados ? JSON.stringify(dados) : "";
  }

  function temAlteracoesNaoGuardadas() {
    if (vista !== "editor" || !document.getElementById("form-editor")) return false;
    return instantaneoFormulario() !== formularioBase;
  }

  function atualizarEstadoFormulario() {
    var alvo = document.getElementById("admin-estado-form");
    if (!alvo) return;
    var sujo = temAlteracoesNaoGuardadas();
    alvo.textContent = sujo ? "Tens alterações por guardar." : "Sem alterações por guardar.";
    alvo.className = "admin-estado-form" + (sujo ? " admin-estado-form--sujo" : "");
    atualizarSugestaoInterface();
  }

  function marcarFormularioGuardado() {
    formularioBase = instantaneoFormulario();
    atualizarEstadoFormulario();
  }

  function previewDadoHTML(rotulo, valorHtml, extra) {
    return '<div class="dado' + (extra ? " " + extra : "") + '"><dt>' + esc(rotulo) + '</dt>' +
      '<span class="pontos" aria-hidden="true"></span><dd>' + valorHtml + '</dd></div>';
  }

  function chaveEventoPreview(tip) {
    var evento = String(tip && tip.evento || "").trim();
    if (!evento) return "__palpite__" + String(tip && tip.id || "");
    return [
      String(tip.modalidade || "").trim(),
      String(tip.competicao || "").trim(),
      evento
    ].join("|");
  }

  function agruparTipsPreview(tips) {
    var grupos = [];
    var porChave = {};
    (tips || []).forEach(function (t) {
      var chave = chaveEventoPreview(t);
      if (!porChave[chave]) {
        porChave[chave] = {
          modalidade: t.modalidade || "",
          competicao: t.competicao || "",
          evento: t.evento || "",
          eventoEm: t.eventoEm || "",
          tips: []
        };
        grupos.push(porChave[chave]);
      }
      porChave[chave].tips.push(t);
    });
    return grupos;
  }

  function normalizarTextoModalidadePreview(valor) {
    var texto = String(valor == null ? "" : valor).trim().toLowerCase();
    if (texto.normalize) texto = texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return texto;
  }

  function agruparModalidadesPreview(eventos) {
    var modulos = [];
    var porChave = {};
    (eventos || []).forEach(function (grupo) {
      var nome = String(grupo.modalidade || "").trim() || "Outra modalidade";
      var chave = normalizarTextoModalidadePreview(nome);
      if (!porChave[chave]) {
        porChave[chave] = { modalidade: nome, eventos: [] };
        modulos.push(porChave[chave]);
      }
      porChave[chave].eventos.push(grupo);
    });
    return modulos;
  }

  function modalidadeAtivaPreview(modulos, pedida) {
    if (!pedida) return "";
    var chave = normalizarTextoModalidadePreview(pedida);
    for (var i = 0; i < modulos.length; i++) {
      if (normalizarTextoModalidadePreview(modulos[i].modalidade) === chave) return modulos[i].modalidade;
    }
    return "";
  }

  function contagemPalpitesPreview(modulo) {
    var total = 0;
    modulo.eventos.forEach(function (grupo) { total += grupo.tips.length; });
    return total;
  }

  function previewFiltroModalidadesHTML(modulos, total, ativa) {
    function botao(valor, rotulo, contagem) {
      return '<button class="filtro" type="button" data-preview-modalidade="' + esc(valor) + '" aria-pressed="' +
        (ativa === valor ? "true" : "false") + '">' + esc(rotulo) + '<sup>' + contagem + '</sup></button>';
    }
    var botoes = botao("", "Todas", total);
    modulos.forEach(function (modulo) {
      botoes += botao(modulo.modalidade, modulo.modalidade, contagemPalpitesPreview(modulo));
    });
    return '<div class="palpites-filtros">' +
      '<p class="palpites-filtros-rotulo">Modalidade</p>' +
      '<div class="filtros" role="group" aria-label="Filtrar palpites por modalidade">' + botoes + '</div>' +
      '</div>';
  }

  function previewSecaoModalidadeHTML(modulo, ativa, indice) {
    var oculto = !!ativa && ativa !== modulo.modalidade;
    var contagem = contagemPalpitesPreview(modulo);
    var id = "preview-modalidade-" + indice;
    return '<section class="modalidade"' + (oculto ? " hidden" : "") + ' aria-labelledby="' + id + '">' +
      '<header class="modalidade-cabeca">' +
        '<h2 class="modalidade-titulo" id="' + id + '">' + esc(modulo.modalidade) + '</h2>' +
        '<p class="modalidade-contagem">' + contagem + (contagem === 1 ? " palpite" : " palpites") + '</p>' +
      '</header>' +
      modulo.eventos.map(previewEventoHTML).join("") +
      '</section>';
  }

  function previewPalpitesHTML(dados, modalidade) {
    var eventos = agruparTipsPreview(dados.tips || []);
    var modulos = agruparModalidadesPreview(eventos);
    if (modulos.length > 1) {
      var ativa = modalidadeAtivaPreview(modulos, modalidade);
      return previewFiltroModalidadesHTML(modulos, (dados.tips || []).length, ativa) +
        modulos.map(function (modulo, indice) {
          return previewSecaoModalidadeHTML(modulo, ativa, indice);
        }).join("");
    }
    return eventos.map(previewEventoHTML).join("");
  }

  function previewPalpiteHTML(t) {
    var estadoClasse = ESTADOS.indexOf(t.estado) !== -1 ? t.estado : "pendente";
    var selo = NOMES_ESTADO[estadoClasse] || "Em aberto";
    var odd = Number(t.odd);
    var oddTxt = isFinite(odd) && odd > 0 ? odd.toFixed(2) : "—";
    var unidades = t.unidades ? String(t.unidades).replace(".", ",") + "u" : "—";
    var risco = t.risco ? String(t.risco).charAt(0).toUpperCase() + String(t.risco).slice(1) : "—";
    var id = t.id || "—";
    return '<article class="palpite' + (t.destaque ? " palpite--destaque" : "") + '">' +
      '<header class="palpite-topo">' +
        '<span class="palpite-num">Palpite n.º ' + esc(id) + '</span>' +
        '<span class="palpite-unidades">' + esc(unidades) + '</span>' +
      '</header>' +
      '<div class="palpite-corpo">' +
        '<div class="palpite-prosa">' +
          '<p class="palpite-mercado">' + esc(t.mercado || "—") + '</p>' +
          '<h3 class="palpite-selecao">' + esc(t.selecao || "—") + '</h3>' +
          '<p class="tese">' + esc(t.tese || "(sem tese)") + '</p>' +
        '</div>' +
        '<aside class="palpite-ficha" aria-label="Ficha do palpite n.º ' + esc(id) + '">' +
          '<dl class="dados">' +
            previewDadoHTML("Odd ref.", esc(oddTxt) + "<small>às " + esc(t.horaRef || "--:--") + "</small>", "dado--odd") +
            previewDadoHTML("Risco", esc(risco)) +
          '</dl>' +
          '<div class="palpite-acoes"><span class="selo selo--' + esc(estadoClasse) + '">' + esc(selo) + '</span></div>' +
        '</aside>' +
      '</div>' +
      (t.notaEstado ? '<p class="nota-estado">' + esc(t.notaEstado) + '</p>' : "") +
    '</article>';
  }

  function previewEventoHTML(grupo) {
    var kicker = [grupo.modalidade, grupo.competicao].filter(Boolean).join(" · ") || "(sem competição)";
    var contagem = grupo.tips.length > 1
      ? '<p class="evento-contagem">' + grupo.tips.length + ' palpites</p>'
      : "";
    var inicio = "";
    if (grupo.eventoEm) {
      var conv = lisboaInputParaISO(grupo.eventoEm);
      if (conv.ok) inicio = fmtLisboa(conv.iso, true);
    }
    return '<article class="evento">' +
      '<header class="evento-topo">' +
        '<div class="evento-cabeca">' +
          '<p class="palpite-kicker">' + esc(kicker) + '</p>' +
          '<h2 class="palpite-evento">' + esc(grupo.evento || "(sem evento)") + '</h2>' +
          (inicio ? '<p class="evento-inicio">Início: ' + esc(inicio) + '</p>' : '') +
        '</div>' +
        contagem +
      '</header>' +
      '<div class="evento-palpites">' + grupo.tips.map(previewPalpiteHTML).join("") + '</div>' +
    '</article>';
  }

  function previewEdicaoHTML(dados) {
    var autor = null;
    for (var i = 0; i < autores.length; i++) {
      if (autores[i].id === dados.autor_id) { autor = autores[i]; break; }
    }
    var nomeAutor = autor ? autor.nome : (autorAtual ? autorAtual.nome : "—");
    var dataTxt = dados.data ? fmtDataISO(dados.data) : "(sem data)";
    var tipsHTML = previewPalpitesHTML(dados, previewModalidade);
    if (!tipsHTML) tipsHTML = '<p class="admin-preview-vazio">Ainda não há palpites no formulário.</p>';
    return '<article class="edicao admin-preview-edicao">' +
      '<header class="edicao-cabeca">' +
        '<div class="edicao-linha">' +
          '<p class="kicker kicker--acento">Edição n.º ' + esc(dados.numero) + '</p>' +
          '<p class="edicao-data">' + esc(dataTxt) + (dados.hora ? ' · ' + esc(dados.hora) : "") + '</p>' +
        '</div>' +
        '<h1 class="manchete">' + esc(dados.manchete || "(sem manchete)") + '</h1>' +
        '<p class="entrada">' + esc(dados.intro || "(sem intro)") + '</p>' +
        '<p class="byline">Por <strong>' + esc(nomeAutor) + '</strong></p>' +
      '</header>' +
      '<section class="palpites" aria-label="Palpites desta edição">' + tipsHTML + '</section>' +
      (dados.nota ? '<p class="edicao-nota">' + esc(dados.nota) + '</p>' : "") +
    '</article>';
  }

  function fecharPrevisualizacao() {
    var d = dialogoPreview;
    dialogoPreview = null;
    if (!d) return;
    try { if (d.open) d.close(); } catch (e) {}
    if (d.parentNode) d.parentNode.removeChild(d);
  }

  function abrirPrevisualizacao() {
    var dados = lerFormulario();
    if (!dados) return;
    fecharPrevisualizacao();
    previewModalidade = "";
    var erros = validarRascunho(dados);
    marcarErrosEvento(dados);
    var avisoFalta = erros.length
      ? '<p class="admin-preview-aviso admin-preview-aviso--falta"><strong>Faltam campos obrigatórios.</strong> Os campos vazios aparecem entre parênteses; completa-os antes de publicar.</p>'
      : "";
    var dialog = document.createElement("dialog");
    dialog.id = "dialogo-preview";
    dialog.className = "dialogo admin-preview-dialog";
    dialog.setAttribute("aria-labelledby", "preview-titulo");
    dialog.innerHTML = '<div class="dialogo-corpo admin-preview">' +
      '<div class="admin-preview-topo">' +
        '<p class="kicker kicker--acento" id="preview-titulo">Pré-visualização · só tu vês</p>' +
        '<button class="botao botao--texto" type="button" data-fechar-preview>Voltar ao editor</button>' +
      '</div>' +
      '<p class="admin-preview-sub">Assim é que os leitores verão esta edição. Nada foi guardado nem publicado; o que vês vem do formulário atual.</p>' +
      avisoFalta +
      previewEdicaoHTML(dados) +
      '<div class="admin-acoes admin-acoes--fim"><button class="botao botao--acento" type="button" data-fechar-preview>Voltar ao editor</button></div>' +
    '</div>';
    document.body.appendChild(dialog);
    dialog._dadosPreview = dados;
    dialog.addEventListener("click", function (ev) {
      if (ev.target === dialog || (ev.target && ev.target.closest && ev.target.closest("[data-fechar-preview]"))) {
        dialog.close();
        return;
      }
      var botao = ev.target && ev.target.closest ? ev.target.closest("[data-preview-modalidade]") : null;
      if (botao && dialog._dadosPreview) {
        previewModalidade = botao.getAttribute("data-preview-modalidade") || "";
        var secao = dialog.querySelector("section.palpites");
        if (secao) {
          secao.outerHTML = '<section class="palpites" aria-label="Palpites desta edição">' +
            previewPalpitesHTML(dialog._dadosPreview, previewModalidade) + '</section>';
          var botoes = dialog.querySelectorAll("[data-preview-modalidade]");
          for (var i = 0; i < botoes.length; i++) {
            if ((botoes[i].getAttribute("data-preview-modalidade") || "") === previewModalidade) {
              botoes[i].focus({ preventScroll: true });
              break;
            }
          }
        }
      }
    });
    dialog.addEventListener("close", function () {
      previewModalidade = "";
      if (dialog.parentNode) dialog.parentNode.removeChild(dialog);
      if (dialogoPreview === dialog) dialogoPreview = null;
    });
    dialogoPreview = dialog;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }

  /* ---------- Leitura/validação do formulário ---------- */

  function lerFormulario() {
    var form = document.getElementById("form-editor");
    if (!form) return null;
    function val(nome) {
      var c = form.querySelector('[name="' + nome + '"]');
      return c ? c.value.trim() : "";
    }
    var tips = [];
    form.querySelectorAll("#admin-palpites [data-evento-grupo]").forEach(function (grupo) {
      var ev = lerCamposEvento(grupo);
      var grupoId = grupo.getAttribute("data-evento-grupo") || "";
      grupo.querySelectorAll("[data-palpite]").forEach(function (bloco) {
        function campo(nome) { return bloco.querySelector('[data-campo="' + nome + '"]'); }
        function campoCatalogo(nome) {
          var select = campo(nome);
          if (!select) return "";
          if (select.value === VALOR_OUTRO) {
            var outro = campo(nome + "Outro");
            return outro ? outro.value.trim() : "";
          }
          return select.value.trim();
        }
        var destaque = campo("destaque");
        tips.push({
          id: campo("id").value.trim(),
          destaque: !!(destaque && destaque.checked),
          unidades: campo("unidades").value.trim(),
          modalidade: ev.modalidade,
          competicaoId: ev.competicaoId,
          competicao: ev.competicao,
          evento: ev.evento,
          eventoEm: ev.eventoEm,
          mercado: campoCatalogo("mercado"),
          selecao: campo("selecao").value.trim(),
          odd: campo("odd").value.trim(),
          horaRef: campo("horaRef").value.trim(),
          risco: campo("risco").value,
          tese: campo("tese").value.trim(),
          estado: campo("estado").value,
          notaEstado: campo("notaEstado").value.trim(),
          _grupo: grupoId
        });
      });
    });
    return {
      numero: rascunho.numero,
      autor_id: val("autorId") || (rascunho && rascunho.autor_id) || "",
      data: val("data"), hora: val("hora"),
      manchete: val("manchete"), intro: val("intro"), nota: val("nota"),
      tips: tips, agendarPara: val("publicarEm"),
      publicado: rascunho.publicado, publicado_em: rascunho.publicado_em
    };
  }

  function validarRascunho(dados) {
    var erros = [];
    if (!dados.autor_id) erros.push("Falta escolher o autor.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dados.data)) erros.push("Data inválida.");
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(dados.hora)) erros.push("Hora inválida (HH:MM).");
    if (!dados.manchete) erros.push("Falta a manchete.");
    if (!dados.intro) erros.push("Falta a intro.");
    if (!dados.tips.length) erros.push("A edição precisa de pelo menos um palpite.");
    var vistos = {};
    dados.tips.forEach(function (t, i) {
      var ref = "Palpite " + (t.id || "#" + (i + 1));
      if (!t.id) erros.push(ref + ": falta o ID.");
      else if (!/^[A-Za-z0-9._-]+$/.test(t.id)) erros.push(ref + ": o ID só pode ter letras, números, ponto, hífen ou underscore.");
      else if (vistos[t.id]) erros.push("ID de palpite repetido nesta edição: " + t.id + ".");
      else {
        vistos[t.id] = true;
        var dona = edicoes.find(function (e) {
          return Number(e.numero) !== Number(dados.numero) && (e.tips || []).some(function (x) { return String(x.id) === t.id; });
        });
        if (dona) erros.push("O ID " + t.id + " já pertence à edição n.º " + dona.numero + ".");
      }
      if (!t.modalidade) erros.push(ref + ": falta a modalidade.");
      if (!t.competicao) erros.push(ref + ": falta a competição.");
      var resEvento = VALIDACAO.validarEvento(t.modalidade, t.evento);
      if (!resEvento.ok) erros.push(ref + ": " + resEvento.erro);
      var erroInicio = erroInicioEventoTip(t, dados.numero);
      if (erroInicio) erros.push(ref + ": " + erroInicio);
      if (!t.mercado) erros.push(ref + ": falta o mercado.");
      if (!t.selecao) erros.push(ref + ": falta a seleção.");
      if (!t.tese) erros.push(ref + ": falta a tese.");
      if (!(Number(t.unidades) > 0)) erros.push(ref + ": as unidades têm de ser um número positivo.");
      if (!(Number(t.odd) >= 1.01)) erros.push(ref + ": a odd tem de ser igual ou superior a 1.01.");
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t.horaRef)) erros.push(ref + ": hora da odd inválida (HH:MM).");
      if (RISCOS.indexOf(t.risco) === -1) erros.push(ref + ": risco inválido.");
      if (ESTADOS.indexOf(t.estado) === -1) erros.push(ref + ": estado inválido.");
    });
    return erros;
  }

  function mostrarErroEditor(texto) {
    var alvo = document.getElementById("admin-erro-editor");
    if (alvo) {
      alvo.textContent = texto;
      if (texto) alvo.scrollIntoView({ block: "center", behavior: "smooth" });
    } else {
      mensagem = { tipo: "erro", texto: texto };
    }
  }

  function bloquearBotoes(bloquear) {
    var form = document.getElementById("form-editor");
    if (!form) return;
    form.querySelectorAll("button").forEach(function (b) { b.disabled = !!bloquear; });
  }

  /* ---------- Ações ---------- */

  function blocoPalpitePorId(id) {
    var blocos = document.querySelectorAll("#admin-palpites [data-palpite]");
    for (var i = 0; i < blocos.length; i++) {
      var campoId = blocos[i].querySelector('[data-campo="id"]');
      if (campoId && campoId.value.trim() === id) return blocos[i];
    }
    return null;
  }

  async function adicionarPalpite(grupo) {
    if (adicionandoPalpite) return;
    var dados = lerFormulario();
    if (!dados) return;
    adicionandoPalpite = true;
    try {
      var novoId = String(await pedir("/rest/v1/rpc/proximo_id_palpite", { method: "POST", body: "{}" }) || "");
      if (!novoId) throw new Error("A base de dados não devolveu um ID.");
      var grupoId = grupo ? grupo.getAttribute("data-evento-grupo") || "" : "";
      var referencia = grupoId ? dados.tips.find(function (t) { return t._grupo === grupoId; }) : null;
      var nova = novaTip(novoId, dados.hora || horaLisboa(), grupoId || undefined);
      if (referencia) {
        nova.modalidade = referencia.modalidade;
        nova.competicaoId = referencia.competicaoId;
        nova.competicao = referencia.competicao;
        nova.evento = referencia.evento;
        nova.eventoEm = referencia.eventoEm || "";
        nova._grupo = referencia._grupo;
      }
      dados.tips.push(nova);
      rascunho = Object.assign({}, rascunho, dados, { tips: dados.tips });
      adicionandoPalpite = false;
      if (!document.getElementById("form-editor")) return;
      render();
      var novoBloco = blocoPalpitePorId(novoId);
      if (novoBloco) {
        definirPalpiteAberto(novoBloco, true);
        var foco = referencia
          ? novoBloco.querySelector('[data-campo="mercado"]')
          : (novoBloco.closest("[data-evento-grupo]") || novoBloco).querySelector('[data-campo="modalidade"]');
        if (foco) foco.focus({ preventScroll: false });
      }
    } catch (e) {
      adicionandoPalpite = false;
      if (!sessao || /Sessão expirada/.test(e.message || "")) { falha(e, ""); return; }
      mostrarErroEditor("Não foi possível adicionar o palpite: " + (e.message || "erro desconhecido"));
    }
  }

  async function duplicarPalpite(bloco) {
    if (!bloco || adicionandoPalpite) return;
    var dados = lerFormulario();
    if (!dados) return;
    var blocos = Array.prototype.slice.call(document.querySelectorAll("#admin-palpites [data-palpite]"));
    var indice = blocos.indexOf(bloco);
    if (indice === -1) return;
    var origem = dados.tips[indice];
    if (!origem) return;
    adicionandoPalpite = true;
    try {
      var novoId = String(await pedir("/rest/v1/rpc/proximo_id_palpite", { method: "POST", body: "{}" }) || "");
      if (!novoId) throw new Error("A base de dados não devolveu um ID.");
      var nova = {
        id: novoId,
        destaque: false,
        unidades: origem.unidades,
        modalidade: origem.modalidade,
        competicaoId: origem.competicaoId,
        competicao: origem.competicao,
        evento: origem.evento,
        eventoEm: origem.eventoEm,
        mercado: origem.mercado,
        selecao: origem.selecao,
        odd: origem.odd,
        horaRef: origem.horaRef,
        risco: origem.risco,
        tese: origem.tese,
        estado: "pendente",
        notaEstado: "",
        _grupo: origem._grupo
      };
      dados.tips.push(nova);
      rascunho = Object.assign({}, rascunho, dados, { tips: dados.tips });
      adicionandoPalpite = false;
      if (!document.getElementById("form-editor")) return;
      render();
      var novoBloco = blocoPalpitePorId(novoId);
      if (novoBloco) {
        definirPalpiteAberto(novoBloco, true);
        var foco = novoBloco.querySelector('[data-campo="mercado"]');
        if (foco) foco.focus({ preventScroll: false });
        if (novoBloco.scrollIntoView) novoBloco.scrollIntoView({ block: "nearest" });
      }
    } catch (e) {
      adicionandoPalpite = false;
      if (!sessao || /Sessão expirada/.test(e.message || "")) { falha(e, ""); return; }
      mostrarErroEditor("Não foi possível duplicar o palpite: " + (e.message || "erro desconhecido"));
    }
  }

  async function removerPalpite(bloco) {
    if (!bloco) return;
    var grupo = bloco.closest ? bloco.closest("[data-evento-grupo]") : null;
    var totalNoGrupo = grupo ? grupo.querySelectorAll("[data-palpite]").length : 1;
    var aviso = totalNoGrupo === 1
      ? "Remover este palpite? É o único deste evento, por isso o evento também sai do formulário. Ao guardar, sai também da base de dados."
      : "Remover este palpite do formulário? Ao guardar, sai também da base de dados.";
    if (!(await confirmar(aviso, { titulo: "Remover palpite", confirmar: "Remover", perigo: true }))) return;
    var dados = lerFormulario();
    if (!dados) return;
    var blocos = Array.prototype.slice.call(document.querySelectorAll("#admin-palpites [data-palpite]"));
    var indice = blocos.indexOf(bloco);
    if (indice === -1) return;
    dados.tips.splice(indice, 1);
    rascunho = Object.assign({}, rascunho, dados, { tips: dados.tips });
    render();
  }

  function resolverAgendamento(modo, dados, original) {
    var estadoOriginal = original ? estadoPublicacao(original) : "rascunho";
    var campo = String(dados.agendarPara || "").trim();
    var conv = campo ? lisboaInputParaISO(campo) : null;
    var agora = new Date().toISOString();
    var res = { publicado: false, publicado_em: null, agendada: false, erro: "" };

    if (modo === "rascunho" || modo === "cancelar_agendamento" || modo === "despublicar") return res;

    if (modo === "publicar_agora") {
      res.publicado = true;
      res.publicado_em = agora;
      return res;
    }

    if (modo === "guardar") {
      if (estadoOriginal === "publicada") {
        res.publicado = true;
        res.publicado_em = (original && original.publicado_em) || agora;
        return res;
      }
      if (estadoOriginal === "agendada") {
        if (!campo) { res.erro = "Define a data em Publicar em, ou usa Publicar agora / Cancelar agendamento."; return res; }
        if (!conv || !conv.ok) { res.erro = (conv && conv.erro) || "Data de publicação inválida."; return res; }
        var t = new Date(conv.iso).getTime();
        var tOriginal = new Date(original.publicado_em).getTime();
        res.publicado = true;
        if (Number.isFinite(tOriginal) && Math.abs(t - tOriginal) < 1000) {
          res.publicado_em = original.publicado_em;
          res.agendada = tOriginal > Date.now();
          return res;
        }
        if (t <= Date.now()) { res.erro = "A nova data de publicação tem de ser no futuro. Usa Publicar agora para publicar já."; return res; }
        res.publicado_em = conv.iso;
        res.agendada = true;
        return res;
      }
      res.publicado = true;
      res.publicado_em = agora;
      return res;
    }

    if (modo === "publicar") {
      if (campo) {
        if (!conv || !conv.ok) { res.erro = (conv && conv.erro) || "Data de publicação inválida."; return res; }
        if (new Date(conv.iso).getTime() > Date.now()) {
          res.publicado = true;
          res.publicado_em = conv.iso;
          res.agendada = true;
          return res;
        }
      }
      res.publicado = true;
      res.publicado_em = agora;
      return res;
    }

    res.erro = "Operação de publicação desconhecida.";
    return res;
  }

  async function agendamentoDisponivel() {
    try {
      var ativo = await pedir("/rest/v1/rpc/agendamento_ativo", { method: "POST", body: "{}" });
      return ativo === true;
    } catch (e) {
      return false;
    }
  }

  async function guardarEdicao(modo) {
    var dados = lerFormulario();
    if (!dados) return;
    var acao = modo === "publicar" ? "publicar a edição"
      : modo === "publicar_agora" ? "publicar a edição agora"
      : modo === "despublicar" ? "despublicar a edição"
      : modo === "cancelar_agendamento" ? "cancelar o agendamento"
      : modo === "rascunho" ? "guardar o rascunho"
      : (rascunho && rascunho.publicado ? "guardar as alterações" : "guardar a edição");
    var erros = validarRascunho(dados);
    if (erros.length) {
      marcarErrosEvento(dados);
      mostrarErroEditor("Não foi possível " + acao + ": " + erros.join(" "));
      abrirPrimeiroPalpiteComErro(dados);
      return;
    }
    var numero = dados.numero;
    var original = edicoes.find(function (e) { return Number(e.numero) === Number(numero); }) || null;
    var estadoOriginal = original ? estadoPublicacao(original) : "rascunho";
    var alvo = resolverAgendamento(modo, dados, original);
    if (alvo.erro) { mostrarErroEditor("Não foi possível " + acao + ": " + alvo.erro); return; }
    mostrarErroEditor("");
    bloquearBotoes(true);

    try {
      if (alvo.agendada && !(await agendamentoDisponivel())) {
        bloquearBotoes(false);
        mostrarErroEditor("Não foi possível " + acao + ": o agendamento ainda não está ativo na base de dados. Aplica o ficheiro supabase/migrations/20261227000002_agendamento.sql no SQL Editor do Supabase e tenta outra vez. Nada foi guardado.");
        return;
      }

      var avisoRemocao = "";
      var linhasTips = dados.tips.map(function (t, i) {
        return {
          id: t.id, ordem: i, destaque: !!t.destaque,
          unidades: Number(t.unidades), modalidade: t.modalidade,
          competicao_id: t.competicaoId || null,
          competicao: t.competicao, evento: t.evento,
          evento_em: t.eventoEm ? (lisboaInputParaISO(t.eventoEm).iso || null) : null,
          mercado: t.mercado, selecao: t.selecao, odd_ref: Number(t.odd), hora_ref: t.horaRef,
          risco: t.risco, tese: t.tese, estado: t.estado, nota_estado: t.notaEstado
        };
      });

      if (edicaoAtomicaDisponivel) {
        // Migração 7: uma única RPC transacional guarda versão, edição e palpites.
        var esperado = rascunho._novo ? null : (rascunho._versao || (original && original.atualizado_em) || null);
        var dadosAtomicos = {
          numero: Number(numero), autor_id: dados.autor_id,
          data: dados.data, hora: dados.hora,
          manchete: dados.manchete, intro: dados.intro, nota: dados.nota,
          publicado: !!alvo.publicado, publicado_em: alvo.publicado_em || null,
          tips: linhasTips
        };
        await pedir("/rest/v1/rpc/admin_guardar_edicao", {
          method: "POST",
          body: JSON.stringify({ p_dados: dadosAtomicos, p_modo: modo, p_esperado: esperado })
        });
      } else {
        // Compatibilidade com bases que ainda não têm a migração 7: pedidos REST separados.
        if (!rascunho._novo) {
          await pedir("/rest/v1/rpc/admin_guardar_versao", { method: "POST", body: JSON.stringify({ p_numero: Number(numero) }) });
        }

        var corpoEdicao = {
          autor_id: dados.autor_id, data: dados.data, hora: dados.hora,
          manchete: dados.manchete, intro: dados.intro, nota: dados.nota,
          publicado: alvo.publicado, publicado_em: alvo.publicado_em
        };
        var respostaEdicao;
        if (rascunho._novo) {
          corpoEdicao.numero = numero;
          respostaEdicao = await pedir("/rest/v1/editions", {
            method: "POST",
            headers: { Prefer: "return=representation" },
            body: JSON.stringify(corpoEdicao)
          });
          // A partir daqui a edição já existe: uma nova tentativa tem de atualizar, não inserir.
          rascunho._novo = false;
        } else {
          respostaEdicao = await pedir("/rest/v1/editions?numero=eq." + encodeURIComponent(numero), {
            method: "PATCH",
            headers: { Prefer: "return=representation" },
            body: JSON.stringify(corpoEdicao)
          });
        }
        if (Array.isArray(respostaEdicao) && respostaEdicao.length === 0) {
          throw new Error("A edição não foi guardada (sem permissão ou já não existe).");
        }

        var tipsOriginais = original ? (original.tips || []) : [];
        var idsOriginais = {};
        tipsOriginais.forEach(function (t) { idsOriginais[String(t.id)] = true; });
        var novos = [], existentes = [];
        linhasTips.forEach(function (t) {
          var linha = Object.assign({ edicao: numero }, t);
          if (idsOriginais[String(t.id)]) existentes.push(linha);
          else novos.push(linha);
        });
        if (novos.length) {
          // Só inserimos palpites novos (nunca upsert): um ID de outra edição falha em vez de a roubar.
          await pedir("/rest/v1/tips", {
            method: "POST",
            headers: { Prefer: "return=representation" },
            body: JSON.stringify(novos)
          });
        }
        for (var j = 0; j < existentes.length; j++) {
          var camposTip = Object.assign({}, existentes[j]);
          delete camposTip.id;
          delete camposTip.edicao;
          var respostaTip = await pedir(
            "/rest/v1/tips?id=eq." + encodeURIComponent(existentes[j].id) + "&edicao=eq." + encodeURIComponent(numero),
            { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(camposTip) }
          );
          if (Array.isArray(respostaTip) && respostaTip.length === 0) {
            throw new Error("O palpite " + existentes[j].id + " não foi atualizado (sem permissão ou já não existe).");
          }
        }

        if (original) {
          var atuais = {};
          dados.tips.forEach(function (t) { atuais[t.id] = true; });
          var removidos = (original.tips || []).filter(function (t) { return !atuais[String(t.id)]; });
          for (var i = 0; i < removidos.length; i++) {
            try {
              await pedir("/rest/v1/tips?id=eq." + encodeURIComponent(removidos[i].id) + "&edicao=eq." + encodeURIComponent(numero), { method: "DELETE" });
            } catch (eRem) {
              avisoRemocao = " O palpite " + removidos[i].id + " não foi removido: " + (eRem.message || "erro");
            }
          }
        }
      }

      await Promise.all([carregarEdicoes(), carregarMercados()]);
      rascunho = null;
      formularioBase = "";
      vista = "painel";
      if (modo === "despublicar") mensagem = { tipo: "ok", texto: "Edição n.º " + numero + " despublicada. Deixou de aparecer no site." };
      else if (modo === "cancelar_agendamento") mensagem = { tipo: "ok", texto: "Agendamento da edição n.º " + numero + " cancelado. Ficou como rascunho." + avisoRemocao };
      else if (modo === "rascunho") mensagem = { tipo: "ok", texto: "Rascunho da edição n.º " + numero + " guardado." + avisoRemocao };
      else if (alvo.agendada) {
        mensagem = { tipo: "ok", texto: (modo === "guardar" ? "Edição n.º " + numero + " guardada. Continua agendada para " : "Edição n.º " + numero + " agendada para ") +
          fmtLisboa(alvo.publicado_em) + " (hora de Lisboa). Aparece sozinha no site à hora marcada." + avisoRemocao };
      } else if (modo === "publicar_agora") mensagem = { tipo: "ok", texto: "Edição n.º " + numero + " publicada agora. O site já está atualizado." + avisoRemocao };
      else if (original && estadoOriginal === "publicada") mensagem = { tipo: "ok", texto: "Alterações guardadas. O site já está atualizado." + avisoRemocao };
      else mensagem = { tipo: "ok", texto: "Edição n.º " + numero + " publicada. O site já está atualizado." + avisoRemocao };
      render();
    } catch (e) {
      bloquearBotoes(false);
      if (!sessao || /Sessão expirada/.test(e.message || "")) { falha(e, ""); return; }
      var texto = e.message || "erro desconhecido";
      if (e.code === "40001") {
        texto = texto + " As tuas alterações continuam no formulário; copia-as ou recarrega a edição antes de tentar novamente.";
      } else if (e.code === "23505" || /duplicate key/i.test(texto)) {
        if (/já pertence à edição/.test(texto)) {
          // A RPC transacional já devolve uma mensagem clara (nada foi alterado).
        } else if (/tips|Key \(id\)/i.test(texto)) texto = "O ID de um palpite já existe noutra edição. Remove esse palpite e volta a adicioná-lo para receber um ID novo. (" + texto + ")";
        else if (/Key \(numero\)/i.test(texto)) texto = "O número de edição já existe. Volta ao painel e cria novamente a edição. (" + texto + ")";
        else texto = "Já existe um registo com esses dados. (" + texto + ")";
      } else if (/row-level security|permission denied/i.test(texto)) {
        texto = "A tua conta não tem permissão para esta operação.";
      }
      // Mantém no editor o que estava no formulário e ressincroniza a lista com a base de dados.
      rascunho = Object.assign({}, rascunho, dados);
      try { await carregarEdicoes(); } catch (e2) {}
      render();
      mostrarErroEditor("Não foi possível " + acao + ": " + texto +
        (e.code === "40001" ? "" : " As tuas alterações continuam no formulário."));
    }
  }

  async function liquidarPalpite(tipId, estadoNovo) {
    if (liquidando) return;
    tipId = String(tipId || "").trim();
    var estadoFinal = String(estadoNovo || "").trim().toLowerCase();
    if (!tipId) return;
    if (estadoFinal === "pendente" || ESTADOS.indexOf(estadoFinal) === -1) return;
    var nota = String(notasLiquidar[tipId] || "").trim();
    if (!nota) {
      mensagem = { tipo: "erro", texto: "Escreve a nota de estado antes de liquidar o palpite " + tipId + "." };
      render();
      var campoNota = null;
      Array.prototype.forEach.call(document.querySelectorAll("[data-liquidar-nota]"), function (campo) {
        if (campo.getAttribute("data-liquidar-nota") === tipId) campoNota = campo;
      });
      if (campoNota) campoNota.focus();
      return;
    }
    liquidando = true;
    mensagem = null;
    render();
    var conseguiu = false;
    try {
      await pedir("/rest/v1/rpc/admin_liquidar_palpite", {
        method: "POST",
        body: JSON.stringify({ p_tip_id: tipId, p_estado: estadoFinal, p_nota_estado: nota })
      });
      conseguiu = true;
      delete notasLiquidar[tipId];
      liquidando = false;
      await carregarEdicoes();
      mensagem = { tipo: "ok", texto: "Palpite " + tipId + " liquidado: " + (NOMES_ESTADO[estadoFinal] || estadoFinal) + "." };
      render();
    } catch (e) {
      liquidando = false;
      if (!sessao || /Sessão expirada/.test(e.message || "")) { falha(e, ""); return; }
      try { await carregarEdicoes(); } catch (e2) {}
      mensagem = {
        tipo: "erro",
        texto: conseguiu
          ? "O palpite " + tipId + " foi liquidado, mas não foi possível atualizar a lista: " + (e.message || "erro desconhecido") + " Recarrega a página."
          : "Não foi possível liquidar o palpite " + tipId + ": " + (e.message || "erro desconhecido")
      };
      render();
    }
  }

  async function atualizarPublicacao(numero, campos, textoOk, textoErro) {
    try {
      await pedir("/rest/v1/editions?numero=eq." + encodeURIComponent(numero), {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(campos)
      });
      await carregarEdicoes();
      mensagem = { tipo: "ok", texto: textoOk };
      render();
    } catch (e) {
      falha(e, textoErro);
    }
  }

  async function alternarPublicacao(numero, publicar) {
    var ed = edicoes.find(function (e) { return Number(e.numero) === Number(numero); });
    if (!ed) return;
    if (publicar && (!ed.tips || !ed.tips.length)) {
      mensagem = { tipo: "erro", texto: "Guarda pelo menos um palpite antes de publicar." };
      render();
      return;
    }
    if (!publicar && !(await confirmar("Despublicar a edição n.º " + numero + "? Deixa de aparecer no site até voltares a publicar.", { titulo: "Despublicar edição", confirmar: "Despublicar", perigo: true }))) return;
    await atualizarPublicacao(numero,
      { publicado: publicar, publicado_em: publicar ? new Date().toISOString() : null },
      publicar ? "Edição n.º " + numero + " publicada. O site já está atualizado." : "Edição n.º " + numero + " despublicada.",
      "Não foi possível atualizar a edição.");
  }

  async function publicarAgora(numero) {
    if (!(await confirmar("Publicar agora a edição n.º " + numero + "? Deixa de estar agendada e fica visível de imediato.", { titulo: "Publicar agora", confirmar: "Publicar agora" }))) return;
    await atualizarPublicacao(numero,
      { publicado: true, publicado_em: new Date().toISOString() },
      "Edição n.º " + numero + " publicada agora. O site já está atualizado.",
      "Não foi possível publicar a edição.");
  }

  async function cancelarAgendamento(numero) {
    if (!(await confirmar("Cancelar o agendamento da edição n.º " + numero + "? Fica como rascunho e não aparece no site.", { titulo: "Cancelar agendamento", confirmar: "Cancelar agendamento", perigo: true }))) return;
    await atualizarPublicacao(numero,
      { publicado: false, publicado_em: null },
      "Agendamento da edição n.º " + numero + " cancelado. Ficou como rascunho.",
      "Não foi possível cancelar o agendamento.");
  }

  async function enviarParaLixeira() {
    if (!rascunho) return;
    var numero = rascunho.numero;
    if (rascunho._novo) {
      rascunho = null;
      vista = "painel";
      mensagem = { tipo: "ok", texto: "Rascunho da edição n.º " + numero + " descartado (ainda não tinha sido guardado)." };
      render();
      return;
    }
    var publicada = !!rascunho.publicado;
    var pergunta = publicada
      ? "Enviar a edição publicada n.º " + numero + " para a lixeira? Deixa de aparecer no site e passa para a Lixeira da Plataforma, onde a podes restaurar."
      : "Enviar a edição n.º " + numero + " para a lixeira? Deixa de aparecer no /admin e no site; podes restaurá-la em Plataforma → Lixeira.";
    if (!(await confirmar(pergunta, { titulo: "Enviar para a lixeira", confirmar: "Enviar para a lixeira", perigo: true }))) return;
    try {
      await pedir("/rest/v1/rpc/admin_eliminar_edicao", { method: "POST", body: JSON.stringify({ p_numero: Number(numero) }) });
      await carregarEdicoes();
      rascunho = null;
      vista = "painel";
      mensagem = { tipo: "ok", texto: "Edição n.º " + numero + " enviada para a lixeira. O proprietário pode restaurá-la em Plataforma → Lixeira." };
      render();
    } catch (e) {
      if (!sessao || /Sessão expirada/.test(e.message || "")) { falha(e, ""); return; }
      mensagem = { tipo: "erro", texto: "Não foi possível enviar a edição para a lixeira: " + (e.message || "erro desconhecido") };
      rascunho = null;
      vista = "painel";
      render();
    }
  }

  /* ---------- Autores (só o proprietário) ---------- */

  function mostrarErroAutor(texto) {
    var alvo = document.getElementById("admin-erro-autor");
    if (alvo) {
      alvo.textContent = texto;
      if (texto) alvo.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }

  function lerFormAutor() {
    var form = document.getElementById("form-autor");
    if (!form) return null;
    function val(nome) {
      var c = form.querySelector('[name="' + nome + '"]');
      return c ? c.value.trim() : "";
    }
    var ativoEl = form.querySelector('[name="ativo"]');
    return {
      nome: val("nome"),
      slug: val("slug").toLowerCase(),
      email: val("email").toLowerCase(),
      bio: val("bio"),
      ativo: ativoEl ? !!ativoEl.checked : true
    };
  }

  async function guardarAutor() {
    if (guardandoAutor || !autorForm) return;
    var dados = lerFormAutor();
    if (!dados) return;
    var idAtual = autorForm.id || "";
    var erros = [];
    if (!dados.nome) erros.push("Falta o nome.");
    if (!slugValido(dados.slug)) erros.push('Slug inválido: usa minúsculas, números e hífens (2 a 40 caracteres), ex.: "ana-silva".');
    if (!emailValido(dados.email)) erros.push("Email inválido.");
    if (dados.bio.length > 600) erros.push("A biografia não pode ter mais de 600 caracteres.");
    if (autores.some(function (a) { return a.id !== idAtual && a.slug === dados.slug; })) erros.push('Já existe um autor com o slug "' + dados.slug + '".');
    if (autores.some(function (a) { return a.id !== idAtual && String(a.email).toLowerCase() === dados.email; })) erros.push('Já existe um autor com o email "' + dados.email + '".');
    if (erros.length) { mostrarErroAutor(erros.join(" ")); return; }

    guardandoAutor = true;
    var botao = document.querySelector('#form-autor button[type="submit"]');
    if (botao) botao.disabled = true;
    try {
      if (idAtual) {
        await pedir("/rest/v1/rpc/admin_atualizar_autor", {
          method: "POST",
          body: JSON.stringify({
            p_id: idAtual, p_nome: dados.nome, p_slug: dados.slug,
            p_email: dados.email, p_bio: dados.bio, p_ativo: dados.ativo
          })
        });
        if (idAtual === autorAtual.id) {
          autorAtual.nome = dados.nome;
          autorAtual.slug = dados.slug;
          autorAtual.bio = dados.bio;
        }
      } else {
        await pedir("/rest/v1/rpc/admin_criar_autor", {
          method: "POST",
          body: JSON.stringify({ p_nome: dados.nome, p_slug: dados.slug, p_email: dados.email, p_bio: dados.bio })
        });
      }
      guardandoAutor = false;
      await Promise.all([carregarAutores(), carregarEdicoes()]);
      mensagem = {
        tipo: "ok",
        texto: idAtual
          ? 'Autor "' + dados.nome + '" atualizado.'
          : 'Autor "' + dados.nome + '" criado. Já pode pedir a ligação mágica em /admin com o email ' + dados.email + "."
      };
      autorForm = null;
      render();
    } catch (e) {
      guardandoAutor = false;
      if (botao) botao.disabled = false;
      if (!sessao || /Sessão expirada/.test(e.message || "")) { falha(e, ""); return; }
      var texto = e.message || "erro desconhecido";
      if (/row-level security|permission denied/i.test(texto)) texto = "Só o proprietário pode gerir autores.";
      mostrarErroAutor("Não foi possível guardar: " + texto);
    }
  }

  async function alternarAutorAtivo(id) {
    var a = autores.find(function (x) { return x.id === id; });
    if (!a) return;
    if (a.papel === "proprietario") {
      mensagem = { tipo: "erro", texto: "O proprietário não pode ser desativado." };
      render();
      return;
    }
    var ativar = !a.ativo;
    var pergunta = ativar
      ? "Reativar " + a.nome + "? Volta a poder entrar em /admin e publicar as suas edições."
      : "Desativar " + a.nome + "? Deixa de conseguir entrar em /admin e o perfil sai da lista pública de autores. As edições publicadas continuam no site e podes reativá-lo quando quiseres.";
    if (!(await confirmar(pergunta, { titulo: ativar ? "Reativar autor" : "Desativar autor", confirmar: ativar ? "Reativar" : "Desativar", perigo: !ativar }))) return;
    try {
      await pedir("/rest/v1/rpc/admin_atualizar_autor", {
        method: "POST",
        body: JSON.stringify({
          p_id: a.id, p_nome: a.nome, p_slug: a.slug, p_email: a.email,
          p_bio: a.bio || "", p_ativo: ativar
        })
      });
      await Promise.all([carregarAutores(), carregarEdicoes()]);
      mensagem = {
        tipo: "ok",
        texto: ativar ? 'Autor "' + a.nome + '" reativado. Já pode voltar a entrar.' : 'Autor "' + a.nome + '" desativado. Já não consegue entrar em /admin.'
      };
    } catch (e) {
      if (!sessao || /Sessão expirada/.test(e.message || "")) { falha(e, ""); return; }
      mensagem = { tipo: "erro", texto: "Não foi possível atualizar o autor: " + (e.message || "erro desconhecido") };
    }
    render();
  }

  /* ---------- Papéis (só proprietário) ---------- */

  async function alternarPapelAutor(id, alvo) {
    var a = autores.find(function (x) { return x.id === id; });
    if (!a) return;
    var ehProprio = a.papel === "proprietario";
    var alvoFinal = alvo === "proprietario" ? "proprietario" : "tipster";
    if ((ehProprio && alvoFinal === "proprietario") || (!ehProprio && alvoFinal === "tipster")) return;
    var eu = id === autorAtual.id;
    var pergunta = alvoFinal === "proprietario"
      ? "Tornar " + a.nome + " proprietário? Passa a ver e gerir tudo, incluindo Autores e Plataforma." + (a.ativo ? "" : " O autor está inativo; reativa-o para poder entrar.")
      : "Tornar " + a.nome + " tipster? Deixa de ver Autores e Plataforma e passa a ver apenas as suas edições." + (eu ? " Vais perder o acesso de proprietário nesta sessão." : "");
    if (!(await confirmar(pergunta, { titulo: "Alterar papel", confirmar: "Alterar papel", perigo: alvoFinal === "tipster" }))) return;
    try {
      await pedir("/rest/v1/rpc/admin_definir_papel", { method: "POST", body: JSON.stringify({ p_autor_id: id, p_papel: alvoFinal }) });
      if (eu) {
        await recarregarSessao("O teu papel passou a " + rotuloPapel(alvoFinal).toLowerCase() + ".");
        return;
      }
      await Promise.all([carregarAutores(), carregarEdicoes()]);
      mensagem = { tipo: "ok", texto: '"' + a.nome + '" é agora ' + rotuloPapel(alvoFinal).toLowerCase() + "." };
    } catch (e) {
      if (!sessao || /Sessão expirada/.test(e.message || "")) { falha(e, ""); return; }
      mensagem = { tipo: "erro", texto: "Não foi possível alterar o papel: " + (e.message || "erro desconhecido") };
    }
    render();
  }

  async function recarregarSessao(textoOk) {
    var eu = await pedir("/rest/v1/rpc/eu_autor", { method: "POST", body: "{}" });
    if (!eu || !eu.id) {
      autorAtual = null;
      vista = "sem-permissao";
      mensagem = null;
      render();
      return;
    }
    autorAtual = eu;
    emailAdmin = eu.email || emailAdmin;
    plataformaConteudoDisponivel = await conteudoDisponivel();
    edicaoAtomicaDisponivel = await guardarAtomicaDisponivel();
    liquidarDisponivel = await liquidarPalpiteDisponivel();
    await Promise.all([carregarEdicoes(), carregarCompeticoes(), carregarMercados()]);
    if (autorAtualEhProprietario()) await carregarAutores(); else autores = [];
    if (!podePlataforma()) limparEstadoPlataforma();
    filtroAutor = "todos";
    autorForm = null;
    if ((aba === "autores" && !autorAtualEhProprietario()) || (aba === "plataforma" && !podePlataforma())) aba = "edicoes";
    rascunho = null;
    vista = "painel";
    mensagem = { tipo: "ok", texto: textoOk };
    render();
  }

  /* ---------- Plataforma (só proprietário) ---------- */

  function htmlAbaPlataforma() {
    var subabas = [
      ["painel", "Painel"], ["pesquisa", "Pesquisa"], ["lixeira", "Lixeira"],
      ["versoes", "Versões"], ["auditoria", "Auditoria"], ["definicoes", "Definições"],
      ["competicoes", "Competições"], ["mercados", "Mercados"]
    ];
    if (podeConteudo()) subabas.push(["conteudo", "Conteúdo"]);
    if (pSub === "conteudo" && !podeConteudo()) pSub = "painel";
    var nav = '<nav class="admin-subabas" aria-label="Secções da Plataforma">' + subabas.map(function (s) {
      var ativa = pSub === s[0];
      return '<button class="admin-subaba' + (ativa ? " admin-subaba--ativa" : "") + '" type="button" data-psub="' + s[0] + '" aria-pressed="' + (ativa ? "true" : "false") + '">' + s[1] + "</button>";
    }).join("") + "</nav>";
    if (!pPainel && pSub !== "pesquisa" && pSub !== "conteudo" && pSub !== "competicoes" && pSub !== "mercados") {
      return nav + '<div class="vazio"><p class="kicker">A carregar a Plataforma…</p></div>';
    }
    var corpo;
    if (pSub === "pesquisa") corpo = htmlPlataformaPesquisa();
    else if (pSub === "lixeira") corpo = htmlPlataformaLixeira();
    else if (pSub === "versoes") corpo = htmlPlataformaVersoes();
    else if (pSub === "auditoria") corpo = htmlPlataformaAuditoria();
    else if (pSub === "definicoes") corpo = htmlPlataformaDefinicoes();
    else if (pSub === "competicoes") corpo = htmlPlataformaCompeticoes();
    else if (pSub === "mercados") corpo = htmlPlataformaMercados();
    else if (pSub === "conteudo") corpo = htmlPlataformaConteudo();
    else corpo = htmlPlataformaPainel();
    return nav + corpo;
  }

  function htmlPlataformaPainel() {
    if (!pPainel) return '<div class="vazio"><p class="kicker">A carregar o painel…</p></div>';
    var a = pPainel.autores || {}, e = pPainel.edicoes || {}, t = pPainel.palpites || {};
    function cartao(rotulo, valor, nota, classe) {
      return '<div class="admin-stat' + (classe ? " " + classe : "") + '">' +
        '<span class="admin-stat-num">' + esc(valor) + "</span>" +
        '<span class="admin-stat-rotulo">' + esc(rotulo) + "</span>" +
        (nota ? '<span class="admin-stat-nota">' + esc(nota) + "</span>" : "") +
        "</div>";
    }
    var rasc = Number(e.rascunhos) || 0, inat = Number(a.inativos) || 0, liq = Number(t.liquidados) || 0, lix = Number(e.lixeira) || 0;
    var cartoes = '' +
      '<div class="admin-stats">' +
        cartao("Autores ativos", a.ativos || 0, inat + (inat === 1 ? " inativo" : " inativos")) +
        cartao("Edições publicadas", e.publicadas || 0, "no ar agora") +
        cartao("Edições agendadas", e.agendadas || 0, rasc + (rasc === 1 ? " rascunho" : " rascunhos")) +
        cartao("Na lixeira", lix, "restauráveis ou elimináveis", lix > 0 ? "admin-stat--alerta" : "") +
        cartao("Palpites em aberto", t.abertos || 0, liq + (liq === 1 ? " liquidado" : " liquidados")) +
        cartao("Versões guardadas", pPainel.versoes || 0, (Number(pPainel.auditoria_total) || 0) + " registos de auditoria") +
      "</div>";

    var atividade = Array.isArray(pPainel.atividade) ? pPainel.atividade : [];
    var listaAtividade = atividade.length
      ? '<ul class="admin-atividade">' + atividade.map(function (it) {
          return '<li><span class="admin-atividade-quando">' + esc(fmtQuando(it.criado_em)) + "</span>" +
            '<span class="admin-atividade-quem">' + esc(atorAuditoria(it)) + "</span>" +
            "<span>" + esc(rotuloAcao(it.acao)) + (alvoAuditoria(it) ? ' <span class="admin-atividade-alvo">' + esc(alvoAuditoria(it)) + "</span>" : "") + "</span></li>";
        }).join("") + "</ul>"
      : '<div class="vazio"><p>Ainda não há atividade registada.</p></div>';

    return '<p class="admin-intro">Estado do caderno em tempo real. Aqui tens a lixeira, as versões de cada edição, a auditoria de alterações, as definições do site (aviso global e manutenção) e a exportação/importação do conteúdo editorial em JSON. Só o proprietário vê esta área; os tipsters continuam a ver apenas as suas edições.</p>' +
      cartoes +
      '<div class="admin-secao-cabeca"><h2>Atividade recente</h2></div>' +
      listaAtividade;
  }

  function htmlPlataformaPesquisa() {
    var termo = pPesquisa.termo || "";
    var html = '' +
      '<p class="admin-intro">Pesquisa global por edições (número, manchete, intro, nota, palpites) e autores (nome, slug, biografia, email). Também encontra edições na lixeira.</p>' +
      '<form id="form-pesquisa" class="admin-form admin-form-pesquisa" novalidate>' +
        '<div class="campo"><label for="pesquisa-termo">Termo de pesquisa</label>' +
          '<input id="pesquisa-termo" name="termo" type="search" autocomplete="off" value="' + esc(termo) + '" placeholder="ex.: Newcastle, 14, nome@exemplo.com"></div>' +
        '<div class="admin-form-acoes"><button class="botao botao--acento" type="submit"' + (pPesquisa.carregando ? " disabled" : "") + ">" + (pPesquisa.carregando ? "A pesquisar…" : "Pesquisar") + "</button></div>" +
      "</form>";
    var r = pPesquisa.resultados;
    if (!r) return html;
    if (r.curto) return html + '<div class="vazio"><p>Escreve pelo menos 2 caracteres para pesquisar.</p></div>';
    var eds = Array.isArray(r.edicoes) ? r.edicoes : [];
    var auts = Array.isArray(r.autores) ? r.autores : [];
    if (!eds.length && !auts.length) return html + '<div class="vazio"><p>Sem resultados para «' + esc(termo) + '».</p></div>';

    var htmlEds = eds.length
      ? '<ul class="admin-lista">' + eds.map(function (ed) {
          var naLixeira = !!ed.eliminado_em;
          var acoes = "";
          if (!naLixeira) acoes += '<button class="botao" type="button" data-pesquisa-editar="' + esc(ed.numero) + '">Abrir no editor</button>';
          acoes += '<button class="botao botao--texto" type="button" data-pesquisa-versoes="' + esc(ed.numero) + '">Versões</button>';
          var nTips = Number(ed.n_tips) || 0;
          return '<li class="admin-item' + (naLixeira ? " admin-item--inativo" : "") + '"><div class="admin-item-info">' +
            '<p class="kicker">Edição n.º ' + esc(ed.numero) + " · Por " + esc(ed.autor_nome || "—") + " · " + esc(fmtDataISO(ed.data)) + " · " + esc(ed.hora || "") + "</p>" +
            "<h2>" + esc(ed.manchete || "(sem manchete)") + "</h2>" +
            '<p class="admin-item-meta">' + etiquetaEstado(ed) + " · " + (nTips === 1 ? "1 palpite" : nTips + " palpites") + (naLixeira ? " · eliminada em " + esc(fmtQuando(ed.eliminado_em)) : "") + "</p>" +
            "</div>" + '<div class="admin-item-acoes">' + acoes + "</div></li>";
        }).join("") + "</ul>"
      : '<p class="admin-intro">Nenhuma edição corresponde.</p>';

    var htmlAuts = auts.length
      ? '<ul class="admin-lista">' + auts.map(function (au) {
          var ehProp = au.papel === "proprietario";
          var nEd = Number(au.edicoes) || 0;
          return '<li class="admin-item admin-item--autor' + (au.ativo ? "" : " admin-item--inativo") + '"><div class="admin-item-info">' +
            '<p class="kicker">' + (nEd === 1 ? "1 edição" : nEd + " edições") + "</p>" +
            "<h2>" + esc(au.nome) + "</h2>" +
            '<p class="admin-autor-perfil"><span class="admin-etiqueta ' + (ehProp ? "admin-etiqueta--proprietario" : "admin-etiqueta--tipster") + '">' + esc(rotuloPapel(au.papel)) + "</span>" +
            (au.ativo ? "" : '<span class="admin-etiqueta admin-etiqueta--inativo">Inativo</span>') +
            '<span class="admin-autor-slug">#' + esc(au.slug) + " · " + esc(au.email || "") + "</span></p>" +
            (au.bio ? '<p class="autor-bio">' + esc(au.bio) + "</p>" : "") +
            "</div></li>";
        }).join("") + "</ul>"
      : '<p class="admin-intro">Nenhum autor corresponde.</p>';

    return html +
      '<div class="admin-secao-cabeca"><h2>Edições <span class="admin-contagem">' + eds.length + "</span></h2></div>" + htmlEds +
      '<div class="admin-secao-cabeca"><h2>Autores <span class="admin-contagem">' + auts.length + "</span></h2></div>" + htmlAuts;
  }

  function htmlPlataformaLixeira() {
    if (!pLixeira.length) {
      return '<p class="admin-intro">A lixeira está vazia. Quando uma edição é apagada (por ti, ou por um autor no caso dos rascunhos), fica aqui em vez de desaparecer.</p>' +
        '<div class="vazio"><p>Não há edições na lixeira.</p></div>';
    }
    var nomesAntes = { publicada: "estava publicada", agendada: "estava agendada", rascunho: "era rascunho" };
    var itens = pLixeira.map(function (ed) {
      var antes = estadoEdicao({ publicado: ed.publicado, publicado_em: ed.publicado_em });
      var nTips = Number(ed.n_tips) || 0;
      return '<li class="admin-item">' +
        '<div class="admin-item-info">' +
          '<p class="kicker">Edição n.º ' + esc(ed.numero) + " · Por " + esc(ed.autor_nome || "—") + " · " + esc(fmtDataISO(ed.data)) + " · " + esc(ed.hora || "") + "</p>" +
          "<h2>" + esc(ed.manchete || "(sem manchete)") + "</h2>" +
          '<p class="admin-item-meta"><span class="admin-etiqueta admin-etiqueta--lixeira">Na lixeira</span> · ' + esc(nomesAntes[antes] || antes) + " · " +
            (nTips === 1 ? "1 palpite" : nTips + " palpites") + " · desde " + esc(fmtQuando(ed.eliminado_em)) + "</p>" +
        "</div>" +
        '<div class="admin-item-acoes">' +
          '<button class="botao botao--acento" type="button" data-restaurar-edicao="' + esc(ed.numero) + '">Restaurar</button>' +
          '<button class="botao botao--texto botao--perigo" type="button" data-purga-edicao="' + esc(ed.numero) + '">Eliminar definitivamente</button>' +
        "</div>" +
      "</li>";
    }).join("");
    return '<p class="admin-intro">Edições apagadas ficam aqui e não aparecem no site nem na lista normal. <strong>Restaurar</strong> devolve a edição ao estado em que estava (se estava publicada, volta a ficar visível no site). <strong>Eliminar definitivamente</strong> apaga a edição, os palpites e as versões, e não se pode anular.</p>' +
      '<ul class="admin-lista">' + itens + "</ul>";
  }

  function htmlPlataformaVersoes() {
    var opcoes = '<option value="">Escolhe uma edição…</option>';
    var incluir = edicoes.slice();
    if (pVersoes.numero && !incluir.some(function (e) { return Number(e.numero) === Number(pVersoes.numero); })) {
      incluir.unshift({ numero: pVersoes.numero, manchete: "(edição n.º " + pVersoes.numero + ")" });
    }
    opcoes += incluir.map(function (e) {
      var sel = Number(pVersoes.numero) === Number(e.numero) ? " selected" : "";
      return '<option value="' + esc(e.numero) + '"' + sel + ">N.º " + esc(e.numero) + " — " + esc(String(e.manchete || "").slice(0, 60)) + "</option>";
    }).join("");
    var html = '<p class="admin-intro">Cada vez que uma edição é guardada, enviada para a lixeira, restaurada ou reposta, o estado anterior fica aqui como versão (edição + palpites). Repor uma versão guarda primeiro o estado atual, por isso podes sempre voltar atrás.</p>' +
      '<div class="admin-filtro-autor"><label for="versoes-edicao">Edição</label><select id="versoes-edicao">' + opcoes + "</select></div>";
    if (!pVersoes.numero) return html + '<div class="vazio"><p>Escolhe uma edição para ver as versões guardadas.</p></div>';
    if (pVersoes.carregando) return html + '<div class="vazio"><p class="kicker">A carregar versões…</p></div>';
    if (!pVersoes.itens.length) {
      return html + '<div class="vazio"><p>Ainda não há versões guardadas para a edição n.º ' + esc(pVersoes.numero) + '. São criadas automaticamente antes da próxima alteração.</p></div>';
    }
    var itens = pVersoes.itens.map(function (v) {
      var tips = Array.isArray(v.tips) ? v.tips : [];
      var resumoTips = tips.length
        ? tips.map(function (t) {
            return (t.id || "") + " " + (t.evento || "") + (t.selecao ? " — " + t.selecao : "") + (t.estado ? " (" + t.estado + ")" : "");
          }).join("; ")
        : "sem palpites";
      var estadoTxt = v.eliminado ? "na lixeira" : (v.publicado ? "publicada" : "rascunho");
      var nTips = Number(v.n_tips) || 0;
      return '<li class="admin-item">' +
        '<div class="admin-item-info">' +
          '<p class="kicker">' + esc(fmtQuando(v.criado_em)) + " · " + esc(NOMES_MOTIVO[v.motivo] || v.motivo || "Versão") + " · " + (nTips === 1 ? "1 palpite" : nTips + " palpites") + " · " + esc(estadoTxt) + "</p>" +
          "<h2>" + esc(v.manchete || "(sem manchete)") + "</h2>" +
          '<p class="admin-item-meta">Por ' + esc(v.criado_por_nome || v.criado_por_email || "—") + " · " + esc(resumoTips) + "</p>" +
        "</div>" +
        '<div class="admin-item-acoes">' +
          '<button class="botao" type="button" data-restaurar-versao="' + esc(v.id) + '" data-versao-numero="' + esc(pVersoes.numero) + '">Restaurar esta versão</button>' +
        "</div>" +
      "</li>";
    }).join("");
    return html + '<ul class="admin-lista">' + itens + "</ul>";
  }

  function resumirValorAud(v) {
    if (v === undefined || v === null) return "—";
    var s = typeof v === "string" ? v : JSON.stringify(v);
    if (s === undefined) s = String(v);
    return s.length > 140 ? s.slice(0, 140) + "…" : s;
  }

  function htmlDetalhesAuditoria(item) {
    var antes = item.dados_antes, depois = item.dados_depois;
    var linhas = [];
    var antesObj = antes && typeof antes === "object" && !Array.isArray(antes);
    var depoisObj = depois && typeof depois === "object" && !Array.isArray(depois);
    if (antesObj && depoisObj) {
      var chaves = {};
      Object.keys(antes).forEach(function (k) { chaves[k] = true; });
      Object.keys(depois).forEach(function (k) { chaves[k] = true; });
      Object.keys(chaves).sort().forEach(function (k) {
        var a = antes[k], d = depois[k];
        if (JSON.stringify(a) === JSON.stringify(d)) return;
        linhas.push([k, resumirValorAud(a), resumirValorAud(d)]);
      });
      if (!linhas.length) linhas.push(["(sem alterações de campos)", "", ""]);
    } else {
      var obj = depoisObj ? depois : (antesObj ? antes : null);
      if (obj) {
        Object.keys(obj).sort().forEach(function (k) {
          linhas.push([k, depoisObj ? "—" : resumirValorAud(obj[k]), depoisObj ? resumirValorAud(obj[k]) : "—"]);
        });
      }
    }
    if (!linhas.length) return '<p class="admin-aud-vazio">Sem dados guardados (conteúdo apagado na eliminação definitiva).</p>';
    return '<dl class="admin-aud-diff">' + linhas.map(function (l) {
      return "<div><dt>" + esc(l[0]) + "</dt><dd>" +
        (l[1] !== "—" ? '<span class="admin-aud-antes">' + esc(l[1]) + "</span>" : "") +
        (l[1] !== "—" && l[2] !== "—" ? " → " : "") +
        (l[2] !== "—" ? '<span class="admin-aud-depois">' + esc(l[2]) + "</span>" : "") +
        "</dd></div>";
    }).join("") + "</dl>";
  }

  function htmlPlataformaAuditoria() {
    var ent = pAuditoria.entidade || "";
    var opcoesEnt = [["", "Todas as entidades"], ["edition", "Edições"], ["tip", "Palpites"], ["autor", "Autores"], ["admin_email", "Emails"], ["definicao", "Definições"], ["conteudo", "Conteúdo"]].map(function (o) {
      return '<option value="' + o[0] + '"' + (ent === o[0] ? " selected" : "") + ">" + o[1] + "</option>";
    }).join("");
    var html = '<p class="admin-intro">Registo de quem fez o quê e quando (edições, palpites, autores, emails, definições e exportação/importação de conteúdo). A auditoria é só de leitura e nunca é apagada; na eliminação definitiva de uma edição, o conteúdo dos dados é apagado mas o registo fica.</p>' +
      '<form id="form-auditoria" class="admin-form admin-form-auditoria" novalidate>' +
        '<div class="campo"><label for="aud-entidade">Entidade</label><select id="aud-entidade">' + opcoesEnt + "</select></div>" +
        '<div class="campo"><label for="aud-termo">Pesquisar</label><input id="aud-termo" type="search" autocomplete="off" value="' + esc(pAuditoria.termo || "") + '" placeholder="email, ação, n.º de edição…"></div>' +
        '<div class="admin-form-acoes"><button class="botao botao--acento" type="submit">Filtrar</button></div>' +
      "</form>" +
      '<p class="admin-contagem-linha">' + pAuditoria.itens.length + " de " + pAuditoria.total + " registo" + (pAuditoria.total === 1 ? "" : "s") + "</p>";
    if (!pAuditoria.itens.length) return html + '<div class="vazio"><p>Sem registos de auditoria para estes filtros.</p></div>';
    var itens = pAuditoria.itens.map(function (it) {
      return '<li class="admin-item admin-aud">' +
        '<div class="admin-item-info">' +
          '<p class="kicker">' + esc(fmtQuando(it.criado_em)) + " · " + esc(atorAuditoria(it)) + "</p>" +
          "<h2>" + esc(rotuloAcao(it.acao)) + (alvoAuditoria(it) ? ' <span class="admin-aud-alvo">' + esc(alvoAuditoria(it)) + "</span>" : "") + "</h2>" +
          '<p class="admin-item-meta"><code>' + esc(it.acao) + "</code></p>" +
          '<details class="admin-aud-detalhes"><summary>Ver dados</summary>' + htmlDetalhesAuditoria(it) + "</details>" +
        "</div>" +
      "</li>";
    }).join("");
    var mais = pAuditoria.itens.length < pAuditoria.total
      ? '<div class="admin-acoes admin-acoes--fim"><button class="botao" type="button" data-aud-mais>Carregar mais</button></div>'
      : "";
    return html + '<ul class="admin-lista">' + itens + "</ul>" + mais;
  }

  function definicaoValor(chave) {
    var d = pDefinicoes.find(function (x) { return x.chave === chave; });
    return d && d.valor && typeof d.valor === "object" && !Array.isArray(d.valor) ? d.valor : {};
  }

  function definicaoMeta(chave) {
    var d = pDefinicoes.find(function (x) { return x.chave === chave; });
    if (!d || !d.atualizado_em) return "";
    return '<p class="campo-ajuda">Última alteração: ' + esc(fmtQuando(d.atualizado_em)) + (d.atualizado_por_email ? " por " + esc(d.atualizado_por_email) : "") + "</p>";
  }

  function htmlPlataformaDefinicoes() {
    var aviso = definicaoValor("aviso_global");
    var manut = definicaoValor("manutencao");
    var des = guardandoDefinicao ? " disabled" : "";
    return '<p class="admin-intro">Definições lidas pelo site público em tempo real (o site volta a pedi-las em cada carregamento). As alterações ficam na auditoria.</p>' +
      '<form id="form-def-aviso" class="admin-form admin-cartao" novalidate>' +
        "<h2>Aviso global</h2>" +
        '<p class="campo-ajuda">Faixa no topo do site público, por baixo do cabeçalho. Usa para avisos curtos (ex.: interrupção temporária, novo autor).</p>' +
        '<div class="campo admin-campo-check"><label class="admin-check"><input id="def-aviso-ativo" name="ativo" type="checkbox"' + (aviso.ativo ? " checked" : "") + "> Mostrar o aviso no site</label></div>" +
        '<div class="campo"><label for="def-aviso-texto">Texto do aviso</label><textarea id="def-aviso-texto" name="texto" rows="2" maxlength="300" placeholder="Uma frase curta para o topo do site.">' + esc(aviso.texto || "") + "</textarea></div>" +
        '<div class="campo"><label for="def-aviso-nivel">Estilo</label><select id="def-aviso-nivel" name="nivel">' +
          '<option value="info"' + ((aviso.nivel || "info") !== "destaque" ? " selected" : "") + ">Informação (discreto)</option>" +
          '<option value="destaque"' + (aviso.nivel === "destaque" ? " selected" : "") + ">Destaque (vermelho)</option>" +
        "</select></div>" +
        definicaoMeta("aviso_global") +
        '<p class="erro" id="admin-erro-def-aviso" role="alert"></p>' +
        '<div class="admin-form-acoes"><button class="botao botao--acento" type="submit"' + des + ">Guardar aviso</button></div>" +
      "</form>" +
      '<form id="form-def-manutencao" class="admin-form admin-cartao" novalidate>' +
        "<h2>Manutenção</h2>" +
        '<p class="campo-ajuda">Com a manutenção ativa, o site público mostra só a página de manutenção (o /admin continua a funcionar para os autores).</p>' +
        '<div class="campo admin-campo-check"><label class="admin-check"><input id="def-manutencao-ativa" name="ativa" type="checkbox"' + (manut.ativa ? " checked" : "") + "> Ativar o modo de manutenção no site público</label></div>" +
        '<div class="campo"><label for="def-manutencao-titulo">Título</label><input id="def-manutencao-titulo" name="titulo" type="text" maxlength="120" value="' + esc(manut.titulo || "Voltamos já.") + '"></div>' +
        '<div class="campo"><label for="def-manutencao-texto">Texto</label><textarea id="def-manutencao-texto" name="texto" rows="3" maxlength="600">' + esc(manut.texto || "O Caderno está em manutenção. As edições voltam a estar disponíveis em breve.") + "</textarea></div>" +
        definicaoMeta("manutencao") +
        '<p class="erro" id="admin-erro-def-manutencao" role="alert"></p>' +
        '<div class="admin-form-acoes"><button class="botao botao--acento" type="submit"' + des + ">Guardar manutenção</button></div>" +
      "</form>";
  }

  function htmlPlataformaCompeticoes() {
    var intro = '<p class="admin-intro">Catálogo de competições por modalidade. Renomear uma competição atualiza as escolhas dos novos palpites e das edições futuras; os palpites já publicados mantêm o nome que tinham na data da publicação. Podes usar aliases para reconhecer nomes antigos.</p>';
    if (!competicoesDisponiveis) {
      intro += '<p class="admin-msg admin-msg--erro">A tabela <code>competicoes</code> ainda não está disponível. Aplica a migração <code>20261230000011_competicoes.sql</code> no SQL Editor do Supabase.</p>';
    }
    var botaoNovo = '<button class="botao botao--acento" type="button" data-nova-competicao>Nova competição</button>';
    var formHTML = "";
    if (competicaoForm) {
      var f = competicaoForm;
      var modalidades = modalidadesLista();
      if (f.modalidade && modalidades.indexOf(f.modalidade) === -1) modalidades.push(f.modalidade);
      formHTML = '<form id="form-competicao" class="admin-form admin-cartao" novalidate>' +
        "<h2>" + (f.id ? "Editar competição" : "Nova competição") + "</h2>" +
        '<div class="admin-grelha admin-grelha--2">' +
          '<div class="campo"><label for="comp-modalidade">Modalidade</label><select id="comp-modalidade" name="modalidade">' + opcoesHTML(modalidades, f.modalidade) + "</select></div>" +
          '<div class="campo"><label for="comp-nome">Nome atual</label><input id="comp-nome" name="nome" type="text" required maxlength="120" value="' + esc(f.nome || "") + '"></div>' +
          '<div class="campo"><label for="comp-ordem">Ordem</label><input id="comp-ordem" name="ordem" type="number" step="1" min="0" value="' + esc(f.ordem || 0) + '"></div>' +
          '<div class="campo"><label for="comp-aliases">Aliases (separados por vírgula)</label><input id="comp-aliases" name="aliases" type="text" maxlength="500" value="' + esc((f.aliases || []).join(", ")) + '" placeholder="Nome antigo, outro nome"></div>' +
        "</div>" +
        '<div class="campo admin-campo-check"><label class="admin-check"><input id="comp-ativo" name="ativo" type="checkbox"' + (f.ativo !== false ? " checked" : "") + "> Ativa (disponível no editor para novos palpites)</label></div>" +
        '<p class="campo-ajuda">O nome guardado em cada palpite não é alterado quando renomeias a competição. Os novos palpites usam o nome atual.</p>' +
        '<p class="erro" id="admin-erro-competicao" role="alert"></p>' +
        '<div class="admin-form-acoes"><button class="botao botao--acento" type="submit"' + (guardandoCompeticao ? " disabled" : "") + ">Guardar competição</button>" +
        '<button class="botao botao--texto" type="button" data-fechar-competicao>Cancelar</button></div>' +
      "</form>";
    }
    var lista = competicoesCatalogo.slice().sort(function (a, b) {
      return a.modalidade.localeCompare(b.modalidade, "pt") ||
        (Number(a.ordem) || 0) - (Number(b.ordem) || 0) ||
        a.nome.localeCompare(b.nome, "pt");
    });
    var itens = lista.map(function (c) {
      return '<li class="admin-item' + (c.ativo ? "" : " admin-item--inativo") + '">' +
        '<div class="admin-item-info">' +
          '<p class="kicker">' + esc(c.modalidade) + (c.ativo ? "" : " · inativa") + "</p>" +
          "<h2>" + esc(c.nome) + "</h2>" +
          '<p class="admin-item-meta"><code>' + esc(c.id) + "</code>" +
            (c.aliases && c.aliases.length ? " · aliases: " + esc(c.aliases.join(", ")) : "") + "</p>" +
        "</div>" +
        '<div class="admin-item-acoes"><button class="botao" type="button" data-editar-competicao="' + esc(c.id) + '">Editar</button></div>' +
      "</li>";
    }).join("");
    return intro +
      '<div class="admin-secao-cabeca"><h2>Competições <span class="admin-contagem">' + lista.length + "</span></h2>" + botaoNovo + "</div>" +
      formHTML +
      (itens ? '<ul class="admin-lista">' + itens + "</ul>" : '<div class="vazio"><p>Ainda não há competições no catálogo.</p></div>');
  }

  async function guardarCompeticao() {
    if (guardandoCompeticao) return;
    var form = document.getElementById("form-competicao");
    if (!form) return;
    function val(nome) {
      var c = form.querySelector('[name="' + nome + '"]');
      return c ? String(c.value || "").trim() : "";
    }
    var nome = val("nome");
    var modalidade = val("modalidade");
    var aliasesTxt = val("aliases");
    var ativoEl = form.querySelector('[name="ativo"]');
    var ativo = !!(ativoEl && ativoEl.checked);
    var ordem = Number(val("ordem")) || 0;
    var erroEl = document.getElementById("admin-erro-competicao");
    if (erroEl) erroEl.textContent = "";
    if (!modalidade) { if (erroEl) erroEl.textContent = "Escolhe uma modalidade."; return; }
    if (!nome) { if (erroEl) erroEl.textContent = "Escreve o nome da competição."; return; }
    if (nome.length > 120) { if (erroEl) erroEl.textContent = "O nome não pode ter mais de 120 caracteres."; return; }
    var aliases = aliasesTxt.split(/[,\n;]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    guardandoCompeticao = true;
    try {
      await pedir("/rest/v1/rpc/admin_guardar_competicao", {
        method: "POST",
        body: JSON.stringify({
          p_id: competicaoForm && competicaoForm.id ? competicaoForm.id : null,
          p_modalidade: modalidade,
          p_nome: nome,
          p_aliases: aliases,
          p_ativo: ativo,
          p_ordem: ordem
        })
      });
      guardandoCompeticao = false;
      competicaoForm = null;
      await carregarCompeticoes();
      mensagem = { tipo: "ok", texto: 'Competição "' + nome + '" guardada.' };
    } catch (e) {
      guardandoCompeticao = false;
      if (!sessao || /Sessão expirada/.test(e.message || "")) { falha(e, ""); return; }
      if (erroEl) erroEl.textContent = "Não foi possível guardar: " + (e.message || "erro desconhecido");
      return;
    }
    render();
  }

  function htmlPlataformaMercados() {
    var intro = '<p class="admin-intro">Catálogo de mercados por modalidade. Renomear um mercado atualiza as escolhas dos novos palpites e das edições futuras; os palpites já publicados mantêm o nome que tinham na data da publicação. Os mercados personalizados escritos à mão nos palpites são registados automaticamente aqui. Podes usar aliases para reconhecer nomes antigos.</p>';
    if (!mercadosDisponiveis) {
      intro += '<p class="admin-msg admin-msg--erro">A tabela <code>mercados</code> ainda não está disponível. Aplica a migração <code>20261231000015_mercados.sql</code> no SQL Editor do Supabase.</p>';
    }
    var botaoNovo = '<button class="botao botao--acento" type="button" data-novo-mercado>Novo mercado</button>';
    var formHTML = "";
    if (mercadoForm) {
      var f = mercadoForm;
      var modalidades = modalidadesLista();
      if (f.modalidade && modalidades.indexOf(f.modalidade) === -1) modalidades.push(f.modalidade);
      formHTML = '<form id="form-mercado" class="admin-form admin-cartao" novalidate>' +
        "<h2>" + (f.id ? "Editar mercado" : "Novo mercado") + "</h2>" +
        '<div class="admin-grelha admin-grelha--2">' +
          '<div class="campo"><label for="mercado-modalidade">Modalidade</label><select id="mercado-modalidade" name="modalidade">' + opcoesHTML(modalidades, f.modalidade) + "</select></div>" +
          '<div class="campo"><label for="mercado-nome">Nome atual</label><input id="mercado-nome" name="nome" type="text" required maxlength="120" value="' + esc(f.nome || "") + '"></div>' +
          '<div class="campo"><label for="mercado-ordem">Ordem</label><input id="mercado-ordem" name="ordem" type="number" step="1" min="0" value="' + esc(f.ordem || 0) + '"></div>' +
          '<div class="campo"><label for="mercado-aliases">Aliases (separados por vírgula)</label><input id="mercado-aliases" name="aliases" type="text" maxlength="500" value="' + esc((f.aliases || []).join(", ")) + '" placeholder="Nome antigo, outro nome"></div>' +
        "</div>" +
        '<div class="campo admin-campo-check"><label class="admin-check"><input id="mercado-ativo" name="ativo" type="checkbox"' + (f.ativo !== false ? " checked" : "") + "> Ativo (disponível no editor para novos palpites)</label></div>" +
        '<p class="campo-ajuda">O nome guardado em cada palpite não é alterado quando renomeias o mercado. Os novos palpites usam o nome atual.</p>' +
        '<p class="erro" id="admin-erro-mercado" role="alert"></p>' +
        '<div class="admin-form-acoes"><button class="botao botao--acento" type="submit"' + (guardandoMercado ? " disabled" : "") + ">Guardar mercado</button>" +
        '<button class="botao botao--texto" type="button" data-fechar-mercado>Cancelar</button></div>' +
      "</form>";
    }
    var lista = mercadosCatalogo.slice().sort(function (a, b) {
      return a.modalidade.localeCompare(b.modalidade, "pt") ||
        (Number(a.ordem) || 0) - (Number(b.ordem) || 0) ||
        a.nome.localeCompare(b.nome, "pt");
    });
    var itens = lista.map(function (m) {
      return '<li class="admin-item' + (m.ativo ? "" : " admin-item--inativo") + '">' +
        '<div class="admin-item-info">' +
          '<p class="kicker">' + esc(m.modalidade) + (m.ativo ? "" : " · inativo") + "</p>" +
          "<h2>" + esc(m.nome) + "</h2>" +
          '<p class="admin-item-meta"><code>' + esc(m.id) + "</code>" +
            (m.aliases && m.aliases.length ? " · aliases: " + esc(m.aliases.join(", ")) : "") + "</p>" +
        "</div>" +
        '<div class="admin-item-acoes"><button class="botao" type="button" data-editar-mercado="' + esc(m.id) + '">Editar</button></div>' +
      "</li>";
    }).join("");
    return intro +
      '<div class="admin-secao-cabeca"><h2>Mercados <span class="admin-contagem">' + lista.length + "</span></h2>" + botaoNovo + "</div>" +
      formHTML +
      (itens ? '<ul class="admin-lista">' + itens + "</ul>" : '<div class="vazio"><p>Ainda não há mercados no catálogo.</p></div>');
  }

  async function guardarMercado() {
    if (guardandoMercado) return;
    var form = document.getElementById("form-mercado");
    if (!form) return;
    function val(nome) {
      var c = form.querySelector('[name="' + nome + '"]');
      return c ? String(c.value || "").trim() : "";
    }
    var nome = val("nome");
    var modalidade = val("modalidade");
    var aliasesTxt = val("aliases");
    var ativoEl = form.querySelector('[name="ativo"]');
    var ativo = !!(ativoEl && ativoEl.checked);
    var ordem = Number(val("ordem")) || 0;
    var erroEl = document.getElementById("admin-erro-mercado");
    if (erroEl) erroEl.textContent = "";
    if (!modalidade) { if (erroEl) erroEl.textContent = "Escolhe uma modalidade."; return; }
    if (!nome) { if (erroEl) erroEl.textContent = "Escreve o nome do mercado."; return; }
    if (nome.length > 120) { if (erroEl) erroEl.textContent = "O nome não pode ter mais de 120 caracteres."; return; }
    var aliases = aliasesTxt.split(/[,\n;]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    guardandoMercado = true;
    try {
      await pedir("/rest/v1/rpc/admin_guardar_mercado", {
        method: "POST",
        body: JSON.stringify({
          p_id: mercadoForm && mercadoForm.id ? mercadoForm.id : null,
          p_modalidade: modalidade,
          p_nome: nome,
          p_aliases: aliases,
          p_ativo: ativo,
          p_ordem: ordem
        })
      });
      guardandoMercado = false;
      mercadoForm = null;
      await carregarMercados();
      mensagem = { tipo: "ok", texto: 'Mercado "' + nome + '" guardado.' };
    } catch (e) {
      guardandoMercado = false;
      if (!sessao || /Sessão expirada/.test(e.message || "")) { falha(e, ""); return; }
      if (erroEl) erroEl.textContent = "Não foi possível guardar: " + (e.message || "erro desconhecido");
      return;
    }
    render();
  }

  function nomeFicheiroConteudo() {
    return "o-caderno-conteudo-" + hojeLisboa() + "-" + horaLisboa().replace(":", "") + ".json";
  }

  function resumoFicheiroConteudo(obj) {
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return { erro: "O ficheiro tem de conter um objeto JSON." };
    if (obj.formato !== "o-caderno-conteudo") return { erro: "Este ficheiro não é uma exportação de conteúdo do O Caderno." };
    if (obj.versao !== 1) return { erro: "Versão de formato não suportada (esperada: 1)." };
    if (!Array.isArray(obj.autores)) return { erro: 'Falta a lista "autores".' };
    if (!Array.isArray(obj.definicoes)) return { erro: 'Falta a lista "definicoes".' };
    if (!Array.isArray(obj.edicoes)) return { erro: 'Falta a lista "edicoes".' };
    var palpites = 0;
    for (var i = 0; i < obj.edicoes.length; i++) {
      var ed = obj.edicoes[i];
      if (!ed || typeof ed !== "object" || Array.isArray(ed) || !Array.isArray(ed.tips)) {
        return { erro: "A edição " + (i + 1) + ' não tem a lista "tips".' };
      }
      palpites += ed.tips.length;
    }
    return {
      autores: obj.autores.length,
      definicoes: obj.definicoes.length,
      edicoes: obj.edicoes.length,
      palpites: palpites,
      exportado_em: obj.exportado_em || "",
      exportado_por: obj.exportado_por || ""
    };
  }

  function textoResumoFicheiro(r) {
    if (!r) return "";
    function n(v, sing, plur) {
      var x = Number(v) || 0;
      return x + " " + (x === 1 ? sing : plur);
    }
    return n(r.edicoes, "edição", "edições") + " · " +
      n(r.palpites, "palpite", "palpites") + " · " +
      n(r.autores, "autor", "autores") + " · " +
      n(r.definicoes, "definição", "definições");
  }

  function descarregarFicheiroConteudo(nome, obj) {
    var texto = JSON.stringify(obj, null, 2) + "\n";
    var blob = new Blob([texto], { type: "application/json;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = nome;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function htmlResumoImportacao(r) {
    if (!r) return "";
    var a = r.autores || {}, d = r.definicoes || {}, e = r.edicoes || {}, t = r.palpites || {};
    function partesDe(g, campos) {
      var partes = [];
      campos.forEach(function (par) {
        var n = Number(g[par[0]]) || 0;
        if (n > 0) partes.push(n + " " + (n === 1 ? par[1] : par[2]));
      });
      return partes.length ? partes.join(" · ") : "sem alterações";
    }
    var modo = r.modo === "substituir" ? "Substituir" : "Atualizar";
    var mudou = Number(a.criados) || Number(a.atualizados) || Number(a.removidos) ||
      Number(d.atualizadas) || Number(e.criadas) || Number(e.atualizadas) || Number(e.removidas) ||
      Number(t.criados) || Number(t.atualizados) || Number(t.removidos) || Number(r.versoes_guardadas);
    var versoes = Number(r.versoes_guardadas) || 0;
    var exportadoTxt = "";
    if (r.exportado_em) {
      exportadoTxt = " · ficheiro exportado em " + fmtQuando(r.exportado_em) + (r.exportado_por ? " por " + r.exportado_por : "");
    }
    return '<div class="admin-conteudo-resultado">' +
      "<h2>Resultado da importação</h2>" +
      '<p class="campo-ajuda">Modo ' + esc(modo) + esc(exportadoTxt) + "</p>" +
      (mudou ? "" : '<p class="admin-conteudo-feito" role="status">Nenhuma alteração: o ficheiro coincide com o estado atual do Caderno.</p>') +
      '<dl class="admin-aud-diff admin-conteudo-resumo">' +
        "<div><dt>Autores</dt><dd>" + esc(partesDe(a, [
          ["criados", "criado", "criados"], ["atualizados", "atualizado", "atualizados"],
          ["sem_alteracao", "sem alteração", "sem alteração"],
          ["removidos", "removido", "removidos"],
          ["preservados_com_acesso", "preservado com acesso", "preservados com acesso"]
        ])) + "</dd></div>" +
        "<div><dt>Definições</dt><dd>" + esc(partesDe(d, [
          ["atualizadas", "atualizada", "atualizadas"], ["sem_alteracao", "sem alteração", "sem alteração"]
        ])) + "</dd></div>" +
        "<div><dt>Edições</dt><dd>" + esc(partesDe(e, [
          ["criadas", "criada", "criadas"], ["atualizadas", "atualizada", "atualizadas"],
          ["sem_alteracao", "sem alteração", "sem alteração"], ["removidas", "removida", "removidas"]
        ])) + "</dd></div>" +
        "<div><dt>Palpites</dt><dd>" + esc(partesDe(t, [
          ["criados", "criado", "criados"], ["atualizados", "atualizado", "atualizados"],
          ["sem_alteracao", "sem alteração", "sem alteração"], ["removidos", "removido", "removidos"]
        ])) + "</dd></div>" +
        "<div><dt>Versões</dt><dd>" + (versoes > 0
          ? esc(versoes + (versoes === 1 ? " guardada antes de importar" : " guardadas antes de importar"))
          : "nenhuma guardada") + "</dd></div>" +
      "</dl>" +
    "</div>";
  }

  function htmlPlataformaConteudo() {
    if (!podeConteudo()) {
      return '<div class="vazio"><p>A exportação e importação de conteúdo precisa da migração <code>20261229000006_exportar_restaurar.sql</code> e da capacidade <code>plataforma.conteudo</code>.</p></div>';
    }
    var c = pConteudo;
    var html = '<div class="admin-conteudo">' +
      '<p class="admin-intro">Exporta o conteúdo editorial num ficheiro JSON legível e volta a importá-lo mais tarde ou noutro projeto. O ficheiro inclui autores públicos, definições, edições (incluindo as da lixeira) e palpites. <strong>Não é um backup completo:</strong> contas de leitor, talões, emails de acesso da equipa, sessões, versões e auditoria ficam de fora e só existem no backup encriptado (<code>supabase/BACKUPS.md</code>).</p>' +
      '<section class="admin-form admin-cartao admin-conteudo-cartao">' +
        "<h2>Exportar conteúdo</h2>" +
        '<p class="campo-ajuda">Descarrega um ficheiro <code>o-caderno-conteudo-AAAA-MM-DD-HHMM.json</code> com o estado atual do Caderno. A exportação fica registada na auditoria.</p>' +
        (c.ultimaExportacao
          ? '<p class="admin-conteudo-feito" role="status">Última exportação: ' + esc(fmtQuando(c.ultimaExportacao.em)) + " · " + esc(textoResumoFicheiro(c.ultimaExportacao.resumo)) + "</p>"
          : "") +
        (c.erroExportacao ? '<p class="erro" role="alert">' + esc(c.erroExportacao) + "</p>" : "") +
        '<div class="admin-form-acoes"><button class="botao botao--acento" type="button" data-conteudo-exportar' + (c.exportando ? " disabled" : "") + ">" + (c.exportando ? "A exportar…" : "Exportar conteúdo (JSON)") + "</button></div>" +
      "</section>" +
      '<section class="admin-form admin-cartao admin-conteudo-cartao">' +
        "<h2>Importar conteúdo</h2>" +
        '<p class="campo-ajuda">O ficheiro é validado por inteiro antes de alterar a base; se algo falhar, nada muda. As edições existentes que vão ser alteradas guardam primeiro o estado atual como versão (motivo <em>antes de importar</em>). Uma importação sem diferenças não cria versões nem altera dados.</p>' +
        '<div class="campo"><label for="conteudo-ficheiro">Ficheiro JSON exportado</label>' +
          '<input id="conteudo-ficheiro" type="file" accept=".json,application/json"' + (c.importando ? " disabled" : "") + "></div>";
    if (c.ficheiroNome) {
      if (c.lendoFicheiro) {
        html += '<p class="admin-conteudo-feito">A ler ' + esc(c.ficheiroNome) + "…</p>";
      } else if (c.erroFicheiro) {
        html += '<p class="erro" role="alert">' + esc(c.erroFicheiro) + "</p>";
      } else if (c.ficheiroObj) {
        var r = c.resumoFicheiro || {};
        html += '<div class="admin-conteudo-ficheiro">' +
          "<strong>" + esc(c.ficheiroNome) + "</strong>" +
          "<span>" + esc(textoResumoFicheiro(r)) +
            (r.exportado_em ? " · exportado em " + esc(fmtQuando(r.exportado_em)) : "") +
            (r.exportado_por ? " por " + esc(r.exportado_por) : "") +
          "</span>" +
        "</div>";
      }
    }
    html += '<div class="campo"><label for="conteudo-modo">Modo de importação</label>' +
        '<select id="conteudo-modo"' + (c.importando ? " disabled" : "") + ">" +
          '<option value="atualizar"' + (c.modo !== "substituir" ? " selected" : "") + ">Atualizar — cria ou atualiza o que está no ficheiro; o resto fica como está</option>" +
          '<option value="substituir"' + (c.modo === "substituir" ? " selected" : "") + ">Substituir — remove edições e autores que não estão no ficheiro</option>" +
        "</select></div>";
    if (c.modo === "substituir") {
      html += '<div class="campo admin-conteudo-confirmar"><label for="conteudo-confirmacao">Confirmação para substituir</label>' +
        '<input id="conteudo-confirmacao" type="text" autocomplete="off" spellcheck="false" placeholder="Escreve SUBSTITUIR" value="' + esc(c.confirmacao || "") + '"' + (c.importando ? " disabled" : "") + ">" +
        '<p class="campo-ajuda">O modo Substituir apaga as edições e os autores que não estão no ficheiro (autores com acesso de equipa ficam preservados) e é recusado se houver talões de leitores ligados a palpites a remover. Escreve <strong>SUBSTITUIR</strong> para ativar o botão.</p></div>';
    }
    var substituirOk = c.modo !== "substituir" || String(c.confirmacao || "").trim().toUpperCase() === "SUBSTITUIR";
    var podeImportar = !!c.ficheiroObj && !c.importando && substituirOk;
    html += '<p class="erro" id="admin-erro-conteudo-importar" role="alert">' + esc(c.erroImportacao || "") + "</p>" +
      '<div class="admin-form-acoes"><button class="botao botao--acento" id="conteudo-importar" type="button" data-conteudo-importar' + (podeImportar ? "" : " disabled") + ">" + (c.importando ? "A importar…" : "Importar ficheiro") + "</button></div>" +
      htmlResumoImportacao(c.resultado) +
      "</section>" +
    "</div>";
    return html;
  }

  function lerFicheiroConteudo(file) {
    var seq = (pConteudo.seq || 0) + 1;
    pConteudo.seq = seq;
    pConteudo.ficheiroNome = file ? file.name : "";
    pConteudo.ficheiroObj = null;
    pConteudo.resumoFicheiro = null;
    pConteudo.erroFicheiro = "";
    pConteudo.lendoFicheiro = false;
    pConteudo.erroImportacao = "";
    pConteudo.resultado = null;
    pConteudo.confirmacao = "";
    if (!file) { render(); return; }
    if (file.size > 10 * 1024 * 1024) {
      pConteudo.erroFicheiro = "O ficheiro tem mais de 10 MB (limite da importação).";
      render();
      return;
    }
    pConteudo.lendoFicheiro = true;
    render();
    var leitor = new FileReader();
    leitor.onerror = function () {
      if (pConteudo.seq !== seq) return;
      pConteudo.lendoFicheiro = false;
      pConteudo.erroFicheiro = "Não foi possível ler o ficheiro.";
      if (vista === "painel") render();
    };
    leitor.onload = function () {
      if (pConteudo.seq !== seq) return;
      pConteudo.lendoFicheiro = false;
      var obj;
      try {
        obj = JSON.parse(String(leitor.result || "").replace(/^\uFEFF/, ""));
      } catch (err) {
        pConteudo.erroFicheiro = "O ficheiro não é JSON válido" + (err && err.message ? ": " + err.message : ".");
        if (vista === "painel") render();
        return;
      }
      var resumo = resumoFicheiroConteudo(obj);
      if (resumo.erro) {
        pConteudo.erroFicheiro = resumo.erro;
      } else {
        pConteudo.ficheiroObj = obj;
        pConteudo.resumoFicheiro = resumo;
      }
      if (vista === "painel") render();
    };
    leitor.readAsText(file, "utf-8");
  }

  async function exportarConteudo() {
    if (pConteudo.exportando || !podeConteudo()) return;
    pConteudo.exportando = true;
    pConteudo.erroExportacao = "";
    render();
    try {
      var dados = await pedir("/rest/v1/rpc/admin_exportar_conteudo", { method: "POST", body: "{}" });
      var resumo = resumoFicheiroConteudo(dados);
      descarregarFicheiroConteudo(nomeFicheiroConteudo(), dados);
      pConteudo.ultimaExportacao = {
        em: (dados && dados.exportado_em) || new Date().toISOString(),
        resumo: resumo.erro ? { autores: 0, definicoes: 0, edicoes: 0, palpites: 0 } : resumo
      };
      pConteudo.exportando = false;
      mensagem = { tipo: "ok", texto: "Conteúdo exportado. O ficheiro JSON foi descarregado." };
    } catch (e) {
      pConteudo.exportando = false;
      if (!sessao || /Sessão expirada/.test(e.message || "")) { falha(e, ""); return; }
      pConteudo.erroExportacao = "Não foi possível exportar: " + (e.message || "erro desconhecido");
    }
    render();
  }

  async function importarConteudo() {
    if (pConteudo.importando || !podeConteudo()) return;
    var obj = pConteudo.ficheiroObj;
    if (!obj) {
      pConteudo.erroImportacao = "Escolhe primeiro o ficheiro JSON.";
      render();
      return;
    }
    var modo = pConteudo.modo === "substituir" ? "substituir" : "atualizar";
    if (modo === "substituir") {
      if (String(pConteudo.confirmacao || "").trim().toUpperCase() !== "SUBSTITUIR") {
        pConteudo.erroImportacao = "Para substituir, escreve SUBSTITUIR na caixa de confirmação.";
        render();
        return;
      }
      if (!(await confirmar("Substituir o conteúdo do Caderno pelo ficheiro \"" + pConteudo.ficheiroNome + "\"?\n\nAs edições e os autores que não estão no ficheiro são removidos (autores com acesso de equipa ficam preservados). As edições alteradas guardam primeiro o estado atual como versão. Esta operação é recusada se houver talões de leitores ligados a palpites a remover.", { titulo: "Substituir conteúdo", confirmar: "Substituir conteúdo", perigo: true }))) return;
    } else {
      if (!(await confirmar("Importar \"" + pConteudo.ficheiroNome + "\" no modo Atualizar?\n\nO que está no ficheiro é criado ou atualizado; as edições que não estão no ficheiro ficam como estão.", { titulo: "Importar conteúdo", confirmar: "Importar" }))) return;
    }
    pConteudo.importando = true;
    pConteudo.erroImportacao = "";
    pConteudo.resultado = null;
    render();
    try {
      var res = await pedir("/rest/v1/rpc/admin_importar_conteudo", {
        method: "POST",
        body: JSON.stringify({ p_dados: obj, p_modo: modo })
      });
      pConteudo.resultado = res;
      pConteudo.importando = false;
      pConteudo.modo = "atualizar";
      pConteudo.confirmacao = "";
      pVersoes = { numero: null, itens: [], carregando: false };
      pPesquisa = { termo: pPesquisa.termo || "", resultados: null, carregando: false };
      await Promise.all([
        carregarEdicoes(),
        autorAtualEhProprietario() ? carregarAutores() : Promise.resolve()
      ]);
      await carregarPlataforma();
      mensagem = { tipo: "ok", texto: "Conteúdo importado (modo " + (modo === "substituir" ? "Substituir" : "Atualizar") + "). Vê o resumo abaixo." };
    } catch (e) {
      pConteudo.importando = false;
      if (!sessao || /Sessão expirada/.test(e.message || "")) { falha(e, ""); return; }
      pConteudo.erroImportacao = "Não foi possível importar: " + (e.message || "erro desconhecido");
    }
    render();
  }

  async function carregarPlataforma() {
    if (!podePlataforma() || pCarregando) return;
    pCarregando = true;
    if (vista === "painel" && aba === "plataforma") render();
    try {
      var res = await Promise.all([
        pedir("/rest/v1/rpc/admin_painel_estado", { method: "POST", body: "{}" }),
        pedir("/rest/v1/rpc/admin_listar_lixeira", { method: "POST", body: "{}" }),
        pedir("/rest/v1/rpc/admin_listar_definicoes", { method: "POST", body: "{}" }),
        pedir("/rest/v1/rpc/admin_listar_auditoria", {
          method: "POST",
          body: JSON.stringify({ p_limite: pAuditoria.limite, p_entidade: pAuditoria.entidade || null, p_termo: pAuditoria.termo || null, p_offset: 0 })
        })
      ]);
      pPainel = res[0] || null;
      pLixeira = Array.isArray(res[1]) ? res[1] : [];
      pDefinicoes = Array.isArray(res[2]) ? res[2] : [];
      var aud = res[3] || {};
      pAuditoria.itens = Array.isArray(aud.itens) ? aud.itens : [];
      pAuditoria.total = Number(aud.total) || 0;
      pCarregando = false;
    } catch (e) {
      pCarregando = false;
      if (!sessao || /Sessão expirada/.test(e.message || "")) { falha(e, ""); return; }
      mensagem = { tipo: "erro", texto: "Não foi possível carregar a Plataforma: " + (e.message || "erro desconhecido") };
    }
    if (vista === "painel" && aba === "plataforma") render();
  }

  async function carregarAuditoria(anexar) {
    try {
      var offset = anexar ? pAuditoria.itens.length : 0;
      var res = await pedir("/rest/v1/rpc/admin_listar_auditoria", {
        method: "POST",
        body: JSON.stringify({ p_limite: pAuditoria.limite, p_entidade: pAuditoria.entidade || null, p_termo: pAuditoria.termo || null, p_offset: offset })
      });
      var itens = res && Array.isArray(res.itens) ? res.itens : [];
      pAuditoria.itens = anexar ? pAuditoria.itens.concat(itens) : itens;
      pAuditoria.total = Number(res && res.total) || 0;
    } catch (e) {
      if (!sessao || /Sessão expirada/.test(e.message || "")) { falha(e, ""); return; }
      mensagem = { tipo: "erro", texto: "Não foi possível carregar a auditoria: " + (e.message || "erro desconhecido") };
    }
    if (vista === "painel") render();
  }

  async function carregarVersoes(numero) {
    pVersoes.numero = numero ? Number(numero) : null;
    pVersoes.itens = [];
    pVersoes.carregando = !!pVersoes.numero;
    if (vista === "painel") render();
    if (!pVersoes.numero) return;
    try {
      var res = await pedir("/rest/v1/rpc/admin_listar_versoes", { method: "POST", body: JSON.stringify({ p_numero: pVersoes.numero }) });
      pVersoes.itens = Array.isArray(res) ? res : [];
    } catch (e) {
      pVersoes.carregando = false;
      if (!sessao || /Sessão expirada/.test(e.message || "")) { falha(e, ""); return; }
      mensagem = { tipo: "erro", texto: "Não foi possível carregar as versões: " + (e.message || "erro desconhecido") };
      if (vista === "painel") render();
      return;
    }
    pVersoes.carregando = false;
    if (vista === "painel") render();
  }

  async function executarPesquisa(termo) {
    termo = String(termo || "").trim();
    pPesquisa.termo = termo;
    var seq = (pPesquisa.seq || 0) + 1;
    pPesquisa.seq = seq;
    if (termo.length < 2) {
      pPesquisa.carregando = false;
      pPesquisa.resultados = { termo: termo, edicoes: [], autores: [], curto: true };
      render();
      return;
    }
    pPesquisa.carregando = true;
    render();
    try {
      var res = await pedir("/rest/v1/rpc/admin_pesquisar", { method: "POST", body: JSON.stringify({ p_termo: termo }) });
      if (pPesquisa.seq !== seq) return;
      pPesquisa.resultados = res && typeof res === "object" ? res : { termo: termo, edicoes: [], autores: [] };
    } catch (e) {
      if (pPesquisa.seq !== seq) return;
      pPesquisa.carregando = false;
      if (!sessao || /Sessão expirada/.test(e.message || "")) { falha(e, ""); return; }
      mensagem = { tipo: "erro", texto: "Não foi possível pesquisar: " + (e.message || "erro desconhecido") };
      if (vista === "painel") render();
      return;
    }
    pPesquisa.carregando = false;
    if (vista === "painel") render();
  }

  async function restaurarEdicao(numero) {
    var ed = pLixeira.find(function (x) { return Number(x.numero) === Number(numero); });
    var aviso = ed && ed.publicado ? " Como estava publicada, volta a aparecer no site." : "";
    if (!(await confirmar("Restaurar a edição n.º " + numero + " da lixeira?" + aviso, { titulo: "Restaurar edição", confirmar: "Restaurar" }))) return;
    try {
      await pedir("/rest/v1/rpc/admin_restaurar_edicao", { method: "POST", body: JSON.stringify({ p_numero: Number(numero) }) });
      await Promise.all([carregarEdicoes(), carregarAutores()]);
      await carregarPlataforma();
      mensagem = { tipo: "ok", texto: "Edição n.º " + numero + " restaurada da lixeira." + aviso };
    } catch (e) {
      if (!sessao || /Sessão expirada/.test(e.message || "")) { falha(e, ""); return; }
      mensagem = { tipo: "erro", texto: "Não foi possível restaurar: " + (e.message || "erro desconhecido") };
    }
    render();
  }

  async function eliminarDefinitivamente(numero) {
    var conf = await pedirTexto({
      titulo: "Eliminar definitivamente",
      mensagem: "Eliminar definitivamente a edição n.º " + numero + "?\n\nApaga a edição, os palpites e todas as versões guardadas. Não se pode desfazer.\n\nEscreve " + numero + " para confirmar:",
      campoRotulo: "Número da edição",
      placeholder: String(numero),
      confirmar: "Eliminar definitivamente",
      perigo: true
    });
    if (conf == null) return;
    try {
      await pedir("/rest/v1/rpc/admin_eliminar_definitivamente", {
        method: "POST",
        body: JSON.stringify({ p_numero: Number(numero), p_confirmacao: String(conf).trim() })
      });
      if (Number(pVersoes.numero) === Number(numero)) pVersoes = { numero: null, itens: [], carregando: false };
      await Promise.all([carregarEdicoes(), carregarAutores()]);
      await carregarPlataforma();
      mensagem = { tipo: "ok", texto: "Edição n.º " + numero + " eliminada definitivamente." };
    } catch (e) {
      if (!sessao || /Sessão expirada/.test(e.message || "")) { falha(e, ""); return; }
      mensagem = { tipo: "erro", texto: "Não foi possível eliminar: " + (e.message || "erro desconhecido") };
    }
    render();
  }

  async function restaurarVersao(id, numero) {
    var n = Number(numero) || Number(pVersoes.numero);
    if (!(await confirmar("Restaurar esta versão da edição n.º " + n + "?\n\nO estado atual é guardado primeiro como versão, para poderes voltar atrás. Os palpites voltam aos valores e estados dessa versão.", { titulo: "Restaurar versão", confirmar: "Restaurar versão", perigo: true }))) return;
    try {
      await pedir("/rest/v1/rpc/admin_restaurar_versao", { method: "POST", body: JSON.stringify({ p_id: Number(id) }) });
      await Promise.all([carregarEdicoes(), carregarAutores()]);
      await carregarPlataforma();
      await carregarVersoes(n);
      mensagem = { tipo: "ok", texto: "Versão reposta na edição n.º " + n + ". O estado anterior ficou guardado como versão." };
    } catch (e) {
      if (!sessao || /Sessão expirada/.test(e.message || "")) { falha(e, ""); return; }
      mensagem = { tipo: "erro", texto: "Não foi possível restaurar a versão: " + (e.message || "erro desconhecido") };
    }
    render();
  }

  async function guardarDefinicao(chave) {
    if (guardandoDefinicao) return;
    var valor, alvoErro;
    if (chave === "aviso_global") {
      var cAtivo = document.getElementById("def-aviso-ativo");
      var cTexto = document.getElementById("def-aviso-texto");
      var cNivel = document.getElementById("def-aviso-nivel");
      alvoErro = document.getElementById("admin-erro-def-aviso");
      var ativo = !!(cAtivo && cAtivo.checked);
      var texto = String((cTexto && cTexto.value) || "").trim();
      var nivel = String((cNivel && cNivel.value) || "info");
      if (texto.length > 300) { if (alvoErro) alvoErro.textContent = "O aviso não pode ter mais de 300 caracteres."; return; }
      if (ativo && !texto) { if (alvoErro) alvoErro.textContent = "Escreve o texto do aviso antes de o ativar."; return; }
      valor = { ativo: ativo, texto: texto, nivel: nivel === "destaque" ? "destaque" : "info" };
    } else {
      var mA = document.getElementById("def-manutencao-ativa");
      var mT = document.getElementById("def-manutencao-titulo");
      var mX = document.getElementById("def-manutencao-texto");
      alvoErro = document.getElementById("admin-erro-def-manutencao");
      var ativa = !!(mA && mA.checked);
      var titulo = String((mT && mT.value) || "").trim();
      var textoM = String((mX && mX.value) || "").trim();
      if (titulo.length > 120) { if (alvoErro) alvoErro.textContent = "O título não pode ter mais de 120 caracteres."; return; }
      if (textoM.length > 600) { if (alvoErro) alvoErro.textContent = "O texto não pode ter mais de 600 caracteres."; return; }
      if (ativa && (!titulo || !textoM)) { if (alvoErro) alvoErro.textContent = "Indica o título e o texto antes de ativar a manutenção."; return; }
      valor = { ativa: ativa, titulo: titulo, texto: textoM };
    }
    if (alvoErro) alvoErro.textContent = "";
    guardandoDefinicao = true;
    var botoes = document.querySelectorAll("#form-def-aviso button[type=submit], #form-def-manutencao button[type=submit]");
    botoes.forEach(function (b) { b.disabled = true; });
    try {
      await pedir("/rest/v1/rpc/admin_guardar_definicao", { method: "POST", body: JSON.stringify({ p_chave: chave, p_valor: valor }) });
      var defs = await pedir("/rest/v1/rpc/admin_listar_definicoes", { method: "POST", body: "{}" });
      pDefinicoes = Array.isArray(defs) ? defs : [];
      guardandoDefinicao = false;
      await carregarPlataforma();
      mensagem = {
        tipo: "ok",
        texto: chave === "aviso_global"
          ? (valor.ativo ? "Aviso global guardado e ativo no site." : "Aviso global guardado (desativado).")
          : (valor.ativa ? "Manutenção ativada. O site público mostra a página de manutenção." : "Manutenção desativada. O site público voltou ao normal.")
      };
      render();
    } catch (e) {
      guardandoDefinicao = false;
      if (!sessao || /Sessão expirada/.test(e.message || "")) { falha(e, ""); return; }
      botoes.forEach(function (b) { b.disabled = false; });
      var alvo = document.getElementById(chave === "aviso_global" ? "admin-erro-def-aviso" : "admin-erro-def-manutencao");
      if (alvo) alvo.textContent = "Não foi possível guardar: " + (e.message || "erro desconhecido");
    }
  }

  /* ---------- Eventos ---------- */

  el.admin.addEventListener("submit", function (e) {
    e.preventDefault();
    if (e.target && e.target.id === "form-login") {
      var campo = e.target.querySelector("#email-admin");
      var email = campo ? campo.value.trim() : "";
      if (!email || email.indexOf("@") < 1) {
        emailLogin = email;
        mensagem = { tipo: "erro", texto: "Escreve um email válido." };
        render();
        return;
      }
      pedirLink(email);
    } else if (e.target && e.target.id === "form-autor") {
      guardarAutor();
    } else if (e.target && e.target.id === "form-pesquisa") {
      var campoPesquisa = e.target.querySelector("#pesquisa-termo");
      executarPesquisa(campoPesquisa ? campoPesquisa.value : "");
    } else if (e.target && e.target.id === "form-auditoria") {
      var selEnt = e.target.querySelector("#aud-entidade");
      var campoAud = e.target.querySelector("#aud-termo");
      pAuditoria.entidade = selEnt ? selEnt.value || "" : "";
      pAuditoria.termo = campoAud ? campoAud.value.trim() : "";
      pAuditoria.itens = [];
      carregarAuditoria(false);
    } else if (e.target && e.target.id === "form-def-aviso") {
      guardarDefinicao("aviso_global");
    } else if (e.target && e.target.id === "form-def-manutencao") {
      guardarDefinicao("manutencao");
    } else if (e.target && e.target.id === "form-competicao") {
      guardarCompeticao();
    } else if (e.target && e.target.id === "form-mercado") {
      guardarMercado();
    }
  });

  el.admin.addEventListener("click", async function (e) {
    var alvo;
    if ((alvo = e.target.closest("[data-sair]"))) {
      if (temAlteracoesNaoGuardadas() && !(await confirmar("Tens alterações por guardar. Sair sem guardar?", { titulo: "Sair sem guardar", confirmar: "Sair sem guardar", perigo: true }))) return;
      sair();
      return;
    }
    if ((alvo = e.target.closest("[data-aba]"))) {
      var abaAlvo = alvo.getAttribute("data-aba");
      aba = abaAlvo === "autores" || abaAlvo === "plataforma" ? abaAlvo : "edicoes";
      autorForm = null;
      mensagem = null;
      render();
      if (aba === "plataforma") carregarPlataforma();
      return;
    }
    if ((alvo = e.target.closest("[data-papel-autor]"))) {
      alternarPapelAutor(alvo.getAttribute("data-papel-autor"), alvo.getAttribute("data-papel-alvo"));
      return;
    }
    if (e.target.closest("[data-atualizar-plataforma]")) { carregarPlataforma(); return; }
    if (e.target.closest("[data-conteudo-exportar]")) { exportarConteudo(); return; }
    if (e.target.closest("[data-conteudo-importar]")) { importarConteudo(); return; }
    if ((alvo = e.target.closest("[data-psub]"))) {
      var sub = alvo.getAttribute("data-psub");
      if (["painel", "pesquisa", "lixeira", "versoes", "auditoria", "definicoes", "competicoes", "mercados", "conteudo"].indexOf(sub) !== -1) {
        if (sub === "conteudo" && !podeConteudo()) sub = "painel";
        pSub = sub;
      }
      competicaoForm = null;
      mercadoForm = null;
      mensagem = null;
      render();
      if (pSub !== "pesquisa" && pSub !== "competicoes" && pSub !== "mercados" && !pPainel) carregarPlataforma();
      return;
    }
    if (e.target.closest("[data-nova-competicao]")) {
      competicaoForm = { id: "", modalidade: modalidadesLista()[0] || "Futebol", nome: "", aliases: [], ativo: true, ordem: 0 };
      mercadoForm = null;
      pSub = "competicoes";
      render();
      var campoCompNome = document.getElementById("comp-nome");
      if (campoCompNome) campoCompNome.focus();
      return;
    }
    if ((alvo = e.target.closest("[data-editar-competicao]"))) {
      var compSel = competicoesCatalogo.find(function (c) { return c.id === alvo.getAttribute("data-editar-competicao"); });
      if (!compSel) return;
      competicaoForm = {
        id: compSel.id, modalidade: compSel.modalidade, nome: compSel.nome,
        aliases: (compSel.aliases || []).slice(), ativo: compSel.ativo !== false, ordem: compSel.ordem || 0
      };
      mercadoForm = null;
      pSub = "competicoes";
      render();
      var campoCompEdit = document.getElementById("comp-nome");
      if (campoCompEdit) campoCompEdit.focus();
      return;
    }
    if (e.target.closest("[data-fechar-competicao]")) {
      competicaoForm = null;
      render();
      return;
    }
    if (e.target.closest("[data-novo-mercado]")) {
      mercadoForm = { id: "", modalidade: modalidadesLista()[0] || "Futebol", nome: "", aliases: [], ativo: true, ordem: 0 };
      competicaoForm = null;
      pSub = "mercados";
      render();
      var campoMercNome = document.getElementById("mercado-nome");
      if (campoMercNome) campoMercNome.focus();
      return;
    }
    if ((alvo = e.target.closest("[data-editar-mercado]"))) {
      var mercSel = mercadosCatalogo.find(function (m) { return m.id === alvo.getAttribute("data-editar-mercado"); });
      if (!mercSel) return;
      mercadoForm = {
        id: mercSel.id, modalidade: mercSel.modalidade, nome: mercSel.nome,
        aliases: (mercSel.aliases || []).slice(), ativo: mercSel.ativo !== false, ordem: mercSel.ordem || 0
      };
      competicaoForm = null;
      pSub = "mercados";
      render();
      var campoMercEdit = document.getElementById("mercado-nome");
      if (campoMercEdit) campoMercEdit.focus();
      return;
    }
    if (e.target.closest("[data-fechar-mercado]")) {
      mercadoForm = null;
      render();
      return;
    }
    if ((alvo = e.target.closest("[data-pesquisa-editar]"))) {
      editarEdicao(alvo.getAttribute("data-pesquisa-editar"));
      return;
    }
    if ((alvo = e.target.closest("[data-pesquisa-versoes]"))) {
      aba = "plataforma";
      pSub = "versoes";
      mensagem = null;
      carregarVersoes(alvo.getAttribute("data-pesquisa-versoes"));
      return;
    }
    if ((alvo = e.target.closest("[data-restaurar-edicao]"))) {
      restaurarEdicao(alvo.getAttribute("data-restaurar-edicao"));
      return;
    }
    if ((alvo = e.target.closest("[data-purga-edicao]"))) {
      eliminarDefinitivamente(alvo.getAttribute("data-purga-edicao"));
      return;
    }
    if ((alvo = e.target.closest("[data-restaurar-versao]"))) {
      restaurarVersao(alvo.getAttribute("data-restaurar-versao"), alvo.getAttribute("data-versao-numero"));
      return;
    }
    if (e.target.closest("[data-aud-mais]")) { carregarAuditoria(true); return; }
    if (e.target.closest("[data-nova]")) { novoRascunho(); return; }
    if (e.target.closest("[data-novo-autor]")) {
      autorForm = { id: "", nome: "", slug: "", email: "", bio: "", ativo: true, papel: "tipster" };
      render();
      var campoNome = document.getElementById("autor-nome");
      if (campoNome) {
        campoNome.focus();
        campoNome.scrollIntoView({ block: "center", behavior: "smooth" });
      }
      return;
    }
    if ((alvo = e.target.closest("[data-editar-autor]"))) {
      var autorSel = autores.find(function (a) { return a.id === alvo.getAttribute("data-editar-autor"); });
      if (!autorSel) return;
      autorForm = {
        id: autorSel.id, nome: autorSel.nome, slug: autorSel.slug, email: autorSel.email,
        bio: autorSel.bio || "", ativo: !!autorSel.ativo, papel: autorSel.papel
      };
      mensagem = null;
      render();
      var campoNomeEd = document.getElementById("autor-nome");
      if (campoNomeEd) {
        campoNomeEd.focus();
        campoNomeEd.scrollIntoView({ block: "center", behavior: "smooth" });
      }
      return;
    }
    if (e.target.closest("[data-fechar-autor]")) {
      autorForm = null;
      render();
      return;
    }
    if ((alvo = e.target.closest("[data-alternar-autor]"))) {
      alternarAutorAtivo(alvo.getAttribute("data-alternar-autor"));
      return;
    }
    if ((alvo = e.target.closest("[data-liquidar-tip]"))) {
      liquidarPalpite(alvo.getAttribute("data-liquidar-tip"), alvo.getAttribute("data-liquidar-estado"));
      return;
    }
    if ((alvo = e.target.closest("[data-editar]"))) { editarEdicao(alvo.getAttribute("data-editar")); return; }
    if ((alvo = e.target.closest("[data-publicar]"))) { alternarPublicacao(alvo.getAttribute("data-publicar"), true); return; }
    if ((alvo = e.target.closest("[data-despublicar]"))) { alternarPublicacao(alvo.getAttribute("data-despublicar"), false); return; }
    if ((alvo = e.target.closest("[data-publicar-agora]"))) { publicarAgora(alvo.getAttribute("data-publicar-agora")); return; }
    if ((alvo = e.target.closest("[data-cancelar-agendamento]"))) { cancelarAgendamento(alvo.getAttribute("data-cancelar-agendamento")); return; }
    if (e.target.closest("[data-adicionar-evento]")) { adicionarPalpite(null); return; }
    if (e.target.closest("[data-adicionar-palpite-no-evento]")) {
      adicionarPalpite(e.target.closest("[data-evento-grupo]")); return;
    }
    if ((alvo = e.target.closest("[data-alternar-palpite]"))) {
      var blocoPalpiteAlvo = alvo.closest("[data-palpite]");
      if (blocoPalpiteAlvo) {
        if (blocoPalpiteAlvo.classList.contains("admin-palpite--aberto")) definirPalpiteAberto(null, false);
        else definirPalpiteAberto(blocoPalpiteAlvo, true);
      }
      return;
    }
    if ((alvo = e.target.closest("[data-duplicar-palpite]"))) { duplicarPalpite(alvo.closest("[data-palpite]")); return; }
    if ((alvo = e.target.closest("[data-remover-palpite]"))) { removerPalpite(alvo.closest("[data-palpite]")); return; }
    if ((alvo = e.target.closest("[data-guardar]"))) {
      var modo = alvo.getAttribute("data-guardar");
      var numero = rascunho ? rascunho.numero : "";
      if (modo === "despublicar" && !(await confirmar("Despublicar? A edição deixa de aparecer no site (as alterações do formulário são guardadas).", { titulo: "Despublicar", confirmar: "Despublicar", perigo: true }))) return;
      if (modo === "publicar_agora" && !(await confirmar("Publicar agora a edição n.º " + numero + "? Deixa de estar agendada e fica visível de imediato (as alterações do formulário são guardadas).", { titulo: "Publicar agora", confirmar: "Publicar agora" }))) return;
      if (modo === "cancelar_agendamento" && !(await confirmar("Cancelar o agendamento da edição n.º " + numero + "? Fica como rascunho e não aparece no site (as alterações do formulário são guardadas).", { titulo: "Cancelar agendamento", confirmar: "Cancelar agendamento", perigo: true }))) return;
      guardarEdicao(modo);
      return;
    }
    if (e.target.closest("[data-apagar-edicao]")) { enviarParaLixeira(); return; }
    if (e.target.closest("[data-sugerir-texto]") || e.target.closest("[data-sugerir-do-aviso]")) { mostrarSugestaoTexto(); return; }
    if (e.target.closest("[data-aplicar-sugestao-manchete]")) { aplicarSugestaoManchete(); return; }
    if (e.target.closest("[data-aplicar-sugestao-intro]")) { aplicarSugestaoIntro(); return; }
    if (e.target.closest("[data-fechar-sugestao]")) {
      if (sugestaoAtual) sugestaoAtual.mostrada = false;
      atualizarSugestaoInterface();
      return;
    }
    if (e.target.closest("[data-dispensar-aviso]")) {
      var dadosAviso = lerFormulario();
      avisoDispensadoEm = dadosAviso ? assinaturaSugestao(dadosAviso) : "";
      atualizarSugestaoInterface();
      return;
    }
    if (e.target.closest("[data-sugerir-tese]")) { sugerirEstruturaTese(e.target.closest("[data-palpite]")); return; }
    if (e.target.closest("[data-previsualizar]")) { abrirPrevisualizacao(); return; }
    if (e.target.closest("[data-voltar]")) {
      if (temAlteracoesNaoGuardadas() && !(await confirmar("Tens alterações por guardar. Voltar sem guardar?", { titulo: "Voltar sem guardar", confirmar: "Voltar sem guardar", perigo: true }))) return;
      rascunho = null;
      formularioBase = "";
      vista = "painel";
      mensagem = null;
      render();
      return;
    }
  });

  el.admin.addEventListener("focusout", function (e) {
    if (!e.target || !e.target.getAttribute) return;
    var campoFoco = e.target.getAttribute("data-campo");
    if (campoFoco !== "evento" && campoFoco !== "eventoEm") return;
    var grupo = e.target.closest ? e.target.closest("[data-evento-grupo]") : null;
    if (grupo) {
      if (campoFoco === "evento") validarEventoBloco(grupo, true, true);
      else validarInicioEventoBloco(grupo);
      atualizarResumoEvento(grupo);
    }
    if (vista === "editor") atualizarEstadoFormulario();
  });

  el.admin.addEventListener("change", function (e) {
    if (e.target && e.target.getAttribute) {
      var campoCatalogo = e.target.getAttribute("data-campo");
      var grupoEvento = e.target.closest ? e.target.closest("[data-evento-grupo]") : null;
      var blocoPalpite = e.target.closest ? e.target.closest("[data-palpite]") : null;
      if (blocoPalpite) {
        atualizarResumoPalpite(blocoPalpite);
        if (campoCatalogo === "destaque" && e.target.checked) {
          Array.prototype.forEach.call(document.querySelectorAll('#admin-palpites [data-campo="destaque"]'), function (outro) {
            if (outro === e.target || !outro.checked) return;
            outro.checked = false;
            var outroBloco = outro.closest ? outro.closest("[data-palpite]") : null;
            if (outroBloco) atualizarResumoPalpite(outroBloco);
          });
        }
        if (campoCatalogo === "mercado") {
          atualizarCampoOutro(blocoPalpite, "mercado");
          atualizarSelecoes(blocoPalpite);
        }
        if (grupoEvento && (campoCatalogo === "mercado" || campoCatalogo === "selecao")) {
          atualizarAvisosDuplicados(grupoEvento);
        }
      } else if (grupoEvento && campoCatalogo === "modalidade") {
        atualizarCatalogoModalidade(grupoEvento);
      } else if (grupoEvento && campoCatalogo === "competicao") {
        atualizarCampoOutro(grupoEvento, "competicao");
        atualizarResumoEvento(grupoEvento);
      } else if (grupoEvento && campoCatalogo === "eventoEm") {
        validarInicioEventoBloco(grupoEvento);
      }
    }
    if (e.target && e.target.id === "filtro-autor") {
      filtroAutor = e.target.value || "todos";
      render();
    } else if (e.target && e.target.id === "versoes-edicao") {
      carregarVersoes(e.target.value);
    } else if (e.target && e.target.id === "conteudo-ficheiro") {
      var ficheiro = e.target.files && e.target.files[0] ? e.target.files[0] : null;
      lerFicheiroConteudo(ficheiro);
    } else if (e.target && e.target.id === "conteudo-modo") {
      pConteudo.modo = e.target.value === "substituir" ? "substituir" : "atualizar";
      pConteudo.confirmacao = "";
      pConteudo.erroImportacao = "";
      render();
    }
    if (vista === "editor") atualizarEstadoFormulario();
  });

  el.admin.addEventListener("input", function (e) {
    if (!e.target || !e.target.getAttribute) return;
    var campoLiquidar = e.target.getAttribute("data-liquidar-nota");
    if (campoLiquidar) {
      notasLiquidar[campoLiquidar] = e.target.value;
      var temNota = String(e.target.value || "").trim() !== "";
      Array.prototype.forEach.call(document.querySelectorAll("[data-liquidar-tip]"), function (botao) {
        if (botao.getAttribute("data-liquidar-tip") === campoLiquidar) botao.disabled = liquidando || !temNota;
      });
      return;
    }
    var campoNome = e.target.getAttribute("data-campo");
    var blocoResumo = e.target.closest ? e.target.closest("[data-palpite]") : null;
    var grupoEvento = e.target.closest ? e.target.closest("[data-evento-grupo]") : null;
    if (blocoResumo) atualizarResumoPalpite(blocoResumo);
    if (e.target.id === "conteudo-confirmacao") {
      pConteudo.confirmacao = e.target.value;
      var btnConteudo = document.getElementById("conteudo-importar");
      if (btnConteudo) {
        var confirmado = pConteudo.modo !== "substituir" || String(pConteudo.confirmacao || "").trim().toUpperCase() === "SUBSTITUIR";
        btnConteudo.disabled = !(pConteudo.ficheiroObj && !pConteudo.importando && confirmado);
      }
      return;
    }
    if (campoNome === "evento" && grupoEvento && !blocoResumo) {
      validarEventoBloco(grupoEvento, false, false);
      atualizarResumoEvento(grupoEvento);
      if (vista === "editor") atualizarEstadoFormulario();
      return;
    }
    if (campoNome === "eventoEm" && grupoEvento && !blocoResumo) {
      validarInicioEventoBloco(grupoEvento);
      if (vista === "editor") atualizarEstadoFormulario();
      return;
    }
    if (campoNome === "competicaoOutro" && grupoEvento && !blocoResumo) {
      atualizarResumoEvento(grupoEvento);
    }
    if (campoNome === "mercadoOutro" && blocoResumo) {
      atualizarSelecoes(blocoResumo);
      atualizarAvisosDuplicados(grupoEvento);
    }
    if (campoNome === "selecao" && blocoResumo) {
      atualizarAvisosDuplicados(grupoEvento);
    }
    if (campoNome === "id" && blocoResumo) {
      var rotulo = blocoResumo.querySelector("[data-palpite-numero]");
      if (rotulo) rotulo.textContent = e.target.value.trim() || "—";
      if (vista === "editor") atualizarEstadoFormulario();
      return;
    }
    if (e.target.id === "ed-publicar-em") {
      atualizarBotaoPublicar();
      // A Data e a Hora da edição (cabeçalho) acompanham a publicação agendada.
      var conv = lisboaInputParaISO(e.target.value);
      if (conv.ok && new Date(conv.iso).getTime() > Date.now()) {
        var p = partesLisboa(new Date(conv.iso));
        var campoData = document.getElementById("ed-data");
        var campoHora = document.getElementById("ed-hora");
        if (campoData) campoData.value = p.year + "-" + p.month + "-" + p.day;
        if (campoHora) campoHora.value = p.hour + ":" + p.minute;
      }
    }
    if (e.target.name === "manchete" || e.target.name === "intro") {
      var dadosTexto = lerFormulario();
      var preenchidos = !!(dadosTexto && String(dadosTexto.manchete || "").trim() && String(dadosTexto.intro || "").trim());
      if (preenchidos !== tinhaTextoEdicao) {
        tinhaTextoEdicao = preenchidos;
        if (preenchidos) {
          assinaturaBaseEdicao = assinaturaSugestao(dadosTexto);
          avisoDispensadoEm = "";
        }
      }
    }
    if (vista === "editor") atualizarEstadoFormulario();
  });

  window.addEventListener("beforeunload", function (e) {
    if (!temAlteracoesNaoGuardadas()) return;
    e.preventDefault();
    e.returnValue = "";
  });

  /* ---------- Arranque ---------- */

  aplicarBotaoTema();
  iniciar();
})();
