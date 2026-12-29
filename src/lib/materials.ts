import * as THREE from 'three'
import { scannedTexture } from './textures'

/** Photographic CC0 map sets. ARM stays linear; only base colour uses sRGB. */
export function scannedMaterial(prefix: string, repeat = 1, color = 0xffffff) {
  const arm = scannedTexture(`${prefix}-arm`, true, repeat)
  const material = new THREE.MeshStandardMaterial({
    map: scannedTexture(`${prefix}-diff`, false, repeat),
    normalMap: scannedTexture(`${prefix}-nor_gl`, true, repeat),
    roughnessMap: arm, aoMap: arm, aoMapIntensity: .65,
    color, roughness: .95, metalness: 0,
  })
  material.name = `CC0 / ${prefix} / base + normal + AO + roughness`
  material.normalScale.set(.65, .65)
  return material
}

/** World-unit projection: no UV stretching on non-uniformly scaled cliff meshes.
 * Each normal sample is rotated from its projection plane into world space.
 * The original geometry normal is retained, so the scan adds micro relief only.
 */
export function triplanar(material: THREE.MeshStandardMaterial, scale: number) {
  const previous = material.onBeforeCompile
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer)
    shader.vertexShader = 'varying vec3 vRockWorld; varying vec3 vRockNormal;\n' + shader.vertexShader
      .replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>
        vRockNormal = inverseTransformDirection(transformedNormal, viewMatrix);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 rockP=vec4(position,1.);
        #ifdef USE_INSTANCING
          rockP=instanceMatrix*rockP;
        #endif
        vRockWorld=(modelMatrix*rockP).xyz;`)
    shader.fragmentShader = `varying vec3 vRockWorld; varying vec3 vRockNormal;
      vec3 rockWeights(){vec3 w=pow(abs(normalize(vRockNormal)),vec3(4.));return w/max(dot(w,vec3(1.)),.001);}
      vec4 rockSample(sampler2D tex){vec3 p=vRockWorld*${scale.toFixed(4)};vec3 w=rockWeights();return texture2D(tex,p.zy)*w.x+texture2D(tex,p.xz)*w.y+texture2D(tex,p.xy)*w.z;}
      ` + shader.fragmentShader
      .replace('#include <map_fragment>', `diffuseColor*=rockSample(map);
        float sediment=pow(max(normalize(vRockNormal).y,0.),3.);
        float colony=sin(vRockWorld.x*.67+sin(vRockWorld.z*.44))*sin(vRockWorld.y*.81+vRockWorld.z*.27);
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.63,.83,.58),smoothstep(.05,.7,colony)*.32);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.31,.29,.21),sediment*.12);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=roughness*rockSample(roughnessMap).g;')
      .replace('#include <normal_fragment_maps>', `
        vec3 rp=vRockWorld*${scale.toFixed(4)},rw=rockWeights();
        vec3 nx=texture2D(normalMap,rp.zy).xyz*2.-1.;
        vec3 ny=texture2D(normalMap,rp.xz).xyz*2.-1.;
        vec3 nz=texture2D(normalMap,rp.xy).xyz*2.-1.;
        vec3 micro=vec3(0.,nx.y,nx.x)*rw.x+vec3(ny.x,0.,ny.y)*rw.y+vec3(nz.x,nz.y,0.)*rw.z;
        normal=normalize(mat3(viewMatrix)*(normalize(vRockNormal)+micro*.65));
        #ifdef DOUBLE_SIDED
          normal*=faceDirection;
        #endif`)
      .replace('#include <aomap_fragment>', THREE.ShaderChunk.aomap_fragment.replace('texture2D( aoMap, vAoMapUv )', 'rockSample(aoMap)'))
  }
  material.customProgramCacheKey = () => `world-scan-${scale}`
}

/** Supporting biological detail, not a replacement for photographic rock scans. */
export function leafMaterial() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#b1b691';ctx.fillRect(0,0,256,256)
  for(let y=0;y<256;y++){
    const shade=Math.round(145+Math.sin(y*.73)*6+Math.sin(y*.12)*9)
    ctx.fillStyle=`rgb(${shade},${shade+8},${shade-21})`;ctx.fillRect(0,y,256,1)
  }
  ctx.strokeStyle='#737f51';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(128,0);ctx.lineTo(128,256);ctx.stroke()
  ctx.lineWidth=.7
  for(let y=-40;y<300;y+=13)for(const side of [-1,1]){ctx.beginPath();ctx.moveTo(128,y);ctx.quadraticCurveTo(128+side*50,y-18,128+side*127,y-36);ctx.stroke()}
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping
  const material=new THREE.MeshStandardMaterial({map,color:0xffffff,roughness:.87,side:THREE.DoubleSide})
  material.name='Leaf / veins and chlorophyll variation'
  return material
}
