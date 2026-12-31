/* O Caderno — catálogo de modalidades, competições e mercados.
   Sem dependências e sem build. Usado pelo /admin para oferecer escolhas
   prontas ao autor e pelo site/scripts para reconhecer valores antigos. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CADERNO_CATALOGO = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var CATALOGO = [
    {
      nome: "Futebol",
      competicoes: [
        "Premier League", "Championship", "La Liga", "Serie A", "Bundesliga", "Ligue 1",
        "Liga Portugal", "Primeira Liga", "Taça de Portugal", "Taça da Liga",
        "Champions League", "Europa League", "Conference League", "FA Cup", "Carabao Cup",
        "Copa del Rey", "Coppa Italia", "DFB-Pokal", "Coupe de France",
        "Copa Libertadores", "Copa Sul-Americana", "Eliminatórias do Mundial",
        "Europeu", "Mundial", "Liga dos Campeões Feminina"
      ],
      mercados: [
        "Resultado Final", "1X2", "Dupla Chance", "Handicap Asiático", "Handicap Europeu",
        "Total de Golos", "Ambas Marcam", "Primeira Equipa a Marcar", "Última Equipa a Marcar",
        "Intervalo / Final", "Resultado ao Intervalo", "Total de Golos no 1.º Tempo",
        "Total de Golos no 2.º Tempo", "Total de Cantos", "Total de Cartões",
        "Jogador a Marcar", "Marcador de Golos"
      ]
    },
    {
      nome: "NBA",
      competicoes: [
        "NBA", "NBA Playoffs", "NBA Cup", "NBA Summer League", "G League", "WNBA",
        "Euroliga", "Liga ACB", "Liga Portuguesa de Basquetebol", "NCAA"
      ],
      mercados: [
        "Vencedor (Moneyline)", "Total de Pontos", "Handicap de Pontos",
        "Vencedor do 1.º Quarto", "Total do 1.º Quarto", "Vencedor da 1.ª Parte",
        "Total da 1.ª Parte", "Total de Pontos do Jogador", "Total de Ressaltos do Jogador",
        "Total de Assistências do Jogador", "Margem de Vitória"
      ]
    },
    {
      nome: "Hóquei no gelo",
      competicoes: [
        "NHL", "KHL", "SHL", "Liiga", "DEL", "Champions Hockey League", "Ligue Magnus",
        "Liga Portuguesa de Hóquei no Gelo", "Mundial de Hóquei no Gelo", "Olimpíadas"
      ],
      mercados: [
        "Vencedor (3 vias)", "Resultado Final (3 vias)", "Total de Golos", "Handicap de Golos",
        "Ambas Marcam", "Vencedor no Tempo Regulamentar", "Vencedor no Prolongamento/Grande Penalidade",
        "Total de Golos no 1.º Período", "Total de Golos no 2.º Período", "Total de Golos no 3.º Período",
        "Total de Penalizações", "Jogador a Marcar"
      ]
    },
    {
      nome: "Ténis",
      competicoes: [
        "ATP", "WTA", "ATP Challenger", "ITF", "Grand Slam", "Australian Open", "Roland Garros",
        "Wimbledon", "US Open", "United Cup", "Davis Cup", "Billie Jean King Cup", "Next Gen ATP Finals"
      ],
      mercados: [
        "Vencedor do Encontro", "Handicap de Sets", "Total de Sets", "Handicap de Jogos",
        "Total de Jogos", "Vencedor do 1.º Set", "Total de Jogos no 1.º Set",
        "Dupla de Encontros", "Vencedor do Torneio"
      ]
    }
  ];

  function normalizar(s) {
    return String(s == null ? "" : s)
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  }

  function nomesModalidades() {
    return CATALOGO.map(function (m) { return m.nome; });
  }

  function modalidade(nome) {
    var alvo = normalizar(nome);
    for (var i = 0; i < CATALOGO.length; i++) {
      if (normalizar(CATALOGO[i].nome) === alvo) return CATALOGO[i];
    }
    return null;
  }

  function competicoesDe(nome) {
    var m = modalidade(nome);
    return m ? m.competicoes.slice() : [];
  }

  function mercadosDe(nome) {
    var m = modalidade(nome);
    return m ? m.mercados.slice() : [];
  }

  function slug(texto) {
    return normalizar(texto).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }

  function idCompeticao(modalidade, nome) {
    return slug(modalidade) + "-" + slug(nome);
  }

  function inferirModalidade(tip) {
    if (!tip || typeof tip !== "object") return "Futebol";
    var direta = normalizar(tip.modalidade);
    if (direta) {
      var m = modalidade(tip.modalidade);
      if (m) return m.nome;
    }
    var comp = normalizar(tip.competicao);
    if (comp) {
      for (var i = 0; i < CATALOGO.length; i++) {
        var lista = CATALOGO[i].competicoes;
        for (var j = 0; j < lista.length; j++) {
          var nome = normalizar(lista[j]);
          if (nome && (comp === nome || comp.indexOf(nome) !== -1 || nome.indexOf(comp) !== -1)) {
            return CATALOGO[i].nome;
          }
        }
      }
    }
    return "Futebol";
  }

  return {
    CATALOGO: CATALOGO,
    modalidades: nomesModalidades,
    modalidade: modalidade,
    competicoesDe: competicoesDe,
    mercadosDe: mercadosDe,
    idCompeticao: idCompeticao,
    inferirModalidade: inferirModalidade
  };
});
