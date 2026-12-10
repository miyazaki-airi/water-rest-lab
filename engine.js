import {loadPyodide} from './runtime/pyodide.mjs';
import {unlock,readAsset} from './codec.js';
let py,key,ready,queue=Promise.resolve();
const root='/station', persistent='/water-rest-lab-records-v1';
const sync=read=>new Promise((resolve,reject)=>py.FS.syncfs(read,e=>e?reject(e):resolve()));
const text=b=>new TextDecoder().decode(b);
async function start(msg){
 key=await unlock(msg.key);
 py=await loadPyodide({indexURL:new URL('./runtime/',location.href).href});
 await py.loadPackage('sqlite3');
 const fs=py.FS;
 fs.mkdirTree(persistent);fs.mount(fs.filesystems.IDBFS,{},persistent);await sync(true);
 fs.mkdirTree(root+'/site');fs.mkdirTree(persistent+'/materials/盲听候选');fs.mkdirTree(persistent+'/materials/盲听评分');
 fs.symlink(persistent+'/materials',root+'/materials');fs.symlink(persistent+'/db',root+'/实验记录');
 fs.mkdirTree(persistent+'/db');
 for(const [path,v] of Object.entries(msg.files))fs.writeFile(root+'/'+path,v);
 await py.runPythonAsync(`import sys,os,io,json,types
sys.path.insert(0,'/station')
import server, runpy
server.init()
class Bridge:
    route=server.Handler.route
    safe_host=lambda self:True
    def file(self,path):
        if not path.is_file(): return self.send('文件不存在','text/plain',404)
        self.send(path.read_bytes(), server.mimetypes.guess_type(path.name)[0] or 'application/octet-stream')
    def send(self,value,kind='application/json; charset=utf-8',code=200,name=None):
        if isinstance(value,(dict,list)): value=server.encode(value)
        self.reply=(value.encode() if isinstance(value,str) else value,kind,code)
def invoke(path,method,raw,name):
    b=Bridge();b.path=path;b.headers={'Host':'localhost','Origin':'http://localhost','Content-Type':'application/json','Content-Length':str(len(raw)),'X-Filename':name}
    b.rfile=io.BytesIO(raw);b.server=types.SimpleNamespace(server_port=80)
    if method=='GET':server.Handler.do_GET(b)
    else:server.Handler.do_POST(b)
    return b.reply
def merge_rating(data):
    import csv
    rows=list(csv.DictReader(io.StringIO(data.lstrip('\\ufeff'))))
    for r in rows:
        for k in ('order','change','pleasant'):r[k]=int(r[k])
    if not rows:raise ValueError('文件为空')
    with server.connect() as db:
        server.Handler.route(Bridge(),db,'/api/rate',{'id':rows[0]['listener'],'ratings':rows})
`);
 await sync(false)
}
async function loadClips(){
 for(let i=1;i<=9;i++){
   const id='R'+String(i).padStart(2,'0'),path=persistent+'/materials/盲听候选/'+id+'.wav';
   if(!py.FS.analyzePath(path).exists){let raw;try{raw=await readAsset(id,key)}catch(error){throw Error(id+' 载入失败：'+error.message)}py.FS.writeFile(path,new Uint8Array(raw))}
 }
}
async function dispatch(msg){
 if(msg.path==='/api/lock')await loadClips();
 if(msg.path==='/api/analyze'){
   if(!py.runPython("bool(server.setting(server.connect(),'closed'))"))throw Error('请先结束正式采集。');
   if(!py.runPython("bool(server.setting(server.connect(),'analysis'))"))await (await import('./acoustics.js')).analyze(py);
   await sync(false);return {bytes:new TextEncoder().encode('{}').buffer,kind:'application/json',code:200};
 }
 if(msg.path==='/api/import-ratings'){
    const merge=py.globals.get('merge_rating');try{merge(text(msg.bytes))}finally{merge.destroy()}
    await sync(false);return {bytes:new TextEncoder().encode('{}').buffer,kind:'application/json',code:200}
 }
 const call=py.globals.get('invoke');const input=py.toPy(new Uint8Array(msg.bytes||0));let out;
 try{out=call(msg.path,msg.method,input,msg.filename||'polar.csv');const [b,kind,code]=out.toJs();
 if(msg.method!=='GET')await sync(false);
 return {bytes:b.slice().buffer,kind,code}
 }finally{out?.destroy();input?.destroy?.();call.destroy()}
}
self.onmessage=e=>{
 const msg=e.data;if(msg.type==='start'){ready=start(msg);ready.then(()=>postMessage({boot:true}),err=>postMessage({boot:false,error:String(err)}));return}
 queue=queue.then(async()=>{await ready;const v=await dispatch(msg);postMessage({id:msg.id,...v},[v.bytes])}).catch(err=>postMessage({id:msg.id,error:err.message||String(err)}))
};
