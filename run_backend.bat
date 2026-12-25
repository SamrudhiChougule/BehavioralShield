@echo off
echo ========================================================
echo  BehavioralShield - Backend API Server (FastAPI)
echo  Port: 8001 (http://localhost:8001)
echo ========================================================
cd /d "%~dp0"
uv run python backend\api\main.py
pause
