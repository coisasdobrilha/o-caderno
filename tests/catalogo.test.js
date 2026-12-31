"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const catalogo = require("../catalogo.js");

test("catálogo tem apenas as quatro modalidades pedidas e listas associadas", () => {
  const modalidades = catalogo.modalidades();
  assert.deepEqual(modalidades, ["Futebol", "NBA", "Hóquei no gelo", "Ténis"]);
  assert.ok(catalogo.competicoesDe("Hóquei no gelo").includes("NHL"));
  assert.ok(catalogo.mercadosDe("Hóquei no gelo").includes("Total de Golos"));
  assert.ok(catalogo.competicoesDe("Ténis").includes("ATP"));
  assert.ok(catalogo.mercadosDe("NBA").includes("Total de Pontos"));
  assert.ok(catalogo.competicoesDe("Futebol").includes("Premier League"));
  assert.equal(catalogo.modalidade("Fórmula 1"), null);
  assert.equal(catalogo.modalidade("Outro"), null);
});

test("idCompeticao gera um ID estável por modalidade e competição", () => {
  assert.equal(catalogo.idCompeticao("Futebol", "Premier League"), "futebol-premier-league");
  assert.equal(catalogo.idCompeticao("Hóquei no gelo", "NHL"), "hoquei-no-gelo-nhl");
  assert.equal(catalogo.idCompeticao("Ténis", "ATP Challenger"), "tenis-atp-challenger");
  assert.equal(catalogo.idCompeticao("Futebol", "Taça da Liga"), "futebol-taca-da-liga");
});

test("inferir modalidade preserva a escolha e reconhece competições antigas", () => {
  assert.equal(catalogo.inferirModalidade({ modalidade: "Ténis", competicao: "Premier League" }), "Ténis");
  assert.equal(catalogo.inferirModalidade({ competicao: "NBA" }), "NBA");
  assert.equal(catalogo.inferirModalidade({ competicao: "NHL" }), "Hóquei no gelo");
  assert.equal(catalogo.inferirModalidade({ competicao: "ATP" }), "Ténis");
  assert.equal(catalogo.inferirModalidade({ competicao: "Premier League" }), "Futebol");
  assert.equal(catalogo.inferirModalidade({}), "Futebol");
});
