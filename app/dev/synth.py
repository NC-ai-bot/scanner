"""Synthetic phone photos of a sheet of paper + its mask. sample(rng) -> img(BGR uint8 SxS), mask(uint8 SxS 0/1), edge"""
import cv2, glob, numpy as np
S=256; W0,H0=360,480
R='/home/claude/'
PAGES=[cv2.imread(f) for f in sorted(glob.glob(R+'ml/pages/n*.png'))]
def shrink(im,k): return cv2.resize(im,None,fx=k,fy=k,interpolation=cv2.INTER_AREA)
PAGES=[shrink(p[int(p.shape[0]*.045):int(p.shape[0]*.955),int(p.shape[1]*.06):int(p.shape[1]*.94)],0.5) for p in PAGES]
PHOTOS=[shrink(cv2.imread(f),0.5) for f in sorted(glob.glob(R+'real2/*.jpg'))]
def noise(rng,h,w,s):
    n=rng.random((max(2,h//s+2),max(2,w//s+2))).astype(np.float32); return cv2.resize(n,(w,h),interpolation=cv2.INTER_CUBIC)
def wood(rng,h,w):
    base=np.array([rng.uniform(20,170),rng.uniform(40,190),rng.uniform(70,215)],np.float32); base.sort()
    g=cv2.resize(rng.random((h//2,max(2,w//90))).astype(np.float32),(w,h),interpolation=cv2.INTER_CUBIC)*rng.uniform(.1,.5)+noise(rng,h,w,40)*.3
    if rng.random()<.5: g=cv2.resize(g.T,(w,h))
    im=base[None,None]*(0.75+g[...,None])
    if rng.random()<.4:
        for _ in range(rng.integers(1,4)):
            p=int(rng.integers(0,w)); cv2.line(im,(p,0),(p+int(rng.integers(-40,40)),h),tuple(float(c*.4) for c in base),int(rng.integers(1,4)))
    return im
def flat(rng,h,w):
    c=np.array([rng.uniform(10,250)]*3,np.float32)+rng.uniform(-35,35,3)
    return np.ones((h,w,3),np.float32)*c*(0.8+0.4*noise(rng,h,w,int(rng.integers(4,120)))[...,None])
def speck(rng,h,w):
    im=flat(rng,h,w); return im+rng.normal(0,rng.uniform(5,28),(h,w,1)).astype(np.float32)
def tiles(rng,h,w):
    im=flat(rng,h,w); s=int(rng.integers(40,160)); c=float(rng.uniform(20,220)); t=int(rng.integers(1,5)); o=int(rng.integers(0,s))
    for i in range(o,max(h,w)+s,s): cv2.line(im,(i,0),(i,h),(c,c,c),t); cv2.line(im,(0,i),(w,i),(c,c,c),t)
    M=cv2.getRotationMatrix2D((w/2,h/2),rng.uniform(-40,40),1.6); return cv2.warpAffine(im,M,(w,h),borderMode=cv2.BORDER_REFLECT)
def page(rng):
    r=rng.random()
    if r<.62:
        p=PAGES[rng.integers(len(PAGES))].astype(np.float32); g=p.mean(2); bg=cv2.GaussianBlur(cv2.dilate(g,np.ones((15,15))),(0,0),9); p=np.clip(p/bg[...,None],0,1.05)
        if rng.random()<.2: p=p[::-1,::-1]
        if rng.random()<.35:                       # blank out blocks: sparse pages
            for _ in range(rng.integers(1,4)): y=int(rng.integers(0,p.shape[0]-60)); p[y:y+int(rng.integers(60,300))]=1
        p=np.pad(p,((int(rng.integers(0,40)),int(rng.integers(0,60))),(int(rng.integers(0,30)),int(rng.integers(0,30))),(0,0)),constant_values=1)
    else:
        h,w=640,int(rng.uniform(300,640)); p=np.ones((h,w,3),np.float32); y=int(rng.integers(20,70)); m=int(rng.integers(20,60)); lh=int(rng.integers(10,26)); ink=rng.uniform(.05,.6)
        if r<.95:
            while y<h-30:
                k=rng.random()
                if k<.06 and y<h-190:
                    c=rng.uniform(.1,1,3); cv2.rectangle(p,(m,y),(w-m,y+int(rng.integers(50,150))),tuple(map(float,c)),-1 if rng.random()<.5 else 2); y+=160; continue
                if k<.8:
                    e=w-m if rng.random()<.7 else int(rng.uniform(m+40,w-m)); xs=np.arange(m,e,int(rng.integers(5,11)))
                    for x in xs: cv2.rectangle(p,(int(x),y),(int(x)+int(rng.integers(2,6)),y+int(lh*.5)),(ink,ink,ink),-1 if rng.random()<.4 else 1)
                y+=lh
        if rng.random()<.25: p*=np.array(rng.uniform(.75,1,3),np.float32)
        if rng.random()<.12: cv2.rectangle(p,(8,8),(w-8,h-8),(ink,ink,ink),2)
    return p
def quad(rng,big=None):
    """corners in a W0xH0 frame"""
    asp=rng.choice([1.414,1.414,1.414,1.29,1/1.414,rng.uniform(.6,2.2)]); area=rng.uniform(.3,1.0) if big is None else big
    h=np.sqrt(area*W0*H0*asp); w=h/asp; k=min(1,W0*1.08/w,H0*1.08/h); w*=k; h*=k
    q=np.array([[-w,-h],[w,-h],[w,h],[-w,h]],np.float32)/2; q+=rng.normal(0,.035,(4,2))*[w,h]
    if rng.random()<.6: t=rng.uniform(-.13,.13); q[0,0]-=t*w; q[1,0]+=t*w
    a=np.deg2rad(rng.normal(0,7) if rng.random()<.8 else rng.uniform(-45,45)); c,s=np.cos(a),np.sin(a); q=q@np.array([[c,s],[-s,c]])
    return (q+[W0/2+rng.normal(0,.05)*W0,H0/2+rng.normal(0,.05)*H0]).astype(np.float32)
def lay(rng,im,q,p,lum,tint,shadow=True):
    h,w=p.shape[:2]; K=2                                      # draw at 1x with antialiasing through float coverage
    n=9; bend=rng.normal(0,.012) if rng.random()<.5 else 0
    M=cv2.getPerspectiveTransform(np.array([[0,0],[w,0],[w,h],[0,h]],np.float32),q)
    a=np.ones((h,w),np.float32); Mi=np.linalg.inv(M)
    yy,xx=np.mgrid[0:H0,0:W0].astype(np.float32); d=Mi[2,0]*xx+Mi[2,1]*yy+Mi[2,2]; u=(Mi[0,0]*xx+Mi[0,1]*yy+Mi[0,2])/d; v=(Mi[1,0]*xx+Mi[1,1]*yy+Mi[1,2])/d
    if bend: v=v+bend*h*np.sin(np.pi*np.clip(u/w,-.2,1.2)); u=u+rng.normal(0,.006)*w*np.sin(np.pi*np.clip(v/h,-.2,1.2))
    u=u.astype(np.float32); v=v.astype(np.float32)
    tex=cv2.remap(p,u,v,cv2.INTER_AREA if False else cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
    al=cv2.remap(np.pad(a,1),u+1,v+1,cv2.INTER_LINEAR,borderValue=0)
    if rng.random()<.07:                                      # dog-ear / curled corner
        i=rng.integers(4); r=rng.uniform(.04,.12)*W0; c=q[i]; A=c+(q[(i+1)%4]-c)*r/np.linalg.norm(q[(i+1)%4]-c); B=c+(q[(i+3)%4]-c)*r/np.linalg.norm(q[(i+3)%4]-c)
        cv2.fillPoly(tex,[np.int32([A,B,(A+B)-c])],(rng.uniform(.7,.95),)*3)
    sh=np.ones((H0,W0),np.float32)
    for _ in range(rng.choice([0,0,1,2])):                    # folds
        t=np.deg2rad(rng.choice([0,90])+rng.normal(0,3)); dd=(xx-W0*rng.uniform(.3,.7))*np.cos(t)+(yy-H0*rng.uniform(.3,.7))*np.sin(t); sh*=1-rng.uniform(.02,.16)*np.exp(-np.abs(dd)/rng.uniform(3,40))*(dd>0)-rng.uniform(0,.12)*(dd>0)
    if shadow and rng.random()<.75:
        o=rng.normal(0,5,2); s=cv2.GaussianBlur(np.roll(al,(int(o[1]),int(o[0])),(0,1)),(0,0),rng.uniform(1.2,9)); im*=(1-rng.uniform(.1,.6)*s)[...,None]
    col=tex*lum*tint[None,None]*sh[...,None]; im[:]=im*(1-al[...,None])+col*al[...,None]
    return al
BG=[wood,wood,flat,speck,tiles]
def sample(rng):
    bg=BG[rng.integers(len(BG))](rng,H0,W0)
    if rng.random()<.12: bg=cv2.resize(PHOTOS[rng.integers(len(PHOTOS))],(W0,H0)).astype(np.float32); bg=cv2.GaussianBlur(bg,(0,0),rng.uniform(4,14))
    im=np.clip(bg,3,250).astype(np.float32).copy(); lum=rng.uniform(140,252) if rng.random()<.8 else rng.uniform(80,150); tint=np.array([1+rng.uniform(-.12,.08),1,1+rng.uniform(-.06,.1)],np.float32)
    q=quad(rng)
    for _ in range(rng.choice([0,0,1,1,2,3])):                # other sheets under / beside
        if rng.random()<.5: q2=q+rng.normal(0,9,(4,2)).astype(np.float32)+rng.normal(0,14,2).astype(np.float32)
        else: q2=quad(rng,rng.uniform(.1,.6))+np.float32(rng.choice([-1,1],2)*[W0*rng.uniform(.3,.8),H0*rng.uniform(.0,.8)])
        lay(rng,im,q2,page(rng),lum*rng.uniform(.8,1.04),tint)
    al=lay(rng,im,q,page(rng),lum,tint)
    mask=al.copy()
    for _ in range(rng.choice([0,0,0,1,2])):                  # pen / hand / box lying over an edge
        i=rng.integers(4); c=q[i]+(q[(i+1)%4]-q[i])*rng.random()+rng.normal(0,14,2); t=rng.uniform(0,6.28); L=rng.uniform(20,90); th=int(rng.integers(4,26)); col=tuple(map(float,rng.uniform(5,235,3)))
        cv2.line(im,tuple(np.int32(c-[L*np.cos(t),L*np.sin(t)])),tuple(np.int32(c+[L*np.cos(t),L*np.sin(t)])),col,th,cv2.LINE_AA)
    yy,xx=np.mgrid[0:H0,0:W0].astype(np.float32); im*=(1+rng.normal(0,.22)*(xx/W0-.5)+rng.normal(0,.22)*(yy/H0-.5))[...,None]
    if rng.random()<.35:                                      # cast shadow of phone / hand
        m=np.zeros((H0,W0),np.float32); cv2.fillPoly(m,[np.int32(rng.uniform(-.2,1.2,(4,2))*[W0,H0])],1.); im*=1-rng.uniform(.1,.5)*cv2.GaussianBlur(m,(0,0),rng.uniform(3,25))[...,None]
    if rng.random()<.1: cx,cy=rng.uniform(0,W0),rng.uniform(0,H0); im+=rng.uniform(30,120)*np.exp(-((xx-cx)**2+(yy-cy)**2)/(2*rng.uniform(15,60)**2))[...,None]
    im=cv2.resize(im,(S,S),interpolation=cv2.INTER_AREA); mask=cv2.resize(mask,(S,S),interpolation=cv2.INTER_AREA)
    if rng.random()<.5: im=cv2.GaussianBlur(im,(0,0),rng.uniform(.3,1.3))
    im=np.clip(im*rng.uniform(.7,1.15)+rng.normal(0,rng.uniform(0,6),im.shape),0,255).astype(np.uint8)
    if rng.random()<.5: im=cv2.imdecode(cv2.imencode('.jpg',im,[1,int(rng.integers(30,90))])[1],1)
    if rng.random()<.5: im=im[:,::-1].copy(); mask=mask[:,::-1].copy()
    return im,(mask*255).astype(np.uint8)
if __name__=='__main__':
    import time; rng=np.random.default_rng(3); t=time.time(); A=[sample(rng) for _ in range(24)]; print((time.time()-t)/24)
    T=[np.where(cv2.morphologyEx((m>127).astype(np.uint8),cv2.MORPH_GRADIENT,np.ones((3,3)))[...,None]>0,np.uint8([0,0,255]),i) for i,m in A]
    cv2.imwrite('s.jpg',np.vstack([np.hstack(T[k:k+8]) for k in range(0,24,8)]))
