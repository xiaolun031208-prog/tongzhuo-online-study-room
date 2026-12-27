;(()=>{
 if(location.pathname!=='/'||!document.querySelector('#cinema #nativePlayer'))return
 let port=null
 const tell=data=>window.postMessage({channel:'tz-video-v2',...data},location.origin)
 const button=document.querySelector('#nativePlayer')
 button.dataset.installed='2'
 button.addEventListener('click',e=>{
   if(!e.isTrusted||!document.querySelector('#cinema').open)return
   if(port){port.disconnect();port=null;tell({type:'closed'});return}
   const {code,page}=button.dataset
   if(!code)return
   const link=port=chrome.runtime.connect({name:'room'})
   link.onMessage.addListener(data=>{if(port===link)tell(data)})
   link.onDisconnect.addListener(()=>{if(port===link){port=null;tell({type:'closed'})}})
   tell({type:'opening'})
   const {availLeft:left,availTop:top,availWidth:width,availHeight:height}=screen
   link.postMessage({type:'open',code,page,left,top,width,height})
 })
 window.addEventListener('message',e=>{
   if(!port||e.source!==window||e.origin!==location.origin||e.data?.channel!=='tz-room-v2')return
   if(e.data.type==='close'){port.disconnect();port=null}
   else if(e.data.type==='sync')port.postMessage(e.data)
 })
 window.addEventListener('pagehide',()=>{port?.disconnect();port=null})
})()
