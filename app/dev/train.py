import torch,torch.nn as nn,torch.nn.functional as F,numpy as np,cv2,sys,time,multiprocessing as mp,synth
torch.set_num_threads(2)
def cb(i,o,s=1,g=1,k=3): return nn.Sequential(nn.Conv2d(i,o,k,s,k//2,groups=g,bias=False),nn.BatchNorm2d(o),nn.ReLU(inplace=True))
class Res(nn.Module):
    def __init__(s,c): super().__init__(); s.a=cb(c,c); s.b=nn.Sequential(nn.Conv2d(c,c,3,1,1,bias=False),nn.BatchNorm2d(c))
    def forward(s,x): return F.relu(x+s.b(s.a(x)))
class Net(nn.Module):
    def __init__(s,c=(12,20,32,56,80)):
        super().__init__(); s.stem=cb(3,c[0],2)
        s.d=nn.ModuleList([nn.Sequential(cb(c[i],c[i+1],2),Res(c[i+1])) for i in range(4)]); s.mid=nn.Sequential(Res(c[4]),Res(c[4]))
        s.u=nn.ModuleList([cb(c[i+1]+c[i],c[i]) for i in (3,2,1,0)]); s.r=Res(c[0]); s.out=nn.Conv2d(c[0],2,1)
    def forward(s,x):
        f=[s.stem(x)]
        for d in s.d: f.append(d(f[-1]))
        y=s.mid(f[-1])
        for k,u in enumerate(s.u): y=u(torch.cat([F.interpolate(y,scale_factor=2.0,mode='nearest'),f[3-k]],1))
        return F.interpolate(s.out(s.r(y)),scale_factor=2.0,mode='bilinear',align_corners=False)
def gen(a):
    seed,n=a; cv2.setNumThreads(1); rng=np.random.default_rng(seed); o=[synth.sample(rng) for _ in range(n)]; return np.stack([i for i,_ in o]),np.stack([m for _,m in o])
def edge(m): k=np.ones((5,5),np.uint8); return np.stack([cv2.morphologyEx(np.pad(x,1,mode='edge'),cv2.MORPH_GRADIENT,k)[1:-1,1:-1] for x in m])
def T(X): return torch.from_numpy(X[...,::-1].transpose(0,3,1,2).copy()).float()/255
if __name__=='__main__':
    steps=int(sys.argv[1]); net=Net(); print(sum(p.numel() for p in net.parameters()),flush=True)
    vx,vm=gen((999999,96)); opt=torch.optim.AdamW(net.parameters(),2e-3,weight_decay=1e-4); sch=torch.optim.lr_scheduler.OneCycleLR(opt,3e-3,total_steps=steps,pct_start=.1)
    P=mp.Pool(1); N=384; q=[P.apply_async(gen,((0,N),))]; nk=1; lastp=0; buf=[]; t=time.time(); run=0; rng=np.random.default_rng(0)
    for st in range(steps):
        if not buf or (q and q[0].ready()):
            buf.append(q.pop(0).get()); buf=buf[-14:]
        if not q and (len(buf)<5 or st-lastp>90): q.append(P.apply_async(gen,((nk,N),))); nk+=1; lastp=st
        b=buf[rng.integers(len(buf))]; i=rng.integers(0,N,12); x=T(b[0][i]); m=torch.from_numpy(b[1][i]).float()/255; e=torch.from_numpy(edge(b[1][i])).float()/255
        net.train(); o=net(x); p=o[:,0].sigmoid(); dice=1-(2*(p*m).sum((1,2))+1)/(p.sum((1,2))+m.sum((1,2))+1)
        l=(F.binary_cross_entropy_with_logits(o[:,0],m,reduction='none')*(1+4*e)).mean()+dice.mean()+F.binary_cross_entropy_with_logits(o[:,1],e,pos_weight=torch.tensor(4.))*.5
        opt.zero_grad(); l.backward(); nn.utils.clip_grad_norm_(net.parameters(),2); opt.step(); sch.step(); run=l.item() if not st else .98*run+.02*l.item()
        if st%250==249 or st==steps-1:
            net.eval()
            with torch.no_grad(): pr=torch.cat([net(T(vx[k:k+16]))[:,0] for k in range(0,96,16)]).numpy()>0
            g=vm>127; iou=((pr&g).sum((1,2))/(pr|g).sum((1,2))); print(st+1,f'{run:.3f} iou {iou.mean():.4f} p10 {np.quantile(iou,.1):.4f} {(time.time()-t)/(st+1):.2f}s pools {nk}',flush=True); torch.save(net.state_dict(),'p.pt')
    P.terminate()
