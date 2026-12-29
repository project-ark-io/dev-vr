import type { Group } from 'three';
import type { PullRequest, Repo } from '../../model/schema.ts';
import { readiness, readinessLabels, statusText } from '../data/readiness.ts';
import type { WorkspaceStore } from '../data/store.ts';
import { createCard } from '../panels/card.ts';
import type { Panel } from '../panels/panel.ts';
import { createPageButton, createRepoHeader } from '../panels/repo-panels.ts';
import { cardPlace, footerPlace, headerPlace, pageOf, type Page, type Place } from './layout.ts';

export interface Focus {
  column: number;
  row: number;
}

interface Column {
  repo: Repo;
  page: Page | null;
  wantedPage: number;
  cards: Panel[];
  others: Panel[];
}

/** One column of pull requests per repo. Only the column that changed is rebuilt. */
export class Columns {
  focus: Focus | null = null;
  readonly #textScale: () => number;
  readonly #group: Group;
  readonly #store: WorkspaceStore;
  #columns: Column[] = [];
  #yawOf: (column: number) => number = () => 0;

  constructor(group: Group, store: WorkspaceStore, textScale: () => number) {
    this.#textScale = textScale;
    this.#group = group;
    this.#store = store;
  }

  get focused(): PullRequest | null {
    const { focus } = this;
    return (focus && this.#columns[focus.column]?.page?.cards[focus.row]) ?? null;
  }

  rebuild(repos: Repo[], yawOf: (column: number) => number): void {
    for (const column of this.#columns) clear(column);
    const pages = new Map(this.#columns.map((column) => [column.repo.id, column.wantedPage]));
    if (repos.map(({ id }) => id).join() !== [...pages.keys()].join()) this.focus = null;
    this.#yawOf = yawOf;
    this.#columns = repos.map((repo) => ({
      repo,
      page: null,
      wantedPage: pages.get(repo.id) ?? 0,
      cards: [],
      others: [],
    }));
    for (const repo of repos) this.rebuildRepo(repo.id);
  }

  rebuildRepo(repoId: string): void {
    const index = this.#columns.findIndex((column) => column.repo.id === repoId);
    const column = this.#columns[index];
    if (!column) return;
    clear(column);
    const load = this.#store.pullRequests.get(repoId) ?? { status: 'loading' };
    const retry = () => void this.#store.loadRepo(repoId);
    const header = createRepoHeader(column.repo.name, load, retry);
    column.others.push(header.moveTo(headerPlace(this.#yawOf(index))));
    if (load.status === 'ready') {
      column.page = pageOf(load.value.pullRequests, column.wantedPage);
      this.#addCards(column, index);
    }
    for (const panel of [...column.cards, ...column.others]) this.#group.add(panel.mesh);
  }

  redraw(): void {
    for (const column of this.#columns) for (const card of column.cards) card.redraw();
  }

  /** Puts the focus on the first or last column with cards. Returns false when there are none. */
  enter(from: 'left' | 'right'): boolean {
    this.focus = null;
    return this.moveFocus(from === 'left' ? 1 : -1, 0) !== null;
  }

  leave(): void {
    this.focus = null;
    this.redraw();
  }

  /** Moves between columns and rows, turning the page at the ends. Returns the focused card. */
  moveFocus(columns: number, rows: number): PullRequest | null {
    const count = this.#columns.length;
    const from = this.focus;
    let column = from ? (from.column + columns + count) % count : columns < 0 ? count - 1 : 0;
    for (let tries = 0; tries < count && !this.#columns[column]?.page?.cards.length; tries++) {
      column = (column + (columns < 0 ? count - 1 : 1)) % count;
    }
    const last = (this.#columns[column]?.page?.cards.length ?? 0) - 1;
    if (last < 0) return null;
    const row = from ? from.row + rows : 0;
    const turned = rows !== 0 && (row > last || row < 0) && this.#turnPage(column, rows);
    const end = (this.#columns[column]?.page?.cards.length ?? 1) - 1;
    if (turned) this.focus = { column, row: rows > 0 ? 0 : end };
    else this.focus = { column, row: Math.max(0, Math.min(row, last)) };
    this.redraw();
    return this.focused;
  }

  focusedPlace(): Place | null {
    const card = this.focused;
    if (!card || !this.focus) return null;
    return cardPlace(card, this.#yawOf(this.focus.column), this.focus.row);
  }

  describe(): string {
    const card = this.focused;
    const column = this.focus && this.#columns[this.focus.column];
    if (!card || !column) return '';
    const state = readinessLabels[readiness(card)];
    return `${column.repo.name}: ${card.title}. ${state}. ${statusText(card)}`;
  }

  #turnPage(index: number, direction: number): boolean {
    const column = this.#columns[index];
    if (!column?.page || column.page.pages < 2) return false;
    column.wantedPage = column.page.page + Math.sign(direction);
    this.rebuildRepo(column.repo.id);
    return true;
  }

  #addCards(column: Column, index: number): void {
    const { page } = column;
    if (!page) return;
    const yaw = this.#yawOf(index);
    column.cards = page.cards.map((pullRequest, row) => {
      const { repoId, number } = pullRequest;
      const card = createCard(pullRequest, {
        isFocused: () => this.focus?.column === index && this.focus.row === row,
        textScale: this.#textScale,
        press: () => void this.#store.show({ repoId, number }),
      });
      return card.moveTo(cardPlace(pullRequest, yaw, row));
    });
    if (page.pages < 2) return;
    const next = createPageButton(page.page, page.pages, () => {
      if (this.focus?.column === index) this.focus = null;
      this.#turnPage(index, 1);
    });
    column.others.push(next.moveTo(footerPlace(yaw)));
  }
}

function clear(column: Column): void {
  for (const panel of [...column.cards, ...column.others]) panel.dispose();
  column.cards = [];
  column.others = [];
  column.page = null;
}
