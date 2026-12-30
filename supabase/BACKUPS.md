# Backups e restauro

A base de dados do O Caderno (Supabase) guarda o conteúdo editorial **e** os dados dos leitores. O plano gratuito da Supabase não tem backups automáticos, por isso o backup completo é feito por um script local, encriptado, guardado fora da Supabase e com um procedimento de restauro testado.

- Script de backup: [`scripts/backup.ps1`](../scripts/backup.ps1)
- Script para decifrar e extrair um backup: [`scripts/decifrar-backup.ps1`](../scripts/decifrar-backup.ps1)
- Verificação de saúde (atraso/erro): [`scripts/verificar-backup.ps1`](../scripts/verificar-backup.ps1)
- Custo: **0 €** (usa o `pg_dump`/`psql` do PostgreSQL, o `gpg` do Git para Windows e uma pasta sincronizada com o OneDrive).

## O que cada backup inclui

Cada execução cria um ficheiro `o-caderno-AAAAMMDD-HHMMSS.zip.gpg` com:

| Ficheiro | Conteúdo |
|---|---|
| `dados.sql` | Dados de **todas** as tabelas de `public` (edições, palpites, autores, `admin_emails`, definições, versões, auditoria, perfis e talões) + `auth.users` + `auth.identities` (contas de leitor). Inclui `SET session_replication_role = replica;` no início e `RESET ALL;` no fim, para o restauro não disparar gatilhos nem verificações de chaves estrangeiras durante a carga. |
| `schema-public.sql` | Esquema de `public` (tabelas, funções, políticas RLS, gatilhos, índices e permissões), sem `CREATE SCHEMA public` para poder ser aplicado a um schema `public` vazio. É cópia de referência/emergência: o restauro normal usa as migrações do Git, que também recriam o gatilho em `auth.users`. |
| `manifest.json` | Data/hora UTC, host e nome da base de dados, versão do servidor e do `pg_dump`, contagens de todas as tabelas, tamanho e SHA-256 de cada SQL. |

O arquivo ZIP é encriptado com **GPG simétrico AES-256** (com integridade OpenPGP) e uma frase-senha só tua.

> **Complemento editorial:** a **Plataforma → Conteúdo** exporta e importa um JSON com autores públicos, definições, edições (incluindo a lixeira) e palpites. É útil para copiar ou migrar conteúdo, mas **não substitui este backup completo**: o JSON exclui `admin_emails`, contas de leitor, `profiles`, `bets`, sessões, `edicoes_versoes` e auditoria.

**Não inclui** (de propósito):

- `auth.sessions` e `auth.refresh_tokens` — as sessões deixam de ser válidas num projeto novo; cada pessoa pede uma nova ligação mágica;
- definições do painel da Supabase — SMTP, Redirect URLs, templates de email, chaves `anon`/`service_role`, rate limits, etc. (estão documentadas abaixo e em [`README.md`](README.md));
- código e migrações — vivem no Git;
- a frase-senha do backup — guarda-a num gestor de palavras-passe, **fora** da pasta dos backups.

> **Dados pessoais:** os backups contêm emails, perfis e talões de leitores. O ficheiro `.zip.gpg` pode ser guardado na nuvem porque está encriptado; os ficheiros extraídos (`dados.sql`, etc.) são texto simples e não podem ir para o Git nem para pastas sincronizadas. Apaga-os depois do restauro/teste. A política de privacidade refere a conservação de cópias encriptadas até 30 dias após a eliminação de uma conta; mantém a retenção (`-Manter 30` diário) coerente com esse prazo.

## Frequência e cópias

