@echo off
rem Public HTTPS URL for the local app via localhost.run (free, no account, SSH on port 22).
rem The URL (https://<id>.lhr.life) is written to .dev\tunnel.log. Free URLs change when the tunnel restarts.
set "ROOT=%~dp0.."
ssh -o StrictHostKeyChecking=accept-new -o ServerAliveInterval=30 -o ExitOnForwardFailure=yes -R 80:localhost:5173 -T nokey@localhost.run -- --output json > "%ROOT%\.dev\tunnel.log" 2>&1
