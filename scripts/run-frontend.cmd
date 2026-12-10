@echo off
rem Runs the Vite dev server (used by start-all.ps1 / the AICIP scheduled tasks).
cd /d "%~dp0..\frontend"
call npm.cmd run dev > "%~dp0..\.dev\frontend.log" 2>&1
