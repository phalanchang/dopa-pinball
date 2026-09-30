@echo off
rem ルーティン記録係を起動（ポート4321）。閉じると記録係も止まる。
python "%~dp0routine-logger.py"
pause