- **Uma vez por dia**, através do Agendador de Tarefas do Windows.
- São mantidos os **30 backups mais recentes** (`-Manter 30`); os anteriores são apagados pelo próprio script.
- Por omissão o destino é `<OneDrive pessoal>\Backups\o-caderno` (o script prefere a pasta `OneDriveConsumer`; sem OneDrive pessoal usa o OneDrive disponível ou `<Perfil>\Backups\o-caderno`). Neste computador a tarefa agendada aponta para `C:\Users\Brilhante\OneDrive\Backups\o-caderno`. O script recusa gravar dentro do repositório.
- O ficheiro `backup.log` na pasta de destino registra cada execução (sem segredos).
- **Frase-senha:** guarda-a num **gestor de palavras-passe independente do PC** (por exemplo Bitwarden, KeePass com cópia offline, 1Password) e confirma que consegues recuperá-la noutro dispositivo. Sem ela nenhum backup abre. Se já a tens guardada em DPAPI neste PC e precisas de a passar para o telemóvel/gestor, corre `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\copiar-frase-backup.ps1` (copia-a para a área de transferência sem a mostrar; depois de colar, limpa com `-Limpar`).
- **Segunda cópia encriptada (fora do OneDrive):** copia periodicamente o `.zip.gpg` mais recente para um disco externo ou outro serviço (mantendo a mesma política: só o ficheiro encriptado, nunca a frase-senha ao lado). Exemplo (PowerShell, ajusta `E:\Backups\o-caderno`):

  ```powershell
  $origem = "$env:USERPROFILE\OneDrive\Backups\o-caderno"
  $destino = "E:\Backups\o-caderno"
  New-Item -ItemType Directory -Force -Path $destino | Out-Null
  $ultimo = Get-ChildItem -LiteralPath $origem -Filter 'o-caderno-*.zip.gpg' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  Copy-Item -LiteralPath $ultimo.FullName -Destination $destino -Force
  $hashA = (Get-FileHash -LiteralPath $ultimo.FullName -Algorithm SHA256).Hash
  $hashB = (Get-FileHash -LiteralPath (Join-Path $destino $ultimo.Name) -Algorithm SHA256).Hash
  if ($hashA -eq $hashB) { "Cópia OK: $($ultimo.Name)" } else { "ERRO: hash diferente" }
  ```

  Mantém no disco externo apenas os backups dos últimos 30 dias (ou os mesmos 30 ficheiros) para não contrariar o prazo de conservação divulgado. A verificação de saúde aceita `-SegundaCopia "E:\Backups\o-caderno"` para confirmar que a segunda cópia tem um ficheiro com menos de 8 dias.
- **Regra 3-2-1 recomendada:** tens o original na Supabase, uma cópia no OneDrive e uma segunda cópia fora do OneDrive (disco externo ou outro serviço). A cópia local extraída para restauro nunca fica nessas pastas.

## Preparação única

### 1. Ferramentas

- Windows PowerShell 5.1 (já incluído no Windows).
- Cliente PostgreSQL (`pg_dump.exe` e `psql.exe`) — nesta máquina está em `C:\Program Files\PostgreSQL\18\bin`. O script procura no `PATH` e em `C:\Program Files\PostgreSQL\<versão>\bin`; se necessário, indica `-PgBin "C:\Program Files\PostgreSQL\18\bin"`.
- GPG — incluído no Git para Windows (`C:\Program Files\Git\usr\bin\gpg.exe`) ou no Gpg4win. O script procura no `PATH` e nessa pasta; se necessário, indica `-Gpg "C:\Program Files\Git\usr\bin\gpg.exe"`.

### 2. Connection string da base de dados

1. Supabase Dashboard → **Connect** (ou **Database**) → escolhe **Session pooler** (funciona por IPv4) ou **Direct**.
2. Substitui a password pela palavra-passe da base de dados (podes repô-la em **Database → Settings** se não a souberes).
3. O formato é `postgresql://postgres.<project-ref>:<password>@aws-0-<região>.pooler.supabase.com:5432/postgres` (Session pooler) ou `postgresql://postgres:<password>@db.<project-ref>.supabase.co:5432/postgres` (Direct). Se a password tiver caracteres especiais, escreve-os codificados em URL (`%40` para `@`, etc.); o mais simples é usar uma password só com letras e números.
4. Usa a password da base de dados, **nunca** a chave `service_role`.

