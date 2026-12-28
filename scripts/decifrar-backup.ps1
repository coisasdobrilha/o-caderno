#requires -Version 5.1
<#
.SYNOPSIS
  Decifra e extrai um backup do O Caderno (ficheiro .zip.gpg criado por backup.ps1).

.DESCRIPTION
  Pede a frase-senha do backup (ou usa CADERNO_BACKUP_PASSPHRASE), decifra o
  arquivo com GPG para uma pasta temporária e extrai dados.sql, schema-public.sql
  e manifest.json para a pasta indicada em -Destino.

  A pasta de destino contém dados pessoais em texto simples (contas de leitor,
  perfis e talões). Não a coloques no repositório nem na sincronização com a
  nuvem; apaga-a depois de concluir o restauro ou o teste.

.PARAMETER Ficheiro
  Caminho do backup .zip.gpg.

.PARAMETER Destino
  Pasta onde extrair os ficheiros SQL e o manifesto. Não pode estar dentro do repositório.

.PARAMETER FraseSecreta
  Frase-senha do backup (recomendado não usar na linha de comandos; por omissão
  é pedida de forma oculta ou lida de CADERNO_BACKUP_PASSPHRASE).

.PARAMETER Gpg
  Caminho para gpg.exe (por omissão procura no PATH e na instalação do Git/GnuPG).

.PARAMETER NaoInterativo
  Falha em vez de pedir a frase-senha no terminal.

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\decifrar-backup.ps1 -Ficheiro "C:\Users\...\Backups\o-caderno\o-caderno-20261228-020000.zip.gpg" -Destino "C:\Users\...\restauro-teste"
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [string]$Ficheiro,
  [Parameter(Mandatory = $true)]
  [string]$Destino,
  [string]$FraseSecreta,
  [string]$Gpg,
  [switch]$NaoInterativo
)

$ErrorActionPreference = 'Stop'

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

$Ficheiro = [IO.Path]::GetFullPath($Ficheiro)
if (-not (Test-Path -LiteralPath $Ficheiro)) { throw "Ficheiro de backup não encontrado: $Ficheiro" }

$Destino = [IO.Path]::GetFullPath($Destino)
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$repoPrefixo = $repo.TrimEnd('\', '/') + [IO.Path]::DirectorySeparatorChar
if ($Destino.Equals($repo, [StringComparison]::OrdinalIgnoreCase) -or $Destino.StartsWith($repoPrefixo, [StringComparison]::OrdinalIgnoreCase)) {
  throw "A pasta de restauro não pode estar dentro do repositório: $Destino"
}

$frase = $null
if ($FraseSecreta) { $frase = $FraseSecreta }
elseif ($env:CADERNO_BACKUP_PASSPHRASE) { $frase = $env:CADERNO_BACKUP_PASSPHRASE }
if (-not $frase) {
  if ($NaoInterativo) {
    throw 'Falta a frase-senha do backup (usa CADERNO_BACKUP_PASSPHRASE ou corre sem -NaoInterativo).'
  }
  Write-Host 'Copia a frase-senha do backup para a área de transferência.'
  $frase = Read-Segredo 'Frase-senha do backup (Enter sem escrever = usar a área de transferência)'
}
if (-not $frase -or $frase.Length -lt 16) {
  throw 'A frase-senha do backup tem de ter pelo menos 16 caracteres.'
}
if ($frase -notmatch '^[\x20-\x7E]+$') {
  throw 'A frase-senha do backup só pode usar caracteres ASCII.'
}
if ($frase -cne $frase.Trim()) {
  throw 'A frase-senha do backup não pode começar nem acabar com espaços.'
}

$gpgPath = Find-Gpg $Gpg
$tempZip = Join-Path ([IO.Path]::GetTempPath()) ('o-caderno-restauro-' + [guid]::NewGuid().ToString('N') + '.zip')

try {
  $encodingAnterior = $OutputEncoding
  $OutputEncoding = New-Object System.Text.UTF8Encoding($false)
  try {
    $frase | & $gpgPath --batch --quiet --yes --no-symkey-cache --pinentry-mode loopback --passphrase-fd 0 --decrypt --output $tempZip $Ficheiro
    $gpgExit = $LASTEXITCODE
  } finally {
    $OutputEncoding = $encodingAnterior
  }
  if ($gpgExit -ne 0 -or -not (Test-Path -LiteralPath $tempZip)) {
    throw 'Não foi possível decifrar o backup. Confirma a frase-senha e o ficheiro.'
  }

  New-Item -ItemType Directory -Force -Path $Destino | Out-Null
  Expand-Archive -LiteralPath $tempZip -DestinationPath $Destino -Force
} finally {
  if (Test-Path -LiteralPath $tempZip) {
    Remove-Item -LiteralPath $tempZip -Force -ErrorAction SilentlyContinue
  }
}

Write-Host "Backup extraído para: $Destino"
Write-Host 'Ficheiros: dados.sql, schema-public.sql, manifest.json'
if (Test-Path -LiteralPath (Join-Path $Destino 'manifest.json')) {
  try {
    $manifesto = Get-Content -LiteralPath (Join-Path $Destino 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    Write-Host ("Criado em: " + $manifesto.criado_em + " | projeto: " + $manifesto.projeto + " | base: " + $manifesto.base_dados)
  } catch {
    Write-Host 'Não foi possível ler o manifest.json (verifica-o manualmente).'
  }
}
Write-Host 'AVISO: os ficheiros extraídos contêm dados pessoais em texto simples. Apaga a pasta depois do restauro.'
