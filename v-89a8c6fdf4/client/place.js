// Which of the two ways to play this is, and the addresses that go with it. Nothing else in the page knows what one looks like.
//
//   at home   a server on the network gives out the page and runs the tables   http://192.168.1.20:3000/GTKM
//   online    the page is a file somewhere, and a friend's browser runs them   https://name.github.io/rumi/#GTKM

import { CODE_LETTERS } from '../shared/table.js';

const THIS_DEVICE = ['localhost', '127.0.0.1', '[::1]'];
const codeOf = (found) => found?.[1].toUpperCase() ?? '';

const NOT_A_CODE_LETTER = new RegExp(`[^${CODE_LETTERS}]`, 'g');
const CODE_WORD = new RegExp(`(?:^|[^\\p{L}])([${CODE_LETTERS}]{4})(?!\\p{L})`, 'iu'); // no part of a word, also with letters like "ē"
const BEHIND_HASH = new RegExp(`#([${CODE_LETTERS}]{4})(?![A-Za-z\\d])`, 'i');

/** Finds the four letters in whatever was typed or pasted: a code, a link of either kind or a whole invite message. */
export function readCode(pasted) {
  // Addresses are full of code letters: the h, t and p in front, and online the name of the account and "rumi" itself.
  const text = pasted.replace(/https?:\/\/|\S*\/rumi(?![A-Za-z])/gi, ' ');
  const inLink = /[^\s/]\/([A-Za-z]{4})(?![A-Za-z/.])/.exec(text)?.[1];
  const found = BEHIND_HASH.exec(text)?.[1] ?? inLink ?? CODE_WORD.exec(text)?.[1] ?? text;
  return found.toUpperCase().replace(NOT_A_CODE_LETTER, '').slice(0, 4);
}

/** `page` is the page's own location. What the functions do is said below, where they are given out. */
export function atHome(page) {
  const friendsHost = (address) => (THIS_DEVICE.includes(page.hostname) ? address ?? null : page.host);
  return {
    friendsHost,
    inviteLink: (code, address) => `${page.protocol}//${friendsHost(address) ?? page.host}/${code}`,
    tableAddress: (code) => `/${code}`,
    startAddress: () => '/',
    codeInAddress: ({ pathname }) => codeOf(/^\/([A-Za-z]{4})\/?$/.exec(pathname)),
    serverAddress: () => `${page.protocol === 'https:' ? 'wss' : 'ws'}://${page.host}/ws`,
  };
}

/** The same for a page that is a file. */
export function onTheWeb(page) {
  const friendsHost = () => page.host + page.pathname.replace(/\/[^/]*$/, ''); // without the file's name, if it has one
  return {
    friendsHost,
    inviteLink: (code) => `${page.protocol}//${friendsHost()}/#${code}`,
    tableAddress: (code) => `#${code}`,
    startAddress: () => page.pathname + page.search,
    codeInAddress: ({ hash }) => codeOf(/^#([A-Za-z]{4})\b/.exec(hash)), // also with the full stop of the message it came in
  };
}

/** Whether this is played online. The page says so itself, in <html data-play>. */
export const online = globalThis.document?.documentElement.dataset.play === 'online'; // the tests have no document

export const {
  /**
   * friendsHost(address): what friends type to get to the page, or null if only this computer can reach it. The page's
   * own address is no use to them on the computer that runs the server; `address` is what the server says to use there.
   */
  friendsHost,
  /** inviteLink(code, address): the whole link to a table, for friends. `address` as above. */
  inviteLink,
  /** tableAddress(code): what this page's own address becomes while seated there, for history.replaceState. */
  tableAddress,
  /** startAddress(): the same for the start screen. */
  startAddress,
  /** codeInAddress(location): the code of the table an address leads to, or ''. */
  codeInAddress,
  /** serverAddress(): where the server takes WebSockets. Only at home. */
  serverAddress,
} = (online ? onTheWeb : atHome)(globalThis.location);
