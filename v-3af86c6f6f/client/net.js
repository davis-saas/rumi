// The line to whoever runs the table: one socket that comes back by itself.
//
// openSocket() gives a new WebSocket, or anything with the same readyState, send(), close(), onopen, onmessage and onclose.
// The last three are set right after, so it must not call them before that. close() may come while it still connects.
// hello() gives the first message for every new socket. onMessage gets parsed messages.
// onChange gets 'connecting', 'up' or 'down'.
// `patient`: a socket may take as long as it likes to open. Online it waits for a friend's page, which can be away for
// minutes, and it notices by itself when that is back. To open another one would not help.

const RETRY = [400, 1000, 2000, 4000, 8000];
const QUIET_FOR = 8000; // after this long without a word, ask if the server is still there
const ANSWER_WITHIN = 5000;
const QUICK = 2000; // a line that opens this fast is not slow

// What readyState says
const CONNECTING = 0;
const OPEN = 1;

export function createLine({ openSocket, hello, onMessage, onChange, patient = false }) {
  let socket = null;
  let wanted = false;
  let attempt = 0;
  let startedAt = 0;
  let retryTimer = null;
  let quietTimer = null;
  let answerTimer = null;
  let patience = ANSWER_WITHIN;

  function connect() {
    clearTimeout(retryTimer);
    if (!wanted || socket) return;
    onChange('connecting');
    startedAt = Date.now();
    const ws = openSocket();
    socket = ws;
    ws.onopen = () => {
      if (ws !== socket) return;
      attempt = 0;
      if (Date.now() - startedAt < QUICK) patience = ANSWER_WITHIN; // the socket before this one was dead, not slow
      listen();
      ask(hello());
    };
    ws.onmessage = (event) => {
      if (ws !== socket) return;
      listen();
      onChange('up'); // an open line proves nothing until something comes through it
      let message;
      try { message = JSON.parse(event.data); } catch { return; }
      onMessage(message);
    };
    ws.onclose = () => { if (ws === socket) lost(); };
    if (patient) return;
    // A phone that changes networks can leave a connection hanging for a minute. Opening takes two trips there and back.
    answerTimer = setTimeout(() => { if (ws === socket && ws.readyState === CONNECTING) lost(); }, patience * 2);
  }

  function heard() {
    clearTimeout(answerTimer);
    answerTimer = null;
    clearTimeout(quietTimer);
  }

  function release() {
    heard();
    const old = socket;
    socket = null;
    old?.close();
  }

  function lost(wait = RETRY[Math.min(attempt++, RETRY.length - 1)]) {
    release();
    if (!wanted) return;
    onChange('down');
    retryTimer = setTimeout(connect, wait * (0.8 + Math.random() * 0.4));
  }

  /** The answer didn't come in time. The line may be slow and not dead, so from now on it gets twice as long. */
  function late() {
    patience = Math.min(patience * 2, 20000);
    lost();
  }

  function listen() {
    heard();
    quietTimer = setTimeout(() => ask({ t: 'ping' }), QUIET_FOR);
  }

  /**
   * Sends something the server always answers. A phone that lost its signal can hold a dead socket that still
   * looks open, so without a word back in time the socket is replaced.
   */
  function ask(message, within = patience) {
    if (!send(message)) return false;
    answerTimer ??= setTimeout(late, within);
    return true;
  }

  function send(message) {
    if (socket?.readyState !== OPEN) return false;
    socket.send(JSON.stringify(message));
    return true;
  }

  /** The phone is back in hand or back online: check the line now instead of waiting for a timer. */
  function wake() {
    if (!wanted || document.visibilityState === 'hidden') return;
    if (socket?.readyState === OPEN) {
      onChange('connecting'); // what is on screen may be old: nothing counts until the server answers
      return ask({ t: 'ping' }, patience - 2000);
    }
    if (socket && (patient || Date.now() - startedAt < 2000)) return; // already on its way
    attempt = 0;
    release();
    connect();
  }
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);
  window.addEventListener('pageshow', wake);

  return {
    send,
    ask,
    start() { wanted = true; attempt = 0; if (!socket) connect(); },
    /** Closes the line for good, until the next start(). Messages already sent still go out. */
    stop() { wanted = false; clearTimeout(retryTimer); release(); },
    /** For someone who taps: an attempt under way is left alone, or an impatient finger would never get in on a slow line. */
    retryNow() { if (socket?.readyState !== CONNECTING) wake(); },
    /** The server asked for a break. */
    pause: (ms) => lost(ms),
  };
}
