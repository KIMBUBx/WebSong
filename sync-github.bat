@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ==========================================
echo   Auto Commit ^& Push to GitHub (WebSong)
echo ==========================================
node scripts\auto-sync.mjs %*
echo.
pause
