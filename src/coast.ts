import * as THREE from 'three'
import type { CoastShape } from './island'

/** Real mirrored and transmitted scene buffers. Water composites these with
 * thickness-based absorption; marine objects cannot draw over an air view. */
export function addCoast(scene:THREE.Scene,camera:THREE.PerspectiveCamera,renderer:THREE.WebGLRenderer,time:{value:number},submerge:{value:number},shape:CoastShape,mobile:boolean){
  const skyMaterial=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:{uTime:time,uSubmerge:submerge,uDepth:{value:0}},
    vertexShader:'varying vec3 vDirection;void main(){vDirection=position;vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=p.xyww;}',
    fragmentShader:`uniform float uTime;uniform float uSubmerge;uniform float uDepth;varying vec3 vDirection;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);}
      float fbm(vec2 p){float v=0.,a=.54;for(int i=0;i<4;i++){v+=noise(p)*a;p=mat2(.8,-.6,.6,.8)*p*2.03;a*=.48;}return v;}
      void main(){
        vec3 d=normalize(vDirection);float h=pow(max(d.y,0.),.38);
        vec3 sky=mix(vec3(.58,.81,.9),vec3(.025,.32,.76),h);
        vec3 sun=normalize(vec3(-.45,.62,.48));float s=max(dot(d,sun),0.);
        sky+=vec3(1.,.84,.53)*pow(s,460.)*4.+vec3(.18,.12,.04)*pow(s,8.);
        vec2 cloudUV=d.xz/max(d.y+.18,.12)*2.3+vec2(uTime*.006,uTime*.002);
        float n=fbm(cloudUV),cloud=smoothstep(.55,.73,n)*smoothstep(.015,.18,d.y);
        float edge=smoothstep(.47,.73,n+.035);
        sky=mix(sky,mix(vec3(.65,.73,.74),vec3(1.02,1.01,.95),edge),cloud*.95);
        sky=mix(sky,vec3(.66,.81,.83),pow(1.-abs(d.y),12.)*.4);
        float down=clamp(d.y*.6+.45,0.,1.);
        vec3 under=mix(vec3(.002,.018,.035),vec3(.025,.27,.34),down);
        under=mix(under,under*vec3(.3,.37,.5),uDepth);
        float shafts=pow(max(0.,sin(d.x*31.+d.z*13.+sin(d.z*9.+uTime*.035))),20.);
        under+=vec3(.014,.054,.055)*shafts*smoothstep(-.25,.8,d.y)*(1.-uDepth);
        gl_FragColor=vec4(mix(sky,under,uSubmerge),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`})
  const sky=new THREE.Mesh(new THREE.SphereGeometry(900,32,16),skyMaterial);sky.name='Atmosphere / sky, drifting cumulus and underwater radiance';sky.frustumCulled=false;sky.renderOrder=-100;scene.add(sky)
  const reflection=new THREE.WebGLRenderTarget(mobile?640:1024,mobile?640:1024,{type:THREE.HalfFloatType,depthBuffer:true})
  reflection.texture.name='Lagoon / planar reflected island and sky'
  const transmission=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthBuffer:true})
  transmission.depthTexture=new THREE.DepthTexture(1,1,THREE.UnsignedIntType)
  transmission.texture.name='Lagoon / refracted underwater scene'
  const reflectionCamera=camera.clone(),reflectionMatrix=new THREE.Matrix4(),bias=new THREE.Matrix4().set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1)
  const waterDepth={value:0}
  const waterMaterial=new THREE.ShaderMaterial({side:THREE.DoubleSide,depthWrite:true,uniforms:{uTime:time,uSubmerge:submerge,uDepth:waterDepth,uReflection:{value:reflection.texture},uTransmission:{value:transmission.texture},uTransmissionDepth:{value:transmission.depthTexture},uResolution:{value:new THREE.Vector2()},uNearFar:{value:new THREE.Vector2(camera.near,camera.far)},uReflectionMatrix:{value:reflectionMatrix},uIsland:{value:new THREE.Vector2(shape.x,shape.z)},uHasReflection:{value:0}},
    vertexShader:`uniform float uTime;uniform mat4 uReflectionMatrix;varying vec3 vWorld;varying vec4 vReflect;
      void main(){vec3 p=position;vec4 w=modelMatrix*vec4(p,1.);w.y+=sin(w.x*.15+w.z*.1-uTime*.6)*.065+sin(w.z*.21-uTime*.47)*.035;vWorld=w.xyz;vReflect=uReflectionMatrix*w;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader:`uniform float uTime;uniform float uSubmerge;uniform float uDepth;uniform sampler2D uReflection;uniform sampler2D uTransmission;uniform sampler2D uTransmissionDepth;uniform vec2 uResolution;uniform vec2 uNearFar;uniform vec2 uIsland;uniform float uHasReflection;varying vec3 vWorld;varying vec4 vReflect;
      float wave(vec2 p){return sin(p.x*1.7+p.y*.8+uTime*.8)*.45+sin(p.y*2.9-p.x*.7-uTime*.65)*.25+sin(p.x*6.+p.y*4.+uTime*.5)*.12;}
      float viewDepth(float z){return uNearFar.x*uNearFar.y/(uNearFar.y-z*(uNearFar.y-uNearFar.x));}
      void main(){
        vec2 p=vWorld.xz;vec2 q=(p-uIsland)/vec2(14.,8.);float a=atan(q.y,q.x);float r=length(q)*(1.+.075*sin(a*3.+.6)+.055*sin(a*5.-1.));
        float bottom=3.35*exp(-r*r*1.3)-.91-pow(max(r-1.15,0.),2.)*130.;
        float depth=max(.01,-bottom);
        vec3 turquoise=mix(vec3(.025,.66,.56),vec3(.005,.16,.29),1.-exp(-depth*.16));
        vec3 n=normalize(vec3((wave(p+vec2(.07,0))-wave(p-vec2(.07,0)))*.2,1.,(wave(p+vec2(0,.07))-wave(p-vec2(0,.07)))*.2));
        vec3 viewDir=normalize(cameraPosition-vWorld);float ndv=abs(dot(n,viewDir));float fresnel=.025+.975*pow(1.-ndv,5.);
        vec2 reflectUV=vReflect.xy/max(vReflect.w,.001)+n.xz*.014;
        vec2 ruv=clamp(reflectUV,.002,.998);
        vec3 reflected=texture2D(uReflection,ruv).rgb*.4;
        reflected+=(texture2D(uReflection,ruv+vec2(.0012,0)).rgb+texture2D(uReflection,ruv-vec2(.0012,0)).rgb+texture2D(uReflection,ruv+vec2(0,.0012)).rgb+texture2D(uReflection,ruv-vec2(0,.0012)).rgb)*.15;
        reflected=mix(vec3(.3,.65,.78),reflected,uHasReflection);
        vec2 screenUV=gl_FragCoord.xy/uResolution;
        vec2 refractUV=clamp(screenUV+n.xz*.012*clamp(1.-ndv,.1,1.),.001,.999);
        float bufferDepth=texture2D(uTransmissionDepth,refractUV).r;
        float thickness=max(0.,viewDepth(bufferDepth)-viewDepth(gl_FragCoord.z));
        vec3 transmitted=texture2D(uTransmission,refractUV).rgb;
        vec3 absorb=exp(-vec3(.07,.022,.012)*min(thickness,150.));
        vec3 waterRadiance=mix(vec3(.012,.21,.25),turquoise,.45);
        vec3 through=transmitted*absorb+waterRadiance*(1.-absorb);
        if(bufferDepth>.99999)through=waterRadiance;
        vec3 c=mix(through,reflected,clamp(fresnel,.025,.995));
        vec3 sun=normalize(vec3(-.45,.62,.48));vec3 halfV=normalize(sun+viewDir);
        float spec=pow(max(dot(n,halfV),0.),220.);c+=vec3(1.,.9,.62)*spec*.95;
        float foam=(1.-smoothstep(.025,.13,abs(bottom+.035+sin(uTime*.65+r*5.)*.045)))*(.6+.4*sin(p.x*10.+p.y*8.));
        c=mix(c,vec3(.88,.96,.86),foam*.7);
        float distanceToEye=length(vWorld-cameraPosition);
        c=mix(c,vec3(.49,.72,.77),smoothstep(130.,500.,distanceToEye)*.8);
        if(!gl_FrontFacing){
          float window=smoothstep(.61,.84,ndv)*exp(-abs(cameraPosition.y)*.09);
          c=mix(vec3(.012,.13,.18),transmitted*vec3(.65,.87,.9),window);
          c+=vec3(.025,.055,.05)*pow(1.-ndv,3.);}
        c=mix(c,gl_FrontFacing?vec3(.42,.68,.76):vec3(.009,.09,.135),smoothstep(160.,900.,distanceToEye));
        if(!gl_FrontFacing){
          vec3 direction=normalize(vWorld-cameraPosition);
          vec3 horizon=mix(vec3(.002,.018,.035),vec3(.025,.27,.34),clamp(direction.y*.6+.45,0.,1.));
          horizon=mix(horizon,horizon*vec3(.3,.37,.5),uDepth);
          float shafts=pow(max(0.,sin(direction.x*31.+direction.z*13.+sin(direction.z*9.+uTime*.035))),20.);
          horizon+=vec3(.014,.054,.055)*shafts*smoothstep(-.25,.8,direction.y)*(1.-uDepth);
          c=mix(c,horizon,smoothstep(100.,420.,distanceToEye));}
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`})
  const water=new THREE.Mesh(new THREE.PlaneGeometry(10000,10000,256,256),waterMaterial);water.rotation.x=-Math.PI/2;water.name='Ocean / actual Y=0 waterline';water.renderOrder=10;water.frustumCulled=false;scene.add(water)

  const wet={value:0}
  const lensMaterial=new THREE.ShaderMaterial({transparent:true,depthTest:false,depthWrite:false,uniforms:{uWet:wet,uTime:time},vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:`uniform float uWet;uniform float uTime;varying vec2 vUv;
    void main(){float edge=pow(length((vUv-.5)*vec2(1.,.8)),2.);float rings=0.;for(int i=0;i<12;i++){float f=float(i);vec2 p=vec2(fract(sin(f*13.7)*437.8),fract(f*.113+uTime*.1));float r=length((vUv-p)*vec2(1.,.8));float radius=.006+fract(f*.37)*.014;rings+=exp(-pow((r-radius)*600.,2.))*.16;}
    float a=(edge*.18+rings)*uWet;gl_FragColor=vec4(.32,.79,.77,a);}`})
  const lens=new THREE.Mesh(new THREE.PlaneGeometry(2,2),lensMaterial);lens.name='Waterline / transient lens film and bubbles';lens.frustumCulled=false;lens.renderOrder=1000;scene.add(lens)
  const clip=[new THREE.Plane(new THREE.Vector3(0,1,0),-.12)],below=[new THREE.Plane(new THREE.Vector3(0,-1,0),-.08)],viewDirection=new THREE.Vector3(),target=new THREE.Vector3()
  let reflectionFrames=0,lastReflectionTime=-10,reflectionMs=0,transmissionFrames=0
  const marine=scene.getObjectByName('FIHH9 / living ecosystem')
  const airDetails:THREE.Object3D[]=[]
  scene.traverse(o=>{if(o.name.startsWith('Palms /')||o.name.startsWith('Beach /')||o.name.startsWith('Sky /'))airDetails.push(o)})
  function resize(){const size=new THREE.Vector2();renderer.getDrawingBufferSize(size);waterMaterial.uniforms.uResolution.value.copy(size);transmission.setSize(Math.min(2048,Math.round(innerWidth*(mobile?1:1.25))),Math.min(1600,Math.round(innerHeight*(mobile?1:1.25))))}
  resize()
  return {sky,water,lens,reflection,resize,stats:()=>({reflectionFrames,reflectionMs,transmissionFrames}),
    update(y:number,depth:number){
      sky.position.copy(camera.position);skyMaterial.uniforms.uDepth.value=depth;waterDepth.value=depth
      water.visible=true;wet.value=Math.exp(-Math.abs(y)*1.8);lens.visible=wet.value>.004
    },
    transmit(){
      if(camera.position.y< -35)return
      const oldTarget=renderer.getRenderTarget(),oldPlanes=renderer.clippingPlanes,oldBackground=scene.background,oldShadow=renderer.shadowMap.needsUpdate,oldLayers=camera.layers.mask
      water.visible=false;lens.visible=false;renderer.shadowMap.needsUpdate=false
      const above=camera.position.y>=0
      // Above water, transmit the underwater layer. Below it, only the air
      // scene contributes to Snell's window; clipped reef triangles add nothing.
      if(above)camera.layers.enable(1);else camera.layers.disable(1)
      const oldAir=airDetails.map(o=>o.visible),oldSky=sky.visible
      if(above){airDetails.forEach(o=>{o.visible=false});sky.visible=false;scene.background=new THREE.Color(0x075164)}
      else skyMaterial.uniforms.uSubmerge={value:0}
      renderer.clippingPlanes=above?below:clip
      renderer.setRenderTarget(transmission);renderer.clear();renderer.render(scene,camera)
      renderer.setRenderTarget(oldTarget);renderer.clippingPlanes=oldPlanes;scene.background=oldBackground;renderer.shadowMap.needsUpdate=oldShadow;camera.layers.mask=oldLayers
      skyMaterial.uniforms.uSubmerge=submerge;sky.visible=oldSky;airDetails.forEach((o,i)=>{o.visible=oldAir[i]});water.visible=true;lens.visible=wet.value>.004;transmissionFrames++
    },
    reflect(force=false){
      if(camera.position.y<.18||(!force&&time.value-lastReflectionTime<(mobile?.06:.035)))return
      const start=performance.now();camera.getWorldDirection(viewDirection)
      reflectionCamera.copy(camera);reflectionCamera.position.y=-camera.position.y
      reflectionCamera.layers.disable(1)
      target.copy(camera.position).add(viewDirection);target.y=-target.y
      reflectionCamera.up.set(0,-1,0);reflectionCamera.lookAt(target);reflectionCamera.updateMatrixWorld();reflectionCamera.updateProjectionMatrix()
      reflectionMatrix.copy(bias).multiply(reflectionCamera.projectionMatrix).multiply(reflectionCamera.matrixWorldInverse)
      const oldTarget=renderer.getRenderTarget(),oldPlanes=renderer.clippingPlanes,oldShadow=renderer.shadowMap.needsUpdate
      water.visible=false;lens.visible=false;renderer.clippingPlanes=clip;renderer.shadowMap.needsUpdate=false
      const marineVisible=marine?.visible;if(marine)marine.visible=false
      renderer.setRenderTarget(reflection);renderer.clear();renderer.render(scene,reflectionCamera)
      renderer.setRenderTarget(oldTarget);renderer.clippingPlanes=oldPlanes;renderer.shadowMap.needsUpdate=oldShadow
      if(marine)marine.visible=marineVisible??true
      water.visible=true;lens.visible=wet.value>.004;waterMaterial.uniforms.uHasReflection.value=1
      lastReflectionTime=time.value;reflectionFrames++;reflectionMs=performance.now()-start
    },
    dispose(){reflection.dispose();transmission.dispose()},
  }
}
