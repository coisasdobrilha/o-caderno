"use strict";

/*
 * Servidor estatico minimo para os testes E2E.
 * Serve o repositorio tal como o GitHub Pages (sem build), em 127.0.0.1.
 */

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const raiz = path.resolve(__dirname, "..", "..");
const porta = Number(process.env.CADERNO_E2E_PORTA || 4173);
const anfitriao = "127.0.0.1";

const tipos = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".txt": "text/plain; charset=utf-8"
};

function responder(res, status, corpo, cabecalhos) {
  res.writeHead(status, Object.assign({
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  }, cabecalhos || {}));
  res.end(corpo);
}

const servidor = http.createServer(function (req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    responder(res, 405, "Metodo nao permitido");
    return;
  }
  let caminho;
  try {
    caminho = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch (e) {
    responder(res, 400, "Pedido invalido");
    return;
  }
  if (caminho === "/") caminho = "/index.html";
  const ficheiro = path.resolve(raiz, "." + caminho);
  if (ficheiro !== raiz && !ficheiro.startsWith(raiz + path.sep)) {
    responder(res, 403, "Proibido");
    return;
  }
  fs.stat(ficheiro, function (err, info) {
    if (err || !info.isFile()) {
      responder(res, 404, "Nao encontrado");
      return;
    }
    const tipo = tipos[path.extname(ficheiro).toLowerCase()] || "application/octet-stream";
    res.writeHead(200, {
      "Content-Type": tipo,
      "Content-Length": info.size,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(ficheiro).pipe(res);
  });
});

servidor.listen(porta, anfitriao, function () {
  process.stdout.write("O Caderno E2E em http://" + anfitriao + ":" + porta + "\n");
});

function fechar() {
  servidor.close(function () { process.exit(0); });
}
process.on("SIGINT", fechar);
process.on("SIGTERM", fechar);
