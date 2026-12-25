exec(open('/home/claude/app2/t/wk.py').read())
try:
    d.get('http://localhost:8790/'); time.sleep(1.5); js(HOOK)
    for op in ("engine('ping',{})","engine('detect',{blob:s})","engine('page',{src:s,quad:[{x:0,y:0},{x:1000,y:0},{x:1000,y:1400},{x:0,y:1400}],filter:'enhance',rot:0})"):
        t=time.time(); print(op[:20],aj("const s=await(await fetch('/_abs/home/claude/real2/n06.jpg')).blob();const {engine}=await import('./core.js');const r=await "+op+";return JSON.stringify(r).slice(0,200)"),round(time.time()-t,1))
    print(js('return __errs'))
finally: close()
