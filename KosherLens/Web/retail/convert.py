import hashlib
with open("products.pt","rb") as f:
 if hashlib.file_digest(f,"sha256").hexdigest()!="b2c550e465088ec066863a0a2cf44243e3bd50d8b152d05b7a1e547549298511":raise ValueError("Wrong products.pt")
import pickle,io,zipfile,numpy as np,collections
z=zipfile.ZipFile("products.pt")
root=z.namelist()[0].split('/')[0]+'/'
class State:
 def __init__(self,*args): self.args=args
 def __getattr__(self,k):
  for d in ['_modules','_parameters','_buffers']:
   if k in vars(self).get(d,{}):return vars(self)[d][k]
  raise AttributeError(k)
 def __getitem__(self,i):return self._modules[str(i)]
class Safe(pickle.Unpickler):
 def find_class(self,m,n):
  if m=='collections' and n=='OrderedDict':return collections.OrderedDict
  if m=='torch' and n.endswith('Storage'):return {'HalfStorage':'f2','FloatStorage':'f4','LongStorage':'i8','DoubleStorage':'f8','BoolStorage':'?'}[n]
  if m=='torch._utils' and n=='_rebuild_tensor_v2':return lambda t,off,size,stride,*args: t[off:off+int(np.prod(size))].reshape(size)
  if m=='torch._utils' and n=='_rebuild_parameter':return lambda t,*args:t
  return type(n,(State,),{})
 def persistent_load(self,t):
  _,dtype,key,_,_=t
  return np.frombuffer(z.read(root+'data/'+key),dtype)
ck=Safe(io.BytesIO(z.read(root+'data.pkl'))).load()
model=ck['model'].model
print(ck['model'].names)
for k,m in model._modules.items():print(k,type(m).__name__,m.f,list(m._modules))
import onnx
from onnx import helper as H,numpy_helper as N
nodes=[];weights=[];outputs=[]
def op(name,*args,n=1,**kw):
 out=[f'v{len(nodes)}_{i}' for i in range(n)]
 nodes.append(H.make_node(name,list(args),out,**kw))
 return out[0] if n==1 else out
def const(a):
 k='a'+str(len(weights))
 weights.append(N.from_array(np.array(a),k))
 return k
def conv(m,x):
 bn=getattr(m,'bn',None)
 c=m.conv if bn else m
 a=c.weight.astype('f')
 b=c.bias if c.bias is not None else np.zeros(len(a),'f')
 if bn:
  scale=bn.weight.astype('f')/np.sqrt(bn.running_var.astype('f')+bn.eps)
  b=(b-bn.running_mean)*scale+bn.bias
  a*=scale[:,None,None,None]
 w=op('Cast',const(a.astype('e')),to=1)
 y=op('Conv',x,w,const(b.astype('f')),pads=list(c.padding)*2,strides=list(c.stride),group=c.groups)
 return op('Mul',y,op('Sigmoid',y)) if bn else y
def cat(xs):return op('Concat',*xs,axis=1)
def info(x,s):return H.make_tensor_value_info(x,1,s)
size=640
vs=['images']
for i,m in enumerate(model._modules.values()):
 x=vs[-1];t=type(m).__name__
 if t=='Conv':y=conv(m,x)
 elif t=='C2f':
  xs=op('Split',conv(m.cv1,x),n=2,axis=1)
  for b in m.m._modules.values():
   v=conv(b.cv2,conv(b.cv1,xs[-1]))
   xs.append(op('Add',v,xs[-1]) if b.add else v)
  y=conv(m.cv2,cat(xs))
 elif t=='SPPF':
  xs=[conv(m.cv1,x)]
  for _ in range(3):xs.append(op('MaxPool',xs[-1],kernel_shape=[5,5],pads=[2]*4))
  y=conv(m.cv2,cat(xs))
 elif t=='Upsample':y=op('Resize',x,'',const(np.array([1,1,2,2],'f')),mode='nearest',coordinate_transformation_mode='asymmetric',nearest_mode='floor')
 elif t=='Concat':y=cat([vs[k+1] if k>=0 else x for k in m.f])
 elif t=='Detect':
  for j,k in enumerate(m.f):
   heads=[]
   for branch in [m.cv2[j],m.cv3[j]]:
    x=vs[k+1]
    for b in branch._modules.values():x=conv(b,x)
    heads.append(x)
   n=size//(8<<j)
   outputs.append(info(cat(heads),[1,65,n,n]))
  break
 else:raise ValueError(t)
 vs.append(y)
net=H.make_model(H.make_graph(nodes,'Shelf',[info('images',[1,3,size,size])],outputs,weights),opset_imports=[H.make_opsetid('',15)])
net.ir_version=8
onnx.checker.check_model(net)
model=net.SerializeToString()
mid=len(model)//2
for i,part in enumerate((model[:mid],model[mid:])):
 with open(f'shelf.onnx.part{i:02}', 'wb') as out:out.write(part)
