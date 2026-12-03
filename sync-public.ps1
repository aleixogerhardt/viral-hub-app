#requires -Version 5.1
[CmdletBinding()]
param(
  [string]$Source,
  [string]$Destination,
  [string]$Message = "Atualizacao",
  [switch]$Commit,
  [switch]$Push
)

$ErrorActionPreference = "Stop"

if (-not $Destination) {
  $Destination = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).Path }
}

function Fail([string]$text) {
  Write-Host ""
  Write-Host "[ERRO] $text" -ForegroundColor Red
  exit 1
}

function Ok([string]$text) {
  Write-Host "[OK] $text" -ForegroundColor Green
}

if (-not $Source) {
  $parent = Split-Path -Parent $PSScriptRoot
  $candidate = Get-ChildItem -LiteralPath $parent -Directory -Filter "Projeto Padr*" -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($candidate) { $Source = $candidate.FullName }
}

if (-not $Source) {
  Fail "Pasta de origem nao encontrada. Informe com -Source `"C:\caminho\do\Projeto Padrao`"."
}

Write-Host "Origem : $Source"
Write-Host "Destino: $Destination"
Write-Host ""

if (-not (Test-Path -LiteralPath $Source)) { Fail "Pasta de origem nao encontrada: $Source" }
if (-not (Test-Path -LiteralPath (Join-Path $Source "package.json"))) { Fail "A origem nao parece ser o projeto Viral Hub (package.json ausente)." }
if (-not (Test-Path -LiteralPath (Join-Path $Destination ".git"))) { Fail "O destino nao parece ser o repositorio Git publicado (pasta .git ausente)." }
if ((Resolve-Path -LiteralPath $Source).Path -eq (Resolve-Path -LiteralPath $Destination).Path) { Fail "Origem e destino sao a mesma pasta." }

$Source = (Resolve-Path -LiteralPath $Source).Path
$Destination = (Resolve-Path -LiteralPath $Destination).Path

# Diretorios que nunca devem ser copiados.
$excludeDirs = @("node_modules", ".next", ".data", ".git", ".vercel", ".turbo", "coverage")

# Arquivos que nunca devem ser copiados ou que precisam manter a versao sanitizada.
$excludeFiles = @(
  ".env", ".env.*", "*.log", "tsconfig.tsbuildinfo", "next-env.d.ts",
  "README.md", "LICENSE", ".gitignore", ".env.example",
  "seed-demo.ts", "reset-demo.ts",
  "sync-public.ps1", "SYNC.md",
  "probe-*.json", "profile-*-debug*.json", "*.cpuprofile",
  ".DS_Store", "Thumbs.db"
)

Write-Host "Copiando codigo (sem segredos, banco, uploads ou dependencias)..."
$roboArgs = @($Source, $Destination, "/E", "/XD") + $excludeDirs + @("/XF") + $excludeFiles + @("/NFL", "/NDL", "/NJH", "/NJS", "/NP")
& robocopy @roboArgs | Out-Null
$roboCode = $LASTEXITCODE
if ($roboCode -ge 8) { Fail "Robocopy falhou com codigo $roboCode." }

Write-Host "Arquivos protegidos: README.md, LICENSE, .env.example, .gitignore, seed-demo.ts, reset-demo.ts, sync-public.ps1, SYNC.md"
Write-Host ""

# --- Verificacao de segredos -------------------------------------------------
# Le os valores do .env.local/.env da origem, mas NUNCA os imprime.
$sensitiveNamePattern = "(?i)(SECRET|TOKEN|PASSWORD|PRIVATE|SERVICE_ROLE|API_KEY|APP_ENCRYPTION|META_APP_ID)"
$ignoredValues = @(
  "http://localhost:3000",
  "https://api.openai.com/v1",
  "v23.0",
  "gpt-4.1-mini",
  "viralhub-media"
)
$sensitive = @()

foreach ($envName in @(".env.local", ".env")) {
  $envPath = Join-Path $Source $envName
  if (-not (Test-Path -LiteralPath $envPath)) { continue }
  foreach ($line in Get-Content -LiteralPath $envPath) {
    if ($line -match "^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$") {
      $name = $matches[1]
      $value = $matches[2].Trim().Trim('"').Trim("'")
      if ($value.Length -ge 8 -and $name -match $sensitiveNamePattern -and $ignoredValues -notcontains $value) {
        $sensitive += [pscustomobject]@{ Name = $name; Value = $value }
      }
    }
  }
}

$textExtensions = @(
  ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".json", ".md", ".txt",
  ".css", ".html", ".yml", ".yaml", ".ps1", ".bat", ".cmd", ".xml", ".svg"
)

$scanFiles = Get-ChildItem -LiteralPath $Destination -Recurse -File -ErrorAction SilentlyContinue | Where-Object {
  $_.FullName -notmatch "\\\.git\\|\\node_modules\\|\\\.next\\|\\\.data\\|\\\.vercel\\|\\coverage\\" -and
  $_.Length -lt 5MB -and
  ($textExtensions -contains $_.Extension -or $_.Name -eq ".gitignore" -or $_.Name -like ".env*")
}

$leaks = @()
foreach ($entry in $sensitive) {
  foreach ($file in $scanFiles) {
    if (Select-String -LiteralPath $file.FullName -SimpleMatch -Pattern $entry.Value -Quiet -ErrorAction SilentlyContinue) {
      $relative = $file.FullName.Substring($Destination.Length).TrimStart([char]'\')
      $leaks += [pscustomobject]@{ Name = $entry.Name; File = $relative }
      break
    }
  }
}

$genericPatterns = @(
  @{ Name = "GitHub token"; Pattern = "ghp_[A-Za-z0-9]{20,}" },
  @{ Name = "GitHub fine-grained token"; Pattern = "github_pat_[A-Za-z0-9_]{20,}" },
  @{ Name = "OpenAI key"; Pattern = "sk-[A-Za-z0-9_-]{20,}" }
)
foreach ($pattern in $genericPatterns) {
  $hits = Select-String -Path $scanFiles.FullName -Pattern $pattern.Pattern -ErrorAction SilentlyContinue
  if ($hits) {
    $relative = $hits[0].Path.Substring($Destination.Length).TrimStart([char]'\')
    $leaks += [pscustomobject]@{ Name = $pattern.Name; File = $relative }
  }
}

if ($leaks.Count -gt 0) {
  Write-Host "[ERRO] Possiveis segredos encontrados na copia publicada:" -ForegroundColor Red
  foreach ($leak in $leaks) {
    Write-Host ("  - {0} em {1}" -f $leak.Name, $leak.File)
  }
  Write-Host "Nenhum valor foi exibido. Remova o segredo desses arquivos e rode novamente." -ForegroundColor Yellow
  exit 1
}
Ok "Nenhum valor sensivel do .env.local foi encontrado na copia."

$tracked = git -C $Destination ls-files
if ($LASTEXITCODE -ne 0) { Fail "Falha ao consultar os arquivos rastreados pelo Git." }
$trackedEnv = $tracked | Where-Object { $_ -match "(^|/)\.env($|\.)" -and $_ -notmatch "\.env\.example$" }
if ($trackedEnv) {
  Write-Host "[ERRO] Arquivo de ambiente rastreado pelo Git:" -ForegroundColor Red
  $trackedEnv | ForEach-Object { Write-Host ("  - {0}" -f $_) }
  exit 1
}
Ok "Nenhum arquivo .env real esta rastreado pelo Git."

$realEnvFiles = Get-ChildItem -LiteralPath $Destination -File -Force -ErrorAction SilentlyContinue | Where-Object {
  $_.Name -eq ".env" -or ($_.Name -like ".env.*" -and $_.Name -ne ".env.example")
}
if ($realEnvFiles) {
  Write-Host "[ERRO] Arquivo de ambiente real presente na pasta publicada:" -ForegroundColor Red
  $realEnvFiles | ForEach-Object { Write-Host ("  - {0}" -f $_.Name) }
  Write-Host "Remova o arquivo da pasta publicada. Segredos ficam apenas na pasta de origem." -ForegroundColor Yellow
  exit 1
}
Ok "Nenhum arquivo .env real esta presente na pasta publicada."

# --- Status e proximos passos -----------------------------------------------
Write-Host ""
Write-Host "--- Alteracoes pendentes ---"
$status = git -C $Destination status --short
if (-not $status) {
  Ok "Nada para sincronizar. A copia publicada ja esta igual a origem."
  if ($Push) {
    Write-Host "Enviando commits existentes..."
    git -C $Destination push
    if ($LASTEXITCODE -ne 0) { Fail "Falha no git push." }
  }
  exit 0
}

$status
Write-Host ""
Write-Host "Resumo:"
git -C $Destination diff --stat

if ($Commit) {
  Write-Host ""
  Write-Host "Criando commit..."
  git -C $Destination add -A
  if ($LASTEXITCODE -ne 0) { Fail "Falha no git add." }
  git -C $Destination commit -m $Message
  if ($LASTEXITCODE -ne 0) { Fail "Falha no git commit." }
  Ok "Commit criado."
} else {
  Write-Host ""
  if ($Push) {
    Fail "Existem alteracoes nao commitadas. Use -Commit -Push na mesma execucao para enviar esta sincronizacao."
  }
  Write-Host "Revise com:"
  Write-Host "  git status"
  Write-Host "  git diff"
  Write-Host ""
  Write-Host "Depois:"
  Write-Host "  git add -A"
  Write-Host ('  git commit -m "{0}"' -f $Message)
  Write-Host "  git push"
  Write-Host ""
  Write-Host "Ou rode novamente com: .\sync-public.ps1 -Commit -Push"
}

if ($Push) {
  Write-Host ""
  Write-Host "Enviando para o GitHub..."
  git -C $Destination push
  if ($LASTEXITCODE -ne 0) { Fail "Falha no git push." }
  Ok "Push concluido."
}
