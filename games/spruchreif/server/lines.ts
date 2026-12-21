import { spokenExplain } from '../shared/explain';
import { ROUND_TYPES, type RoundType } from '../shared/types';

/*
 * Everything the moderator can say. All of it is voiced ahead of time (scripts/gen-voice.mjs),
 * so nothing here may depend on what players write or how they are called: the show only
 * says lines from this file and the prompts of the packs.
 * The character: a cheeky, over-the-top TV show host who loves his audience and teases them,
 * never mean.
 */

/** How the voice should sound; gen-voice.mjs turns each into speaking instructions */
export type Mood = 'hype' | 'question' | 'explain' | 'drama' | 'cheer' | 'pity' | 'tease';

export interface Line { text: string; mood: Mood }

const lines = (mood: Mood, texts: string[]): Line[] => texts.map(text => ({ text, mood }));

export const WELCOME = lines('hype', [
  'Meine Damen und Herren, liebe Couchpotatoes: Willkommen bei Spruchreif! Der Show, bei der Freundschaften auf die Probe gestellt werden. Handys raus, Gehirn an!',
  'Guten Abend und herzlich willkommen bei Spruchreif! Ich bin euer Moderator, und ihr seid heute Abend meine Kandidaten. Keine Sorge, es tut nur ein bisschen weh.',
  'Ja, hallo! Hier ist Spruchreif, die einzige Show, bei der Humor Punkte bringt. Na ja, bei manchen von euch wird es knapp. Los geht’s!',
  'Willkommen, willkommen, willkommen bei Spruchreif! Schnallt euch an, schaut auf eure Handys und vergesst nicht: Ich sehe alles.',
  'Einen wunderschönen guten Abend! Hier ist Spruchreif, und ich verspreche euch: Heute wird gelacht, gelogen und gnadenlos abgestimmt!',
  'Licht an, Kameras an, Handys an! Willkommen bei Spruchreif, der Show, die eure Freundschaften testet.',
  'Herzlich willkommen, liebe Kandidaten! Heute zeigt sich, wer hier wirklich witzig ist. Ich habe da so meine Vermutungen.',
]);

/** Said before the explanation (or alone, when the round type was explained before) */
export const ROUND_ANNOUNCE: Record<RoundType, Line[]> = {
  herd: lines('hype', [
    'Auf geht’s zum Herdentrieb! Muh!',
    'Und jetzt: Herdentrieb! Denkt wie alle anderen. Ich weiß, das fällt manchen leichter.',
    'Herdentrieb! Jetzt zählt nicht Originalität, sondern Gruppenzwang.',
    'Zeit für den Herdentrieb! Wer mit der Masse schwimmt, gewinnt.',
    'Herdentrieb! Heute ist Mitläufer sein ausnahmsweise mal eine Tugend.',
  ]),
  duel: lines('hype', [
    'Und jetzt wird es ernst: das Punchline-Duell!',
    'Es ist Zeit für das Punchline-Duell! Zeigt mir, was ihr draufhabt!',
    'Punchline-Duell! Zwei Antworten, ein Sieger, null Gnade!',
    'Ring frei für das Punchline-Duell! Wer hat den besseren Spruch?',
    'Punchline-Duell! Jetzt trennt sich die Comedy-Spreu vom Weizen.',
  ]),
  bluff: lines('hype', [
    'Weiter geht’s mit dem Bluff-Quiz! Jetzt wird gelogen, dass sich die Balken biegen.',
    'Bluff-Quiz! Lügen ist ausdrücklich erlaubt. Sagt aber bitte nicht eurer Mutter, dass ihr das hier gelernt habt.',
    'Und jetzt: das Bluff-Quiz! Wer am besten flunkert, gewinnt.',
    'Bluff-Quiz! Pokerface aufsetzen, Leute.',
    'Das Bluff-Quiz! Ab jetzt glaube ich euch kein Wort mehr.',
  ]),
  mostLikely: lines('hype', [
    'Das große Finale: Wer würde am ehesten?',
    'Finale! Wer würde am ehesten? Jetzt erfahrt ihr, was eure Freunde wirklich von euch denken.',
    'Und zum Schluss: Wer würde am ehesten? Bitte bleibt danach trotzdem befreundet.',
    'Wer würde am ehesten? Jetzt wird es persönlich!',
    'Die Runde der Wahrheit: Wer würde am ehesten? Keine Sorge, ist alles nur Spaß. Meistens.',
  ]),
};

