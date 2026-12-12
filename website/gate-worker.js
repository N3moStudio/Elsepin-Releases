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
 await session({key,version:config.salt,until:Date.now()+4*60*60*1000});
 return 'open'
}
self.addEventListener('message',event=>{
 if(!event.source || new URL(event.source.url).origin!==location.origin)return;
 event.waitUntil(handle(event.data).then(result=>event.ports[0]?.postMessage(result)).catch(()=>event.ports[0]?.postMessage('error')))
});
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
const types={html:'text/html;charset=utf-8',css:'text/css',js:'text/javascript',svg:'image/svg+xml',json:'application/json',txt:'text/plain;charset=utf-8',ttf:'font/ttf',png:'image/png',webp:'image/webp',ipa:'application/octet-stream'};
async function openFile(req,p){
 const auth=await session();
 if(!auth||auth.version!==config.salt||auth.until<=Date.now()){
  if(auth)await session(null);
  return req.mode==='navigate'?fetch('/index.html',{cache:'no-store'}):new Response('Locked',{status:401});
 }
 if(p==='/archive')return Response.redirect(location.origin+'/archive/'+new URL(req.url).search);
 if(p.endsWith('/'))p+='index.html';
 if(['/guide','/licenses','/privacy','/index'].includes(p))p+='.html';
 const response=await fetch('/sealed'+p+'.bin');
 if(!response.ok){
  if(req.mode==='navigate'&&p!=='/404.html')return openFile(req,'/404.html');
  return new Response(null,{status:404})
 }
 const headers={'Content-Type':types[p.split('.').pop()]||'application/octet-stream','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
 if(p.endsWith('.ipa'))headers['Content-Disposition']='attachment; filename="Elsepin-2.6.1.ipa"';
 const payload=await decrypt(new Uint8Array(await response.arrayBuffer()),auth.key,p);
 return new Response(payload,{headers,status:p==='/404.html'?404:200})
}
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(url.origin!==location.origin||event.request.method!=='GET'||url.pathname.startsWith('/sealed/')||['/prism.png','/unlock.js','/gate-worker.js','/healthz','/robots.txt'].includes(url.pathname))return;
 event.respondWith(openFile(event.request,url.pathname).catch(()=>new Response('Unable to load this file. Reload to try again.',{status:503})));
});
