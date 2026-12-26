# Edições reais

Para criar uma edição nova, corre na raiz do projeto:

```bash
node scripts/nova-edicao.js
```

O script escolhe o próximo número de edição e os próximos IDs de palpite, e cria um ficheiro `AAAA-MM-DD.json` nesta pasta com `"rascunho": true`. Edita o ficheiro, apaga a linha `"rascunho": true` e corre `node scripts/gerar-data.js`.

Também podes copiar `conteudo/modelo-edicao.json` para aqui e ajustar os números à mão — o gerador valida tudo antes de tocar no `data.js`.

As edições são ordenadas por `data` (mais recente primeiro); a mais recente é a "edição de hoje". Para esconder as edições demo, põe `"incluirDemos": false` em `conteudo/config.json` e volta a correr o gerador.
