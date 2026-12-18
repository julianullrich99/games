import type { Question } from '../shared/types';

/*
 * Server only: the answers must never reach the client bundle.
 * Values are commonly cited figures; "ca." where the number is rounded or measured.
 */
const q = (id: string, de: string, en: string, unitDe: string, unitEn: string, answer: number): Question => ({
  id,
  text: { de, en },
  unit: { de: unitDe, en: unitEn },
  answer,
});

export const QUESTIONS: Question[] = [
  q('eiffel', 'Wie hoch ist der Eiffelturm (mit Antennen)?', 'How tall is the Eiffel Tower (with antennas)?', 'm', 'm', 330),
  q('zugspitze', 'Wie hoch ist die Zugspitze?', 'How high is the Zugspitze?', 'm', 'm', 2962),
  q('everest', 'Wie hoch ist der Mount Everest?', 'How high is Mount Everest?', 'm', 'm', 8849),
  q('kilimanjaro', 'Wie hoch ist der Kilimandscharo?', 'How high is Mount Kilimanjaro?', 'm', 'm', 5895),
  q('koelner-dom', 'Wie hoch ist der Kölner Dom?', 'How tall is Cologne Cathedral?', 'm', 'm', 157),
  q('burj', 'Wie hoch ist der Burj Khalifa in Dubai?', 'How tall is the Burj Khalifa in Dubai?', 'm', 'm', 828),
  q('fernsehturm', 'Wie hoch ist der Berliner Fernsehturm?', 'How tall is the Berlin TV Tower?', 'm', 'm', 368),
  q('brandenburger-tor', 'Wie hoch ist das Brandenburger Tor?', 'How tall is the Brandenburg Gate?', 'm', 'm', 26),
  q('rhein', 'Wie lang ist der Rhein (ca.)?', 'How long is the Rhine (approx.)?', 'km', 'km', 1230),
  q('elbe', 'Wie lang ist die Elbe (ca.)?', 'How long is the Elbe (approx.)?', 'km', 'km', 1094),
  q('bodensee', 'Wie groß ist die Fläche des Bodensees (ca.)?', 'What is the area of Lake Constance (approx.)?', 'km²', 'km²', 536),
  q('germany-area', 'Wie groß ist Deutschland (ca.)?', 'How large is Germany (approx.)?', 'km²', 'km²', 357592),
  q('mariana', 'Wie tief ist der Marianengraben an seiner tiefsten Stelle (ca.)?', 'How deep is the Mariana Trench at its deepest point (approx.)?', 'm', 'm', 10994),
  q('earth-diameter', 'Wie groß ist der Durchmesser der Erde am Äquator (ca.)?', "What is Earth's diameter at the equator (approx.)?", 'km', 'km', 12756),
  q('moon-distance', 'Wie weit ist der Mond im Mittel von der Erde entfernt (ca.)?', 'How far away is the Moon on average (approx.)?', 'km', 'km', 384400),
  q('light-speed', 'Wie schnell ist das Licht (ca.)?', 'How fast is light (approx.)?', 'km/s', 'km/s', 299792),
  q('marathon', 'Wie lang ist ein Marathon?', 'How long is a marathon?', 'm', 'm', 42195),
  q('bones', 'Wie viele Knochen hat ein erwachsener Mensch?', 'How many bones does an adult human have?', 'Knochen', 'bones', 206),
  q('teeth', 'Wie viele Zähne hat ein Erwachsener mit Weisheitszähnen?', 'How many teeth does an adult have, wisdom teeth included?', 'Zähne', 'teeth', 32),
  q('piano', 'Wie viele Tasten hat ein normales Klavier?', 'How many keys does a standard piano have?', 'Tasten', 'keys', 88),
  q('chess', 'Wie viele Felder hat ein Schachbrett?', 'How many squares does a chessboard have?', 'Felder', 'squares', 64),
  q('sudoku', 'Wie viele Felder hat ein Sudoku?', 'How many cells does a Sudoku have?', 'Felder', 'cells', 81),
  q('dice', 'Wie viele Augen hat ein Würfel insgesamt?', 'How many pips does a die have in total?', 'Augen', 'pips', 21),
  q('skat', 'Wie viele Karten hat ein Skatblatt?', 'How many cards are in a Skat deck?', 'Karten', 'cards', 32),
  q('pool', 'Wie viele Kugeln liegen beim Poolbillard auf dem Tisch (mit der weißen)?', 'How many balls are on the table in pool, cue ball included?', 'Kugeln', 'balls', 16),
  q('boiling-f', 'Bei wie viel Grad Fahrenheit kocht Wasser?', 'At how many degrees Fahrenheit does water boil?', '°F', '°F', 212),
  q('week-minutes', 'Wie viele Minuten hat eine Woche?', 'How many minutes are in a week?', 'Minuten', 'minutes', 10080),
  q('day-seconds', 'Wie viele Sekunden hat ein Tag?', 'How many seconds are in a day?', 'Sekunden', 'seconds', 86400),
  q('us-stars', 'Wie viele Sterne sind auf der Flagge der USA?', 'How many stars are on the US flag?', 'Sterne', 'stars', 50),
  q('eu', 'Wie viele Länder sind Mitglied der EU (Stand 2025)?', 'How many countries are EU members (as of 2025)?', 'Länder', 'countries', 27),
  q('bundesliga', 'Wie viele Vereine spielen in der 1. Fußball-Bundesliga?', 'How many clubs play in the German Bundesliga?', 'Vereine', 'clubs', 18),
  q('moon-landing', 'In welchem Jahr landeten zum ersten Mal Menschen auf dem Mond?', 'In which year did humans first land on the Moon?', '', '', 1969),
  q('wall', 'In welchem Jahr fiel die Berliner Mauer?', 'In which year did the Berlin Wall fall?', '', '', 1989),
  q('brd', 'In welchem Jahr wurde die Bundesrepublik Deutschland gegründet?', 'In which year was the Federal Republic of Germany founded?', '', '', 1949),
  q('titanic', 'In welchem Jahr sank die Titanic?', 'In which year did the Titanic sink?', '', '', 1912),
  q('iphone', 'In welchem Jahr kam das erste iPhone heraus?', 'In which year was the first iPhone released?', '', '', 2007),
  q('world-cup', 'In welchem Jahr fand die erste Fußball-WM statt?', 'In which year was the first FIFA World Cup held?', '', '', 1930),
  q('benz', 'In welchem Jahr meldete Carl Benz seinen Motorwagen zum Patent an?', 'In which year did Carl Benz patent his motor car?', '', '', 1886),
  q('lego', 'In welchem Jahr wurde die Firma LEGO gegründet?', 'In which year was the LEGO company founded?', '', '', 1932),
];
