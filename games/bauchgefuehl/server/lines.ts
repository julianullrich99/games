import { FINALE_CARD, MINORITY_CARD, SOLO_AGAIN, SOLO_CARD, explainCards } from '../shared/explain';
import { ROUND_TYPES, TEMPOS, type RoundType } from '../shared/types';

/*
 * Everything Ronny can say besides the questions of the packs. All of it is voiced ahead of time
 * (node scripts/gen-voice.mjs --game bauchgefuehl), so no line may depend on what players type or
 * how they are called. The character: a cheeky, warm TV host who loves his audience and teases it.
 */

/** How the voice should sound (gen-voice.mjs turns each into a delivery) */
export type Mood = 'hype' | 'question' | 'explain' | 'drama' | 'cheer' | 'pity' | 'tease';
export interface Line { text: string; mood: Mood }

const lines = (mood: Mood, texts: string[]): Line[] => texts.map(text => ({ text, mood }));

export const WELCOME = lines('hype', [
  'Herzlich willkommen bei Bauchgefühl! Hier zählt nicht, was ihr wisst, sondern wie gut ihr euch kennt. Handys raus, Kopf aus!',
  'Guten Abend bei Bauchgefühl! Der Show, in der sich zeigt, wer hier wen wirklich kennt. Ich bin Ronny, und ich habe Zeit!',
  'Bauchgefühl! Die Show für alle, die beim Denken immer so müde werden. Ich bin Ronny. Los geht’s!',
]);

/** The round's title. Said alone when the type was explained before (then with a REMINDER) */
export const ANNOUNCE: Record<RoundType, Line[]> = {
  scale: lines('hype', ['Der Gradmesser!', 'Jetzt kommt der Gradmesser! Ein Wort, ein Ziel.', 'Zeit für den Gradmesser!']),
  who: lines('hype', ['Wer kennt wen?', 'Jetzt wird es persönlich: Wer kennt wen?', 'Wer kennt wen? Ich kenne hier ja keinen.']),
  blitz: lines('hype', ['Mehrheits-Blitz!', 'Schnelle Finger, bitte: der Mehrheits-Blitz!', 'Jetzt kommt der Mehrheits-Blitz! Bloß nicht nachdenken!']),
  rank: lines('hype', ['Das Ranking!', 'Ordnung muss sein: das Ranking!', 'Jetzt wird sortiert: das Ranking!']),
};

/** Short version of the rules when a type comes again */
export const REMINDER: Record<RoundType, Line[]> = {
  scale: lines('explain', ['Ihr wisst Bescheid: Ein Wort als Hinweis, die anderen schieben. Je näher, desto besser.', 'Ein Wort, ein Regler, ein Ziel. Und keine Zahlen!']),
  who: lines('explain', ['Ihr kennt das: Dings wählt heimlich, ihr tippt mit.', 'Dings ist ehrlich, und ihr ratet. Ganz einfach.']),
  blitz: lines('explain', ['Mehrheit gewinnt, ihr kennt das. Und bei der letzten Frage aufpassen!', 'Tippt, was die meisten tippen. Außer am Schluss.']),
  rank: lines('explain', ['Karten sortieren, Platz eins nach oben, nah an die Gruppe ran.', 'Erst zählt die Gruppe, danach nur Dings.']),
};

export const FIRST_ROUND = lines('hype', ['Fangen wir an!', 'Runde eins!', 'Zum Warmwerden:']);

/** The clue giver starts typing; everyone else waits */
export const CLUE_GO = lines('question', [
  'Dings, schau aufs Handy! Ein Wort, bitte.',
  'Neue Skala! Dings, du bist dran. Was passt genau dahin?',
  'Dings sucht jetzt das perfekte Wort. Oder irgendeins.',
  'Dings, alle warten auf dich. Aber kein Druck!',
]);

/** The clue is there: slide! */
export const SLIDE_GO = lines('question', [
  'Da ist der Hinweis! Regler auf dem Handy schieben!',
  'Aha! Und wo ist das auf der Skala? Schiebt los!',
  'Interessantes Wort. Wohin damit? Handys raus!',
  'Das ist der Hinweis? Na gut. Schiebt!',
]);
export const NO_CLUE = lines('pity', [
  'Kein Hinweis! Dann ratet ihr eben blind. Und Dings geht leer aus.',
]);

