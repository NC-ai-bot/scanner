import torch,base64,json,train,io,sys
n=train.Net(); n.load_state_dict(torch.load('p.pt')); n.eval()
torch.onnx.export(n,torch.zeros(1,3,256,256),'p.onnx',input_names=['input'],output_names=['out'],opset_version=17,dynamo=False)
b=open('p.onnx','rb').read(); json.dump({'b64':base64.b64encode(b).decode()},open('/home/claude/app2/www/lib/paper.model.json','w')); print(len(b))
