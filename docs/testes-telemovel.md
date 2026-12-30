# Testes em telemóvel — guião rápido (H0.7)

Para fazer uma vez num **iPhone (Safari)** e uma vez num **Android (Chrome)**, em rede móvel e/ou Wi-Fi. Os viewports 390×844 e 412×915 já estão cobertos por testes automáticos (`tests/e2e/mobile.spec.js`); este guião serve para confirmar telemóveis reais (toque, teclado, foco, diálogos, desempenho).

Endereço: <https://coisasdobrilha.github.io/o-caderno/>

## Percurso de leitor (obrigatório nos dois)

- [ ] Abrir a edição de hoje: manchete, palpite, odd e aviso +18 legíveis; sem scroll horizontal.
- [ ] **Registar no talão**: abrir o diálogo, escrever o valor com o teclado do telemóvel, confirmar e ver o resumo.
- [ ] Abrir o **Livro**: talão listado, total e banca corretos; remover o talão funciona.
- [ ] **Exportar** o Livro (descarrega `o-caderno-livro.json`) e confirmar que o ficheiro abre.
- [ ] **Arquivo** e **Autores**: navegar por edições antigas e por `#/autor/:slug`.
- [ ] **A minha conta**: pedir ligação mágica com um email acessível no telemóvel; abrir o link no mesmo browser; confirmar sessão e Livro sincronizado.
- [ ] Com a conta: registar um talão e removê-lo; migrar/recusar talões locais sem duplicar; **Sair**.
- [ ] Páginas legais: `#/privacidade`, `#/termos`, `#/jogo-responsavel`, `#/expediente` — legíveis e sem overflow.
- [ ] Testar com o modo escuro do sistema ligado (se aplicável) e confirmar contraste.

## Percurso de proprietário no `/admin` (opcional; editor assumido em desktop se não for testado)

- [ ] Abrir `/admin.html`, pedir ligação mágica e entrar.
- [ ] Criar rascunho, editar manchete/palpite e usar **Pré-visualizar como leitor** (fechar o diálogo).
- [ ] Tentar sair com alterações por guardar e confirmar o aviso.
- [ ] Guardar e publicar uma edição de teste; confirmar no site público e depois removê-la/limpar.

## O que registar

Anotar no fim de cada dispositivo: modelo, browser/versão, rede (Wi-Fi/4G), resultado por percurso e qualquer problema (toque, overflow, teclado a tapar campo, foco, diálogo, lentidão). Corrigir bloqueadores e repetir.

| Data | Dispositivo | Browser | Percursos OK | Problemas / correções | Resultado |
| --- | --- | --- | --- | --- | --- |
| _pendente_ | iPhone | Safari | — | — | — |
| _pendente_ | Android | Chrome | — | — | — |
