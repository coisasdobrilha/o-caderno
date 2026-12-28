#requires -Version 5.1
<#
.SYNOPSIS
  Cria um backup completo e encriptado da base de dados do O Caderno (Supabase).

.DESCRIPTION
  Faz o dump do esquema de public, dos dados de public e das contas de leitor
  (auth.users e auth.identities), junta um manifesto com contagens e checksums,
  comprime em ZIP e encripta com GPG (AES-256) para um ficheiro .zip.gpg.

  O ficheiro final é guardado fora do repositório (por omissão na pasta do
  OneDrive, em Backups\o-caderno) e os backups antigos são podados.

  Guia completo (configuração, Task Scheduler e restauro): supabase/BACKUPS.md

.PARAMETER Destino
  Pasta onde guardar os backups. Por omissão: <OneDrive>\Backups\o-caderno ou,
  sem OneDrive, <Perfil>\Backups\o-caderno. Não pode estar dentro do repositório.

.PARAMETER Manter
  Quantos backups recentes manter (por omissão 30). Os mais antigos são apagados.

.PARAMETER LigacaoBD
  Connection string PostgreSQL do Supabase (recomendado usar -Configurar ou a
  variável de ambiente CADERNO_DB_URL; evita deixar a password no histórico).

.PARAMETER FraseSecreta
  Frase-senha do backup. Recomendado usar -Configurar ou a variável de ambiente
  CADERNO_BACKUP_PASSPHRASE.

.PARAMETER Gpg
  Caminho para gpg.exe (por omissão procura no PATH e na instalação do Git/GnuPG).

.PARAMETER PgBin
  Pasta bin do PostgreSQL (por omissão procura pg_dump.exe/psql.exe no PATH e em
  C:\Program Files\PostgreSQL\<versão>\bin).

.PARAMETER Configurar
  Pede a connection string e a frase-senha e guarda-as encriptadas com DPAPI
  (apenas para este utilizador do Windows) em %USERPROFILE%\.caderno-backup\segredos.json.