export const SCALE_FLAGS = lines('drama', [
  'Da steht ihr also …',
  'Mal sehen, wer wo gelandet ist …',
  'Und jetzt … öffnet sich das Ziel …',
]);
export const SCALE_RESULT = {
  bull: lines('cheer', ['Volltreffer!', 'Mitten rein! Seid ihr verwandt?', 'Ein Volltreffer! Das war Gedankenlesen!', 'Zack, genau ins Ziel!']),
  good: lines('cheer', ['Gar nicht schlecht!', 'Knapp dran! Das kann sich sehen lassen.', 'Ihr versteht euch. Mehr oder weniger.']),
  bad: lines('pity', ['Oh je. Ihr redet wohl nicht viel miteinander.', 'Komplett daneben. Da hilft nur Paartherapie.', 'Autsch! War das Wort schuld oder wart ihr es?']),
  nobody: lines('pity', ['Keiner hat geschoben. Hallo? Jemand da?']),
};

export const WHO_GO = lines('tease', ['Dings, ehrlich sein!', 'Was meint ihr?', 'Keine Absprachen!', 'Na, wer weiß es?']);
export const WHO_GUESSES = lines('drama', ['Das glaubt ihr also …', 'Eure Tipps stehen. Und die Wahrheit ist …', 'Dann schauen wir mal …']);
export const WHO_RESULT = {
  all: lines('cheer', ['Alle richtig! Dings ist ein offenes Buch.', 'Alle wissen Bescheid! Das ist schon fast unheimlich.']),
  some: lines('tease', ['Manche kennen Dings. Die anderen kommen nur wegen des Essens.', 'Na, da hat jemand gut aufgepasst!', 'Überrascht? Ich auch.', 'Einige wussten es. Der Rest sollte mal öfter fragen.']),
  none: lines('pity', ['Keiner! Und ihr nennt euch Freunde?', 'Niemand wusste es. Stellt euch doch noch mal vor!']),
  silent: lines('pity', ['Dings verrät nichts. Dann gibt’s auch keine Punkte.']),
};

export const BLITZ_RESULT = {
  all: lines('cheer', ['Alle auf einer Seite!', 'Einstimmig!', 'Wie im Chor!']),
  clear: lines('cheer', ['Klare Sache!', 'Deutlich!', 'Die Masse hat gesprochen!', 'Eindeutig!']),
  close: lines('drama', ['Knapp!', 'Hauchdünn!', 'Fotofinish!']),
  tie: lines('tease', ['Gleichstand! Punkte für alle.', 'Unentschieden! Alle punkten.']),
  none: lines('pity', ['Keiner tippt? Dann eben nicht.']),
  minority: lines('cheer', ['Ein Hoch auf die Querköpfe!', 'Allein gegen alle, und es lohnt sich!', 'Endlich zahlt sich schlechter Geschmack aus!']),
  sameAll: lines('pity', ['Alle gleich! Keine Minderheit, keine Punkte.']),
};

export const RANK_GO = lines('hype', ['Sortiert, was das Zeug hält!', 'Und los, ran an die Karten!', 'Platz eins nach oben! Los!']);
export const RANK_REVEAL = lines('drama', ['Von hinten nach vorne: Platz fünf …', 'Wir fangen unten an …', 'Trommelwirbel für den letzten Platz …']);
export const RANK_FIRST = lines('hype', ['Und Platz eins:', 'Ganz oben steht:', 'Und der Sieger ist:']);
export const RANK_RESULT = {
  perfect: lines('cheer', ['Alles richtig sortiert! Das ist ja unheimlich!', 'Fünf von fünf! Respekt!']),
  good: lines('cheer', ['Das war ordentlich. Im wahrsten Sinne.', 'Nah dran! Da stimmt der Bauch.', 'Schön sortiert!']),
  bad: lines('pity', ['Das war eher Chaos als Ordnung.', 'So sieht auch meine Sockenschublade aus.']),
  nobody: lines('pity', ['Keiner hat sortiert. Dann bleibt es eben liegen.']),
};

