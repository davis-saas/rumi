// Everything the game says, in English. lv.js says the same in Latvian: an object of the same shape, where the same names
// are texts and the same names are functions of the same facts. Which text is right at a moment is decided elsewhere, mostly
// in client/words.js. Here is only how it is said.
//
// The facts have the same names everywhere:
//   name          a player's name, which is never changed
//   who           the same, or null for the player who reads this: "You"
//   friend        the same, or null if nobody knows the name
//   names         a list of names. In `others` null stands for the player who reads this
//   tile, laid    a tile is { color: 'r' | 'b' | 'k' | 'o', num }, or { joker: true }. `laid` is a list of them
//   code          the four letters of a table
//   next          the number of the next game, or null if that one starts a new match
//   all others    are numbers, or true and false, or said beside them
//
// *Words between stars* are bold, and \n begins a new line.

const COLOR = { r: 'red', b: 'blue', k: 'black', o: 'orange' };

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const tiles = (n) => count(n, 'tile');
const someJokers = (n) => (n === 1 ? 'a joker' : `${n} jokers`);
/** "a joker and 2 tiles" for 3 tiles. The joker comes first: a long line loses its end on a small phone. */
const tilesWith = (n, jokers = 0) => {
  if (jokers === 0) return tiles(n);
  return n > jokers ? `${someJokers(jokers)} and ${tiles(n - jokers)}` : someJokers(jokers);
};
const points = (n) => count(n, 'point');
const oneOrMore = (n) => (n === 1 ? 'a tile' : tiles(n));

const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
const areAway = (names) => `${list(names)} ${names.length > 1 ? 'are' : 'is'} away`;

/** "Red 7", for labels. */
const label = ({ joker, color, num }) => (joker ? 'Joker' : `${COLOR[color][0].toUpperCase()}${COLOR[color].slice(1)} ${num}`);
/** "an orange 8", for sentences. */
const aTile = ({ joker, color, num }) => (joker ? 'a joker' : `${color === 'o' ? 'an' : 'a'} ${COLOR[color]} ${num}`);

const nextGame = (next) => (next === null ? 'the next game' : `game ${next}`);
const byPoints = (most) => (most ? '. Points broke the tie' : '');

