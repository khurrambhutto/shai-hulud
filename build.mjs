import {build} from 'esbuild'
import fs from 'node:fs'
const js=(await build({entryPoints:['main.js'],bundle:true,loader:{'.mp3':'binary'},minify:true,write:false})).outputFiles[0].text
const source=fs.readFileSync('shell.html','utf8').replace('/*bundle*/',()=>js)
fs.writeFileSync('index.html',source.replace(/(WORM|RIDER)_BYTES/g,(_,name)=>fs.readFileSync(name.toLowerCase()+'.bin').toString('base64')))
