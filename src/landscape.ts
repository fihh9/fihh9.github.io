import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { leafMaterial, scannedMaterial, triplanar } from './lib/materials'
import { seabedHeight, reefValleyHeight, escarpmentHeight } from './bathymetry'
import { accelerateTerrain } from './lib/terrain-raycast'

/** Persistent terrain layers, not camera-following scenery or depth-swapped sets. */
export function addLandscape(scene:THREE.Scene,time:{value:number},mobile:boolean){
  const root=new THREE.Group();root.name='World / archipelago, reef valleys and abyssal gardens';scene.add(root)
  const underwater=new THREE.Group();underwater.name='World / submerged landscape';underwater.userData.submergedOnly=true;root.add(underwater)
  let seed=318765
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return(seed>>>0)/4294967296}
  const stone=scannedMaterial('limestone',1,0xa4b4ae);triplanar(stone,.23)
  const coral=scannedMaterial('coral',1,0xffffff);coral.roughness=.94
  const up=new THREE.Vector3(0,1,0),dummy=new THREE.Object3D(),ray=new THREE.Raycaster(),down=new THREE.Vector3(0,-1,0)
  let attachments=0,maxGap=0
  function terrain(name:string,width:number,length:number,cx:number,cz:number,height:(x:number,z:number)=>number,material:THREE.Material,detail=1){
    const g=new THREE.PlaneGeometry(width,length,Math.round(width*detail),Math.round(length*detail));g.rotateX(-Math.PI/2);g.translate(cx,0,cz)
    const p=g.attributes.position
    for(let i=0;i<p.count;i++)p.setY(i,height(p.getX(i),p.getZ(i)))
    g.computeVertexNormals();const mesh=new THREE.Mesh(g,material);mesh.name=name;mesh.receiveShadow=true;mesh.castShadow=true;underwater.add(mesh);mesh.updateMatrixWorld(true);accelerateTerrain(mesh);return mesh
  }
  // Island massifs are detailed continuous topography. Their low coast lies
  // under the same Y=0 surface, with distant peaks breaking the true horizon.
  const distant=scannedMaterial('limestone',1,0x8fa89a);triplanar(distant,.11);distant.vertexColors=true
  for(const [i,cx,cz,sx,sz,peak] of [[0,-160,-330,115,51,30],[1,160,-430,155,66,42],[2,-24,-690,220,83,55],[3,310,-850,240,100,68]]){
    const g=new THREE.PlaneGeometry(sx*2,sz*2,170,84);g.rotateX(-Math.PI/2);g.translate(cx,0,cz)
    const p=g.attributes.position,c=new Float32Array(p.count*3),col=new THREE.Color()
    for(let v=0;v<p.count;v++){
      const x=(p.getX(v)-cx)/sx,z=(p.getZ(v)-cz)/sz,r=Math.hypot(x,z)
      const lobes=Math.exp(-((x+.3)**2*5+(z-.06)**2*3))*.65+Math.exp(-((x-.37)**2*8+(z+.17)**2*6))*.8
      const erosion=(Math.sin(x*22+z*8)*Math.cos(z*17-x*3)*.07+Math.sin(x*49-z*32)*.025)*Math.max(0,1-r)
      const h=(lobes+erosion)*peak*(1-THREE.MathUtils.smoothstep(r,.62,1.03))-2.3
      p.setY(v,h)
      col.set(h<.9?0xcfc9a3:0x4c7665).lerp(new THREE.Color(0x8faaa6),i*.06)
      col.multiplyScalar(.88+Math.sin(x*35+z*29)*.08);col.toArray(c,v*3)
    }
    g.setAttribute('color',new THREE.BufferAttribute(c,3));g.computeVertexNormals();const mesh=new THREE.Mesh(g,distant);mesh.name=`Archipelago / distant coastal massif ${i+1}`;root.add(mesh)
  }
  const valley=terrain('World / distant meandering reef valley',360,270,0,-155,reefValleyHeight,stone,mobile?.6:1.05)
  // Framing escarpments are whole surfaces from crest to buried foot. Terraces
  // from habitat.ts meet them instead of appearing as isolated floating disks.
  const walls:THREE.Mesh[]=[]
  for(const side of [-1,1]){
    const h=(x:number,z:number)=>escarpmentHeight(x,z,side)
    walls.push(terrain(`World / continuous ${side<0?'west':'east'} escarpment`,54,132,side*37,-66,h,stone,mobile?1.2:2))
  }
  // Leaf blades are broad, ridged and tapered, with anchored holdfasts.
  const leafParts:THREE.BufferGeometry[]=[]
  for(let j=0;j<19;j++){
    const g=new THREE.PlaneGeometry(.5,1.5,4,12);g.translate(0,.75,0);const p=g.attributes.position
    for(let k=0;k<p.count;k++){const t=p.getY(k)/1.5;p.setXYZ(k,p.getX(k)*Math.sin(t*Math.PI)**.65,p.getY(k),Math.sin(t*2.4)*.19+Math.sin(t*19)*.018)}
    g.computeVertexNormals();g.rotateZ((j%2?1:-1)*1.12);g.rotateY(j*2.399);g.translate(0,j*.35+.35,0);leafParts.push(g)
  }
  leafParts.push(new THREE.CylinderGeometry(.022,.07,7,7,18).translate(0,3.5,0))
  const kelpGeo=mergeGeometries(leafParts)!;leafParts.forEach(g=>g.dispose())
  const kelpMat=leafMaterial();kelpMat.color.set(0x8cba91)
  kelpMat.onBeforeCompile=shader=>{shader.uniforms.uTime=time;shader.vertexShader='uniform float uTime;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfloat phase=instanceMatrix[3].x*.3+instanceMatrix[3].z*.2;transformed.x+=sin(uTime*.4+phase+position.y*.3)*position.y*position.y*.012;transformed.z+=cos(uTime*.32+phase)*position.y*.07;')}
  const kelps:{p:THREE.Vector3;scale:number;angle:number}[]=[],colonies:typeof kelps=[]
  const support=[valley,...walls]
  for(let i=0;i<(mobile?1700:3100);i++){
    // Meandering banks leave a large clear sand channel through the middle.
    const z=-45-rand()*173,side=i%2?1:-1,x=side*(36+Math.sin(z*.043)*16+rand()*35)
    ray.set(new THREE.Vector3(x,0,z),down);const hit=ray.intersectObjects(support,false)[0]
    if(!hit?.face||hit.point.y> -15||hit.point.y< -130)continue
    const n=hit.face.normal.clone().applyMatrix3(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld)).normalize()
    if(n.y<.65)continue
    const p=hit.point.clone().addScaledVector(n,-.04);attachments++;maxGap=Math.max(maxGap,p.clone().sub(hit.point).dot(n))
    const entry={p,scale:.5+rand()*1.3,angle:rand()*6.28}
    if(i%3&&p.y< -35)kelps.push(entry);else colonies.push(entry)
  }
  function instances(g:THREE.BufferGeometry,m:THREE.Material,parts:typeof kelps,name:string){
    const mesh=new THREE.InstancedMesh(g,m,parts.length);mesh.name=name
    parts.forEach((v,i)=>{dummy.position.copy(v.p);dummy.rotation.set(0,v.angle,0);dummy.scale.setScalar(v.scale);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);mesh.setColorAt(i,new THREE.Color([0x92afa0,0xb4a68e,0x86aba7,0xb9a1ad][i%4]))})
    mesh.receiveShadow=true;mesh.computeBoundingSphere();underwater.add(mesh);return mesh
  }
  instances(kelpGeo,kelpMat,kelps,'World / distant kelp forests on reef banks')
  const fanParts:THREE.BufferGeometry[]=[]
  function fanBranch(p:THREE.Vector3,length:number,angle:number,depth:number){
    const direction=new THREE.Vector3(Math.sin(angle),Math.cos(angle),0),g=new THREE.CylinderGeometry(.018+depth*.008,.025+depth*.015,length,6)
    g.translate(0,length/2,0);g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up,direction));g.translate(p.x,p.y,p.z);fanParts.push(g)
    const end=p.clone().addScaledVector(direction,length)
    if(depth>0)for(const s of [-1,1])fanBranch(end,length*.73,angle+s*.43,depth-1)
  }
  fanBranch(new THREE.Vector3(),1.2,0,5)
  const fanGeo=mergeGeometries(fanParts)!;fanParts.forEach(g=>g.dispose())
  instances(fanGeo,coral,colonies,'World / distant sea-fan gardens')
  // A continuous eroded bridge spans a dark grotto in the midground reef.
  const archPath=new THREE.CatmullRomCurve3([new THREE.Vector3(-49,-118,-58),new THREE.Vector3(-49,-98,-62),new THREE.Vector3(-40,-88,-63),new THREE.Vector3(-30,-96,-64),new THREE.Vector3(-27,-118,-64)])
  const archGeo=new THREE.TubeGeometry(archPath,96,3.6,24,false);const ap=archGeo.attributes.position
  for(let i=0;i<ap.count;i++){const x=ap.getX(i),y=ap.getY(i),z=ap.getZ(i);ap.setXYZ(i,x+Math.sin(y*1.8+z)*.19,y+Math.sin(x*.9+z)*.21,z+Math.sin(y+x*.7)*.22)}archGeo.computeVertexNormals()
   const arch=new THREE.Mesh(archGeo,stone);arch.name='World / eroded reef arch and grotto';arch.castShadow=true;arch.receiveShadow=true;underwater.add(arch)
  // A half-buried ceremonial causeway extends the existing close-up colonnade
  // into a distant destination rather than a few disconnected props.
  const block=new THREE.BoxGeometry(1,1,1,3,2,3),rubble:{p:THREE.Vector3;scale:number;angle:number}[]=[]
  for(let i=0;i<16;i++){
    const z=-36-i*3.2,x=-14+Math.sin(i*.19)*4,y=seabedHeight(x,z)
    const step=new THREE.Mesh(block,stone);step.name='Ruins / buried causeway step';step.position.set(x,y+.1,z);step.scale.set(5.7,.45,2.8);step.rotation.y=.08+Math.sin(i*.3)*.025;step.receiveShadow=true;underwater.add(step)
    if(i%3===0)for(const side of [-1,1]){
      const pillar=new THREE.Mesh(new THREE.CylinderGeometry(.48,.68,5+i%4,14,8),stone);pillar.position.set(x+side*4.2,seabedHeight(x+side*4.2,z)+2,z);pillar.rotation.z=side*(i%2?.17:.025);pillar.name='Ruins / weathered avenue marker';pillar.castShadow=true;underwater.add(pillar)
    }
    for(let k=0;k<3;k++)rubble.push({p:new THREE.Vector3(x+(rand()-.5)*10,y+.2,z+(rand()-.5)*2),scale:.4+rand()*.7,angle:rand()*6.28})
  }
  instances(new THREE.DodecahedronGeometry(1,1),stone,rubble,'Ruins / broken masonry along causeway')
  scene.userData.landscape={distantIslands:4,kelps:kelps.length,fans:colonies.length,attachments,maxAttachmentGap:maxGap}
  return{root,walls,valley}
}
