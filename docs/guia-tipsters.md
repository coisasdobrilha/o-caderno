# Guia rápido para tipsters — O Caderno

Objetivo: publicar uma edição de teste em menos de 15 minutos, sem ajuda.

## 1. Entrar no `/admin` (2 min)

1. Abre `admin.html` (o endereço do site + `/admin.html`).
2. Escreve o **email que o proprietário registou** para ti e clica em **Enviar link de entrada**.
3. Abre o email e clica na ligação mágica **neste dispositivo**. A página fica com a sessão iniciada.
4. Confirma no topo que o teu nome e papel (**Tipster**) aparecem certos.

Não há password. Se o link não chegar em 2 minutos, confirma o spam e pede outro. Se o email não estiver registado, pede ao proprietário para te adicionar em **Autores**.

A sessão do `/admin` é independente da conta de leitor do site: podes estar com as duas abertas no mesmo navegador e **Sair** numa não termina a outra. Em **A minha conta** (no site) há o link discreto **Abrir administração**.

## 2. Criar um rascunho (3 min)

1. Clica em **Nova edição**. O número da edição e o ID do primeiro palpite são atribuídos automaticamente.
2. Preenche **Manchete**, **Intro** e, se quiseres, a **Nota da edição**. Estes textos apresentam a edição toda, não um palpite isolado. Assim que houver pelo menos um palpite com evento ou seleção, o botão **Sugerir manchete e intro** mostra uma proposta para a edição inteira, baseada em todos os palpites atuais e sem números nem odds, para aplicares à manchete e/ou à intro quando quiseres. Com um só evento a proposta aponta para esse evento; com vários eventos a manchete é temática e a intro só nomeia um destaque se ele for único (só há um **Destaque na edição** por escolha: ao marcar um, os outros desmarcam-se). Se a edição mudar — palpite adicionado/removido ou evento, seleção, mercado ou destaque alterado — aparece um aviso discreto com **Sugerir agora** e **Dispensar**, sem substituir o texto guardado. A **Tese** tem um botão **Sugerir estrutura** (com checklist: forma recente, confronto direto, ausências/lesões, motivação e valor da odd face ao risco) que preenche um esqueleto com os dados do palpite, para completares com a tua análise.
3. No bloco **Evento**, escolhe os campos partilhados por todos os palpites desse jogo:
   - **Modalidade** (apenas Futebol, NBA, Hóquei no gelo ou Ténis) — as listas de **Competição** e **Mercado** ajustam-se à modalidade escolhida; se precisares de uma competição ou mercado fora da lista, escolhe **Outro (escrever)…** (o mercado escrito fica registado automaticamente no catálogo). Se a competição ou o mercado mudar de nome em **Plataforma**, os palpites antigos mantêm o nome da data da publicação;
   - **Competição** e **Evento** (nas modalidades de confronto usa `Equipa A – Equipa B`; o editor aceita `-`, `–`, `vs`/`v` e normaliza para `–`);
   - **Início do evento** (data e hora de Lisboa) — obrigatório em palpites novos. A partir dessa hora o registo e a edição de talões ficam fechados no site e no Livro; em edições antigas sem esta hora mantém-se a regra pelo dia da edição.
4. Em cada palpite desse evento, preenche:
   - **Unidades** (ex.: `1`), **Odd de referência** (ex.: `1.85`), **Mercado** e **Seleção** (ao escolher o mercado, a caixa sugere as possibilidades desse mercado; podes sempre escrever outro valor);
   - **Risco**, **Hora da odd**, **Estado** (normalmente **Em aberto**), **Tese** (porque é que o palpite faz sentido) e **Nota de estado** se aplicável.
5. Usa **Adicionar palpite neste evento** para juntar outro mercado ao mesmo jogo sem repetir o evento, ou **Adicionar novo evento** para um jogo diferente. Se o palpite novo for muito parecido com um existente (mudando só o mercado e a seleção), usa **Duplicar** no cabeçalho desse palpite: cria outro palpite no mesmo evento com ID novo, copiando unidades, mercado, seleção, odd, risco, hora da odd e tese, mas com estado **pendente**, nota de estado vazia e **Destaque na edição** desmarcado (revê a tese e ajusta o que for preciso). Se repetires o mesmo mercado e seleção no mesmo evento, aparece um aviso, mas podes guardar. **Remover** apaga o palpite; se for o último desse evento, o evento também sai do formulário. Os palpites aparecem em **acordeão**: só um fica aberto de cada vez, mostrando no cabeçalho um resumo (destaque, seleção, mercado, odd e estado); clica em **Editar** para abrir outro. Ao adicionar ou duplicar, o palpite novo abre automaticamente; se ao guardar houver erros, abre o primeiro palpite inválido.
6. Clica em **Guardar rascunho**. Confirmas no painel que a edição aparece com a etiqueta **Rascunho**.

