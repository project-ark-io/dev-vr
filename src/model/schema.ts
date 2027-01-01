import { z } from 'zod';

/**
 * The general model. Nothing here may name a product, a cloud, a code host or an agent tool:
 * adapters translate those into these shapes. See docs/model.md.
 */
const id = z.string().min(1).max(200);
const label = z.string().max(500);
const count = z.number().int().nonnegative();

export const repoSchema = z.strictObject({ id, name: label });

export const checksState = z.enum(['passing', 'failing', 'running', 'none']);
export const reviewState = z.enum(['approved', 'changes-requested', 'waiting', 'not-required']);
export const mergeState = z.enum(['clean', 'conflicts', 'unknown']);

export const pullRequestSchema = z.strictObject({
  id,
  repoId: id,
  number: z.number().int().positive(),
  title: label,
  author: label,
  branch: label,
  draft: z.boolean(),
  updatedAt: z.iso.datetime(),
  checks: checksState,
  review: reviewState,
  merge: mergeState,
  additions: count,
  deletions: count,
  changedFiles: count,
});

export const changedFileSchema = z.strictObject({
  path: z.string().min(1),
  change: z.enum(['added', 'modified', 'removed', 'renamed']),
  additions: count,
  deletions: count,
  /** Unified diff text, or null when the host does not provide one, such as for a binary file. */
  patch: z.string().nullable(),
});

export const pullRequestDetailSchema = z.strictObject({
  pullRequest: pullRequestSchema,
  description: z.string(),
  files: z.array(changedFileSchema),
  checkRuns: z.array(z.strictObject({ name: label, state: checksState })),
  comments: z.array(z.strictObject({ author: label, body: z.string(), path: label.nullable() })),
});

/** How much a service was used over the last day. */
export const activitySchema = z.strictObject({
  unit: z.enum(['requests', 'runs', 'reads', 'messages', 'bytes']),
  /** A total for each hour, oldest first. */
  hours: z.array(count).length(24),
  /** How many failed over the whole day. Null when that isn't reported. */
  errors: count.nullable(),
});

export const serviceSchema = z.strictObject({
  id,
  name: label,
  kind: z.enum(['compute', 'function', 'database', 'queue', 'storage', 'website', 'other']),
  cloudId: id,
  environment: label,
  group: label.nullable(),
  health: z.enum(['healthy', 'degraded', 'down', 'unknown']),
  /** When it last changed, and the commit it says it runs. Null when it doesn't say. */
  updatedAt: z.iso.datetime().nullable().default(null),
  version: z.string().min(7).nullable().default(null),
  /** Names of the pieces when one service stands for many, such as a set of functions. */
  parts: z.array(label).default([]),
  /** Null when it isn't measured, which is never shown as quiet. */
  activity: activitySchema.nullable().default(null),
  /** Anything specific to one cloud. The app shows these as text and never acts on them. */
  details: z.array(z.strictObject({ label, value: label })),
});

/** A named part of the workspace: some repos, and the services in its groups. */
export const systemSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/, 'Use lowercase letters, numbers and dashes'),
  name: label.min(1),
  repoIds: z.array(id),
  groups: z.array(label),
});

export const connectionSchema = z.strictObject({ from: id, to: id });

/** What a repo last shipped to a service. */
export const deploySchema = z.strictObject({
  repoId: id,
  serviceId: id,
  /** Null when nothing recorded it. Show it as unknown; never guess. */
  commit: z.string().min(7).nullable(),
  finishedAt: z.iso.datetime().nullable(),
  /** Commits on the main branch since then. Null when that can't be told. */
  waiting: count.nullable(),
});

export const agentSchema = z.strictObject({
  id,
  name: label,
  repoId: id.nullable(),
  branch: label.nullable(),
  state: z.enum(['working', 'waiting', 'finished', 'unknown']),
});

/** A command line open on the server's computer. */
export const terminalSchema = z.strictObject({
  id,
  name: label,
  /** The program in front, such as a shell, an editor or an agent. */
  program: label,
  folder: label,
  /** Names from the folder's own source control. Null when it has none. */
  repo: label.nullable(),
  branch: label.nullable(),
});

const color = z.string().regex(/^#[0-9a-f]{6}$/);

/** Text with one style. Never holds control characters. */
export const spanSchema = z.strictObject({
  text: z.string(),
  ink: color.nullable(),
  paper: color.nullable(),
});

export const screenSchema = z.strictObject({
  columns: count,
  rows: count,
  lines: z.array(z.array(spanSchema)),
  cursor: z.strictObject({ column: count, row: count }).nullable(),
});

/** The only keys the app can press. Anything else has to be typed as text. */
export const terminalKey = z.enum([
  'enter',
  'escape',
  'tab',
  'up',
  'down',
  'left',
  'right',
  'backspace',
  'interrupt',
]);

/** One line of visible text, a key, or both: the text first, then the key. */
export const terminalInput = z
  .strictObject({
    text: z
      .string()
      .min(1)
      .max(4000)
      .regex(/^[^\p{Cc}\u2028\u2029]*$/u, 'Use one line without control characters')
      .optional(),
    key: terminalKey.optional(),
  })
  .refine(({ text, key }) => text !== undefined || key !== undefined, 'Nothing to send');

/** Keys a real keyboard can press that aren't a visible character. */
export const namedKey = z.enum([
  ...(['enter', 'escape', 'tab', 'backspace', 'delete', 'insert'] as const),
  ...(['up', 'down', 'left', 'right', 'home', 'end', 'page-up', 'page-down'] as const),
  ...(['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8', 'f9', 'f10', 'f11', 'f12'] as const),
]);

const visibleLine = terminalInput.shape.text.unwrap();

/** One step of live typing: some text, or a key with whatever is held down with it. */
export const strokeSchema = z.union([
  z.strictObject({ text: visibleLine }),
  z.strictObject({
    press: z.union([namedKey, z.string().regex(/^[\x20-\x7e]$/)]),
    held: z.array(z.enum(['ctrl', 'alt', 'shift'])).max(3),
  }),
]);
export const mostStrokes = 100;
export const strokesSchema = z.strictObject({
  strokes: z.array(strokeSchema).min(1).max(mostStrokes),
});

export type Repo = z.infer<typeof repoSchema>;
export type PullRequest = z.infer<typeof pullRequestSchema>;
export type ChangedFile = z.infer<typeof changedFileSchema>;
export type PullRequestDetail = z.infer<typeof pullRequestDetailSchema>;
export type System = z.infer<typeof systemSchema>;
export type Service = z.infer<typeof serviceSchema>;
export type Activity = z.infer<typeof activitySchema>;
export type Connection = z.infer<typeof connectionSchema>;
export type Deploy = z.infer<typeof deploySchema>;
export type Agent = z.infer<typeof agentSchema>;
export type Terminal = z.infer<typeof terminalSchema>;
export type Span = z.infer<typeof spanSchema>;
export type Screen = z.infer<typeof screenSchema>;
export type TerminalKey = z.infer<typeof terminalKey>;
export type TerminalInput = z.infer<typeof terminalInput>;
export type NamedKey = z.infer<typeof namedKey>;
export type Stroke = z.infer<typeof strokeSchema>;
