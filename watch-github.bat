@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ==================================================
echo   GitHub Auto-Watch Mode (Save = Auto Push)
echo ==================================================
node scripts\auto-sync.mjs --watch
pause