/** Round explanations: the same sentences the TV shows (shared/explain.ts) */
export const EXPLAIN: Record<RoundType, Line> = Object.fromEntries(
  ROUND_TYPES.map(type => [type, { text: spokenExplain(type), mood: 'explain' as Mood }]),
) as Record<RoundType, Line>;

export const MULTIPLIER: Record<string, Line> = {
  '1.5': { text: 'Achtung: In dieser Runde gibt es anderthalbfache Punkte!', mood: 'hype' },
  '2': { text: 'Und aufgepasst: Diese Runde zählt doppelt!', mood: 'hype' },
  '3': { text: 'Festhalten: In dieser Runde gibt es dreifache Punkte! Jetzt kann noch alles passieren!', mood: 'hype' },
};

/** Start of a duel pass: everyone writes */
export const DUEL_WRITE = lines('hype', [
  'Ab ans Handy! Schreibt was richtig Lustiges.',
  'Eure Aufgaben sind auf dem Handy. Seid lustig. Oder wenigstens schnell.',
  'Jetzt seid ihr dran: schreibt, was das Zeug hält!',
  'Daumen warm machen und los!',
  'Die Bühne gehört euch. Also, das Handy. Schreibt!',
  'Kreativität, bitte! Ich will lachen!',
  'Los geht’s! Und denkt dran: Flachwitze sind auch Witze.',
]);

export const TIME_UP = lines('tease', [
  'Zeit ist um!',
  'Und Stifte weg! Ach so, ihr habt ja Handys.',
  'Die Zeit ist abgelaufen. Wer jetzt noch tippt, tippt ins Leere.',
  'Schluss, aus, vorbei!',
  'Und das war’s! Finger weg vom Handy!',
  'Ding, ding, ding! Die Zeit ist rum.',
  'Zeit abgelaufen! Ich hoffe, ihr habt was Gutes geschrieben.',
]);

export const VOTE_CALL = lines('question', [
  'Was ist lustiger?',
  'Na, was findet ihr besser?',
  'Abstimmen! Welche Antwort gewinnt?',
  'Jetzt ihr: Welche ist lustiger?',
  'Ihr seid die Jury! Welche gefällt euch besser?',
  'Zwei Antworten, eine Wahl. Abstimmen, bitte!',
  'Links oder rechts? Entscheidet euch!',
]);

export const DUEL_RESULT = {
  normal: lines('cheer', [
    'Ein klarer Sieger!',
    'Das Publikum hat entschieden!',
    'Applaus, Applaus!',
    'Ganz ehrlich: Ich hätte genauso gestimmt.',
    'Und da haben wir unseren Sieger!',
    'Das Volk hat gesprochen!',
    'Verdient gewonnen, würde ich sagen.',
  ]),
  close: lines('drama', [
    'Uiuiui, das war knapp!',
    'Kopf an Kopf! Das ist ja spannender als jeder Krimi.',
    'Fast unentschieden. Da hat jede Stimme gezählt!',
    'Hauchdünn! Das war ein Fotofinish.',
  ]),
  sweep: lines('cheer', [
    'Alle Stimmen! Volltreffer! Das gibt den Bonus!',
    'Einstimmig! Das ist Spruchreif!',
    'Wahnsinn, alle Stimmen für eine Antwort! Die andere Seite tut mir fast leid.',
    'Komplett abgeräumt! So sieht ein K.-o.-Sieg aus!',
    'Alle für einen! Was für ein Triumph!',
  ]),
  none: lines('pity', [
    'Keine einzige Stimme. Habt ihr geschlafen?',
    'Niemand hat abgestimmt. Ich nehme das persönlich.',
  ]),
};

export const WHO_WROTE = lines('question', [
  'Und jetzt ratet mal: Wer hat das geschrieben?',
  'Wer steckt hinter dieser Antwort?',
  'Na? Wer von euch war das?',
  'Wer war’s? Raus mit der Sprache!',
  'Ich hätte da einen Verdacht. Ihr auch?',
]);

export const AUTHORS = lines('drama', [
  'Und jetzt lüften wir das Geheimnis: Hier sind die Autoren!',
  'Masken runter! So, das habt ihr also geschrieben.',
  'Die Stunde der Wahrheit: Wer hat was geschrieben?',
]);

