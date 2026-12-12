'use strict';
const form=document.querySelector('form'), input=document.querySelector('input'), button=document.querySelector('button'), msg=document.getElementById('status');
async function ready(){
 if (!window.isSecureContext || !navigator.serviceWorker || !crypto.subtle) throw new Error('unsupported');
 await navigator.serviceWorker.register('/gate-worker.js',{scope:'/',updateViaCache:'none'});
 await navigator.serviceWorker.ready;
 if (!navigator.serviceWorker.controller) await new Promise((resolve,reject)=>{
  navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true});
  setTimeout(reject,8000)
 });
 button.disabled=false;
}
ready().catch(()=>{msg.textContent='Open this page in Safari or Chrome with site storage enabled.'});
form.onsubmit=async event=>{
 event.preventDefault(); if(button.disabled)return;
 button.disabled=true; button.textContent='Opening…'; msg.textContent='';
 try{
  const channel=new MessageChannel();
  const result=new Promise((resolve,reject)=>{
   channel.port1.onmessage=e=>resolve(e.data); setTimeout(reject,15000);
  });
  navigator.serviceWorker.controller.postMessage({unlock:input.value},[channel.port2]);
  input.value='';
  const outcome=await result;
  if(outcome==='open'){location.reload();return}
  if(outcome!=='invalid')throw new Error();
  msg.textContent='Incorrect password. Try again.';
 }catch{msg.textContent='Couldn’t open the site. Reload and try again.'}
 button.disabled=false;button.textContent='Open archive';input.focus()
}
