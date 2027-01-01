// Everything the game says, in Latvian: an object of the same shape as in en.js, which explains the facts that the functions
// get.
//
// One word for one thing, everywhere:
//   tile      kauliņš                       pile           kaudzīte
//   joker     džokers                       draw           ņemt, paņemt
//   set       komplekts                     play, lay      likt, izlikt; add: pielikt, move: pārlikt
//   group     grupa                         pass           izlaist gājienu
//   run       virkne                        whose turn     kārta (Tava kārta), but: Tagad iet Mina
//   rack      statīvs (uz statīva)          turn, move     gājiens; first move: pirmais gājiens
//   table     galds (uz galda, pie galda)   undo           atcelt
//   points    punkti                        to host        rīkot spēli; nobody known: spēles rīkotājs
//   game      spēle (2. spēle no 4)         seat           vieta
//   round     raunds                        code, invite   kods, ielūgums
//   match     mačs                          bot            bots; levels: viegls, vidējs, grūts
//   away      prom                          leave          pamest (galdu, spēli), alone: iziet
//   tap       pieskarties, spiest           settings       iestatījumi
//
// The player is "tu". A name stays as it is and nothing shows whether it is a man or a woman: "Mina aizgāja", "Tagad iet
// Mina", never "Minas gājiens" or "aizgājusi". So sentences are built around the name in the nominative.

/** 1, 21, 31 go with the singular, but not 11. */
const one = (n) => n % 10 === 1 && n % 100 !== 11;
/** `forms`: for 1, for more, and for none. */
const count = (n, forms) => `${n} ${n === 0 ? forms[2] : one(n) ? forms[0] : forms[1]}`;

// Who does something: "3 kauliņi"
const tiles = (n) => count(n, ['kauliņš', 'kauliņi', 'kauliņu']);
const points = (n) => count(n, ['punkts', 'punkti', 'punktu']);
const withJokers = (n) => `to vidū ${count(n, ['džokers', 'džokeri', 'džokeru']).replace(' ', '\u00a0')}`;
const countBots = (n) => count(n, ['bots', 'boti', 'botu']);
const countRounds = (n) => count(n, ['raunds', 'raundi', 'raundu']);
// To what it is done: "izlika 3 kauliņus"
const theTiles = (n) => count(n, ['kauliņu', 'kauliņus', 'kauliņu']);
const theJokers = (n) => (n === 1 ? 'džokeru' : `${n} džokerus`);
/** "džokeru un 2 kauliņus" for 3 tiles. The joker comes first: a long line loses its end on a small phone. */
const tilesWith = (n, jokers = 0) => {
  if (jokers === 0) return theTiles(n);
  return n > jokers ? `${theJokers(jokers)} un ${theTiles(n - jokers)}` : theJokers(jokers);
};
const oneOrMore = (n) => (n === 1 ? 'kauliņu' : theTiles(n));

