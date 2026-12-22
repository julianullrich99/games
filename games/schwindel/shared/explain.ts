import { POINTS, SECONDS, SMUGGLE_WORDS, STATEMENTS, type ExplainVariant, type RoundType } from './types';

/*
 * How each round works, step by step. `spoken` is exactly what the moderator says, `title` is
 * the same thing in a few words for the TV card and the phone (English: cardsEn below). Every number comes from the
 * constants in types.ts, so what he says is what the engine does. He speaks German only, like the packs.
 */

export interface ExplainStep {
  /** Stage prop on the TV card */
  icon: string;
  title: string;
  spoken: string;
  /** Points, shown as chips */
  points?: Array<{ n: number; for: string }>;
}

const NUMBERS: Record<number, string> = {
  1: 'ein', 2: 'zwei', 3: 'drei', 4: 'vier', 5: 'fünf', 6: 'sechs', 8: 'acht', 10: 'zehn', 15: 'fünfzehn', 20: 'zwanzig',
  25: 'fünfundzwanzig', 30: 'dreißig', 45: 'fünfundvierzig', 60: 'sechzig', 75: 'fünfundsiebzig', 90: 'neunzig',
};
export function inWords(n: number): string {
  const word = NUMBERS[n];
  if (!word) throw new Error(`no German word for ${n}`);
  return word;
}
/** "ein Punkt", "drei Punkte" */
export const pts = (n: number) => `${inWords(n)} ${n === 1 ? 'Punkt' : 'Punkte'}`;
/** accusative: "einen Punkt" */
const ptsAcc = (n: number) => (n === 1 ? 'einen Punkt' : pts(n));

export function explainSteps(type: RoundType, v: ExplainVariant): ExplainStep[] {
  if (type === 'clueless') {
    const two = v.clueless === 2;
    return [
      {
        icon: '🤫',
        title: two ? 'Alle kennen das geheime Wort. Bis auf zwei!' : 'Alle kennen das geheime Wort. Bis auf einen!',
        spoken: two
          ? 'Alle bekommen dasselbe geheime Wort aufs Handy. Alle, bis auf zwei: Die sind ahnungslos und kennen nur die Kategorie.'
          : 'Alle bekommen dasselbe geheime Wort aufs Handy. Alle, bis auf einen: Der ist ahnungslos und kennt nur die Kategorie.',
      },
      {
        icon: '🗣️',
        title: v.passes === 2 ? 'Reihum ein Wort laut sagen. Zweimal!' : 'Reihum ein Wort laut sagen. Einmal!',
        spoken: `Dann seid ihr reihum dran: Wer im Scheinwerferlicht steht, sagt laut genau ein Wort dazu und tippt auf Fertig. Ihr habt jeweils ${inWords(SECONDS.speak)} Sekunden, und es gibt ${v.passes === 2 ? 'zwei Durchgänge' : 'einen Durchgang'}.`,
      },
      {
        icon: '🎭',
        title: 'Zu deutlich? Hilft dem Ahnungslosen. Zu vage? Verdächtig!',
        spoken: 'Aber Vorsicht! Zu deutlich, und ihr verratet das Wort. Zu vage, und ihr macht euch selbst verdächtig.',
      },
      {
        icon: '👉',
        title: two ? 'Tippt auf zwei Verdächtige!' : 'Wer ist ahnungslos? Stimmt ab!',
        spoken: two
          ? `Danach tippt jeder auf dem Handy auf zwei Verdächtige. Ihr habt ${inWords(SECONDS.voteClueless)} Sekunden. Die zwei mit den meisten Stimmen sind überführt, auch bei Gleichstand.`
          : `Danach stimmt ihr auf dem Handy ab, wer ahnungslos ist. Ihr habt ${inWords(SECONDS.voteClueless)} Sekunden. Wer die meisten Stimmen bekommt, ist überführt, auch bei Gleichstand.`,
      },
      {
        icon: '💰',
        title: 'Das gibt es zu holen',
        spoken: `Jeder richtige Verdacht bringt ${ptsAcc(POINTS.spotted)}. ${two ? 'Kommt ein Ahnungsloser' : 'Kommt der Ahnungslose'} davon, kassiert er ${pts(POINTS.escaped)}. Wird er erwischt, darf er das Wort noch erraten und rettet sich ${pts(POINTS.guessed)}.`,
        points: [{ n: POINTS.spotted, for: 'richtiger Verdacht' }, { n: POINTS.escaped, for: 'ahnungslos entwischt' }, { n: POINTS.guessed, for: 'erwischt, aber Wort erraten' }],
      },
    ];
  }
  if (type === 'lies') {
    return [
      {
        icon: '✍️',
        title: `Schreibt ${inWords(STATEMENTS)} Aussagen über euch: zwei wahr, eine gelogen`,
        spoken: `Jetzt schreiben alle gleichzeitig ${inWords(STATEMENTS)} kurze Aussagen über sich selbst, passend zum Thema. Zwei sind wahr, eine ist gelogen.`,
      },
      {
        icon: '🤥',
        title: 'Weiße Felder: wahr. Rotes Feld: gelogen!',
        spoken: `Auf dem Handy gibt es zwei weiße Felder für die Wahrheit und ein rotes für die Lüge. Ihr habt ${inWords(SECONDS.write)} Sekunden.`,
      },
      {
        icon: '💡',
        title: 'Ab ins Kreuzverhör: Welche Aussage ist gelogen?',
        spoken: v.allSeats
          ? `Dann kommt ihr der Reihe nach ins Kreuzverhör: Alle anderen sehen eure Aussagen und tippen auf die Lüge. Dafür gibt es ${inWords(SECONDS.hotseat)} Sekunden.`
          : `Dann müssen einige von euch ins Kreuzverhör: Alle anderen sehen ihre Aussagen und tippen auf die Lüge. Dafür gibt es ${inWords(SECONDS.hotseat)} Sekunden.`,
      },
      {
        icon: '💰',
        title: 'Das gibt es zu holen',
        spoken: `Wer die Lüge findet, bekommt ${ptsAcc(POINTS.lieFound)}. Und wer im Kreuzverhör sitzt, bekommt ${ptsAcc(POINTS.fooled)} für jeden, der danebentippt.`,
        points: [{ n: POINTS.lieFound, for: 'Lüge gefunden' }, { n: POINTS.fooled, for: 'pro reingelegter Person' }],
      },
    ];
  }
  return [
    {
      icon: '🎓',
      title: 'Zwei falsche Experten, ein erfundener Fachbegriff',
      spoken: `Zwei von euch sind gleich Experten für einen Fachbegriff, den es gar nicht gibt. Sie haben ${inWords(SECONDS.prep)} Sekunden, um sich etwas auszudenken.`,
    },
    {
      icon: '🎙️',
      title: `Jeder erklärt ihn ${SECONDS.talk} Sekunden lang. Todernst!`,
      spoken: `Dann erklären sie den Begriff laut und todernst, einer nach dem anderen, jeweils ${inWords(SECONDS.talk)} Sekunden lang.`,
    },
    {
      icon: '🧳',
      title: `Jeder schmuggelt ${inWords(SMUGGLE_WORDS)} geheime Wörter hinein`,
      spoken: `Der Haken: Jeder Experte muss ${inWords(SMUGGLE_WORDS)} Schmuggelwörter von seinem Handy unauffällig einbauen. Und jedes Wort, das er gesagt hat, hakt er ab. Nur abgehakte Wörter zählen.`,
    },
    {
      icon: '🔎',
      title: 'Alle anderen: Wer war überzeugender? Was war geschmuggelt?',
      spoken: `Danach haben alle anderen auf dem Handy ${inWords(SECONDS.voteExpert)} Sekunden: Wer war überzeugender? Und welches Wort war geschmuggelt? Pro Experte habt ihr einen Tipp.`,
    },
    {
      icon: '💰',
      title: 'Das gibt es zu holen',
      spoken: `Der überzeugendere Experte bekommt ${pts(POINTS.convincing)}, bei Gleichstand bekommen beide ${ptsAcc(POINTS.convincingTie)}. Jedes Schmuggelwort, das keiner bemerkt, bringt ihm ${ptsAcc(POINTS.smuggled)}. Und jeder richtige Tipp bringt euch ${ptsAcc(POINTS.wordFound)}.`,
      points: [{ n: POINTS.convincing, for: 'überzeugender' }, { n: POINTS.smuggled, for: 'pro unbemerktem Wort' }, { n: POINTS.wordFound, for: 'Schmuggelwort entdeckt' }],
    },
  ];
}

