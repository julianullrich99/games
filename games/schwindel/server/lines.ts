import { FINALE_FACTOR, type AwardId, type RoundType } from '../shared/types';
import { inWords } from '../shared/explain';

/*
 * Everything Ronny says besides the explanations (shared/explain.ts). All of it is voiced ahead of
 * time (scripts/gen-voice.mjs --game schwindel), so nothing here may contain names or what players
 * wrote. The character: a cheeky show host who plays the hard-boiled detective tonight and
 * doesn't quite pull it off. Teases, never mean.
 */

/** How the voice should sound (gen-voice.mjs) */
export type Mood = 'hype' | 'question' | 'explain' | 'drama' | 'cheer' | 'pity' | 'tease';
export interface Line { text: string; mood: Mood }

const lines = (mood: Mood, texts: string[]): Line[] => texts.map(text => ({ text, mood }));

export const WELCOME = lines('hype', [
  'Es ist Nacht. Es regnet. Und einer von euch lügt. Ach was, ihr lügt alle! Willkommen bei Schwindel!',
  'Guten Abend, ihr Verdächtigen! Willkommen bei Schwindel! Ich bin euer Ermittler, und ich traue hier keinem!',
  'Türen zu, Licht aus, Lampe an! Willkommen bei Schwindel! Keiner verlässt den Raum. Außer für Chips.',
]);

/** Right after the welcome: how the evening runs */
export const HOUSE_RULE: Line = {
  text: `Eine Regel gilt den ganzen Abend: Was ihr sagt, sagt ihr laut. Was geheim ist, steht auf dem Handy. Also: nicht spicken! Und die letzte Runde zählt ${FINALE_FACTOR === 2 ? 'doppelt' : `${inWords(FINALE_FACTOR)}fach`}.`,
  mood: 'explain',
};

export const ROUND_ANNOUNCE: Record<RoundType, Line[]> = {
  clueless: lines('hype', [
    'Der nächste Fall: Ahnungslos! Irgendwer hier hat keinen blassen Schimmer.',
    'Ahnungslos! Heute wird Nichtwissen endlich bestraft.',
  ]),
  lies: lines('hype', [
    'Der nächste Fall: Zwei Wahrheiten, eine Lüge!',
    'Zwei Wahrheiten, eine Lüge! Jetzt kommt alles raus. Na ja, fast alles.',
    'Lügendetektor an! Hier kommt: Zwei Wahrheiten, eine Lüge!',
  ]),
  expert: lines('hype', [
    'Der nächste Fall: Der falsche Experte!',
    'Kittel an, Brille auf: Hier kommt der falsche Experte!',
  ]),
};

/** The type comes again: one sentence instead of the whole explanation. True for every variant. */
export const REMINDER: Record<RoundType, Line[]> = {
  clueless: lines('explain', [
    'Ihr kennt das: ein Wort laut sagen, das passt, aber nicht zu viel verrät. Und danach wird angeklagt!',
    'Kurz und knapp: Handy lesen, ein Wort laut sagen, Verdächtige anklagen.',
  ]),
  lies: lines('explain', [
    'Ihr wisst Bescheid: Findet bei jedem im Kreuzverhör die eine gelogene Aussage!',
  ]),
  expert: lines('explain', [
    'Ihr kennt das: Zwei Experten erklären Unsinn, und alle anderen suchen die Schmuggelwörter.',
  ]),
};

export const FINALE_ANNOUNCE = lines('drama', [
  'Der letzte Fall des Abends. Das Finale! Ab jetzt zählt jeder Punkt doppelt.',
  'Das ist das Finale! Alle Punkte zählen doppelt. Jetzt kann noch jeder gewinnen!',
]);

// ── clueless ────────────────────────────────────────────────────────────────

