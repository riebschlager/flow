import {sequence} from './progressions.js?rev=drift-124';
import {DEFAULT_MASTER_VOLUME} from '../output.js?rev=levels-38';
import {normalizeSpace} from './effects.js?rev=drift-124';

export const settingsKey='chromaflow-drift-v1';
export const names={stillwater:'Stillwater',glasshouse:'Glass house',nightgarden:'Night garden',softhorizon:'Soft horizon',breathingroom:'Breathing room',glassorganisms:'Glass organisms',submergedcinema:'Submerged cinema',strangeattractor:'Strange attractor',orbitalrelay:'Orbital relay'};
export const motions=['system','reduce','full'];
const bound=(v,min,max,fallback)=>Number.isFinite(v)?Math.min(max,Math.max(min,v)):fallback;
// Multipliers move in .05 steps so stored values stay readable and stable.
const scale=v=>Math.round(bound(v,.5,1.5,1)*20)/20;

// Phase 1 saved only soundscape, bpm and volume. Missing fields keep the Phase 4 experience.
// Phase 6.4 adds the committed effects mix and its pin. An older save adopts its soundscape's own mix.
export function normalizeSettings(value){
 const key=value?.soundscape,soundscape=typeof key==='string'&&Object.hasOwn(names,key)?key:'stillwater';
 return {...sequence(value),undercurrent:Math.round(bound(value?.undercurrent,0,100,30)),
  soundscape,space:normalizeSpace(value?.space,soundscape),spacePinned:value?.spacePinned===true,bpm:Math.round(bound(value?.bpm,40,120,64)),
  volume:Math.round(bound(value?.volume,0,100,DEFAULT_MASTER_VOLUME)),density:scale(value?.density),travel:scale(value?.travel),
  motion:motions.includes(value?.motion)?value.motion:'system',
  auto:value?.auto!==false,timing:value?.timing==='quantized'?'quantized':'free',pinned:value?.pinned===true};
}
export function loadSettings(storage=globalThis.localStorage){
 try{return normalizeSettings(JSON.parse(storage.getItem(settingsKey)));}catch{return normalizeSettings();}
}
export function saveSettings(settings,storage=globalThis.localStorage){
 try{storage.setItem(settingsKey,JSON.stringify(normalizeSettings(settings)));return true;}catch{return false;}
}
export const multiplier=v=>`${+v.toFixed(2)}×`;
