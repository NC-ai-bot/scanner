# answers written over the question number had swallowed the number into the handwriting label. In the number column nothing is taught as pure pen unless it is well clear of the number
import cv2,numpy as np,torch,v4,train,data,os
n=v4.Net(); n.load_state_dict(torch.load('v6.pt')); n.eval(); o=[]
NUM=[(44,88,64,112),(44,158,66,178),(44,206,66,226),(44,264,66,286),(44,330,66,352),(26,718,46,738),(26,782,46,804),(26,864,58,886),(30,916,58,938),(34,956,62,980),(32,1016,60,1038),(32,1128,58,1152),(30,1180,58,1202)]
for k in data.TRAIN:
    im=cv2.imread(f'pages/{k}.png'); l=cv2.imread(f'lab3/{k}.png',0); ink=cv2.imread(f'lab/{k}_ink.png',0)>0; H,W=l.shape; h,w=H//32*32,W//32*32
    with torch.no_grad(): lg=torch.sigmoid(n(train.to_t(im[:h,:w]))[0]).numpy()
    pr=np.zeros((H,W),np.float32); pr[:h,:w]=lg[1]; c=(l==1)&(cv2.dilate((pr>.25).astype(np.uint8),np.ones((3,3),np.uint8))>0); l[c]=2
    if k=='n10':
        for a,b,x,y in NUM: z=l[b:y,a:x]; z[z==1]=2
    cv2.imwrite(f'lab3/{k}.png',l); print(k,int(c.sum()))
    if k=='n10': v=im.copy(); v[l==1]=(0,0,255); v[l==2]=(0,200,255); v[l==3]=(0,150,0); cv2.imwrite('/home/claude/test/num.jpg',cv2.resize(np.hstack([v[80:700,20:330],v[680:1300,20:330]]),None,fx=2,fy=2))
