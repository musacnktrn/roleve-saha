# ureten: codex
from pathlib import Path
from subprocess import run
import shutil,hashlib,json
D=Path(__file__).resolve().parent
files=['Core/geometry.js','Export/files.js']+['UI/'+x+'.js' for x in 'icons domain depth view store app edit field photo multiscan main'.split()]
css='\n'.join((D/'UI'/x).read_text() for x in ('esik.css','layout.css'))
body=";\n".join((D/x).read_text() for x in files)
assert '</script' not in body.lower()
head="""<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'; connect-src 'none'"><meta name="theme-color" content="#f6f7f3"><title>Eşik · Saha rölövesi</title><style>"""
ui="""</style></head><body><main id="app"><div class="box">Eşik açılıyor…</div></main><div id="modal"></div><div id="toast" role="status" aria-live="polite"></div><input type="file" id="dataFile" accept=".json,.esik,application/json,application/octet-stream" hidden><input type="file" id="imageFile" accept="image/*" hidden><script>"""
if shutil.which('node'):run(['node','--check'],input=body.encode(),check=True)
(D/'Build').mkdir(exist_ok=True)
target=D/'Build/Esik.html'
target.write_text(head+css+ui+body+'</script></body></html>')
print(target.name,target.stat().st_size,hashlib.sha256(target.read_bytes()).hexdigest())