export const HERD_RESULT = {
  majority: lines('cheer', [
    'Die Herde hat gesprochen! Muh!',
    'Da sind sich ja fast alle einig. Wie langweilig. Und wie schön!',
    'Großartig, ihr denkt wie eine Person. Das ist ein bisschen gruselig.',
    'Muh! Ich höre die Herde muhen!',
    'Gleich und gleich gesellt sich gern. Punkte für die Herde!',
    'Herdentier, wohin man schaut!',
  ]),
  scattered: lines('pity', [
    'Jeder hat was anderes geschrieben. Das ist keine Herde, das ist ein Sauhaufen.',
    'Null Übereinstimmung. Ihr seid echte Individualisten. Leider gibt es dafür keine Punkte.',
    'Da ist die Herde wohl in alle Richtungen davongelaufen.',
  ]),
};

export const BLUFF_PICK = lines('question', [
  'Und jetzt: Welche Antwort ist die echte?',
  'Eine davon ist wahr. Der Rest ist gelogen. Von euch. Findet die Wahrheit!',
  'Wahrheit oder Lüge? Tippt auf die echte Antwort!',
  'Lasst euch nicht reinlegen! Welche Antwort stimmt?',
  'Augen auf! Nur eine davon ist echt.',
]);

export const BLUFF_REVEAL = {
  lie: lines('tease', [
    'Gelogen!',
    'Erwischt! Das war eine Lüge.',
    'Ha! Reingefallen. Das war geflunkert.',
    'Glatt gelogen. Und ich muss sagen: nicht schlecht!',
    'Reingelegt! Das hat sich jemand ausgedacht.',
    'Falsch! Aber schön gelogen.',
    'Nope! Das war ein Bluff.',
  ]),
  nobody: lines('pity', [
    'Darauf ist keiner reingefallen. Schade um die Mühe.',
    'Diese Lüge wollte niemand haben.',
    'Die hat keiner geglaubt. Zu Recht.',
  ]),
  decoy: lines('tease', [
    'Die war von mir! Ich kann nämlich auch lügen.',
    'Ätsch, die hab ich mir ausgedacht!',
  ]),
  truth: lines('drama', [
    'Und die Wahrheit ist …',
    'Trommelwirbel … die echte Antwort ist …',
    'Und jetzt die Wahrheit …',
    'Die echte Antwort lautet …',
  ]),
};

export const BLUFF_RESULT = lines('cheer', [
  'Die Lügen sind gezählt, die Punkte verteilt!',
  'Was für ein Haufen Schwindler. Ich bin stolz auf euch!',
  'Merkt euch, wer hier so gut lügen kann.',
  'Und schon wieder haben sich ein paar reinlegen lassen!',
  'Lügen haben kurze Beine. Aber hier bringen sie Punkte.',
]);

export const MOST_LIKELY_RESULT = {
  clear: lines('tease', [
    'Das Ergebnis ist eindeutig!',
    'Überrascht das irgendwen? Mich jedenfalls nicht.',
    'Glückwunsch zum neuen Titel! Ob das ein Kompliment ist, entscheidet ihr selbst.',
    'Die Mehrheit hat entschieden. Keine Widerrede!',
    'Tja, das sieht die Gruppe wohl so.',
    'Ich sag nichts. Aber die Stimmen sagen alles.',
  ]),
  tie: lines('drama', [
    'Gleichstand! Die Titel werden geteilt.',
    'Unentschieden! Da können sich gleich mehrere angesprochen fühlen.',
    'Zwei Kandidaten, gleich viele Stimmen. Herzlichen Glückwunsch, ihr beiden!',
  ]),
};

/** Between two prompts of a round */
export const NEXT_QUESTION = lines('hype', [
  'Nächste Frage!',
  'Weiter geht’s!',
  'Auf zur nächsten!',
  'Und gleich noch eine!',
  'Ihr kennt das Spiel. Nächste Frage!',
  'Keine Pause für die Kandidaten! Weiter!',
  'Noch eine? Na klar!',
]);

/** After a herd prompt: answer now */
export const HERD_GO = lines('hype', [
  'Schreibt, was die anderen wohl schreiben!',
  'Denkt an die Herde!',
  'Was würden alle sagen?',
  'Nicht zu kreativ werden!',
  'Folgt der Herde!',
]);

