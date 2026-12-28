@echo off
rem Starts the BI3LYX miner: double-click, then answer the two questions.
setlocal
title BI3LYX Miner
cd /d "%~dp0"
echo BI3LYX Miner - BI3LYX Core must be running on this computer.
echo Only a public address is needed. Never type a seed phrase or a password here.
echo.
set "ADDRESS="
set /p "ADDRESS=Your BI3LYX address (bi3...): "
if not defined ADDRESS (
  echo No address given.
  goto end
)
set "THREADS=1"
set /p "THREADS=CPU threads to use, up to %NUMBER_OF_PROCESSORS% [1]: "
echo.
bi3lyx-miner.exe --address "%ADDRESS%" --threads "%THREADS%"
:end
echo.
echo The miner has stopped.
pause
