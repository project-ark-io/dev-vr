import type { TerminalAdapter } from '../../model/adapters.ts';
import type { Screen, Stroke, Terminal, TerminalInput } from '../../model/schema.ts';

const [columns, rows] = [100, 30];
const green = '#5dff9b';

const samples: { terminal: Terminal; lines: string[] }[] = [
  {
    terminal: {
      id: 'agent',
      name: 'agent',
      program: 'agent',
      folder: '/work/storefront',
      repo: 'storefront',
      branch: 'show-order-totals',
    },
    lines: ['Changed src/orders/total.ts', '', 'Run the tests now?', '  1. Yes', '  2. No'],
  },
  {
    terminal: {
      id: 'shell',
      name: 'shell',
      program: 'zsh',
      folder: '/work/warehouse',
      repo: 'warehouse',
      branch: 'main',
    },
    lines: ['Last login: today'],
  },
];

/** Made-up terminals held in memory. They repeat what is typed and never run anything. */
export class SampleTerminals implements TerminalAdapter {
  readonly #open = new Map(
    samples.map(({ terminal, lines }) => [terminal.id, { terminal, lines: [...lines], typed: '' }]),
  );

  async listTerminals(): Promise<Terminal[]> {
    return [...this.#open.values()].map(({ terminal }) => terminal);
  }

  async readScreen(id: string): Promise<Screen | null> {
    const found = this.#open.get(id);
    if (!found) return null;
    const past = found.lines.slice(1 - rows);
    return {
      columns,
      rows,
      lines: [
        ...past.map((text) => (text ? [{ text, ink: null, paper: null }] : [])),
        [
          { text: '$ ', ink: green, paper: null },
          { text: found.typed, ink: null, paper: null },
        ],
      ],
      cursor: { column: 2 + found.typed.length, row: past.length },
    };
  }

  async send(id: string, { text = '', key }: TerminalInput): Promise<boolean> {
    const found = this.#open.get(id);
    if (!found) return false;
    found.typed += text;
    if (key === 'backspace') found.typed = found.typed.slice(0, -1);
    if (key === 'enter' || key === 'interrupt') {
      const ran = `You sent: ${found.typed}`;
      found.lines.push(`$ ${found.typed}${key === 'interrupt' ? '^C' : ''}`);
      if (key === 'enter' && found.typed) found.lines.push(ran);
      found.typed = '';
    }
    return true;
  }

  async press(id: string, strokes: Stroke[]): Promise<boolean> {
    for (const stroke of strokes) {
      if ('text' in stroke) await this.send(id, stroke);
      else if (stroke.press === 'c' && stroke.held.includes('ctrl')) {
        await this.send(id, { key: 'interrupt' });
      } else if (stroke.press === 'enter' || stroke.press === 'backspace') {
        await this.send(id, { key: stroke.press });
      }
    }
    return this.#open.has(id);
  }
}
