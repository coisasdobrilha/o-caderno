#requires -Version 5.1
<#
.SYNOPSIS
  Verifica se o backup diário do O Caderno está recente e se a tarefa agendada correu bem.

.DESCRIPTION
  Verificação de saúde sem dependências externas:
    1. Existe um ficheiro o-caderno-AAAAMMDD-HHMMSS.zip.gpg na pasta de destino?
    2. O mais recente tem menos de -JanelaHoras horas e tamanho maior que zero?
    3. A tarefa do Agendador de Tarefas indicada correu com resultado 0, sem
       execuções falhadas em falta e dentro da mesma janela? (pode saltar com -IgnorarTarefa)
    4. Se for indicada -SegundaCopia, existe lá uma cópia recente (por omissão até 8 dias)?

  Devolve código de saída 0 se tudo estiver bem e 1 se houver algum problema, para
  poder ser usado numa tarefa agendada ou à mão. Não lê segredos nem desencripta nada.

.PARAMETER Destino
  Pasta dos backups. Por omissão usa a mesma regra de scripts\backup.ps1:
  <OneDrive pessoal>\Backups\o-caderno.

.PARAMETER JanelaHoras
  Idade máxima aceitável do backup mais recente, em horas (por omissão 36).

.PARAMETER NomeTarefa
  Nome da tarefa no Agendador de Tarefas (por omissão "O Caderno - backup diario").

.PARAMETER IgnorarTarefa
  Não verifica o Agendador de Tarefas (útil fora do Windows ou em testes).

.PARAMETER SegundaCopia
  Pasta opcional de uma segunda cópia encriptada (disco externo, outra nuvem).

.PARAMETER JanelaSegundaCopiaHoras
  Idade máxima aceitável da cópia mais recente na segunda pasta, em horas (por omissão 192 = 8 dias).

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\verificar-backup.ps1

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\verificar-backup.ps1 -IgnorarTarefa -Destino "$env:USERPROFILE\Backups\o-caderno"
#>
[CmdletBinding()]
param(
  [string]$Destino,
  [int]$JanelaHoras = 36,
  [string]$NomeTarefa = 'O Caderno - backup diario',
  [switch]$IgnorarTarefa,
  [string]$SegundaCopia,
  [int]$JanelaSegundaCopiaHoras = 192
)

$ErrorActionPreference = 'Stop'

function Falhar {
  param([string]$Mensagem)
  Write-Host "[ERRO] $Mensagem"
  exit 1
}

function Ok {
  param([string]$Mensagem)
  Write-Host "[OK] $Mensagem"
}

function Get-PastaDestinoPadrao {
  $base = $null
  foreach ($candidato in @($env:OneDriveConsumer, $env:OneDrive, $env:OneDriveCommercial)) {
    if ($candidato -and (Test-Path -LiteralPath $candidato)) { $base = $candidato; break }
  }
  if (-not $base) {
    $base = $env:USERPROFILE
    if (-not $base) { $base = [Environment]::GetFolderPath('UserProfile') }
  }
  return (Join-Path (Join-Path $base 'Backups') 'o-caderno')
}

function Get-BackupMaisRecente {
  param([string]$Pasta)
  $itens = @(Get-ChildItem -LiteralPath $Pasta -File -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match '^o-caderno-\d{8}-\d{6}\.zip\.gpg$' })
  if ($itens.Count -eq 0) { return $null }
  return ($itens | Sort-Object LastWriteTime -Descending | Select-Object -First 1)
}

if (-not $Destino) { $Destino = Get-PastaDestinoPadrao }
$Destino = [IO.Path]::GetFullPath($Destino)
if (-not (Test-Path -LiteralPath $Destino)) {
  Falhar "A pasta de backups não existe: $Destino"
}

$maisRecente = Get-BackupMaisRecente -Pasta $Destino
if (-not $maisRecente) {
  Falhar "Não há nenhum ficheiro o-caderno-AAAAMMDD-HHMMSS.zip.gpg em $Destino"
}
if ($maisRecente.Length -le 0) {
  Falhar "O backup mais recente está vazio: $($maisRecente.Name)"
}
$agora = Get-Date
$idadeHoras = ($agora - $maisRecente.LastWriteTime).TotalHours
if ($idadeHoras -gt $JanelaHoras) {
  Falhar ("O backup mais recente ({0}) tem {1:N1} horas (limite: {2} h). Verifica se a tarefa agendada ainda corre." -f $maisRecente.Name, $idadeHoras, $JanelaHoras)
}
Ok ("Backup recente: {0} ({1:N1} h, {2} bytes)" -f $maisRecente.Name, $idadeHoras, $maisRecente.Length)

if (-not $IgnorarTarefa) {
  $tarefa = Get-ScheduledTask -TaskName $NomeTarefa -ErrorAction SilentlyContinue
  if (-not $tarefa) {
    Falhar "Tarefa agendada não encontrada: $NomeTarefa"
  }
  $info = Get-ScheduledTaskInfo -TaskName $NomeTarefa
  if ($null -eq $info.LastRunTime -or $info.LastRunTime.Year -lt 2000) {
    Falhar "A tarefa '$NomeTarefa' ainda não tem nenhuma execução registada."
  }
  if ([int64]$info.LastTaskResult -ne 0) {
    $hex = '0x{0:X8}' -f [uint32]$info.LastTaskResult
    Falhar ("A última execução da tarefa '$NomeTarefa' falhou: resultado {0} ({1}) em {2}." -f $info.LastTaskResult, $hex, $info.LastRunTime)
  }
  $idadeTarefa = ($agora - $info.LastRunTime).TotalHours
  if ($idadeTarefa -gt $JanelaHoras) {
    Falhar ("A tarefa '$NomeTarefa' não corre com sucesso há {0:N1} horas (limite: {1} h). Última execução: {2}." -f $idadeTarefa, $JanelaHoras, $info.LastRunTime)
  }
  if ($null -ne $info.NumberOfMissedRuns -and [int]$info.NumberOfMissedRuns -gt 0) {
    Falhar ("A tarefa '$NomeTarefa' tem {0} execuções falhadas em falta. Confirma que o computador está ligado e que o Agendador está configurado para correr assim que possível." -f $info.NumberOfMissedRuns)
  }
  Ok ("Tarefa '{0}': último resultado 0 em {1} ({2:N1} h), sem falhas em falta" -f $NomeTarefa, $info.LastRunTime, $idadeTarefa)
}

if ($SegundaCopia) {
  $pasta2 = [IO.Path]::GetFullPath($SegundaCopia)
  if (-not (Test-Path -LiteralPath $pasta2)) {
    Falhar "A pasta da segunda cópia não existe: $pasta2"
  }
  $copia2 = Get-BackupMaisRecente -Pasta $pasta2
  if (-not $copia2) {
    Falhar "Não há nenhuma cópia encriptada em $pasta2"
  }
  if ($copia2.Length -le 0) {
    Falhar "A cópia mais recente da segunda pasta está vazia: $($copia2.Name)"
  }
  $idade2 = ($agora - $copia2.LastWriteTime).TotalHours
  if ($idade2 -gt $JanelaSegundaCopiaHoras) {
    Falhar ("A segunda cópia ({0}) tem {1:N1} horas (limite: {2} h). Copia o backup mais recente para fora do OneDrive." -f $copia2.Name, $idade2, $JanelaSegundaCopiaHoras)
  }
  Ok ("Segunda cópia recente: {0} ({1:N1} h)" -f $copia2.Name, $idade2)
}

Ok 'Verificação de backup concluída sem problemas.'
exit 0
