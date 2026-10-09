$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $projectRoot ".env"
$url = "https://wugsixqhygqvamgywymn.supabase.co"

$anonKey = Read-Host "Pega la anon public key de Supabase"
if ([string]::IsNullOrWhiteSpace($anonKey) -or $anonKey.Length -lt 20) {
  throw "La anon key parece vacía o demasiado corta."
}

@"
VITE_SUPABASE_URL=$url
VITE_SUPABASE_ANON_KEY=$anonKey
"@ | Set-Content -LiteralPath $envPath -Encoding UTF8

Set-Location $projectRoot
Write-Host "Probando build local..."
npm run build

Write-Host "Agregando variable a Vercel Production..."
$anonKey | npx vercel env add VITE_SUPABASE_ANON_KEY production

Write-Host "Agregando variable a Vercel Development..."
$anonKey | npx vercel env add VITE_SUPABASE_ANON_KEY development

Write-Host "Listo. Ejecuta: npx vercel --prod --yes"
