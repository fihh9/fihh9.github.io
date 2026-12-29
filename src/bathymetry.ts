import * as THREE from 'three'
import { seaplaneHeight } from './lib/noise'

export const SEA_LEVEL=0
export function waterHeight(x:number,z:number,t:number){return Math.sin(x*.15+z*.1-t*.6)*.065+Math.sin(z*.21-t*.47)*.035}
export function seabedHeight(x:number,z:number){
  const valley=Math.exp(-((x-2-Math.sin(z*.09)*4)**2)/75)*1.5
  const bank=Math.exp(-((x-21)**2+(z+25)**2)/180)*2.6
  const hills=5.8*Math.exp(-((x+37)**2/250+(z+52)**2/480))+8.5*Math.exp(-((x-43)**2/380+(z+71)**2/320))
  return -127+seaplaneHeight(x,-z-32)*.85+bank-valley+hills+Math.sin(z*1.35+Math.sin(x*.21))*.065
}
export function reefValleyHeight(x:number,z:number){
  const left=67*Math.exp(-((x+65+Math.sin(z*.025)*14)**2/470+(z+115)**2/8400))
  const right=85*Math.exp(-((x-62-Math.sin(z*.018)*11)**2/590+(z+147)**2/9100))
  const saddle=40*Math.exp(-((x+7)**2/2400+(z+178)**2/1900))
  return seabedHeight(x,z)+left+right+saddle+Math.sin(x*.23+Math.sin(z*.11))*Math.cos(z*.17-x*.05)*1.7+Math.sin(x*.51+z*.35)*.35
}
export function escarpmentHeight(x:number,z:number,side:number){
  const line=side*(36+Math.sin(z*.043)*5+Math.sin(z*.17)*1.2),across=(x-line)/(9+Math.sin(z*.07)*1.4)
  const crest=94+8*Math.sin(z*.04)+5*Math.sin(z*.17)
  const ridge=Math.exp(-Math.pow(Math.abs(across),1.6)*.74)*(1-THREE.MathUtils.smoothstep(Math.abs(z+66),43,66))
  const erosion=Math.sin(z*.39+x*.5)*Math.cos(z*.17-x*.33)*2.3+Math.sin(z*1.1+x*.71)*.5
  const raw=(crest+erosion)*ridge,layer=9.5+Math.sin(z*.11)*1.4,level=raw/layer
  const terrace=(Math.floor(level)+THREE.MathUtils.smoothstep(level-Math.floor(level),.12,.86))*layer
  return seabedHeight(x,z)+terrace
}
export function worldFloorHeight(x:number,z:number){
  let h=seabedHeight(x,z)
  if(Math.abs(x)<180&&z> -290&&z< -20)h=Math.max(h,reefValleyHeight(x,z))
  if(z> -132&&z<0)for(const side of [-1,1])if(Math.abs(x-side*37)<27)h=Math.max(h,escarpmentHeight(x,z,side))
  return h
}
// Shore, undercut reef ledges, narrowing volcanic core and a broad buried toe.
// The same rings define the rendered boundary and the swimming exclusion volume.
const profile=[[-.55,1.25],[-3,1.7],[-8,1.58],[-17,1.3],[-29,.98],[-43,.84],[-60,.73],[-78,.67],[-94,.82],[-112,1.18],[-134,2.1]]
export interface CoastShape {
  x:number;z:number
  height(x:number,z:number):number
  radius(x:number,z:number):number
  centerAt(y:number):{x:number;z:number}
  radiusAt(y:number,a:number):number
  surfacePoint(y:number,a:number,target:THREE.Vector3):THREE.Vector3
  constrain(p:THREE.Vector3,radius:number,t:number,velocity?:THREE.Vector3):void
  clearance(p:THREE.Vector3,radius:number,t:number):{surface:number;solid:number;floor:number}
}
export function createBathymetry(mobile:boolean):CoastShape {
  const cx=mobile?0:14,cz=mobile?-43:-32
  function coastVariation(a:number){return 1+.075*Math.sin(a*3+.6)+.055*Math.sin(a*5-1)}
  function baseRadius(y:number){
    if(y>=profile[0][0])return profile[0][1]
    for(let i=1;i<profile.length;i++)if(y>=profile[i][0])return THREE.MathUtils.lerp(profile[i-1][1],profile[i][1],(profile[i-1][0]-y)/(profile[i-1][0]-profile[i][0]))
    return profile.at(-1)![1]
  }
  const shape:CoastShape={x:cx,z:cz,
    radius(x,z){const dx=(x-cx)/14,dz=(z-cz)/8;return Math.hypot(dx,dz)*coastVariation(Math.atan2(dz,dx))},
    height(x,z){const r=this.radius(x,z),dx=x-cx,dz=z-cz;return 3.35*Math.exp(-r*r*1.3)-.91+.48*Math.exp(-((dx+11)**2/55+(dz-1)**2/7))+(Math.sin(dx*.62+Math.sin(dz*.4))*Math.cos(dz*.72)*.14+Math.sin(dx*2+dz)*.035)*Math.exp(-r*.55)},
    // The submerged ridge slopes away to the northeast and merges into the
    // distant valley. It is not a 130m vertical cylinder under a 30m beach.
    centerAt(y){const d=Math.max(0,-y);return{x:cx+d*.34+Math.sin(d*.035)*1.5,z:cz-d*.28-d*d*.01}},
    radiusAt(y,a){const strata=THREE.MathUtils.smoothstep(-y,1,9);const relief=(Math.sin(a*3+y*.04)*.09+Math.sin(a*7+y*.12)*.045+Math.sin(a*17-y*.21)*.022+Math.sin(y*1.6+a*4)*.02)*strata;return baseRadius(y)/coastVariation(a)*(1+relief)},
    surfacePoint(y,a,target){const c=this.centerAt(y),r=this.radiusAt(y,a);return target.set(c.x+Math.cos(a)*14*r,y,c.z+Math.sin(a)*8*r)},
    constrain(p,r,t,v){
      // Reserve a full bounding sphere, not just the animal's origin. The minimum
      // wave height is -0.1, with extra separation for shader deformation.
      const ceiling=Math.min(-.1,waterHeight(p.x,p.z,t))-r-.3
      if(p.y>ceiling){p.y=ceiling;if(v)v.y=-Math.abs(v.y)*.45}
      // Check the body's vertical extent too: a dolphin can clear a sloping
      // section at its center and still intersect the wider ledge above it.
      if(p.y> -135)for(const offset of [-r,0,r]){
        const y=p.y+offset,c=this.centerAt(y),a=Math.atan2((p.z-c.z)/8,(p.x-c.x)/14),boundary=this.radiusAt(y,a)
        const dx=p.x-c.x,dz=p.z-c.z,limitX=14*boundary+r+1.1,limitZ=8*boundary+r+1.1
        const q=Math.hypot(dx/limitX,dz/limitZ)
        if(q<1){p.x=c.x+Math.cos(a)*limitX;p.z=c.z+Math.sin(a)*limitZ;if(v){const nX=Math.cos(a),nZ=Math.sin(a),dot=v.x*nX+v.z*nZ;if(dot<0){v.x-=dot*nX*1.5;v.z-=dot*nZ*1.5}}}
      }
      // The reef terrain uses these exact height functions too. Slide down its
      // gradient rather than teleporting a deep animal to the top of a cliff.
      for(let i=0;i<12;i++){
        const bottom=worldFloorHeight(p.x,p.z)+r+.4
        if(p.y>=bottom)break
        const gx=(worldFloorHeight(p.x+.3,p.z)-worldFloorHeight(p.x-.3,p.z))/.6,gz=(worldFloorHeight(p.x,p.z+.3)-worldFloorHeight(p.x,p.z-.3))/.6,g=Math.hypot(gx,gz)
        if(g<.15){p.y=Math.min(ceiling,bottom);break}
        const step=Math.min(6,(bottom-p.y)/g+.15);p.x-=gx/g*step;p.z-=gz/g*step
        if(v){const dot=(v.x*gx+v.z*gz)/g;if(dot>0){v.x-=dot*gx/g;v.z-=dot*gz/g}}
      }
    },
    clearance(p,r,t){const c=this.centerAt(p.y),a=Math.atan2((p.z-c.z)/8,(p.x-c.x)/14),b=this.radiusAt(p.y,a);return{surface:waterHeight(p.x,p.z,t)-p.y-r,solid:(Math.hypot((p.x-c.x)/(14*b+r),(p.z-c.z)/(8*b+r))-1)*8*b,floor:p.y-r-worldFloorHeight(p.x,p.z)}},
  }
  return shape
}
