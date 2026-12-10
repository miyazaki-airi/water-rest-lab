export function keyBytes(value){return Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))}
export async function unlock(value){return crypto.subtle.importKey('raw',keyBytes(value),'AES-GCM',false,['decrypt'])}
export async function readAsset(name,key){
 const res=await fetch(new URL('./payload/'+name+'.bin',import.meta.url));
 if(!res.ok)throw Error('无法读取 '+name+'，请检查网络。');
 const b=new Uint8Array(await res.arrayBuffer());
 const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:b.slice(0,12),additionalData:new TextEncoder().encode(name)},key,b.subarray(12));
 return new Response(new Blob([clear]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}
