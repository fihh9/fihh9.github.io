// Procedural PBR textures drawn to HTML canvases and turned into Three.js
// textures. Keeps the site self-contained (no external asset downloads) while
// giving real scale, colour variation and normal/roughness detail.

import * as THREE from 'three'

const C = document.createElement('canvas')
C.width = 512
C.height = 512
const CTX = C.getContext('2d')!

function texFromCanvas(img: HTMLCanvasElement): THREE.Texture {
  // Snapshot the working canvas. Sharing it made every texture change into
  // whichever texture was generated last (including normal maps).
  const copy = document.createElement('canvas')
  copy.width = img.width
  copy.height = img.height
  copy.getContext('2d')!.drawImage(img, 0, 0)
  const t = new THREE.CanvasTexture(copy)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  t.wrapS = THREE.RepeatWrapping
  t.wrapT = THREE.RepeatWrapping
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  return t
}

function clear(): void {
  CTX.clearRect(0, 0, C.width, C.height)
}

function circle(cx: number, cy: number, r: number, color: string): void {
  CTX.beginPath()
  CTX.arc(cx, cy, r, 0, Math.PI * 2)
  CTX.fillStyle = color
  CTX.fill()
}

function fillRect(
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
): void {
  CTX.fillStyle = color
  CTX.fillRect(x, y, w, h)
}

/* ---------- water surface gradient (skydome / horizon tint) ---------- */
// deep top -> mid blue -> shallow turquoise -> bright surface
export function waterGradient(): THREE.Texture {
  clear()
  const grad = CTX.createLinearGradient(0, 0, 0, C.height)
  grad.addColorStop(0.0, '#031623') // deep
  grad.addColorStop(0.3, '#083d5c')
  grad.addColorStop(0.6, '#126a94')
  grad.addColorStop(0.85, '#2fa8c8')
  grad.addColorStop(1.0, '#6fd4e8') // sunlit surface
  CTX.fillStyle = grad
  CTX.fillRect(0, 0, C.width, C.height)
  // subtle vertical banding like water columns
  for (let i = 0; i < 40; i++) {
    CTX.globalAlpha = 0.04 + Math.random() * 0.06
    CTX.fillStyle = '#0b4a70'
    CTX.fillRect(Math.random() * C.width, 0, 2 + Math.random() * 6, C.height)
  }
  CTX.globalAlpha = 1
  return texFromCanvas(C)
}

/* ---------- sand / seafloor diffuse ---------- */
export function sandMap(): THREE.Texture {
  return scannedTexture('sand-diff', false, 32)
}

/* ---------- sand normal map (gentle ripples) ---------- */
export function sandNormal(): THREE.Texture {
  return scannedTexture('sand-nor_gl', true, 32)
}

/* ---------- rock diffuse ---------- */
export function rockMap(): THREE.Texture {
  return scannedTexture('rock-diff', false, 2)
}

/* ---------- rock normal ---------- */
export function rockNormal(): THREE.Texture {
  return scannedTexture('rock-nor_gl', true, 2)
}

/* ---------- coral diffuse (varied organic colours) ---------- */
export function coralMap(hueDeg: number): THREE.Texture {
  clear()
  const base = `hsl(${hueDeg}, 26%, 61%)`
  const light = `hsl(${hueDeg}, 23%, 77%)`
  const dark = `hsl(${hueDeg}, 30%, 40%)`
  fillRect(0, 0, C.width, C.height, base)
  for (let i = 0; i < 120; i++) {
    CTX.globalAlpha = 0.15 + Math.random() * 0.25
    CTX.fillStyle = Math.random() > 0.5 ? light : dark
    circle(
      Math.random() * C.width,
      Math.random() * C.height,
      4 + Math.random() * 16,
      CTX.fillStyle as string
    )
  }
  CTX.globalAlpha = 1
  // vein-like streaks
  CTX.strokeStyle = dark
  CTX.lineWidth = 1.5
  for (let i = 0; i < 20; i++) {
    CTX.globalAlpha = 0.3 + Math.random() * 0.4
    CTX.beginPath()
    CTX.moveTo(Math.random() * C.width, Math.random() * C.height)
    CTX.bezierCurveTo(
      Math.random() * C.width,
      Math.random() * C.height,
      Math.random() * C.width,
      Math.random() * C.height,
      Math.random() * C.width,
      Math.random() * C.height
    )
    CTX.stroke()
  }
  CTX.globalAlpha = 1
  return texFromCanvas(C)
}