export const SECRET = lines('drama', [
  'Schaut jetzt auf euer Handy. Aber unauffällig!',
  'Handy hoch, Pokerface auf! Lest euer geheimes Wort.',
]);
export const SPEAK_START = lines('question', [
  'Alle wissen Bescheid. Na ja, fast alle. Wer im Licht steht, fängt an!',
  'Dann wollen wir mal hören! Ein Wort, bitte. Nur eins!',
]);
export const SECOND_PASS = lines('tease', [
  'Zweiter Durchgang! Jetzt bitte ein neues Wort. Nachplappern gilt nicht!',
  'Noch ein Wort von jedem! Und diesmal schaue ich ganz genau hin.',
]);
export const VOTE_CLUELESS = lines('question', [
  'Genug geredet! Wer hat hier keine Ahnung? Stimmt ab!',
  'Zeit für die Gegenüberstellung! Auf wen zeigt euer Finger?',
  'Na, wer hat da komisch geguckt? Handys raus, abstimmen!',
]);
export const TALLY = lines('drama', [
  'Die Stimmen sind da. Und es sieht nicht gut aus. Für irgendjemanden.',
  'Oh, oh, oh. Da schwitzt aber jemand.',
]);
export const ACCUSED = lines('drama', [
  'Ihr klagt an! Aber liegt ihr auch richtig?',
  'Hauptverdacht! Die Lampe brennt. Und die Wahrheit ist …',
]);
export const CAUGHT = lines('cheer', [
  'Erwischt! Keinen blassen Schimmer, aber genickt wie ein Profi!',
  'Jawoll, überführt! Das Pokerface müssen wir noch üben.',
  'Erwischt! Der Fall ist gelöst!',
]);
export const ESCAPED = lines('tease', [
  'Oh nein! Unschuldig verdächtigt! Und der Ahnungslose ist über alle Berge!',
  'Reingelegt! Da hatte jemand null Ahnung und keiner hat es gemerkt!',
]);
/** Two clueless players: both caught, both gone, or one of each */
export const BOTH_CAUGHT = lines('cheer', [
  'Beide erwischt! Doppelte Handschellen, bitte!',
]);
export const BOTH_ESCAPED = lines('tease', [
  'Beide entwischt! Da frage ich mich, wer hier wirklich ahnungslos ist!',
]);
export const SPLIT = lines('tease', [
  'Einen habt ihr! Aber der andere ist entwischt!',
]);
export const NO_VOTES = lines('pity', [
  'Keine einzige Anklage? Mit euch löse ich nie einen Fall.',
]);
export const LAST_CHANCE = lines('drama', [
  'Aber halt! Es gibt noch eine letzte Chance: Wie lautet das geheime Wort?',
  'Moment! Wer jetzt das richtige Wort antippt, rettet sich noch Punkte.',
]);
export const WORD_RIGHT = lines('cheer', [
  'Richtig! Doch noch den Kopf aus der Schlinge gezogen!',
  'Treffer! So ahnungslos war das gar nicht!',
]);
export const WORD_WRONG = lines('pity', [
  'Falsch! Das wird eine lange Nacht in der Zelle.',
  'Knapp daneben ist auch vorbei. Abführen!',
]);
export const WORD_SHOWN = lines('tease', [
  'Und das war das Wort. Hättest du mal gefragt!',
]);

// ── lies ────────────────────────────────────────────────────────────────────

