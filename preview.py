"""Regenerate the downloadable browser preview from the Android frontend."""
from pathlib import Path
import re

root = Path(__file__).resolve().parent
assets = root / 'app/src/main/assets'
html = (assets / 'index.html').read_text(encoding='utf-8')
html = re.sub(r'<link rel="stylesheet" href="([^"]+)">',
              lambda m: '<style>' + (assets / m[1]).read_text(encoding='utf-8') + '</style>', html)
html = re.sub(r'<script src="([^"]+)"></script>',
              lambda m: '<script>' + (assets / m[1]).read_text(encoding='utf-8') + '</script>', html)
(root / 'Daily-Rhythm-Preview.html').write_text(html, encoding='utf-8')
