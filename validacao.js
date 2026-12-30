/* O Caderno — validação de campos editoriais (sem dependências e sem build). */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CADERNO_VALIDACAO = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var MODALIDADES_CONFRONTO = [
    "Futebol", "NBA", "Hóquei no gelo", "Ténis", "Futebol americano",
    "Basebol", "Andebol", "Voleibol", "Rugbi", "MMA", "Boxe"
  ];

  function chave(v) {
    return String(v == null ? "" : v)
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  }

  function modalidadeEhConfronto(modalidade) {
    var alvo = chave(modalidade);
    return MODALIDADES_CONFRONTO.some(function (m) { return chave(m) === alvo; });
  }

  function temControlo(valor) {
    return /[\u0000-\u001F\u007F]/.test(String(valor == null ? "" : valor));
  }

  function limparEspacos(valor) {
    return String(valor == null ? "" : valor).trim().replace(/[ \u00A0]+/g, " ");
  }

  function normalizarEvento(modalidade, valor) {
    var texto = limparEspacos(valor);
    if (!texto) return "";
    if (!modalidadeEhConfronto(modalidade)) return texto;
    return limparEspacos(
      texto
        .replace(/[ \u00A0]+-[ \u00A0]+/g, " – ")
        .replace(/[ \u00A0]*[–—][ \u00A0]*/g, " – ")
        .replace(/[ \u00A0]+(?:vs\.?|v\.?)[ \u00A0]+/gi, " – ")
    );
  }

  function validarEvento(modalidade, valor) {
    var bruto = String(valor == null ? "" : valor);
    if (temControlo(bruto)) {
      return { ok: false, valor: bruto.trim(), erro: "O evento tem de estar numa só linha." };
    }
    var texto = limparEspacos(bruto);
    if (!texto) return { ok: false, valor: "", erro: "Falta o evento." };
    if (texto.length > 120) {
      return { ok: false, valor: texto, erro: "O evento não pode ter mais de 120 caracteres." };
    }
    if (modalidadeEhConfronto(modalidade)) {
      var normalizado = normalizarEvento(modalidade, texto);
      var partes = normalizado.split(" – ");
      if (partes.length !== 2) {
        return { ok: false, valor: normalizado, erro: 'O evento deve ter o formato "Equipa A – Equipa B".' };
      }
      var a = partes[0].trim();
      var b = partes[1].trim();
      if (a.length < 2 || b.length < 2) {
        return { ok: false, valor: normalizado, erro: "Cada lado do evento deve ter pelo menos 2 caracteres." };
      }
      if (a.length > 60 || b.length > 60) {
        return { ok: false, valor: normalizado, erro: "Cada lado do evento não pode ter mais de 60 caracteres." };
      }
      if (chave(a) === chave(b)) {
        return { ok: false, valor: normalizado, erro: "Os dois lados do evento não podem ser iguais." };
      }
      return { ok: true, valor: a + " – " + b, erro: "" };
    }
    if (texto.length < 3) {
      return { ok: false, valor: texto, erro: "O evento deve ter pelo menos 3 caracteres." };
    }
    return { ok: true, valor: texto, erro: "" };
  }

  function dicaEvento(modalidade) {
    if (modalidadeEhConfronto(modalidade)) {
      return 'Formato: "Equipa A – Equipa B" (ex.: CS Marítimo – SC Braga).';
    }
    if (chave(modalidade) === "formula 1" || chave(modalidade) === "ciclismo") {
      return 'Nome do evento ou etapa (ex.: GP de Portugal, Tour de France – Etapa 12).';
    }
    return "Texto descritivo do evento (3 a 120 caracteres).";
  }

  function placeholderEvento(modalidade) {
    if (modalidadeEhConfronto(modalidade)) return "Equipa A – Equipa B";
    if (chave(modalidade) === "formula 1") return "GP de Portugal";
    if (chave(modalidade) === "ciclismo") return "Tour de France – Etapa 12";
    return "Nome do evento";
  }

  return {
    MODALIDADES_CONFRONTO: MODALIDADES_CONFRONTO,
    modalidadeEhConfronto: modalidadeEhConfronto,
    normalizarEvento: normalizarEvento,
    validarEvento: validarEvento,
    dicaEvento: dicaEvento,
    placeholderEvento: placeholderEvento
  };
});
