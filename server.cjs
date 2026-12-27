const http=require('node:http'),fs=require('node:fs'),{randomBytes}=require('node:crypto')
const db=require('./users.cjs')
const cinema=require('./cinema.cjs')
db.exec('CREATE TABLE IF NOT EXISTS room(id INTEGER PRIMARY KEY,data TEXT)')
const key=()=>randomBytes(24).toString('hex')
const savedInvite=db.prepare("SELECT json_extract(data,'$.invite') AS invite FROM room WHERE id=1").get()?.invite
const empty=()=>({name:'',goal:120,tasks:[],subject:'',total:0,start:0})
const state={people:Array.from({length:4},empty)}
const invite=savedInvite||key()
const live=state.people.map(()=>({last:0,q:[]}))
const storeUser=db.prepare('UPDATE users SET data=?,nickname=? WHERE id=?')
function persist(i){
 if(!live[i].uid)return
 const {name,...profile}=state.people[i]
 storeUser.run(JSON.stringify(profile),name,live[i].uid)
}
function save(){
 db.prepare('REPLACE INTO room VALUES(1,?)').run(JSON.stringify({invite}))
 live.forEach((_,i)=>persist(i))
}
function release(i){
 state.people[i].start=0
 persist(i)
 state.people[i]=empty()
 live[i]={last:0,q:[]}
 if(!live.some(x=>x.sid))cinema.reset()
}
if(process.env.TEST_ROOM)for(let i=0;i<5;i++)db.prepare('INSERT INTO users(username) VALUES(?)').run('同桌'+i)
if(process.env.TEST_ROOM)db.prepare("UPDATE users SET role='admin' WHERE username=?").run('同桌2')
const day=t=>new Date(t+28800000).toISOString().slice(0,10)
function linkedTask(p){
 const matches=p.tasks.filter(x=>!x.done&&x.text===p.subject)
 return matches.find(x=>x.id===p.selected)??matches[0]
}
function tick(t){
 let dirty=false
 state.people.forEach((p,i)=>{
 const l=live[i], on=t-l.last<20000
 if(p.start){
   const task=linkedTask(p)
   if(task)task.elapsed=(task.elapsed??0)+Math.max(0,Math.min(t,l.last+20000)-p.start)
 }
 if(p.day!==day(t)){
   const midnight=Date.parse(day(t)+'T00:00:00+08:00')
   const before=p.start?Math.max(0,Math.min(midnight,l.last+20000)-p.start):0
   p.previous=(p.previous??0)+p.total+before
   p.day=day(t);p.total=0
   if(p.start)p.start=Math.max(midnight,p.start)
   dirty=true
 }
 if(p.start){p.total+=Math.max(0,Math.min(t,l.last+20000)-p.start);p.start=on?t:0;dirty=true}
 if(!on&&l.sid)release(i)
 })
 if(dirty)save()
}
for(const p of state.people)p.start=0;tick(Date.now());save();setInterval(()=>tick(Date.now()),5000)
// One shared, ordered drawing log. Clearing advances the generation so delayed strokes cannot return.
db.exec('CREATE TABLE IF NOT EXISTS drawing(seq INTEGER PRIMARY KEY AUTOINCREMENT, author INTEGER, nonce TEXT UNIQUE, data TEXT)')
const insertDrawing=db.prepare('INSERT OR IGNORE INTO drawing(author,nonce,data) VALUES(?,?,?)')
let generation=db.prepare("SELECT seq FROM drawing WHERE author=-1").get()?.seq||0
function boardSync(i,v,send){
 const cursor=Number.isSafeInteger(v?.cursor)?v.cursor:0
 const ops=v?.ops
 if(!Array.isArray(ops)||ops.length>64)return send('白板请求无效',400)
 const idOK=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x)
 if(v.generation===generation){
 for(const op of ops){
 if(!idOK(op.id))continue
 if(op.clear===true){
 const last=db.prepare('SELECT max(seq) AS n FROM drawing').get().n||0
 if(cursor!==last)return send('有新笔迹，请同步后再次确认清空',409)
 generation=Number(insertDrawing.run(-1,op.id,'{}').lastInsertRowid)
 db.prepare('DELETE FROM drawing WHERE seq<?').run(generation)
 break
 }
 if(!idOK(op.group))continue
 const {id,group,color,size,points}=op
 if(op.undo===true){
 insertDrawing.run(i,id,JSON.stringify({id,group,undo:true}))
 continue
 }
 if(op.rect){
 const {rect,text,image,replaces}=op
 if(!Array.isArray(rect)||rect.length!==4||!rect.every(Number.isInteger))continue
 const [x,y,w,h]=rect
 if(x<0||y<0||w<1||h<1||x+w>1600||y+h>900)continue
 if(typeof image==='string'&&image.length<=1600000&&/^data:image\/(webp|png|jpeg);base64,[a-zA-Z0-9+/]+=*$/.test(image)){
 insertDrawing.run(i,id,JSON.stringify({id,group,rect,image}))
 }else if(typeof text==='string'&&text.trim()&&text.length<=300&&[0,1,2,3].includes(color)&&Number.isInteger(size)&&size>=10&&size<=180){
 insertDrawing.run(i,id,JSON.stringify({id,group,rect,text,color,size,replaces:idOK(replaces)?replaces:undefined}))
 }
 continue
 }
 if(typeof op.text==='string'){
 if(!op.text.trim()||op.text.length>300||op.text.split('\n').length>10||![0,1,2,3].includes(color)||![28,40,56].includes(size))continue
 if(!Array.isArray(points)||points.length!==2||!points.every((n,k)=>Number.isInteger(n)&&n>=0&&n<=(k?900:1600)))continue
 insertDrawing.run(i,id,JSON.stringify({id,group,color,size,points,text:op.text}))
 continue
 }
 if(![0,1,2,3,4].includes(color)||![3,6,10,32].includes(size)||!Array.isArray(points)||points.length<2||points.length>1024||points.length%2||!points.every((n,k)=>Number.isInteger(n)&&n>=0&&n<=(k%2?900:1600)))continue
 insertDrawing.run(i,id,JSON.stringify({id,group,color,size,points}))
 }
 }
 const from=v.generation===generation?Math.max(generation,cursor):generation
 const rows=[];let bytes=0
 for(const row of db.prepare('SELECT seq,author,data FROM drawing WHERE seq>? ORDER BY seq LIMIT 128').iterate(from)){rows.push(row);bytes+=row.data.length;if(bytes>1600000)break}
 send({canObjects:true,canType:true,generation,cursor:rows.at(-1)?.seq??from,more:rows.length===128||bytes>1600000,ops:rows.map(r=>({...JSON.parse(r.data),author:r.author}))})
}
const shelf=require('./shelf.cjs')
const server=http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store')
 res.setHeader('Referrer-Policy','no-referrer')
 const send=(data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data))}
 try{
 if(req.method==='GET'&&/^\/vision\/(?:vision_bundle\.mjs|selfie\.tflite|wasm\/vision_wasm_(?:nosimd_)?internal\.(?:js|wasm))$/.test(req.url)){
 const file='.'+req.url
 res.setHeader('Content-Type',file.endsWith('.wasm')?'application/wasm':file.endsWith('.tflite')?'application/octet-stream':'text/javascript')
 res.setHeader('Cache-Control','public, max-age=86400')
 const data=fs.createReadStream(file)
 data.on('error',()=>res.destroy())
 if(req.headers['accept-encoding']?.includes('gzip')){
 res.setHeader('Content-Encoding','gzip')
 data.pipe(require('node:zlib').createGzip()).pipe(res)
 }else data.pipe(res)
 return
 }
 if(req.url==='/'&&req.method==='GET'){res.setHeader('Content-Type','text/html;charset=utf-8');return res.end(fs.readFileSync('index.html'))}
 if(req.url==='/cinema.js'&&req.method==='GET'){res.setHeader('Content-Type','text/javascript;charset=utf-8');return res.end(fs.readFileSync('cinema.js'))}
 if(req.url==='/shelf.js'&&req.method==='GET'){res.setHeader('Content-Type','text/javascript;charset=utf-8');return res.end(fs.readFileSync('shelf.js'))}
 if(req.url.startsWith('/files'))return await shelf(req,res,send,live,state.people)
 const boardRequest=req.url==='/api/board'
 if((!boardRequest&&req.url!='/api')||req.method!='POST'||req.headers['content-type']!=='application/json')return send('无效请求',404)
 let body=''
 req.setEncoding('utf8')
 for await(const s of req){body+=s;if(body.length>(boardRequest?1700000:64000))return send('内容过长',413)}
 const {token,sid,a,v,nickname,invite:link}=JSON.parse(body)
 if(boardRequest&&a!=='board')return send('请求无效',400)
 if(typeof sid!=='string'||!sid||sid.length>64)return send('无效会话',403)
 const t=Date.now();tick(t)
 let i=live.findIndex(l=>l.token&&l.token===token)
 if(a==='join'){
   if(link!==invite)return send('房间链接无效，请使用房主发来的完整链接',403)
   const user=db.prepare('SELECT * FROM users WHERE username=?').get(typeof v==='string'?v.trim():'')
   if(!user)return send('用户名未添加，请联系房主',403)
   i=live.findIndex(l=>l.uid===user.id)
   if(i>=0&&live[i].sid!==sid)return send('该账号已在线，请先退出原页面或等待 20 秒',409)
   if(i<0){
     i=live.findIndex(l=>!l.sid)
     if(i<0)return send('四个座位已满，请稍后再试',409)
     const display=user.nickname?.trim()||(typeof nickname==='string'?nickname.trim():'')
     if(!display)return send({needsNickname:true})
     if(!user.nickname?.trim()&&display.length>12)return send('昵称最多 12 个字符',400)
     const profile=JSON.parse(user.data)
     state.people[i]={...empty(),...profile,name:display,start:0}
     live[i]={uid:user.id,token:key(),sid,last:t,q:[],cam:false,mic:false,sharing:false}
     tick(t)
   }
 }else if(i<0)return send('登录已过期，请重新输入用户名',401)
 const p=state.people[i],l=live[i]
 if(a==='join'||a==='resume')l.chat=[]
 if(a==='resume'){
   Object.assign(l,{sid,q:[],cam:false,mic:false,sharing:false,token:key()})
 }else if(l.sid!==sid)return send('登录已失效',401)
 if(!db.prepare('SELECT 1 FROM users WHERE id=?').get(l.uid)){release(i);return send('账号不可用',401)}
 if(a==='logout'){release(i);return send({ok:true})}
 const str=(n)=>typeof v==='string'?v.trim().slice(0,n):''
 l.last=t
 if(a==='cinemaExtension'){
 const filename='同桌放映室扩展.zip'
 const archive=fs.readFileSync(require('node:path').join(__dirname,filename))
 res.writeHead(200,{'Content-Type':'application/zip','Content-Length':archive.length,
 'Content-Disposition':"attachment; filename=cinema-extension.zip; filename*=UTF-8''"+encodeURIComponent(filename),
 'X-Content-Type-Options':'nosniff'})
 return res.end(archive)
 }
 if(a==="board")return boardSync(l.uid,v,send)
 const filmError=a==='film'?cinema.control(v,p.name):undefined
 switch(a){
 case 'name':if(str(12))p.name=str(12);break
 case 'subject':p.subject=str(80);p.selected=null;break
 case 'select':{
   const task=p.tasks.find(x=>!x.done&&x.id===v)
   if(task){p.subject=task.text;p.selected=v}
   break
 }
 case 'start':p.start=t;break
 case 'pause':p.start=0;break
 case 'end':p.start=0;p.selected=null;p.subject='';break
 case 'goal':if(Number.isInteger(v)&&v>0&&v<=1440)p.goal=v;break
 case 'add':if(str(80)&&p.tasks.length<100)p.tasks.push({id:key(),text:str(80),done:false});break
 case 'toggle':for(const x of p.tasks)if(x.id===v){if(linkedTask(p)===x){p.subject='';p.selected=null}x.done=!x.done}break
 case 'delete':if(linkedTask(p)?.id===v){p.subject='';p.selected=null}p.tasks=p.tasks.filter(x=>x.id!==v);break
 case 'chat':{
   const text=str(300)
   if(text){
     const message={name:p.name,text,t,i}
     for(const peer of live)if(peer.sid){
       peer.chat.push(message)
       if(peer.chat.length>80)peer.chat.shift()
     }
   }
   break
 }
 case 'media':l.cam=!!v.cam;l.mic=!!v.mic;l.sharing=l.cam&&!!v.sharing;break
 case 'signal':{const dest=live[v.to];if(Number.isInteger(v.to)&&dest?.sid&&dest.sid===v.sid&&dest.q.length<80)dest.q.push({from:i,sid,data:v.data});break}
 }
 if(a&&a!=='signal'&&a!=='chat')save()
 send({i,film:cinema.view(),filmError,uid:l.uid,session:(a==='join'||a==='resume')?l.token:undefined,linked:linkedTask(p)?.id,lifetime:(p.previous??0)+p.total,goal:p.goal,tasks:p.tasks,chat:l.chat,q:l.q.splice(0),people:state.people.map(({name,total,start,subject},j)=>{
 const {sid,cam,mic,sharing}=live[j];return {name,total,running:!!start,subject,sid,cam,mic,sharing}
 })})
 }catch{send('请求失败',400)}
})
server.listen(process.env.TEST_ROOM?0:3784,'127.0.0.1',()=>{
 function links(url){console.log('共享入口  '+url+'/#'+invite)}
 links('http://127.0.0.1:'+server.address().port)
 if(process.argv.includes('--share')){
 const tunnel=require('node:child_process').spawn('./cloudflared.exe',['tunnel','--no-autoupdate','--protocol','http2','--url','http://127.0.0.1:3784'],{windowsHide:true})
 tunnel.stderr.on('data',buf=>{const url=String(buf).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);if(url){console.log('外网入口，所有同桌共用同一链接，关闭窗口后失效');links(url[0])}else if(String(buf).includes(' ERR '))console.log(String(buf))})
 tunnel.on('exit',()=>console.log('隧道已关闭，本地仍可使用'))
 process.on('exit',()=>tunnel.kill())
 }
})




