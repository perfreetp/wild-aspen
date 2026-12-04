@echo off
chcp 65001 >nul
cd /d %~dp0
echo ============================================================
echo   教具智配 · 教室选型与配置平台 一键启动
echo   后端 API : http://127.0.0.1:8787  (Python + SQLite)
echo   前端页面 : http://127.0.0.1:5173  (Vite + React + AntD)
echo ============================================================
where python >nul 2>nul
if errorlevel 1 (
  echo [错误] 未找到 Python，请先安装 Python 3.10+ 并加入 PATH。
  pause
  exit /b 1
)
if not exist node_modules (
  echo [提示] 首次运行，正在安装前端依赖（npm install）...
  call npm install --no-audit --no-fund
)
node scripts\dev-all.mjs
pause