export const TOPIC_INTRO = lines('question', ['Hier kommt euer Thema!', 'Ich habe da ein Thema für euch!']);
export const WRITE_GO = lines('hype', [
  'Schreibt! Zwei Wahrheiten, eine Lüge. Und lügt bitte mit Stil!',
  'Los geht’s! Die beste Lüge klingt langweilig. Kleiner Tipp vom Profi.',
]);
/** The statements were written earlier in the match */
export const OLD_DOSSIERS = lines('tease', [
  'Ihr müsst nichts mehr schreiben. Eure Aussagen von vorhin liegen noch auf meinem Schreibtisch!',
]);
export const HOTSEAT_FIRST = lines('question', [
  'Der erste Verdächtige bitte! Welche dieser Aussagen ist gelogen?',
  'Ab ins Kreuzverhör! Drei Aussagen, eine Lüge. Findet sie!',
  'Lampe an, Akte auf! Wo steckt die Lüge?',
]);
export const HOTSEAT_NEXT = lines('question', [
  'Der Nächste bitte! Was davon ist gelogen?',
  'Nächste Akte! Eine Aussage stinkt. Welche?',
  'Weiter geht’s im Kreuzverhör! Tippt auf die Lüge!',
  'Na, das klingt ja alles sehr glaubwürdig. Nicht.',
  'Drei Aussagen, ein Schwindel. Wer riecht ihn?',
]);
export const LIES_IN = lines('drama', [
  'Mal sehen, wem ihr auf den Leim geht …',
  'Trommelwirbel, bitte!',
]);
export const LIE_FOOLED_ALL = lines('cheer', [
  'Gelogen! Und niemand hat es gemerkt! Eine Glanzleistung!',
  'Alle reingefallen! Das war Schwindel in Vollendung!',
]);
export const LIE_FOUND_ALL = lines('pity', [
  'Alle haben es gewusst! Deine Nase wächst ja schon!',
  'Durchschaut! Von allen! Das Lügen üben wir noch mal.',
  'Das war wohl nichts. So durchsichtig wie ein Duschvorhang!',
]);
export const LIE_MIXED = lines('tease', [
  'Gelogen! Einige haben es gerochen, andere sind voll reingetappt.',
  'Das war die Lüge! Die anderen beiden stimmen wirklich. Das macht mir mehr Sorgen.',
  'Frech gelogen! Und beim Rest will ich keine Einzelheiten wissen.',
]);
export const NO_STATEMENTS = lines('pity', [
  'Keine einzige fertige Akte? Dann machen wir eben ohne euch weiter.',
]);

// ── expert ──────────────────────────────────────────────────────────────────

export const TERM_INTRO = lines('question', [
  'Und hier ist der Fachbegriff!',
  'Das hier steht heute auf dem Lehrplan!',
  'Dieses Wort kennt wirklich jeder. Oder?',
]);
export const PREP = lines('tease', [
  'Experten, schaut auf eure Schmuggelwörter und denkt euch was aus!',
  'Experten, sortiert eure Gedanken. Falls welche da sind.',
]);
export const EXPERT_ONE = lines('hype', [
  'Expertenmeinung Nummer eins, bitte! Und alle anderen: gut zuhören!',
  'Die Bühne ist frei für die erste Koryphäe!',
]);
export const EXPERT_TWO = lines('hype', [
  'Aha. Sehr aufschlussreich. Und nun die zweite Expertenmeinung!',
  'Danke, ich bin jetzt dümmer als vorher. Die zweite Fachkraft, bitte!',
]);
export const VOTE_EXPERT = lines('question', [
  'Wem habt ihr den Quatsch eher geglaubt? Und was klang verdächtig nach Schmuggelware?',
  'Jetzt seid ihr dran: Wer war überzeugender? Und welche Wörter waren geschmuggelt?',
]);
export const EXPERT_TALLY = lines('drama', [
  'Die Wissenschaft hat abgestimmt …',
]);
export const EXPERT_WINNER = lines('cheer', [
  'Was für eine Koryphäe! Ich hätte sofort unterschrieben!',
  'Überzeugend gelogen! Der Doktortitel ist in der Post!',
  'Gewonnen! Ab heute dürfen Sie das auch unterrichten.',
]);
export const EXPERT_TIE = lines('tease', [
  'Gleichstand! Zwei Experten, null Ahnung, gleich viel Applaus!',
]);
export const EXPERT_NO_VOTES = lines('pity', [
  'Keine Stimme für niemanden. Die Wissenschaft ist enttäuscht.',
]);
export const SUITCASE_FIRST = lines('question', [
  'Koffer auf! Was wurde hier geschmuggelt?',
  'Dann schauen wir mal in den ersten Koffer!',
]);
export const SUITCASE_SECOND = lines('question', [
  'Und jetzt der zweite Koffer!',
]);
export const EXPERT_VOID = lines('pity', [
  'Uns sind die Experten abhandengekommen. Fachkräftemangel! Weiter geht’s.',
]);

