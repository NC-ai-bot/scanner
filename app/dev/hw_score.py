import cv2,sys,numpy as np
def ink(im):
    g=cv2.cvtColor(im,cv2.COLOR_BGR2GRAY).astype(np.float32); bg=cv2.GaussianBlur(cv2.morphologyEx(g,cv2.MORPH_CLOSE,np.ones((21,21),np.uint8)),(0,0),8); return g/np.maximum(bg,1)
d=sys.argv[1]; T=[]
for n in sys.argv[2:]:
    a=cv2.imread(f'/home/claude/ml/pages/{n}.png'); b=cv2.resize(cv2.imread(f'{d}/{n}.jpg'),(a.shape[1],a.shape[0])); lab=cv2.imread(f'/home/claude/ml/lab/{n}.png',0); I=cv2.imread(f'/home/claude/ml/lab/{n}_ink.png',0)>0; q=ink(b)
    H=I&(lab==1); P=I&(lab==0); P2=cv2.erode(P.astype(np.uint8),np.ones((2,2)))>0
    r=(100*(q[H]>.86).mean(),100*(q[P2]>.88).mean()); T.append(r); print(n,'pen removed %.1f%%  print hurt %.2f%%'%r)
print('mean %.1f %.2f'%tuple(np.mean(T,0)))
