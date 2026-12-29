// Offline asset preparation only. Runtime remains fully self-hosted.
import { writeFile, mkdir } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
const output = new URL('../public/textures/', import.meta.url)
await mkdir(output, { recursive: true })
const sets = [
  ['limestone', 'rock_pitted_mossy', ['Diffuse', 'nor_gl', 'arm']],
  ['wood', 'weathered_brown_planks', ['Diffuse', 'nor_gl', 'arm']],
  ['iron', 'rusty_metal', ['Diffuse', 'nor_gl', 'arm']],
  ['coral', 'coral_gravel', ['Diffuse', 'nor_gl', 'arm']],
  ['sand', 'sand_01', ['arm']],
]
const manifest = []
for (const [prefix, asset, maps] of sets) {
  const response = await fetch(`https://api.polyhaven.com/files/${asset}`)
  if (!response.ok) throw new Error(`${asset}: ${response.status}`)
  const files = await response.json()
  for (const map of maps) {
    const size = prefix === 'limestone' && map !== 'arm' ? '2k' : '1k'
    const source = files[map]?.[size]?.jpg
    if (!source) throw new Error(`Missing ${asset}/${map}/${size}`)
    const name = `${prefix}-${map === 'Diffuse' ? 'diff' : map}`
    const image = await fetch(source.url)
    if (!image.ok) throw new Error(`${source.url}: ${image.status}`)
    const temp = new URL(`${name}.jpg`, output)
    await writeFile(temp, Buffer.from(await image.arrayBuffer()))
    const path = decodeURIComponent(temp.pathname).replace(/^\/(\w:)/, '$1')
    const result = spawnSync('python', ['-c', 'from PIL import Image; import sys,os; p=sys.argv[1]; Image.open(p).save(p[:-4]+".webp",quality=int(sys.argv[2]),method=6); os.remove(p)', path, map === 'nor_gl' ? '94' : '86'], { encoding: 'utf8' })
    if (result.status) throw new Error(result.stderr)
    if(prefix==='limestone' && map!=='arm'){
      const mobile=spawnSync('python',['-c','from PIL import Image; import sys; p=sys.argv[1][:-4]; Image.open(p+".webp").resize((1024,1024),Image.Resampling.LANCZOS).save(p+"-mobile.webp",quality=90,method=6)',path],{encoding:'utf8'})
      if(mobile.status)throw new Error(mobile.stderr)
    }
    manifest.push({ file: `${name}.webp`, asset, source: source.url, license: 'CC0-1.0', resolution: size, map })
    console.log(`${name}: ${size}`)
  }
}
await writeFile(new URL('material-sources.json', output), JSON.stringify(manifest, null, 2))
