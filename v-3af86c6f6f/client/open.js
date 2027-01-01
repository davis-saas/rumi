// The open games on the start page: everybody may sit down at these, without a code. See online/open-tables.js.

import { html, useEffect, useLayoutEffect, useRef, useState } from '../vendor/preact.js';
import { t } from './language.js';
import { Button, Cup } from './parts.js';

const FIRST = 3; // that many are shown, so that the rest of the page stays in reach
const AGAIN = 3000; // ms, as the next ones
const NO_LIST_AFTER = 9000;
const STILL_GOOD = 30_000; // so long a list is kept that nobody looked at
const MOVED = 400; // a row that has only just come or moved under the finger isn't the one that was meant

/** What is on the list, as in online/open-tables.js. Nobody listens while the page is hidden. */
function useOpenTables() {
  const [list, setList] = useState({ tables: [], status: 'looking' });
  useEffect(() => {
    let wanted = false;
    let open = null;
    let timer = null;
    let since = Date.now();
    const nothing = (status) => setList({ tables: [], status });
    let answered = false;
    const take = (next) => { // until then the old one stays, or it would go and come back each time somebody returns
      answered ||= next.status !== 'looking';
      if (answered) setList(next);
    };

    async function look() {
      try {
        const [{ OpenTables: List }, { PROTOCOL, RELAYS }] = await Promise.all([import('./online/open-tables.js'), import('./online/config.js')]);
        if (wanted && !open) open = new List({ relays: RELAYS, protocol: PROTOCOL, onChange: take });
      } catch { // no network yet
        if (!wanted) return;
        timer = setTimeout(look, AGAIN);
        if (Date.now() - since > NO_LIST_AFTER) nothing('unreachable');
      }
    }
    function follow() {
      if (!document.hidden && Date.now() - since > STILL_GOOD) nothing('looking');
      wanted = !document.hidden;
      since = Date.now();
      answered = false;
      clearTimeout(timer);
      if (wanted) return void look();
      open?.close();
      open = null;
    }
    const stop = () => {
      wanted = false;
      clearTimeout(timer);
      open?.close();
      open = null;
      document.removeEventListener('visibilitychange', follow);
    };
    document.addEventListener('visibilitychange', follow);
    follow();
    return stop;
  }, []);
  return list;
}

/** `join(code)` sits down. `busy`: while that, or something else, is under way. */
export function OpenTables({ busy, join }) {
  const { tables, status } = useOpenTables();
  const [all, setAll] = useState(false);
  const shown = all ? tables : tables.slice(0, FIRST);
  const more = tables.length - shown.length;
  const list = useRef(null);
  const rows = useRef(new Map()); // code -> { at, since }: which one it is, and since when
  const goTo = useRef(null); // the row that the keyboard goes on with
  const held = list.current?.contains(document.activeElement) ? document.activeElement.dataset.code : null;

  useLayoutEffect(() => {
    const before = rows.current;
    rows.current = new Map(shown.map(({ code }, at) => [code, before.get(code)?.at === at ? before.get(code) : { at, since: performance.now() }]));
    const code = goTo.current ?? (document.activeElement === document.body ? held : null); // a row that moves loses it
    goTo.current = null;
    if (code) list.current?.querySelector(`[data-code="${code}"]`)?.focus();
  });

  function press({ detail }, code) {
    if (detail === 0 || performance.now() - rows.current.get(code).since > MOVED) join(code); // 0: with the keyboard
  }
  function showAll() {
    goTo.current = tables[shown.length].code;
    setAll(true);
  }

  const words = { looking: t.home.lookingForTables, there: t.home.noTables, unreachable: t.home.noList }[status];
  return html`
    <section class="field open-tables" aria-labelledby="open-tables">
      <div class="open-head"><h2 id="open-tables">${t.home.openTables}</h2>${tables.length === 0 && html`<span role="status">${words}</span>`}</div>
      ${tables.length > 0 && html`
        <ul ref=${list}>
          ${shown.map(({ code, name, cup, players, playing }) => html`
            <li key=${code} class="row">
              <${Cup} player=${{ name, cup }} />
              <span class="setting"><strong dir="auto">${name}</strong><small>${t.home.openTable({ n: players, playing })}</small></span>
              <${Button} disabled=${busy} data-code=${code} aria-label=${`${t.home.joinOpen}: ${name}`} onClick=${(event) => press(event, code)}>${t.home.joinOpen}<//>
            </li>`)}
        </ul>
        ${more > 0 && html`<button type="button" class="more-tables" onClick=${showAll}>${t.home.moreTables(more)}</button>`}`}
    </section>`;
}
