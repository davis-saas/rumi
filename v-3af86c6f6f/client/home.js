// Home: say who you are, type a code or start a table.

import { html, useEffect, useLayoutEffect, useRef, useState } from '../vendor/preact.js';
import { MAX_NAME } from '../shared/table.js';
import { onPhone } from './device.js';
import { t } from './language.js';
import { memory } from './memory.js';
import { OpenTables } from './open.js';
import { Button, Cup, HowTo, Icon, Letters } from './parts.js';
import { readCode } from './place.js';
import { errorText } from './words.js';

/** Four boxes on screen, one real text field underneath, so typing, pasting and deleting just work. */
function CodeField({ value, onChange, describedBy, invalid }) {
  const field = useRef(null);
  const known = useRef(''); // the code as last read from the field
  const [focused, setFocused] = useState(false);
  const [odd, setOdd] = useState(false); // something typed that no code has

  // The field keeps what was typed, in any case, and is only rewritten when a letter had to go.
  // Rewriting it on every key confuses phone keyboards.
  useLayoutEffect(() => {
    if (known.current === value) return;
    known.current = value;
    field.current.value = value;
  }, [value]);

  function take(text) {
    const code = readCode(text);
    known.current = code;
    if (field.current.value.length !== code.length) field.current.value = code;
    const dropped = text.length <= 5 && /[aeiouy\d]/i.test(text);
    setOdd((was) => dropped || (was && code.length % 4 > 0));
    onChange(code);
  }

  const toEnd = () => {
    const end = field.current.value.length;
    const { selectionStart, selectionEnd } = field.current;
    if (selectionStart === selectionEnd && selectionStart !== end) field.current.setSelectionRange(end, end);
  };

  return html`
    <div class="code-field ${focused ? 'focused' : ''}">
      <input ref=${field} id="code" type="text" name="code" autocomplete="off" autocapitalize="characters"
        autocorrect="off" spellcheck=${false} enterkeyhint="go"
        aria-describedby=${describedBy} aria-invalid=${invalid ? 'true' : undefined}
        onInput=${(e) => take(e.currentTarget.value)}
        onPaste=${(e) => { e.preventDefault(); take(e.clipboardData.getData('text')); }}
        onFocus=${() => { setFocused(true); requestAnimationFrame(toEnd); }}
        onBlur=${() => setFocused(false)} onClick=${toEnd} onKeyUp=${toEnd} />
      <div class="boxes" aria-hidden="true">
        ${[0, 1, 2, 3].map((i) => html`
          <span class="box ${value[i] ? 'full' : ''} ${focused && i === Math.min(value.length, 3) ? 'next' : ''}">${value[i] ?? ''}</span>`)}
      </div>
    </div>
    ${odd && html`<p class="hint">${t.home.codeLetters}</p>`}`;
}

/** The latest table with friends and the latest game against bots that can still be gone back to, the later one first. */
function waysBack() {
  const seats = Object.entries(memory.seats()).sort((a, b) => b[1].at - a[1].at);
  const latest = seats.filter(([, { level }], i) => i === seats.findIndex(([, other]) => Boolean(other.level) === Boolean(level)));
  return latest.map(([code, { level }]) => ({
    code,
    label: !level ? t.home.backToTable(code) : latest.length > 1 ? t.home.backToBots : t.home.backToGame,
  }));
}

