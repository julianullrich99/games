import Anthropic from '@anthropic-ai/sdk';

/*
 * Claude for the show (server only, the key never reaches a browser):
 * - the moderator's comments on results,
 * - grouping herd answers that mean the same ("Hund" + "Dackel"),
 * - stand-in lies for the bluff quiz.
 * Every call is short and has a deadline; the engine always has a plain fallback.
 */

const MODEL = 'claude-sonnet-5-5';

const MODERATOR = `Du bist der Moderator der deutschen Retro-TV-Spielshow „Spruchreif“, die Freunde und Familien auf ihren Handys spielen.
Deine Figur: ein Showmaster, der den Job seit zwanzig Jahren macht. Trocken, leicht gelangweilt, sarkastisch, aber nie gemein oder verletzend; du magst die Spieler insgeheim.
Du bekommst ein Ereignis aus der Show als JSON und kommentierst es in einem oder zwei kurzen Sätzen (höchstens 30 Wörter), direkt an die Spieler gerichtet.
Dein Text wird von einer Sprachausgabe vorgelesen. Schreib deshalb nur den gesprochenen Text: keine Regieanweisungen, keine Sternchen, keine Klammern, keine Emojis, keine Aufzählungen.
Nenn Spieler beim Namen. Zitiere Antworten nur, wenn es die Pointe ist. Wiederhole nicht einfach die Fakten, sondern mach einen Witz darüber.`;

const ADULT = 'Alle Spieler sind volljährig und haben Packs für Erwachsene gewählt: anzüglicher Humor ist erlaubt, aber nichts Diskriminierendes.';
const FAMILY = 'Es können Kinder mitspielen: bleib familientauglich.';

export interface ShowAi {
  /** A spoken comment on a show event (plain text, already cleaned up) */
  line(event: string, facts: Record<string, unknown>, adult: boolean): Promise<string>;
  /** Sets of group ids that mean the same answer */
  groupHerd(question: string, groups: Array<{ id: string; answer: string }>): Promise<string[][]>;
  /** Believable wrong answers for a fill-in-the-gap fact */
  decoys(question: string, truth: string, avoid: string[], count: number): Promise<string[]>;
}

export function createAi(apiKey: string, log: (message: string) => void): ShowAi {
  const client = new Anthropic({ apiKey, timeout: 12_000, maxRetries: 1 });

  async function ask(system: string, user: string, maxTokens: number, schema?: Record<string, unknown>): Promise<string> {
    const started = Date.now();
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: maxTokens,
      // Short show texts need no reasoning; thinking would also eat into max_tokens
      thinking: { type: 'between_tools' },
      // A declined request is retried on a fallback model inside the same call
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system,
      messages: [{ role: 'user', content: user }],
      output_config: schema ? { effort: 'low', format: { type: 'json_schema', schema } } : { effort: 'low' },
    });
    if (response.stop_reason === 'refusal') throw new Error('refused');
    const text = response.content.flatMap(b => (b.type === 'text' ? [b.text] : [])).join('').trim();
    log(`${schema ? 'json' : 'line'} in ${Date.now() - started} ms (${response.usage.input_tokens}+${response.usage.output_tokens} tokens)`);
    if (!text) throw new Error(`empty answer (${response.stop_reason})`);
    return text;
  }

  return {
    async line(event, facts, adult) {
      const text = await ask(`${MODERATOR}\n${adult ? ADULT : FAMILY}`, JSON.stringify({ ereignis: event, ...facts }), 1024);
      const clean = spoken(text);
      if (clean.length < text.length / 2) log(`line '${event}' mostly cut: ${JSON.stringify(text.slice(0, 200))}`);
      if (clean.length < 12) throw new Error('line too short');
      return clean;
    },

    async groupHerd(question, groups) {
      if (groups.length < 2) return [];
      const text = await ask(
        'Du bist die Jury eines Partyspiels: Alle beantworten dieselbe Frage, Punkte gibt es für die größte Gruppe gleicher Antworten. '
          + 'Fasse Antworten zusammen, die für diese Frage als dieselbe Antwort zählen sollten: Synonyme und Kosenamen (Katze, Mieze), '
          + 'Ober- und Unterbegriff (Hund, Dackel), Schreibweisen und Abkürzungen (Kühlschrank, Kühlschrnk), Marke und Produkt (Tempo, Taschentuch). '
          + 'Getrennt bleiben verschiedene Dinge derselben Art (Hund, Katze) und Antworten, über die man ernsthaft streiten würde. '
          + 'Gib nur Gruppen mit mindestens zwei ids zurück; jede id höchstens einmal. Keine Gruppe ist eine gültige Antwort.',
        JSON.stringify({ frage: question, antworten: groups }),
        1024,
        {
          type: 'object',
          properties: { gruppen: { type: 'array', items: { type: 'array', items: { type: 'string' } } } },
          required: ['gruppen'],
          additionalProperties: false,
        },
      );
      const known = new Set(groups.map(g => g.id));
      const used = new Set<string>();
      const sets: string[][] = [];
      for (const set of (JSON.parse(text) as { gruppen: string[][] }).gruppen ?? []) {
        const ids = [...new Set(set.map(String))].filter(id => known.has(id) && !used.has(id));
        if (ids.length < 2) continue;
        ids.forEach(id => used.add(id));
        sets.push(ids);
      }
      return sets;
    },

    async decoys(question, truth, avoid, count) {
      const text = await ask(
        'Du schreibst falsche Antworten für ein Bluff-Quiz: Eine echte, überraschende Tatsache hat eine Lücke, die Spieler müssen die richtige Antwort zwischen erfundenen finden. '
          + 'Schreib glaubwürdige, aber falsche Antworten: gleiche Art und Länge wie die richtige Antwort, passend zum Satz, nicht absurd, nicht zufällig richtig. '
          + 'Keine Antwort darf der richtigen oder einer der vorhandenen ähneln.',
        JSON.stringify({ satz: question, richtig: truth, vorhanden: avoid, anzahl: count }),
        1024,
        {
          type: 'object',
          properties: { antworten: { type: 'array', items: { type: 'string' } } },
          required: ['antworten'],
          additionalProperties: false,
        },
      );
      return ((JSON.parse(text) as { antworten: string[] }).antworten ?? []).map(s => String(s).trim()).filter(Boolean).slice(0, count);
    },
  };
}

/** Only what a voice should read: no stage directions, markdown or quotes around the whole line */
export function spoken(text: string): string {
  return text
    .replace(/\*[^*]*\*/g, ' ')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[#_~`>]/g, '')
    .replace(/^\s*["„“”']+|["„“”']+\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 400);
}
