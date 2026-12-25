import v4,train,torch,cv2,numpy as np
a=torch.load('v8.pt'); b=torch.load('v9.pt'); num=[(46,88,64,112),(48,158,66,178),(48,206,66,226),(48,264,66,286),(46,330,66,352)]
def lab(n): return cv2.imread(f'lab/{n}.png',0),cv2.imread(f'lab/{n}_ink.png',0)>0
for al in (.6,.8,1):
    sd={k:(v*(1-al)+b[k]*al if v.dtype.is_floating_point else b[k]) for k,v in a.items()}; n=v4.Net(); n.load_state_dict(sd); n.eval(); L={}
    for k in ('n04','n11','n10'):
        im=cv2.imread(f'pages/{k}.png'); h,w=im.shape[0]//32*32,im.shape[1]//32*32
        with torch.no_grad(): L[k]=n(train.to_t(im[:h,:w]))[0].numpy()
    for tp,tr in ((0,0),(-1,0),(-1,-.5),(-2,0),(-1.5,-1)):
        o=[]
        for k in ('n04','n11'):
            l,i=lab(k); g=L[k]; e=(g[0]>tp)&(g[1]<tr); l,i=l[:e.shape[0],:e.shape[1]],i[:e.shape[0],:e.shape[1]]; o+= [e[i&(l==1)].mean(),e[i&(l==0)].mean()]
        g=L['n10']; e=(g[0]>tp)&(g[1]<tr); _,i=lab('n10'); q=np.mean([e[b_:y,a_:x][i[b_:y,a_:x]].mean() for a_,b_,x,y in num]); print(al,tp,tr,'pen %.3f %.3f  hurt %.4f %.4f  numbers lost %.2f'%(o[0],o[2],o[1],o[3],q))
