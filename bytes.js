export function decode(base64){
 if(Uint8Array.fromBase64)return Uint8Array.fromBase64(base64)
 const text=atob(base64),bytes=new Uint8Array(text.length)
 for(let i=0;i<bytes.length;i++)bytes[i]=text.charCodeAt(i)
 return bytes
}
