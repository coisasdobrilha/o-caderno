# Edições reais

Para criar uma edição nova, corre na raiz do projeto:

```bash
node scripts/nova-edicao.js
```

O script escolhe o próximo número de edição e os próximos IDs de palpite, copia o autor por omissão de `conteudo/config.json` e cria um ficheiro `AAAA-MM-DD.json` nesta pasta com `"rascunho": true`. Edita o ficheiro, apaga a linha `"rascunho": true` e corre `node scripts/gerar-data.js`.

## Autor da edição

Cada edição é assinada por um autor, no bloco `autor`:

```json
"autor": {
  "slug": "ana-silva",
  "nome": "Ana Silva",
  "bio": "Uma ou duas frases sobre quem escreve."
}
```

- Se o bloco `autor` não existir, o gerador usa o autor por omissão de `conteudo/config.json`.
- O `slug` é o endereço público (`index.html#/autor/ana-silva`): só minúsculas, números e hífens, 2 a 40 caracteres.
- O mesmo `slug` tem de ter sempre o mesmo `nome` e a mesma `bio` em todas as edições (o gerador recusa diferenças).
- O `nome` é a assinatura que aparece nas edições, no arquivo e no Livro.
- Para uma edição nova assinada por outro autor, copia o bloco `autor` de outra edição desse autor (ou cria um novo) e altera-o no ficheiro.

Também podes copiar `conteudo/modelo-edicao.json` para aqui e ajustar os números e o autor à mão — o gerador valida tudo antes de tocar no `data.js`.

As edições são ordenadas por `data` (mais recente primeiro); a mais recente é a "edição de hoje". Para esconder as edições demo, põe `"incluirDemos": false` em `conteudo/config.json` e volta a correr o gerador (as demos sem bloco `autor` usam o autor por omissão).
