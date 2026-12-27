@echo off
cd /d "%~dp0"
python scripts\gallery.py --serve --open
if errorlevel 1 pause
