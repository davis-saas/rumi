import { Component, html, render } from '../vendor/preact.js';
import { App } from './app.js';
import { createGame } from './game.js';
import { t } from './language.js';
import { codeInAddress } from './place.js';

const FONTS = 'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,700;12..96,800&family=Figtree:wght@500;600;700&display=swap';

/** One mistake while drawing would freeze the page for good, without a word. */
class Safe extends Component {
  componentDidCatch(error) {
    console.error(error);
    this.setState({ broken: true });
  }

  render({ children }, { broken }) {
    if (!broken) return children;
    return html`
      <main class="page plain"><div class="plain-card">
        <h1>${t.way.broken}</h1>
        <p>${t.way.brokenLine}</p>
        <div class="stack"><button type="button" class="button gold" onClick=${() => location.reload()}><span>${t.common.reload}</span></button></div>
      </div></main>`;
  }
}

// On a browser too old for the game, the words in index.html stay.
if (Array.prototype.findLast && window.HTMLDialogElement) {
  const game = createGame();
  game.open(codeInAddress(location));
  document.getElementById('app').replaceChildren(); // the words in index.html
  render(html`<${Safe}><${App} game=${game} /><//>`, document.getElementById('app'));

  // Asked for after the first drawing: a slow answer from outside must never hold up the game.
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: FONTS }));
}
