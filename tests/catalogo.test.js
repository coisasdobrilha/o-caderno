"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const catalogo = require("../catalogo.js");

test("catálogo inclui modalidades pedidas e listas associadas", () => {
  const modalidades = catalogo.modalidades();
  for (const nome of ["Futebol", "NBA", "Hóquei no gelo", "Ténis", "Outro"]) {
    assert.ok(modalidades.includes(nome), "falta modalidade " + nome);
  }
  assert.ok(catalogo.competicoesDe("Hóquei no gelo").includes("NHL"));
  assert.ok(catalogo.mercadosDe("Hóquei no gelo").includes("Total de Golos"));
  assert.ok(catalogo.competicoesDe("Ténis").includes("ATP"));
  assert.ok(catalogo.mercadosDe("NBA").includes("Total de Pontos"));
  assert.ok(catalogo.competicoesDe("Futebol").includes("Premier League"));
  assert.deepEqual(catalogo.competicoesDe("Outro"), []);
});

test("inferir modalidade preserva a escolha e reconhece competições antigas", () => {
  assert.equal(catalogo.inferirModalidade({ modalidade: "Ténis", competicao: "Premier League" }), "Ténis");
  assert.equal(catalogo.inferirModalidade({ competicao: "NBA" }), "NBA");
  assert.equal(catalogo.inferirModalidade({ competicao: "NHL" }), "Hóquei no gelo");
  assert.equal(catalogo.inferirModalidade({ competicao: "ATP" }), "Ténis");
  assert.equal(catalogo.inferirModalidade({ competicao: "Premier League" }), "Futebol");
  assert.equal(catalogo.inferirModalidade({}), "Futebol");
});
