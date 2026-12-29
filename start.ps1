# Starts HackPulse FastAPI backend and React+Vite frontend in separate PowerShell windows.
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "Starting HackPulse FastAPI backend on http://127.0.0.1:8000 ..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$Root\backend'; .\.venv\Scripts\python.exe run.py"

Write-Host "Starting HackPulse React+Vite frontend on http://127.0.0.1:5173 ..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$Root\frontend'; npm run dev"

Write-Host "Open http://127.0.0.1:5173 in your browser." -ForegroundColor Yellow
