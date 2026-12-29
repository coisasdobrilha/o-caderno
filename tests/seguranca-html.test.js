"use strict";

/*
 * Verificações estáticas de segurança do HTML/headers (sem dependências).
 * Garantem que a CSP continua restritiva em scripts e que não voltam scripts inline.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const raiz = path.join(__dirname, "..");
const ler = (nome) => fs.readFileSync(path.join(raiz, nome), "utf8");

for (const pagina of ["index.html", "admin.html"]) {
  test(`${pagina}: usa tema.js externo e CSP sem script inline`, () => {
    const html = ler(pagina);
    assert.match(html, /<script src="tema\.js\?v=[0-9a-f]+"><\/script>/);
    const scriptsInline = html.match(/<script(?![^>]*\bsrc=)[^>]*>/gi) || [];
    assert.deepEqual(scriptsInline, [], `${pagina}: há <script> inline`);
    const csp = (html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/) || [])[1];
    assert.ok(csp, `${pagina}: falta a meta CSP`);
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /script-src 'self'(;|$)/, `${pagina}: script-src deve ser só 'self'`);
    assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/);
    assert.match(csp, /connect-src 'self' https:\/\/\*\.supabase\.co/);
    assert.doesNotMatch(csp, /frame-ancestors/, `${pagina}: frame-ancestors não é suportado em meta`);
  });
}

test("_headers: CSP com frame-ancestors e sem unsafe-inline em scripts", () => {
  const headers = ler("_headers");
  assert.match(headers, /script-src 'self'/);
  assert.doesNotMatch(headers, /script-src[^;\n]*unsafe-inline/);
  assert.match(headers, /frame-ancestors 'none'/);
  assert.match(headers, /Strict-Transport-Security/i);
  assert.match(headers, /X-Content-Type-Options:\s*nosniff/i);
});

test("config.js só contém a chave pública (sem service_role/secret)", () => {
  const config = ler("config.js")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(config, /service_role/i);
  assert.doesNotMatch(config, /secret/i);
  assert.doesNotMatch(config, /sb_secret_/);
  assert.match(config, /supabaseAnonKey\s*:\s*"(sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)"/);
});

test("scripts de backup/restauro não imprimem segredos em logs evidentes", () => {
  for (const f of ["scripts/backup.ps1", "scripts/decifrar-backup.ps1", "scripts/verificar-backup.ps1"]) {
    const texto = ler(f);
    assert.doesNotMatch(texto, /Write-(?:Host|Log|Output)[^\n]*\$(?:Frase|FraseSecreta|senha|Senha|password|Password)\b/, `${f}: possível log de segredo`);
  }
});
