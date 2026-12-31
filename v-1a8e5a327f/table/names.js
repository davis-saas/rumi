import { MAX_NAME } from '../shared/table.js';

// Control characters, broken surrogates, marks that flip text direction, and zero-width blanks.
// The zero-width joiner stays: many emoji are built with it.
const HIDDEN = /[\p{Cc}\p{Cs}\u061C\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/gu;
const BLANK = /[\p{Default_Ignorable_Code_Point}\u2800]/gu; // takes no room or shows nothing, though some of it counts as letters
const VISIBLE = /[\p{L}\p{N}\p{P}\p{S}]/u;

/** The name as it will be shown, or null if it can't be used. */
export function cleanName(raw) {
  const name = raw.normalize('NFC').replace(/\s/gu, ' ').replace(HIDDEN, '').replace(/ +/g, ' ').trim();
  return [...name].length <= MAX_NAME && VISIBLE.test(name.replace(BLANK, '')) ? name : null;
}

/** The same for all names that look alike. */
const looks = (name) => name.replace(BLANK, '').normalize('NFKC').toLowerCase().trim();

/** Adds " 2", " 3"... to a name somebody already has, shortening it if the result would be too long. */
export function uniqueName(name, taken) {
  const used = new Set(['you', 'tu', ...[...taken].map(looks)]); // every screen calls its own player "You", in the language it has
  let candidate = name;
  for (let n = 2; used.has(looks(candidate)); n++) {
    const suffix = ` ${n}`;
    candidate = [...name].slice(0, MAX_NAME - suffix.length).join('').trimEnd() + suffix;
  }
  return candidate;
}
