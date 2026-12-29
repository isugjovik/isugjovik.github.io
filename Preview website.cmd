@echo off
cd /d "%~dp0"
python -c "from PIL import features; assert features.check('avif') and features.check('webp')" 2>nul
if errorlevel 1 (
    python -m pip install Pillow==12.3.0
    if errorlevel 1 (
        pause
        exit /b 1
    )
)
python scripts\gallery.py --serve --open
if errorlevel 1 pause
