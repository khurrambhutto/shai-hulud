import bpy, numpy as np
bpy.ops.wm.open_mainfile(filepath='Dune-Blender-Collection/Projects/Shai-Hulud.blend',use_scripts=False)
with open('worm.bin','wb') as f:
 for o in sorted(bpy.context.scene.objects,key=lambda o:o.name):
  if not o.name.startswith(('01 ','02 ','03 ')):continue
  v=np.empty(len(o.data.vertices)*3,np.float32)
  o.data.vertices.foreach_get('co',v)
  v=v.reshape(-1,3)[:,[0,2,1]]
  if o.name.startswith('01'):
   v=v.reshape(871,480,3)[::2,::3].copy()
   # Recover each ring's cross-section in its original local frame.
   for i,r in enumerate(v):
    y=i*.12
    a=np.array([1,0,-.58+.58*np.cos(.145*y)])
    a/=np.linalg.norm(a)
    b=np.cross([.58-.58*np.cos(.145*y),-.3564*np.sin(.22*min(y,14.28)),1],a)
    b/=np.linalg.norm(b)
    d=r-r.mean(axis=0)
    blend=min(y/2,1)
    r[:,2]=r[:,2]*(1-blend)+y*blend
    r[:,0]=(1-blend)*r[:,0]+blend*(d@a)
    r[:,1]=(1-blend)*r[:,1]+blend*(d@b)
  elif o.name.startswith('02'): v=v.reshape(161,480,3)[::2,::3]
  else: v=v.reshape(-1,7,5,3)[:,::3,[0,2,4],:]
  (v*[6500,6500,560]).round().astype('<i2').tofile(f)