/** After a bluff prompt: write a lie */
export const BLUFF_GO = lines('tease', [
  'Erfindet eine Antwort, die echt klingt!',
  'Jetzt wird gelogen! Aber glaubwürdig, bitte.',
  'Denkt euch was aus, das die anderen glauben!',
  'Lügt, dass sich die Balken biegen!',
  'Wer weiß es? Und wer schwindelt am besten?',
]);

/** After a who-would-most-likely prompt: vote */
export const MOST_LIKELY_GO = lines('tease', [
  'Tippt auf die Person!',
  'Na, wer fällt euch da ein?',
  'Zeigt mit dem Finger drauf! Also, auf dem Handy.',
  'Ehrlich sein!',
  'Ihr wisst genau, wer gemeint ist.',
]);

/** Everyone answered before the time ran out */
export const ALL_DONE = lines('cheer', [
  'Alle fertig! Ihr seid ja schnell heute.',
  'Das ging fix!',
  'Alle haben geantwortet. Vorbildlich!',
  'Zack, fertig! So mag ich das.',
  'Schneller als die Polizei erlaubt!',
]);

/** Before the next round (after the first) */
export const ROUND_END = lines('hype', [
  'Das war die Runde! Weiter geht’s mit der nächsten.',
  'Runde vorbei! Ein kurzer Blick auf die Punkte, und dann geht’s weiter.',
  'Ihr schlagt euch wacker! Auf in die nächste Runde.',
  'So, durchatmen. Die nächste Runde wartet schon.',
  'Die Punkte sind verteilt. Aber noch ist nichts entschieden!',
]);

/** Before the last round */
export const LAST_ROUND = lines('drama', [
  'Achtung, jetzt kommt die letzte Runde!',
  'Letzte Runde! Jetzt geht es um alles!',
  'Die letzte Runde! Wer jetzt patzt, hat verloren.',
]);

export const FINALE = lines('cheer', [
  'Das war Spruchreif! Und der Gewinner ist … Applaus, Applaus! Ihr wart großartig. Na ja, fast alle.',
  'Und damit ist die Show vorbei! Hier ist der Sieger! Herzlichen Glückwunsch, und allen anderen: nächstes Mal wird’s besser.',
  'Schluss, aus, Spruchreif! Der Sieger steht fest! Danke, dass ihr dabei wart, ihr wart ein fantastisches Publikum!',
]);

/** Every fixed line (for the voice generator) */
export function allLines(): Line[] {
  return [
    ...WELCOME,
    ...Object.values(ROUND_ANNOUNCE).flat(),
    ...Object.values(EXPLAIN),
    ...Object.values(MULTIPLIER),
    ...DUEL_WRITE,
    ...TIME_UP,
    ...VOTE_CALL,
    ...Object.values(DUEL_RESULT).flat(),
    ...WHO_WROTE,
    ...AUTHORS,
    ...Object.values(HERD_RESULT).flat(),
    ...BLUFF_PICK,
    ...Object.values(BLUFF_REVEAL).flat(),
    ...BLUFF_RESULT,
    ...Object.values(MOST_LIKELY_RESULT).flat(),
    ...NEXT_QUESTION,
    ...HERD_GO,
    ...BLUFF_GO,
    ...MOST_LIKELY_GO,
    ...ALL_DONE,
    ...ROUND_END,
    ...LAST_ROUND,
    ...FINALE,
  ];
}

// ── Prompts read aloud ──────────────────────────────────────────────────────

/** Read-out of a fill-in-the-gap prompt: a gap inside the sentence becomes "Dings", one at the end a pause */
export function spokenGap(text: string): string {
  const gap = /_{2,}|…|\.\.\./g;
  return text
    .replace(new RegExp(`\\s*(?:${gap.source})[\\s.?!:]*$`), '\u0000')
    .replace(gap, ' Dings ')
    .replace('\u0000', ' ...')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * How the moderator reads a prompt (from the pack's text, before {player} is filled in):
 * names can't be voiced ahead of time, so {player} is read as "Dings" (the TV shows the name).
 */
export function spokenPrompt(type: RoundType, template: string): string {
  const text = template.replaceAll('{player}', 'Dings');
  if (type === 'mostLikely') return `Wer würde am ehesten ${text}?`;
  if (type === 'duel' || type === 'bluff') return spokenGap(text);
  return text;
}
