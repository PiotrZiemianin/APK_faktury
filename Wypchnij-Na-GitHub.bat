@echo off
chcp 65001 >nul
title Wypchniecie FaktuFlow na GitHub (APK_fakutry)
cd /d "%~dp0"
echo ============================================================
echo   Wysylanie projektu FaktuFlow na GitHub:
echo   https://github.com/PiotrZiemianin/APK_fakutry.git
echo ============================================================
echo.
echo Jesli pojawi sie okienko logowania GitHub, kliknij "Sign in with your browser".
echo.
git push -u origin main
echo.
if %ERRORLEVEL% EQU 0 (
  echo [SUKCES] Kod zostal wyslany na Twoje repozytorium GitHub!
) else (
  echo [UWAGA] Sprawdz logowanie do konta PiotrZiemianin i sprobuj ponownie.
)
pause
