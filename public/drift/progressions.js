import {parseChord,progressions,progressionDetails} from '../music.js?rev=chaos-86';

const titles={daydream:'Daydream',weightless:'Weightless',afterhours:'After hours',openwater:'Open water',custom:'Custom'};
export const title=id=>progressionDetails[id]?.name??titles[id];
export const roots='C C# Db D D# Eb E F F# Gb G G# Ab A A# Bb B'.split(' ');
export const qualities=[
 ['','Major'],['m','Minor'],['maj7','Major 7'],['m7','Minor 7'],['7','Dominant 7'],
 ['maj9','Major 9'],['m9','Minor 9'],['9','Dominant 9'],['add9','Add 9'],['6','Major 6'],
 ['m6','Minor 6'],['sus2','Suspended 2'],['sus4','Suspended 4'],['dim','Diminished'],['dim7','Diminished 7']
];
export function valid(symbol){
 if(typeof symbol!=='string')return false;
 try{parseChord(symbol);return true;}catch{return false;}
}
export function sequence(value){
 const id=value?.progression,custom=value?.custom;
 const ready=Array.isArray(custom)&&custom.length===4&&Array.from(custom).every(valid);
 return {
  progression:typeof id==='string'&&(Object.hasOwn(progressions,id)||id==='custom'&&ready)?id:'weightless',
  transpose:Number.isInteger(value?.transpose)?Math.max(-11,Math.min(11,value.transpose)):0,
  custom:ready?custom.map(s=>s.trim()):[...progressions.weightless]
 };
}
const flats='C Db D Eb E F Gb G Ab A Bb B'.split(' '),sharps='C C# D D# E F F# G G# A A# B'.split(' ');
export function symbols({progression,custom,transpose}){
 const original=progression==='custom'?custom:progressions[progression];
 if(!transpose)return original;
 const names=transpose<0?flats:sharps;
 return original.map(s=>names[(parseChord(s)[0]+transpose)%12]+s.replace(/^[A-G][#b]?/,''));
}
