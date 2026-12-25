import v4,train,torch,cv2,numpy as np
a=torch.load('v5.pt'); b=torch.load('v6.pt'); im=cv2.imread('pages/n11.png'); im4=cv2.imread('pages/n04.png'); R=[]
def crop(x,k): return x[60:290,90:1000] if k==11 else x[140:360,160:900]
def run(sd,im):
    n=v4.Net(); n.load_state_dict(sd); n.eval(); h,w=im.shape[0]//32*32,im.shape[1]//32*32
    with torch.no_grad(): return n(train.to_t(im[:h,:w]))[0].numpy()
def er(im,lg,rule):
    m=rule(lg).astype(np.uint8); m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,np.ones((2,2),np.uint8)); keep=(lg[1]>0)&~rule(lg); d=cv2.dilate(m,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(5,5))); d[keep]=0; o=im.copy(); bg=cv2.medianBlur(cv2.morphologyEx(im,cv2.MORPH_CLOSE,np.ones((21,21),np.uint8)),21); s=o[:d.shape[0],:d.shape[1]]; s[d>0]=bg[:d.shape[0],:d.shape[1]][d>0]; return o
rules={'strict':lambda l:(l[0]>0)&(l[1]<0),'diff':lambda l:(l[0]>0)&(l[1]<l[0]*.5),'d1':lambda l:(l[0]>0)&(l[1]<l[0]-0)}
for al in (0,.5,1):
    sd={k:(v*(1-al)+b[k]*al if v.dtype.is_floating_point else b[k]) for k,v in a.items()}; l=run(sd,im); l4=run(sd,im4)
    for r in rules:
        lab=cv2.imread('lab/n11.png',0)[:l.shape[1],:l.shape[2]]; ink=cv2.imread('lab/n11_ink.png',0)[:l.shape[1],:l.shape[2]]>0; e=rules[r](l); e4=rules[r](l4); L4=cv2.imread('lab/n04.png',0)[:l4.shape[1],:l4.shape[2]]; I4=cv2.imread('lab/n04_ink.png',0)[:l4.shape[1],:l4.shape[2]]>0
        print(al,r,'n11 %.3f %.4f'%(e[ink&(lab==1)].mean(),e[ink&(lab==0)].mean()),'n04 %.3f %.4f'%(e4[I4&(L4==1)].mean(),e4[I4&(L4==0)].mean()))
        x=crop(er(im,l,rules[r]),11).copy(); cv2.putText(x,f'{al} {r}',(5,225),0,.7,(0,0,255),2); R.append(x)
cv2.imwrite('/home/claude/test/soup.jpg',np.vstack([np.hstack(R[i:i+3]) for i in (0,3,6)]))
