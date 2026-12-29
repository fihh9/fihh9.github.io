// Development-only browser harness; Vite resolves the identical Three module
// used by the production source instead of importing a second copy by path.
export * as THREE from 'three'
export { addCreatures } from '../src/creatures'
export { createBathymetry } from '../src/bathymetry'
export { addIsland } from '../src/island'
