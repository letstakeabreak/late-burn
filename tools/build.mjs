import * as esbuild from 'esbuild';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
const read = f => readFileSync(f, 'utf8');
mkdirSync('build', { recursive:true });
mkdirSync('dist', { recursive:true });
execFileSync('python3', ['tools/export_replay.py', '--template', 'build/replay-template.c']);
const result = await esbuild.build({
  entryPoints:['web/game.js'], bundle:true, minify:true, write:false, outfile:'game.js',
  format:'iife', platform:'browser', legalComments:'inline', target:'es2021',
  loader:{'.wasm':'binary','.glb':'binary','.woff2':'dataurl','.c':'text','.lbr':'text','.jpg':'dataurl','.png':'dataurl'}
});
let html = read('web/index.html').replace('<!-- COCKPIT -->',()=>read('web/cockpit.html'));
const license = read('LICENSE')+'\n'+['three','@fontsource/ibm-plex-mono','@fontsource/barlow-condensed','@fontsource-variable/space-grotesk'].map(p=>
  p+'\n'+read(join('node_modules',p,'LICENSE'))).join('\n');
for (const file of result.outputFiles) {
  const esc=(s,t)=>s.replace(new RegExp('</'+t,'gi'),'<\\/'+t);
  if (file.path.endsWith('.css')) html=html.replace('/* STYLE */',()=>esc(file.text,'style'));
  else html=html.replace('/* GAME */',()=>esc(file.text,'script'));
}
html=html.replace('<!-- LICENSES -->',()=>'<script type="text/plain" id="licenses">'+license.replaceAll('</script','<\\/script')+'</script>');
writeFileSync('dist/index.html',html);
console.log('Standalone game:', Math.round(Buffer.byteLength(html)/1024)+' KiB');
