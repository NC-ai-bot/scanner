import torch,v10,sys,onnx,numpy as np,json,base64,onnxruntime as ort
from onnx import numpy_helper as nh, helper as h, TensorProto as T
n=v10.Net(); n.load_state_dict(torch.load(sys.argv[1])); n.eval()
torch.onnx.export(n,torch.rand(1,3,256,320),'v10.onnx',input_names=['input'],output_names=['o'],dynamic_axes={'input':{2:'h',3:'w'},'o':{2:'h',3:'w'}},opset_version=17,dynamo=False)
m=onnx.load('v10.onnx'); g=m.graph; keep=[]; casts=[]
for t in list(g.initializer):
    a=nh.to_array(t)
    if a.dtype==np.float32 and a.size>64: keep.append(nh.from_array(a.astype(np.float16),t.name+'_h')); casts.append(h.make_node('Cast',[t.name+'_h'],[t.name],to=T.FLOAT))
    else: keep.append(t)
del g.initializer[:]; g.initializer.extend(keep); ns=list(g.node); del g.node[:]; g.node.extend(casts+ns); onnx.checker.check_model(m); b=m.SerializeToString()
x=np.random.rand(1,3,320,256).astype(np.float32); p=ort.InferenceSession('v10.onnx').run(None,{'input':x})[0]; q=ort.InferenceSession(b).run(None,{'input':x})[0]; print('diff',abs(p-q).max(),len(b),p.shape)
json.dump({'b64':base64.b64encode(b).decode()},open('/home/claude/app2/www/lib/hw.model.json','w'))
