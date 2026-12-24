import assert from 'node:assert/strict'
import fs from 'node:fs'
import {BufferGeometry,BufferAttribute} from 'three'
import {pack,unpack} from './pack.mjs'
import {vertexNormals} from './normals.js'

// Packing must return every value of the shipped models and its limits.
const load=name=>{const b=fs.readFileSync(name);return b.buffer.slice(b.byteOffset,b.byteOffset+b.length)}
const rider=load('rider.bin'),count=new Uint32Array(rider,0,1)[0]
const position=new Int16Array(rider,4,count*3),index=new Uint32Array(rider,4+10*count)
for(const [values,stride] of [
 [new Int16Array(load('worm.bin')),3],[position,3],[index,3],[new Uint8Array(rider,4+6*count,count*4),4],
 [Int16Array.of(-32768,32767,-32768,0,-1,1),1]
])assert.deepEqual(unpack(pack(values,stride),new values.constructor(values.length),stride),values.slice())

// The fast normals match Three.js to the bit.
const g=new BufferGeometry(),xyz=Float32Array.from(position,n=>n/11000)
g.setAttribute('position',new BufferAttribute(xyz,3));g.setIndex(new BufferAttribute(index,1));g.computeVertexNormals()
assert.deepEqual(vertexNormals(xyz,index),g.attributes.normal.array)
console.log('Packed geometry passed')
