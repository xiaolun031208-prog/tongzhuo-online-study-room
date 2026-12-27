const {DatabaseSync}=require('node:sqlite')
const db=new DatabaseSync(process.env.TEST_ROOM?':memory:':require('node:path').join(__dirname,'study.db'))
db.exec(`PRAGMA busy_timeout=3000;
CREATE TABLE IF NOT EXISTS users(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 username TEXT NOT NULL UNIQUE CHECK(length(username) BETWEEN 1 AND 32 AND username=trim(username)),
 data TEXT NOT NULL DEFAULT '{}'
);`)
// Old profiles used the username as the automatic display name.
db.exec('BEGIN IMMEDIATE')
try{
 if(!db.prepare('PRAGMA table_info(users)').all().some(c=>c.name==='nickname')){
   db.exec('ALTER TABLE users ADD COLUMN nickname TEXT')
   const migrate=db.prepare('UPDATE users SET nickname=?, data=? WHERE id=?')
   for(const row of db.prepare('SELECT id,username,data FROM users').all()){
     const {name,...profile}=JSON.parse(row.data)
     const nickname=typeof name==='string'&&name.trim()!==row.username?name.trim():''
     migrate.run(nickname||null,JSON.stringify(profile),row.id)
   }
 }
 if(!db.prepare('PRAGMA table_info(users)').all().some(c=>c.name==='role')){
   db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin'))")
 }
 db.exec('COMMIT')
}catch(err){db.exec('ROLLBACK');throw err}
module.exports=db
if(require.main===module){
 const input=require('node:readline').createInterface({input:process.stdin,output:process.stdout})
 console.log('已添加的用户名：',db.prepare('SELECT username FROM users ORDER BY id').all().map(r=>r.username).join('、')||'暂无')
 function add(){
 input.question('请输入新用户名，直接回车退出：',v=>{
 const name=v.trim()
 if(!name){input.close();db.close();return}
 if(name.length>32||/[\x00-\x1f]/.test(name))console.log('请输入 1 至 32 个字符。')
 else console.log(db.prepare('INSERT INTO users(username,role) VALUES(?,?) ON CONFLICT(username) DO NOTHING').run(name,'user').changes?'已添加普通用户，可立即登录。':'用户名已存在。')
 add()
 })
 }
 add()
}
