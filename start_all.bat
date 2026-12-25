@echo off
echo ========================================================
echo  Starting BehavioralShield UEBA Platform
echo ========================================================
echo Starting Backend API on http://localhost:8001 ...
start "BehavioralShield Backend" cmd /c "%~dp0run_backend.bat"
timeout /t 3 /nobreak >nul
echo Starting Frontend UI on http://localhost:3000 ...
start "BehavioralShield Frontend" cmd /c "%~dp0run_frontend.bat"
echo.
echo Both servers are launching.
echo Backend:  http://localhost:8001/docs
echo Frontend: http://localhost:3000
echo ========================================================
