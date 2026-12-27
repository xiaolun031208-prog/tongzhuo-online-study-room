;(()=>{
 const panel=$('#shelf'),list=$('#fileList'),folder=$('#folder'),query=$('#fileQuery')
 $('#upload').disabled=true;$('#newFolder').disabled=true
 const action=$('#fileAction'),preview=$('#preview'),picker=$('#filePicker')
 let library,revision='',loading=false,uploading=false,previewURL='',sequence=0
 const message=text=>$('#fileNotice').textContent=text
 const size=n=>n<1024?n+' B':n<1048576?Math.ceil(n/1024)+' KB':n<1073741824?(n/1048576).toFixed(1)+' MB':(n/1073741824).toFixed(1)+' GB'
 const node=(tag,text,cls='')=>{const el=document.createElement(tag);el.textContent=text;el.className=cls;return el}
 const button=(label,fn)=>{const b=node('button',label);b.onclick=fn;return b}
 async function request(path='',method='GET',name='',target=0,body){
 const response=await fetch('/files'+path,{method,body,headers:{Authorization:'Bearer '+token,'X-Session':sid,'X-Name':encodeURIComponent(name),'X-Folder':String(target)},signal:AbortSignal.timeout(body||path.length>30?180000:10000)})
 if(!response.ok)throw Error(await response.json().catch(()=> '文件服务暂时不可用'))
 return response
 }
 function report(err){message(err.message||'请求失败，请稍后再试')}
 function options(select,all=false){
 select.replaceChildren(new Option('未分类','0'),...library.folders.map(f=>new Option(f.name,String(f.id))))
 if(all)select.prepend(new Option('全部文件','-1'))
 }
 async function refresh(){
 if(loading||!panel.open)return
 loading=true
 try{
 const data=await (await request()).json()
 const next=JSON.stringify(data)
 if(revision===next)return
 revision=next
 library=data
 $('#upload').disabled=uploading;$('#newFolder').disabled=false
 const previous=folder.value||'-1'
 options(folder,true)
 folder.value=previous
 if(!folder.value)folder.value='-1'
 renderFiles()
 }catch(e){report(e)}finally{loading=false}
 }
 function renderFiles(){
 if(!library)return
 const id=Number(folder.value),q=query.value.trim().toLowerCase()
 const files=library.files.filter(f=>(id===-1||f.folder===id)&&f.name.toLowerCase().includes(q))
 const current=library.folders.find(f=>f.id===id)
 $('#dropFolder').hidden=current?.owner!==room.uid||library.files.some(f=>f.folder===id)
 $('#usage').textContent=files.length+' 个文件 · 书架已用 '+size(library.used)+' / '+size(library.quota)
 list.replaceChildren()
 if(!files.length)list.append(node('p',q?'没有匹配的文件':'这里还没有文件，点击「上传文件」分享学习资料。'))
 for(const f of files){
 const row=node('div','','fileRow'),info=node('div','','fileDetails'),buttons=node('div','','fileButtons')
 const ext=f.name.match(/\.([a-z0-9]{1,5})$/i)?.[1].toUpperCase()||'文件'
 const label=library.folders.find(d=>d.id===f.folder)?.name||'未分类'
 info.append(node('b',f.name),node('small',[f.author,size(f.size),new Date(f.created).toLocaleString('zh-CN',{dateStyle:'short',timeStyle:'short'}),label].join(' · ')))
 if(f.preview)buttons.append(button('预览',()=>read(f,true)))
 buttons.append(button('下载',()=>read(f,false)))
 if(f.owner===room.uid||library.role==='admin'){
 if(f.owner===room.uid&&library.folders.length)buttons.append(button('移动',()=>ask('move',f)))
 const del=button('删除',()=>ask('delete',f));del.dataset.delete='true';buttons.append(del)
 }
 row.append(node('div',ext,'fileIcon'),info,buttons);list.append(row)
 }
 }
 function save(url,name){
 const a=document.createElement('a')
 a.href=url;a.download=name;document.body.append(a);a.click();a.remove()
 }
 async function read(f,show){
 const ticket=++sequence
 try{
 message('正在读取文件…')
 const blob=await (await request('/'+f.id)).blob()
 if(!panel.open||ticket!==sequence)return
 message('')
 if(!show){
 const url=URL.createObjectURL(blob);save(url,f.name);setTimeout(()=>URL.revokeObjectURL(url),30000);return
 }
 if(!['image/png','image/jpeg','image/webp','application/pdf'].includes(f.preview))return
 previewURL=URL.createObjectURL(blob.slice(0,blob.size,f.preview))
 const el=document.createElement(f.preview==='application/pdf'?'iframe':'img')
 el.title=f.name;el.src=previewURL
 $('#previewName').textContent=f.name
 $('#reader').replaceChildren(el)
 $('#saveCopy').onclick=()=>save(previewURL,f.name)
 preview.showModal()
 }catch(e){report(e)}
 }
 $('#closePreview').onclick=()=>preview.close()
 preview.onclose=()=>{$('#reader').replaceChildren();URL.revokeObjectURL(previewURL);previewURL=''}
 function ask(type,file){
 const input=$('#folderName'),target=$('#targetFolder'),ok=$('#confirmFile')
 input.hidden=type!=='create';input.value='';input.setCustomValidity('')
 target.hidden=type!=='move'
 const del=type==='delete'||type==='drop'
 if(type==='move'){options(target);target.value=String(file.folder)}
 $('#actionTitle').textContent={create:'新建文件夹',delete:'删除共享文件？',drop:'删除空文件夹？',move:'移动文件'}[type]
 $('#actionText').textContent=del?'删除「'+file.name+'」后，所有同桌都将无法访问，且无法撤销。':file?.name||''
 ok.className=del?'danger':'primary';ok.textContent=del?'确认删除':'确定'
 input.oninput=()=>input.setCustomValidity('')
 ok.onclick=async()=>{
 const name=input.value.trim()
 if(type==='create'&&!name){input.setCustomValidity('请输入文件夹名称');input.reportValidity();return}
 action.close()
 try{
 if(type==='create')await request('/folders','POST',name)
 if(type==='drop')await request('/folders','DELETE','',file.id)
 if(type==='delete')await request('/'+file.id,'DELETE')
 if(type==='move')await request('/'+file.id,'PATCH','',target.value)
 message('');await refresh()
 if(type==='create'){
 const f=library.folders.find(x=>x.name===name)
 if(f){folder.value=String(f.id);query.value='';renderFiles()}
 }
 }catch(e){report(e)}
 }
 action.showModal()
 if(!input.hidden)input.focus()
 }
 async function upload(files){
 if(!library||uploading){message('请等待书架加载或当前上传完成');return}
 if(!files.length)return
 uploading=true;$('#upload').disabled=true
 const id=Math.max(0,Number(folder.value)),errors=[]
 query.value=''
 let count=0
 try{
 for(const file of files){
 message('正在上传 '+(++count)+' / '+files.length+' · '+file.name)
 try{
 if(!file.size||file.size>library.max)throw Error('请选择非空且不超过 50 MB 的文件')
 await request('','POST',file.name,id,file)
 }catch(e){errors.push(file.name+' · '+e.message)}
 }
 await refresh()
 message(errors.length?errors.join('，'):'已分享 '+count+' 个文件')
 }finally{uploading=false;$('#upload').disabled=false}
 }
 $('#openShelf').onclick=()=>{if(room&&!stopped){panel.showModal();refresh()}}
 $('#closeShelf').onclick=()=>panel.close()
 panel.onclose=()=>{sequence++;if(!uploading)message('')}
 $('#newFolder').onclick=()=>ask('create')
 $('#dropFolder').onclick=()=>ask('drop',library.folders.find(f=>f.id===Number(folder.value)))
 $('#cancelFile').onclick=()=>action.close()
 $('#upload').onclick=()=>picker.click()
 picker.onchange=()=>{const files=Array.from(picker.files);picker.value='';upload(files)}
 folder.onchange=query.oninput=renderFiles
 panel.ondragover=e=>{e.preventDefault();panel.classList.add('drag')}
 panel.ondragleave=()=>panel.classList.remove('drag')
 panel.ondrop=e=>{e.preventDefault();panel.classList.remove('drag');upload(Array.from(e.dataTransfer.files))}
 setInterval(refresh,3000)
})()