/** The cards for the English UI, in the order of explainSteps: title and what each points chip is for */
export function cardsEn(type: RoundType, v: ExplainVariant): Array<{ title: string; points?: string[] }> {
  if (type === 'clueless') {
    const two = v.clueless === 2;
    return [
      { title: two ? 'Everybody knows the secret word. Except two!' : 'Everybody knows the secret word. Except one!' },
      { title: v.passes === 2 ? 'Take turns saying one word aloud. Twice!' : 'Take turns saying one word aloud. Once!' },
      { title: 'Too clear? Helps the clueless. Too vague? Suspicious!' },
      { title: two ? 'Tap two suspects!' : 'Who is clueless? Vote!' },
      { title: 'What you can win', points: ['right suspicion', 'clueless and got away', 'caught, but guessed the word'] },
    ];
  }
  if (type === 'lies') {
    return [
      { title: `Write ${STATEMENTS} statements about yourself: two true, one a lie` },
      { title: 'White fields: true. Red field: a lie!' },
      { title: 'Off to questioning: which statement is the lie?' },
      { title: 'What you can win', points: ['lie found', 'per person fooled'] },
    ];
  }
  return [
    { title: 'Two fake experts, one made-up term' },
    { title: `Each explains it for ${SECONDS.talk} seconds. Dead serious!` },
    { title: `Each smuggles in ${SMUGGLE_WORDS} secret words` },
    { title: 'Everybody else: who was more convincing? What was smuggled?' },
    { title: 'What you can win', points: ['more convincing', 'per unnoticed word', 'smuggled word spotted'] },
  ];
}

/** Every variant an explanation can have (for the voice clips and tests); one pass only comes with two clueless players */
export const VARIANTS: ExplainVariant[] = [
  { clueless: 1, passes: 2, allSeats: true },
  { clueless: 1, passes: 2, allSeats: false },
  { clueless: 2, passes: 2, allSeats: false },
  { clueless: 2, passes: 1, allSeats: false },
];