### 3. Guardar os segredos (encriptados com DPAPI)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\backup.ps1 -Configurar
```

- **Connection string:** no dashboard da Supabase, em **Connect → Session pooler** (ou Direct), substitui `[YOUR-PASSWORD]` pela password real da base e usa o botão **Copy**. Depois, no prompt do script, carrega apenas **Enter** — o script lê o URL da área de transferência (não aparece no ecrã; aceita também o formato `psql "postgresql://..."`).
- **Frase-senha:** escolhe uma frase com **pelo menos 16 caracteres ASCII** (sem acentos nem símbolos fora do teclado inglês, sem espaços no início/fim), copia-a para a área de transferência e carrega **Enter** (ou escreve-a e Enter, ficando visível). No pedido de repetição, volta a carregar Enter com a mesma frase na área de transferência. Guarda-a já no gestor de palavras-passe: sem ela não há restauro.
- Nos prompts seguintes, sempre que quiseres colar sem risco de a colagem ser truncada, copia o valor para a área de transferência e carrega **Enter sem escrever nada**.
- Os dois segredos ficam encriptados com DPAPI (âmbito do utilizador Windows atual) em `%USERPROFILE%\.caderno-backup\segredos.json`. Só o teu utilizador neste computador os consegue ler; noutro computador volta a correr `-Configurar` (a frase-senha continua a ser a mesma para abrir os backups).

Alternativa sem ficheiro DPAPI: variáveis de ambiente `CADERNO_DB_URL` e `CADERNO_BACKUP_PASSPHRASE`. Evita passar a password ou a frase-senha com `-LigacaoBD`/`-FraseSecreta` na linha de comandos (fica no histórico).

### 4. Primeiro backup e teste de leitura

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\backup.ps1
```

Deve aparecer uma linha `[INFO] Backup criado: ...` e uma pasta com `o-caderno-....zip.gpg` + `backup.log`. Depois confirma que o arquivo abre e tem as contagens certas:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\decifrar-backup.ps1 `
  -Ficheiro "<pasta-do-OneDrive>\Backups\o-caderno\o-caderno-AAAAMMDD-HHMMSS.zip.gpg" `
  -Destino "$env:USERPROFILE\restauro-teste"
```

O script pede a frase-senha: copia-a para a área de transferência e carrega **Enter** (ou escreve-a visível e Enter). Extrai `dados.sql`, `schema-public.sql` e `manifest.json` (mostra a data e o projeto) e avisa que os ficheiros têm dados pessoais. No fim, apaga a pasta `restauro-teste` com `Remove-Item -Recurse -Force`.

### 5. Agendar no Agendador de Tarefas (diariamente)

1. Abre **Agendador de Tarefas** (`Win+R` → `taskschd.msc`) → **Criar Tarefa Básica…**.
2. Nome: `O Caderno - backup diario`.
3. Disparador: **Diariamente**, às **02:00** (ou outra hora em que o computador costuma estar ligado).
4. Ação: **Iniciar um programa**:
   - Programa: `powershell.exe`
   - Argumentos: `-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "C:\opencode\Apostas\scripts\backup.ps1"` (ajusta o caminho do repositório)
   - Iniciar em: `C:\opencode\Apostas` (opcional)
5. Concluir e abrir **Propriedades** da tarefa:
   - **Geral:** escolhe **Executar apenas quando o utilizador tiver sessão iniciada** (é o modo compatível com os segredos DPAPI e com a sincronização do OneDrive). Não é preciso “Executar com privilégios mais elevados”.
   - **Condições:** desmarca “Iniciar a tarefa apenas se o computador estiver ligado à corrente” se usares portátil; podes deixar “Despertar o computador” desligado.
   - **Definições:** liga “Executar a tarefa o mais rapidamente possível após um início agendado falhado”; se quiseres, “Reiniciar a tarefa se falhar” a cada 10 minutos (3 vezes) e “Parar a tarefa se for executada há mais de 1 hora”.
   - Se a tarefa já existir, podes ativar essas opções por PowerShell (confirma os nomes com `Get-ScheduledTask`):

   ```powershell
   $s = New-ScheduledTaskSettingsSet -StartWhenAvailable -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 10) -ExecutionTimeLimit (New-TimeSpan -Hours 1)
   Set-ScheduledTask -TaskName "O Caderno - backup diario" -Settings $s
   ```

6. Clica com o botão direito na tarefa → **Executar** e confirma uma linha nova `Backup criado` em `...\Backups\o-caderno\backup.log`. A coluna **Último resultado da execução** deve ficar `0x0`.

Alternativa por linha de comandos (tarefa diária às 02:00, só com sessão iniciada):

```powershell
schtasks /Create /SC DAILY /ST 02:00 /TN "O Caderno - backup diario" /TR "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"C:\opencode\Apostas\scripts\backup.ps1\"" /F
```

### 6. Verificação de saúde do backup

O script `scripts/verificar-backup.ps1` falha (código de saída 1) se:

- não existir nenhum `o-caderno-AAAAMMDD-HHMMSS.zip.gpg` na pasta de destino;
- o backup mais recente tiver mais de **36 horas** (`-JanelaHoras 36`, ajustável);
- o backup mais recente estiver vazio;
- a tarefa `O Caderno - backup diario` não existir, tiver último resultado diferente de `0`, não tiver corrido nas últimas 36 horas ou tiver execuções falhadas em falta;
- for indicada `-SegundaCopia` e não houver lá uma cópia com menos de 8 dias (`-JanelaSegundaCopiaHoras 192`).

Corre à mão:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\verificar-backup.ps1
# com segunda cópia (opcional):
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\verificar-backup.ps1 -SegundaCopia "E:\Backups\o-caderno"
```

