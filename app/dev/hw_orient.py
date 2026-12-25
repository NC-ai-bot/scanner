"""which way is up: 128×128 windows of a page 900 wide → 0/90/180/270. class c = quarter turns clockwise needed to make it upright"""
import data, v4, numpy as np, cv2, torch, torch.nn as nn, torch.nn.functional as F, multiprocessing as mp, sys, time, json, base64
P=128
def cb(i,o,s=1,g=1): return nn.Sequential(nn.Conv2d(i,o,3,stride=s,padding=1,groups=g,bias=False),nn.BatchNorm2d(o),nn.ReLU(inplace=True))
class Net(nn.Module):
    def __init__(s):
        super().__init__(); s.f=nn.Sequential(cb(1,16,2),cb(16,24),cb(24,32,2),cb(32,40),cb(40,56,2),cb(56,64),cb(64,80,2),cb(80,96)); s.o=nn.Linear(96,4)
    def forward(s,x): return s.o(s.f(x).mean((2,3)))
def norm(g): g=g.astype(np.float32); return (g-g.mean())/(g.std()+4)
_R=None
def real():
    global _R
    if _R is None: _R=[cv2.imread(f'pages/{n}.png',0) for n in data.TRAIN]
    return _R
def one(rng):
    for _ in range(30):
        if rng.random()<0.5:
            im=real()[int(rng.integers(8))]; sc=900/im.shape[1]*rng.uniform(.8,1.25); cs=int(P/sc); 
            if cs+2>=min(im.shape): continue
            y,x=int(rng.integers(0,im.shape[0]-cs)),int(rng.integers(0,im.shape[1]-cs)); g=im[y:y+cs,x:x+cs]; g=cv2.resize(g,(P,P),interpolation=cv2.INTER_AREA if sc<1 else cv2.INTER_LINEAR)
        else:
            im,_=data.synth_page(rng); sc=rng.uniform(.5,1.05); cs=min(256,int(P/sc)); y,x=int(rng.integers(0,257-cs)),int(rng.integers(0,257-cs)); g=cv2.resize(cv2.cvtColor(im[y:y+cs,x:x+cs],cv2.COLOR_BGR2GRAY),(P,P),interpolation=cv2.INTER_AREA)
        e=(g<g.mean()*.78).mean()
        if .02<e<.35: return g
    return g
def gen(a):
    seed,n=a; cv2.setNumThreads(1); rng=np.random.default_rng(seed); return np.stack([one(rng) for _ in range(n)])
def val():
    out={}
    for n in ('n04','n11'):
        im=cv2.imread(f'pages/{n}.png',0); s=900/im.shape[1]; im=cv2.resize(im,None,fx=s,fy=s,interpolation=cv2.INTER_AREA if s<1 else cv2.INTER_LINEAR); w=[]
        for y in range(8,im.shape[0]-136,96):
            for x in range(8,900-136,96):
                g=im[y:y+P,x:x+P]
                if .02<(g<g.mean()*.78).mean()<.35: w.append(g)
        out[n]=np.stack(w)
    return out
def batch(G,rng):
    c=rng.integers(0,4,len(G)); X=np.stack([norm(np.rot90(g,k)) for g,k in zip(G,c)]); return torch.from_numpy(X)[:,None],torch.from_numpy(c)   # rot90 is counter-clockwise: c turns clockwise bring it back
if __name__=='__main__':
    steps=int(sys.argv[1]); torch.set_num_threads(1); net=Net(); print(sum(p.numel() for p in net.parameters())); rng=np.random.default_rng(5); t=time.time()
    with mp.Pool(2) as pl: D=np.concatenate(pl.map(gen,[(i+70,400) for i in range(20)]))
    print('data',D.shape,round(time.time()-t),flush=True); V=val(); opt=torch.optim.AdamW(net.parameters(),2e-3,weight_decay=1e-3); sc=torch.optim.lr_scheduler.OneCycleLR(opt,4e-3,total_steps=steps); t=time.time()
    for s in range(steps):
        i=rng.integers(0,len(D),64); x,y=batch(D[i],rng); x=x*(.7+.6*torch.rand(64,1,1,1))+torch.randn_like(x)*.15*torch.rand(64,1,1,1); net.train(); l=F.cross_entropy(net(x),y,label_smoothing=.03); opt.zero_grad(); l.backward(); opt.step(); sc.step()
        if s%300==299 or s==steps-1:
            net.eval(); r={}
            with torch.no_grad():
                for n,G in V.items(): a=[(net(torch.from_numpy(np.stack([norm(np.rot90(g,k)) for g in G]))[:,None]).argmax(1)==k).float().mean().item() for k in range(4)]; r[n]=[round(z,2) for z in a]
            print(s+1,round(l.item(),3),r,round(time.time()-t),flush=True)
    torch.save(net.state_dict(),'up.pt'); torch.onnx.export(net,torch.zeros(2,1,P,P),'up.onnx',input_names=['input'],output_names=['o'],dynamic_axes={'input':{0:'n'},'o':{0:'n'}},opset_version=17,dynamo=False)
    b=open('up.onnx','rb').read(); json.dump({'b64':base64.b64encode(b).decode()},open('/home/claude/app2/www/lib/up.model.json','w')); print(len(b))
