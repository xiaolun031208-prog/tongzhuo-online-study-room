const fs=require('node:fs')
const {chromium}=require('playwright'),assert=require('node:assert/strict')
const server=require('child_process').spawn(process.execPath,['server.cjs'],{env:{...process.env,TEST_ROOM:'1'}})
server.stderr.pipe(process.stderr)
;(async()=>{
 let b
 try{
 let log=''
 server.stdout.on('data',d=>log+=d)
 b=await chromium.launch({channel:'msedge',headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']})
 const urls=log.match(/http:\S+/g)
 assert.equal(urls.length,1)
 const pages=[]
 for(let i=0;i<4;i++){
 const url=urls[0]
 const p=await b.newPage({viewport:i===3?{width:390,height:844}:{width:1200,height:850}})
 p.setDefaultTimeout(9000)
 p.on('pageerror',e=>console.error(e.message))
 p.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,150))})
 if(i===0)await p.addInitScript(()=>{
 Object.defineProperty(navigator,'userAgent',{value:'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)'})
 Object.defineProperty(navigator,'platform',{value:'iPad'})
 Object.defineProperty(navigator,'userAgentData',{value:undefined})
 const devices=navigator.mediaDevices,capture=devices.getUserMedia.bind(devices)
 devices.getUserMedia=async options=>{
 if(!options.video)return capture(options)
 const facing=options.video.facingMode?.exact||'environment'
 const stream=await capture({video:true}),track=stream.getVideoTracks()[0],settings=track.getSettings.bind(track)
 track.getSettings=()=>({...settings(),facingMode:facing,deviceId:facing})
 return stream
 }
 })
 await p.addInitScript(()=>{
 navigator.mediaDevices.getDisplayMedia=async options=>{
 const canvas=document.createElement('canvas')
 canvas.width=1920;canvas.height=1080
 const ctx=canvas.getContext('2d')
 let frame=0
 const timer=setInterval(()=>{
 ctx.fillStyle='white';ctx.fillRect(0,0,1920,1080)
 ctx.fillStyle='#203245';ctx.font='20px sans-serif'
 for(let line=0;line<35;line++)ctx.fillText('Study notes  '+(line+Math.floor(frame/10))+'    y = 2x + 3',50,32*line-frame*3%32)
 ctx.fillStyle='orange';ctx.fillRect(frame*7%940,255,20,20);frame++
 },16)
 const stream=canvas.captureStream(options.video.frameRate.ideal)
 if(options.audio&&!window.noSystemAudio){
 const audio=await navigator.mediaDevices.getUserMedia({audio:true})
 window.sharedSound=audio.getAudioTracks()[0]
 stream.addTrack(window.sharedSound)
 }
 window.endCapture=()=>{clearInterval(timer);const track=stream.getVideoTracks()[0];track.stop();track.dispatchEvent(new Event('ended'))}
 return stream
 }
 })
 if(i===1)await p.addInitScript(()=>{
 const play=HTMLMediaElement.prototype.play
 HTMLMediaElement.prototype.play=function(){
 if(!this.muted&&!window.allowSound)return Promise.reject(new DOMException('Blocked','NotAllowedError'))
 return play.call(this)
 }
 })
 await p.route('https://player.bilibili.com/**',route=>route.fulfill({status:200,contentType:'text/html',body:'<p>Test player</p>'}))
 await p.goto(url);await p.fill('#entry','同桌'+i);await p.click('#submit')
 await p.waitForFunction(()=>mode==='nickname'&&!room)
 if(i===0){
 await p.fill('#entry','   ');await p.click('#submit')
 assert.equal(await p.evaluate(()=>room===undefined),true)
 await p.click('#close');await p.fill('#entry','同桌0');await p.click('#submit')
 await p.waitForFunction(()=>mode==='nickname')
 }
 await p.fill('#entry','昵称'+i);await p.click('#submit')
 await p.waitForFunction(()=>!!room);pages.push(p)
 }
 const [p,r]=pages
 await p.waitForFunction(()=>room?.people.every(x=>x.sid))

 await p.click('#shareScreen')
 await r.waitForFunction(()=>room.people[0].sharing&&cards[0].querySelector('video').videoWidth>0)
 await r.click('article:first-child .expandScreen')
 await r.waitForTimeout(4000)
 const result=await Promise.all(pages.slice(1).map(page=>page.evaluate(async()=>{
 const receiver=peers[0].pc.getReceivers().find(x=>x.track.kind==='video')
 const stats=async()=>Array.from((await receiver.getStats()).values()).find(s=>s.type==='inbound-rtp'&&s.kind==='video')
 const a=await stats()
 await new Promise(resolve=>setTimeout(resolve,6500))
 const b=await stats()
 return [b.frameWidth,b.frameHeight,((b.framesDecoded-a.framesDecoded)*1000/(b.timestamp-a.timestamp)).toFixed(1),b.framesDropped-a.framesDropped]
 })))
 console.log('Width height decoded FPS dropped',result)
 assert.ok(result.every(x=>x[0]>0&&+x[2]>0))
 await p.waitForFunction(()=>peers[1].largeView===true&&peers[2].largeView===false)
 await r.click('#closeScreen')
 await p.waitForFunction(()=>peers[1].profile==='preview')
 await p.click('#shareScreen')
 await p.waitForFunction(()=>!sharing&&!room.people[0].sharing&&Object.values(peers).every(x=>x.profile==='camera'))
 console.log('PASS restored camera settings')
 }finally{if(b)await b.close();server.kill()}
})()


