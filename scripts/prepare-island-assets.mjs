import { writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
// Poly Haven photographic scans, CC0. This script is offline preparation only.
const asset='palm_tree_bark'
const response=await fetch(`https://api.polyhaven.com/files/${asset}`)
if(!response.ok)throw new Error(`Manifest ${response.status}`)
const files=await response.json(),sources=[]
for(const [map,suffix] of [['Diffuse','diff'],['nor_gl','nor_gl'],['arm','arm']]){
  const file=files[map]?.['1k']?.jpg
  if(!file)throw new Error(`Missing ${map}`)
  const r=await fetch(file.url);if(!r.ok)throw new Error(`Download ${r.status}`)
  const path=`public/textures/palm-${suffix}.jpg`
  await writeFile(path,Buffer.from(await r.arrayBuffer()))
  const conversion=spawnSync('python',['-c','from PIL import Image; import sys,os; p=sys.argv[1]; Image.open(p).save(p[:-4]+".webp",quality=91,method=6);os.remove(p)',path],{encoding:'utf8'})
  if(conversion.status)throw new Error(conversion.stderr)
  sources.push({file:`palm-${suffix}.webp`,source:file.url,asset,license:'CC0-1.0'})
  console.log(`Prepared palm-${suffix}.webp`)
}
await writeFile('public/textures/island-sources.json',JSON.stringify(sources,null,2))
