;(()=>{
 const port=chrome.runtime.connect({name:'player'})
 let active=false
 let video=null,target=null,received=0,revision=-1,blocked=false,gesture=0,pending=false
 let listeners=null,seekTarget=null,lastFix=0
 let qualityDone=false
 const qualityItem='.bpx-player-ctrl-quality-menu-item'
 function chooseQuality(){
 if(qualityDone||!video||video.readyState<1||!target)return
 const items=[...document.querySelectorAll(qualityItem)]
 const active=items.find(item=>item.classList.contains('bpx-state-active'))
 if(!active)return
 const resolution=item=>{
   const label=item.querySelector('.bpx-player-ctrl-quality-text')?.textContent||''
   const match=label.match(/(\d+)[pP]/)
   return match?Number(match[1]):/8K/i.test(label)?4320:/4K/i.test(label)?2160:0
 }
 // The official menu orders variants of the same resolution by preference.
 const best=items.filter(item=>Number(item.dataset.value)>0&&
   !item.matches('[disabled],[aria-disabled="true"],.bpx-state-disabled')&&
   !item.querySelector('.bpx-player-ctrl-quality-badge,a')&&
   !/登录|会员|付费|试看/.test(item.textContent))
   .sort((a,b)=>resolution(b)-resolution(a))[0]
 if(!best)return
 qualityDone=true
 if(resolution(best)>Math.max(360,resolution(active)))best.click()
 }
 document.addEventListener('click',e=>{
 if(e.isTrusted&&e.target.closest?.(qualityItem))qualityDone=true
 },true)
 const now=()=>performance.now()
 function send(type,extra={}){
 if(active)port.postMessage({type,...extra})
 }
 function report(){
 if(!video||!target||revision!==target.revision||video.readyState<1)return
 pending=true
 send('change',{revision,time:video.currentTime,rate:video.playbackRate,playing:!video.paused&&!video.ended,ended:video.ended})
 }
 function align(force=false){
 if(!target||!video||video.readyState<1||pending)return
 const v=video,first=revision!==target.revision
 revision=target.revision
 const pos=Math.min(Number.isFinite(v.duration)?v.duration:Infinity,target.position+(target.playing?(now()-received)*target.rate/1000:0))
 if(first||force){blocked=false;seekTarget=null}
 if(v.playbackRate!==target.rate)v.playbackRate=target.rate
 if(!v.seeking&&Math.abs(v.currentTime-pos)>((first||force) ? 0.32 : 1.65)&&(first||force||now()-lastFix>3500)){
 seekTarget=pos;lastFix=now();v.currentTime=pos
 }
 if(!target.playing){if(!v.paused)v.pause();return}
 if(v.paused&&!v.ended&&(!blocked||force)){
 blocked=true
 v.play().then(()=>{if(v===video)blocked=false}).catch(()=>{if(v===video)send('blocked')})
 }
 }
 function attach(){
 const root=document.querySelector('.bpx-player-container')||document.querySelector('#bilibili-player, #bofqi, #playerWrap')
 if(!root)return
 if(!root.hasAttribute('data-tz-focus')){
   document.querySelectorAll('[data-tz-focus],[data-tz-parent]').forEach(el=>{el.removeAttribute('data-tz-focus');el.removeAttribute('data-tz-parent')})
   root.setAttribute('data-tz-focus','')
   for(let p=root.parentElement;p&&p!==document.body;p=p.parentElement)p.setAttribute('data-tz-parent','')
 }
 const v=root.querySelector('.bpx-player-video-wrap video,video')
 if(!v||v===video)return
 listeners?.abort()
 listeners=new AbortController()
 video=v;revision=-1
 const on=(event,handler)=>v.addEventListener(event,handler,{signal:listeners.signal})
 on('loadedmetadata',()=>align(true))
 on('play',()=>{
 blocked=false
 if(target&&!target.playing&&now()-gesture<2200)report()
 })
 on('pause',()=>{
 if(target?.playing&&!v.ended&&!v.seeking&&now()-gesture<2200)report()
 })
 on('seeked',()=>{
 if(seekTarget!==null&&Math.abs(v.currentTime-seekTarget)<1.5){seekTarget=null;return}
 if(now()-gesture<3500)report()
 })
 on('ratechange',()=>{if(target&&v.playbackRate!==target.rate&&now()-gesture<2500)report()})
 on('ended',()=>{if(target?.playing)report()})
 on('canplay',()=>align())
 align(true)
 }
 for(const name of ['pointerdown','pointerup','keydown','touchend'])document.addEventListener(name,e=>{if(active&&e.isTrusted)gesture=now()},true)
 port.onMessage.addListener(data=>{
 if(data.type==='activate'){
   active=true
   const style=document.createElement('style')
   style.textContent='html:has([data-tz-focus]),body:has([data-tz-focus]){margin:0!important;overflow:hidden!important;background:black!important}body:has([data-tz-focus])>*:not([data-tz-parent],[data-tz-focus],script,style),[data-tz-parent]>*:not([data-tz-parent],[data-tz-focus]){visibility:hidden!important;pointer-events:none!important}[data-tz-parent]{transform:none!important;filter:none!important;contain:none!important;overflow:visible!important}[data-tz-focus]{position:fixed!important;inset:0!important;z-index:2147483646!important;background:black!important;margin:0!important;padding:0!important;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important}[data-tz-focus] .bpx-player-container,[data-tz-focus] #bilibili-player{width:100%!important;height:100%!important}'
   ;(document.head||document.documentElement).append(style)
   const observer=new MutationObserver(()=>{if(active&&!video?.isConnected)attach()})
   observer.observe(document,{childList:true,subtree:true})
   port.onDisconnect.addListener(()=>{observer.disconnect();style.remove()})
   send('ready');return
 }
 const f=data.film
 if(!f||!Number.isFinite(f.position)||!Number.isInteger(f.revision)||!Number.isFinite(f.rate)||f.rate<.25||f.rate>4)return
 if(f.revision<revision)return
 if(data.ack||f.revision!==revision)pending=false
 target=f;received=now()
 attach()
 if(now()-gesture>900||revision!==f.revision||data.force)align(data.force)
 })
 port.onDisconnect.addListener(()=>{active=false;listeners?.abort();clearInterval(timer)})
 const timer=setInterval(()=>{
 if(!active)return
 attach()
 chooseQuality()
 if(video&&video.readyState>=1)send('status',{time:video.currentTime,playing:!video.paused,blocked:blocked&&video.paused,rate:video.playbackRate,width:video.videoWidth,height:video.videoHeight})
 },800)
})()
