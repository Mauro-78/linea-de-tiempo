import subprocess as sp,time,re,xml.etree.ElementTree as X,sys
def a(*c,t=60):
    r=sp.run(['adb',*c],capture_output=True,timeout=t); return (r.stdout+r.stderr).decode('utf8','replace')
def sh(c): return a('shell',c)
mal=0;k=0
def ok(q,v,extra=''):
    global mal; print(('ok   ' if v else 'MAL  ')+q,extra if not v else '',flush=True); mal+=not v
def foto(n): open(f'fotos/{n}.png','wb').write(sp.run(['adb','exec-out','screencap','-p'],capture_output=True).stdout)
def nodos():
    for _ in range(4):
        sh('uiautomator dump /data/local/tmp/v.xml'); t=sp.run(['adb','exec-out','cat','/data/local/tmp/v.xml'],capture_output=True).stdout.decode('utf8','replace')
        try: return [n.attrib for n in X.fromstring(t).iter('node')]
        except Exception: time.sleep(1)
    return []
def busca(t,n=0,parte=False):
    l=[d for d in nodos() if (t in (d['text']+'|'+d['content-desc']) if parte else t in (d['text'],d['content-desc']))]
    return l[n] if len(l)>n else None
def toca(t,n=0,parte=False,falta=True):
    for _ in range(6):
        d=busca(t,n,parte)
        if d: break
        time.sleep(1)
    if not d:
        if falta: ok('encontrar '+t,False,[x['text'] or x['content-desc'] for x in nodos()]); foto('falta')
        return False
    x=[int(v) for v in re.findall(r'\d+',d['bounds'])]; sh(f'input tap {(x[0]+x[2])//2} {(x[1]+x[3])//2}'); time.sleep(1.2); return True
def entra(n):
    for _ in range(6):
        t=[x['text'] or x['content-desc'] for x in nodos()]; t=[x for x in t if re.match(n+r' \d',x)]
        if t: return toca(t[0])
        time.sleep(1)
    ok('entrar a '+n,False); foto('falta')
D='/sdcard/Download/'
print(a('install','app.apk'),a('install','doble.apk'))
sh('mkdir -p /sdcard/Documents/Obras'); 
open('Plano.pdf','wb').write(b'%PDF-1.4 '+b'p'*300000); open('Foto.png','wb').write(open('foto.png','rb').read())
for f in ['Plano.pdf','Foto.png']: a('push',f,D+f)
sh('settings put system screen_off_timeout 1800000'); sh('logcat -c')
sh('am start -W -n portal.explorador/.Pantalla'); time.sleep(5); foto('1-permiso')
for _ in range(8):
    if busca('Dar el permiso',parte=True): break
    time.sleep(1)
ok('pide el permiso',busca('Dar el permiso',parte=True) is not None,[x['text'] for x in nodos()])
toca('Dar el permiso',parte=True); time.sleep(2); foto('2-ajustes'); ok('abre los ajustes de Android','settings' in sh('dumpsys activity activities | grep -i topResumed'))
sh('appops set portal.explorador MANAGE_EXTERNAL_STORAGE allow'); sh('am start -n portal.explorador/.Pantalla'); time.sleep(4); foto('3-inicio')
ok('muestra Descargas',busca('Plano.pdf',parte=True) is not None,[x['text'] or x['content-desc'] for x in nodos()])
entra('Documents'); entra('Obras')
toca('Elegir Plano.pdf'); foto('4-elegido'); toca('Copiar acá'); time.sleep(2); foto('5-copiado')
ok('copió',sh('stat -c %s /sdcard/Documents/Obras/Plano.pdf').strip()=='300009',sh('ls -la /sdcard/Documents/Obras'))
toca('Elegir Foto.png'); toca('Mover acá'); foto('6-confirma'); toca('Mover'); time.sleep(2)
ok('movió','Foto.png' in sh('ls /sdcard/Documents/Obras') and 'Foto.png' not in sh('ls '+D)); foto('7-movido')
# varios al portal
toca('Elegir Plano.pdf',1); toca('Elegir Foto.png'); toca('Abrir con el portal'); time.sleep(3)
l=sh('logcat -d -s DOBLE'); print(l); ok('el portal recibe los dos','fin 2' in l and 'Plano.pdf 300009' in l and 'ERROR' not in l); foto('8-doble')
sh('am start -n portal.explorador/.Pantalla'); time.sleep(2)
sh('input keyevent BACK'); time.sleep(1); ok('atrás suelta',busca('Copiar acá') is None)
sd=[x for x in sh('ls /storage').split() if re.match(r'^[0-9A-F]{4}-[0-9A-F]{4}$',x)]; print('tarjeta',sd)
if sd:
    toca('Estás en',1,True); foto('9-lugares'); d=[x for x in nodos() if 'libres de' in x['text'] or 'libres de' in x['content-desc']]; print([x['text'] for x in d])
    n=[x for x in nodos() if ('SD' in x['text'] or 'SD' in x['content-desc'])]
    if n: toca(n[0]['text'] or n[0]['content-desc']); time.sleep(1)
    toca('Elegir Plano.pdf'); toca('Mover acá'); toca('Mover'); time.sleep(3); foto('10-tarjeta')
    ok('movió a la tarjeta',sh(f'stat -c %s /storage/{sd[0]}/Plano.pdf').strip()=='300009' and 'Plano.pdf' not in sh('ls '+D),sh(f'ls -la /storage/{sd[0]}')+sh('ls '+D))
toca('Pasar a modo',parte=True); foto('11-otro-modo')
toca('Buscar',0); sh('input text plano'); time.sleep(3); foto('12-buscar')
sh('input keyevent BACK'); sh('input keyevent BACK'); time.sleep(1)
sh('am start -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d explorador-tobares:abrir'); time.sleep(2); ok('abre desde el enlace del portal','portal.explorador' in sh('dumpsys activity activities | grep -i topResumed'))
sh('settings put system accelerometer_rotation 0'); sh('settings put system user_rotation 1'); time.sleep(3); foto('13-acostado')
e=sh('logcat -d'); e='\n'.join(x for x in e.splitlines() if 'Explorador' in x or 'E AndroidRuntime' in x or 'chromium: [' in x)[-3000:]; print('REGISTRO\n'+e); ok('sin caídas','FATAL' not in e)
from PIL import Image; import base64,io,glob
for f in sorted(glob.glob('fotos/*.png')):
    try: m=Image.open(f).convert('RGB'); m.thumbnail((700,700)); b=io.BytesIO(); m.save(b,'JPEG',quality=55); print('FOTO '+f[6:-4]+' '+base64.b64encode(b.getvalue()).decode())
    except Exception as e: print('sin foto',f,e)
print('FALLAN %d'%mal if mal else 'TODO BIEN'); sys.exit(bool(mal))