// ── In between ──────────────────────────────────────────────────────────────

export const ALL_DONE = lines('cheer', [
  'Alle fertig! Sehr verdächtig.',
]);
export const TIME_UP = lines('tease', [
  'Zeit abgelaufen! Ausreden zählen nicht.',
  'Schluss! Finger weg vom Handy, Hände hinter den Kopf!',
]);
export const STANDINGS = {
  /** Someone new leads */
  lead: lines('hype', [
    'Wir haben eine neue Nummer eins auf der Fahndungsliste!',
    'Führungswechsel! Da hat sich jemand ganz nach oben geschwindelt!',
  ]),
  close: lines('drama', [
    'Das ist ja hauchdünn da oben!',
  ]),
  normal: lines('hype', [
    'So steht es in den Akten!',
    'Ein Blick auf die Fahndungsliste!',
    'Zwischenstand! Noch ist kein Fall verloren.',
  ]),
};

export const AWARDS_INTRO = lines('hype', [
  'Das war’s, die Akten sind geschlossen! Und jetzt gibt es Orden!',
]);
export const PLACE_THREE = lines('hype', ['Auf Platz drei der Meistgesuchten …', 'Platz drei! Ein kleiner Gauner mit Potenzial!']);
export const PLACE_TWO = lines('drama', ['Platz zwei! So nah dran am perfekten Verbrechen …', 'Auf Platz zwei. Knapp vorbei am großen Coup …']);
export const CHAMPION = lines('cheer', [
  'Und hier ist er, der größte Schwindel des Abends! Platz eins! Applaus, Applaus! Und haltet eure Geldbörsen fest!',
  'Platz eins! Schuldig in allen Punkten! Und Punkte sind hier ja was Gutes! Herzlichen Glückwunsch!',
]);
export const CHAMPIONS = lines('cheer', [
  'Und Platz eins geht an mehrere! Eine ganze Schwindlerbande! Herzlichen Glückwunsch!',
]);

/** Labels of the special awards (shown, not spoken) */
export const AWARD_IDS: AwardId[] = ['fooled', 'found', 'smuggled', 'escaped', 'suspected'];

/** Every fixed line (for the voice generator and the tests) */
export function fixedLines(): Line[] {
  return [
    WELCOME, [HOUSE_RULE], ...Object.values(ROUND_ANNOUNCE), ...Object.values(REMINDER), FINALE_ANNOUNCE,
    SECRET, SPEAK_START, SECOND_PASS, VOTE_CLUELESS, TALLY, ACCUSED, CAUGHT, ESCAPED, BOTH_CAUGHT, BOTH_ESCAPED, SPLIT, NO_VOTES, LAST_CHANCE, WORD_RIGHT, WORD_WRONG, WORD_SHOWN,
    TOPIC_INTRO, WRITE_GO, OLD_DOSSIERS, HOTSEAT_FIRST, HOTSEAT_NEXT, LIES_IN, LIE_FOOLED_ALL, LIE_FOUND_ALL, LIE_MIXED, NO_STATEMENTS,
    TERM_INTRO, PREP, EXPERT_ONE, EXPERT_TWO, VOTE_EXPERT, EXPERT_TALLY, EXPERT_WINNER, EXPERT_TIE, EXPERT_NO_VOTES, SUITCASE_FIRST, SUITCASE_SECOND, EXPERT_VOID,
    ALL_DONE, TIME_UP, ...Object.values(STANDINGS), AWARDS_INTRO, PLACE_THREE, PLACE_TWO, CHAMPION, CHAMPIONS,
  ].flat();
}
