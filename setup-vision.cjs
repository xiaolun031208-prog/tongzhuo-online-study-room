const fs=require('node:fs'), path=require('node:path'), os=require('node:os')
const {execFileSync}=require('node:child_process')
const {createHash}=require('node:crypto')
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'tongzhuo-vision-'))
function fetchFile(url,name,hash){
 const file=path.join(temp,name)
 execFileSync('curl',['-fsSL','--retry','2','--max-time','120','-o',file,url],{stdio:'inherit'})
 if(createHash('sha256').update(fs.readFileSync(file)).digest('hex')!==hash)throw Error('校验失败 '+name)
 return file
}
try{
 const archive=fetchFile('https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-0.10.22-rc.20250304.tgz','vision.tgz','22394f64b4ad92d1e97a586ea08002d73735a390b726af40beac9bb3b0cc6563')
 const model=fetchFile('https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite','selfie.tflite','191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b')
 const dest=path.join(__dirname,'vision')
 fs.mkdirSync(dest,{recursive:true})
 execFileSync('tar',['-xf',archive,'-C',dest,'--strip-components','1','package/wasm','package/vision_bundle.mjs','package/package.json'],{stdio:'inherit'})
 fs.copyFileSync(model,path.join(dest,'selfie.tflite'))
 console.log('已准备好背景模糊资源')
}finally{fs.rmSync(temp,{recursive:true,force:true})}
