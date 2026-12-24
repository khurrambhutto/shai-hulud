// A tube turns inside out if its bend radius drops below the radius of a ring.
// Relax only those bends. Leave the player path and the broad jump arc intact.
export function fillSpine(ride,points){
 for(let i=0;i<points.length;i+=4)ride.sample(i/8-.5,points,i)
 // The lip extends ahead of the path. Extrapolate its tangent so the
 // negative side of the first ring tilts with the mouth on takeoff.
 points[1]=points[5]-(points[13]-points[5])*.5
 // At half-metre intervals, limit second differences to 0.25 / 4.2 m.
 // Alternate scan direction so corrections do not bias the travelling wave.
 const bound=.25/4.2
 for(let pass=0;pass<64;pass++){
  let largest=0
  const reverse=pass%2
  for(let j=5;j<points.length-4;j+=4){
   const i=reverse?points.length-2-j:j
   const d=points[i-4]+points[i+4]-2*points[i]
   if(Math.abs(d)<bound)continue
   const excess=d-Math.sign(d)*bound
   largest=Math.max(largest,Math.abs(excess))
   points[i]+=excess*.51
   points[i-4]-=excess*.045
   points[i+4]-=excess*.045
  }
  if(largest<.0005)break
 }
}
