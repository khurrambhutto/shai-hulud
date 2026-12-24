"""Pack the mounted figure, including bevelled curves, from the supplied scene."""
import bpy, numpy as np
bpy.ops.wm.open_mainfile(filepath='Dune-Blender-Collection/Projects/Dune-Crossing.blend',use_scripts=False)
for curve in bpy.data.curves:
 curve.resolution_u=4
 curve.bevel_resolution=1
for obj in bpy.data.objects:
 if obj.name.startswith('Steering line'):
  obj.data.resolution_u=1
  obj.data.bevel_depth=.009
deps=bpy.context.evaluated_depsgraph_get()
rider=bpy.data.collections['Fremen | Rider and tackle']
root=next(o for o in rider.objects if o.type=='EMPTY')
xyz=[];faces=[];base=0
for obj in rider.objects:
 if obj==root:continue
 o=obj.evaluated_get(deps)
 mesh=o.to_mesh()
 mesh.calc_loop_triangles()
 p=np.empty(len(mesh.vertices)*3,np.float32)
 mesh.vertices.foreach_get('co',p)
 mat=np.array(root.matrix_world.inverted()@o.matrix_world)
 p=p.reshape(-1,3)@mat[:3,:3].T+mat[:3,3]
 p=p[:,[0,2,1]]*[1,1,-1]
 if obj.name.startswith(('Sole','Maker hook','Steering','Windblown')):print(obj.name,p.min(0),p.max(0))
 color=np.power(np.array(mesh.materials[0].diffuse_color[:3]),1/2.2)
 kind=1 if obj.name.startswith('Windblown') else 2 if mesh.materials[0].name.startswith('Burnished') else 0
 xyz.append(np.column_stack([np.rint(p*11000),np.tile([*np.rint(color*255),kind],(len(p),1))]))
 tri=np.empty(len(mesh.loop_triangles)*3,np.int32)
 mesh.loop_triangles.foreach_get('vertices',tri)
 faces.append(tri+base)
 base+=len(p)
 o.to_mesh_clear()
print(base)
with open('rider.bin','wb') as f:
 np.array([base],'<u4').tofile(f)
 v=np.vstack(xyz)
 v[:,:3].astype('<i2').tofile(f)
 v[:,3:].astype('u1').tofile(f)
 np.concatenate(faces).astype('<u4').tofile(f)
