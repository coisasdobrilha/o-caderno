<#
.SYNOPSIS
Copia a frase-senha guardada (DPAPI) para a área de transferência, sem a mostrar no ecrã.

.DESCRIPTION
Serve para passares a frase-senha do backup do O Caderno para um gestor de palavras-passe
independente do PC (por exemplo no telemóvel). Não escreve a frase na consola nem em ficheiros
nem no histórico. Usa só o utilizador Windows atual, tal como scripts\backup.ps1.

Depois de colares a frase no gestor de palavras-passe e confirmares que abre um backup,
corre o script com -Limpar para esvaziar a área de transferência.

.PARAMETER Limpar
Esvazia a área de transferência e sai.

.EXAMPLE
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\copiar-frase-backup.ps1

.EXAMPLE
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\copiar-frase-backup.ps1 -Limpar
#>
param(
  [switch]$Limpar
)

$ErrorActionPreference = 'Stop'

function Get-FicheiroSegredos {
  $perfil = $env:USERPROFILE
  if (-not $perfil) { $perfil = [Environment]::GetFolderPath('UserProfile') }
  return (Join-Path (Join-Path $perfil '.caderno-backup') 'segredos.json')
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
    throw 'Não foi possível decifrar os segredos guardados (pertencem a outro utilizador ou computador).'
  }
}

if ($Limpar) {
  Set-Clipboard -Value ''
  Write-Host 'Área de transferência esvaziada.'
  exit 0
}

$caminho = Get-FicheiroSegredos
if (-not (Test-Path -LiteralPath $caminho)) {
  throw "Não existe $caminho. Corre primeiro scripts\backup.ps1 -Configurar."
}
$dados = Get-Content -LiteralPath $caminho -Raw -Encoding UTF8 | ConvertFrom-Json
if (-not $dados.frase_secreta) {
  throw 'Não há frase-senha guardada nos segredos do backup.'
}
$frase = Unprotect-Texto ([string]$dados.frase_secreta)
if (-not $frase) { throw 'A frase-senha guardada está vazia.' }

Set-Clipboard -Value $frase
Write-Host "Frase-senha copiada para a área de transferência ($($frase.Length) caracteres). Não é mostrada aqui."
Write-Host 'Cola-a agora num gestor de palavras-passe independente (telemóvel/outro dispositivo), confirma que consegues recuperá-la e fecha o gestor.'
Write-Host 'Atenção: se a área de transferência sincronizar para a nuvem ou tiver histórico, apaga-a depois de colar.'
Write-Host 'No fim, corre: powershell -NoProfile -ExecutionPolicy Bypass -File scripts\copiar-frase-backup.ps1 -Limpar'
