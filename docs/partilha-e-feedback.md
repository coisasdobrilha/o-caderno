# Partilha e feedback — primeira semana

Plano combinado: liquidar a edição n.º 13 (Newcastle – Manchester City, 26/12/2026), partilhar com 5–10 pessoas durante a semana e só depois avançar para contas e sincronização.

Link a partilhar: <https://coisasdobrilha.github.io/o-caderno/>

## Mensagem de partilha (curta)

> Abri **O Caderno** — um jornal pessoal de apostas, sem promessas e sem truques: palpites em prosa, uma edição por dia, e um Livro onde registas os teus talões e acompanhas a banca.
>
> Está em fase de arranque e quero a tua opinião antes de abrir a mais gente: https://coisasdobrilha.github.io/o-caderno/
>
> Só para maiores de 18. Nesta fase os talões ficam guardados apenas no teu navegador. Se testares, diz-me o que percebeste e o que te baralhou. Obrigado!

## Mensagem de partilha (explicativa, para quem perguntar)

> O Caderno não é uma casa de apostas nem um grupo de tips: é uma publicação de opinião. Cada palpite tem uma tese em prosa e uma odd de referência. Quem aposta regista o talão — a odd que apanhou, o valor — e o Livro calcula lucro, retorno e rendimento à medida que os palpites são liquidados. Não há registos, não há pagamentos e nada sai do teu navegador.

## Guião de feedback (5 perguntas)

1. Em 10 segundos: o que achas que é o site?
2. Percebeste a diferença entre o palpite e o talão? O que confundiu?
3. Conseguiste registar um talão sem ajuda? Quanto tempo demoraste?
4. O que te faria voltar amanhã? O que te faria fechar o site?
5. No telemóvel, algo partido, lento ou difícil de tocar?

Pergunta extra, se a conversa render: confiarias no conteúdo? Se não, o que faltava para confiares (contacto, regras, resultados visíveis, outra coisa)?

## Como registar o feedback

- Aponta as respostas em bruto (voz ou texto), sem filtrar por simpatia.
- No fim da ronda, junta os padrões: o que 2 ou mais pessoas disseram espontaneamente é prioridade.
- Só depois de corrigir o que for óbvio vale a pena abrir contas (Fase 3, Supabase).

## Liquidação das edições

- O estado do palpite 050 da edição n.º 13 já está registado no Supabase (ganha, com nota do resultado) e visível no site.
- A liquidação faz-se no `/admin`: assim que o evento começa, a secção **Por liquidar** (aba Edições, depois de aplicada a migração 14) permite escolher **Ganha**, **Perde**, **Anulada**, **Meia-ganha** ou **Meia-perde** num clique, com **Nota de estado** obrigatória; em **Editar / liquidar** também se muda o **Estado** e a **Nota de estado** e se guarda. O site e a cópia de emergência `data.js` (workflow diário) atualizam-se sem commit nem deploy manual.
- O fluxo `conteudo/` + `node scripts/gerar-data.js` fica apenas para testes offline e arquivo.
