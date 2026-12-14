import {mount} from './instrument.js?rev=drift-124';

// One instrument per document. The handle helps inspect a running session from the console.
globalThis.drift??=mount();
