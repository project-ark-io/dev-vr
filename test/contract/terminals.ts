import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { TerminalAdapter } from '../../src/model/adapters.ts';
import { screenSchema, terminalSchema, type Stroke } from '../../src/model/schema.ts';

/** Every terminal adapter must pass these. */
export function terminalContract(name: string, open: () => TerminalAdapter): void {
  describe(`${name} terminals`, () => {
    const first = async (adapter: TerminalAdapter) => {
      const terminals = z
        .array(terminalSchema)
        .min(1)
        .parse(await adapter.listTerminals());
      return terminals[0]?.id ?? '';
    };
    const text = async (adapter: TerminalAdapter, id: string) => {
      const { lines } = screenSchema.parse(await adapter.readScreen(id));
      return lines.map((line) => line.map((span) => span.text).join('')).join('\n');
    };

    it('shows exactly what is typed, without running any of it', async () => {
      const adapter = open();
      const id = await first(adapter);
      for (const typed of ['-l $(id) `id` "a" #{pane_id}', "it's %0;", 'Enter', ';', 'é ✓']) {
        expect(await adapter.send(id, { text: typed, key: 'enter' })).toBe(true);
        await expect.poll(() => text(adapter, id)).toContain(typed);
      }
    });

    it('types live, in order', async () => {
      const adapter = open();
      const id = await first(adapter);
      const strokes: Stroke[] = [
        { text: 'livf' },
        { press: 'backspace', held: [] },
        { text: 'e -l;' },
        { press: 'enter', held: [] },
      ];
      expect(await adapter.press(id, strokes)).toBe(true);
      await expect.poll(() => text(adapter, id)).toContain('live -l;');
    });

    it('says when a terminal is not there', async () => {
      const adapter = open();
      for (const id of ['%999999', 'nope', '-t', '%0;kill-server', '']) {
        expect(await adapter.readScreen(id), id).toBeNull();
        expect(await adapter.send(id, { text: 'x' }), id).toBe(false);
        expect(await adapter.press(id, [{ text: 'x' }]), id).toBe(false);
      }
      expect(await first(adapter)).toBeTruthy();
    });
  });
}
