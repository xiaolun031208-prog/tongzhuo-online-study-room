let film=null,revision=0
function parseVideo(value){
 const input=value.trim()
 const liveId=input.match(/^[1-9]\d{0,15}$/)?.[0]||
 input.match(/(?:^|\s)(?:https?:\/\/)?live\.bilibili\.com\/(?:blanc\/|h5\/)?([1-9]\d{0,15})\/?(?=[?#\s]|$)/i)?.[1]
 if(liveId)return {liveId}
 const id=input.match(/^(BV[a-zA-Z0-9]{10}|av\d{1,16}|ep\d{1,16})$/i)?.[1]
 const link=input.match(/https?:\/\/(?:(?:www|m)\.)?bilibili\.com\/(?:video|bangumi\/play)\/(BV[a-zA-Z0-9]{10}|av\d{1,16}|ep\d{1,16})(?=[/?#\s]|$)[^\s]*/i)
 const code=id||link?.[1]
 if(!code)return null
 const params=new URLSearchParams(link?new URL(link[0]).search:'')
 const page=Number(params.get('p')),time=Number(params.get('t'))
 return {code:code.slice(0,2).toLowerCase()==='bv'?'BV'+code.slice(2):code.toLowerCase(),page:Number.isInteger(page)&&page>0&&page<=9999?page:1,position:Number.isFinite(time)&&time>=0&&time<604800?Math.floor(time):0}
}
function nowPosition(){
 return film?film.position+(film.playing?Math.max(0,Date.now()-film.at)/1000:0):0
}
function control(action,by){
 if(action?.op==='load'&&typeof action.value==='string'){
 const video=parseVideo(action.value.slice(0,2048))
 if(!video)return '请输入 B 站视频或直播间完整链接、BV 号、AV 号或直播间号'
 film=video.liveId?video:{...video,playing:false,rate:1,source:revision+1}
 }else{
 if(!film||action?.revision!==revision)return '放映状态已变化，请重试'
 if(action.op==='stop')film=null
 else if(film.liveId)return '直播不支持同步播放控制'
 else if(action.op==='player'){
 const {time,rate,playing}=action
 if(!Number.isFinite(time)||time<0||time>=604800||!Number.isFinite(rate)||rate<.25||rate>4||typeof playing!=='boolean')return '无效播放参数'
 film.position=time;film.playing=playing;film.rate=rate
 }
 else if(action.op==='play'||action.op==='pause'){
 film.position=nowPosition();film.playing=action.op==='play'
 }else if(action.op==='seek'&&Number.isInteger(action.seconds)&&action.seconds>=0&&action.seconds<604800)film.position=action.seconds
 else return '时间无效'
 }
 revision++
 if(film)Object.assign(film,{at:Date.now(),revision,by})
}
module.exports={control,view:()=>film?.liveId?{...film}:film?{...film,position:nowPosition()}:null,reset:()=>{film=null}}
