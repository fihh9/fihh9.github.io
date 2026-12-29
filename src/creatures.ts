import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createBathymetry, type CoastShape } from './bathymetry'

// All animals share a +X forward axis. Geometry and shader time are shared;
// only schooling transforms are uploaded each frame.
let seed = 81372
const random = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) | 0
  return (seed >>> 0) / 4294967296
}
const range = (a: number, b: number) => a + random() * (b - a)
const TAU = Math.PI * 2

function outline(points: number[][], horizontal = false, volume=0) {
  const shape = new THREE.Shape()
  shape.moveTo(points[0][0], points[0][1])
  for (let i = 1; i < points.length; i += 3) {
    if (points[i + 2])
      shape.bezierCurveTo(
        ...(points[i] as [number, number]),
        ...(points[i + 1] as [number, number]),
        ...(points[i + 2] as [number, number])
      )
  }
  shape.closePath()
  const geo = volume ? new THREE.ExtrudeGeometry(shape,{depth:volume,bevelEnabled:true,bevelThickness:volume*.4,bevelSize:volume*.5,bevelSegments:2,curveSegments:12,steps:1}).translate(0,0,-volume/2) : new THREE.ShapeGeometry(shape, 12)
  if (horizontal) geo.rotateX(Math.PI / 2)
  return geo
}

function bodyGeometry(
  length: number,
  height: number,
  width: number,
  detail = 24
) {
  const points: THREE.Vector2[] = []
  for (let i = 0; i <= detail; i++) {
    const u = i / detail
    points.push(
      new THREE.Vector2(
        Math.max(
          0.003,
          (Math.pow(Math.sin(Math.PI * u), 0.8) * (0.65 + 0.35 * u) * height) /
            2
        ),
        (u - 0.5) * length
      )
    )
  }
  const geo = new THREE.LatheGeometry(points, 16)
  geo.rotateZ(-Math.PI / 2)
  geo.scale(1, 1, width / height)
  return geo
}

type Boid = {
  p: THREE.Vector3
  v: THREE.Vector3
  s: number
  phase: number
  q: THREE.Quaternion
}
type School = {
  mesh: THREE.InstancedMesh
  boids: Boid[]
  center: THREE.Vector3
  speed: number
  id: number
  grid: Map<number, number[]>
  simulatedAt: number
  near: THREE.BufferGeometry
  far: THREE.BufferGeometry
  radius:number
}

/** Ring-built anatomy: blunt reef snouts, compressed discs, fusiform hunters,
 * distinct dorsal/anal fins and true bilateral eyes; all merged into one draw. */
function reefFish(length: number, height: number, id: number, low=false) {
  const disc=[0,4,7,8,13].includes(id), chunky=id===6||id===9
  const width=height*(disc?.32:chunky?.62:.57)
  const rings=low?8:18,sides=low?6:12,positions:number[]=[],indices:number[]=[]
  const profile=disc?[0,.16,.32,.38,.48,.5,.49,.45,.38,.25,.07]:chunky?[0,.13,.2,.29,.4,.47,.5,.48,.39,.24,.1]:[0,.09,.17,.27,.38,.46,.5,.47,.36,.2,.03]
  for(let i=0;i<=rings;i++){
    const u=i/rings,k=u*10,j=Math.min(9,Math.floor(k)),r=THREE.MathUtils.lerp(profile[j],profile[j+1],k-j)
    for(let a=0;a<=sides;a++){
      const theta=a/sides*TAU
      const x=(u-.5)*length,y=Math.cos(theta)*height*r,z=Math.sin(theta)*width*r
      positions.push(x,y,z)
      if(i<rings&&a<sides){const v=i*(sides+1)+a;indices.push(v,v+1,v+sides+1,v+1,v+sides+2,v+sides+1)}
    }
  }
  const body=new THREE.BufferGeometry();body.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));body.setIndex(indices);body.computeVertexNormals()
  const parts:THREE.BufferGeometry[]=[]
  function add(g:THREE.BufferGeometry,feature:number){g.deleteAttribute('uv');g.setAttribute('aFeature',new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(feature),1));parts.push(g.index?g.toNonIndexed():g);if(g.index)g.dispose()}
  add(body,0)
  const l=length,h=height
  const tail=outline([[-l*.44,0],[-l*.56,h*.12],[-l*.7,h*.65],[-l*.76,h*.57],[-l*.67,h*.1],[-l*.65,0],[-l*.67,-h*.1],[-l*.76,-h*.57],[-l*.7,-h*.65],[-l*.56,-h*.12]])
  add(tail,1)
  const tall=id===7||id===8
  add(outline([[-l*.4,h*.13],[-l*.3,h*(id===8?2.3:tall?1.3:.65)],[l*.03,h*(tall?1.1:.67)],[l*.29,h*.29],[l*.1,h*.24],[-l*.2,h*.12],[-l*.4,h*.13]]),1)
  add(outline([[-l*.38,-h*.15],[-l*.28,-h*(tall?.95:.55)],[l*.02,-h*(tall?.8:.57)],[l*.2,-h*.27],[l*.02,-h*.16],[-l*.2,-h*.1],[-l*.38,-h*.15]]),1)
  for(const side of [-1,1]){
    const fin=outline([[0,0],[-l*.08,-h*.04],[-l*.22,-h*.4],[-l*.3,-h*.36],[-l*.21,-h*.08],[-l*.13,0],[0,0]])
    fin.rotateX(side*.65);fin.translate(l*.14,-h*.02,side*width*.21);add(fin,1)
    if(!low){
      const eye=new THREE.SphereGeometry(h*.07,8,6);eye.scale(1,1,.55);eye.translate(l*.33,h*.12,side*width*.32);add(eye,2)
      const pupil=new THREE.SphereGeometry(h*.041,8,6);pupil.scale(1,1,.4);pupil.translate(l*.34,h*.12,side*(width*.32+h*.035));add(pupil,3)
      const mouth=new THREE.SphereGeometry(1,6,4);mouth.scale(l*.055,h*.012,width*.06);mouth.translate(l*.465,-h*.055,side*width*.16);add(mouth,3)
    }
  }
  const merged=mergeGeometries(parts)!;parts.forEach(g=>g.dispose());return merged
}