Em caso de sucesso termina com `Verificação de backup concluída sem problemas.` e código `0`. Para automatizar, cria uma segunda tarefa diária (por exemplo às 03:00) com `powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "C:\opencode\Apostas\scripts\verificar-backup.ps1" -SegundaCopia "E:\Backups\o-caderno"`, e consulta o **Último resultado da execução** dessa tarefa (ou corre o comando à mão quando o computador tiver estado desligado). Sem serviço de alertas externo, o indicador é o código de saída/resultado da tarefa e as linhas `[ERRO]`/`[OK]` do script; revê-o pelo menos uma vez por semana.

## Restauro completo num projeto Supabase novo

O restauro faz-se **sempre num projeto novo** (ou numa base local de ensaio), nunca por cima do projeto online. Um backup antigo pode não ter contas que foram apagadas depois — se restaurares um backup, as contas apagadas depois dessa data voltam a existir nesse projeto novo e devem ser apagadas outra vez se for caso disso.

1. **Decifra o backup** (na pasta de trabalho, fora do repositório e do OneDrive):

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\decifrar-backup.ps1 `
     -Ficheiro "<pasta-do-OneDrive>\Backups\o-caderno\o-caderno-AAAAMMDD-HHMMSS.zip.gpg" `
     -Destino "$env:USERPROFILE\restauro-teste"
   ```

2. **Cria um projeto Supabase novo** (plano Free; o Free permite 2 projetos ativos). Guarda a password da base de dados. **Não corras o `seed.sql`** e não cries utilizadores nem peças ligações mágicas nesse projeto antes do restauro (a tabela `auth.users` tem de estar vazia; se criaste algum utilizador de teste, apaga-o em **Authentication → Users**).

3. **Aplica as migrações 1 a 8 por ordem** no SQL Editor do projeto novo (ou com `psql`):
   - `supabase/migrations/20261226000001_esquema_inicial.sql`
   - `supabase/migrations/20261227000002_agendamento.sql`
   - `supabase/migrations/20261227000003_autores.sql`
   - `supabase/migrations/20261227000004_plataforma.sql`
   - `supabase/migrations/20261228000005_contas_leitor.sql`
   - `supabase/migrations/20261229000006_exportar_restaurar.sql`
   - `supabase/migrations/20261230000007_gravacao_atomica.sql`
   - `supabase/migrations/20261230000008_taloes_so_abertos.sql`

4. **Limpa as linhas de exemplo criadas pelas migrações** (autores, `admin_emails`, `papeis_capacidades` e `definicoes`), senão o `dados.sql` falha por chaves duplicadas. No SQL Editor:

   ```sql
   truncate table public.edicoes_versoes, public.auditoria, public.bets, public.profiles,
     public.tips, public.editions, public.autores, public.admin_emails,
     public.definicoes, public.papeis_capacidades restart identity cascade;
   ```

5. **Carrega os dados** com `psql` (o SQL Editor não corre `COPY ... FROM stdin` nem o `\restrict` do dump). Prepara as variáveis da ligação ao projeto novo e corre o `dados.sql` numa única transação:

   ```powershell
   $env:PGPASSWORD = "<password-da-base-do-projeto-novo>"
   & "C:\Program Files\PostgreSQL\18\bin\psql.exe" `
     -h "aws-0-<região>.pooler.supabase.com" -p 5432 -U "postgres.<project-ref>" -d postgres -w `
     --single-transaction -v ON_ERROR_STOP=1 `
     -f "<pasta-de-restauro>\dados.sql"
   Remove-Item Env:PGPASSWORD
   ```

   Usa o host/utilizador do **Session pooler** (`aws-0-...pooler.supabase.com` / `postgres.<ref>`) ou do **Direct** (`db.<ref>.supabase.co` / `postgres`). O `dados.sql` já traz `SET session_replication_role = replica;` e `RESET ALL;`, por isso as contas de leitor, perfis e talões entram sem disparar gatilhos e sem problemas de ordem das chaves estrangeiras. `--single-transaction` garante que qualquer erro não deixa o projeto meio carregado.

