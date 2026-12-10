@echo off
rem Runs the FastAPI backend with the local environment (used by start-all.ps1).
set "ROOT=%~dp0.."
set "PATH=%ROOT%\.dev\pgsql\bin;%PATH%"
if not defined HF_HOME set "HF_HOME=%ROOT%\.dev\hf"
cd /d "%ROOT%\backend"
".venv\Scripts\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 8000 > "%ROOT%\.dev\backend.log" 2>&1
