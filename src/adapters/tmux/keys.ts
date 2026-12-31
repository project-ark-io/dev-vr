import type { NamedKey, Stroke } from '../../model/schema.ts';

const names: Partial<Record<NamedKey, string>> = {
  backspace: 'BSpace',
  delete: 'DC',
  insert: 'IC',
  'page-up': 'PPage',
  'page-down': 'NPage',
};
/** With Ctrl or Shift, tmux ignores these or types the key's name as text. Only Alt works. */
const onlyAlt = ['enter', 'escape', 'tab', 'backspace'];

/** These have no Ctrl form, and tmux would type "C-#". */
const noCtrl = '#$%&*';

/** What tmux calls a key. A key it can't send is typed out by name, so none may be. */
export function keyName({ press, held }: Extract<Stroke, { press: string }>): string {
  const has = (key: (typeof held)[number]) => held.includes(key);
  if (press === 'tab' && has('shift')) return 'BTab';
  // Most programs can't see Shift+Enter, and would submit. They read Alt+Enter as a new line.
  if (press === 'enter' && has('shift')) return 'M-Enter';
  const alt = has('alt') ? 'M-' : '';
  if (press.length === 1) {
    const letter = press === ' ' ? 'Space' : press === ';' ? '\\;' : press;
    return `${has('ctrl') && !noCtrl.includes(press) ? 'C-' : ''}${alt}${letter}`;
  }
  const name = names[press as NamedKey] ?? press.charAt(0).toUpperCase() + press.slice(1);
  if (onlyAlt.includes(press)) return `${alt}${name}`;
  return `${has('ctrl') ? 'C-' : ''}${alt}${has('shift') ? 'S-' : ''}${name}`;
}
