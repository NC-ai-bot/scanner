# slashes through option letters: found as long straight diagonals in the mixed boxes (plus a hand-made list for n10). code 5 = pen for sure, print unknown
import v4,train,torch,cv2,numpy as np,os,data,json
n=v4.Net(); n.load_state_dict(torch.load('v4c.pt')); n.eval(); os.makedirs('lab3',exist_ok=True); o=[]
HAND={'n10':[(373,92,401,114),(36,619,83,631),(34,655,92,672),(589,919,603,935),(661,919,678,937),(751,920,769,937),(482,1127,504,1157),(546,1131,571,1169),(536,1205,579,1237),(836,1205,872,1250)]}
for k in data.TRAIN:
    im=cv2.imread(f'pages/{k}.png'); lab=cv2.imread(f'lab/{k}.png',0); ink=(cv2.imread(f'lab/{k}_ink.png',0)>0).astype(np.uint8); H,W=lab.shape; h,w=H//32*32,W//32*32
    with torch.no_grad(): lg=n(train.to_t(im[:h,:w]))[0].numpy()
    pen=np.zeros((H,W),np.float32); pen[:h,:w]=1/(1+np.exp(-lg[0])); prt=np.zeros((H,W),np.float32); prt[:h,:w]=1/(1+np.exp(-lg[1])); l=lab.copy(); l[(lab==0)&(ink>0)&(pen>.08)]=2; seg=list(HAND.get(k,[]))
    for x0,y0,x1,y1 in json.load(open(f'labels/{k}.json'))['M']:
        a,b,c,d=max(0,x0-14),max(0,y0-14),min(W,x1+14),min(H,y1+14); z=l[b:d,a:c]; z[(z==0)&(ink[b:d,a:c]>0)]=2
        L=cv2.HoughLinesP(ink[b:d,a:c]*255,1,np.pi/120,14,minLineLength=21,maxLineGap=3)
        for q in ([] if L is None else L.reshape(-1,4)):
            ang=abs(np.degrees(np.arctan2(q[3]-q[1],q[2]-q[0])))
            if 18<ang<72 or 108<ang<162: seg.append((q[0]+a,q[1]+b,q[2]+a,q[3]+b))
    for x0,y0,x1,y1 in seg:
        m=np.zeros((H,W),np.uint8); cv2.line(m,(int(x0),int(y0)),(int(x1),int(y1)),1,3 if k!='n10' else 7); l[(m>0)&(ink>0)&(l!=1)]=5
    keep=(l==2)&(ink>0)&(prt>.6)&(pen<.15)&(lab!=1); l[keep]=3   # letters beside the stroke are print and must stay
    cv2.imwrite(f'lab3/{k}.png',l); print(int(keep.sum()),end=' '); print(k,'slashes',len(seg),int((l==5).sum())); C=im.copy(); C[l==1]=(0,0,255); C[l==2]=(0,200,255); C[l==5]=(255,0,200); C[l==3]=(0,150,0); o.append(C[300:900,60:860] if k!='n10' else C[800:1350,60:860][:600])
o[7]=cv2.copyMakeBorder(o[7],0,600-o[7].shape[0],0,0,0); cv2.imwrite('/home/claude/test/relab.jpg',np.vstack([np.hstack(o[:2]),np.hstack([o[5],o[7]])]))
