@echo off
if "%~1"=="" (
  echo Usage: import-ftw.bat "State Name" ST
  exit /b 1
)

if "%~2"=="" (
  echo Missing two-letter state code.
  exit /b 1
)

set "STATE=%~1"
set "CODE=%~2"
set "FILE=%STATE%-2025.geojson"

ftw data query "%STATE%, USA" --year 2025 --out "%FILE%"
if errorlevel 1 exit /b 1

node import-ftw.mjs "%FILE%" 2025 "%CODE%"
if errorlevel 1 exit /b 1