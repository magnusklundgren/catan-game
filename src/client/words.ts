import { createContext, useContext } from 'react';
import type { Resource } from '../shared/board.ts';
import type { Level } from '../shared/bot.ts';
import type { Building, Card } from '../shared/game.ts';
import type { Pace } from '../shared/protocol.ts';

export type Lang = 'en' | 'da';

const en = {
  tagline: 'Settle the islands together. Pause whenever you like.',
  newGame: 'New game', haveLink: 'Got a link? Just open it. Or type the code:', code: 'Game code', open: 'Open',
  noRoom: 'There is no game with that code.', cantCreate: 'Could not start a new game. Try again in a moment.', home: 'To the front page',
  connecting: 'Finding the island …', lost: 'Connection lost. Trying again …',
  yourName: 'Your name', join: 'Join', joinAs: 'What should we call you?', watchNote: 'The game has started, so you will watch. The host can give you a seat.',
  invite: 'Invite friends', copy: 'Copy link', copied: 'Copied', seats: 'At the table', emptySeat: 'Free seat', you: 'you', host: 'host',
  sit: 'Take a seat', stand: 'Just watch', addBot: 'Add a bot', remove: 'Remove', watching: 'Watching', colour: 'Your colour',
  settings: 'Settings', pace: 'Turn timer', target: 'Points to win', friendly: 'Friendly fog', friendlyNote: 'The fog leaves anyone with two points or fewer alone.',
  start: 'Start the game', needMore: 'You need at least three at the table. Bots count.', waitHost: (n: string) => `Waiting for ${n} to start the game.`,
  paces: { off: 'Off', relaxed: 'Relaxed', normal: 'Normal', fast: 'Fast' } as Record<Pace, string>,
  paceNote: { off: 'Take all the time you need.', relaxed: '3 minutes a turn', normal: '90 seconds a turn', fast: '45 seconds a turn' } as Record<Pace, string>,
  levels: { easy: 'Easy', medium: 'Medium', hard: 'Hard' } as Record<Level, string>, bot: 'bot',
  goods: { timber: 'Timber', barley: 'Barley', wool: 'Wool', clay: 'Clay', stone: 'Stone' } as Record<Resource, string>,
  build: { road: 'Road', cabin: 'Cabin', town: 'Town', card: 'Card' } as Record<Building, string>,
  cards: { lookout: 'Lookout', builders: 'Road crew', harvest: 'Good harvest', levy: 'Levy', landmark: 'Landmark' } as Record<Card, string>,
  cardText: {
    lookout: 'Move the fog, and take a card from someone it reaches. Three of these can earn you the coast watch.',
    builders: 'Build two roads for free.', harvest: 'Take any two goods from the bank.',
    levy: 'Name one kind of goods. Everyone hands you all they have of it.', landmark: 'Worth one point. Kept secret until you win.',
  } as Record<Card, string>,
  play: 'Play', noneLeft: 'None left', playable: 'Play it now', nextTurn: 'From your next turn', oneCard: 'One card a turn',
  longest: 'Long road', watch: 'Coast watch', points: 'points', cardsInHand: 'goods in hand', hiddenCards: 'Cards', buyCard: 'Buy card', lookouts: 'lookouts', roadLength: 'longest road',
  drew: 'You drew', drewNote: 'You can play it from your next turn. Until then it stays with your cards.', drewPoint: 'It already counts, and nobody else can see it.', gotIt: 'Got it', yourCards: 'Your cards', shop: 'Build and buy', onTurn: 'Play on your turn', onePoint: '1 point', rolled: (n: string) => `${n} rolled`, pause: 'Pause', menu: 'Menu', sound: 'Sound', view: 'View from above', angled: 'Angled view', help: 'How to play', history: 'History', language: 'Dansk', close: 'Close', cancel: 'Cancel',
  roll: 'Roll the dice', end: 'End turn', done: 'Done building', trade: 'Trade', hand: 'Your goods', left: 'left',
  s: {
    yourTurn: 'Your turn', roll: 'Roll the dice', main: 'Trade, build, or end your turn', cabinFirst: 'Place your first cabin', cabinSecond: 'Place your second cabin. It brings you goods.',
    road: 'Place a road next to it', fog: 'Move the fog to another tile', steal: 'Choose who to take a card from', free: (n: number): string => (n === 1 ? 'Place one free road' : 'Place two free roads'),
    extra: 'You may build before the next turn', discard: (n: number) => `A seven! Give up ${n} goods`, pickRoad: 'Choose where the road goes', pickCabin: 'Choose where the cabin goes', pickTown: 'Choose a cabin to grow into a town',
    turnOf: (n: string) => `${n}'s turn`, waiting: (n: string) => `Waiting for ${n}`, extraOf: (n: string) => `${n} may build`, discardOf: (n: string) => `${n} must give up goods`, watching: 'You are watching', tapAgain: 'Tap again to confirm', nowhere: 'There is nowhere to put that yet', over: 'The game is over',
  },
  t: {
    give: 'You give', get: 'You get', ask: 'Ask everyone', bank: 'Trade with the bank', bankHint: 'bank price below', offers: (n: string) => `${n} offers`, for: 'for', accept: 'Accept', decline: 'No thanks', counter: 'Suggest something else', sendCounter: 'Send suggestion',
    yours: 'Your offer', withdraw: 'Withdraw', tradeWith: (n: string) => `Trade with ${n}`, thinking: 'thinking', no: 'no', yes: 'yes', answered: 'You have answered', suggests: (n: string) => `${n} suggests`, theyGive: 'They give', theyGet: 'They get',
  },
  discardTitle: (n: number) => `Give up ${n} goods`, discardText: 'A seven was rolled, and you have more than seven.', give: 'Give up', stealTitle: 'Take a card from', harvestTitle: 'Take two goods', levyTitle: 'Which goods?', take: 'Take',
  paused: 'Paused', pausedBy: (n: string) => `${n} paused the game`, pausedAlone: 'Everyone left, so the game paused itself', since: (t: string) => `${t} ago`, justNow: 'just now', ready: "I'm ready", isReady: 'ready', notReady: 'not ready yet', away: 'away', resume: 'Start now anyway', waitingReady: 'The game goes on when everyone is ready.', recap: 'Where you left off', saved: 'Everything is saved. You can close this page.',
  minutes: (n: number) => `${n} min`, hours: (n: number) => `${n} h`, days: (n: number): string => (n === 1 ? '1 day' : `${n} days`),
  letBot: 'Let a bot play', giveTo: (n: string) => `Give the seat to ${n}`, reclaim: 'Take my seat back', becomeHost: 'Take over as host', playsFor: (n: string) => `for ${n}`,
  wins: (n: string) => `${n} wins!`, youWin: 'You win!', again: 'Play again', diceStats: 'What the dice gave', lookAtBoard: 'Look at the board', showResult: 'Show the result', homes: 'homes',
  log: {
    cabin: 'built a cabin', town: 'grew a town', road: 'built a road', buy: 'bought a card', roll: 'rolled', got: 'got', nothing: 'Nobody got anything', start: 'started with', fog: 'moved the fog', stole: 'took a card from', stoleWhat: 'took', from: 'from', discard: 'gave up', trade: 'traded', with: 'with', forGoods: 'for', bank: 'traded with the bank:', played: 'played', levyGot: 'and collected', longest: 'has the long road', longestLost: 'The long road is broken', watch: 'has the coast watch', win: 'won the game', short: 'The bank ran out of', end: '',
  },
  rules: {
    title: 'How to play', goal: 'Be the first to reach the target on your own turn.',
    turn: ['Roll the dice. Every tile with that number gives goods to the homes around it: one for a cabin, two for a town.', 'Then trade and build in any order, and play at most one card.', 'Cabins must be at least two steps apart, and connected to your own roads.'],
    seven: 'On a seven nobody gets goods. Anyone with more than seven must give up half. The roller moves the fog: that tile gives nothing, and they take a card from someone beside it.',
    points: 'Points', cabin1: 'Cabin', town2: 'Town', long: 'Long road: the longest, five or more', watch: 'Coast watch: most lookouts, three or more', landmark: 'Landmark card',
    costs: 'What things cost', bank: 'The bank swaps four of a kind for one. A home by a harbour gets a better price.', six: 'With five or six players, everyone may build between turns.', keys: 'Keys: R roll, 1 to 4 build, T trade, E end turn, P pause, V view',
  },
  errors: {
    'not-your-turn': "It isn't your turn.", 'not-now': "You can't do that right now.", 'bad-spot': "You can't build there.", 'cannot-afford': "You can't afford that.", 'no-pieces': 'You have no more of those pieces.', 'deck-empty': 'There are no cards left.', 'card-too-new': 'You can play that from your next turn.', 'one-card': 'You can only play one card a turn.', 'bank-empty': "The bank doesn't have that.", 'trade-gone': 'That trade is no longer possible.', 'offer-both': 'Both sides must give something.', 'offer-same': "You can't swap goods for the same goods.", paused: 'The game is paused.', 'name-taken': 'Someone already has that name.', 'bad-name': 'Write a name of up to 18 letters.', full: 'The table is full.', 'colour-taken': 'Someone already has that colour.', 'host-only': 'Only the host can do that.', 'too-few': 'You need at least three at the table.', 'host-here': 'The host is still here.', 'no-seat': 'You are only watching.', other: "That didn't work. Try again.",
  } as Record<string, string>,
};

