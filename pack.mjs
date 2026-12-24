// Lossless geometry packing: the difference from an earlier value, zigzagged
// into a variable-length integer. Shared by the build and the game.
export function pack(values,stride){
 const out=[]
 for(let i=0;i<values.length;i++){
  const d=values[i]-(i<stride?0:values[i-stride])
  let n=d<0?-2*d-1:2*d
  while(n>127){out.push(n%128+128);n=Math.floor(n/128)}
  out.push(n)
 }
 return Uint8Array.from(out)
}
export function unpack(bytes,out,stride){
 for(let i=0,k=0;i<out.length;i++){
  let b=bytes[k++],n=b&127
  for(let shift=7;b>127;shift+=7){b=bytes[k++];n|=(b&127)<<shift}
  out[i]=(n>>>1^-(n&1))+(i<stride?0:out[i-stride])
 }
 return out
}