Um rascunho só é visível no `/admin`. O site público não o mostra.

## 3. Pré-visualizar como leitor (2 min)

No editor, clica em **Pré-visualizar como leitor**. Vês a edição com o aspeto do site público, incluindo o que ainda não guardaste: os palpites do mesmo evento aparecem agrupados debaixo do mesmo cabeçalho de evento, cada um com o seu cartão e botão de registo no talão. Se a edição tiver várias modalidades, os palpites ficam em secções por modalidade com uma barra de filtro no topo (**Todas** por omissão); na pré-visualização o filtro é temporário e não altera o endereço. Nada é publicado nem guardado por este passo. Fecha a pré-visualização e corrige o que for preciso.

## 4. Agendar ou publicar (3 min)

- **Publicar agora:** deixa **Publicar em** vazio e clica em **Publicar edição**. A edição aparece de imediato no site e no arquivo.
- **Agendar:** preenche **Publicar em** com uma data/hora futura. O botão muda para **Agendar para…**; ao clicar, a edição fica **Agendada** e aparece sozinha à hora marcada (hora de Lisboa).
- Podes voltar ao painel e abrir a edição para corrigir texto, odd ou estado antes ou depois de publicada. Se a edição estiver publicada, usa **Guardar alterações (site atualiza já)**.
- **Despublicar** retira a edição do site sem a apagar; fica disponível no `/admin`.

Se algo falhar (por exemplo, outra pessoa alterou a edição entretanto), aparece uma mensagem de erro em vermelho e **as tuas alterações ficam no formulário**. Lê a mensagem, copia o que precisares e tenta outra vez.

## 5. Liquidar palpites (2 min)

**Liquidação rápida (depois de o evento começar):** na aba **Edições** aparece a secção **Por liquidar** com os teus palpites ainda pendentes cujo evento já começou (o proprietário vê também os dos outros autores e pode filtrar por autor). Escreve a **Nota de estado** (obrigatória — os botões só ficam ativos depois de escreveres) e clica em **Ganha**, **Perde**, **Anulada**, **Meia-ganha** ou **Meia-perde**: o palpite fica liquidado de imediato, com versão anterior e auditoria guardadas, e a lista atualiza-se. Se algo falhar, a nota que escreveste mantém-se para tentares outra vez.

**Edição completa / correção:**

1. Abre a edição e o palpite em **Editar / liquidar**.
2. Muda **Estado** para **Ganha**, **Perde**, **Anulada**, **Meia-ganha** ou **Meia-perde**.
3. Escreve a **Nota de estado** (ex.: `Resultado final: 2–1. Palpite ganho.`).
4. Guarda. O resultado aparece no site e é usado no Livro dos leitores.

## 6. Antes de sair

- Confirma o estado no painel (**Rascunho**, **Agendada** ou **Publicada**).
- Se vires **Tens alterações por guardar**, guarda ou confirma que queres sair sem guardar.
- Clica em **Sair** se estiveres num computador partilhado.

## Ajuda e regras

- Guia de utilização: este ficheiro (`docs/guia-tipsters.md`).
- Dúvidas ou problemas: `ocadernodeapostas@gmail.com`.
- Só publicas nas **tuas** edições; não tens acesso a **Autores**, **Plataforma** nem a dados de leitores.
- Nunca partilhes a ligação mágica nem a sessão do `/admin`.
- Conteúdo +18: sem promessas de lucro e com linguagem responsável. O Caderno não recebe apostas nem garante resultados.

## Teste de 15 minutos

- [ ] Entre no `/admin` com o meu email.
- [ ] Criei um rascunho com manchete, intro e pelo menos um palpite completo (com modalidade, competição, mercado e início do evento preenchidos).
- [ ] Adicionei um segundo palpite ao mesmo evento com **Adicionar palpite neste evento** (sem repetir o evento).
- [ ] Guardei o rascunho e vi-o no painel.
- [ ] Pré-visualizei como leitor.
- [ ] Confirmei na pré-visualização que os palpites do mesmo evento aparecem agrupados debaixo do mesmo cabeçalho.
- [ ] Publiquei a edição de teste e vi-a no site público (ou agendei para daqui a 5 minutos e confirmei à hora).
- [ ] Liquidei o palpite como **Ganha** ou **Anulada** com nota de estado (pela secção **Por liquidar** depois de o evento começar, ou em **Editar / liquidar**).