6. **Confirma as contagens** no SQL Editor do projeto novo e compara com `manifest.json` (o mesmo número em cada linha):

   ```sql
   select 'editions=' || count(*) from public.editions
   union all select 'tips=' || count(*) from public.tips
   union all select 'autores=' || count(*) from public.autores
   union all select 'admin_emails=' || count(*) from public.admin_emails
   union all select 'definicoes=' || count(*) from public.definicoes
   union all select 'edicoes_versoes=' || count(*) from public.edicoes_versoes
   union all select 'auditoria=' || count(*) from public.auditoria
   union all select 'profiles=' || count(*) from public.profiles
   union all select 'bets=' || count(*) from public.bets
   union all select 'auth.users=' || count(*) from auth.users
   union all select 'auth.identities=' || count(*) from auth.identities
   order by 1;
   ```

   Confirma também `select public.contas_ativas();`, `select public.plataforma_conteudo_ativa();` e `select public.plataforma_ativa();` (todos `true`).

7. **Configura o projeto novo** (o backup não leva estas definições):
   - **Authentication → URL Configuration:** Site URL `https://coisasdobrilha.github.io/o-caderno/` e Redirect URLs `https://coisasdobrilha.github.io/o-caderno/`, `https://coisasdobrilha.github.io/o-caderno/index.html` e `https://coisasdobrilha.github.io/o-caderno/admin.html` (mais endereços locais, se usares).
   - **Authentication → Providers → Email:** ativo e **Allow new users to sign up** ligado.
   - **Authentication → SMTP Settings:** o SMTP próprio, se já o usares (Brevo, Resend, etc.) e os templates de email, se os tiveres alterado.
   - **Project Settings → API:** copia o **Project URL** e a chave **anon/publishable** para `config.js`; corre `node scripts/gerar-data.js`; faz commit e push. As sessões antigas não são migradas: leitores e autores pedem uma nova ligação mágica.
   - Testa: site público (edições, definições), login de leitor (ligação mágica + Livro sincronizado com os talões restaurados), login de proprietário em `/admin.html` e **Plataforma** (incluindo **Conteúdo**).

8. **Limpeza e troca:**
   - Apaga a pasta `restauro-teste` (e qualquer ZIP decifrado): `Remove-Item -Recurse -Force "$env:USERPROFILE\restauro-teste"`.
   - Só depois de validares o projeto novo é que apagas ou colocas em pausa o antigo; se mudares de projeto, atualiza `config.js` e republica.
   - Se o projeto antigo continuar ativo, muda-lhe a password da base de dados e revoga as chaves antigas quando já não forem precisas.

## Restauro parcial só do conteúdo editorial (Plataforma → Conteúdo)

Se precisares apenas de recuperar autores públicos, definições, edições e palpites (por exemplo, para outro projeto), podes usar um ficheiro JSON exportado em **Plataforma → Conteúdo** em vez do backup completo. O ficheiro não leva contas de leitor, talões, `admin_emails`, versões nem auditoria.

1. Num projeto novo, aplica as migrações 1-8 por ordem e **não corras o `seed.sql`**.
2. Confirma que existe um proprietário ativo em `public.admin_emails` ligado a um autor (a migração 3 cria o proprietário inicial) e entra no `/admin`.
3. Abre **Plataforma → Conteúdo**, escolhe o JSON e importa em **Atualizar** (cria/atualiza o que está no ficheiro) ou **Substituir** (remove também o que não está no ficheiro; exige `SUBSTITUIR`).
4. Confere o resumo, as edições no site e a auditoria. Para recuperar contas de leitor, talões, `admin_emails` adicionais, versões e auditoria, usa o **restauro completo** acima.

## Teste de restauro periódico (recomendado: trimestral)

Um backup que nunca foi restaurado não é garantia. A cada trimestre (ou antes de uma alteração importante):

1. Decifra o backup mais recente com `scripts\decifrar-backup.ps1` e confirma o `manifest.json`.
2. Repete os passos 2–6 do restauro num **segundo projeto Supabase Free** (podes apagá-lo no fim) e testa o login de leitor e de admin.
3. Apaga o projeto de ensaio e a pasta de ficheiros extraídos.
4. Anota a data do último ensaio bem-sucedido na tabela abaixo e agenda o próximo (3 meses depois).

