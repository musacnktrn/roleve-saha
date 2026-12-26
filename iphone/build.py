# ureten: codex
from pathlib import Path
from subprocess import run
import shutil,hashlib,json
D=Path(__file__).resolve().parent
files=['Core/geometry.js','Core/lidar.js','Export/files.js']+['UI/'+x+'.js' for x in 'icons domain depth view store app edit field photo multiscan scan main'.split()]
css='\n'.join((D/'UI'/x).read_text() for x in ('esik.css','layout.css'))
body=";\n".join((D/x).read_text() for x in files)
assert '</script' not in body.lower()
head="""<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'; connect-src 'none'"><meta name="theme-color" content="#f6f7f3"><title>Eşik · Saha rölövesi</title><style>"""
ui="""</style></head><body><main id="app"><div class="box">Eşik açılıyor…</div></main><div id="modal"></div><div id="toast" role="status" aria-live="polite"></div><input type="file" id="dataFile" hidden><input type="file" id="imageFile" accept="image/*" hidden><script>"""
if shutil.which('node'):run(['node','--check'],input=body.encode(),check=True)
(D/'Build').mkdir(exist_ok=True)
target=D/'Build/Esik.html'
target.write_text(head+css+ui+body+'</script></body></html>')
print(target.name,target.stat().st_size,hashlib.sha256(target.read_bytes()).hexdigest())


# The web install has its own scope and cache. Keep the iPhone build entirely local.
site=D.parent/'docs/esik'
site.mkdir(exist_ok=True,parents=True)
links="""<link rel="manifest" href="./manifest.webmanifest">
<link rel="apple-touch-icon" href="./icon-180.png">
<link rel="icon" href="./icon-192.png">
<meta name="apple-mobile-web-app-title" content="Eşik">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">"""
header=head.replace('<style>',links+'<style>').replace('img-src data:',"manifest-src 'self'; worker-src 'self'; img-src 'self' data:")
registration="""
if(webInstall()&&'serviceWorker' in navigator){
 navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).catch(()=>notify('Çevrimdışı açılış hazırlanamadı. Bağlantını denetle.'))
}
"""
(site/'index.html').write_text(header+css+ui+body+';\n'+registration+'</script></body></html>')
manifest=dict(id='./',start_url='./',scope='./',display='standalone',lang='tr',name='Eşik · Saha rölövesi',short_name='Eşik',background_color='#f7f8f4',theme_color='#f6f7f3',icons=[dict(src=f'./icon-{n}.png',sizes=f'{n}x{n}',type='image/png') for n in (192,512)])
(site/'manifest.webmanifest').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
assets=['index.html','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png']
rev=hashlib.sha256(b''.join((site/f).read_bytes() for f in assets)).hexdigest()[:16]
(site/'sw.js').write_text("const rev='"+rev+"', files="+json.dumps(assets)+"\n"+(D/'web-worker.js').read_text())
print(site.name,rev)
