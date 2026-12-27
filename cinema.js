;(()=>{
const dialog=$('#cinema'),stage=$('#filmStage'),tip=$('#cinemaTip'),baseTip=tip.textContent
$('#downloadSync').onclick=async e=>{
 const button=e.currentTarget
 button.disabled=true
 try{
 const response=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,sid,a:'cinemaExtension'}),signal:AbortSignal.timeout(15000)})
 if(!response.ok||response.headers.get('Content-Type')!=='application/zip')throw Error()
 const url=URL.createObjectURL(await response.blob())
 const link=document.createElement('a')
 link.href=url;link.download='同桌放映室扩展.zip'
 document.body.append(link);link.click();link.remove()
 setTimeout(()=>URL.revokeObjectURL(url),30000)
 $('#extensionBar details').open=true
 }catch{tip.textContent='扩展下载失败，请检查连接和服务器版本后重试。'}
 finally{button.disabled=false}
}
let loaded=-1,base=0,stamp=0
let enhanced=false,currentSource=null
const native=$('#nativePlayer')
native.onclick=()=>{
 if(native.dataset.installed!=='2'){
   $('#extensionBar details').open=true
   status.textContent='请安装或更新放映室扩展至 2.1，重新加载扩展后刷新自习室。'
 }
}
const precise=()=>base+(room?.film?.playing?(performance.now()-stamp)*(room.film.rate||1)/1000:0)
const position=()=>Math.floor(precise())
const status=document.createElement('small')
status.id='syncStatus'
tip.before(status)
function post(force=false,ack=false){
 const f=room?.film
 if(!dialog.open||!enhanced||!f||f.liveId||currentSource!==f.source)return
 window.postMessage({channel:'tz-room-v2',type:'sync',film:{revision:f.revision,position:precise(),rate:f.rate||1,playing:f.playing},force,ack},location.origin)
}
window.addEventListener('message',async e=>{
 const m=e.data
 if(!dialog.open||e.origin!==location.origin||e.source!==window||m?.channel!=='tz-video-v2'||!room.film?.code)return
 if(m.type==='manual'){native.title='浏览器未能自动排列窗口，请手动并排放置';status.textContent=native.title;return}
 if(m.type==='opening'){
   currentSource=room.film.source
   dialog.classList.add('paired')
   native.textContent='关闭播放'
   status.textContent='正在连接 B 站，请稍候…'
   const source=currentSource
   setTimeout(()=>{
     if(dialog.open&&currentSource===source&&!enhanced)status.textContent='未连接到播放器，请检查 B 站页面和扩展权限，再关闭播放器重试。'
   },15000)
   return
 }
 if(m.type==='closed'){resetPlayer();load();return}
 if(currentSource!==room.film.source)return
 if(m.type==='ready'){
 enhanced=true;status.textContent='扩展已连接，等待视频加载';post(true);return
 }
 if(!enhanced)return
 if(m.type==='status'&&Number.isFinite(m.time)){
 status.textContent=m.blocked?'浏览器限制自动播放，请点击视频内的播放按钮':'扩展同步中 · '+clock(Math.floor(m.time))+' · '+m.rate+'×'
 if(!m.blocked&&Number.isInteger(m.width)&&Number.isInteger(m.height)&&m.width>0&&m.height>0)status.textContent+=' · '+m.width+'×'+m.height
 tip.textContent=m.rate===room.film.rate?'直接拖动视频进度条即可同步跳转。音量和画质各自独立。':'当前播放器的倍速与房间设置不同，扩展会自动尝试同步。'
 }else if(m.type==='blocked')status.textContent='请点击播放器内的播放按钮'
 else if(m.type==='change'){
 if(m.revision===room.film.revision)await command('player',{time:m.time,rate:m.rate,playing:m.playing})
 post(false,true)
 }
})
function resetPlayer(){
 if(currentSource!==null)window.postMessage({channel:'tz-room-v2',type:'close'},location.origin)
 dialog.classList.remove('paired')
 native.title=''
 native.textContent='站内播放'
 enhanced=false;currentSource=null
 stage.replaceChildren();status.textContent='';tip.textContent=baseTip
}
const clock=t=>[Math.floor(t/3600),Math.floor(t/60)%60,t%60].map(pad).join(':')
function load(){
 const f=room.film
 loaded=f?.revision||0
 $('#filmControls').hidden=!f
 native.hidden=!f?.code
 native.dataset.code=f?.code||''
 native.dataset.page=f?.page||1
 const live=!!f?.liveId
 for(const el of [$('#filmPlay'),$('#filmClock'),$('#extensionBar')])el.hidden=live
 $('#livePage').hidden=!live
 if(live){
 resetPlayer()
 $('#cinemaState').textContent='直播间 '+f.liveId+' · '+f.by+' 选择'
 $('#livePage').href='https://live.bilibili.com/'+f.liveId
 const player=document.createElement('iframe')
 player.title='B 站直播间 '+f.liveId
 player.allow='autoplay; encrypted-media; fullscreen; picture-in-picture'
 player.allowFullscreen=true
 player.referrerPolicy='origin'
 player.src='https://www.bilibili.com/blackboard/live/live-activity-player.html?cid='+encodeURIComponent(f.liveId)
 stage.append(player)
 tip.textContent='大家各自从 B 站接收直播，可能有几秒时差。若没有声音，请在播放器内取消静音。'
 return
 }
 $('#cinemaState').textContent=f?f.code+' · P'+f.page+' · '+f.by+' 操作':'哔哩哔哩'
 $('#filmPlay').textContent=f?.playing?'一起暂停':'一起播放'
 if(f&&currentSource===f.source){post(true);return}
 resetPlayer()
 if(f){
 status.textContent=f.playing?'放映中 · 点击「站内播放」加入':'已选片 · 打开站内播放器后，直接点击视频开始播放'
 return
 }
 const box=document.createElement('div'),hint=document.createElement('small')
 box.textContent='一起看 B 站'
 hint.textContent='粘贴视频或直播间链接，也可以直接输入 BV 号或直播间号'
 box.append(hint);stage.append(box)
}
window.syncCinema=()=>{
 const f=room.film
 $('#openCinema').hidden=!('film' in room)
 $('#openCinema').classList.toggle('on',!!f)
 if(!dialog.open)return
 base=f?.position||0;stamp=received?performance.now()-(Date.now()-received):performance.now()
 if((f?.revision||0)!==loaded)load();else post()
 $('#filmClock').textContent=clock(position())
 renderSharedChat()
}
setInterval(()=>{if(dialog.open&&room?.film)$('#filmClock').textContent=clock(position())},500)
$('#openCinema').onclick=()=>{
 if(!room)return
 loaded=-1;lastChat='';dialog.append($('#watchChat'));dialog.showModal();window.syncCinema()
}
$('#leaveCinema').onclick=()=>dialog.close()
dialog.onclose=()=>{resetPlayer();viewer.append($('#watchChat'));lastChat='';loaded=-1}
async function command(op,data={}){
 tip.textContent=baseTip
 if(!await api('film',{op,revision:room.film?.revision,...data})){tip.textContent='同步失败，请稍后再试';return}
 if(room.filmError){tip.textContent=room.filmError;return}
 if(op==='load')$('#filmLink').value=''
}
function confirmAll(title,fn){
 $('#filmQuestion').textContent=title
 $('#filmOK').onclick=()=>{$('#filmConfirm').close();fn()}
 $('#filmConfirm').showModal()
}
$('#filmCancel').onclick=()=>$('#filmConfirm').close()
$('#filmLoad').onsubmit=e=>{
 e.preventDefault()
 const value=$('#filmLink').value.trim()
 const pick=()=>command('load',{value})
 if(room.film)confirmAll('替换当前放映内容？',pick);else pick()
}
$('#filmPlay').onclick=()=>command(room.film.playing?'pause':'play')
$('#filmStop').onclick=()=>confirmAll('结束大家的放映？',()=>command('stop'))
})()
