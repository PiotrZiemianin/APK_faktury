@echo off
chcp 65001 >nul
title FaktuFlow - Serwer Wielostanowiskowy LAN (SQLite)
cd /d "%~dp0"
echo ============================================================
echo   Uruchamianie serwera wielostanowiskowego LAN FaktuFlow...
echo   Inne stanowiska w sieci lokalnej moga polaczyc sie z tym PC
echo   lub otworzyc interfejs w przegladarce pod adresem IP:4570
echo ============================================================
node electron/standalone-server.cjs
pause
