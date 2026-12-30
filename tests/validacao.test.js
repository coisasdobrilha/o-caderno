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

test("evento de modalidade individual aceita texto descritivo", () => {
  assert.equal(validacao.validarEvento("Fórmula 1", "GP de Portugal").ok, true);
  assert.equal(validacao.validarEvento("Ciclismo", "Tour de France - Etapa 12").valor, "Tour de France - Etapa 12");
  assert.equal(validacao.validarEvento("Fórmula 1", "GP").ok, false);
  assert.equal(validacao.validarEvento("Outro", "Evento especial").ok, true);
});

test("limites de tamanho e dicas por modalidade", () => {
  const grande = "A".repeat(58) + " – " + "B".repeat(58);
  assert.equal(validacao.validarEvento("NBA", grande).ok, true);
  assert.equal(validacao.validarEvento("NBA", "A".repeat(61) + " – Fora").ok, false);
  assert.equal(validacao.validarEvento("NBA", "A".repeat(121)).ok, false);
  assert.match(validacao.dicaEvento("Hóquei no gelo"), /Equipa A – Equipa B/);
  assert.match(validacao.dicaEvento("Fórmula 1"), /GP de Portugal/);
});
