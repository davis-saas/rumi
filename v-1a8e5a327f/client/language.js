// The language the game speaks: Latvian for everybody, until the player chooses English in the settings.

import { memory } from './memory.js';
import { en } from './text/en.js';
import { lv } from './text/lv.js';

export const TEXTS = { lv, en }; // in the order of the switch

export let language = memory.language();

/**
 * All texts in the present language. Read them while drawing and never keep one: it would stay as it is when the language
 * changes. After a change the page has to be drawn again, see setLanguage() in game.js.
 */
export let t = TEXTS[language];

/** On a browser that keeps nothing this holds until the page is loaded again. */
export function setLanguage(chosen) {
  language = chosen;
  t = TEXTS[chosen];
  memory.saveLanguage(chosen);
}
