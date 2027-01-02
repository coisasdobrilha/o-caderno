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

  /* Sugestões de Seleção para cada mercado. O autor pode sempre escrever
     outro valor (ex.: nome de um jogador ou uma linha diferente). */
  var SELECOES_POR_MERCADO = [
    { mercados: ["Resultado Final"], selecoes: ["Casa", "Empate", "Fora"] },
    { mercados: ["1X2"], selecoes: ["1", "X", "2"] },
    { mercados: ["Dupla Chance"], selecoes: ["1X", "12", "X2"] },
    { mercados: ["Handicap Asiático"], selecoes: [
      "Casa -1,5", "Casa -1", "Casa -0,5", "Casa +0,5", "Casa +1", "Casa +1,5",
      "Fora -1,5", "Fora -1", "Fora -0,5", "Fora +0,5", "Fora +1", "Fora +1,5"
    ] },
    { mercados: ["Handicap Europeu"], selecoes: [
      "Casa -1", "Casa -2", "Empate -1", "Empate -2", "Fora +1", "Fora +2"
    ] },
    { mercados: ["Total de Golos"], selecoes: [
      "Mais de 0,5", "Mais de 1,5", "Mais de 2,5", "Mais de 3,5", "Mais de 4,5", "Mais de 5,5",
      "Menos de 0,5", "Menos de 1,5", "Menos de 2,5", "Menos de 3,5", "Menos de 4,5", "Menos de 5,5"
    ] },
    { mercados: ["Ambas Marcam"], selecoes: ["Sim", "Não"] },
    { mercados: ["Primeira Equipa a Marcar", "Última Equipa a Marcar"], selecoes: ["Casa", "Fora", "Sem golos"] },
    { mercados: ["Intervalo / Final"], selecoes: [
      "Casa/Casa", "Casa/Empate", "Casa/Fora",
      "Empate/Casa", "Empate/Empate", "Empate/Fora",
      "Fora/Casa", "Fora/Empate", "Fora/Fora"
    ] },
    { mercados: ["Resultado ao Intervalo"], selecoes: ["Casa", "Empate", "Fora"] },
    { mercados: ["Total de Golos no 1.º Tempo", "Total de Golos no 2.º Tempo"], selecoes: [
      "Mais de 0,5", "Mais de 1,5", "Mais de 2,5",
      "Menos de 0,5", "Menos de 1,5", "Menos de 2,5"
    ] },
    { mercados: ["Total de Cantos"], selecoes: [
      "Mais de 8,5", "Mais de 9,5", "Mais de 10,5", "Mais de 11,5",
      "Menos de 8,5", "Menos de 9,5", "Menos de 10,5", "Menos de 11,5"
    ] },
    { mercados: ["Total de Cartões"], selecoes: [
      "Mais de 3,5", "Mais de 4,5", "Mais de 5,5",
      "Menos de 3,5", "Menos de 4,5", "Menos de 5,5"
    ] },

    { mercados: ["Vencedor (Moneyline)"], selecoes: ["Casa", "Fora"] },
    { mercados: ["Total de Pontos"], selecoes: [
      "Mais de 210,5", "Mais de 220,5", "Mais de 230,5",
      "Menos de 210,5", "Menos de 220,5", "Menos de 230,5"
    ] },
    { mercados: ["Handicap de Pontos"], selecoes: [
      "Casa -1,5", "Casa -3,5", "Casa -5,5", "Casa -7,5",
      "Casa +1,5", "Casa +3,5", "Casa +5,5", "Casa +7,5",
      "Fora -1,5", "Fora -3,5", "Fora -5,5", "Fora -7,5",
      "Fora +1,5", "Fora +3,5", "Fora +5,5", "Fora +7,5"
    ] },
    { mercados: ["Vencedor do 1.º Quarto"], selecoes: ["Casa", "Empate", "Fora"] },
    { mercados: ["Total do 1.º Quarto"], selecoes: [
      "Mais de 50,5", "Mais de 55,5", "Mais de 60,5",
      "Menos de 50,5", "Menos de 55,5", "Menos de 60,5"
    ] },
    { mercados: ["Vencedor da 1.ª Parte"], selecoes: ["Casa", "Empate", "Fora"] },
    { mercados: ["Total da 1.ª Parte"], selecoes: [
      "Mais de 105,5", "Mais de 110,5", "Mais de 115,5",
      "Menos de 105,5", "Menos de 110,5", "Menos de 115,5"
    ] },
    { mercados: ["Total de Pontos do Jogador"], selecoes: [
      "Mais de 15,5", "Mais de 20,5", "Mais de 25,5", "Mais de 30,5",
      "Menos de 15,5", "Menos de 20,5", "Menos de 25,5", "Menos de 30,5"
    ] },
    { mercados: ["Total de Ressaltos do Jogador"], selecoes: [
      "Mais de 4,5", "Mais de 6,5", "Mais de 8,5", "Mais de 10,5",
      "Menos de 4,5", "Menos de 6,5", "Menos de 8,5", "Menos de 10,5"
    ] },
    { mercados: ["Total de Assistências do Jogador"], selecoes: [
      "Mais de 3,5", "Mais de 5,5", "Mais de 7,5", "Mais de 9,5",
      "Menos de 3,5", "Menos de 5,5", "Menos de 7,5", "Menos de 9,5"
    ] },
    { mercados: ["Margem de Vitória"], selecoes: [
      "Casa por 1-5", "Casa por 6-10", "Casa por 11+",
      "Fora por 1-5", "Fora por 6-10", "Fora por 11+"
    ] },

    { mercados: ["Vencedor (3 vias)", "Resultado Final (3 vias)", "Vencedor no Tempo Regulamentar"], selecoes: ["Casa", "Empate", "Fora"] },
    { mercados: ["Handicap de Golos"], selecoes: ["Casa -1,5", "Casa +1,5", "Fora -1,5", "Fora +1,5"] },
    { mercados: ["Vencedor no Prolongamento/Grande Penalidade"], selecoes: ["Casa", "Fora"] },
    { mercados: ["Total de Golos no 1.º Período", "Total de Golos no 2.º Período", "Total de Golos no 3.º Período"], selecoes: [
      "Mais de 0,5", "Mais de 1,5", "Mais de 2,5",
      "Menos de 0,5", "Menos de 1,5", "Menos de 2,5"
    ] },
    { mercados: ["Total de Penalizações"], selecoes: [
      "Mais de 6,5", "Mais de 8,5", "Mais de 10,5",
      "Menos de 6,5", "Menos de 8,5", "Menos de 10,5"
    ] },

    { mercados: ["Vencedor do Encontro"], selecoes: ["Jogador 1", "Jogador 2"] },
    { mercados: ["Handicap de Sets"], selecoes: [
      "Jogador 1 -1,5", "Jogador 2 -1,5", "Jogador 1 +1,5", "Jogador 2 +1,5"
    ] },
    { mercados: ["Total de Sets"], selecoes: [
      "Mais de 2,5", "Mais de 3,5", "Mais de 4,5",
      "Menos de 2,5", "Menos de 3,5", "Menos de 4,5"
    ] },
    { mercados: ["Handicap de Jogos"], selecoes: [
      "Jogador 1 -2,5", "Jogador 2 -2,5", "Jogador 1 +2,5", "Jogador 2 +2,5"
    ] },
    { mercados: ["Total de Jogos"], selecoes: [
      "Mais de 20,5", "Mais de 22,5", "Mais de 24,5",
      "Menos de 20,5", "Menos de 22,5", "Menos de 24,5"
    ] },
    { mercados: ["Vencedor do 1.º Set"], selecoes: ["Jogador 1", "Jogador 2"] },
    { mercados: ["Total de Jogos no 1.º Set"], selecoes: [
      "Mais de 8,5", "Mais de 9,5", "Mais de 10,5",
      "Menos de 8,5", "Menos de 9,5", "Menos de 10,5"
    ] }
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

  function selecoesDe(mercado) {
    var alvo = normalizar(mercado);
    if (!alvo) return [];
    for (var i = 0; i < SELECOES_POR_MERCADO.length; i++) {
      var item = SELECOES_POR_MERCADO[i];
      for (var j = 0; j < item.mercados.length; j++) {
        if (normalizar(item.mercados[j]) === alvo) return item.selecoes.slice();
      }
    }
    return [];
  }

  function slug(texto) {
    return normalizar(texto).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }

  function idCompeticao(modalidade, nome) {
    return slug(modalidade) + "-" + slug(nome);
  }

  function idMercado(modalidade, nome) {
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
    selecoesDe: selecoesDe,
    idCompeticao: idCompeticao,
    idMercado: idMercado,
    inferirModalidade: inferirModalidade
  };
});
