import cv2,sys,numpy as np
d=sys.argv[1]
for n in sys.argv[2:]:
    a=cv2.imread(f'/home/claude/ml/pages/{n}.png'); H,W=a.shape[:2]; b=cv2.cvtColor(cv2.resize(cv2.imread(f'{d}/{n}.jpg'),(W,H),interpolation=cv2.INTER_AREA),cv2.COLOR_BGR2GRAY).astype(np.float32); l=cv2.imread(f'/home/claude/ml/lab4_5/{n}.png',0)
    def rel(g): bg=cv2.GaussianBlur(cv2.morphologyEx(g,cv2.MORPH_CLOSE,np.ones((21,21),np.uint8)),(0,0),6); return 1-g/np.maximum(bg,1)
    s=rel(cv2.cvtColor(a,cv2.COLOR_BGR2GRAY).astype(np.float32)); q=rel(b); far=cv2.dilate((l==3).astype(np.uint8),np.ones((5,5),np.uint8))==0; ink=s>.2
    if n=='n04': ink[:,:88]=False
    A=(l==1)&ink&far; B=(l==5)&ink&far; C=(l==3)&(s>.3)&(cv2.dilate(((l==5)|(l==1)).astype(np.uint8),np.ones((3,3),np.uint8))==0)
    print(n,'writing left %.1f%%  circles/slashes left %.1f%%  print lost %.2f%%'%tuple(100*x for x in((q[A]>.15).mean(),(q[B]>.15).mean() if B.sum() else 0,(q[C]<.12).mean())),int(B.sum()))