/* ---------- fish scale pattern (diffuse tint mask) ---------- */
export function scaleMap(tint: string): THREE.Texture {
  clear()
  fillRect(0, 0, C.width, C.height, tint)
  // overlapping scale arcs
  CTX.fillStyle = 'rgba(255,255,255,0.12)'
  for (let i = 0; i < 400; i++) {
    const cx = Math.random() * C.width
    const cy = Math.random() * C.height
    const r = 6 + Math.random() * 10
    CTX.beginPath()
    CTX.arc(cx, cy, r, 0, Math.PI)
    CTX.fill()
  }
  // darker edges between scales
  CTX.strokeStyle = 'rgba(0,0,0,0.18)'
  CTX.lineWidth = 1
  for (let i = 0; i < 300; i++) {
    const cx = Math.random() * C.width
    const cy = Math.random() * C.height
    const r = 6 + Math.random() * 10
    CTX.beginPath()
    CTX.arc(cx, cy, r, 0, Math.PI)
    CTX.stroke()
  }
  return texFromCanvas(C)
}

/* ---------- kelp / seaweed diffuse ---------- */
export function kelpMap(): THREE.Texture {
  clear()
  fillRect(0, 0, C.width, C.height, '#2d7a52')
  for (let i = 0; i < 100; i++) {
    CTX.globalAlpha = 0.15 + Math.random() * 0.25
    CTX.fillStyle = Math.random() > 0.5 ? '#1e5a3c' : '#4a9e76'
    circle(
      Math.random() * C.width,
      Math.random() * C.height,
      3 + Math.random() * 12,
      CTX.fillStyle as string
    )
  }
  CTX.globalAlpha = 1
  CTX.strokeStyle = '#153d28'
  CTX.lineWidth = 1.5
  for (let i = 0; i < 30; i++) {
    CTX.globalAlpha = 0.4 + Math.random() * 0.4
    CTX.beginPath()
    CTX.moveTo(Math.random() * C.width, Math.random() * C.height)
    CTX.lineTo(Math.random() * C.width, Math.random() * C.height)
    CTX.stroke()
  }
  CTX.globalAlpha = 1
  return texFromCanvas(C)
}

/* ---------- bubble sprite (soft white circle) ---------- */
export function bubbleSprite(): THREE.Texture {
  clear()
  CTX.fillStyle = '#fff'
  const grad = CTX.createRadialGradient(
    C.width / 2,
    C.height / 2,
    0,
    C.width / 2,
    C.height / 2,
    C.width / 2
  )
  grad.addColorStop(0, 'rgba(255,255,255,0.9)')
  grad.addColorStop(0.45, 'rgba(255,255,255,0.35)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  CTX.fillStyle = grad
  CTX.fillRect(0, 0, C.width, C.height)
  const t = new THREE.CanvasTexture(C)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Local CC0 photographic scans; a neutral texel is used until decoded. */
export function scannedTexture(name: string, normal: boolean, repeat: number) {
  const mobile=Math.min(innerWidth,innerHeight)<640 || /Mobi|Android/i.test(navigator.userAgent)
  const file=mobile && (name==='limestone-diff'||name==='limestone-nor_gl') ? `${name}-mobile` : name
  let disposed = false
  // Do not upload a 2px CanvasTexture then resize its backing canvas: immutable
  // WebGL texture storage can retain that original allocation/mipmap chain.
  // TextureLoader defers the first upload until the actual image is decoded.
  const texture = new THREE.TextureLoader().load(`/textures/${file}.webp`, loaded => {
    if (disposed) loaded.dispose()
    else dispatchEvent(new Event('abyss:texture-ready'))
  })
  texture.colorSpace = normal ? THREE.NoColorSpace : THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(repeat, repeat)
  texture.anisotropy = 4
  texture.addEventListener('dispose', () => {
    disposed = true
  })
  return texture
}
