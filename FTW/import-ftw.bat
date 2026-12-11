@echo off
set "STATE=%*"
set "FILE=%STATE%-2025.geojson"

ftw data query "%STATE%, USA" --year 2025 --out "%FILE%"
if errorlevel 1 exit /b 1

node import-ftw.mjs "%FILE%" 2025
if errorlevel 1 exit /b 1

REM del "%FILE%"