const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} un ${names.at(-1)}`);

const COLOR = { r: 'sarkan', b: 'zil', k: 'meln', o: 'oranž' }; // and an ending
/** "Sarkans 7", for labels. */
const label = ({ joker, color, num }) => (joker ? 'Džokers' : `${COLOR[color][0].toUpperCase()}${COLOR[color].slice(1)}s ${num}`);
/** "sarkanu 7", for sentences. */
const aTile = ({ joker, color, num }) => (joker ? 'džokeru' : `${COLOR[color]}u ${num}`);

// "3. spēle" in the four forms that sentences need
const game = (next) => (next === null ? 'nākamā spēle' : `${next}.\u00a0spēle`);
const toGame = (next) => (next === null ? 'nākamajai spēlei' : `${next}.\u00a0spēlei`);
const theGame = (next) => (next === null ? 'nākamo spēli' : `${next}.\u00a0spēli`);
const inGame = (next) => (next === null ? 'nākamajā spēlē' : `${next}.\u00a0spēlē`);

const pileOut = (last) => (last ? 'Pēdējā spēlē kaudzīte beidzās' : 'Kaudzīte beidzās');
/** "uzvarēja 3 spēlēs no 4" */
const wonOf = (who, n, games) => `${who === null ? 'uzvarēji' : 'uzvarēja'} ${n} ${one(n) ? 'spēlē' : 'spēlēs'} no ${games}`;
const byPoints = (most) => (most ? '. Uzvaru izšķīra punkti' : '');

export const lv = {
  language: 'Valoda',
  ownName: 'Latviešu',

  /** On more than one screen. */
  common: {
    you: 'Tu',
    someone: 'Kāds', // for a name nobody knows
    away: 'Prom',
    menu: 'Izvēlne',
    close: 'Aizvērt',
    howToPlay: 'Kā spēlēt',
    toStart: 'Uz sākumu',
    reload: 'Ielādēt lapu vēlreiz',
    leaveGame: 'Pamest spēli',
    leaveTable: 'Pamest galdu',
    table: (code) => `Galds ${code}`,
    gameOf: (game, games) => `${game}.\u00a0spēle no ${games}`,
  },

  /** The title of the browser's tab. */
  tab: {
    table: (code) => `Rumi, galds ${code}`,
    yourTurn: 'Tava kārta',
    gameOver: 'Spēle beigusies',
  },

  /** Labels of tiles, for who listens. */
  tile: {
    name: (tile) => label(tile),
    fresh: (tile) => `${label(tile)}, jauns`, // just drawn
  },

  home: {
    headline: 'Spēlē ar draugiem\nvai ar botiem.',
    name: 'Tavs vārds pie galda',
    nameFirst: 'Vispirms ieraksti savu vārdu.',
    code: 'Ir kods no drauga?',
    codeShort: 'Kodā ir četri burti.',
    codeLetters: 'Kodā nav ne patskaņu, ne Y, ne ciparu.',
    sitDown: 'Sēsties pie galda',
    finding: 'Meklējam galdu', // the same button, while it works
    newTable: 'Jauns galds',
    withBots: 'Spēlēt ar botiem',
    setting: 'Klājam galdu', // these two buttons, while they work
    backToTable: (code) => `Atpakaļ pie galda ${code}`,
    backToBots: 'Atpakaļ pie botiem', // when there is a table to go back to as well
    backToGame: 'Turpināt spēli',
    openTables: 'Atvērtās spēles', // those that everyone may join
    openTable: ({ n, playing }) => `${n} no 6, ${playing ? 'spēle jau notiek' : 'gaida spēlētājus'}`, // under the name of the host
    joinOpen: 'Pievienoties',
    moreTables: (n) => `Rādīt vēl ${n}`,
    lookingForTables: 'Meklējam',
    noTables: 'Pagaidām nav', // beside openTables, as are the two around it
    noList: 'Sarakstu nevar ielādēt',
    runsHere: (phone) => `Jauns galds darbosies tavā ${phone ? 'telefonā' : 'datorā'}, tāpēc spēles laikā neaizver Rumi.`,
  },

  /** In the menu, in the lobbies and in the small sheet of the start page. */
  settings: {
    title: 'Iestatījumi',
    soundOn: 'Skaņa ieslēgta',
    soundOff: 'Skaņa izslēgta',
    openTo: 'Kas redz spēli',
    openNote: 'Tā ir sākumlapas sarakstā', // under openTo, for everyone
    everyone: 'Visi',
    withCode: 'Tikai ar kodu',
    tablecloth: 'Galdauts',
    cloths: { green: 'Zaļš galdauts', beet: 'Biešu krāsas galdauts', blue: 'Zils galdauts', tan: 'Brūns galdauts' },
    bots: 'Boti',
    botCount: (n) => countBots(n),
    howWell: 'Botu līmenis',
    botLevel: 'Botu līmenis', // in the menu, during a game
    levels: { easy: 'Viegls', medium: 'Vidējs', hard: 'Grūts' },
    time: 'Laiks gājienam',
    timeNote: 'Oficiāli 60 s',
    timeShort: { 30: '30 s', 60: '60 s', 120: '2 min', 0: 'Nav' }, // on a small button
    timeLong: { 30: '30 sekundes', 60: '60 sekundes', 120: '2 minūtes', 0: 'Bez ierobežojuma' },
    rounds: 'Raundi',
    roundCount: (n) => countRounds(n),
    roundsNote: (rounds, games) => `${countRounds(rounds)}, ${count(games, ['spēle', 'spēles', 'spēļu'])}`,
    tilesFor: (n) => `Kauliņi ${n} ${one(n) ? 'spēlētājam' : 'spēlētājiem'}`,
    tiles: (n, jokers) => `${n}, ${withJokers(jokers)}`, // beside tilesFor
    fixed: 'Varēs mainīt pēc šīs spēles',
  },

  /** How friends get to a table. */
  invite: {
    title: 'Uzaicini draugus',
    howTo: (address) => `Nekas nav jāinstalē. Atver *${address}* un ieraksti šo kodu vai noskenē QR kodu.`,
    onlyHere: 'Šī lapa darbojas tikai šajā datorā. Draugiem vajag tās adresi tavā tīklā un šo kodu.',
    send: 'Sūtīt ielūgumu',
    message: (code) => `Nāc uzspēlēt! Galda kods ir ${code}.`, // what the friend gets, with the link behind it
    qr: 'QR kods',
    qrLabel: 'QR kods, kas atver šo galdu',
    copyInvite: 'Kopēt ielūguma saiti',
    copyLink: 'Kopēt saiti', // short, for half a line
    copyCode: 'Kopēt kodu',
    linkCopied: 'Saite nokopēta',
    codeCopied: 'Kods nokopēts',
    copyFailed: 'Neizdevās nokopēt',
    failed: 'Neizdevās',
  },

  lobby: {
    yourTable: 'Tavs galds',
    tableOf: (name) => `Rīko ${name}`,
    seats: (n) => `${n} no 6 vietām`,
    seatsTaken: (n) => `${n === 1 ? 'Aizņemta' : 'Aizņemtas'} ${n} no 6 vietām`,
    lateFriends: 'Kas atnāks pēc dalīšanas, pievienosies nākamajā spēlē.',
    code: 'Galda kods',
    joinFrom: 'Draugi var pievienoties no telefona vai datora',
    codeUntilClosed: 'Kods der, kamēr galds ir atvērts.',
    codeUntilEmpty: 'Kods der, kamēr pie galda kāds ir.',
    youHost: 'Šo spēli rīko tu. Ja aiziesi no šīs lapas, spēle tevi pagaidīs.',
    screenOn: 'Lai ekrāns neizdzistu, telefona iestatījumos izvēlies ilgāku laiku: „Auto-Lock” (iPhone) vai „Ekrāna noildze” (Android).',
    newVersion: 'Ir jauna Rumi versija, un kāds draugs to jau lieto.', // before the button common.reload
    youAs: (name) => `Tu (${name})`,
    bot: 'Bots', // a mark on a cup
    host: 'Rīko', // a mark on a cup
    freeSeat: 'Brīva vieta',
    withBots: 'Spēle ar botiem',
    toStart: 'Uz sākumu',
    youAndBots: (n) => `Tu un ${countBots(n)}`,
    deck: (n, jokers) => `${tiles(n)}, ${withJokers(jokers)}`,
    botsPlayFair: 'Boti spēlē pēc tiem pašiem noteikumiem un neredz tavus kauliņus.',
    deal: 'Dalīt kauliņus',
    hostDeals: (name) => `Spēli rīko un sāks ${name}.`, // to the guests
    waiting: 'Gaidām, kad pie galda apsēdīsies draugs.',
    awayAlone: (names) => `${list(names)} ir prom. Lai dalītu, vajag vismaz divus spēlētājus.`,
    awayNoTiles: (names) => `${list(names)} ir prom un kauliņus nesaņems.`,
    stopped: 'Spēle beidzās bez rezultāta. Ar nākamo spēli sāksies jauns mačs.',
    stoppedLeft: (name) => `${name} aizgāja, tāpēc spēle beidzās bez rezultāta. Ar nākamo spēli sāksies jauns mačs.`,
    stoppedFreed: (who, name) => `${lv.news.freed(who, name)}, tāpēc spēle beidzās bez rezultāta. Ar nākamo spēli sāksies jauns mačs.`,
  },

  /** During a game, all but the words above the rack. */
  play: {
    table: 'Galds',
    menuTable: (code) => `Izvēlne, galds ${code}`,
    pile: (n) => (n > 0 ? `Kaudzītē ${tiles(n)}` : 'Kaudzīte tukša'),
    pileShort: (n) => (n > 0 ? `Kaudzītē ${n}` : 'Kaudzīte tukša'), // where there is little room
    tiles, // under a name
    awayTiles: (n) => `Prom, ${n}`,
    nextGame: 'Vēl gaida', // under the name of someone who isn't in this one
    empty: 'Uz galda vēl nekā nav.',
    emptyMine: 'Galds ir tukšs. Komplektus liec te.',
    dropNew: 'Liec te jaunu komplektu',
    makeNew: 'Jauns komplekts',
    more: 'Parādīt pārējo galdu',
    toTop: 'Atpakaļ uz galda augšu',
    /** The big button. */
    main: { draw: 'Ņemt kauliņu', pass: 'Izlaist gājienu', end: 'Beigt gājienu' },
    undo: 'Atcelt',
    sort: 'Kārtot',
    putBack: 'Visu atcelt',
    playNext: 'Izlikt manā kārtā',
    playNextShort: 'Izlikt manā kārtā', // on a phone held sideways
    playingNext: 'Gaida kārtu',
    /** The keys for these buttons, which show them on a computer. Letters from A to Z, all different, and not Z. */
    keys: { draw: 'N', pass: 'I', end: 'B', undo: 'A', sort: 'K', putBack: 'V' },
    tenSeconds: 'Atlikušas 10 sekundes',
    yourTiles: 'Tavi kauliņi',
    points, // on a ready set in the rack
    lay: (n) => `Likt ${count(n, ['punktu', 'punktus', 'punktu'])}`,
    layShort: (n) => `Likt ${n}`, // on small tiles
    layLabel: (n) => `Izlikt šo komplektu, ${points(n)}`,
    run: (laid) => `Virkne: ${laid.map(label).join(', ')}`,
    group: (laid) => `Grupa: ${laid.map(label).join(', ')}`,
    unfinished: (laid) => `Nepabeigts komplekts: ${laid.map(label).join(', ')}`,
    fits: 'Tavi kauliņi te der',
  },

  /** Under a set that isn't right yet. There is little room: the words make the set wider. */
  note: {
    freeJoker: 'Liec komplektā',
    twoMore: 'Vajag vēl 2',
    oneMore: 'Vajag vēl vienu',
    number: 'Vajag skaitli',
    third: (num) => `Vajag trešo ${num}`,
    missing: (tile) => `Vajag ${COLOR[tile.color]}o ${tile.num}`,
    twice: (tile) => `Divi ${COLOR[tile.color]}i ${tile.num}`,
    tooMany: 'Par daudz kauliņu',
    after13: 'Pēc 13 neliek 1',
    noSet: 'Vēl nav komplekts',
  },

  /** Above the rack in my turn: a title and a line. */
  turn: {
    title: 'Tava kārta',
    tapSet: 'Pieskaries komplektam vai galdautam.',
    tapCloth: 'Pieskaries galdautam un sāc jaunu komplektu.',
    jokerFree: 'Džokers ir brīvs', // title
    jokerFreeLine: 'Liec to, kur vien tas der.',
    jokersFree: (n) => `${n} džokeri ir brīvi`, // title
    jokersFreeLine: 'Liec tos, kur vien tie der.',
    unfinished: (n) => (n === 1 ? 'Nepabeigts komplekts' : count(n, ['nepabeigts komplekts', 'nepabeigti komplekti', 'nepabeigtu komplektu'])), // title
    finishOne: (note) => `${note}. Pabeidz vai atcel.`, // `note` is one of those above
    finishAll: 'Pabeidz tos vai visu atcel.',
    pointsSoFar: (n) => `Pagaidām ${points(n)}. Pirmajam gājienam vajag 30.`,
    allDown: 'Viss izlikts! Beidz gājienu un sauc „Rumi!”',
    played: (n) => `${tiles(n)} ${one(n) ? 'izlikts' : 'izlikti'}. Turpini vai beidz gājienu.`,
    playedFirst: (n, worth) => `${tiles(n)}, ${points(worth)}. Turpini vai beidz gājienu.`,
    drawingUndoes: 'Ja ņemsi kauliņu, galds atkal būs kā iepriekš.',
    passingUndoes: 'Ja izlaidīsi gājienu, galds atkal būs kā iepriekš.',
    lastPass: 'Ja arī tu izlaidīsi gājienu, spēle beigsies.',
    firstOrDraw: 'Izliec 30 punktus bez džokera vai ņem kauliņu.',
    firstOrPass: 'Izliec 30 punktus bez džokera vai izlaid gājienu.',
    playOrDraw: 'Izliec kauliņu vai paņem jaunu.',
    playOrPass: 'Kaudzīte tukša. Liec kauliņu vai izlaid gājienu.',
  },

  /** Above the rack while others play: a title and a line. */
  wait: {
    next: 'Tūlīt tava kārta',
    nextAfter: (friend) => `Vēl ${friend ?? 'viens gājiens'}, tad tu`,
    inTurns: (n) => `Vēl ${count(n - 1, ['gājiens', 'gājieni', 'gājienu'])}, tad tu`, // after the present one, as in nextAfter
    armed: 'Iezīmētie komplekti tiks izlikti tavā kārtā.',
    arrangeFirst: 'Kārto komplektus. Vajag 30 punktus bez džokera.',
    points: (n) => `${points(n)}. Pirmajam gājienam vajag 30.`,
    ready: (n) => `Tavā kārtā varēsi izlikt ${count(n, ['komplektu', 'komplektus', 'komplektu'])}.`,
    arrange: 'Kamēr gaidi, sakārto kauliņus.',
  },

  /** What somebody else is doing right now. */
  activity: {
    turn: (name) => `Tagad iet ${name}`,
    away: (name) => `${name} ir prom. Mirklīti pagaidīsim.`,
    adding: (name, tile) => `${name} pieliek ${aTile(tile)}`,
    laying: (name, n, jokers) => `${name} izliek ${tilesWith(n, jokers)}`,
    takingBack: (name) => `${name} ņem kauliņus atpakaļ`,
    moving: (name) => `${name} pārliek kauliņus`,
  },

  /** When a game can't go on by itself. */
  stuck: {
    notMoving: (name) => `${name} kavējas. Spied uz krūzītes un atbrīvo vietu.`,
    allAway: 'Visi, kas spēlēja, ir prom. Pēc pusminūtes varēsi atbrīvot vietu.',
    allAwayTap: 'Visi, kas spēlēja, ir prom. Spied uz kādas krūzītes un atbrīvo vietu.',
  },

  /** Short news on the table, one at a time. */
  news: {
    joined: (name) => `${name} apsēdās pie galda`,
    left: (name) => `${name} aizgāja no galda`,
    freed: (who, name) => `${who === null ? 'Tu atbrīvoji' : `${who} atbrīvoja`} vietu, kur sēdēja ${name}`,
    /** `seconds` or `rounds` is undefined if only the other one was changed. */
    changed: ({ name, seconds, rounds }) => `${name} mainīja ${list([
      ...(seconds === undefined ? [] : [`laiku gājienam (${lv.settings.timeLong[seconds].toLowerCase()})`]),
      ...(rounds === undefined ? [] : [`mača garumu (${countRounds(rounds)})`]),
    ])}`,
    starts: (who, num) => (who === null
      ? `Tu paņēmi lielāko kauliņu, ${num}, un sāc`
      : `${who} paņēma lielāko kauliņu, ${num}, un sāk`),
    firstMove: (name) => `${name} izdarīja pirmo gājienu`,
    played: (name, n, jokers) => `${name} izlika ${tilesWith(n, jokers)}`,
    drew: (name, n) => `${name} paņēma ${oneOrMore(n)}`,
    youDrew: (tile) => `Tu paņēmi ${aTile(tile)}`,
    youDrewOne: 'Tu paņēmi kauliņu',
    passed: (who) => (who === null ? 'Tu izlaidi gājienu' : `${who} izlaida gājienu`),
    timeStay: 'Laiks beidzās. Tavi kauliņi paliek uz galda.',
    timePlayed: (name, n, jokers) => `Laiks beidzās. ${name} izlika ${tilesWith(n, jokers)}.`,
    timePassed: (who) => `Laiks beidzās. ${lv.news.passed(who)}.`,
    timeBackPassed: 'Laiks beidzās. Galds ir kā iepriekš. Kaudzīte ir tukša, tāpēc gājiens izlaists.',
    timeBackDrew: (n) => `Laiks beidzās. Galds ir kā iepriekš, un tu paņēmi ${theTiles(n)}.`,
    timeDrew: (who, n) => `Laiks beidzās. ${who === null ? 'Tu paņēmi' : `${who} paņēma`} ${oneOrMore(n)}.`,
    putDown: (name, laid) => `${name} izlika: ${list(laid.map(label))}`, // only for who listens
  },

  /** Why a tile can't go where the player tried to put it. */
  refused: {
    NOT_YOUR_TURN: 'Pagaidi savu kārtu. Tikmēr vari sakārtot kauliņus.',
    FIRST_MOVE: 'Pirmajā gājienā liec tikai savus kauliņus. Veido jaunus komplektus.',
    FIRST_MOVE_JOKER: 'Pirmajā gājienā džokeru likt nevar. To varēsi likt nākamajā gājienā.',
    TABLE_TILE: 'Kauliņi, kas jau ir uz galda, tur arī paliek.',
  },

  /** What the table answers when something can't be. */
  errors: {
    NO_ROOM: (code) => `Galda ar kodu ${code} nav. Pārjautā draugam.`,
    ROOM_FULL: 'Pie šī galda visas sešas vietas ir aizņemtas. Ja kāds ir prom, pārējie var atbrīvot vietu.',
    BAD_NAME: 'Šāds vārds neder. Tajā var būt no 1 līdz 14 rakstzīmēm.',
    TOO_FAST: 'Pārāk daudz mēģinājumu. Pagaidi minūti un mēģini vēlreiz.',
    TOO_MANY_TABLES: 'Nupat ir izveidots pārāk daudz galdu. Mēģini vēlreiz pēc desmit minūtēm.',
    seatFreed: 'Tava vieta ir atbrīvota. Sēdies pie galda vēlreiz, un dabūsi jaunu.',
    seatFreedAway: 'Kamēr tevis nebija, tava vieta tika atbrīvota. Sēdies pie galda vēlreiz, un dabūsi jaunu.',
    NEED_PLAYERS: 'Lai dalītu, pie galda vajag vismaz divus spēlētājus.',
    HOST_ONLY: 'To var darīt tikai spēles rīkotājs.',
    REMOVED: 'Spēles rīkotājs atbrīvoja tavu vietu, un pie šī galda vairs nevar atgriezties.',
    NOT_OPEN: 'Šī spēle vairs nav atvērta visiem.',
    BAD_SET: 'Viens komplekts uz galda nav pabeigts.',
    FIRST_MOVE_TOO_LOW: 'Pirmajam gājienam vajag vismaz 30 punktus.',
    FIRST_MOVE_TOUCHED_TABLE: 'Pirmajā gājienā liec tikai savus kauliņus.',
    FIRST_MOVE_JOKER: 'Pirmajā gājienā džokeru likt nevar.',
    NO_TILES_PLAYED: 'Izliec vismaz vienu kauliņu vai paņem jaunu.',
    NO_LINE: 'Ar galdu tagad nav savienojuma. Pārbaudi internetu un mēģini vēlreiz.',
    other: 'Tas neizdevās. Mēģini vēlreiz.',
  },

  /** The connection to the table. The host is the friend on whose device it is. */
  line: {
    offline: 'Tev nav interneta.',
    hostOffline: 'Tev nav interneta. Draugi netiek pie galda.',
    hostUnfound: 'Draugi tagad nevar atrast šo galdu. Pamēģini citu tīklu.',
    unreachable: 'Galdu tagad neizdodas sameklēt. Pamēģini citu tīklu.',
    unreachableTrying: 'Galdu tagad neizdodas sameklēt. Pamēģini citu tīklu. Lapa turpina mēģināt.',
    friendOutdated: (friend) => `${friend ?? 'Draugs'} lieto vecu Rumi versiju. Palūdz ielādēt lapu vēlreiz.`,
    waitingForHost: (friend) => (friend ? `Gaidām, kad atgriezīsies ${friend}, kas rīko šo spēli.` : 'Gaidām spēles rīkotāju.'),
    hostGone: (friend) => `${friend ?? 'Spēles rīkotājs'} vēl nav klāt. Varbūt galds ir slēgts.`,
    lost: 'Savienojums pazuda. Atjaunojam.',
    lostLong: 'Savienojuma joprojām nav. Lapa turpina mēģināt.',
    lostLongHome: 'Savienojuma joprojām nav. Varbūt dators, kurā darbojas spēle, ir izslēgts.',
    tryNow: 'Mēģināt',
  },

  /** Pages with only a few words, while one gets to a table or away from it. */
  way: {
    moment: 'Mirklīti.',

    backToGame: 'Atpakaļ savā spēlē',
    backToTable: (code) => `Atpakaļ pie galda ${code}`,
    findingSeat: 'Meklējam tavu vietu.',
    noTableYet: 'Ar galdu vēl nav savienojuma. Mēģinām vēlreiz.',
    seatWhenOnline: 'Tev nav interneta. Kad tas atkal būs, tiksi atpakaļ savā vietā.',
    seatKept: (friend) => `Gaidām, kad ${friend ?? 'spēles rīkotājs'} atkal atvērs Rumi. Tava vieta ir saglabāta.`,
    seatMaybe: (friend) => `${friend ?? 'Spēles rīkotājs'} vēl nav klāt. Varbūt galds ir slēgts. Ja ne, tava vieta tevi gaida.`,

    findingTable: (code) => `Meklējam galdu ${code}`,
    noAnswer: (code) => `Galds ${code} vēl neatbild`,
    fewSeconds: 'Tas var ilgt dažas sekundes.',
    checkCode: 'Pārbaudi kodu vai palūdz, lai draugs vēlreiz atver Rumi. Lapa turpina mēģināt.',
    pickAnother: 'Iespējams, spēles rīkotāja vairs nav. Sākumā vari izvēlēties citu spēli. Lapa turpina mēģināt.',
    goesOnOnline: 'Tev nav interneta. Kad tas atkal būs, lapa turpinās meklēt.',

    leavingGame: 'Pametam spēli',
    leavingTable: (code) => `Pametam galdu ${code}`,
    stayInGame: 'Palikt spēlē',
    stayAtTable: 'Palikt pie galda',
    leavingHostGone: (friend) => `${friend ?? 'Spēles rīkotājs'} šobrīd nav klāt. Tava vieta tiks atbrīvota, kad galds atkal būs atvērts, tāpēc neaizver šo lapu. Ja iesi uz sākumu, vieta paliks tava.`,
    leavingNoLine: 'Šobrīd nav savienojuma. Tava vieta tiks atbrīvota, kad tas atjaunosies, tāpēc neaizver šo lapu. Ja iesi uz sākumu, vieta paliks tava.',

    gameGone: 'Tava spēle ir pazudusi',
    gameBroken: 'Tajā radās kļūda. Arī punkti ir pazuduši.',
    gameLost: 'To vairs nevarēja atvērt. Arī punkti ir pazuduši.',
    tableClosed: (code) => `Galds ${code} ir slēgts`,
    closedByHost: (name) => `${name} slēdza galdu. Arī punkti ir pazuduši.`,
    tableBroken: 'Tajā radās kļūda. Arī punkti ir pazuduši.',
    hostLeft: 'Spēles rīkotājs to pameta, vai arī pie tā ilgāku laiku neviens neatgriezās. Arī punkti ir pazuduši.',
    everyoneLeft: 'Pie tā kādu laiku neviena nebija, vai arī Rumi tika palaists no jauna. Arī punkti ir pazuduši.',
    another: 'Atrast citu galdu',

    otherTab: 'Atvērts citā cilnē',
    gameElsewhere: 'Tu atvēri savu spēli citur, tāpēc šeit tā ir apturēta.',
    tableElsewhere: (code) => `Tu atvēri galdu ${code} citur, tāpēc šeit tas ir apturēts.`,
    playHere: 'Spēlēt šeit',

    broken: 'Te kaut kas nogāja greizi',
    brokenLine: 'Tava vieta un kauliņi ir drošībā.',
  },

  /** When there is a newer Rumi than the page that is open. */
  version: {
    old: 'Šī lapa ir novecojusi',
    oldLine: 'Draugam ir jaunāka Rumi versija. Ielādē lapu vēlreiz, lai varētu spēlēt kopā.',
    loadAgain: 'Ielādēt vēlreiz',
    newNow: 'Ir jauna Rumi versija. Ielādē lapu vēlreiz.',
    newLater: 'Ir jauna Rumi versija. Pēc šīs spēles ielādē lapu vēlreiz.',
    load: 'Ielādēt',
    ok: 'Labi',
  },

  /** For somebody who came in the middle of a game. */
  watch: {
    live: 'Tiešraide',
    title: (name, next) => `Tu esi pie galda!\nSāksi ar ${theGame(next)}.`, // no name: when somebody is called, it changes
    line: (game) => `${game}.\u00a0spēle jau ir sākusies. Līdz tās beigām vari skatīties, kas notiek uz galda. Kauliņus uz statīviem neredzēsi.`,
    moreTiles: ({ here, next, n, jokers }) => `Pie galda ir ${here} spēlētāji, tāpēc ${inGame(next)} būs vairāk kauliņu: ${n}, ${withJokers(jokers)}.`,
  },

  /** After a game. */
  over: {
    calls: (who) => (who === null ? 'Tu sauc „Rumi!”' : `${who} sauc „Rumi!”`), // title: who got rid of all tiles
    winsOf: ({ who, game, games }) => `${who === null ? 'Tu uzvari' : `${who} uzvar`} ${inGame(game)} no ${games}.`,
    wins: (who, game) => `${who === null ? 'Tu uzvari' : `${who} uzvar`} ${inGame(game)}`, // title: when the pile ran out
    /** Why this player won. `last`: that was in the last game of the match, and these words are about all of it. */
    pileOut: ({ who, worth, last }) => `${pileOut(last)}, un ${who === null ? 'tu paliki' : `${who} palika`} ar mazāko punktu skaitu: ${worth}.`,
    /** The same when `others` had as few points left. `fewer`: the winner had fewer tiles than they. If not, the turn order counted. */
    pileOutEqual: ({ who, others, worth, fewer, last }) => `${pileOut(last)}. `
      + `${list([who ?? 'Tu', ...others.map((name) => name ?? 'tu')])} ${[who, ...others].includes(null) ? 'palikāt' : 'palika'} ar vienādu punktu skaitu: ${worth}. `
      + `${who === null ? 'Tu uzvari' : `${who} uzvar`}, jo ${fewer
        ? `${who === null ? 'paliki' : 'palika'} ar mazāku kauliņu skaitu`
        : `gājienu secībā ${who === null ? 'esi' : 'ir'} priekšā`}.`,
    difference: 'Skaitās tikai starpība.',

    winsMatch: (who) => (who === null ? 'Tu uzvari mačā' : `${who} uzvar mačā`), // title
    /** `most`: others won as many games, so the points decided. */
    wonGames: ({ who, won, games, most }) => `${who ?? 'Tu'} ${wonOf(who, won, games)}${byPoints(most)}.`,
    calledAndWon: ({ who, won, games, most }) => `${who === null ? 'Tu sauci' : `${who} sauca`} „Rumi!” un ${wonOf(who, won, games)}${byPoints(most)}.`,
    calledLast: (who) => `Pēdējā spēlē „Rumi!” ${who === null ? 'sauci tu' : `sauca ${who}`}.`, // the last game. Comes after wonGames
    /** Several won. `mine`: the player who reads this too, and `names` are the others. */
    shareWin: (mine, names) => `${list([...(mine ? ['Tu'] : []), ...names])} ${mine ? 'dalāt' : 'dala'} uzvaru`, // title
    shareWinLine: ({ mine, won, games }) => `Uzvarētas spēles: pa ${won} no ${games}, un arī punkti ir vienādi.`,

    /** Above the scores. The last three are over narrow columns. */
    afterAll: (games) => `Pēc visām ${games} spēlēm`,
    thisGame: 'Šajā spēlē',
    totalPoints: 'Punkti kopā',
    gamesWon: 'Uzvaras',
    left: 'Aizgāja', // beside a name: is gone
    joinsNow: 'Pievienojas, sāk no 0',
    satOut: 'Šo spēli izlaida',
    noTiles: 'Tukšs statīvs',
    /** Under the scores: where the jokers were in the end. */
    jokers: ({ table, racks, pile }) => (table + racks === 0
      ? `${pile === 2 ? 'Abi' : `Visi ${pile}`} džokeri palika kaudzītē`
      : `Džokeri: ${[[table, 'uz galda'], [racks, racks === 1 ? 'uz statīva' : 'uz statīviem'], [pile, 'kaudzītē']].filter(([n]) => n > 0).map(([n, where]) => `${n}\u00a0${where}`).join(', ')}`),
    tiles, // a button that shows them

    allLeft: (code) => `Visi pārējie aizgāja. Draugi var pievienoties ar kodu ${code}.`,
    waitingForOne: 'Gaidām, kad atgriezīsies kāds draugs.',
    waitingBack: (names) => `Gaidām, kad atgriezīsies ${list(names)}.`,
    startsWithout: ({ time, next, names }) => `Pēc ${time} sāksies ${game(next)}. Bez kauliņiem paliks: ${list(names)}.`, // time: "0:42"
    waitingFor: (names) => `Vēl gaidām: ${list(names)}`,
    readyAgain: (ready, here) => `Grib spēlēt vēlreiz: ${ready} no ${here}`,
    readyNext: ({ next, ready, here }) => `Gatavi ${toGame(next)}: ${ready} no ${here}`,
    ready: 'Varam sākt',
    playAgain: 'Spēlēt vēlreiz',
    playNext: (next) => `Sākt ${theGame(next)}`,
    startNow: 'Dalīt tagad',
    leave: 'Iziet',
  },

  /** Before the result of a match goes away. */
  again: {
    title: 'Sākt jaunu maču?',
    line: 'Šis rezultāts visiem pazudīs, un uzvaras un punktus skaitīsim no 0.',
    start: 'Sākt tagad',
    notYet: 'Vēl ne',
  },

  leave: {
    gameTitle: 'Pamest spēli?',
    tableTitle: 'Pamest galdu?',
    game: 'Ja aiziesi, spēle beigsies un punkti pazudīs. Ja vajag pauzi, vienkārši aizver lapu: spēle tevi pagaidīs.',
    lastOne: 'Citu te vairs nav, tāpēc galds tiks slēgts un kods vairs nederēs.',
    host: 'Šo spēli rīko tu. Ja aiziesi, galds tiks slēgts visiem. Ja vajag pauzi, vienkārši aizver lapu: spēle tevi pagaidīs.',
    playing: 'Tavi kauliņi atgriezīsies kaudzītē, un tavi punkti pazudīs. Ja vajag pauzi, vienkārši aizver lapu: vieta paliks tava, bet par katru nokavētu gājienu saņemsi vienu kauliņu.',
    playingTwo: 'Tavi kauliņi atgriezīsies kaudzītē, un tavi punkti pazudīs. Spēlei vajag divus spēlētājus, tāpēc tā beigsies bez rezultāta, un nākamais mačs sāksies no 0. Ja vajag pauzi, vienkārši aizver lapu: vieta paliks tava, bet par katru nokavētu gājienu saņemsi vienu kauliņu.',
    notPlaying: 'Tu zaudēsi savu vietu un punktus. Ar kodu varēsi atkal apsēsties un sākt no 0.',
    stay: 'Palikt',
  },

  /** About a friend who is away or doesn't move: how things are, then what freeing the seat does. */
  away: {
    here: (name) => `${name} ir pie galda`, // title
    notMoving: (name) => `${name} kavējas`, // title
    away: (name) => `${name} ir prom`, // title
    hosts: (name) => `Šo spēli rīko ${name}, tāpēc tā gaidīs, līdz ${name} atgriezīsies.`,
    nowHere: 'Šo spēli rīko tu, tāpēc vari atbrīvot šo vietu.',
    nowNotMoving: 'Šajā gājienā jau 3 minūtes nekas nenotiek.',
    nowPlaying: (n) => `Vieta un ${tiles(n)} ir saglabāti, un gājieni ir īsi.`,
    nowKept: 'Vieta ir saglabāta, lai varētu atgriezties.',
    thenStops: 'Spēlei vajag divus spēlētājus: ja atbrīvosi vietu, tā beigsies bez rezultāta, un nākamais mačs visiem sāksies no 0.',
    thenPlaying: 'Ja atbrīvosi vietu, šie kauliņi atgriezīsies kaudzītē, bet uzvaras un punkti pazudīs.',
    thenLobby: 'Ja to atbrīvosi, tur varēs apsēsties kāds cits.',
    thenBetween: 'Ja to atbrīvosi, tur varēs apsēsties kāds cits, bet uzvaras un punkti pazudīs.',
    thenBarred: (name) => `Pēc tam ${name} pie šī galda vairs netiks.`, // for somebody who is here
    keep: 'Paturēt vietu',
    free: 'Atbrīvot vietu',
    onlyPlayers: 'Tagad vietu var atbrīvot tikai kāds, kas spēlē šo spēli.',
    afterHalfMinute: 'Vietu varēsi atbrīvot pēc pusminūtes prombūtnes.',
  },

  /** Over an open sheet, when the game goes on under it. */
  meanwhile: {
    turn: 'Tava kārta',
    turnTime: (time) => `Tava kārta, ${time}`, // time: "0:42"
    started: 'Spēle ir sākusies',
    over: 'Spēle ir beigusies',
  },

  /**
   * How to play, in five cards: a title (six words at most), a line (40 letters at most), and what the picture shows, for who
   * can't see it. The big buttons in the pictures are those of `play.main`.
   */
  guide: {
    cards: {
      goal: {
        title: 'Izliec visus savus kauliņus',
        line: 'Uzvar pirmais tukšais statīvs.',
        says: 'Tavi pēdējie trīs kauliņi aiziet no statīva uz galda, un tu uzvari.',
      },
      sets: {
        title: 'Liec kopā trīs vai vairāk',
        line: 'Tas ir komplekts. Var būt arī garāks.',
        says: 'Sarkans 7, zils 7 un melns 7 ir viens skaitlis dažādās krāsās, bet zils 4, 5 un 6 ir skaitļi pēc kārtas vienā krāsā.',
      },
      turn: {
        title: 'Tava kārta: liec vai ņem',
        line: 'Izliec un beidz gājienu vai ņem kauliņu.',
        says: 'Pirksts velk tavu melno 12 no statīva uz galda pie melnā 10 un 11 un tad nospiež „Beigt gājienu”. Vai arī nospiež „Ņemt kauliņu”, un uz tava statīva nonāk jauns kauliņš.',
      },
      first: {
        title: 'Pirmajā gājienā vismaz 30',
        line: 'Tikai no tava statīva un bez džokeriem.',
        says: 'Sarkans 10, zils 10 un melns 10 aiziet no tava statīva uz galda: 10 plus 10 plus 10 ir 30.',
      },
      table: {
        title: 'Pēc tam: pieliec un pārliec',
        line: 'Džokers var būt jebkurš kauliņš.',
        says: 'Tavs zilais 4 nonāk pie džokera, kas te ir 5, un zilā 6. Un zilais 7 no šī komplekta pāriet uz jaunu, kopā ar tavu sarkano 7 un melno 7.',
      },
    },
    /** Words in the pictures. */
    sameNumber: 'Viens skaitlis, dažādas krāsas',
    inARow: 'Skaitļi pēc kārtas, viena krāsa',
    or: 'vai',
    jokerIs5: 'džokers = 5',

    spoken: ({ card, cards, title, says, line }) => `${card}. kartīte no ${cards}. ${title}. ${says} ${line}`,
    allTheRules: 'Visi noteikumi',
    back: 'Atpakaļ',
    next: 'Tālāk',
    gotIt: 'Skaidrs',
  },

  /** docs/RULES.md for players. The examples say which tiles the picture beside them shows. */
  rules: {
    title: 'Visi noteikumi',
    goal: 'Uzvar tas, kura statīvs pirmais ir tukšs. Kauliņus no statīva liec uz galda komplektos.',

    screen: 'Uz ekrāna',
    screenMove: 'Lai pārvietotu kauliņu, velc to. Vai arī pieskaries tam un tad vietai, kur to likt.',
    screenReady: 'Zelta līnija ap kauliņiem uz tava statīva rāda, ka šo komplektu jau var izlikt.',
    screenMarks: 'Kauliņi, ko pārējie izlika pēc tava gājiena, ir iekrāsoti viņu krūzītes krāsā. Pārtraukta līnija rāda, ka kauliņš jau bija uz galda un ir tikai pārlikts.',
    screenFriends: 'Draugi redz kauliņu, tiklīdz tas ir uz galda.',

    sets: 'Komplekti',
    group: '*Grupa* ir viens skaitlis trīs vai četrās dažādās krāsās.',
    groupExample: 'Sarkans 7, zils 7, melns 7',
    run: '*Virkne* ir trīs vai vairāki skaitļi pēc kārtas, visi vienā krāsā. 1 vienmēr ir mazākais, tāpēc pēc 13 to likt nevar.',
    runExample: 'Zils 4, 5, 6, 7',

    deal: 'Dalīšana',
    dealDraw: 'Katrs paņem vienu kauliņu, un sāk tas, kam ir lielākais skaitlis. Šos kauliņus noliek atpakaļ, un katrs saņem 14. Pārējie paliek kaudzītē.',
    dealTiles: 'Ja spēlē divi, trīs vai četri, kauliņu ir 106, un 2 no tiem ir džokeri. Ja spēlē pieci vai seši, kauliņu ir 160, un 4 no tiem ir džokeri.',

    first: 'Pirmais gājiens',
    firstLine: 'Kad pirmo reizi liec kauliņus uz galda, liec jaunus komplektus, kas kopā dod vismaz 30 punktus. Visiem kauliņiem jābūt no tava statīva, un džokerus vēl likt nevar. Kauliņš dod tik punktu, cik uz tā rakstīts. Pārējos kauliņus uz galda vēl aiztikt nedrīkst.',

    turn: 'Katrs gājiens',
    turnPlay: 'Izliec vismaz vienu kauliņu vai paņem vienu no kaudzītes. Ņemt drīkst arī tad, ja varētu kaut ko izlikt.',
    turnDraw: 'Kad paņem kauliņu, gājiens beidzas, tāpēc jauno kauliņu varēsi likt tikai nākamajā gājienā.',

    table: 'Kauliņu pārlikšana',
    tableMove: 'Pēc pirmā gājiena vari papildināt jebkuru komplektu, sadalīt to vai izjaukt un salikt citus. No sarkanajiem 4 līdz 8 un vēl viena sarkana 6 sanāk divas virknes:',
    tableExample: 'Sarkans 4, 5, 6 un sarkans 6, 7, 8',
    tableWhole: 'Kad beidz gājienu, visiem komplektiem jābūt pabeigtiem, un neviens kauliņš nedrīkst palikt pāri. Kauliņus, kas jau bija uz galda, uz sava statīva likt nedrīkst.',

    jokers: 'Džokeri',
    jokerIs: 'Džokers var būt jebkurš kauliņš. Šis aizstāj oranžo 10:',
    jokerExample: 'Oranžs 9, džokers, oranžs 11',
    jokerFree: 'Pēc pirmā gājiena džokeru vari likt jebkurā komplektā: gan jaunā, gan tādā, kas jau ir uz galda. Arī džokeru no galda vari paņemt un izmantot citur, un tur tas atkal var būt jebkurš kauliņš.',
    jokerLeaves: 'Komplektam, no kura paņem džokeru, jāder arī bez tā, piemēram, ja džokera vietā noliec īsto kauliņu. Džokeru no galda uz sava statīva likt nedrīkst. Un, kā vienmēr, jāizliek arī vismaz viens kauliņš no statīva.',

    clock: 'Laiks',
    clockLasts: 'Gājiens ilgst vienu minūti, ja vien pie galda nav izvēlēts cits laiks. Kad laiks beidzas:',
    clockNothing: 'Ja neko neizliki, tu saņem vienu kauliņu.',
    clockComplete: 'Ja uz galda viss ir pareizi, gājiens skaitās.',
    clockUnfinished: 'Ja gājiens vēl nav pabeigts vai nav atļauts, galds atkal ir kā iepriekš, un tu saņem 3 kauliņus. Tā ir, piemēram, ja kāds komplekts nav pabeigts vai pirmajā gājienā ir mazāk par 30 punktiem.',
    clockBots: 'Ja aizver lapu, spēle tevi pagaida.',
    clockAway: 'Ja aizver lapu vai pazūd savienojums, tavi gājieni ilgst ne vairāk kā 20 sekundes, arī tad, ja laiks nav ierobežots.',
    clockAwayHost: 'Ja tas notiek spēles rīkotājam, spēle gaida.', // after clockAway

    end: 'Spēles beigas',
    endLine: 'Kas pirmais iztukšo statīvu, sauc „Rumi!” un uzvar. Ja kaudzīte beidzas, spēle turpinās, līdz visi pēc kārtas ir izlaiduši gājienu. Tad uzvar tas, uz kura statīva ir vismazāk punktu. Ja punktu skaits ir vienāds, uzvar tas, kam ir mazāk kauliņu. Ja arī kauliņu skaits ir vienāds, uzvar tas, kurš gājienu secībā ir priekšā.',

    points: 'Punkti',
    pointsLose: 'Pārējie zaudē tik punktu, cik palicis uz statīva, un par džokeru 30. Uzvarētājs saņem visus šos punktus.',
    pointsPile: 'Ja neviens neiztukšoja statīvu, tu zaudē tikai starpību: cik punktu tev ir vairāk nekā uzvarētājam.',

    match: 'Uzvara mačā',
    matchRound: 'Raundā ir tikpat spēļu, cik spēlētāju: ja spēlē četri, tad četras spēles. Pie galda var izvēlēties 1, 2 vai 3 raundus.',
    matchWin: 'Mačā uzvar tas, kam ir visvairāk uzvaru. Ja uzvaru skaits ir vienāds, izšķir punkti, un, ja arī tie ir vienādi, uzvaru dala.',
    matchLate: 'Draugs, kas atnāk vēlāk, pievienojas nākamajā spēlē un sāk bez punktiem.', // after matchWin

    licences: 'Šajā lapā izmantoto programmu licences',
  },

  /**
   * What bots are called: food, or one could be called like a friend. All begin with another letter, for the cups, and are
   * short, for the scores on a phone. One more than can sit, in case the player has one of these names.
   */
  botNames: ['Vafele', 'Rozīne', 'Zefīrs', 'Bulka', 'Pīrāgs', 'Kēkss'],
};
