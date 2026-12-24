import {build} from 'esbuild'
import fs from 'node:fs'
import {pack} from './pack.mjs'
const load=name=>{const b=fs.readFileSync(name);return b.buffer.slice(b.byteOffset,b.byteOffset+b.length)}
const base64=(values,stride)=>Buffer.from(pack(values,stride)).toString('base64')
const worm=new Int16Array(load('worm.bin')),rider=load('rider.bin'),count=new Uint32Array(rider,0,1)[0]
const index=new Uint32Array(rider,4+10*count)
const models={
 worm:base64(worm,3),wormLength:worm.length,
 riderCount:count,riderIndices:index.length,
 position:base64(new Int16Array(rider,4,count*3),3),
 tint:base64(new Uint8Array(rider,4+6*count,count*4),4),
 index:base64(index,3)
}
const js=(await build({entryPoints:['main.js'],bundle:true,loader:{'.mp3':'base64'},define:{MODELS:JSON.stringify(models)},minify:true,write:false})).outputFiles[0].text
fs.writeFileSync('index.html',fs.readFileSync('shell.html','utf8').replace('/*bundle*/',()=>js))