export function addCreatures({
  scene,
  camera,
  bounds,
}: {
  scene: THREE.Scene
  camera: THREE.Camera
  bounds?:CoastShape
}) {
  seed = 81372
  const root = new THREE.Group()
  root.name = 'FIHH9 / living ecosystem'
  scene.add(root)
  const mobile = innerWidth < 700
  const volume=bounds??createBathymetry(mobile)
  root.userData.marine=true
  const time = { value: 0 }
  const dummy = new THREE.Object3D()
  const forward = new THREE.Vector3(1, 0, 0)
  const direction = new THREE.Vector3()
  const targetQ = new THREE.Quaternion()
  const steer = new THREE.Vector3()
  const alignment = new THREE.Vector3()
  const cohesion = new THREE.Vector3()
  const anchor = new THREE.Vector3()
  const schools: School[] = []

  // Blue tang, anthias, chromis, yellowtail fusilier and sergeant major.
  const species = [
    {
      color: 0x287ee0,
      length: 0.68,
      height: 0.34,
      count: 40,
      center: [7, -3.8, -4],
      speed: 0.7,
    },
    {
      color: 0xf09a49,
      length: 0.4,
      height: 0.18,
      count: 65,
      center: [10, -4, -13],
      speed: 0.56,
    },
    {
      color: 0x69aeb4,
      length: 0.34,
      height: 0.15,
      count: 120,
      center: [-11, -5, -18],
      speed: 1.1,
    },
    {
      color: 0xc3c9a5,
      length: 0.5,
      height: 0.14,
      count: 150,
      center: [2, -43, -30],
      speed: 1.35,
    },
    {
      color: 0xc5bc81,
      length: 0.5,
      height: 0.3,
      count: 25,
      center: [8, -25, -8],
      speed: 0.6,
    },
    {
      color: 0x4b9eaa,
      length: 0.4,
      height: 0.17,
      count: 95,
      center: [-6, -60, -20],
      speed: 0.8,
    },
  ]
  species.push(
    { color: 0xef812e, length: 0.65, height: 0.32, count: 22, center: [7, -3, -1], speed: 0.42 },
    { color: 0xe3c953, length: 0.58, height: 0.52, count: 16, center: [12, -15, -6], speed: 0.5 },
    { color: 0xd5d7b4, length: 0.64, height: 0.55, count: 12, center: [-10, -21, -5], speed: 0.48 },
    { color: 0x48b9a0, length: 0.8, height: 0.35, count: 20, center: [8, -33, -12], speed: 0.6 },
    { color: 0xb68cd7, length: 0.38, height: 0.16, count: 48, center: [-5, -37, -15], speed: 0.74 },
    { color: 0x6ea9c3, length: 0.4, height: 0.12, count: 160, center: [5, -76, -20], speed: 1.15 },
    { color: 0x5798b1, length: 0.48, height: 0.17, count: 100, center: [4, -117, -13], speed: 0.7 },
    { color: 0xf0ce67, length: .7, height: .5, count: 25, center: [9,-23,-3], speed: .45 },
    { color: 0x91c1cc, length: .48, height: .2, count: 95, center: [-8,-91,-15], speed: .8 },
    { color: 0xa8c9cb, length: .6, height: .23, count: 55, center: [8,-102,-9], speed: .55 },
    { color: 0x99c8cc, length: .8, height: .2, count: 180, center: [-5,-35,-78], speed: 1.4 },
    { color: 0x73a5b5, length: .65, height: .17, count: 200, center: [8,-90,-120], speed: 1.1 },
  )
  species.forEach((sp, id) => {
    const l = sp.length,
      h = sp.height
    const geo = reefFish(l,h,id)
    const farGeo=reefFish(l,h,id,true)
    const count = Math.round(sp.count * (mobile ? 0.6 : 1))
    const phases = Float32Array.from({ length: count }, () => random() * TAU)
    geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1))
    farGeo.setAttribute('aPhase',geo.getAttribute('aPhase'))
    const material = new THREE.MeshStandardMaterial({
      color: sp.color,
      metalness: 0.12,
      roughness: 0.48,
      side: THREE.DoubleSide,
    })
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = time
      shader.vertexShader =
        'uniform float uTime; attribute float aPhase; attribute float aFeature; varying float vFeature; varying vec3 vFish;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
        vFish = position; vFeature=aFeature;
        float tail = 1.0-smoothstep(${-l * 0.6}, ${l * 0.28}, position.x);
        transformed.z += sin(uTime*${4+sp.speed*3}+aPhase-position.x*8.0)*tail*tail*${l * 0.13};
        if(aFeature>.5 && aFeature<1.5) transformed.z+=sin(uTime*5.0+aPhase)*abs(position.y)*.045;`
        )
      shader.fragmentShader =
        'varying vec3 vFish; varying float vFeature;\n' +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
        float belly = 1.0-smoothstep(${-h * 0.4}, ${h * 0.3}, vFish.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*1.6, belly*.4);
        ${id === 0 ? `vec2 uv=vFish.xy/vec2(${l},${h});float maskOuter=length((uv-vec2(-.1,.12))/vec2(.28,.26));float maskInner=length((uv-vec2(-.13,.04))/vec2(.18,.17));if((maskOuter<1.&&maskInner>1.)||(uv.y>.23&&uv.x<.2))diffuseColor.rgb*=.12;if(vFish.x < ${-l * 0.4}) diffuseColor.rgb=vec3(.95,.75,.1);` : ''}
        ${id === 3 ? `if(abs(vFish.y)<${h * 0.1} || vFish.x < ${-l * 0.42}) diffuseColor.rgb = vec3(.75,.6,.16);` : ''}
        ${id === 4 ? 'diffuseColor.rgb *= .35+.65*smoothstep(.25,.4,abs(sin(vFish.x*31.0)));' : ''}
        ${id === 6 ? `float x=vFish.x/${l};float dist=min(abs(x+.26),min(abs(x-.02),abs(x-.3)));float band=1.-smoothstep(.035,.058,dist);float border=1.-smoothstep(.065,.08,dist);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.025,.03,.025),border);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.95,.95,.86),band);` : ''}
        ${id === 7 ? 'if(vFish.x>.13)diffuseColor.rgb*=.22;if(vFish.x<-.18)diffuseColor.rgb=vec3(.93,.65,.12);' : ''}
        ${id === 8 ? 'float stripe=abs(sin(vFish.x*18.0+vFish.y*2.0));diffuseColor.rgb*=.12+.88*smoothstep(.35,.45,stripe);' : ''}
        ${id === 9 ? 'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.4,.25,.55),smoothstep(.0,.32,vFish.x));diffuseColor.rgb*=.8+.2*sin(vFish.x*90.0+vFish.y*70.0);' : ''}
        ${id === 13 ? `float stripe=1.-smoothstep(.015,.04,abs(vFish.x-${l*.26}));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.025,.04,.05),stripe);float spot=length((vFish.xy-vec2(${-l*.22},${h*.1}))/vec2(${l*.1},${h*.17}));if(spot<1.)diffuseColor.rgb=vec3(.02,.035,.05);` : ''}
        if(vFeature>.5 && vFeature<1.5) diffuseColor.rgb*=.72+.28*abs(sin(vFish.y*110.+vFish.x*60.));
        if(vFeature>1.5)diffuseColor.rgb=vec3(.75,.69,.36);
        if(vFeature>2.5)diffuseColor.rgb=vec3(.004,.012,.018);
        float eye = length((vFish.xy-vec2(${l * 0.32},${h * 0.1}))/vec2(${l * 0.035},${h * 0.065}));
        if(eye < 1.25) diffuseColor.rgb = vec3(.55,.6,.47);
        if(eye < .8) diffuseColor.rgb = vec3(.008,.018,.023);`
        )
    }
    material.customProgramCacheKey = () => `species-${id}`
    const mesh = new THREE.InstancedMesh(geo, material, count)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.frustumCulled = false
    mesh.name = `School / ${['Blue tang','Anthias','Chromis','Fusilier','Sergeant major','Damselfish','Clownfish','Angelfish','Moorish idol','Parrotfish','Fairy basslet','Silverside','Lanternfish','Butterflyfish','Deep chromis','Reef snapper','Distant reef fusiliers','Valley bait ball'][id]}`
    root.add(mesh)
    const center = new THREE.Vector3(...(sp.center as [number, number, number]))
    if (mobile) center.x *= 0.45
    volume.constrain(center,3.5,0)
    const boids = Array.from({ length: count }, (_, i) => ({
      p: center
        .clone()
        .add(new THREE.Vector3(range(-4, 4), range(-1, 1), range(-2, 2))),
      v: new THREE.Vector3(1, range(-0.1, 0.1), range(-0.25, 0.25))
        .normalize()
        .multiplyScalar(sp.speed),
      s: range(0.65, 1.15),
      phase: phases[i],
      q: new THREE.Quaternion(),
    }))
    geo.computeBoundingSphere()
    const radius=geo.boundingSphere!.radius*1.15+.08
    mesh.userData.swimRadius=radius
    schools.push({ mesh, boids, center, speed: sp.speed, id, grid:new Map(), simulatedAt:-1,near:geo,far:farGeo,radius })
  })

  // Humpback silhouette: a closed, asymmetrical ring surface, long pectoral
  // fins, notched flukes, throat pleats, mouth line and jaw tubercles.
  const whale = new THREE.Group()
  whale.name = 'Humpback / adult'
  const profile = new THREE.SplineCurve(
    [
      [-8, 0.08],
      [-6.5, 0.26],
      [-4, 0.65],
      [-1, 1.3],
      [2, 1.65],
      [4.5, 1.4],
      [6, 0.9],
      [6.65, 0.3],
      [6.7, 0],
    ].map(([x, y]) => new THREE.Vector2(x, y))
  )
  const vertices: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  const dark = new THREE.Color(0x365565),
    light = new THREE.Color(0xabb9b2)
  const color = new THREE.Color()
  for (let i = 0; i <= 100; i++) {
    const p = profile.getPoint(i / 100)
    for (let j = 0; j <= 40; j++) {
      const a = (j / 40) * TAU
      const y = Math.cos(a) * p.y
      vertices.push(
        p.x,
        y * 0.83 + Math.max(0, p.x) * 0.025,
        Math.sin(a) * p.y * 0.77
      )
      color
        .copy(dark)
        .lerp(
          light,
          THREE.MathUtils.smoothstep(-Math.cos(a), 0.25, 1) *
            THREE.MathUtils.smoothstep(p.x, -4, 3)
        )
      color.multiplyScalar(
        1 + Math.sin(p.x * 18 + a * 17) * Math.sin(a * 31) * 0.035
      )
      colors.push(color.r, color.g, color.b)
      if (i < 100 && j < 40) {
        const k = i * 41 + j
        indices.push(k, k + 1, k + 41, k + 1, k + 42, k + 41)
      }
    }
  }
  const whaleGeo = new THREE.BufferGeometry()
  whaleGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(vertices, 3)
  )
  whaleGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  whaleGeo.setIndex(indices)
  whaleGeo.computeVertexNormals()
  const whaleMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.53,
    metalness: 0.08,
    side: THREE.DoubleSide,
  })
  whaleMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time
    shader.vertexShader =
      'uniform float uTime; varying vec3 vWhale;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      vWhale=position;
      transformed.y += sin(uTime*.85+position.x*.25)*pow(1.0-smoothstep(-8.0,0.0,position.x),2.0)*.6;`
      )
    shader.fragmentShader='varying vec3 vWhale;\n'+shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\nfloat mottle=sin(vWhale.x*7.+sin(vWhale.z*13.))*sin(vWhale.y*17.+vWhale.z*9.);float scars=pow(max(0.,sin(vWhale.x*31.+vWhale.y*12.)),28.)*pow(max(0.,sin(vWhale.z*9.+vWhale.x)),12.);diffuseColor.rgb*=.93+mottle*.065;diffuseColor.rgb+=scars*.018;')
  }
  whale.add(new THREE.Mesh(whaleGeo, whaleMat))
  const finMat = new THREE.MeshStandardMaterial({
    color: 0x335e70,
    roughness: 0.63,
    side: THREE.DoubleSide,
  })
  const fluke = new THREE.Mesh(
    outline(
      [
        [-7.8, 0],
        [-8.1, 1.2],
        [-8.5, 2.8],
        [-9.3, 3.6],
        [-9.2, 2],
        [-9.4, 0.9],
        [-9.1, 0.1],
        [-9.6, -0.2],
        [-9.2, -2],
        [-9.3, -3.6],
        [-8.5, -2.8],
        [-8.1, -1.2],
        [-7.8, 0],
      ],
      true,.1
    ),
    finMat
  )
  fluke.geometry.translate(7.8,0,0)
  fluke.position.x=-7.8
  fluke.name='Articulated flukes'
  whale.add(fluke)
  const pectorals: THREE.Mesh[] = []
  const pectoralMat = new THREE.MeshStandardMaterial({
    color: 0x96aaa7,
    roughness: 0.7,
    side: THREE.DoubleSide,
  })
  pectoralMat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vFin;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvFin=position;')
    shader.fragmentShader='varying vec3 vFin;\n'+shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\nfloat edge=smoothstep(.5,3.7,abs(vFin.z));float mottle=sin(vFin.x*19.+sin(vFin.z*13.)*3.)*sin(vFin.z*31.);diffuseColor.rgb*=.7+edge*.25+mottle*.08;')
  }
  for (const side of [-1, 1]) {
    const fin = new THREE.Mesh(
      outline(
        [
          [0, 0],
          [-0.4, 0.9],
          [-2.1, 3.6],
          [-3.6, 4.8],
          [-3.95, 4.9],
          [-3.4, 3.3],
          [-2.4, 1.8],
          [-1.2, 0.3],
          [-0.8, 0],
          [0, 0],
        ],
        true,.09
      ),
      pectoralMat
    )
    fin.position.set(3, -0.55, side * 0.8)
    fin.scale.z = side
    fin.rotation.x = side * 0.55
    fin.name=`Pectoral / ${side}`
    whale.add(fin)
    pectorals.push(fin)
  }
  const dorsal = new THREE.Mesh(
    outline(
      [
        [-4, 0.4],
        [-3.3, 0.8],
        [-2.8, 1.4],
        [-2.5, 1.25],
        [-2.1, 0.95],
        [-1.8, 0.8],
        [-1, 0.8],
      ],
      false,.07
    ),
    finMat
  )
  whale.add(dorsal)
  const detailMat = new THREE.MeshStandardMaterial({
    color: 0x193b4c,
    roughness: 0.7,
  })
  const mouthParts: THREE.BufferGeometry[] = []
  for (const side of [-1, 1]) {
    const mouth = new THREE.CatmullRomCurve3([
      new THREE.Vector3(6.65, 0.12, side * 0.2),
      new THREE.Vector3(5.5, -0.35, side * 0.8),
      new THREE.Vector3(4, -0.43, side * 1.05),
      new THREE.Vector3(3, -0.24, side * 1.16),
    ])
    mouthParts.push(new THREE.TubeGeometry(mouth, 28, 0.025, 4, false))
    const eye = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x071722, roughness: 0.2 })
    )
    eye.position.set(4.1, 0.03, side * 1.08)
    whale.add(eye)
  }
  whale.add(new THREE.Mesh(mergeGeometries(mouthParts)!, detailMat))
  mouthParts.forEach((geometry) => geometry.dispose())
  const pleatMat = new THREE.MeshStandardMaterial({
    color: 0x567c85,
    roughness: 0.8,
  })
  const pleatParts: THREE.BufferGeometry[] = []
  for (let i = -5; i <= 5; i++) {
    const a=Math.PI+i*.105
    const curve = new THREE.CatmullRomCurve3(Array.from({length:24},(_,j)=>{
      const p=profile.getPoint(.49+j/23*.45)
      return new THREE.Vector3(p.x,Math.cos(a)*p.y*.83+Math.max(0,p.x)*.025-.012,Math.sin(a)*p.y*.77)
    }))
    pleatParts.push(new THREE.TubeGeometry(curve, 24, 0.012, 3, false))
  }
  whale.add(new THREE.Mesh(mergeGeometries(pleatParts)!, pleatMat))
  pleatParts.forEach((geometry) => geometry.dispose())
  whale.scale.setScalar(1.12)
  root.add(whale)
  // A narrower rorqual silhouette with shorter pectorals at a deeper layer.
  const distantWhale = whale.clone(true)
  distantWhale.scale.set(1.05,.64,.65)
  distantWhale.children.forEach(c=>{if(c.name.startsWith('Pectoral')){c.scale.x*=.65;c.scale.z*=.48}})
  distantWhale.name='Fin whale / distant rorqual'
  root.add(distantWhale)

  // Parametric manta: swept diamond wing plan, with flexible distal tips.
  const mantaGeo = new THREE.PlaneGeometry(1, 1, 48, 24)
  const mp = mantaGeo.attributes.position
  for (let i = 0; i < mp.count; i++) {
    const u = mp.getX(i) * 2,
      v = mp.getY(i) * 2
    const span = Math.abs(u)
    mp.setXYZ(
      i,
      v * (1.1 - span * 0.75) - span * 0.5,
      Math.sin(((v + 1) * Math.PI) / 2) * (1 - span) * 0.24,
      u * 3.1
    )
  }
  mantaGeo.computeVertexNormals()
  const mantaMat = new THREE.MeshStandardMaterial({
    color: 0x254a5a,
    roughness: 0.6,
    side: THREE.DoubleSide,
  })
  mantaMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time
    shader.vertexShader =
      'uniform float uTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      transformed.y += sin(uTime*1.25-abs(position.z)*.65)*pow(abs(position.z)/3.1,1.8)*.9;`
      )
  }
  const manta = new THREE.Group()
  manta.add(new THREE.Mesh(mantaGeo, mantaMat))
  const mantaTail = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.8, 0, 0),
    new THREE.Vector3(-2, -0.05, 0),
    new THREE.Vector3(-3.4, 0.1, 0.15),
  ])
  manta.add(
    new THREE.Mesh(new THREE.TubeGeometry(mantaTail, 18, 0.022, 4), mantaMat)
  )
  root.add(manta)

  const turtle = new THREE.Group()
  const shellMat = new THREE.MeshStandardMaterial({
    color: 0x687559,
    roughness: 0.85,
  })
  const shellGeo = new THREE.SphereGeometry(1, 28, 18)
  shellGeo.scale(0.8, 0.3, 0.58)
  const shell = new THREE.Mesh(shellGeo, shellMat)
  shellMat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 vShell;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvShell=position;'
      )
    shader.fragmentShader =
      'varying vec3 vShell;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\nfloat plates=abs(sin(vShell.x*12.0+sin(vShell.z*17.0))); diffuseColor.rgb *= .55+.45*smoothstep(.0,.17,plates);'
      )
  }
  turtle.add(shell)
  const skin = new THREE.MeshStandardMaterial({
    color: 0x7b8963,
    roughness: 0.75,
    side: THREE.DoubleSide,
  })
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 12), skin)
  head.scale.set(1.6, 0.8, 0.85)
  head.position.set(0.87, 0, 0)
  turtle.add(head)
  const flippers: THREE.Mesh[] = []
  for (const side of [-1, 1]) {
    for (const front of [true, false]) {
      const fin = new THREE.Mesh(
        outline(
          [
            [0, 0],
            [0.3, 0.3],
            [0.05, 0.95],
            [-0.35, 1.2],
            [-0.5, 1.1],
            [-0.28, 0.2],
            [0, 0],
          ],
          true
        ),
        skin
      )
      fin.position.set(front ? 0.48 : -0.55, -0.07, side * 0.38)
      fin.scale.set(front ? 1 : 0.55, 1, side * (front ? 1 : 0.5))
      turtle.add(fin)
      flippers.push(fin)
    }
  }
  root.add(turtle)

  // A small pod with a distinct tapered rostrum, falcate dorsal fin and
  // horizontal flukes. Shared geometry/material, independently phased motion.
  const dolphin = new THREE.Group()
  const dolphinMaterial = new THREE.MeshStandardMaterial({ color: 0x759da8, roughness: 0.48, metalness: 0.12, side: THREE.DoubleSide })
  dolphinMaterial.onBeforeCompile=shader=>{
    shader.uniforms.uTime=time
    shader.vertexShader='uniform float uTime;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfloat tail=1.-smoothstep(-1.8,.3,position.x);transformed.y+=sin(uTime*2.6+position.x*1.4+modelMatrix[3].z)*tail*tail*.22;')
  }
  dolphin.add(new THREE.Mesh(bodyGeometry(3.3, 0.73, 0.66, 32), dolphinMaterial))
  const beakGeometry = new THREE.ConeGeometry(0.15, 0.72, 12)
  beakGeometry.rotateZ(-Math.PI / 2)
  beakGeometry.translate(1.68, -0.04, 0)
  dolphin.add(new THREE.Mesh(beakGeometry, dolphinMaterial))
  const dorsalGeometry = outline([[0, .24],[-.32,.45],[-.26,1.02],[-.03,.97],[.07,.6],[.3,.35],[.5,.24]])
  dolphin.add(new THREE.Mesh(dorsalGeometry, dolphinMaterial))
  const dolphinFluke = outline([[-1.45,0],[-1.7,.32],[-1.94,.68],[-2.18,.76],[-2.12,.3],[-1.88,.05],[-1.8,0],[-1.88,-.05],[-2.12,-.3],[-2.18,-.76],[-1.94,-.68],[-1.7,-.32],[-1.45,0]], true)
  dolphin.add(new THREE.Mesh(dolphinFluke, dolphinMaterial))
  for (const side of [-1, 1]) {
    const fin = new THREE.Mesh(outline([[0,0],[-.2,.25],[-.5,.7],[-.78,.85],[-.65,.4],[-.3,.05],[0,0]], true), dolphinMaterial)
    fin.position.set(.5,-.19,side*.23)
    fin.scale.z = side
    dolphin.add(fin)
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.035,8,6),detailMat)
    eye.position.set(1.1,.12,side*.23)
    dolphin.add(eye)
  }
  const dolphins = [dolphin, dolphin.clone(true), dolphin.clone(true)]
  dolphins.forEach(d => root.add(d))

  // Fresnel rim transparency avoids transmission's additional scene render.
  const jellyMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uTime: time },
    vertexShader: `uniform float uTime; varying vec3 vNormal; varying vec3 vView; varying vec3 vLocal; varying float vDepth;
      void main(){ vLocal=position; vec3 p=position; p.xz*=1.0+sin(uTime*1.35+modelMatrix[3].x)*.06; vec4 mv=modelViewMatrix*vec4(p,1.0);vDepth=-mv.z; vNormal=normalize(normalMatrix*normal);vView=normalize(-mv.xyz);gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vNormal; varying vec3 vView; varying vec3 vLocal; varying float vDepth;
      void main(){float rim=pow(1.0-abs(dot(normalize(vNormal),normalize(vView))),2.2); float ribs=pow(abs(cos(atan(vLocal.z,vLocal.x)*8.0)),12.0); gl_FragColor=vec4(mix(vec3(.23,.5,.62),vec3(.65,.83,.83),rim),(.035+rim*.45+ribs*.035)*exp(-vDepth*.028));}`,
  })
  const tentacleMat = new THREE.MeshBasicMaterial({
    color: 0x88c7d1,
    transparent: true,
    opacity: 0.23,
    depthWrite: false,
  })
  tentacleMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time
    shader.vertexShader =
      'uniform float uTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      float trailing=max(0.,-position.y);
      transformed.x+=sin(uTime*.8+position.y*3.0+position.z*7.0)*trailing*.055;
      transformed.z+=cos(uTime*.6+position.y*2.0)*trailing*.035;`
      )
  }
  const jellyGeo = new THREE.SphereGeometry(
    0.55,
    32,
    20,
    0,
    TAU,
    0,
    Math.PI * 0.55
  )
  const jellies: {
    group: THREE.Group
    origin: THREE.Vector3
    phase: number
    scale: number
  }[] = []
  for (let i = 0; i < (mobile ? 7 : 12); i++) {
    const jelly = new THREE.Group()
    jelly.add(new THREE.Mesh(jellyGeo, jellyMat))
    const tentacleParts: THREE.BufferGeometry[] = []
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU
      const points = Array.from(
        { length: 16 },
        (_, j) =>
          new THREE.Vector3(
            Math.cos(a) * (0.35 - j * 0.012) + Math.sin(j * 0.6 + a) * 0.07,
            -0.05 - j * 0.12,
            Math.sin(a) * (0.35 - j * 0.012)
          )
      )
      tentacleParts.push(
        new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3(points),
          20,
          k % 2 ? 0.006 : 0.014,
          3,
          false
        )
      )
    }
    jelly.add(new THREE.Mesh(mergeGeometries(tentacleParts)!, tentacleMat))
    tentacleParts.forEach((geometry) => geometry.dispose())
    jelly.position.set(
      (i % 2 ? -1 : 1) * range(5, 12),
      range(-119, -69),
      range(-26, -3)
    )
    jelly.scale.setScalar(range(0.6, 1.5))
    root.add(jelly)
    jellies.push({
      group: jelly,
      origin: jelly.position.clone(),
      phase: range(0, TAU),
      scale: jelly.scale.y,
    })
  }

  let lastSchoolUpdate = -1
  const stats={schools:schools.length,fish:schools.reduce((sum,s)=>sum+s.boids.length,0),whalePosition:'',whaleHeading:'',whaleFluke:'',minimumSurfaceClearance:Infinity,minimumSolidClearance:Infinity,minimumFloorClearance:Infinity,validatedAnimals:0}
  for(const [animal,r] of [[whale,9],[distantWhale,8],[manta,3],[turtle,1.9]] as const)animal.userData.swimRadius=r
  dolphins.forEach((d,i)=>{d.userData.swimRadius=2.2;d.name=`Dolphin / pod member ${i+1}`})
  jellies.forEach(j=>{j.group.userData.swimRadius=2.4*j.scale})
  const cellKey=(x:number,y:number,z:number)=>(x+128)+(y+128)*256+(z+128)*65536
  const cellSize=2.5
  const pathVelocity=new THREE.Vector3()
  function travel(object:THREE.Object3D,t:number,cx:number,cy:number,cz:number,rx:number,rz:number,speed:number,phase:number){
    const a=t*speed+phase
    object.position.set(cx+Math.sin(a)*rx,cy+Math.sin(a*2)*1.2,cz+Math.cos(a)*rz)
    pathVelocity.set(Math.cos(a)*rx*speed,Math.cos(a*2)*2.4*speed,-Math.sin(a)*rz*speed).normalize()
    object.quaternion.setFromUnitVectors(forward,pathVelocity)
  }
  function update(t: number, dt: number, _p: number) {
    time.value = t
    stats.minimumSurfaceClearance=Infinity;stats.minimumSolidClearance=Infinity;stats.minimumFloorClearance=Infinity;stats.validatedAnimals=0
    function validate(p:THREE.Vector3,r:number){const c=volume.clearance(p,r,t);stats.minimumSurfaceClearance=Math.min(stats.minimumSurfaceClearance,c.surface);stats.minimumSolidClearance=Math.min(stats.minimumSolidClearance,c.solid);stats.minimumFloorClearance=Math.min(stats.minimumFloorClearance,c.floor);stats.validatedAnimals++}
    for (const school of schools) {
      school.mesh.visible =true
      school.mesh.geometry=camera.position.distanceToSquared(school.center)<48*48?school.near:school.far
      if (t === lastSchoolUpdate && dt === 0 && school.simulatedAt >= 0) continue
      const interval=camera.position.distanceToSquared(school.center)>35*35?1/18:1/35
      if(school.simulatedAt>=0 && t-school.simulatedAt<interval && dt>0)continue
      const step=school.simulatedAt<0?0:Math.min(.1,t-school.simulatedAt)
      school.simulatedAt=t
      for(const bucket of school.grid.values())bucket.length=0
      for(let i=0;i<school.mesh.count;i++){
        const p=school.boids[i].p,key=cellKey(Math.floor(p.x/cellSize),Math.floor(p.y/cellSize),Math.floor(p.z/cellSize))
        let bucket=school.grid.get(key)
        if(!bucket){bucket=[];school.grid.set(key,bucket)}
        bucket.push(i)
      }
      anchor.copy(school.center)
      anchor.x += Math.sin(t * 0.065 + school.id) * 5
      anchor.y += Math.sin(t * 0.1 + school.id * 2) * 0.55
      anchor.z += Math.cos(t * 0.055 + school.id) * 3
      volume.constrain(anchor,3.5,t)
      for (let i = 0; i < school.mesh.count; i++) {
        const b = school.boids[i]
        cohesion.set(0, 0, 0)
        alignment.set(0, 0, 0)
        steer.set(0, 0, 0)
        let neighbors = 0
        const gx=Math.floor(b.p.x/cellSize),gy=Math.floor(b.p.y/cellSize),gz=Math.floor(b.p.z/cellSize)
        for(let ox=-1;ox<=1;ox++)for(let oy=-1;oy<=1;oy++)for(let oz=-1;oz<=1;oz++){
          const bucket=school.grid.get(cellKey(gx+ox,gy+oy,gz+oz))
          if(!bucket)continue
          for(const j of bucket){
          if (i === j) continue
          const other = school.boids[j]
          const d = b.p.distanceToSquared(other.p)
          if (d < 6) {
            cohesion.add(other.p)
            alignment.add(other.v)
            neighbors++
            if (d < 0.22)
              steer.addScaledVector(
                direction.subVectors(b.p, other.p),
                1.3 / Math.max(d, 0.02)
              )
          }
          }
        }
        if (neighbors) {
          steer.addScaledVector(
            cohesion.multiplyScalar(1 / neighbors).sub(b.p),
            0.26
          )
          steer.addScaledVector(
            alignment.multiplyScalar(1 / neighbors).sub(b.v),
            0.65
          )
        }
        steer.addScaledVector(direction.subVectors(anchor, b.p), 0.12)
        // A few independent wanderers leave and rejoin the larger current.
        steer.y += Math.sin(t * 0.5 + b.phase) * (i % 11 === 0 ? 0.5 : 0.07)
        steer.z += Math.sin(t * 0.23 + b.phase) * 0.1
        if (b.p.y < school.center.y - 3) steer.y += (school.center.y - 3 - b.p.y) * 2
        if (b.p.y > school.center.y + 3) steer.y -= (b.p.y - school.center.y - 3) * 2
        steer.x+=Math.sin(t*.18+b.phase)*.025
        steer.z+=Math.sin(t*.12+school.id)*(i%3-1)*.12
        b.v.addScaledVector(steer, step)
        b.v.clampLength(school.speed * 0.7, school.speed * 1.2)
        b.p.addScaledVector(b.v, step)
        volume.constrain(b.p,school.radius*b.s,t,b.v)
        direction.copy(b.v).normalize()
        targetQ.setFromUnitVectors(forward, direction)
        b.q.slerp(targetQ, step > 0 ? 1 - Math.exp(-step * 7) : 1)
        dummy.position.copy(b.p)
        dummy.quaternion.copy(b.q)
        dummy.scale.setScalar(b.s)
        dummy.updateMatrix()
        school.mesh.setMatrixAt(i, dummy.matrix)
      }
      school.mesh.instanceMatrix.needsUpdate = true
    }
    lastSchoolUpdate = t
    travel(whale,t,-4,-48,-100,22,8,.095,.15)
    volume.constrain(whale.position,9,t)
    fluke.position.y = Math.sin(t * .85 - 7.8*.25) * .6
    fluke.rotation.z = Math.cos(t * .85 - 7.8*.25) * .22
    pectorals.forEach((fin, i) => {
      fin.rotation.x = (i ? 1 : -1) * (0.55 + Math.sin(t * 0.32) * 0.1)
    })
    travel(distantWhale,t,-1,-92,-122,14,10,.075,2.4)
    volume.constrain(distantWhale.position,8,t)
    const distantFluke=distantWhale.getObjectByName('Articulated flukes')!
    distantFluke.position.y=fluke.position.y;distantFluke.rotation.z=fluke.rotation.z
    whale.visible=true;distantWhale.visible=true
    stats.whalePosition=`${whale.position.x.toFixed(3)},${whale.position.y.toFixed(3)},${whale.position.z.toFixed(3)}`
    direction.set(1,0,0).applyQuaternion(whale.quaternion)
    stats.whaleHeading=`${direction.x.toFixed(4)},${direction.y.toFixed(4)},${direction.z.toFixed(4)}`
    stats.whaleFluke=fluke.rotation.z.toFixed(4)
    travel(manta,t,-5,-32,-15,9,6,.075,2)
    volume.constrain(manta.position,3,t)
    travel(turtle,t,mobile?3:8,-4.8,-8,4,3,.08,1.2)
    volume.constrain(turtle.position,1.9,t)
    for(const [animal,r] of [[whale,9],[distantWhale,8],[manta,3],[turtle,1.9]] as const)validate(animal.position,r)
    dolphins.forEach((d, i) => {
      travel(d,t,(mobile?0:4)+i*2,-17+i*1.2,-22-i*2,12,5,.12,i*.27)
      d.scale.setScalar(1 - i * .13)
      volume.constrain(d.position,2.2,t);validate(d.position,2.2)
    })
    flippers.forEach((fin, i) => {
      fin.rotation.x = Math.sin(t * 1.4 + Math.floor(i / 2) * Math.PI) * 0.3
    })
    for (const jelly of jellies) {
      const pulse = Math.sin(t * 1.35 + jelly.phase)
      jelly.group.position.copy(jelly.origin)
      jelly.group.position.x += Math.sin(t * 0.12 + jelly.phase) * 0.8
      jelly.group.position.y += Math.sin(t * 0.2 + jelly.phase) * 0.7
      jelly.group.rotation.z = Math.sin(t * 0.16 + jelly.phase) * 0.12
      jelly.group.scale.y = jelly.scale * (1 - pulse * 0.08)
      volume.constrain(jelly.group.position,2.4*jelly.scale,t);validate(jelly.group.position,2.4*jelly.scale)
    }
    // Validate held poses too: a school may be simulated at 18Hz while the
    // renderer, waves and the other animals advance more frequently.
    for(const school of schools)for(let i=0;i<school.mesh.count;i++)validate(school.boids[i].p,school.radius*school.boids[i].s)
  }
  update(0, 0, 0)
  return {
    update,
    stats,
    setQuality(density:number){schools.forEach(s=>{s.mesh.count=Math.min(s.boids.length,Math.max(1,Math.floor(s.boids.length*Math.max(0,Math.min(1,density))))) });stats.fish=schools.reduce((n,s)=>n+s.mesh.count,0)},
    dispose() {
      schools.forEach(s=>{s.near.dispose();s.far.dispose()})
      root.visible = false /* Scene owns and disposes the shared GPU resources. */
    },
  }
}
