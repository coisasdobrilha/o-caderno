/* Aplica o tema guardado antes de pintar a página (evita o flash claro/escuro). */
try {
  if (window.localStorage.getItem("caderno.v1.tema") === "escuro") {
    document.documentElement.dataset.tema = "escuro";
  }
} catch (e) {}