| Data do ensaio | Backup usado (ficheiro) | Resultado | Notas | Próximo ensaio |
| --- | --- | --- | --- | --- |
| _pendente_ | — | — | Primeiro ensaio num projeto Supabase novo ainda por fazer | — |

> **Ensaio local já feito (30/12/2026):** o backup `o-caderno-20261230-020023.zip.gpg` foi decifrado e restaurado num cluster PostgreSQL 18 temporário (bootstrap + colunas `auth` equivalentes às da Supabase + migrações 1-7 na altura; hoje o restauro aplica 1-8 + `truncate` + `dados.sql --single-transaction`). Contagens iguais às do manifesto, funções de capacidade `true`, `anon` sem acesso a `admin_emails` e leitor autenticado só com perfil/talões próprios. Não substitui o ensaio num projeto Supabase novo (passos 2–7 acima), que continua pendente por falta de sessão na Supabase.

## Resolução de problemas

- **`pg_dump: error: connection to server ... failed: FATAL: password authentication failed`** — a password ou o utilizador da connection string estão errados (ou a password foi mudada). Volta a correr `scripts\backup.ps1 -Configurar`.
- **Falha de ligação por IPv6 / timeout** — usa a connection string do **Session pooler** em vez da ligação Direct.
- **`pg_dump.exe não encontrado` / `psql.exe não encontrado`** — instala o cliente PostgreSQL ou indica `-PgBin "C:\Program Files\PostgreSQL\18\bin"`.
- **`GPG não encontrado`** — instala o Git para Windows ou o Gpg4win, ou indica `-Gpg "C:\Program Files\Git\usr\bin\gpg.exe"`.
- **`Não foi possível decifrar o backup`** — a frase-senha não confere (tem de ser exatamente a mesma, ASCII, sem espaços nas pontas) ou o ficheiro está danificado. Confirma também que o `gpg` usado é o mesmo que consegue ler o arquivo.
- **`Connection string inválida` logo após colar num prompt escondido** — em Windows PowerShell 5.1 a colagem em `Read-Host -AsSecureString` pode entregar só um caractere. Os scripts já foram ajustados: copia o valor para a área de transferência e carrega **Enter sem escrever** no prompt.
- **`A connection string ainda contém [YOUR-PASSWORD]`** — copiaste o URL antes de o substituir pela password real; edita o URL no bloco de notas, substitui o texto pela password e copia outra vez.
- **A tarefa agendada não criou backup** — abre o Agendador de Tarefas → histórico da tarefa e vê `backup.log`; corre `scripts\verificar-backup.ps1` para ver o motivo exato; confirma que a tarefa está definida para “só quando o utilizador tiver sessão iniciada”, que o portátil não estava suspenso (ou liga “Executar o mais rapidamente possível após um início falhado”) e que o OneDrive está a sincronizar.
- **`verificar-backup.ps1` acusa “não corre com sucesso há X horas”** — o PC esteve desligado/suspenso à hora da tarefa ou a tarefa falhou. Executa a tarefa manualmente no Agendador e corre novamente o script. Se o resultado da tarefa for diferente de 0, vê o histórico e o `backup.log`.
- **Ficou um `o-caderno-....zip.gpg.tmp`** — o script grava primeiro para `.tmp` e só renomeia para `.zip.gpg` no fim; um `.tmp` é um backup incompleto e pode ser apagado. A poda ignora-o.
- **`dados.sql` falha com `duplicate key`** — o projeto de destino não estava limpo (passo 4) ou já tinha utilizadores em `auth.users`. Cria um projeto novo e repete desde o passo 2; não carregues o `seed.sql` antes.
- **`dados.sql` falha com `must be owner` / `row_security`** — confirma que aplicaste as migrações com o utilizador `postgres` do projeto novo e que estás a usar o `psql` do PostgreSQL 18 (o mesmo major do `pg_dump`). O restauro normal não usa `schema-public.sql`; este ficheiro é só referência/emergência.
- **Muitos pedidos de ligação mágica / “Demasiados pedidos seguidos”** — o remetente de email por omissão da Supabase é limitado; configura SMTP próprio em **Authentication → SMTP Settings** (ver [`README.md`](README.md)).
