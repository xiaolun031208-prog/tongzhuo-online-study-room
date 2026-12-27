const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path')
const server=require('node:child_process').spawn(process.execPath,['server.cjs'],{env:{...process.env,TEST_ROOM:'1'}})
let url
server.stdout.on('data',b=>{url=String(b).match(/http:\S+/)?.[0]})
const dir=path.resolve('cinema-extension')
const mock=`<div id="bilibili-player"><video muted playsinline></video><button id="pause" onclick="v.pause()">pause</button><button id="rate" onclick="v.playbackRate=1.5">speed</button><button id="play" onclick="v.play()">play</button><button id="seek" onclick="v.currentTime=1">seek</button><script>
const v=document.querySelector('video'),canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
window.picks=[]
for(const [id,label,badge] of [[112,'1080P 高码率','大会员'],[80,'1080P','登录即享'],[64,'720P',''],[32,'480P',''],[0,'自动(360P)','']]){
 const item=document.createElement('button')
 item.className='bpx-player-ctrl-quality-menu-item'+(id?'':' bpx-state-active')
 item.dataset.value=id
 item.innerHTML='<span class="bpx-player-ctrl-quality-text">'+label+'</span>'+(badge?'<span class="bpx-player-ctrl-quality-badge">'+badge+'</span>':'')
 item.onclick=()=>window.picks.push(id)
 document.querySelector('#bilibili-player').append(item)
}
let n=0
const timer=setInterval(()=>{ctx.fillStyle=n++%2?'green':'blue';ctx.fillRect(0,0,300,150)},50)
const recorder=new MediaRecorder(canvas.captureStream(20),{mimeType:'video/webm'})
recorder.ondataavailable=e=>{v.src=URL.createObjectURL(e.data);v.play()}
recorder.start()
setTimeout(()=>{recorder.stop();clearInterval(timer)},4800)
</script>`
;(async()=>{
 let context
 try{
 context=await chromium.launchPersistentContext('',{channel:'msedge',viewport:null,headless:true,args:['--disable-extensions-except='+dir,'--load-extension='+dir,'--autoplay-policy=no-user-gesture-required']})
 const pages=await Promise.all((process.env.LIVE_CHECK?[0]:[0,1]).map(async i=>{
 const p=i===0?context.pages()[0]:await (async()=>{
 const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker')
 const wait=context.waitForEvent('page')
 await worker.evaluate(()=>chrome.windows.create({url:'about:blank'}))
 return await wait
 })()
 p.setDefaultTimeout(13000)
 p.on('pageerror',e=>console.log(e.message))
 if(process.env.LIVE_CHECK){
 await context.route('**/*',route=>{
 const req=route.request()
 if(req.resourceType()==='media'||/bilivideo|\.flv|\.m3u8|\.m4s|\.mp4|\.mp3/i.test(req.url()))return route.abort()
 return route.continue()
 })
 }else await context.route('https://www.bilibili.com/video/**',route=>route.fulfill({contentType:'text/html',body:mock}))
 await p.goto(url)
 await p.fill('#entry','同桌'+i);await p.click('#submit')
 await p.waitForFunction(()=>mode==='nickname')
 await p.fill('#entry','测试'+i);await p.click('#submit')
 await p.click('#openCinema')
 return p
 }))
 const [p,r]=pages
 await p.fill('#filmLink','BV1B7411m7LV');await p.click('#filmLoad button');await p.click('#filmPlay')
 const open=async page=>{
 const popup=context.waitForEvent('page')
 await page.click('#nativePlayer')
 return await popup
 }
 const worker=context.serviceWorkers()[0]
 const sizes=()=>worker.evaluate(async()=> (await chrome.windows.getAll()).map(({id,width,height,left,top})=>({id,width,height,left,top})).sort((a,b)=>a.id-b.id))
 const initial=await sizes()
 assert.equal(await p.locator('#filmRate').count(),0)
 const frame=await open(p)
 if(process.env.LIVE_CHECK){
 await p.waitForTimeout(12500)
 const layout=await frame.evaluate(()=>{
 const rect=document.querySelector('[data-tz-focus]')?.getBoundingClientRect()
 return !!rect&&rect.x===0&&rect.y===0&&rect.width===innerWidth&&rect.height===innerHeight
 })
 assert(layout)
 console.log('PASS official page player fills the popup')
 return
 }
 const other=await open(r)
 await Promise.all(pages.map(page=>page.waitForFunction(()=>document.querySelector('#syncStatus').textContent.includes('扩展同步中'))))

 await frame.waitForFunction(()=>window.picks.length>0)
 assert.deepEqual(await frame.evaluate(()=>window.picks),[64])
 await p.waitForFunction(()=>document.querySelector('#syncStatus').textContent.includes('300×150'))
 await frame.click('[data-value="32"]')
 await frame.click('#pause')
 await r.waitForFunction(()=>!room.film.playing)
 await other.waitForFunction(()=>v.paused)
 for(const page of pages){
 assert.deepEqual(await page.locator('#cinema button:visible').allTextContents(),['关闭播放','发送'])
 const close=await page.locator('#nativePlayer').boundingBox()
 assert(close.width<=160&&close.height>=32&&close.height<=42)
 assert(await page.evaluate(()=>watchLog.clientHeight>innerHeight*.55&&document.querySelector('#cinema').scrollWidth<=innerWidth))
 }
 await p.fill('#watchInput','并排聊天');await p.press('#watchInput','Enter')
 await r.waitForFunction(()=>watchLog.textContent.includes('并排聊天'))
 console.log('PASS chat-only sidebar')
 await frame.click('#rate')
 await other.waitForFunction(()=>v.playbackRate===1.5)
 await frame.click('#play')
 await other.waitForFunction(()=>!v.paused)
 await frame.click('#seek')
 await r.waitForFunction(()=>room.film.position>=1)
 assert.equal(other.isClosed(),false)
 assert.deepEqual(await frame.evaluate(()=>window.picks),[64,32])
 console.log('PASS quality selection, restricted tiers, actual dimensions and manual override')
 await frame.close()
 await p.waitForFunction(()=>!document.querySelector('#cinema').classList.contains('paired'))
 await r.click('#nativePlayer')
 await r.waitForSelector('#leaveCinema')
 assert(await r.evaluate(()=>!!room.film))

 await require('node:timers/promises').setTimeout(500)
 assert(other.isClosed())
 assert.deepEqual(await sizes(),initial)
 const normal=await context.newPage()
 await normal.goto('https://www.bilibili.com/video/BV1B7411m7LV/')
 assert.equal(await normal.locator('[data-tz-focus]').count(),0)
 console.log('PASS paired windows and native controls')
 }finally{await context?.close();server.kill()}
})()
