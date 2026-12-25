import subprocess,time,os,sys,json,base64
os.environ.update(DISPLAY=':77',WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS='1',LIBGL_ALWAYS_SOFTWARE='1')
X=subprocess.Popen(['Xvfb',':77','-screen','0','800x1000x24'],stderr=subprocess.DEVNULL); time.sleep(1)
S=subprocess.Popen(['node','-e',"require('/home/claude/app2/t/srv')('/home/claude/app2/www',8790)"])
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.webkitgtk.options import Options
from selenium.webdriver.webkitgtk.service import Service
o=Options(); o.binary_location='/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser'; o.add_argument('--automation'); o.add_argument('--geometry=390x844')
d=webdriver.WebKitGTK(options=o,service=Service('/usr/bin/WebKitWebDriver'))
def js(s,*a): return d.execute_script(s,*a)
def aj(s,*a): d.set_script_timeout(150); return d.execute_async_script('const done=arguments[arguments.length-1];(async()=>{'+s+'})().then(r=>done({r}),e=>done({e:String(e&&e.stack||e)}))',*a)
def shot(n): d.save_screenshot(f'/home/claude/test/w-{n}.png')
def idle(t=120):
    time.sleep(.5)
    for _ in range(t*4):
        if js("return document.querySelector('#busy').hidden"): break
        time.sleep(.25)
    time.sleep(.4)
def tap(sel,last=False): js("let r=arguments[1]?[...document.querySelectorAll('.view')].pop():document;const e=r.querySelector(arguments[0]);if(!e)throw new Error('none '+arguments[0]);e.click()",sel,last); time.sleep(.45)
HOOK="window.__errs=[];addEventListener('error',e=>__errs.push(e.message+' '+(e.filename||'')+':'+e.lineno));addEventListener('unhandledrejection',e=>__errs.push('rej '+(e.reason&&e.reason.stack||e.reason)));const ce=console.error;console.error=(...a)=>{__errs.push('ce '+a.map(x=>x&&x.message?x.name+': '+x.message+' '+x.stack:x).join(' ').slice(0,300));ce(...a)}"
def close():
    try: d.quit()
    except Exception: pass
    S.kill(); X.kill()
