'use strict';
const config={"salt":"zopNCJIAtSiYvTTERn2kVIFbNHrQKkMb","rounds":1000000,"wrapped":"Bi6peNAsBAeR45e93j5+kcjbkBeW2aXHeLApRUMMJUQWWTBzQf4vqTp2EFO27K/zJj74ofVW5BjiCq6/"};
const enc=new TextEncoder();
const bytes=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
const db=new Promise((resolve,reject)=>{
 const open=indexedDB.open('elsepin-access',1);
 open.onupgradeneeded=()=>open.result.createObjectStore('session');
 open.onerror=()=>reject(open.error);open.onsuccess=()=>resolve(open.result)
});
async function session(value){
 const database=await db;
 return new Promise((resolve,reject)=>{
  const tx=database.transaction('session',value===undefined?'readonly':'readwrite');
  const st=tx.objectStore('session');
  const req=value===undefined?st.get('active'):value===null?st.clear():st.put(value,'active');
  tx.oncomplete=()=>resolve(req.result);
  tx.onabort=()=>reject(tx.error);
 });
}
async function decrypt(data,key,path){
 const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:data.slice(0,12),additionalData:enc.encode(path)},key,data.slice(12));
 return plain
}
async function handle(data){
 if(data.lock){await session(null);const bc=new BroadcastChannel('elsepin-session');bc.postMessage('lock');bc.close();return}
 if(typeof data.unlock!=='string')return 'invalid';
 const secret=await crypto.subtle.importKey('raw',enc.encode(data.unlock),'PBKDF2',false,['deriveKey']);
 const wrap=await crypto.subtle.deriveKey({name:'PBKDF2',salt:bytes(config.salt),hash:'SHA-256',iterations:config.rounds},secret,{name:'AES-GCM',length:256},false,['decrypt']);
 let raw;
 try{raw=await decrypt(bytes(config.wrapped),wrap,'site-key')}catch{return 'invalid'}
 const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
 await session({key,version:'archive-'+config.salt,until:Date.now()+4*60*60*1000});
 return 'open'
}
self.addEventListener('message',event=>{
 if(!event.source || new URL(event.source.url).origin!==location.origin)return;
 event.waitUntil(handle(event.data).then(result=>event.ports[0]?.postMessage(result)).catch(()=>event.ports[0]?.postMessage('error')))
});

const archivePath=p=>p==='/archive'||p.startsWith('/archive/');
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 // Older clients may still be on a response from the retired site-wide gate.
 const existing=await self.clients.matchAll({type:'window'});
 await self.clients.claim();
 await Promise.allSettled(existing.filter(c=>!archivePath(new URL(c.url).pathname)).map(c=>c.navigate(c.url)));
})()));
const types={html:'text/html;charset=utf-8',css:'text/css',js:'text/javascript',json:'application/json',webp:'image/webp'};
async function openArchive(req,url){
 let p=url.pathname;
 if(p==='/archive')return Response.redirect(location.origin+'/archive/'+url.search);
 if(p==='/archive/')p+='index.html';
 const auth=await session();
 if(!auth||auth.version!=='archive-'+config.salt||auth.until<=Date.now()){
  if(auth)await session(null);
  return req.mode==='navigate'?fetch('/archive/',{cache:'no-store'}):new Response('Locked',{status:401});
 }
 if(!/^\/archive\/(index\.html|archive\.(css|js)|session\.js|catalog\.json|media\/[a-f0-9]{20}(-thumb)?\.webp)$/.test(p))return new Response(null,{status:404});
 const response=await fetch('/sealed'+p+'.bin',{cache:p.endsWith('catalog.json')?'no-cache':'default'});
 if(!response.ok)return new Response(null,{status:response.status});
 const headers={'Content-Type':types[p.split('.').pop()],'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
 const payload=await decrypt(new Uint8Array(await response.arrayBuffer()),auth.key,p);
 return new Response(payload,{headers})
}
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(url.origin!==location.origin||event.request.method!=='GET'||!archivePath(url.pathname))return;
 event.respondWith(openArchive(event.request,url).catch(()=>new Response('Unable to load the archive. Reload to try again.',{status:503})));
});
