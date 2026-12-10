import {unlock,readAsset,keyBytes} from './codec.js';
const rootURL=new URL('./',import.meta.url);
const formalStation=location.pathname.replace(/\/+$/,'').endsWith('/formal');
window.formalStation=formalStation;
const sessionName='water-rest-gh-'+(formalStation?'formal':'staff');
const initial=new URLSearchParams(location.hash.slice(1)),provided=initial.get('invite');
const invitation=provided||sessionStorage.getItem(sessionName);
const loadmsg=document.querySelector('#loadmsg');
let worker,locked,reqId=0;
const waits=new Map(),nativeFetch=window.fetch.bind(window);
const bytesToString=b=>new TextDecoder().decode(b);
async function main(){
 if(!invitation){addEventListener('hashchange',()=>{if(new URLSearchParams(location.hash.slice(1)).has('invite'))location.reload()});return}
 if(provided){history.replaceState(null,'',location.pathname+location.search+(formalStation?'#formal':'#home'))}
 loadmsg.textContent='正在打开组内实验站…';
 const key=await unlock(invitation), pack=JSON.parse(bytesToString(await readAsset('station',key)));
 sessionStorage.setItem(sessionName,invitation);
 async function downloadPaper(name,ext){
   const b=await readAsset(name,key),a=document.createElement('a');
   a.href=URL.createObjectURL(new Blob([b],{type:ext==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}));
   a.download='闻水之乐_组内实验方案.'+ext;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 }
 const files=document.createElement('div');files.style.cssText='display:flex;gap:16px;margin-top:16px';
 for(const [label,name,ext] of [['下载实验方案 PDF','paper','pdf'],['下载 Word','word','docx']]){
   const a=document.createElement('button');a.textContent=label;a.style.cssText='background:#e6eefb;border:0;border-radius:16px;color:#234568;padding:12px;cursor:pointer';
   a.onclick=()=>downloadPaper(name,ext).catch(()=>{loadmsg.textContent='文件下载失败，请重试。'});files.append(a)}
 if(!formalStation)loadmsg.after(files);
 const claim=new Promise(resolve=>{if(!navigator.locks){resolve(true);return}
 navigator.locks.request('water-rest-db-v1',{ifAvailable:true},async lock=>{resolve(!!lock);if(lock)await new Promise(r=>{locked=r})}).catch(()=>resolve(false))});
 if(!await claim)throw Error('请关闭本浏览器已打开的主试工作台或正式实验标签页，再刷新此页。');
 worker=new Worker(new URL('./engine.js',import.meta.url),{type:'module'});
 const online=new Promise((resolve,reject)=>{
 worker.onerror=e=>reject(Error(e.message||'引擎加载失败'));
 worker.onmessage=({data:m})=>{if('boot' in m){m.boot?resolve():reject(Error(m.error));return}
 const pair=waits.get(m.id);if(!pair)return;waits.delete(m.id);
 if(m.error)pair[1](Error(m.error));else pair[0](new Response(m.bytes,{status:m.code,headers:{'Content-Type':m.kind}}))
 }});
 worker.postMessage({type:'start',key:pack.mediaKey,files:pack.python});loadmsg.textContent='正在载入实验环境（首次约 14 MB）…';await online;
 const assetCache=new Map(),audioKey=await unlock(pack.mediaKey);
 async function memberAsset(name,type){if(!assetCache.has(name)){let u=readAsset(name,/^R\d{2}$/.test(name)?audioKey:key).then(b=>URL.createObjectURL(new Blob([b],{type})));assetCache.set(name,u);u.catch(()=>assetCache.delete(name))}
 return assetCache.get(name)}
 window.memberAsset=memberAsset;
 function backend(path,method,bytes,filename){let id=++reqId;return new Promise((res,rej)=>{waits.set(id,[res,rej]);worker.postMessage({id,path,method,bytes,filename},bytes?[bytes]:[])})}
 window.fetch=async(input,opt={})=>{const u=new URL(typeof input==='string'?input:input.url,location.href);
 if(u.origin!==location.origin)return nativeFetch(input,opt);const p=u.pathname;
 if(p.startsWith('/clip/'))return nativeFetch(await memberAsset(p.slice(6),'audio/wav'));
 if(p in pack.pages)return new Response(pack.pages[p]);
 if(/^\/(?:api\/|export\/|analysis\/|sound\/|sources\.csv)/.test(p)){
  let body=opt.body,bytes=body==null?undefined:body instanceof Blob?await body.arrayBuffer():typeof body==='string'?new TextEncoder().encode(body).buffer:body;
  return backend(p,opt.method||'GET',bytes,opt.headers?.['X-Filename'])}
 return nativeFetch(input,opt)};
 const makeModule=s=>URL.createObjectURL(new Blob([s],{type:'text/javascript'}));
 const url=makeModule(pack.common);
 const ex=makeModule(pack.experiment.replace("'./common.js'",JSON.stringify(url)));
 const app=makeModule(pack.app.replace("'./common.js'",JSON.stringify(url)).replace("'./experiment.js'",JSON.stringify(ex)));
 const cover=await memberAsset('cover','image/jpeg');
 const style=document.createElement('style');style.textContent=pack.css.replace("'/cover.jpg'",JSON.stringify(cover));document.head.append(style);
 document.body.innerHTML=pack.body;
 if(formalStation){
   document.querySelector('header').remove();document.querySelector('footer').remove();
   const css=document.createElement('style');css.textContent='a[href^="#"]{display:none!important}';document.head.append(css);
 }
 function groupLink(entry){
   const path=entry==='blind'?'blind/':entry==='formal'?'formal/':'';
   return new URL(path,rootURL).href+'#invite='+(entry==='blind'?pack.mediaKey:invitation)
 }
 async function copyLink(link,button){try{await navigator.clipboard.writeText(link);button.textContent='已复制'}catch{prompt('请复制完整邀请链接',link)}}
 
 window.mediaSource=async (selector,path)=>{const a=typeof selector==='string'?document.querySelector(selector):selector;if(!a)return;
   try{a.src=path.startsWith('/clip/')?await memberAsset(path.slice(6),'audio/wav'):URL.createObjectURL(await(await fetch(path)).blob())}catch{a.insertAdjacentText('afterend','录音加载失败，请刷新页面重试。')}};
 const observer=new MutationObserver(()=>{
   const hero=document.querySelector('.hero .actions');
   if(hero&&!hero.dataset.invite){
     const panel=document.createElement('section');panel.className='panel';panel.dataset.invite='true';panel.style.marginTop='18px';
     const heading=document.createElement('h2');heading.textContent='实验入口';panel.append(heading);
     for(const [entry,label,what] of [['blind','独立盲听','发给盲评者'],['formal','正式实验','主试电脑现场打开']]){
       const row=document.createElement('div');row.className='row';const d=document.createElement('div');const a=document.createElement('a');
       a.href=groupLink(entry);a.textContent=label;const sub=document.createElement('small');sub.textContent=what;d.append(a,sub);
       const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent='复制链接';b.onclick=()=>copyLink(a.href,b);row.append(d,b);panel.append(row)
     }
     hero.dataset.invite='true';hero.closest('section').after(panel);
     const share=document.createElement('button');share.className='btn secondary';share.textContent='复制主试工作台链接';share.onclick=()=>copyLink(groupLink('staff'),share);hero.append(share)

   }
   for(const a of document.querySelectorAll('audio[data-media]')){const p=a.dataset.media;a.removeAttribute('data-media');window.mediaSource(a,p)}});observer.observe(document.body,{subtree:true,childList:true});
 window.memberDownload=async function(name,ext){const a=document.createElement('a');a.href=await memberAsset(name,ext==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.wordprocessingml.document');a.download='闻水之乐_组内实验方案.'+ext;a.click()};
 document.addEventListener('click',async e=>{const a=e.target.closest('a[href]');if(!a)return;
 let href=a.getAttribute('href');if(!/^\/(export\/|analysis\/|sources\.csv)/.test(href))return;e.preventDefault();try{
 const response=await fetch(href);if(!response.ok)throw Error('导出失败');const u=URL.createObjectURL(await response.blob());const temp=document.createElement('a');temp.href=u;
 temp.download=a.getAttribute('download')||((href.startsWith('/export/')?'water-':'')+href.split('/').pop()+(href.startsWith('/export/')?'.zip':''));temp.click();setTimeout(()=>URL.revokeObjectURL(u),30000)
 }catch(err){alert(err.message)}});
 await import(app)
}
main().catch(err=>{console.error(err);loadmsg.textContent=err.name==='OperationError'?'邀请链接无效，请向组员索取完整链接。':'实验站未能打开。'+(err.message||err)+' 请使用最新版桌面浏览器重试。';if(locked)locked()});
