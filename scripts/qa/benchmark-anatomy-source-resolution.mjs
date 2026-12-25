// Diagnostic only: isolated comparison of one exact historical registry source
// against the working-tree registry, sharing the current generated catalogue.
// No clinical data, network calls, browser timing claims, or acceptance scoring.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
const root=fileURLToPath(new URL('../..',import.meta.url))
const base=process.argv[2]
assert.match(base??'',/^[a-f0-9]{40}$/,'usage: node scripts/qa/benchmark-anatomy-source-resolution.mjs <exact base SHA>')
const registry=resolve(root,'src/lib/anatomySourceNodeRegistry.ts')
const historical=execFileSync('git',['show',base+':src/lib/anatomySourceNodeRegistry.ts'],{cwd:root,encoding:'utf8'})
const work=mkdtempSync(join(tmpdir(),'anatomy-source-bench-'))
const entry=[
 "import { createHash } from 'node:crypto'",
 "import { performance } from 'node:perf_hooks'",
 "import * as registry from './src/lib/anatomySourceNodeRegistry.ts'",
 "import { resolveBodySystemSourceWave as wave } from './src/lib/bodySystemSourceWave.ts'",
 "import { WHOLE_BODY_REGIONS } from './src/lib/wholeBodyAtlasBlueprint.ts'",
 "const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')",
 `if(process.argv[2]==='parity'){
  const result=[];let calls=0
  for(const snapshot of [registry.getEffectiveAnatomySourceNodeSnapshot(),[{file:'test.glb',names:['Hip joint','Hippocampus.r','Heart','Superior vena cava','Aorta','Aorta','Gluteus medius muscle.r','Main bronchus.l','Áorta','',...Array.from({length:50},(_,i)=>'Aorta '+i)]}]]){
   for(const hints of [...WHOLE_BODY_REGIONS.flatMap(r=>r.structures.map(x=>x.nodeHints)),['hip'],['heart','aorta','vena cava'],['unknown','bronch'],['aorta','aorta'],[''],['glute'],['aorta','missing']]){
    for(const cap of [0,1,8,24,Infinity,NaN,-1,-2,1.5]){
     result.push(registry.resolveAllAnatomySourceNodes(hints,snapshot,cap),registry.resolveAnatomySourceNodes(hints,snapshot,cap));calls+=2
    }
   }
  }
  result.push(wave());registry.publishAnatomySourceNodes('skeletal.glb',['Femur.r','Femur.l','Runtime-only unknown aorta']);result.push(wave());registry.clearAllAnatomySourceNodes();result.push(wave())
  console.log(JSON.stringify({calls,digest:digest(result)}))
 }else{
  const start=performance.now(),value=wave(),ms=performance.now()-start
  console.log(JSON.stringify({ms,digest:digest(value),systems:value.length,targets:value.reduce((a,s)=>a+s.targets.length,0)}))
 }`,
].join('\n')
try{
 const outputs={base:join(work,'base.mjs'),candidate:join(work,'candidate.mjs')}
 for(const variant of ['base','candidate']){
  const plugins=variant==='base'?[{name:'exact-historical-registry',setup(b){b.onLoad({filter:/anatomySourceNodeRegistry\.ts$/},args=>args.path===registry?{contents:historical,loader:'ts',resolveDir:resolve(registry,'..')}:undefined)}}]:[]
  await build({stdin:{contents:entry,resolveDir:root,loader:'ts'},bundle:true,platform:'node',format:'esm',outfile:outputs[variant],plugins,logLevel:'silent'})
 }
 const run=(variant,mode)=>JSON.parse(execFileSync(process.execPath,[outputs[variant],mode],{encoding:'utf8'}))
 const baselineParity=run('base','parity'),candidateParity=run('candidate','parity')
 assert.deepEqual(candidateParity,baselineParity,'complete lookup parity digest changed')
 const pairs=[]
 for(let i=0;i<10;i++){
  const row={}
  for(const variant of i%2===0?['base','candidate']:['candidate','base'])row[variant]=run(variant,'timing')
  assert.equal(row.candidate.digest,row.base.digest,'source-wave outputs changed')
  assert.equal(row.candidate.targets,row.base.targets)
  pairs.push({baseMs:row.base.ms,candidateMs:row.candidate.ms,digest:row.base.digest,systems:row.base.systems,targets:row.base.targets})
 }
 const median=xs=>{const s=[...xs].sort((a,b)=>a-b);return(s[4]+s[5])/2}
 console.log(JSON.stringify({status:'CPU_MICROBENCHMARK_NOT_BROWSER_ACCEPTANCE',base,parity:baselineParity,pairs,baseMedianMs:median(pairs.map(x=>x.baseMs)),candidateMedianMs:median(pairs.map(x=>x.candidateMs)),wins:pairs.filter(x=>x.candidateMs<x.baseMs).length},null,2))
}finally{rmSync(work,{recursive:true,force:true})}
