import {unlock,readAsset} from '../codec.js';
const screen=document.querySelector('#screen');
const status=document.querySelector('#status');
const token=new URLSearchParams(location.hash.slice(1)).get('invite')||sessionStorage.getItem('water-blind-invite');
const draftKey='water-blind-draft-v1', options='<option value="">请选择</option>'+Array.from({length:7},(_,i)=>'<option>'+(i+1)+'</option>').join('');
let draft,key,objectURL;
function save(){localStorage.setItem(draftKey,JSON.stringify(draft))}
function shuffled(){const clips=Array.from({length:9},(_,i)=>'R0'+(i+1));for(let i=clips.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[clips[i],clips[j]]=[clips[j],clips[i]]}return clips}
function csv(){
 const columns=['listener','order','clip','change','pleasant','remark'];
 const lines=[columns,...draft.answers.map(r=>columns.map(c=>r[c]))].map(line=>line.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\r\n');
 const link=document.createElement('a'),url=URL.createObjectURL(new Blob(['\ufeff'+lines],{type:'text/csv;charset=utf-8'}));
 link.href=url;link.download=draft.id+'-盲听.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),30000)
}
function completed(){
 status.textContent='';screen.innerHTML='<h1>盲听已完成</h1><p>请把评分 CSV 发给材料员。</p><button id="download">下载评分 CSV</button> <button id="again" class="plain">下一位听者</button>';
 document.querySelector('#download').onclick=csv;
 document.querySelector('#again').onclick=()=>{if(!confirm('已保存上一位听者的评分文件？'))return;localStorage.removeItem(draftKey);draft=null;registration()}
}
function registration(){
 screen.innerHTML='<h1>录音评分</h1><p>请戴上耳机，使用舒适且固定的音量，独立听完 9 段录音。每段 100 秒，随后评价变化程度和愉悦程度。</p><form id="listener"><label>听者编号<input name="id" required pattern="[A-Za-z0-9_\\x2D]{1,24}" placeholder="例如 L01" autocomplete="off"></label><button>开始盲听</button></form>';
 document.querySelector('#listener').onsubmit=e=>{e.preventDefault();draft={id:new FormData(e.currentTarget).get('id'),order:shuffled(),answers:[]};save();clip()}
}
async function clip(){
 if(objectURL){URL.revokeObjectURL(objectURL);objectURL=null}
 const i=draft.answers.length;if(i===9)return completed();
 const code=draft.order[i];status.textContent='正在载入录音…';
 screen.innerHTML='<h1>第 '+(i+1)+' / 9 段</h1><p>录音 '+code+' · 100 秒</p><form id="vote"><audio id="clip" preload="auto"></audio><button type="button" id="play" disabled>播放录音</button> <span id="elapsed">0 / 100 秒</span><label>整段声音听起来有多少变化？<small>1 几乎一直一样　·　7 经常有新的动静</small><select name="change" required>'+options+'</select></label><label>这段声音听起来有多愉快？<small>1 很不愉快　·　7 很愉快</small><select name="pleasant" required>'+options+'</select></label><label>是否听到明显的鸟叫、说话或其他干扰？<small>可留空</small><input name="remark" maxlength="180"></label><button type="submit" disabled>'+(i===8?'提交整份盲评':'保存并听下一段')+'</button></form>';
 const audio=document.querySelector('#clip'),play=document.querySelector('#play'),form=document.querySelector('#vote');let heard=false;
 try{objectURL=URL.createObjectURL(new Blob([await readAsset(code,key)],{type:'audio/wav'}));audio.src=objectURL;play.disabled=false;status.textContent='';}
 catch(e){status.textContent='录音未能加载。请确认使用完整盲听链接，再刷新重试。';return}
 play.onclick=async()=>{if(audio.paused){try{await audio.play();play.textContent='暂停'}catch{status.textContent='播放失败，请重试。'}}else{audio.pause();play.textContent='继续播放'}};
 audio.ontimeupdate=()=>document.querySelector('#elapsed').textContent=Math.floor(audio.currentTime)+' / 100 秒';
 audio.onended=()=>{heard=true;play.textContent='重新播放';form.querySelector('[type=submit]').disabled=false};
 form.onsubmit=e=>{e.preventDefault();if(!heard)return;const fd=new FormData(form);
   draft.answers.push({listener:draft.id,order:i+1,clip:code,change:Number(fd.get('change')),pleasant:Number(fd.get('pleasant')),remark:fd.get('remark')});
   save();if(draft.answers.length===9)csv();clip()
 };
}
async function main(){if(!token){addEventListener('hashchange',()=>location.reload());return}key=await unlock(token);sessionStorage.setItem('water-blind-invite',token);history.replaceState(null,'',location.pathname);
 draft=JSON.parse(localStorage.getItem(draftKey)||'null');if(draft)await clip();else registration()}
main().catch(()=>{status.textContent='盲听站未能打开，请重新打开完整邀请链接。'});
