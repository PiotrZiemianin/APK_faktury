@echo off
chcp 65001 >nul
title FaktuFlow Desktop Windows
cd /d "%~dp0"
echo ============================================================
echo   Uruchamianie aplikacji desktopowej FaktuFlow (Windows)...
echo ============================================================
if not exist "dist\index.html" (
  call npm run build
)
npx electron .