const da: typeof en = {
  tagline: 'Byg øerne op sammen. Hold pause, når I vil.',
  newGame: 'Nyt spil', haveLink: 'Har du et link? Så åbn det bare. Eller skriv koden:', code: 'Spilkode', open: 'Åbn',
  noRoom: 'Der er ikke noget spil med den kode.', cantCreate: 'Kunne ikke starte et nyt spil. Prøv igen om lidt.', home: 'Til forsiden',
  connecting: 'Finder øen …', lost: 'Forbindelsen røg. Prøver igen …',
  yourName: 'Dit navn', join: 'Vær med', joinAs: 'Hvad skal vi kalde dig?', watchNote: 'Spillet er i gang, så du kigger med. Værten kan give dig en plads.',
  invite: 'Inviter venner', copy: 'Kopiér link', copied: 'Kopieret', seats: 'Ved bordet', emptySeat: 'Ledig plads', you: 'dig', host: 'vært',
  sit: 'Sæt dig til bords', stand: 'Kig bare med', addBot: 'Tilføj en bot', remove: 'Fjern', watching: 'Kigger med', colour: 'Din farve',
  settings: 'Indstillinger', pace: 'Tid pr. tur', target: 'Point for at vinde', friendly: 'Venlig tåge', friendlyNote: 'Tågen lader alle med højst to point være i fred.',
  start: 'Start spillet', needMore: 'I skal være mindst tre ved bordet. Bots tæller med.', waitHost: (n) => `Venter på, at ${n} starter spillet.`,
  paces: { off: 'Fra', relaxed: 'Rolig', normal: 'Normal', fast: 'Hurtig' },
  paceNote: { off: 'Tag al den tid, I har brug for.', relaxed: '3 minutter pr. tur', normal: '90 sekunder pr. tur', fast: '45 sekunder pr. tur' },
  levels: { easy: 'Let', medium: 'Mellem', hard: 'Svær' }, bot: 'bot',
  goods: { timber: 'Tømmer', barley: 'Byg', wool: 'Uld', clay: 'Ler', stone: 'Sten' },
  build: { road: 'Vej', cabin: 'Hytte', town: 'By', card: 'Kort' },
  cards: { lookout: 'Udkig', builders: 'Vejhold', harvest: 'God høst', levy: 'Afgift', landmark: 'Vartegn' },
  cardText: {
    lookout: 'Flyt tågen, og tag et kort fra en, den når. Tre af dem kan give dig kystvagten.',
    builders: 'Byg to veje gratis.', harvest: 'Tag to valgfrie varer fra banken.',
    levy: 'Vælg én slags varer. Alle giver dig alt, hvad de har af den.', landmark: 'Giver ét point. Holdes hemmeligt, til du vinder.',
  },
  play: 'Spil', noneLeft: 'Ikke flere', playable: 'Kan spilles nu', nextTurn: 'Fra din næste tur', oneCard: 'Ét kort pr. tur',
  longest: 'Lang vej', watch: 'Kystvagt', points: 'point', cardsInHand: 'varer på hånden', hiddenCards: 'Kort', buyCard: 'Køb kort', lookouts: 'udkig', roadLength: 'længste vej',
  drew: 'Du trak', drewNote: 'Du kan spille det fra din næste tur. Indtil da ligger det hos dine kort.', drewPoint: 'Det tæller allerede med, og ingen andre kan se det.', gotIt: 'Forstået', yourCards: 'Dine kort', shop: 'Byg og køb', onTurn: 'Kan spilles i din tur', onePoint: '1 point', rolled: (n) => `${n} slog`, pause: 'Pause', menu: 'Menu', sound: 'Lyd', view: 'Se oppefra', angled: 'Se på skrå', help: 'Sådan spiller man', history: 'Historik', language: 'English', close: 'Luk', cancel: 'Fortryd',
  roll: 'Slå terningerne', end: 'Slut tur', done: 'Færdig med at bygge', trade: 'Handl', hand: 'Dine varer', left: 'tilbage',
  s: {
    yourTurn: 'Din tur', roll: 'Slå terningerne', main: 'Handl, byg eller slut din tur', cabinFirst: 'Placér din første hytte', cabinSecond: 'Placér din anden hytte. Den giver dig varer.',
    road: 'Placér en vej ved siden af', fog: 'Flyt tågen til et andet felt', steal: 'Vælg, hvem du tager et kort fra', free: (n) => (n === 1 ? 'Placér én gratis vej' : 'Placér to gratis veje'),
    extra: 'Du må bygge før næste tur', discard: (n) => `En syver! Aflever ${n} varer`, pickRoad: 'Vælg, hvor vejen skal ligge', pickCabin: 'Vælg, hvor hytten skal stå', pickTown: 'Vælg en hytte, der skal vokse til en by',
    turnOf: (n) => `${n} har tur`, waiting: (n) => `Venter på ${n}`, extraOf: (n) => `${n} må bygge`, discardOf: (n) => `${n} skal aflevere varer`, watching: 'Du kigger med', tapAgain: 'Tryk igen for at bekræfte', nowhere: 'Der er ikke plads til den endnu', over: 'Spillet er slut',
  },
  t: {
    give: 'Du giver', get: 'Du får', ask: 'Spørg alle', bank: 'Byt med banken', bankHint: 'bankens pris nedenunder', offers: (n) => `${n} tilbyder`, for: 'for', accept: 'Tag imod', decline: 'Nej tak', counter: 'Foreslå noget andet', sendCounter: 'Send forslag',
    yours: 'Dit tilbud', withdraw: 'Træk tilbage', tradeWith: (n) => `Byt med ${n}`, thinking: 'tænker', no: 'nej', yes: 'ja', answered: 'Du har svaret', suggests: (n) => `${n} foreslår`, theyGive: 'De giver', theyGet: 'De får',
  },
  discardTitle: (n) => `Aflever ${n} varer`, discardText: 'Der blev slået en syver, og du har mere end syv.', give: 'Aflever', stealTitle: 'Tag et kort fra', harvestTitle: 'Tag to varer', levyTitle: 'Hvilken vare?', take: 'Tag',
  paused: 'Pause', pausedBy: (n) => `${n} satte spillet på pause`, pausedAlone: 'Alle var gået, så spillet holdt selv pause', since: (t) => `for ${t} siden`, justNow: 'lige nu', ready: 'Jeg er klar', isReady: 'klar', notReady: 'ikke klar endnu', away: 'væk', resume: 'Start nu alligevel', waitingReady: 'Spillet fortsætter, når alle er klar.', recap: 'Her slap I', saved: 'Alt er gemt. Du kan roligt lukke siden.',
  minutes: (n) => `${n} min.`, hours: (n) => (n === 1 ? '1 time' : `${n} timer`), days: (n) => (n === 1 ? '1 dag' : `${n} dage`),
  letBot: 'Lad en bot spille', giveTo: (n) => `Giv pladsen til ${n}`, reclaim: 'Tag min plads tilbage', becomeHost: 'Overtag som vært', playsFor: (n) => `for ${n}`,
  wins: (n) => `${n} vinder!`, youWin: 'Du vinder!', again: 'Spil igen', diceStats: 'Hvad terningerne gav', lookAtBoard: 'Se på brættet', showResult: 'Vis resultatet', homes: 'bebyggelser',
  log: {
    cabin: 'byggede en hytte', town: 'byggede en by', road: 'byggede en vej', buy: 'købte et kort', roll: 'slog', got: 'fik', nothing: 'Ingen fik noget', start: 'startede med', fog: 'flyttede tågen', stole: 'tog et kort fra', stoleWhat: 'tog', from: 'fra', discard: 'afleverede', trade: 'byttede', with: 'med', forGoods: 'for', bank: 'byttede med banken:', played: 'spillede', levyGot: 'og fik', longest: 'har den lange vej', longestLost: 'Den lange vej er brudt', watch: 'har kystvagten', win: 'vandt spillet', short: 'Banken løb tør for', end: '',
  },
  rules: {
    title: 'Sådan spiller man', goal: 'Vær den første, der når målet i sin egen tur.',
    turn: ['Slå terningerne. Alle felter med det tal giver varer til hjemmene omkring dem: én til en hytte, to til en by.', 'Handl og byg derefter i den rækkefølge, du vil, og spil højst ét kort.', 'Der skal være mindst to skridt mellem hytter, og de skal hænge sammen med dine egne veje.'],
    seven: 'Ved en syver får ingen varer. Alle med mere end syv skal aflevere halvdelen. Den, der slog, flytter tågen: Feltet giver ingenting, og man tager et kort fra en, der bor ved det.',
    points: 'Point', cabin1: 'Hytte', town2: 'By', long: 'Lang vej: den længste, mindst fem', watch: 'Kystvagt: flest udkig, mindst tre', landmark: 'Vartegn',
    costs: 'Hvad tingene koster', bank: 'Banken bytter fire ens til én vare. Et hjem ved en havn får en bedre pris.', six: 'Med fem eller seks spillere må alle bygge mellem turene.', keys: 'Taster: R slå, 1 til 4 byg, T handl, E slut tur, P pause, V udsigt',
  },
  errors: {
    'not-your-turn': 'Det er ikke din tur.', 'not-now': 'Det kan du ikke lige nu.', 'bad-spot': 'Der kan du ikke bygge.', 'cannot-afford': 'Det har du ikke varer til.', 'no-pieces': 'Du har ikke flere af de brikker.', 'deck-empty': 'Der er ikke flere kort.', 'card-too-new': 'Det kan du spille fra din næste tur.', 'one-card': 'Du kan kun spille ét kort pr. tur.', 'bank-empty': 'Det har banken ikke.', 'trade-gone': 'Den handel er ikke mulig længere.', 'offer-both': 'Begge parter skal give noget.', 'offer-same': 'Du kan ikke bytte til det samme.', paused: 'Spillet er på pause.', 'name-taken': 'Der er allerede en med det navn.', 'bad-name': 'Skriv et navn på højst 18 tegn.', full: 'Bordet er fuldt.', 'colour-taken': 'Den farve er taget.', 'host-only': 'Det kan kun værten.', 'too-few': 'I skal være mindst tre ved bordet.', 'host-here': 'Værten er her stadig.', 'no-seat': 'Du kigger kun med.', other: 'Det virkede ikke. Prøv igen.',
  },
};

export type Words = typeof en;
export const words: Record<Lang, Words> = { en, da };
export const Language = createContext<Lang>('en');
export const useWords = (): Words => words[useContext(Language)];
export const firstLang = (): Lang => {
  const kept = localStorage.getItem('sheepville-lang');
  return kept === 'da' || kept === 'en' ? kept : navigator.language.startsWith('da') ? 'da' : 'en';
};
