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

  var sessao = lerSessao();
  var emailAdmin = "";
  var emailLogin = "";
  var edicoes = [];
  var rascunho = null;
  var vista = "carregando";
  var mensagem = null;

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
      var admin = await pedir("/rest/v1/rpc/sou_admin", { method: "POST", body: "{}" });
      if (admin !== true) { vista = "sem-permissao"; render(); return; }
      await carregarEdicoes();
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
        fetch(API + "/auth/v1/logout", {
          method: "POST",
          headers: { apikey: KEY, Authorization: "Bearer " + sessao.access_token }
        }).catch(function () {});
      } catch (e) {}
    }
    guardarSessao(null);
    emailAdmin = "";
    rascunho = null;
    edicoes = [];
    vista = "login";
    mensagem = null;
    render();
  }

  /* ---------- Dados ---------- */

  async function carregarEdicoes() {
    var linhas = await pedir("/rest/v1/editions?select=*,tips(*)&order=numero.desc");
    edicoes = (Array.isArray(linhas) ? linhas : []).map(function (e) {
      var tips = (Array.isArray(e.tips) ? e.tips : []).slice().sort(function (a, b) {
        return (Number(a.ordem) || 0) - (Number(b.ordem) || 0) || String(a.id).localeCompare(String(b.id));
      });
      return Object.assign({}, e, { tips: tips });
    });
  }

  function proximoId(idsUsados) {
    var max = 0;
    idsUsados.forEach(function (id) {
      var n = parseInt(String(id), 10);
      if (Number.isFinite(n) && n > max) max = n;
    });
    return String(max + 1).padStart(3, "0");
  }

  function todosIds(excluirEdicao) {
    var ids = [];
    edicoes.forEach(function (e) {
      if (excluirEdicao != null && Number(e.numero) === Number(excluirEdicao)) return;
      (e.tips || []).forEach(function (t) { ids.push(String(t.id)); });
    });
    return ids;
  }

  function novaTip(id, horaRef) {
    return {
      id: id, destaque: false, unidades: "1", competicao: "", evento: "", mercado: "", selecao: "",
      odd: "", horaRef: horaRef || horaLisboa(), risco: "médio", tese: "", estado: "pendente", notaEstado: ""
    };
  }

  function novoRascunho() {
    var maxNum = edicoes.reduce(function (m, e) { return Math.max(m, Number(e.numero) || 0); }, 0);
    var ids = todosIds(null);
    var proximo = maxNum + 1;
    rascunho = {
      numero: proximo,
      data: hojeLisboa(),
      hora: horaLisboa(),
      manchete: "", intro: "", nota: "",
      publicado: false, publicado_em: null, agendarPara: "",
      tips: [novaTip(proximoId(ids))],
      _novo: true
    };
    vista = "editor";
    mensagem = null;
    render();
  }

  function editarEdicao(numero) {
    var ed = edicoes.find(function (e) { return Number(e.numero) === Number(numero); });
    if (!ed) return;
    rascunho = {
      numero: Number(ed.numero),
      data: ed.data,
      hora: ed.hora,
      manchete: ed.manchete,
      intro: ed.intro,
      nota: ed.nota || "",
      publicado: !!ed.publicado,
      publicado_em: ed.publicado_em || null,
      agendarPara: estadoPublicacao(ed) === "agendada" ? isoParaInputLisboa(ed.publicado_em) : "",
      tips: (ed.tips || []).map(function (t) {
        return {
          id: String(t.id), destaque: !!t.destaque, unidades: numTexto(t.unidades),
          competicao: t.competicao, evento: t.evento, mercado: t.mercado, selecao: t.selecao,
          odd: numTexto(t.odd_ref), horaRef: t.hora_ref, risco: t.risco, tese: t.tese,
          estado: t.estado, notaEstado: t.nota_estado || ""
        };
      }),
      _novo: false
    };
    vista = "editor";
    mensagem = null;
    render();
  }

  /* ---------- Vistas ---------- */

  function htmlSemConfig() {
    return '' +
      '<div class="vista-cabeca"><h1>Administração</h1><p class="kicker">Falta ligar a base de dados</p></div>' +
      '<div class="admin-cartao">' +
        '<p>Esta área publica edições numa base de dados Supabase. Para a ligar:</p>' +
        '<ol class="admin-passos">' +
          '<li>Cria um projeto em <strong>supabase.com</strong> (plano gratuito).</li>' +
          '<li>No <strong>SQL Editor</strong>, corre as migrações por ordem (<code>20261226000001_esquema_inicial.sql</code> e <code>20261227000002_agendamento.sql</code>) e depois <code>supabase/seed.sql</code>.</li>' +
          '<li>Em <strong>Authentication → URL Configuration</strong>, adiciona como Redirect URL o endereço desta página (<code>admin.html</code>).</li>' +
          '<li>Em <strong>Project Settings → API</strong>, copia o <em>Project URL</em> e a chave <em>anon / publishable</em> para <code>config.js</code>.</li>' +
        '</ol>' +
        '<p>O guia detalhado está em <code>supabase/README.md</code>. Enquanto os campos estiverem vazios, o site público continua a funcionar com a cópia estática <code>data.js</code>.</p>' +
      '</div>';
  }

  function htmlLogin() {
    return '' +
      '<div class="vista-cabeca"><h1>Entrada</h1><p class="kicker">Só o autor publica</p></div>' +
      '<div class="admin-cartao">' +
        '<p>Entra com o teu email. Recebes uma ligação mágica da Supabase; ao abri-la neste dispositivo, esta página fica com a sessão iniciada.</p>' +
        msgHTML() +
        '<form id="form-login" class="admin-form" novalidate>' +
          '<div class="campo"><label for="email-admin">Email</label>' +
            '<input id="email-admin" name="email" type="email" autocomplete="email" inputmode="email" required placeholder="nome@exemplo.com" value="' + esc(emailLogin) + '"></div>' +
          '<div class="admin-form-acoes"><button class="botao botao--acento" type="submit">Enviar link de entrada</button></div>' +
        '</form>' +
        '<p class="campo-ajuda">O email tem de constar em <code>admin_emails</code>. O link abre esta página e inicia sessão; se não chegar, confirma o spam.</p>' +
      '</div>';
  }

  function htmlSemPermissao() {
    return '' +
      '<div class="vista-cabeca"><h1>Sem permissão</h1><p class="kicker">Conta não autorizada</p></div>' +
      '<div class="admin-cartao">' +
        '<p>A conta <strong>' + esc(emailAdmin || "(desconhecida)") + '</strong> não está autorizada a publicar.</p>' +
        '<p>Confirma que este email está na tabela <code>admin_emails</code> da base de dados e volta a entrar.</p>' +
        '<div class="admin-form-acoes"><button class="botao" type="button" data-sair>Sair</button></div>' +
      '</div>';
  }

  function resumoPalpites(ed) {
    var tips = ed.tips || [];
    if (!tips.length) return "Sem palpites";
    var partes = tips.map(function (t) { return "n.º " + t.id + " " + (NOMES_ESTADO[t.estado] || t.estado).toLowerCase(); });
    return tips.length + " palpite" + (tips.length === 1 ? "" : "s") + " · " + partes.join(" · ");
  }

  function htmlPainel() {
    var itens = edicoes.map(function (ed) {
      var estado = estadoPublicacao(ed);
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
            '<p class="kicker">Edição n.º ' + esc(ed.numero) + ' · ' + esc(fmtDataISO(ed.data)) + ' · ' + esc(ed.hora) + '</p>' +
            "<h2>" + esc(ed.manchete || "(sem manchete)") + "</h2>" +
            '<p class="admin-item-meta">' + etiqueta + ' ' + esc(resumoPalpites(ed)) + meta + "</p>" +
          "</div>" +
          '<div class="admin-item-acoes">' + acoes + "</div>" +
        "</li>";
    }).join("");

    return '' +
      '<div class="admin-cabeca">' +
        '<div><p class="kicker kicker--acento">Sessão · ' + esc(emailAdmin) + '</p><h1>Edições</h1></div>' +
        '<div class="admin-acoes">' +
          '<button class="botao botao--acento" type="button" data-nova>Nova edição</button>' +
          '<button class="botao botao--texto" type="button" data-sair>Sair</button>' +
        '</div>' +
      '</div>' +
      msgHTML() +
      '<p class="admin-intro">Publica uma edição nova, agenda-a para uma data futura ou abre uma existente para corrigir a odd, liquidar palpites ou despublicar. O site público lê esta lista em tempo real; as edições agendadas só aparecem à hora marcada.</p>' +
      (edicoes.length
        ? '<ul class="admin-lista">' + itens + "</ul>"
        : '<div class="vazio"><p>Ainda não há edições na base de dados.</p><p>Cria a primeira com <strong>Nova edição</strong> ou corre o <code>supabase/seed.sql</code> para copiar a edição n.º 13.</p></div>');
  }

  function opcoesHTML(lista, atual, rotulos) {
    return lista.map(function (v) {
      return '<option value="' + esc(v) + '"' + (v === atual ? " selected" : "") + ">" + esc(rotulos ? rotulos[v] || v : v) + "</option>";
    }).join("");
  }

  function tipFormHTML(tip) {
    return '' +
      '<article class="admin-palpite" data-palpite>' +
        '<header class="admin-palpite-topo">' +
          '<span class="kicker kicker--acento">Palpite <span data-palpite-numero>' + esc(tip.id || "—") + '</span></span>' +
          '<button class="botao botao--texto" type="button" data-remover-palpite>Remover</button>' +
        '</header>' +
        '<div class="admin-grelha admin-grelha--3">' +
          '<div class="campo"><label>ID</label><input data-campo="id" type="text" required maxlength="20" value="' + esc(tip.id) + '" placeholder="050"></div>' +
          '<div class="campo"><label>Unidades (u)</label><input data-campo="unidades" type="number" step="0.01" min="0.01" required value="' + esc(tip.unidades) + '"></div>' +
          '<div class="campo"><label>Odd de referência</label><input data-campo="odd" type="number" step="0.01" min="1.01" required value="' + esc(tip.odd) + '" placeholder="1.88"></div>' +
        '</div>' +
        '<div class="admin-grelha admin-grelha--2">' +
          '<div class="campo"><label>Competição</label><input data-campo="competicao" type="text" required value="' + esc(tip.competicao) + '" placeholder="Premier League"></div>' +
          '<div class="campo"><label>Evento</label><input data-campo="evento" type="text" required value="' + esc(tip.evento) + '" placeholder="Casa – Fora"></div>' +
          '<div class="campo"><label>Mercado</label><input data-campo="mercado" type="text" required value="' + esc(tip.mercado) + '" placeholder="Resultado Final"></div>' +
          '<div class="campo"><label>Seleção</label><input data-campo="selecao" type="text" required value="' + esc(tip.selecao) + '" placeholder="Equipa ou mercado"></div>' +
          '<div class="campo"><label>Risco</label><select data-campo="risco">' + opcoesHTML(RISCOS, tip.risco) + '</select></div>' +
          '<div class="campo"><label>Hora da odd</label><input data-campo="horaRef" type="time" required value="' + esc(tip.horaRef) + '"></div>' +
          '<div class="campo"><label>Estado</label><select data-campo="estado">' + opcoesHTML(ESTADOS, tip.estado, NOMES_ESTADO) + '</select></div>' +
          '<div class="campo admin-campo-check"><label class="admin-check"><input data-campo="destaque" type="checkbox"' + (tip.destaque ? " checked" : "") + '> Destaque na edição</label></div>' +
        '</div>' +
        '<div class="campo"><label>Tese</label><textarea data-campo="tese" rows="4" required placeholder="Porque é que este palpite faz sentido?">' + esc(tip.tese) + '</textarea></div>' +
        '<div class="campo"><label>Nota de estado (opcional — aparece por baixo do palpite)</label><textarea data-campo="notaEstado" rows="2" placeholder="Resultado final: … Palpite ganho.">' + esc(tip.notaEstado) + '</textarea></div>' +
      '</article>';
  }

  function htmlEditor() {
    var r = rascunho;
    var estado = estadoPublicacao(r);
    var publicada = estado === "publicada";
    var agendada = estado === "agendada";
    var rotuloEstado = publicada ? "Edição publicada" : agendada ? "Edição agendada" : (r._novo ? "Nova edição" : "Rascunho");
    var acoes;
    if (publicada) {
      acoes = '<button class="botao botao--acento" type="button" data-guardar="guardar">Guardar alterações (site atualiza já)</button>' +
        '<button class="botao botao--texto" type="button" data-guardar="despublicar">Despublicar</button>';
    } else if (agendada) {
      acoes = '<button class="botao botao--acento" type="button" data-guardar="guardar">Guardar alterações</button>' +
        '<button class="botao" type="button" data-guardar="publicar_agora">Publicar agora</button>' +
        '<button class="botao botao--texto" type="button" data-guardar="cancelar_agendamento">Cancelar agendamento</button>';
    } else {
      acoes = '<button class="botao" type="button" data-guardar="rascunho">Guardar rascunho</button>' +
        '<button class="botao botao--acento" type="button" data-guardar="publicar" id="botao-publicar">' + (r.agendarPara ? "Agendar publicação" : "Publicar edição") + '</button>' +
        (r._novo ? "" : '<button class="botao botao--texto" type="button" data-apagar-edicao>Apagar rascunho</button>');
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
    return '' +
      '<form id="form-editor" class="admin-form" novalidate>' +
        '<div class="admin-cabeca">' +
          '<div>' +
            '<p class="kicker kicker--acento">' + rotuloEstado + '</p>' +
            '<h1>Edição n.º ' + esc(r.numero) + '</h1>' +
          '</div>' +
          '<div class="admin-acoes"><button class="botao botao--texto" type="button" data-voltar>← Voltar</button></div>' +
        '</div>' +
        msgHTML() +
        '<div class="admin-cartao">' +
          '<div class="admin-grelha admin-grelha--3">' +
            '<div class="campo"><label for="ed-numero">Número</label><input id="ed-numero" type="text" value="' + esc(r.numero) + '" readonly></div>' +
            '<div class="campo"><label for="ed-data">Data</label><input id="ed-data" name="data" type="date" required value="' + esc(r.data) + '"></div>' +
            '<div class="campo"><label for="ed-hora">Hora</label><input id="ed-hora" name="hora" type="time" required value="' + esc(r.hora) + '"></div>' +
          '</div>' +
          publicacaoHTML +
          '<div class="campo"><label for="ed-manchete">Manchete</label><input id="ed-manchete" name="manchete" type="text" required maxlength="180" value="' + esc(r.manchete) + '" placeholder="Uma frase que abre a edição."></div>' +
          '<div class="campo"><label for="ed-intro">Intro</label><textarea id="ed-intro" name="intro" rows="3" required placeholder="O parágrafo de abertura.">' + esc(r.intro) + '</textarea></div>' +
          '<div class="campo"><label for="ed-nota">Nota da edição (opcional)</label><textarea id="ed-nota" name="nota" rows="2">' + esc(r.nota) + '</textarea></div>' +
        '</div>' +
        '<div class="admin-secao-cabeca">' +
          '<h2>Palpites</h2>' +
          '<button class="botao" type="button" data-adicionar-palpite>Adicionar palpite</button>' +
        '</div>' +
        '<div id="admin-palpites">' + r.tips.map(tipFormHTML).join("") + '</div>' +
        '<p class="erro" id="admin-erro-editor" role="alert"></p>' +
        '<div class="admin-acoes admin-acoes--fim">' + acoes + '</div>' +
        '<p class="campo-ajuda">Ao publicar, o site mostra a alteração de imediato; se escolheres uma data futura em <strong>Publicar em</strong>, a edição fica agendada e aparece sozinha à hora marcada. Rascunhos e edições agendadas ficam só visíveis aqui. Para liquidar um palpite, muda o campo <strong>Estado</strong> (e escreve a nota de estado) e guarda.</p>' +
      '</form>';
  }

  function render() {
    if (vista === "sem-config") el.admin.innerHTML = htmlSemConfig();
    else if (vista === "carregando") el.admin.innerHTML = '<div class="vazio"><p class="kicker">A abrir a administração…</p></div>';
    else if (vista === "login") el.admin.innerHTML = htmlLogin();
    else if (vista === "sem-permissao") el.admin.innerHTML = htmlSemPermissao();
    else if (vista === "painel") el.admin.innerHTML = htmlPainel();
    else if (vista === "editor") el.admin.innerHTML = htmlEditor();
    else el.admin.innerHTML = "";
    if (vista === "editor") atualizarBotaoPublicar();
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

  /* ---------- Leitura/validação do formulário ---------- */

  function lerFormulario() {
    var form = document.getElementById("form-editor");
    if (!form) return null;
    function val(nome) {
      var c = form.querySelector('[name="' + nome + '"]');
      return c ? c.value.trim() : "";
    }
    var tips = [];
    form.querySelectorAll("[data-palpite]").forEach(function (bloco) {
      function campo(nome) { return bloco.querySelector('[data-campo="' + nome + '"]'); }
      var destaque = campo("destaque");
      tips.push({
        id: campo("id").value.trim(),
        destaque: !!(destaque && destaque.checked),
        unidades: campo("unidades").value.trim(),
        competicao: campo("competicao").value.trim(),
        evento: campo("evento").value.trim(),
        mercado: campo("mercado").value.trim(),
        selecao: campo("selecao").value.trim(),
        odd: campo("odd").value.trim(),
        horaRef: campo("horaRef").value.trim(),
        risco: campo("risco").value,
        tese: campo("tese").value.trim(),
        estado: campo("estado").value,
        notaEstado: campo("notaEstado").value.trim()
      });
    });
    return {
      numero: rascunho.numero, data: val("data"), hora: val("hora"),
      manchete: val("manchete"), intro: val("intro"), nota: val("nota"),
      tips: tips, agendarPara: val("publicarEm"),
      publicado: rascunho.publicado, publicado_em: rascunho.publicado_em, _novo: rascunho._novo
    };
  }

  function validarRascunho(dados) {
    var erros = [];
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
      if (!t.competicao) erros.push(ref + ": falta a competição.");
      if (!t.evento) erros.push(ref + ": falta o evento.");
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

  function adicionarPalpite() {
    var dados = lerFormulario();
    if (!dados) return;
    var ids = todosIds(rascunho.numero).concat(dados.tips.map(function (t) { return t.id; }));
    dados.tips.push(novaTip(proximoId(ids), dados.hora || horaLisboa()));
    rascunho = Object.assign({}, rascunho, dados, { tips: dados.tips });
    render();
    var blocos = document.querySelectorAll("[data-palpite]");
    if (blocos.length) {
      var primeiro = blocos[blocos.length - 1].querySelector('[data-campo="id"]');
      if (primeiro) primeiro.focus({ preventScroll: false });
    }
  }

  function removerPalpite(bloco) {
    if (!bloco) return;
    if (!window.confirm("Remover este palpite do formulário? Ao guardar, sai também da base de dados.")) return;
    var dados = lerFormulario();
    if (!dados) return;
    var blocos = Array.prototype.slice.call(document.querySelectorAll("[data-palpite]"));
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
    var erros = validarRascunho(dados);
    if (erros.length) { mostrarErroEditor(erros.join(" ")); return; }
    var original = edicoes.find(function (e) { return Number(e.numero) === Number(dados.numero); }) || null;
    var estadoOriginal = original ? estadoPublicacao(original) : "rascunho";
    var alvo = resolverAgendamento(modo, dados, original);
    if (alvo.erro) { mostrarErroEditor(alvo.erro); return; }
    mostrarErroEditor("");
    bloquearBotoes(true);

    try {
      if (alvo.agendada && !(await agendamentoDisponivel())) {
        bloquearBotoes(false);
        mostrarErroEditor("O agendamento ainda não está ativo na base de dados. Aplica o ficheiro supabase/migrations/20261227000002_agendamento.sql no SQL Editor do Supabase e tenta outra vez. Nada foi guardado.");
        return;
      }

      await pedir("/rest/v1/editions?on_conflict=numero", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=representation" },
        body: JSON.stringify({
          numero: dados.numero, data: dados.data, hora: dados.hora,
          manchete: dados.manchete, intro: dados.intro, nota: dados.nota,
          publicado: alvo.publicado, publicado_em: alvo.publicado_em
        })
      });

      var tipsCorpo = dados.tips.map(function (t, i) {
        return {
          id: t.id, edicao: dados.numero, ordem: i, destaque: t.destaque,
          unidades: Number(t.unidades), competicao: t.competicao, evento: t.evento,
          mercado: t.mercado, selecao: t.selecao, odd_ref: Number(t.odd), hora_ref: t.horaRef,
          risco: t.risco, tese: t.tese, estado: t.estado, nota_estado: t.notaEstado
        };
      });
      await pedir("/rest/v1/tips?on_conflict=id", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=representation" },
        body: JSON.stringify(tipsCorpo)
      });

      var avisoRemocao = "";
      if (original) {
        var atuais = {};
        dados.tips.forEach(function (t) { atuais[t.id] = true; });
        var removidos = (original.tips || []).filter(function (t) { return !atuais[String(t.id)]; });
        for (var i = 0; i < removidos.length; i++) {
          try {
            await pedir("/rest/v1/tips?id=eq." + encodeURIComponent(removidos[i].id) + "&edicao=eq." + encodeURIComponent(dados.numero), { method: "DELETE" });
          } catch (eRem) {
            avisoRemocao = " O palpite " + removidos[i].id + " não foi removido: " + (eRem.message || "erro");
          }
        }
      }

      await carregarEdicoes();
      rascunho = null;
      vista = "painel";
      if (modo === "despublicar") mensagem = { tipo: "ok", texto: "Edição n.º " + dados.numero + " despublicada. Deixou de aparecer no site." };
      else if (modo === "cancelar_agendamento") mensagem = { tipo: "ok", texto: "Agendamento da edição n.º " + dados.numero + " cancelado. Ficou como rascunho." + avisoRemocao };
      else if (modo === "rascunho") mensagem = { tipo: "ok", texto: "Rascunho da edição n.º " + dados.numero + " guardado." + avisoRemocao };
      else if (alvo.agendada) {
        mensagem = { tipo: "ok", texto: (modo === "guardar" ? "Edição n.º " + dados.numero + " guardada. Continua agendada para " : "Edição n.º " + dados.numero + " agendada para ") +
          fmtLisboa(alvo.publicado_em) + " (hora de Lisboa). Aparece sozinha no site à hora marcada." + avisoRemocao };
      } else if (modo === "publicar_agora") mensagem = { tipo: "ok", texto: "Edição n.º " + dados.numero + " publicada agora. O site já está atualizado." + avisoRemocao };
      else if (original && estadoOriginal === "publicada") mensagem = { tipo: "ok", texto: "Alterações guardadas. O site já está atualizado." + avisoRemocao };
      else mensagem = { tipo: "ok", texto: "Edição n.º " + dados.numero + " publicada. O site já está atualizado." + avisoRemocao };
      render();
    } catch (e) {
      bloquearBotoes(false);
      if (!sessao || /Sessão expirada/.test(e.message || "")) { falha(e, ""); return; }
      var texto = e.message || "erro desconhecido";
      if (/row-level security|permission denied/i.test(texto)) texto = "A tua conta não tem permissão para esta operação (confirma admin_emails).";
      mostrarErroEditor("Não foi possível guardar: " + texto);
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
    if (!publicar && !window.confirm("Despublicar a edição n.º " + numero + "? Deixa de aparecer no site até voltares a publicar.")) return;
    await atualizarPublicacao(numero,
      { publicado: publicar, publicado_em: publicar ? new Date().toISOString() : null },
      publicar ? "Edição n.º " + numero + " publicada. O site já está atualizado." : "Edição n.º " + numero + " despublicada.",
      "Não foi possível atualizar a edição.");
  }

  async function publicarAgora(numero) {
    if (!window.confirm("Publicar agora a edição n.º " + numero + "? Deixa de estar agendada e fica visível de imediato.")) return;
    await atualizarPublicacao(numero,
      { publicado: true, publicado_em: new Date().toISOString() },
      "Edição n.º " + numero + " publicada agora. O site já está atualizado.",
      "Não foi possível publicar a edição.");
  }

  async function cancelarAgendamento(numero) {
    if (!window.confirm("Cancelar o agendamento da edição n.º " + numero + "? Fica como rascunho e não aparece no site.")) return;
    await atualizarPublicacao(numero,
      { publicado: false, publicado_em: null },
      "Agendamento da edição n.º " + numero + " cancelado. Ficou como rascunho.",
      "Não foi possível cancelar o agendamento.");
  }

  async function apagarRascunho() {
    if (!rascunho || rascunho.publicado) return;
    var numero = rascunho.numero;
    if (!window.confirm("Apagar o rascunho da edição n.º " + numero + "? Esta ação não se pode anular.")) return;
    try {
      if (!rascunho._novo) {
        await pedir("/rest/v1/editions?numero=eq." + encodeURIComponent(numero), { method: "DELETE" });
      }
      await carregarEdicoes();
      rascunho = null;
      vista = "painel";
      mensagem = { tipo: "ok", texto: "Rascunho da edição n.º " + numero + " apagado." };
      render();
    } catch (e) {
      if (!sessao || /Sessão expirada/.test(e.message || "")) { falha(e, ""); return; }
      mensagem = { tipo: "erro", texto: "Não foi possível apagar o rascunho: " + (e.message || "erro desconhecido") };
      rascunho = null;
      vista = "painel";
      render();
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
    }
  });

  el.admin.addEventListener("click", function (e) {
    var alvo;
    if ((alvo = e.target.closest("[data-sair]"))) { sair(); return; }
    if (e.target.closest("[data-nova]")) { novoRascunho(); return; }
    if ((alvo = e.target.closest("[data-editar]"))) { editarEdicao(alvo.getAttribute("data-editar")); return; }
    if ((alvo = e.target.closest("[data-publicar]"))) { alternarPublicacao(alvo.getAttribute("data-publicar"), true); return; }
    if ((alvo = e.target.closest("[data-despublicar]"))) { alternarPublicacao(alvo.getAttribute("data-despublicar"), false); return; }
    if ((alvo = e.target.closest("[data-publicar-agora]"))) { publicarAgora(alvo.getAttribute("data-publicar-agora")); return; }
    if ((alvo = e.target.closest("[data-cancelar-agendamento]"))) { cancelarAgendamento(alvo.getAttribute("data-cancelar-agendamento")); return; }
    if (e.target.closest("[data-adicionar-palpite]")) { adicionarPalpite(); return; }
    if ((alvo = e.target.closest("[data-remover-palpite]"))) { removerPalpite(alvo.closest("[data-palpite]")); return; }
    if ((alvo = e.target.closest("[data-guardar]"))) {
      var modo = alvo.getAttribute("data-guardar");
      var numero = rascunho ? rascunho.numero : "";
      if (modo === "despublicar" && !window.confirm("Despublicar? A edição deixa de aparecer no site (as alterações do formulário são guardadas).")) return;
      if (modo === "publicar_agora" && !window.confirm("Publicar agora a edição n.º " + numero + "? Deixa de estar agendada e fica visível de imediato (as alterações do formulário são guardadas).")) return;
      if (modo === "cancelar_agendamento" && !window.confirm("Cancelar o agendamento da edição n.º " + numero + "? Fica como rascunho e não aparece no site (as alterações do formulário são guardadas).")) return;
      guardarEdicao(modo);
      return;
    }
    if (e.target.closest("[data-apagar-edicao]")) { apagarRascunho(); return; }
    if (e.target.closest("[data-voltar]")) {
      if (!window.confirm("Voltar sem guardar? As alterações não guardadas perdem-se.")) return;
      rascunho = null;
      vista = "painel";
      mensagem = null;
      render();
      return;
    }
  });

  el.admin.addEventListener("input", function (e) {
    if (!e.target || !e.target.getAttribute) return;
    if (e.target.getAttribute("data-campo") === "id") {
      var bloco = e.target.closest("[data-palpite]");
      var rotulo = bloco && bloco.querySelector("[data-palpite-numero]");
      if (rotulo) rotulo.textContent = e.target.value.trim() || "—";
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
  });

  /* ---------- Arranque ---------- */

  aplicarBotaoTema();
  iniciar();
})();