/** Everyone is done before the time is up */
export const ALL_DONE = lines('cheer', ['Alle fertig!', 'Das ging fix!', 'Zack, alle drin!', 'Alle da? Alle da!', 'So schnell? Sehr schön!']);
export const TIME_UP = lines('tease', ['Zeit ist um!', 'Schluss! Finger weg!', 'Ding, ding, ding! Vorbei!', 'Aus die Maus!']);

export const STANDINGS = {
  lead: lines('hype', ['Führungswechsel! Das gibt’s doch nicht!', 'Oh! Da oben steht jemand Neues!', 'Wachablösung auf Platz eins!']),
  same: lines('tease', ['An der Spitze nichts Neues. Unternehmt mal was!', 'Der Spielstand! Oben wird es langsam bequem.', 'So sieht’s aus. Da geht noch was!']),
  close: lines('drama', ['Oben ist es richtig eng!', 'Da passt kein Blatt Papier dazwischen!']),
  first: lines('hype', ['Der erste Zwischenstand!']),
  last: lines('drama', ['Das war die letzte Runde vor dem Finale. Jetzt wird’s ernst!']),
};

export const AWARDS = lines('cheer', ['Das war’s! Aber bevor wir den Sieger küren: ein paar Ehrentitel!', 'Aus und vorbei! Erst mal die Orden der Schande. Und der Ehre.']);
export const PLACE: Record<2 | 3, Line[]> = {
  3: lines('hype', ['Platz drei geht an …', 'Auf dem dritten Platz:']),
  2: lines('hype', ['Platz zwei! Ganz knapp vorbei:', 'Auf dem zweiten Platz:']),
};
export const WINNER = lines('drama', ['Und gewonnen hat … mit dem besten Bauch des Abends …', 'Und Platz eins … der Bauch des Abends … ist …']);
export const FINALE = lines('cheer', [
  'Applaus, Applaus! Das nenne ich Bauchgefühl! Danke fürs Mitspielen, und bis zum nächsten Mal!',
  'Glückwunsch! Alle anderen: Hört öfter auf euren Bauch! Es war mir ein Fest!',
]);
export const FINALE_TIE = lines('cheer', ['Gleichstand ganz oben! Den Pokal müsst ihr euch teilen. Glückwunsch! Bis zum nächsten Mal!']);

export const FINALE_LINE: Line = { text: FINALE_CARD.text, mood: 'hype' };
export const MINORITY_LINE: Line = { text: MINORITY_CARD.text, mood: 'hype' };
export const SOLO_LINE: Line = { text: SOLO_CARD.text, mood: 'explain' };
export const SOLO_AGAIN_LINE: Line = { text: SOLO_AGAIN.text, mood: 'explain' };

/** The rules of every round type at every speed, card by card */
export function explainLines(): Line[] {
  return ROUND_TYPES.flatMap(type => TEMPOS.flatMap(tempo => explainCards(type, tempo).map(c => ({ text: c.text, mood: 'explain' as Mood }))));
}

/** Every fixed line, each once */
export function allLines(): Line[] {
  const all = [
    ...WELCOME, ...Object.values(ANNOUNCE).flat(), ...Object.values(REMINDER).flat(), ...FIRST_ROUND, ...explainLines(),
    FINALE_LINE, MINORITY_LINE, SOLO_LINE, SOLO_AGAIN_LINE,
    ...CLUE_GO, ...SLIDE_GO, ...NO_CLUE, ...SCALE_FLAGS, ...Object.values(SCALE_RESULT).flat(),
    ...WHO_GO, ...WHO_GUESSES, ...Object.values(WHO_RESULT).flat(),
    ...Object.values(BLITZ_RESULT).flat(),
    ...RANK_GO, ...RANK_REVEAL, ...RANK_FIRST, ...Object.values(RANK_RESULT).flat(),
    ...ALL_DONE, ...TIME_UP, ...Object.values(STANDINGS).flat(),
    ...AWARDS, ...PLACE[3], ...PLACE[2], ...WINNER, ...FINALE, ...FINALE_TIE,
  ];
  return [...new Map(all.map(l => [l.text, l])).values()];
}
