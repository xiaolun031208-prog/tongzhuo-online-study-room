@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
set "NODE_EXE=%~dp0runtime\node.exe"
if not exist "%NODE_EXE%" set "NODE_EXE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if not exist "%NODE_EXE%" set "NODE_EXE=node.exe"
"%NODE_EXE%" -e "require('node:sqlite')" >nul 2>&1
if errorlevel 1 (
  echo Node.js 24 is required. Please restore runtime\node.exe.
  exit /b 1
)
"%NODE_EXE%" %*
