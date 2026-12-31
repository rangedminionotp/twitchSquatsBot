import {context} from 'esbuild'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {delimiter} from 'node:path'

const file = name=>fileURLToPath(new URL(name,import.meta.url))
const host='127.0.0.1'
const port=Number(process.env.PLAY_LAB_PORT??18736)
const cloudPort=Number(process.env.DUO_CLOUD_PORT??18090)
if(![port,cloudPort].every(n=>Number.isInteger(n)&&n>0&&n<=65535) || port===cloudPort) throw Error('Invalid preview ports')
const bundle=await context({entryPoints:[file('main.jsx')],bundle:true,write:false,format:'esm',
  jsx:'automatic',external:['/vision/*'],minify:true,define:{__DUO_CLOUD__:JSON.stringify(`http://${host}:${cloudPort}`),'process.env.NODE_ENV':'"production"'}})
const types={gif:'image/gif',svg:'image/svg+xml',css:'text/css',js:'text/javascript',mjs:'text/javascript',woff2:'font/woff2',png:'image/png',
  webp:'image/webp',webm:'video/webm',wasm:'application/wasm',task:'application/octet-stream'}
const page=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Exerfries · Play lab</title><link rel="icon" href="/assets/home-sweat-cat-8044eeeabe.webp">
<link rel="stylesheet" href="/assets/exerfries.css"><link rel="stylesheet" href="/assets/live-control.css">
<link rel="stylesheet" href="/lab.css"></head><body class="react-console"><div id="root"></div><script type="module" src="/lab.js"></script></body></html>`
// Single serialized bridge to the isolated Donations repository. No cloud config.
const lab=spawn('python',['-B','-u',file('donation_lab.py')],{
  cwd:file('../../'), windowsHide:true,
  env:{...process.env,PYTHONPATH:['../../','../../../cloud-python','../../../fries-deps'].map(file).join(delimiter)},
  stdio:['pipe','pipe','inherit']
})
const pending=[]
createInterface({input:lab.stdout}).on('line',line=>pending.shift()?.(line))
lab.on('close',()=>{for(const resolve of pending.splice(0)) resolve(null)})
lab.on('error',()=>console.error('Could not start the local donation service.'))
async function donations(req,res){
  if(req.headers.origin!==`http://${host}:${port}` || req.headers['content-type']!=='application/json'){
    res.writeHead(403);return res.end()
  }
  const chunks=[]
  let size=0
  for await(const chunk of req){
    if((size+=chunk.length)>16384){res.writeHead(413);return res.end()}
    chunks.push(chunk)
  }
  const input=JSON.parse(Buffer.concat(chunks).toString())
  if(!lab.stdin.writable || pending.length>=32){res.writeHead(503);return res.end()}
  const output=await new Promise(resolve=>{
    pending.push(resolve)
    lab.stdin.write(JSON.stringify(input)+'\n')
  })
  res.writeHead(output?200:503,{'Content-Type':'application/json','Cache-Control':'no-store'})
  res.end(output??'{}')
}
createServer(async(req,res)=>{
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; worker-src 'self' blob:; frame-ancestors 'none'; form-action 'none'")
  res.setHeader('Cache-Control','no-cache')
  const url=req.url
  try {
    if(req.headers.host!==host+':'+port) throw Error()
    if(req.method==='POST'&&url==='/lab/donations') return await donations(req,res)
    if(req.method!=='GET') throw Error()
    let data
    if(url==='/') data=page
    else if(url==='/lab.js') data=(await bundle.rebuild()).outputFiles[0].contents
    else if(url==='/lab.css') data=await readFile(file('lab.css'))
    else if(/^\/assets\/[\w-]+\.(css|woff2|webp|png|webm|gif)$/.test(url)) data=await readFile(file('../../static/cloud/'+url.slice(8)))
    else if(/^\/art\/[\w-]+\.(png|webp|svg)$/.test(url)) data=await readFile(file(url.slice(1)))
    else if(url==='/vision/vision_bundle.mjs') data=await readFile(file('../node_modules/@mediapipe/tasks-vision/vision_bundle.mjs'))
    else if(url==='/vision/pose_landmarker_lite.task') data=await readFile(file('../../../streamlabs/pose_landmarker_lite.task'))
    else if(/^\/vision\/vision_wasm_[\w]+\.(js|wasm)$/.test(url)) data=await readFile(file('../node_modules/@mediapipe/tasks-vision/wasm/'+url.slice(8)))
    else throw Error()
    res.writeHead(200,{'Content-Type':types[url.split('.').pop()]||'text/html;charset=utf-8'})
    res.end(data)
  } catch {res.writeHead(404); res.end()}
}).listen(port,host,()=>console.log('Play lab http://'+host+':'+port))
