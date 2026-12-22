param(
  [ValidateSet(3000, 3001, 3002)]
  [int]$Port = 3000
)

$ErrorActionPreference = 'Stop'
$exe = Join-Path $env:USERPROFILE 'Downloads\cloudflared.exe'

if (-not (Test-Path $exe)) {
  Write-Host 'cloudflared.exe not found. Downloading it once...'
  Invoke-WebRequest -Uri 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe' -OutFile $exe -UseBasicParsing
}

$label = switch ($Port) {
  3000 { 'Customer web' }
  3001 { 'Seller web' }
  3002 { 'Admin dashboard' }
}

if ($Port -eq 3002) {
  Write-Host ''
  Write-Host 'WARNING: You are about to expose the Admin dashboard publicly.' -ForegroundColor Yellow
  Write-Host 'Change the admin password first and never share this URL publicly.' -ForegroundColor Yellow
  Write-Host ''
}

Write-Host "Starting a free public tunnel for $label (http://localhost:$Port)..."
Write-Host 'Keep this window open. Share the https://...trycloudflare.com URL it prints.'
Write-Host 'Press Ctrl+C to stop sharing.'
Write-Host ''

# http2 is more reliable than the default quic mode on some home networks / ISPs.
& $exe tunnel --no-autoupdate --protocol http2 --url "http://localhost:$Port"
