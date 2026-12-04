@echo off
title Crystal AI Assistant - Windows Installer
echo ========================================================
echo      Crystal AI Coding Assistant - Windows Setup
echo ========================================================
echo.
if exist "%~dp0install-windows.ps1" (
    powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-windows.ps1"
) else (
    echo Downloading and launching installer from GitHub...
    powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://raw.githubusercontent.com/Saatwik-ss/Crystal-Desktop/main/scripts/install-windows.ps1 | iex"
)
echo.
pause
