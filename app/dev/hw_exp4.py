import torch,v4,json,base64,sys
n=v4.Net(); n.load_state_dict(torch.load(sys.argv[1])); n.eval()
torch.onnx.export(n,torch.rand(1,3,256,320),'v4.onnx',input_names=['input'],output_names=['o'],dynamic_axes={'input':{2:'h',3:'w'},'o':{2:'h',3:'w'}},opset_version=17,dynamo=False)
from onnxconverter_common import float16
import onnx
m=float16.convert_float_to_float16(onnx.load('v4.onnx'),keep_io_types=True) if '--f16' in sys.argv else onnx.load('v4.onnx')
b=m.SerializeToString(); json.dump({'b64':base64.b64encode(b).decode()},open('/home/claude/app2/www/lib/hw.model.json','w')); print(len(b))
