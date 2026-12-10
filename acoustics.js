// Same fixed-rate PCM analysis as the desktop protocol, executed after the batch closes.
const N=1024,HOP=256,SAMPLE_RATE=22050;
const edges=[40,80,120,160,...Array.from({length:33},(_,i)=>200*50**(i/32))];
const bandOf=Array.from({length:N/2+1},(_,i)=>edges.findIndex((v,j)=>j<edges.length-1&&i*SAMPLE_RATE/N>=v&&i*SAMPLE_RATE/N<edges[j+1]));
const windowHann=Float64Array.from({length:N},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/N));
const cos=Float64Array.from({length:N/2},(_,i)=>Math.cos(-2*Math.PI*i/N)),sin=Float64Array.from(cos,(_,i)=>Math.sin(-2*Math.PI*i/N));
const reversed=Uint16Array.from({length:N},(_,i)=>parseInt(i.toString(2).padStart(10,'0').split('').reverse().join(''),2));
const filter=[-7.158970950886458e-19, -0.0010514587726751215, 1.8542998243319e-18, 0.0025089668121477146, -3.494145233950967e-18, -0.004894834339287571, 5.60645116237481e-18, 0.008556559002481404, -8.091013094452995e-18, -0.013989973238435148, 1.0781132014374602e-17, 0.02202312057407461, -1.345967742289739e-17, -0.03434017988174492, 1.588460068295417e-17, 0.055288283911857014, -1.78202070879486e-17, -0.10093019739773382, 1.9069296838463634e-17, 0.3167003456803007, 0.5002587352980301, 0.3167003456803007, 1.9069296838463634e-17, -0.10093019739773382, -1.78202070879486e-17, 0.055288283911857014, 1.588460068295417e-17, -0.03434017988174492, -1.345967742289739e-17, 0.02202312057407461, 1.0781132014374602e-17, -0.013989973238435148, -8.091013094452995e-18, 0.008556559002481404, 5.60645116237481e-18, -0.004894834339287571, -3.494145233950967e-18, 0.0025089668121477146, 1.8542998243319e-18, -0.0010514587726751215, -7.158970950886458e-19];
function fft(x,y){for(let length=2;length<=N;length*=2){
 const step=N/length,half=length/2;
 for(let s=0;s<N;s+=length)for(let j=0;j<half;j++){
   const u=s+j,v=u+half,k=j*step,a=x[v]*cos[k]-y[v]*sin[k],b=x[v]*sin[k]+y[v]*cos[k];
   x[v]=x[u]-a;y[v]=y[u]-b;x[u]+=a;y[u]+=b;
 }
}}
function roundEven(x){const floor=Math.floor(x);return x-floor===.5?floor+(floor%2):Math.round(x)}
function quantile(sorted,f){const ix=(sorted.length-1)*f,i=Math.floor(ix);return sorted[i]+(ix-i)*(sorted[Math.ceil(ix)]-sorted[i])}
function compute(wav){
 const dv=new DataView(wav.buffer,wav.byteOffset,wav.byteLength);
 let off=12,data=-1,channels=0,rate=0,bits=0;
 while(off+8<=wav.length){const name=String.fromCharCode(...wav.subarray(off,off+4)),size=dv.getUint32(off+4,true);
 if(name==='fmt '){channels=dv.getUint16(off+10,true);rate=dv.getUint32(off+12,true);bits=dv.getUint16(off+22,true)}
 if(name==='data'){data=off+8;break}off+=8+size+(size%2)}
 if(channels!==2||rate!==44100||bits!==16||wav.length-data!==4410000*4)throw Error('正式 WAV 规格不符。');
 const input=new Int16Array(wav.buffer,wav.byteOffset+data,4410000*2),len=2205000;
 const x=[new Float64Array(len),new Float64Array(len)];
 for(let i=0;i<len;i++){let a=0,b=0;for(let j=0;j<41;j++){const ix=2*i+j-20;if(ix>=0&&ix<4410000){a+=input[2*ix]*filter[j];b+=input[2*ix+1]*filter[j]}}x[0][i]=a/32768;x[1][i]=b/32768}
 const levels=[];for(let i=0;i<800;i++){
  const a=roundEven(i*SAMPLE_RATE/8),b=roundEven((i+1)*SAMPLE_RATE/8);let sum=0;
  for(let t=a;t<b;t++)sum+=(x[0][t]**2+x[1][t]**2)/2;
  levels.push(10*Math.log10(Math.max(1e-12,sum/(b-a))))
 }
 const sorted=[...levels].sort((a,b)=>a-b),nf=Math.floor((len-N)/HOP)+1,nb=edges.length-1;
 const bands=new Float64Array(nb*nf),total=new Float64Array(nf),real=new Float64Array(N),imag=new Float64Array(N);let peak=0,maxTotal=0;
 for(let t=0;t<nf;t++){
  for(let c=0;c<2;c++){imag.fill(0);for(let i=0;i<N;i++)real[reversed[i]]=windowHann[i]*x[c][t*HOP+i];fft(real,imag);
   for(let i=0;i<=N/2;i++){const b=bandOf[i];if(b>=0)bands[t*nb+b]+=(real[i]**2+imag[i]**2)}
  }
  let pow=0;for(let b=0;b<nb;b++){let v=bands[t*nb+b];pow+=v;peak=Math.max(peak,v)}total[t]=pow;maxTotal=Math.max(maxTotal,pow)
 }
 let count=0,flux=0;
 for(let t=1;t<nf;t++)if(Math.min(total[t-1],total[t])>maxTotal*1e-6){
   let delta=0;for(let b=0;b<nb;b++)delta+=Math.abs(bands[t*nb+b]/total[t]-bands[(t-1)*nb+b]/total[t-1]);flux+=delta/2;count++
 }
 if(!count)throw Error('没有有效相邻帧。');
 return {levels,bands,peak,nf,range:quantile(sorted,.9)-quantile(sorted,.1),flux:flux/count,count}
}
function csv(rows){const h=Object.keys(rows[0]);return '\ufeff'+[h.join(','),...rows.map(r=>h.map(k=>r[k]).join(','))].join('\r\n')}
async function graph(parts,spectral){
 const can=new OffscreenCanvas(1250,900),c=can.getContext('2d'),maximum=Math.max(...parts.map(x=>x.peak));
 c.fillStyle='#fff';c.fillRect(0,0,1250,900);c.font='18px sans-serif';c.fillStyle='#182337';
 c.fillText(spectral?'Spectral band power (dB relative to shared maximum)':'Short-time level (dBFS)',45,28);
 const top=Math.ceil(Math.max(...parts.map(x=>Math.max(...x.levels)))/5)*5,low=Math.floor(Math.min(...parts.map(x=>Math.min(...x.levels)))/5)*5;
 for(const [i,p] of parts.entries()){
  const x=70+i%2*610,y=74+Math.floor(i/2)*278,w=525,h=186,nb=edges.length-1;
  c.fillStyle='#172638';c.font='17px sans-serif';c.fillText(p.file.replace('.wav',''),x,y-10);
  if(spectral){
   const pixels=c.createImageData(w,h);
   for(let j=0;j<h;j++){const freq=40*(10000/40)**((h-1-j)/(h-1));let b=edges.findIndex((v,k)=>k<nb&&freq>=v&&freq<edges[k+1]);if(b<0)b=nb-1;
   for(let k=0;k<w;k++){const t=Math.min(p.nf-1,Math.floor(k/w*p.nf)),z=Math.max(0,Math.min(1,(10*Math.log10(Math.max(1e-10,p.bands[t*nb+b]/maximum))+60)/60)),pos=4*(j*w+k);
    pixels.data[pos]=18+218*z*z;pixels.data[pos+1]=33+193*z;pixels.data[pos+2]=61+100*Math.sin(Math.PI*z);pixels.data[pos+3]=255}}
   c.putImageData(pixels,x,y)
  }else{c.strokeStyle=i%2?'#ae512e':'#297478';c.lineWidth=1.2;c.beginPath();p.levels.forEach((v,n)=>{const a=x+n*w/799,b=y+(top-v)*h/Math.max(1,top-low);n?c.lineTo(a,b):c.moveTo(a,b)});c.stroke()}
  c.strokeStyle='#8796a2';c.lineWidth=.7;c.strokeRect(x,y,w,h);c.fillStyle='#32485b';c.font='13px sans-serif';
  c.fillText(spectral?'10 kHz':String(top),x-47,y+9);c.fillText(spectral?'40 Hz':String(low),x-43,y+h);
  for(const sec of [0,25,50,75,100])c.fillText(sec+' s',x+sec*w/100-8,y+h+19);
 }
 if(spectral){const grad=c.createLinearGradient(850,0,1100,0);for(let i=0;i<=10;i++){const z=i/10;grad.addColorStop(z,'rgb('+[18+218*z*z,33+193*z,61+100*Math.sin(Math.PI*z)].map(Math.round).join(',')+')')}c.fillStyle=grad;c.fillRect(850,13,240,12);c.fillStyle='#222';c.font='12px sans-serif';c.fillText('−60 dB',800,25);c.fillText('0 dB',1100,25)}
 return new Uint8Array(await(await can.convertToBlob({type:'image/png'})).arrayBuffer())
}
export async function analyze(py){
 const dir=py.runPython("str(server.material_dir(server.connect()))"),hashes=JSON.parse(py.runPython("server.encode(server.setting(server.connect(),'hashes'))"));
 const files=[];for(const type of ['stream','wave','rain'])for(const group of ['A','B'])files.push(group+'_'+type+'.wav');
 const parts=[],stats=[];
 for(const f of [...files,'A_play.wav','B_play.wav']){
  const path=dir+(f.includes('_play')?'/':'/playback/')+f,raw=py.FS.readFile(path);
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),v=>v.toString(16).padStart(2,'0')).join('');
  if(hash!==hashes[f])throw Error('播放音频校验不一致。');
  if(f.includes('_play'))continue;
  const o=compute(raw);o.file=f;parts.push(o);stats.push({file:f,sha256:hash,source_hz:44100,channels:2,duration_s:100,level_range_db:+o.range.toFixed(5),mean_spectral_flux:+o.flux.toFixed(7),valid_flux_pairs:o.count,total_flux_pairs:o.nf-1});
 }
 const name='analysis_browser',out=dir+'/'+name;py.FS.mkdirTree(out);
 py.FS.writeFile(out+'/features.csv',csv(stats));py.FS.writeFile(out+'/paired.csv',csv(['stream','wave','rain'].map((kind,i)=>({kind,B_minus_A_range_db:+(stats[2*i+1].level_range_db-stats[2*i].level_range_db).toFixed(5),B_minus_A_flux:+(stats[2*i+1].mean_spectral_flux-stats[2*i].mean_spectral_flux).toFixed(7)}))));
 py.FS.writeFile(out+'/levels.png',await graph(parts,false));py.FS.writeFile(out+'/spectrograms.png',await graph(parts,true));
 py.runPython("with server.connect() as db:\n server.put(db,'analysis','analysis_browser')")
}
