const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const db=require('./users.cjs')
const {pipeline}=require('node:stream/promises')
const {Transform}=require('node:stream')
const dir=process.env.TEST_ROOM?fs.mkdtempSync(path.join(require('node:os').tmpdir(),'study-test-')):
 path.join(process.env.LOCALAPPDATA||require('node:os').homedir(),'TongZhuo','Bookshelf')
fs.mkdirSync(dir,{recursive:true})
if(process.env.TEST_ROOM)process.on('exit',()=>{for(const f of fs.readdirSync(dir))fs.unlinkSync(path.join(dir,f));fs.rmdirSync(dir)})
db.exec(`CREATE TABLE IF NOT EXISTS folders(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT UNIQUE,owner INTEGER);
CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY,name TEXT,size INTEGER,owner INTEGER,author TEXT,created INTEGER,folder INTEGER,preview TEXT);`)
const max=50*1024*1024,quota=2*1024**3
const used=()=>db.prepare('SELECT coalesce(sum(size),0) n FROM files').get().n
let reserved=0
function previewType(head,name){
 if(/\.pdf$/i.test(name)&&head.toString('ascii',0,5)==='%PDF-')return 'application/pdf'
 if(/\.png$/i.test(name)&&head.toString('hex',0,8)==='89504e470d0a1a0a')return 'image/png'
 if(/\.jpe?g$/i.test(name)&&head.toString('hex',0,3)==='ffd8ff')return 'image/jpeg'
 if(/\.webp$/i.test(name)&&head.toString('ascii',0,4)==='RIFF'&&head.toString('ascii',8,12)==='WEBP')return 'image/webp'
 return ''
}
module.exports=async function shelf(req,res,send,live,people){
 const session=req.headers.authorization
 const index=live.findIndex(l=>l.token&&session==='Bearer '+l.token&&l.sid===req.headers['x-session']&&Date.now()-l.last<20000)
 const uid=live[index]?.uid
 const account=uid&&db.prepare('SELECT role FROM users WHERE id=?').get(uid)
 if(!account)return send('请重新登录',401)
 const method=req.method
 const folder=Number(req.headers['x-folder']||0)
 const name=decodeURIComponent(req.headers['x-name']||'').trim()
 const validName=name&&!/[\\/\x00-\x1f\x7f]/.test(name)&&name!=='.'&&name!=='..'
 const validFolder=()=>folder===0||db.prepare('SELECT 1 FROM folders WHERE id=?').get(folder)
 if(req.url==='/files'&&method==='GET'){
 return send({role:account.role,used:used(),quota,max,folders:db.prepare('SELECT * FROM folders ORDER BY id').all(),files:db.prepare('SELECT * FROM files ORDER BY created DESC').all()})
 }
 if(req.url==='/files/folders'&&method==='POST'){
 if(!validName||name.length>40)return send('文件夹名称无效',400)
 if(!db.prepare('INSERT OR IGNORE INTO folders(name,owner) VALUES(?,?)').run(name,uid).changes)return send('已有同名文件夹',409)
 return send(true)
 }
 if(req.url==='/files/folders'&&method==='DELETE'){
 if(db.prepare('SELECT 1 FROM files WHERE folder=?').get(folder))return send('只能删除空文件夹',409)
 if(!db.prepare('DELETE FROM folders WHERE owner=? AND id=?').run(uid,folder).changes)return send('只能删除自己创建的文件夹',403)
 return send(true)
 }
 if(req.url==='/files'&&method==='POST'){
 const size=Number(req.headers['content-length'])
 if(!validName||name.length>255||!validFolder())return send('文件名或文件夹无效',400)
 if(!Number.isSafeInteger(size)||size<=0||size>max)return send('请选择非空且不超过 50 MB 的文件',413)
 if(used()+reserved+size>quota)return send('书架剩余空间不足',413)
 const id=crypto.randomUUID(),dest=path.join(dir,id)
 let head=Buffer.alloc(0),bytes=0
 reserved+=size
 try{
 await pipeline(req,new Transform({transform(chunk,enc,done){
 bytes+=chunk.length
 if(head.length<12)head=Buffer.concat([head,chunk.subarray(0,12-head.length)])
 done(null,chunk)
 }}),fs.createWriteStream(dest,{flags:'wx'}))
 if(bytes!==size||!validFolder()||live[index].uid!==uid||'Bearer '+live[index].token!==session)throw Error()
 db.prepare('INSERT INTO files VALUES(?,?,?,?,?,?,?,?)').run(id,name,size,uid,people[index].name,Date.now(),folder,previewType(head,name))
 return send(true)
 }catch{
 await fs.promises.unlink(dest).catch(()=>{})
 if(!res.destroyed)return send('上传失败，请检查网络和磁盘空间',500)
 }finally{reserved-=size}
 return
 }
 const id=req.url.match(/^\/files\/([a-f0-9-]{36})$/)?.[1]
 const file=id&&db.prepare('SELECT * FROM files WHERE id=?').get(id)
 if(!file)return send('文件已不存在',404)
 const dest=path.join(dir,file.id)
 if(method==='GET'){
 if(!fs.existsSync(dest))return send('本机未找到该文件',404)
 res.setHeader('Content-Type','application/octet-stream')
 res.setHeader('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(file.name))
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Content-Length',file.size)
 await pipeline(fs.createReadStream(dest),res).catch(()=>res.destroy())
 return
 }
 if(file.owner!==uid&&!(method==='DELETE'&&account.role==='admin'))return send('只能管理自己上传的文件',403)
 if(method==='DELETE'){
 try{fs.unlinkSync(dest)}catch(e){if(e.code!=='ENOENT')return send('文件正在使用，请稍后再试',409)}
 db.prepare('DELETE FROM files WHERE id=?').run(id)
 return send(true)
 }
 if(method==='PATCH'&&validFolder()){
 db.prepare('UPDATE files SET folder=? WHERE id=?').run(folder,id)
 return send(true)
 }
 send('请求无效',400)
}