export const en = {
  language: 'Language', // the word itself: the settings show it in both languages
  ownName: 'English', // what the language calls itself

  /** On more than one screen. */
  common: {
    you: 'You',
    someone: 'Someone', // for a name nobody knows
    away: 'Away',
    menu: 'Menu',
    close: 'Close',
    howToPlay: 'How to play',
    toStart: 'Go to the start',
    reload: 'Load the page again',
    leaveGame: 'Leave the game',
    leaveTable: 'Leave the table',
    table: (code) => `Table ${code}`,
    gameOf: (game, games) => `Game ${game} of ${games}`,
  },

  /** The title of the browser's tab. */
  tab: {
    table: (code) => `Rumi, table ${code}`,
    yourTurn: 'Your turn',
    gameOver: 'Game over',
  },

  /** Labels of tiles, for who listens. */
  tile: {
    name: (tile) => label(tile),
    fresh: (tile) => `${label(tile)}, new`, // just drawn
  },

  home: {
    headline: 'Rummy with friends,\nor alone against bots.',
    name: 'Your name at the table',
    nameFirst: 'Type your name first.',
    code: 'Got a code from a friend?',
    codeShort: 'A code has four letters.',
    codeLetters: 'Codes have no vowels, no Y and no digits.',
    sitDown: 'Sit down',
    finding: 'Finding the table', // the same button, while it works
    newTable: 'Start a new table',
    withBots: 'Play with bots',
    setting: 'Setting the table', // these two buttons, while they work
    backToTable: (code) => `Go back to table ${code}`,
    backToBots: 'Go back to the bots', // when there is a table to go back to as well
    backToGame: 'Go back to your game',
    openTables: 'Open games', // those that everyone may join
    openTable: ({ n, playing }) => `${n} of 6, ${playing ? 'game under way' : 'waiting for players'}`, // under the name of the host
    joinOpen: 'Join',
    moreTables: (n) => `Show ${n} more`,
    lookingForTables: 'Looking',
    noTables: 'None right now', // beside openTables, as are the two around it
    noList: 'Can’t load the list',
    runsHere: (phone) => `If you start a table, your ${phone ? 'phone' : 'computer'} runs it, so keep Rumi open while you play.`,
  },

  /** In the menu, in the lobbies and in the small sheet of the start page. */
  settings: {
    title: 'Settings',
    soundOn: 'Sound is on',
    soundOff: 'Sound is off',
    openTo: 'Who sees the game',
    openNote: 'It is on the start page', // under openTo, for everyone
    everyone: 'Everyone',
    withCode: 'Only with code',
    tablecloth: 'Tablecloth',
    cloths: { green: 'Green cloth', beet: 'Beet cloth', blue: 'Blue cloth', tan: 'Tan cloth' },
    bots: 'Bots',
    botCount: (n) => count(n, 'bot'),
    howWell: 'How well they play',
    botLevel: 'Bots', // in the menu, during a game
    levels: { easy: 'Easy', medium: 'Medium', hard: 'Hard' },
    time: 'Time per turn',
    timeNote: '60 s is official',
    timeShort: { 30: '30 s', 60: '60 s', 120: '2 min', 0: 'None' }, // on a small button
    timeLong: { 30: '30 seconds', 60: '60 seconds', 120: '2 minutes', 0: 'No time limit' },
    rounds: 'Rounds',
    roundCount: (n) => count(n, 'round'),
    roundsNote: (rounds, games) => `${count(rounds, 'round')}, ${count(games, 'game')}`,
    tilesFor: (n) => `Tiles for ${n} players`,
    tiles: (n, jokers) => `${n}, with ${jokers} jokers`, // beside tilesFor
    fixed: 'Can change after this game',
  },

  /** How friends get to a table. */
  invite: {
    title: 'Friends join here',
    howTo: (address) => `Nothing to install. Open *${address}* and type this code, or scan the QR code.`,
    onlyHere: 'This page only works on this computer. Friends need its address on your network, and this code.',
    send: 'Send invite',
    message: (code) => `Come and play. The table code is ${code}.`, // what the friend gets, with the link behind it
    qr: 'QR code',
    qrLabel: 'QR code that opens this table',
    copyInvite: 'Copy the invite link',
    copyLink: 'Copy link', // short, for half a line
    copyCode: 'Copy code',
    linkCopied: 'Link copied',
    codeCopied: 'Code copied',
    copyFailed: 'Copy didn’t work',
    failed: 'Didn’t work',
  },

  lobby: {
    yourTable: 'Your table',
    tableOf: (name) => `${name}’s table`,
    seats: (n) => `${n} of 6 seats`,
    seatsTaken: (n) => `${n} of 6 seats taken`,
    lateFriends: 'Anyone who arrives after the deal joins the next game.',
    code: 'Table code',
    joinFrom: 'Friends join from a phone or a computer',
    codeUntilClosed: 'The code stops working when the table closes.',
    codeUntilEmpty: 'The code stops working when everyone leaves.',
    youHost: 'You host this table. If you leave this page, the game waits until you are back.',
    screenOn: 'Keep your screen on: set a longer auto-lock (iPhone) or screen timeout (Android).',
    newVersion: 'Rumi has a new version, and a friend already uses it.', // before the button common.reload
    youAs: (name) => `You, as ${name}`,
    bot: 'Bot', // a mark on a cup
    host: 'Host', // a mark on a cup
    freeSeat: 'Free seat',
    withBots: 'Play with bots',
    toStart: 'Back to the start',
    youAndBots: (n) => `You and ${count(n, 'bot')}`,
    deck: (n, jokers) => `${n} tiles, with ${jokers} jokers`,
    botsPlayFair: 'They play by the same rules as you and can’t see your tiles.',
    deal: 'Deal the tiles',
    hostDeals: (name) => `${name} hosts this table and starts the game.`, // to the guests
    waiting: 'Waiting for a friend to sit down.',
    awayAlone: (names) => `${areAway(names)}. You need two people to deal.`,
    awayNoTiles: (names) => `${areAway(names)} and won’t get tiles.`,
    stopped: 'The game stopped without a score. The next deal starts a new match.',
    stoppedLeft: (name) => `${name} left, so the game stopped without a score. The next deal starts a new match.`,
    stoppedFreed: (who, name) => `${who ?? 'You'} freed ${name}’s seat, so the game stopped without a score. The next deal starts a new match.`,
  },

  /** During a game, all but the words above the rack. */
  play: {
    table: 'Table',
    menuTable: (code) => `Menu, table ${code}`,
    pile: (n) => `${n > 0 ? tiles(n) : 'No tiles'} left to draw`,
    pileShort: (n) => `${n > 0 ? tiles(n) : 'No tiles'} left`, // where there is little room
    tiles, // under a name
    awayTiles: (n) => `Away, ${n}`,
    nextGame: 'Next game', // under the name of someone who isn't in this one
    empty: 'Nothing on the table yet.',
    emptyMine: 'The table is empty. Your sets go here.',
    dropNew: 'Drop here for a new set',
    makeNew: 'Make a new set',
    more: 'Show more of the table',
    toTop: 'Back to the top of the table',
    /** The big button. */
    main: { draw: 'Draw a tile', pass: 'Pass', end: 'End turn' },
    undo: 'Undo',
    sort: 'Sort',
    putBack: 'Put all back',
    playNext: 'Play this on my turn',
    playNextShort: 'Play this next', // on a phone held sideways
    playingNext: 'Playing it next',
    /** The keys for these buttons, which show them on a computer. Letters from A to Z, all different, and not Z. */
    keys: { draw: 'D', pass: 'P', end: 'E', undo: 'U', sort: 'S', putBack: 'R' },
    tenSeconds: '10 seconds left',
    yourTiles: 'Your tiles',
    points, // on a ready set in the rack
    lay: (n) => `Play ${points(n)}`,
    layShort: (n) => `Play ${n}`, // on small tiles
    layLabel: (n) => `Lay down this set, ${points(n)}`,
    run: (laid) => `Run: ${laid.map(label).join(', ')}`,
    group: (laid) => `Group: ${laid.map(label).join(', ')}`,
    unfinished: (laid) => `Unfinished set: ${laid.map(label).join(', ')}`,
    fits: 'Your tiles fit here',
  },

  /** Under a set that isn't right yet. There is little room: the words make the set wider. */
  note: {
    freeJoker: 'Put it in a set',
    twoMore: 'Needs 2 more',
    oneMore: 'Needs one more',
    number: 'Needs a number',
    third: (num) => `Needs a third ${num}`,
    missing: (tile) => `Needs the ${COLOR[tile.color]} ${tile.num}`,
    twice: (tile) => `Two ${COLOR[tile.color]} ${tile.num}s`,
    tooMany: 'Too many tiles',
    after13: '1 can’t follow 13',
    noSet: 'Not a set yet',
  },

  /** Above the rack in my turn: a title and a line. */
  turn: {
    title: 'Your turn',
    tapSet: 'Now tap a set, or the cloth for a new set.',
    tapCloth: 'Now tap the cloth to make a new set.',
    jokerFree: 'The joker is free', // title
    jokerFreeLine: 'Put it wherever it fits.',
    jokersFree: (n) => `${n} jokers are free`, // title
    jokersFreeLine: 'Put them wherever they fit.',
    unfinished: (n) => (n === 1 ? 'One set isn’t finished' : `${n} sets aren’t finished`), // title
    finishOne: (note) => `${note}. Finish it or undo.`, // `note` is one of those above
    finishAll: 'Finish them or put all back.',
    pointsSoFar: (n) => `${points(n)} so far. A first move needs 30.`,
    allDown: 'All tiles down. End your turn and call “Rumi!”',
    played: (n) => `${tiles(n)} played. Keep going or end your turn.`,
    playedFirst: (n, worth) => `${tiles(n)} played, ${points(worth)}. Keep going or end your turn.`,
    drawingUndoes: 'Nothing played yet. Drawing undoes your moves.',
    passingUndoes: 'Nothing played yet. Passing undoes your moves.',
    lastPass: 'Everyone else has passed. If you pass too, the game ends.',
    firstOrDraw: 'Lay down 30 points without jokers, or draw.',
    firstOrPass: 'Lay down 30 points without jokers, or pass.',
    playOrDraw: 'Play a tile or draw one.',
    playOrPass: 'The pile is empty. Play a tile or pass.',
  },

  /** Above the rack while others play: a title and a line. */
  wait: {
    next: 'You’re next',
    nextAfter: (friend) => `You’re next after ${friend ?? 'them'}`,
    inTurns: (n) => `You play in ${n} turns`,
    armed: 'The marked sets go down when your turn starts.',
    arrangeFirst: 'Arrange your sets. You need 30, without jokers.',
    points: (n) => `${points(n)}. A first move needs 30.`,
    ready: (n) => `${count(n, 'set')} ready to play.`,
    arrange: 'Arrange your tiles while you wait.',
  },

  /** What somebody else is doing right now. */
  activity: {
    turn: (name) => `${name}’s turn`,
    away: (name) => `${name} is away. Waiting a moment.`,
    adding: (name, tile) => `${name} is adding ${aTile(tile)}`,
    laying: (name, n, jokers) => `${name} is laying down ${tilesWith(n, jokers)}`,
    takingBack: (name) => `${name} is taking tiles back`,
    moving: (name) => `${name} is moving tiles`,
  },

  /** When a game can't go on by itself. */
  stuck: {
    notMoving: (name) => `${name} isn’t moving. Tap the cup to free the seat.`,
    allAway: 'Everyone who was playing is away. You can free a seat after half a minute.',
    allAwayTap: 'Everyone who was playing is away. Tap one of them to free the seat.',
  },

  /** Short news on the table, one at a time. */
  news: {
    joined: (name) => `${name} sat down`,
    left: (name) => `${name} left the table`,
    freed: (who, name) => `${who ?? 'You'} freed ${name}’s seat`,
    /** `seconds` or `rounds` is undefined if only the other one was changed. */
    changed: ({ name, seconds, rounds }) => `${name} changed ${list([
      ...(seconds === undefined ? [] : [`the time per turn: ${en.settings.timeLong[seconds].toLowerCase()}`]),
      ...(rounds === undefined ? [] : [`the length of the match: ${count(rounds, 'round')}`]),
    ])}`,
    starts: (who, num) => (who === null
      ? `You drew the highest tile, ${num}, and start`
      : `${who} drew the highest tile, ${num}, and starts`),
    firstMove: (name) => `${name} made a first move`,
    played: (name, n, jokers) => `${name} played ${tilesWith(n, jokers)}`,
    drew: (name, n) => `${name} drew ${oneOrMore(n)}`,
    youDrew: (tile) => `You drew ${aTile(tile)}`,
    youDrewOne: 'You drew a tile',
    passed: (who) => `${who ?? 'You'} passed`,
    timeStay: 'Time ran out. Your tiles stay on the table.',
    timePlayed: (name, n, jokers) => `Time ran out. ${name} played ${tilesWith(n, jokers)}.`,
    timePassed: (who) => `Time ran out. ${who ?? 'You'} passed.`,
    timeBackPassed: 'Time ran out. The table is as it was. The pile is empty, so you passed.',
    timeBackDrew: (n) => `Time ran out. The table is as it was, and you drew ${tiles(n)}.`,
    timeDrew: (who, n) => `Time ran out. ${who ?? 'You'} drew ${oneOrMore(n)}.`,
    putDown: (name, laid) => `${name} put down ${list(laid.map(label))}`, // only for who listens
  },

  /** Why a tile can't go where the player tried to put it. */
  refused: {
    NOT_YOUR_TURN: 'Wait for your turn. You can arrange your tiles now.',
    FIRST_MOVE: 'Your first move uses only your own tiles. Make new sets.',
    FIRST_MOVE_JOKER: 'No jokers in your first move. You can use them from your next turn on.',
    TABLE_TILE: 'Tiles from the table stay on the table.',
  },

  /** What the table answers when something can't be. */
  errors: {
    NO_ROOM: (code) => `No table has the code ${code}. Check it with your friend.`,
    ROOM_FULL: 'That table is full. Six is the most. If a friend there is away, someone at the table can free that seat.',
    BAD_NAME: 'That name won’t work. Use 1 to 14 characters.',
    TOO_FAST: 'Too many tries. Wait a minute, then try again.',
    TOO_MANY_TABLES: 'Too many tables were started just now. Try again in ten minutes.',
    seatFreed: 'Your seat was freed. Sit down again to get a new one.',
    seatFreedAway: 'Your seat was freed while you were away. Sit down again to get a new one.',
    NEED_PLAYERS: 'You need two people at the table to deal.',
    HOST_ONLY: 'Only the host of this table can do that.',
    REMOVED: 'The host freed your seat, and you can’t come back to that table.',
    NOT_OPEN: 'That game isn’t open to everyone any more.',
    BAD_SET: 'One set on the table isn’t finished.',
    FIRST_MOVE_TOO_LOW: 'A first move needs 30 points.',
    FIRST_MOVE_TOUCHED_TABLE: 'Make your first move with your own tiles only.',
    FIRST_MOVE_JOKER: 'A first move can’t have jokers in it.',
    NO_TILES_PLAYED: 'Play at least one tile, or draw.',
    NO_LINE: 'Can’t reach the table right now. Check your connection and try again.',
    other: 'That didn’t work. Try again.',
  },

  /** The connection to the table. The host is the friend on whose device it is. */
  line: {
    offline: 'You are offline.',
    hostOffline: 'You are offline. Your friends can’t reach the table.',
    hostUnfound: 'Friends can’t find this table right now. Try another network.',
    unreachable: 'Can’t look for the table right now. Try another network.',
    unreachableTrying: 'Can’t look for the table right now. Try another network. This page keeps trying.',
    friendOutdated: (friend) => `${friend ?? 'Your friend'}’s page is out of date. Ask them to load it again.`,
    waitingForHost: (friend) => (friend ? `Waiting for ${friend}, who hosts this table.` : 'Waiting for the host of this table.'),
    hostGone: (friend) => `Still waiting for ${friend ?? 'the host'}, who may have closed the table.`,
    lost: 'Connection lost. Getting you back.',
    lostLong: 'Still no connection. This page keeps trying.',
    lostLongHome: 'Still no connection. The computer that runs the game may be off.',
    tryNow: 'Try now',
  },

  /** Pages with only a few words, while one gets to a table or away from it. */
  way: {
    moment: 'One moment.',

    backToGame: 'Back to your game',
    backToTable: (code) => `Back to table ${code}`,
    findingSeat: 'Finding your seat.',
    noTableYet: 'Can’t reach the table yet. Trying again.',
    seatWhenOnline: 'You are offline. You get your seat back when you have a connection.',
    seatKept: (friend) => `Waiting for ${friend ?? 'the host'} to open Rumi again. Your seat is kept.`,
    seatMaybe: (friend) => `Still waiting for ${friend ?? 'the host'}, who may have closed the table. If not, your seat is still there.`,

    findingTable: (code) => `Finding table ${code}`,
    noAnswer: (code) => `No answer from table ${code} yet`,
    fewSeconds: 'This can take a few seconds.',
    checkCode: 'Check the code, or ask your friend to open Rumi again. This page keeps trying.',
    pickAnother: 'The host may be gone. You can choose another game at the start. This page keeps trying.',
    goesOnOnline: 'You are offline. This page goes on when you have a connection.',

    leavingGame: 'Leaving the game',
    leavingTable: (code) => `Leaving table ${code}`,
    stayInGame: 'Stay in the game',
    stayAtTable: 'Stay at the table',
    leavingHostGone: (friend) => `${friend ?? 'The host'} isn’t here right now. Your seat is given up when the table is open again, so keep this page open. If you go to the start, you keep your seat.`,
    leavingNoLine: 'There is no connection right now. Your seat is given up when the connection is back, so keep this page open. If you go to the start, you keep your seat.',

    gameGone: 'Your game is gone',
    gameBroken: 'Something went wrong inside it. Its scores are gone too.',
    gameLost: 'It could not be opened any more. Its scores are gone too.',
    tableClosed: (code) => `Table ${code} is closed`,
    closedByHost: (name) => `${name} closed the table. Its scores are gone too.`,
    tableBroken: 'Something went wrong inside it. Its scores are gone too.',
    hostLeft: 'Its host left, or nobody came back to it for a while. Its scores are gone too.',
    everyoneLeft: 'Everyone left it for a while, or Rumi was restarted. Its scores are gone too.',
    another: 'Start or join another',

    otherTab: 'Open in another tab',
    gameElsewhere: 'You opened your game somewhere else, so this one is paused.',
    tableElsewhere: (code) => `You opened table ${code} somewhere else, so this one is paused.`,
    playHere: 'Play here instead',

    broken: 'Something went wrong here',
    brokenLine: 'Your seat and tiles are safe.',
  },

  /** When there is a newer Rumi than the page that is open. */
  version: {
    old: 'This page is out of date',
    oldLine: 'Your friend has a newer version of Rumi. Load the page again to play together.',
    loadAgain: 'Load it again',
    newNow: 'Rumi has a new version. Load the page again.',
    newLater: 'Rumi has a new version. Load the page again after this game.',
    load: 'Load it',
    ok: 'OK',
  },

  /** For somebody who came in the middle of a game. */
  watch: {
    live: 'Watching live',
    title: (name, next) => `You’re in, ${name}.\nYou play from ${next === null ? 'the\u00a0next game' : `game\u00a0${next}`}.`,
    line: (game) => `Game ${game} has already started. Watch the table until it ends. Everyone’s tiles stay hidden.`,
    moreTiles: ({ here, next, n, jokers }) => `With ${here} at the table, ${nextGame(next)} uses more tiles: ${n}, with ${jokers} jokers.`,
  },

  /** After a game. */
  over: {
    calls: (who) => (who === null ? 'You call “Rumi!”' : `${who} calls “Rumi!”`), // title: who got rid of all tiles
    winsOf: ({ who, game, games }) => `${who === null ? 'You win' : `${who} wins`} game ${game} of ${games}.`,
    wins: (who, game) => `${who === null ? 'You win' : `${who} wins`} game ${game}`, // title: when the pile ran out
    /** Why this player won. `last`: that was in the last game of the match, and these words are about all of it. */
    pileOut: ({ who, worth, last }) => `The pile ran out${last ? ' in the last one' : ''}, and ${who ?? 'you'} had the fewest points left: ${worth}.`,
    /** The same when `others` had as few points left. `fewer`: the winner had fewer tiles than they. If not, the turn order counted. */
    pileOutEqual: ({ who, others, worth, fewer, last }) => `The pile ran out${last ? ' in the last one' : ''}. `
      + `${list([who ?? 'You', ...others.map((name) => name ?? 'you')])} ${others.length > 1 ? 'each' : 'both'} had ${points(worth)} left, `
      + `but ${who ?? 'you'} ${fewer ? 'had fewer tiles' : 'came first in turn order'}.`,
    difference: 'Only the difference counts.',

    winsMatch: (who) => (who === null ? 'You win the match' : `${who} wins the match`), // title
    /** `most`: others won as many games, so the points decided. */
    wonGames: ({ who, won, games, most }) => `${who ?? 'You'} won ${won} of ${count(games, 'game')}${byPoints(most)}.`,
    calledAndWon: ({ who, won, games, most }) => `${who ?? 'You'} called “Rumi!” and won ${won} of ${count(games, 'game')}${byPoints(most)}.`,
    calledLast: (who) => `${who ?? 'You'} called “Rumi!” in the last one.`, // the last game. Comes after wonGames
    /** Several won. `mine`: the player who reads this too, and `names` are the others. */
    shareWin: (mine, names) => `${list([...(mine ? ['You'] : []), ...names])} share the win`, // title
    shareWinLine: ({ mine, won, games }) => `${mine ? 'You' : 'They'} each won ${won} of ${count(games, 'game')}, with equal points.`,

    /** Above the scores. The last three are over narrow columns. */
    afterAll: (games) => `After all ${games} games`,
    thisGame: 'This game',
    totalPoints: 'Total points',
    gamesWon: 'Games won',
    left: 'Left', // beside a name: is gone
    joinsNow: 'Joins now, starts at 0',
    satOut: 'Sat this game out',
    noTiles: 'No tiles',
    /** Under the scores: where the jokers were in the end. */
    jokers: ({ table, racks, pile }) => (table + racks === 0
      ? `${pile === 2 ? 'Both' : `All ${pile}`} jokers stayed in the pile`
      : `Jokers: ${[[table, 'on the table'], [racks, racks === 1 ? 'on a rack' : 'on racks'], [pile, 'in the pile']].filter(([n]) => n > 0).map(([n, where]) => `${n}\u00a0${where}`).join(', ')}`),
    tiles, // a button that shows them

    allLeft: (code) => `Everyone else has left. Friends can join with the code ${code}.`,
    waitingForOne: 'Waiting for a friend to come back.',
    waitingBack: (names) => `Waiting for ${list(names)} to come back.`,
    startsWithout: ({ time, next, names }) => `In ${time} ${nextGame(next)} starts without ${list(names)}.`, // time: "0:42"
    waitingFor: (names) => `Waiting for ${list(names)}`,
    readyAgain: (ready, here) => `Want to play again: ${ready} of ${here}`,
    readyNext: ({ next, ready, here }) => `Ready for ${nextGame(next)}: ${ready} of ${here}`,
    ready: 'I’m ready',
    playAgain: 'Play again',
    playNext: (next) => `Play ${nextGame(next)}`,
    startNow: 'Start now',
    leave: 'Leave',
  },

  /** Before the result of a match goes away. */
  again: {
    title: 'Start a new match?',
    line: 'This result goes away for everyone, and all games won and points start again at 0.',
    start: 'Start now',
    notYet: 'Not yet',
  },

  leave: {
    gameTitle: 'Leave the game?',
    tableTitle: 'Leave the table?',
    game: 'If you leave, the game ends and its scores are gone. To take a break, close the page: the game waits until you are back.',
    lastOne: 'You are the last one here, so the table closes and its code stops working.',
    host: 'You host this table. If you leave, it closes for everyone. To take a break, close the page: the game waits until you are back.',
    playing: 'Your tiles go back in the pile and your score is gone. To take a break, close the page: your seat is kept, but you draw a tile each time you miss a turn.',
    playingTwo: 'Your tiles go back in the pile and your score is gone. A game needs two, so it stops without a score, and the next match starts at 0. To take a break, close the page: your seat is kept, but you draw a tile each time you miss a turn.',
    notPlaying: 'You give up your seat and your score. You can sit down again with the code, starting at 0.',
    stay: 'Stay',
  },

  /** About a friend who is away or doesn't move: how things are, then what freeing the seat does. */
  away: {
    here: (name) => `${name} is at the table`, // title
    notMoving: (name) => `${name} isn’t moving`, // title
    away: (name) => `${name} is away`, // title
    hosts: (name) => `The table is on ${name}’s device, so the game waits until they are back.`,
    nowHere: 'You host this table, so you can free their seat.',
    nowNotMoving: 'It is their turn, but nothing has come from them for 3 minutes.',
    nowPlaying: (n) => `Their seat and ${tiles(n)} are kept, and their turns are short.`,
    nowKept: 'Their seat is kept so they can come back.',
    thenStops: 'A game needs two: if you free the seat, it stops without a score, and the next match starts at 0 for everyone.',
    thenPlaying: 'If you free the seat, their tiles go back in the pile, and their games won and points are gone.',
    thenLobby: 'If you free it, someone else can sit there.',
    thenBetween: 'If you free it, someone else can sit there, and their games won and points are gone.',
    thenBarred: (name) => `After that ${name} can’t come back to this table.`, // for somebody who is here
    keep: 'Keep their seat',
    free: 'Free the seat',
    onlyPlayers: 'Only someone who plays in this game can free the seat now.',
    afterHalfMinute: 'You can free the seat when they have been away for half a minute.',
  },

  /** Over an open sheet, when the game goes on under it. */
  meanwhile: {
    turn: 'Your turn',
    turnTime: (time) => `Your turn, ${time}`, // time: "0:42"
    started: 'The game has started',
    over: 'The game is over',
  },

  /**
   * How to play, in five cards: a title (six words at most), a line (40 letters at most), and what the picture shows, for who
   * can't see it. The big buttons in the pictures are those of `play.main`.
   */
  guide: {
    cards: {
      goal: {
        title: 'Get rid of all your tiles',
        line: 'The first empty rack wins.',
        says: 'Your last three tiles go from your rack to the table, and you win.',
      },
      sets: {
        title: 'Make sets of three or more',
        line: 'Longer sets are fine too.',
        says: 'Red 7, blue 7 and black 7 are the same number in different colours, and blue 4, 5 and 6 are numbers in a row in one colour.',
      },
      turn: {
        title: 'Your turn: play or draw',
        line: 'Drag tiles up, then End turn. Or draw.',
        says: 'A finger drags your black 12 from the rack to your black 10 and 11 on the table, and then presses End turn. Or it presses Draw a tile, and a new tile comes to your rack.',
      },
      first: {
        title: 'First move: 30 or more',
        line: 'From your own rack, without jokers.',
        says: 'Red 10, blue 10 and black 10 go from your rack to the table: 10 plus 10 plus 10 is 30.',
      },
      table: {
        title: 'Later: add and move tiles',
        line: 'A joker can be any tile.',
        says: 'Your blue 4 joins a joker, which is the 5, and blue 6. And blue 7 leaves that set for a new one with your red 7 and black 7.',
      },
    },
    /** Words in the pictures. */
    sameNumber: 'Same number, different colours',
    inARow: 'Numbers in a row, one colour',
    or: 'or',
    jokerIs5: 'joker = 5',

    spoken: ({ card, cards, title, says, line }) => `Card ${card} of ${cards}. ${title}. ${says} ${line}`,
    allTheRules: 'All the rules',
    back: 'Back',
    next: 'Next',
    gotIt: 'Got it',
  },

  /** docs/RULES.md for players. The examples say which tiles the picture beside them shows. */
  rules: {
    title: 'All the rules',
    goal: 'Be the first to empty your rack. You do that by laying tiles on the table in sets.',

    screen: 'On this screen',
    screenMove: 'To move a tile, drag it. Or tap it, and then tap where it goes.',
    screenReady: 'A gold line around tiles on your rack marks a set that is ready to play.',
    screenMarks: 'Tiles that the others have played since your last turn are in the colour of their cup. A dashed line shows a tile that was on the table before and was only moved.',
    screenFriends: 'Your friends see a tile as soon as it lies on the table.',

    sets: 'Sets',
    group: 'A *group* is one number in three or four different colours.',
    groupExample: 'Red 7, blue 7, black 7',
    run: 'A *run* is three or more numbers in a row, all in one colour. 1 is always the lowest, so it can’t follow 13.',
    runExample: 'Blue 4, 5, 6, 7',

    deal: 'The deal',
    dealDraw: 'Everyone draws a tile, and the highest number starts. Those tiles go back, and everyone gets 14. The rest are the pile.',
    dealTiles: 'Up to four people play with 106 tiles, and 2 of those are jokers. Five or six play with 160, and 4 are jokers.',

    first: 'Your first move',
    firstLine: 'Lay down new sets worth 30 points or more in total, all from your own rack and without jokers. A tile is worth its number. You can’t touch the rest of the table yet.',

    turn: 'Every turn',
    turnPlay: 'Play at least one tile, or draw one from the pile. You may draw even when you could play.',
    turnDraw: 'Drawing ends your turn, so a new tile has to wait until your next one.',

    table: 'Moving the table around',
    tableMove: 'After your first move you can add to any set, split it, or take it apart to build others. Red 4 to 8 and one more red 6 make two runs:',
    tableExample: 'Red 4, 5, 6 and red 6, 7, 8',
    tableWhole: 'When you end your turn, every set has to be whole and no tile left over. Tiles from the table never go to your rack.',

    jokers: 'Jokers',
    jokerIs: 'A joker can be any tile. This one is the orange 10:',
    jokerExample: 'Orange 9, joker, orange 11',
    jokerFree: 'After your first move a joker can go into any set, old or new. That goes for the jokers on the table too: take one and use it somewhere else, as any tile you like.',
    jokerLeaves: 'The set it leaves has to hold without it, for example because you put the real tile in its place. A joker from the table can’t go to your rack, and as always you also play a tile from your rack.',

    clock: 'The clock',
    clockLasts: 'A turn lasts one minute, unless your table chose another time. When it runs out:',
    clockNothing: 'You played nothing: you draw a tile.',
    clockComplete: 'Your move is complete: it counts.',
    clockUnfinished: 'Your move isn’t finished or allowed yet, for example a set is unfinished or a first move is under 30: everything goes back and you draw 3.',
    clockBots: 'If you close the page, the game waits until you are back.',
    clockAway: 'If you close the page or lose the connection, your turns last 20 seconds at most, even without a time limit.',
    clockAwayHost: 'If the host does, the game waits.', // after clockAway

    end: 'The end of a game',
    endLine: 'Whoever empties their rack first calls “Rumi!” and wins. If the pile runs out, play goes on until everyone has passed in a row. Then the rack with the fewest points wins. If two are equal, the one with fewer tiles wins. If that is equal too, whoever comes first in turn order wins.',

    points: 'Points',
    pointsLose: 'Everyone else loses the numbers left on their rack, and 30 for a joker. The winner gets all those points.',
    pointsPile: 'If nobody emptied their rack, you lose only what you hold above the winner.',

    match: 'Winning the match',
    matchRound: 'A round is one game for each player: with four of you, four games. Your table chooses 1, 2 or 3 rounds.',
    matchWin: 'Whoever wins the most games wins the match. Points only break a tie, and if those are equal too, the win is shared.',
    matchLate: 'A friend who arrives late joins from the next game with no points.', // after matchWin

    licences: 'Licences of the software in this page',
  },

  /**
   * What bots are called: food, or one could be called like a friend. All begin with another letter, for the cups, and are
   * short, for the scores on a phone. One more than can sit, in case the player has one of these names.
   */
  botNames: ['Biscuit', 'Pickle', 'Waffle', 'Nacho', 'Muffin', 'Dumpling'],
};
