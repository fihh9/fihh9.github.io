import type * as THREE from 'three'
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh'

/** Keep exact triangle grounding at high terrain density without scanning every
 * triangle for every plant. Only these immutable terrain meshes opt in. */
export function accelerateTerrain(mesh:THREE.Mesh){
  if(!mesh.geometry.boundsTree)mesh.geometry.boundsTree=new MeshBVH(mesh.geometry,{targetLeafSize:12})
  mesh.raycast=acceleratedRaycast
  return mesh
}