.PARAMETER NaoInterativo
  Falha em vez de pedir dados no terminal (útil em tarefas agendadas).

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\backup.ps1 -Configurar

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\backup.ps1
#>
[CmdletBinding()]
param(
  [string]$Destino,
  [ValidateRange(1, 3650)]
  [int]$Manter = 30,
  [string]$LigacaoBD,
  [string]$FraseSecreta,
  [string]$Gpg,
  [string]$PgBin,
  [switch]$Configurar,
  [switch]$NaoInterativo
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security

$script:LogPath = $null

function Write-Log {
  param(
    [string]$Mensagem,
    [string]$Nivel = 'INFO'
  )
  $linha = '{0} [{1}] {2}' -f (Get-Date).ToString('yyyy-MM-dd HH:mm:ss'), $Nivel, $Mensagem
  Write-Host $linha
  if ($script:LogPath) {
    try {
      [IO.File]::AppendAllText($script:LogPath, $linha + "`r`n", (New-Object System.Text.UTF8Encoding($false)))
    } catch {
      # Um erro a escrever o log nunca deve esconder o resultado do backup.
    }
  }
}

function Get-FicheiroSegredos {
  $perfil = $env:USERPROFILE
  if (-not $perfil) { $perfil = [Environment]::GetFolderPath('UserProfile') }
  return (Join-Path (Join-Path $perfil '.caderno-backup') 'segredos.json')
}

function Protect-Texto {
  param([string]$Texto)
  $seguro = ConvertTo-SecureString -String $Texto -AsPlainText -Force
  return (ConvertFrom-SecureString -SecureString $seguro)
}

function Unprotect-Texto {
  param([string]$Cifrado)
  try {
    $seguro = ConvertTo-SecureString -String $Cifrado
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($seguro)
    try {
      return [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
    } finally {
      [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
  } catch {
    throw 'Não foi possível decifrar os segredos guardados (pertencem a outro utilizador ou computador). Corre de novo com -Configurar.'
  }
}

function Read-SegredosGuardados {
  $caminho = Get-FicheiroSegredos
  if (-not (Test-Path -LiteralPath $caminho)) { return $null }
  try {
    $dados = Get-Content -LiteralPath $caminho -Raw -Encoding UTF8 | ConvertFrom-Json
  } catch {
    throw "O ficheiro de segredos está corrompido: $caminho"
  }
  $resultado = @{}
  if ($dados.ligacao_bd) { $resultado.LigacaoBD = Unprotect-Texto ([string]$dados.ligacao_bd) }
  if ($dados.frase_secreta) { $resultado.FraseSecreta = Unprotect-Texto ([string]$dados.frase_secreta) }
  return $resultado
}

function Save-SegredosGuardados {
  param(
    [string]$Url,
    [string]$Frase
  )
  $caminho = Get-FicheiroSegredos
  $pasta = Split-Path $caminho -Parent
  New-Item -ItemType Directory -Force -Path $pasta | Out-Null
  $conteudo = [ordered]@{
    ligacao_bd = Protect-Texto $Url
    frase_secreta = Protect-Texto $Frase
  } | ConvertTo-Json
  [IO.File]::WriteAllText($caminho, $conteudo, (New-Object System.Text.UTF8Encoding($false)))
}

function Read-Segredo {
  param([string]$Mensagem)
  Write-Host '  Copia o valor para a área de transferência e carrega Enter (ou escreve-o visível e Enter).'
  $linha = Read-Host -Prompt $Mensagem
  if ($linha) { return $linha }
  try {
    $clip = Get-Clipboard -Raw -ErrorAction Stop
  } catch {
    throw 'Não foi possível ler a área de transferência.'
  }
  if (-not $clip -or -not $clip.Trim()) {
    throw 'A área de transferência está vazia. Copia o valor e corre outra vez.'
  }
  return $clip.Trim()
}

function Assert-FraseSecreta {
  param([string]$Frase)
  if (-not $Frase -or $Frase.Length -lt 16) {
    throw 'A frase-senha do backup tem de ter pelo menos 16 caracteres.'
  }
  if ($Frase -notmatch '^[\x20-\x7E]+$') {
    throw 'A frase-senha do backup só pode usar caracteres ASCII (sem acentos); usa uma frase longa ou uma palavra-passe gerada.'
  }
  if ($Frase -cne $Frase.Trim()) {
    throw 'A frase-senha do backup não pode começar nem acabar com espaços.'
  }
}

function Read-NovaFraseSecreta {
  Write-Host 'Frase-senha do backup: mínimo 16 caracteres ASCII (sem acentos), sem espaços no início/fim.'
  Write-Host 'Copia agora a frase-senha para a área de transferência (não a connection string).'
  $p1 = $null
  while (-not $p1) {
    $valor = Read-Segredo 'Frase-senha do backup'
    if ($valor -match '^psql\s|postgres(?:ql)?://') {
      Write-Host 'Isso parece a connection string, não a frase-senha. Copia a frase-senha para a área de transferência e tenta outra vez.'
      continue
    }
    $p1 = $valor
  }
  Assert-FraseSecreta $p1
  $p2 = Read-Segredo 'Repete a frase-senha do backup'
  if ($p1 -ne $p2) { throw 'As frases-senha não coincidem.' }
  return $p1
}

function Clean-LigacaoBD {
  param([string]$Url)
  $Url = $Url.Trim()
  $Url = $Url -replace '(?s)^psql\s+', ''
  if ($Url.Length -ge 2) {
    $primeiro = $Url.Substring(0, 1)
    $ultimo = $Url.Substring($Url.Length - 1, 1)
    if (($primeiro -eq '"' -and $ultimo -eq '"') -or ($primeiro -eq "'" -and $ultimo -eq "'")) {
      $Url = $Url.Substring(1, $Url.Length - 2).Trim()
    }
  }
  if ($Url -match 'YOUR-PASSWORD|\[YOUR-PASSWORD\]') {
    throw 'A connection string ainda contém [YOUR-PASSWORD]. Substitui-o pela palavra-passe real da base de dados antes de copiar.'
  }
  return $Url
}

function ConvertFrom-LigacaoBD {
  param([string]$Url)
  $Url = Clean-LigacaoBD $Url
  $padrao = '^(?<scheme>postgres(?:ql)?)://(?<userinfo>[^@\s]+)@(?<host>[^:/\s?#]+)(?::(?<port>\d+))?/(?<db>[^?\s#]*)(?:\?(?<query>\S*))?$'
  $m = [regex]::Match($Url, $padrao)
  if (-not $m.Success) {
    throw 'Connection string inválida. Usa o formato postgresql://utilizador:password@servidor:5432/postgres (com a password codificada se tiver caracteres especiais).'
  }
  $userinfo = $m.Groups['userinfo'].Value
  $doisPontos = $userinfo.IndexOf(':')
  if ($doisPontos -lt 1) {
    throw 'A connection string tem de incluir utilizador e palavra-passe.'
  }
  $utilizador = [Uri]::UnescapeDataString($userinfo.Substring(0, $doisPontos))
  $password = [Uri]::UnescapeDataString($userinfo.Substring($doisPontos + 1))
  if (-not $utilizador -or -not $password) {
    throw 'A connection string tem de incluir utilizador e palavra-passe.'
  }
  $porta = 5432
  if ($m.Groups['port'].Success) { $porta = [int]$m.Groups['port'].Value }
  $baseDados = $m.Groups['db'].Value
  if (-not $baseDados) { $baseDados = 'postgres' }
  $sslMode = 'require'
  if ($m.Groups['query'].Success -and $m.Groups['query'].Value) {
    foreach ($par in ($m.Groups['query'].Value -split '&')) {
      if ($par -match '^sslmode=([^&]+)$') {
        $sslMode = [Uri]::UnescapeDataString($Matches[1])
      }
    }
  }
  return @{
    Host = $m.Groups['host'].Value
    Port = $porta
    User = $utilizador
    Password = $password
    Database = $baseDados
    SslMode = $sslMode
  }
}

function Set-PgAmbiente {
  param([hashtable]$Config)
  $env:PGHOST = $Config.Host
  $env:PGPORT = [string]$Config.Port
  $env:PGUSER = $Config.User
  $env:PGPASSWORD = $Config.Password
  $env:PGDATABASE = $Config.Database
  $env:PGSSLMODE = $Config.SslMode
  $env:PGCONNECT_TIMEOUT = '20'
  $env:PGAPPNAME = 'o-caderno-backup'
}

function Find-Gpg {
  param([string]$Caminho)
  if ($Caminho) {
    if (-not (Test-Path -LiteralPath $Caminho)) { throw "GPG não encontrado em: $Caminho" }
    return (Resolve-Path -LiteralPath $Caminho).Path
  }
  $cmd = Get-Command 'gpg' -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($cmd) { return $cmd.Source }
  $candidatos = @()
  if ($env:ProgramFiles) {
    $candidatos += (Join-Path $env:ProgramFiles 'Git\usr\bin\gpg.exe')
    $candidatos += (Join-Path $env:ProgramFiles 'GnuPG\bin\gpg.exe')
  }
  if (${env:ProgramFiles(x86)}) {
    $candidatos += (Join-Path ${env:ProgramFiles(x86)} 'Git\usr\bin\gpg.exe')
    $candidatos += (Join-Path ${env:ProgramFiles(x86)} 'GnuPG\bin\gpg.exe')
  }
  if ($env:LOCALAPPDATA) {
    $candidatos += (Join-Path $env:LOCALAPPDATA 'Programs\Git\usr\bin\gpg.exe')
  }
  foreach ($c in $candidatos) {
    if ($c -and (Test-Path -LiteralPath $c)) { return $c }
  }
  throw 'GPG não encontrado. Instala o Git para Windows (inclui gpg) ou o Gpg4win, ou indica o caminho com -Gpg.'
}

function Find-FerramentasPg {
  param([string]$PastaBin)
  $pgDump = $null
  $psql = $null
  if ($PastaBin) {
    $pgDump = Join-Path $PastaBin 'pg_dump.exe'
    $psql = Join-Path $PastaBin 'psql.exe'
    if (-not (Test-Path -LiteralPath $pgDump)) { throw "pg_dump.exe não encontrado em: $PastaBin" }
    if (-not (Test-Path -LiteralPath $psql)) { throw "psql.exe não encontrado em: $PastaBin" }
  } else {
    $cmdDump = Get-Command 'pg_dump' -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cmdDump) {
      $pgDump = $cmdDump.Source
      $pasta = Split-Path $pgDump -Parent
      $candidatoPsql = Join-Path $pasta 'psql.exe'
      if (Test-Path -LiteralPath $candidatoPsql) { $psql = $candidatoPsql }
    }
    if (-not $pgDump -and $env:ProgramFiles) {
      $candidatos = @(Get-ChildItem -Path (Join-Path $env:ProgramFiles 'PostgreSQL\*\bin\pg_dump.exe') -ErrorAction SilentlyContinue)
      $melhor = $null
      $melhorVersao = [version]'0.0'
      foreach ($f in $candidatos) {
        $nomeVersao = $f.Directory.Parent.Name
        $v = $null
        if ([version]::TryParse($nomeVersao, [ref]$v) -and $v -gt $melhorVersao) {
          $melhorVersao = $v
          $melhor = $f.FullName
        }
      }
      if ($melhor) { $pgDump = $melhor }
    }
    if ($pgDump -and -not $psql) {
      $pasta = Split-Path $pgDump -Parent
      $candidatoPsql = Join-Path $pasta 'psql.exe'
      if (Test-Path -LiteralPath $candidatoPsql) { $psql = $candidatoPsql }
    }
    if ($pgDump -and -not $psql) {
      $cmdPsql = Get-Command 'psql' -ErrorAction SilentlyContinue | Select-Object -First 1
      if ($cmdPsql) { $psql = $cmdPsql.Source }
    }
  }
  if (-not $pgDump) {
    throw 'pg_dump.exe não encontrado. Instala as ferramentas cliente do PostgreSQL (ou passa -PgBin "C:\Program Files\PostgreSQL\18\bin").'
  }
  if (-not $psql) {
    throw 'psql.exe não encontrado. Instala as ferramentas cliente do PostgreSQL (ou passa -PgBin).'
  }
  return @{ PgDump = $pgDump; Psql = $psql }
}

function Write-Utf8SemBom {
  param(
    [string]$Caminho,
    [string]$Texto
  )
  [IO.File]::WriteAllText($Caminho, $Texto, (New-Object System.Text.UTF8Encoding($false)))
}

# ---------------------------------------------------------------------------
# Modo de configuração: guardar segredos (DPAPI) e sair
# ---------------------------------------------------------------------------
if ($Configurar) {
  if ($NaoInterativo) {
    throw '-Configurar precisa de interação; não pode ser usado com -NaoInterativo.'
  }
  Write-Host 'Configuração dos segredos do backup (O Caderno)'
  Write-Host 'Obtém a connection string em Supabase → Connect → Session pooler (ou Direct) e copia-a'
  Write-Host 'para a área de transferência (botão Copy, já com a password real em vez de [YOUR-PASSWORD]).'
  $urlConfig = Read-Segredo 'Connection string PostgreSQL (Enter sem escrever = usar a área de transferência)'
  if (-not $urlConfig -or -not $urlConfig.Trim()) { throw 'A connection string não pode ficar vazia.' }
  $urlConfig = Clean-LigacaoBD $urlConfig
  [void](ConvertFrom-LigacaoBD $urlConfig)
  $fraseConfig = Read-NovaFraseSecreta
  Save-SegredosGuardados -Url $urlConfig -Frase $fraseConfig
  Write-Host ''
  Write-Host ('Segredos guardados (encriptados com DPAPI, apenas para este utilizador) em: ' + (Get-FicheiroSegredos))
  Write-Host 'Guarda a frase-senha num gestor de palavras-passe. Sem ela não é possível restaurar os backups.'
  Write-Host 'A seguir, testa: powershell -NoProfile -ExecutionPolicy Bypass -File scripts\backup.ps1'
  exit 0
}

# ---------------------------------------------------------------------------
# Resolver segredos: parâmetros > variáveis de ambiente > ficheiro DPAPI > prompt
# ---------------------------------------------------------------------------
$url = $null
$frase = $null
if ($LigacaoBD) { $url = $LigacaoBD }
elseif ($env:CADERNO_DB_URL) { $url = $env:CADERNO_DB_URL }
if ($FraseSecreta) { $frase = $FraseSecreta }
elseif ($env:CADERNO_BACKUP_PASSPHRASE) { $frase = $env:CADERNO_BACKUP_PASSPHRASE }

if (-not $url -or -not $frase) {
  $guardados = Read-SegredosGuardados
  if ($guardados) {
    if (-not $url -and $guardados.ContainsKey('LigacaoBD')) { $url = $guardados.LigacaoBD }
    if (-not $frase -and $guardados.ContainsKey('FraseSecreta')) { $frase = $guardados.FraseSecreta }
  }
}

if (-not $url) {
  if ($NaoInterativo) {
    throw 'Falta a connection string. Corre uma vez com -Configurar ou define CADERNO_DB_URL.'
  }
  $url = Read-Segredo 'Connection string PostgreSQL do Supabase (Enter sem escrever = usar a área de transferência)'
}
if (-not $url -or -not $url.Trim()) { throw 'A connection string não pode ficar vazia.' }
$url = $url.Trim()

if (-not $frase) {
  if ($NaoInterativo) {
    throw 'Falta a frase-senha do backup. Corre uma vez com -Configurar ou define CADERNO_BACKUP_PASSPHRASE.'
  }
  $frase = Read-NovaFraseSecreta
}
Assert-FraseSecreta $frase

$bd = ConvertFrom-LigacaoBD $url

# ---------------------------------------------------------------------------
# Pasta de destino e log
# ---------------------------------------------------------------------------
if (-not $Destino) {
  $base = $env:OneDrive
  if (-not $base -or -not (Test-Path -LiteralPath $base)) {
    if ($env:OneDriveConsumer -and (Test-Path -LiteralPath $env:OneDriveConsumer)) {
      $base = $env:OneDriveConsumer
    } elseif ($env:OneDriveCommercial -and (Test-Path -LiteralPath $env:OneDriveCommercial)) {
      $base = $env:OneDriveCommercial
    } else {
      $base = $env:USERPROFILE
      if (-not $base) { $base = [Environment]::GetFolderPath('UserProfile') }
    }
  }
  $Destino = Join-Path (Join-Path $base 'Backups') 'o-caderno'
}
$Destino = [IO.Path]::GetFullPath($Destino)
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$repoPrefixo = $repo.TrimEnd('\', '/') + [IO.Path]::DirectorySeparatorChar
if ($Destino.Equals($repo, [StringComparison]::OrdinalIgnoreCase) -or $Destino.StartsWith($repoPrefixo, [StringComparison]::OrdinalIgnoreCase)) {
  throw "A pasta de backups não pode estar dentro do repositório: $Destino"
}

$tempDir = $null
try {
  New-Item -ItemType Directory -Force -Path $Destino | Out-Null
  $script:LogPath = Join-Path $Destino 'backup.log'

  $gpgPath = Find-Gpg $Gpg
  $pg = Find-FerramentasPg $PgBin
  Set-PgAmbiente $bd

  $tempDir = Join-Path ([IO.Path]::GetTempPath()) ('o-caderno-backup-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Force -Path $tempDir | Out-Null

  $schemaFile = Join-Path $tempDir 'schema-public.sql'
  $publicDataFile = Join-Path $tempDir 'public-data.sql'
  $authDataFile = Join-Path $tempDir 'auth-data.sql'
  $dadosFile = Join-Path $tempDir 'dados.sql'
  $contagensSqlFile = Join-Path $tempDir 'contagens.sql'
  $manifestFile = Join-Path $tempDir 'manifest.json'
  $zipFile = Join-Path $tempDir 'o-caderno.zip'
  $encFile = Join-Path $tempDir 'o-caderno.zip.gpg'

  Write-Log "A iniciar backup de $($bd.Host)/$($bd.Database)"

  $pgDumpVersao = (& $pg.PgDump --version | Out-String).Trim()
  if ($LASTEXITCODE -ne 0) { throw 'Não foi possível executar pg_dump --version.' }

  # 1. Esquema de public (referência/emergência; o restauro normal usa as migrações do Git).
  & $pg.PgDump --schema-only --schema=public --no-owner --file $schemaFile
  if ($LASTEXITCODE -ne 0) { throw "pg_dump do esquema público falhou (código $LASTEXITCODE)." }
  # O esquema public já existe em qualquer projeto Supabase/local; retirar a criação
  # e o comentário do próprio schema para o ficheiro poder ser aplicado num schema vazio.
  $schemaTexto = [IO.File]::ReadAllText($schemaFile, [Text.Encoding]::UTF8)
  $schemaTexto = [regex]::Replace($schemaTexto, '(?m)^CREATE SCHEMA public;[ \t]*\r?\n?', '')
  $schemaTexto = [regex]::Replace($schemaTexto, '(?m)^COMMENT ON SCHEMA public IS .*;[ \t]*\r?\n?', '')
  Write-Utf8SemBom -Caminho $schemaFile -Texto $schemaTexto

  # 2. Dados de public.
  & $pg.PgDump --data-only --schema=public --no-owner --no-privileges --file $publicDataFile
  if ($LASTEXITCODE -ne 0) { throw "pg_dump dos dados públicos falhou (código $LASTEXITCODE)." }

  # 3. Contas de leitor: auth.users + auth.identities (sem sessões/tokens).
  & $pg.PgDump --data-only --no-owner --no-privileges --column-inserts --table=auth.users --table=auth.identities --file $authDataFile
  if ($LASTEXITCODE -ne 0) { throw "pg_dump dos dados de autenticação falhou (código $LASTEXITCODE)." }

  # 4. Juntar num único SQL com session_replication_role = replica para o restauro.
  $agoraUtc = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
  $utf8 = New-Object System.Text.UTF8Encoding($false)
  $cabecalho = "-- O Caderno - dados completos (public + auth.users + auth.identities)`n" +
               "-- Gerado em $agoraUtc. Restaurar apenas num projeto novo, depois das migracoes 1-5 e de limpar as tabelas publicas.`n" +
               "SET session_replication_role = replica;`n`n"
  [IO.File]::WriteAllText($dadosFile, $cabecalho, $utf8)
  foreach ($parte in @($publicDataFile, $authDataFile)) {
    $texto = [IO.File]::ReadAllText($parte, [Text.Encoding]::UTF8)
    [IO.File]::AppendAllText($dadosFile, $texto + "`n", $utf8)
  }
  [IO.File]::AppendAllText($dadosFile, "`nRESET ALL;`n", $utf8)

  # 5. Contagens para o manifesto (comparar depois do restauro).
  $sqlContagens = @"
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
"@
  Write-Utf8SemBom -Caminho $contagensSqlFile -Texto $sqlContagens
  $linhasContagens = @(& $pg.Psql -X -A -t -v ON_ERROR_STOP=1 -f $contagensSqlFile)
  if ($LASTEXITCODE -ne 0) { throw "Não foi possível contar os registos na base de dados (código $LASTEXITCODE)." }
  $contagens = [ordered]@{}
  foreach ($linha in $linhasContagens) {
    $textoLinha = ([string]$linha).Trim()
    if ($textoLinha -match '^([A-Za-z0-9_.]+)=(\d+)$') {
      $contagens[$Matches[1]] = [int64]$Matches[2]
    }
  }
  foreach ($chave in @('editions', 'tips', 'autores', 'admin_emails', 'definicoes', 'edicoes_versoes', 'auditoria', 'profiles', 'bets', 'auth.users', 'auth.identities')) {
    if (-not $contagens.Contains($chave)) {
      throw "As contagens devolveram um resultado inesperado (falta $chave)."
    }
  }
  $servidorVersao = (& $pg.Psql -X -A -t -v ON_ERROR_STOP=1 -c "select current_setting('server_version');" | Out-String).Trim()
  if ($LASTEXITCODE -ne 0) { throw 'Não foi possível ler a versão do servidor PostgreSQL.' }

  # 6. Manifesto com checksums dos ficheiros SQL.
  $manifesto = [ordered]@{
    formato = 1
    criado_em = $agoraUtc
    projeto = $bd.Host
    base_dados = $bd.Database
    servidor = $servidorVersao
    pg_dump = $pgDumpVersao
    contagens = $contagens
    ficheiros = [ordered]@{
      'dados.sql' = [ordered]@{
        bytes = (Get-Item -LiteralPath $dadosFile).Length
        sha256 = (Get-FileHash -LiteralPath $dadosFile -Algorithm SHA256).Hash.ToLowerInvariant()
      }
      'schema-public.sql' = [ordered]@{
        bytes = (Get-Item -LiteralPath $schemaFile).Length
        sha256 = (Get-FileHash -LiteralPath $schemaFile -Algorithm SHA256).Hash.ToLowerInvariant()
      }
    }
    inclui = @('public (esquema e dados)', 'auth.users', 'auth.identities')
    exclui = @('auth.sessions', 'auth.refresh_tokens', 'configuração da Supabase (SMTP, Redirect URLs, chaves)')
    nota = 'Restaurar apenas num projeto Supabase novo, depois das migrações 1-5 e de limpar as tabelas públicas (ver supabase/BACKUPS.md).'
  }
  Write-Utf8SemBom -Caminho $manifestFile -Texto ($manifesto | ConvertTo-Json -Depth 6)

  # 7. ZIP e encriptação GPG (AES-256 + integridade OpenPGP).
  Compress-Archive -LiteralPath @($schemaFile, $dadosFile, $manifestFile) -DestinationPath $zipFile -Force
  if (-not (Test-Path -LiteralPath $zipFile)) { throw 'Não foi possível criar o arquivo ZIP.' }

  $encodingAnterior = $OutputEncoding
  $OutputEncoding = New-Object System.Text.UTF8Encoding($false)
  try {
    $frase | & $gpgPath --batch --quiet --yes --no-symkey-cache --pinentry-mode loopback --passphrase-fd 0 --symmetric --cipher-algo AES256 --s2k-mode 3 --s2k-digest-algo SHA512 --s2k-count 65011712 --compress-algo none --output $encFile $zipFile
    $gpgExit = $LASTEXITCODE
  } finally {
    $OutputEncoding = $encodingAnterior
  }
  if ($gpgExit -ne 0 -or -not (Test-Path -LiteralPath $encFile)) {
    throw "A encriptação GPG falhou (código $gpgExit)."
  }
  if ((Get-Item -LiteralPath $encFile).Length -le 0) { throw 'O ficheiro encriptado ficou vazio.' }

  # 8. Gravar de forma atómica no destino (o .tmp não entra na poda).
  $timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
  $nomeFinal = "o-caderno-$timestamp.zip.gpg"
  $finalPath = Join-Path $Destino $nomeFinal
  $tmpFinal = Join-Path $Destino ("o-caderno-$timestamp.zip.gpg.tmp")
  Copy-Item -LiteralPath $encFile -Destination $tmpFinal -Force
  Move-Item -LiteralPath $tmpFinal -Destination $finalPath -Force

  # 9. Poda dos backups mais antigos.
  $removidos = 0
  $existentes = @(Get-ChildItem -LiteralPath $Destino -File |
    Where-Object { $_.Name -match '^o-caderno-\d{8}-\d{6}\.zip\.gpg$' } |
    Sort-Object Name -Descending)
  if ($existentes.Count -gt $Manter) {
    foreach ($antigo in ($existentes | Select-Object -Skip $Manter)) {
      Remove-Item -LiteralPath $antigo.FullName -Force
      $removidos++
    }
  }

  $tamanhoKb = [math]::Round((Get-Item -LiteralPath $finalPath).Length / 1KB, 1)
  $resumo = ($contagens.Keys | ForEach-Object { "$_=$($contagens[$_])" }) -join ', '
  Write-Log "Backup criado: $finalPath ($tamanhoKb KB); contagens: $resumo; backups antigos removidos: $removidos"
} catch {
  Write-Log ("Falhou: " + $_.Exception.Message) 'ERRO'
  throw
} finally {
  if ($tempDir -and (Test-Path -LiteralPath $tempDir)) {
    Remove-Item -LiteralPath $tempDir -Recurse -Force -ErrorAction SilentlyContinue
  }
}
