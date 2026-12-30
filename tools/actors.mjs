/** Minimal texture stand-ins for sampling and testing the production rigs in Node. */
import {Texture} from 'three'
import {readFileSync} from 'node:fs'
import {maps} from '../src/assets.ts'
import {species} from '../src/fauna.ts'
const inputs=['gaits.motion',...species.flatMap(k=>[k+'.skin',k+'-low.skin'])]
globalThis.window={data:Object.fromEntries(inputs.map(k=>[k,readFileSync('assets/'+k).toString('base64')]))}
for(const name of species)maps[name==='wolf'?'pelt':name]=new Texture()
maps.mask=new Texture()
maps.faces=new Texture()
