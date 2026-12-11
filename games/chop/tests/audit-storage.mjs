import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { LEGACY_SAVE_KEY, LEGACY_SOUND_KEY, LOBBY_FOCUS_KEY, PREFS_KEY, SAVE_KEY } from '../src/logic/config.js';

const root=new URL('../../../',import.meta.url);
const manifest=new URL('games.json',root);
const source=await readFile(manifest,'utf8');
const games=JSON.parse(source);
const chop=games.find(game=>game.id==='chop');
const keys=[LEGACY_SAVE_KEY,LEGACY_SOUND_KEY,LOBBY_FOCUS_KEY,PREFS_KEY,SAVE_KEY].sort();
assert.equal(new Set(keys).size,keys.length);
assert.ok(keys.every(key=>key.startsWith('shuanglin_')));
for(const relative of ['games/snow/index.html','games/fishing/src/storage.js']){
  const text=await readFile(new URL(relative,root),'utf8');
  for(const key of keys)assert.ok(!text.includes(`'${key}'`)&&!text.includes(`"${key}"`),`${relative} uses ${key}`);
}
if(process.argv.includes('--write')){
  const chopBlock=/  \{\r?\n    "id": "chop",[\s\S]*?\r?\n  \}/;
  const updated=source.replace(chopBlock,block=>{
    const eol=block.includes('\r\n')?'\r\n':'\n';
    const plain=block.replace(/,\r?\n    "storageKeys": \[[^\]]*\]/,'');
    return plain.slice(0,-(eol.length+3))+','+eol+
      '    "storageKeys": '+JSON.stringify(keys)+eol+'  }';
  });
  const parsed=JSON.parse(updated);
  assert.deepEqual(parsed, games.map(game=>game===chop?{...game,storageKeys:keys}:game));
  if(updated!==source)await writeFile(manifest,updated);
}else{
  assert.deepEqual(chop.storageKeys,keys);
}
console.log('Chop storage keys: '+keys.join(', '));
