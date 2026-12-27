const rooms=new Map(),players=new Map()
const safe=promise=>promise.catch(()=>{})
async function close(s){
 if(s.closed)return
 s.closed=true
 s.room.disconnect()
 s.player?.disconnect()
 if(s.tab!=null){players.delete(s.tab);await safe(chrome.tabs.remove(s.tab))}
 if(s.original){
   const {id,left,top,width,height,state}=s.original
   await safe(chrome.windows.update(id,{left,top,width,height}))
   if(state!=='normal')await safe(chrome.windows.update(id,{state}))
 }
 if(rooms.get(s.id)===s)rooms.delete(s.id)
}
async function open(s,m){
 const {code,page,left,top,width,height}=m
 if(!/^(BV[\da-zA-Z]{10}|av\d{1,16}|ep\d{1,16})$/.test(code)||!/^[1-9]\d{0,3}$/.test(page))return close(s)
 const original=await chrome.windows.get(s.id)
 if(s.closed)return
 const side=Math.min(380,Math.max(320,Math.round(width*.21)))
 const bounds={left,top,width:Math.max(320,width-side),height}
 const win=await chrome.windows.create({type:'popup',url:'about:blank',...bounds})
 if(s.closed)return safe(chrome.windows.remove(win.id))
 s.tab=win.tabs[0].id
 players.set(s.tab,s)
 const url='https://www.bilibili.com/'+(code.startsWith('ep')?'bangumi/play/'+code:'video/'+code+'/?p='+page)
 await chrome.tabs.update(s.tab,{url})
 if(s.closed)return
 s.original=original
 if(original.state!=='normal')await chrome.windows.update(s.id,{state:'normal'})
 if(!s.closed)await chrome.windows.update(s.id,{left:left+width-side,top,width:side,height}).catch(()=>{if(!s.closed)s.room.postMessage({type:'manual'})})
}
chrome.runtime.onConnect.addListener(port=>{
 const tab=port.sender.tab
 if(!tab||port.sender.frameId!==0)return port.disconnect()
 if(port.name==='player'){
   const s=players.get(tab.id)
   if(!s||s.closed)return port.disconnect()
   s.player=port
   port.onMessage.addListener(data=>{if(!s.closed&&s.player===port)s.room.postMessage(data)})
   port.onDisconnect.addListener(()=>{if(s.player===port)s.player=null})
   port.postMessage({type:'activate'})
   return
 }
 if(port.name!=='room'||rooms.has(tab.windowId))return port.disconnect()
 const s={room:port,id:tab.windowId}
 rooms.set(s.id,s)
 port.onDisconnect.addListener(()=>close(s))
 port.onMessage.addListener(m=>{
   if(m.type==='open'&&!s.started){
     s.started=true
     open(s,m).catch(error=>{console.error(error.message);close(s)})
   }else if(m.type==='sync')s.player?.postMessage(m)
 })
})
chrome.tabs.onRemoved.addListener(id=>{
 const s=players.get(id)
 if(s){s.tab=null;players.delete(id);close(s)}
})
