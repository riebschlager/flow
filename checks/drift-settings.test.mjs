import assert from 'node:assert/strict';
import {normalizeSettings,loadSettings,saveSettings,settingsKey,multiplier} from '../public/drift/settings.js';
import {normalizeSettings as fromAudio,settingsKey as audioKey} from '../public/drift/audio.js';
import {home} from '../public/drift/effects.js';
const defaults={soundscape:'stillwater',bpm:64,volume:70,density:1,travel:1,motion:'system',auto:true,timing:'free',pinned:false,progression:'weightless',custom:['Dmaj7','A','Bm7','Gmaj7'],transpose:0,undercurrent:30,space:home('stillwater'),spacePinned:false};
assert.deepEqual(fromAudio({bpm:70}),normalizeSettings({bpm:70}));assert.equal(audioKey,'chromaflow-drift-v1');assert.equal(settingsKey,audioKey);
for(const garbage of [undefined,null,0,'x',[],{soundscape:'__proto__',bpm:Infinity,volume:'70',density:NaN,travel:{},motion:'fast'}])assert.deepEqual(normalizeSettings(garbage),defaults);
// Phase 1–4 saves keep their values and gain the Phase 4 experience for everything new.
// An older save adopts its own soundscape's mix.
assert.deepEqual(normalizeSettings({soundscape:'glasshouse',bpm:65,volume:50}),{...defaults,soundscape:'glasshouse',bpm:65,volume:50,space:home('glasshouse')});
assert.deepEqual(normalizeSettings({density:9,travel:-2,bpm:300,volume:-5,motion:'reduce'}),{...defaults,density:1.5,travel:.5,bpm:120,volume:0,motion:'reduce'});
assert.deepEqual([normalizeSettings({density:1.234}).density,normalizeSettings({travel:.77}).travel,normalizeSettings({bpm:64.6}).bpm],[1.25,.75,65]);
const store={data:{},getItem(k){return this.data[k]??null;},setItem(k,v){this.data[k]=v;}};
assert.deepEqual(loadSettings(store),defaults);
for(const undercurrent of [0,47]){
 assert.ok(saveSettings({undercurrent},store));
 assert.equal(loadSettings(store).undercurrent,undercurrent);
}
store.data[settingsKey]='{not json';assert.deepEqual(loadSettings(store),defaults);
assert.ok(saveSettings({density:.5,extra:'dropped'},store));
assert.deepEqual(JSON.parse(store.data[settingsKey]),{...defaults,density:.5});
assert.deepEqual(Object.keys(store.data),[settingsKey],'only the Drift key is written');
assert.equal(saveSettings(defaults,{setItem(){throw Error('quota');}}),false);
assert.deepEqual(loadSettings({getItem(){throw Error('denied');}}),defaults);
assert.deepEqual([multiplier(1),multiplier(.75),multiplier(1.5)],['1×','0.75×','1.5×']);
console.log('Drift settings normalization, persistence and compatibility passed');
