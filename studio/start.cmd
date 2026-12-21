@echo off
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 22 or newer is required. Install it from https://nodejs.org/
  pause
  exit /b 1
)
node "%~dp0server.mjs" --open
if errorlevel 1 pause