export function Home({ game, openSheet }) {
  const { entering, error, code: startCode, invited, online } = game.view;
  const [name, setName] = useState(memory.name);
  const [code, setCode] = useState(startCode);
  const nameField = useRef(null);
  const back = waysBack();

  useEffect(() => setCode(startCode), [startCode]);
  useEffect(() => { if (startCode && !name) nameField.current.focus(); }, [startCode]);

  const hasName = name.trim().length > 0;
  const canJoin = hasName && code.length === 4;
  const [nameless, setNameless] = useState(false);
  const refused = error && errorText(error.code, error.tableCode);
  const nameProblem = nameless && !hasName ? t.home.nameFirst : error?.code === 'BAD_NAME' ? refused : null;
  const [short, setShort] = useState(false);
  const problem = nameProblem ? null : short && code.length % 4 > 0 ? t.home.codeShort : refused;

  // Above the list, which would push it out of sight. Whoever came with an invite only wants to get to that table.
  const showsList = online && !invited;
  const atList = showsList && problem === refused;
  const why = problem && html`<p class="problem" id="problem" role="alert">${problem}</p>`;

  function askName() {
    setNameless(true);
    nameField.current.focus();
  }
  /** Chinese is typed as sounds first, longer than the name itself: cutting has to wait until the word is chosen. */
  function takeName(field) {
    const fits = [...field.value].slice(0, MAX_NAME).join('');
    if (field.value !== fits) field.value = fits;
    setName(fits);
  }
  function join(event) {
    event.preventDefault();
    if (!hasName) askName();
    else if (canJoin) game.join(code, name.trim());
    else {
      setShort(code.length > 0);
      document.getElementById('code').focus();
    }
  }
  /** A table on the list. */
  function joinOpen(table) {
    if (hasName) game.join(table, name.trim(), true);
    else askName();
  }
  /** A table of my own, for friends or for bots. */
  function open(start) {
    setShort(false);
    if (hasName) start(name.trim());
    else askName();
  }

  return html`
    <main class="page split home">
      <div class="hero">
        <${Cup} player=${{ name: 'M', cup: 'coral' }} class="cup-1" />
        <${Cup} player=${{ name: 'T', cup: 'sky' }} class="cup-2" />
        <${Cup} player=${{ name: 'A', cup: 'butter' }} class="cup-3" />
        <${HowTo} openSheet=${openSheet} />
        <button type="button" class="round to-settings" aria-label=${t.settings.title} onClick=${() => openSheet({ name: 'settings' })}><${Icon} name="settings" /></button>
        <div class="hero-words">
          <${Letters} text="RUMI" class="wordmark" />
          <h1>${t.home.headline}</h1>
        </div>
      </div>
      <form class="side home-form" onSubmit=${join} novalidate>
        <div class="field">
          <label for="name">${t.home.name}</label>
          <input ref=${nameField} id="name" type="text" name="nickname" autocomplete="nickname"
            autocapitalize="words" spellcheck=${false} enterkeyhint="next" value=${name}
            aria-invalid=${nameProblem ? 'true' : undefined} aria-describedby=${nameProblem ? 'problem' : undefined}
            onInput=${(e) => (e.isComposing ? setName(e.currentTarget.value) : takeName(e.currentTarget))}
            oncompositionend=${(e) => takeName(e.currentTarget)} />
          ${nameProblem && html`<p class="problem" id="problem" role="alert">${nameProblem}</p>`}
        </div>
        ${atList && why}
        ${showsList && html`<${OpenTables} busy=${Boolean(entering)} join=${joinOpen} />`}
        <div class="field">
          <label for="code">${t.home.code}</label>
          <${CodeField} value=${code} onChange=${setCode} describedBy=${problem ? 'problem' : undefined} invalid=${Boolean(problem)} />
          ${!atList && why}
        </div>
        <div class="stack bottom">
          ${back.length > 0 && html`
            <div class=${back.length > 1 ? 'pair ways' : 'stack'}>
              ${back.map((seat, i) => html`
                <${Button} key=${seat.code} kind=${canJoin || i > 0 ? 'soft' : 'gold'} class="tall" onClick=${() => game.resume(seat.code)}>${seat.label}<//>`)}
            </div>`}
          <button type="submit" class="button tall ${canJoin ? 'gold' : 'off'}" disabled=${Boolean(entering)}>
            <span>${entering === 'join' ? t.home.finding : t.home.sitDown}</span>
          </button>
          <div class="pair">
            <${Button} disabled=${Boolean(entering)} onClick=${() => open(game.create)}>
              ${entering === 'create' ? t.home.setting : t.home.newTable}
            <//>
            <${Button} disabled=${Boolean(entering)} onClick=${() => open(game.playWithBots)}>
              ${entering === 'bots' ? t.home.setting : t.home.withBots}
            <//>
          </div>
          ${online && html`<p class="hint">${t.home.runsHere(onPhone())}</p>`}
        </div>
      </form>
    </main>`;
}
