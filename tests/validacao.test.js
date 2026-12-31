"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const validacao = require("../validacao.js");

test("evento de confronto normaliza separadores e exige dois lados", () => {
  for (const bruto of ["Casa - Fora", "Casa – Fora", "Casa — Fora", "Casa vs Fora", "Casa v Fora"]) {
    const r = validacao.validarEvento("Futebol", bruto);
    assert.equal(r.ok, true, bruto);
    assert.equal(r.valor, "Casa – Fora", bruto);
  }
  assert.equal(validacao.validarEvento("Futebol", "Casa").ok, false);
  assert.equal(validacao.validarEvento("Futebol", "Casa -").ok, false);
  assert.equal(validacao.validarEvento("Futebol", "Casa - Casa").ok, false);
  assert.equal(validacao.validarEvento("Futebol", "C - Fora").ok, false);
  assert.equal(validacao.validarEvento("Futebol", "Casa - Fora\nSegunda linha").ok, false);
});

test("as quatro modalidades são de confronto direto", () => {
  for (const nome of ["Futebol", "NBA", "Hóquei no gelo", "Ténis"]) {
    const r = validacao.validarEvento(nome, "Jogador A vs Jogador B");
    assert.equal(r.ok, true, nome);
    assert.equal(r.valor, "Jogador A – Jogador B", nome);
    assert.match(validacao.dicaEvento(nome), /Equipa A – Equipa B/);
  }
  assert.equal(validacao.validarEvento("Ténis", "GP de Portugal").ok, false);
});

test("valores históricos fora da lista continuam aceites como texto descritivo", () => {
  assert.equal(validacao.modalidadeEhConfronto("Fórmula 1"), false);
  assert.equal(validacao.validarEvento("Fórmula 1", "GP de Portugal").ok, true);
  assert.equal(validacao.validarEvento("Outro", "Evento especial").ok, true);
  assert.equal(validacao.validarEvento("Outro", "ab").ok, false);
});

test("limites de tamanho e dicas por modalidade", () => {
  const grande = "A".repeat(58) + " – " + "B".repeat(58);
  assert.equal(validacao.validarEvento("NBA", grande).ok, true);
  assert.equal(validacao.validarEvento("NBA", "A".repeat(61) + " – Fora").ok, false);
  assert.equal(validacao.validarEvento("NBA", "A".repeat(121)).ok, false);
  assert.match(validacao.dicaEvento("Hóquei no gelo"), /Equipa A – Equipa B/);
});
