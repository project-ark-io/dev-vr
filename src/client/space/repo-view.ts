import { Group } from 'three';
import type { Repo } from '../../model/schema.ts';
import { deploysOf, deployText, shippingText } from '../data/shipping.ts';
import type { WorkspaceStore } from '../data/store.ts';
import type { Panel } from '../panels/panel.ts';
import { createShipping } from '../panels/shipping.ts';
import { createTitle } from '../panels/toolbar.ts';
import { safeLine } from '../text/safe.ts';
import { Columns } from './columns.ts';
import { around, type Place } from './layout.ts';
import type { View } from './view.ts';

const columnYaw = 0.19;

/** Inside one repo: its pull requests, beside where it ships and what is waiting. */
export class RepoView implements View {
  readonly group = new Group();
  readonly #store: WorkspaceStore;
  readonly #columns: Columns;
  readonly #textScale: () => number;
  readonly #title: Panel;
  #shipping: Panel | null = null;
  #repo: Repo | null = null;

  constructor(store: WorkspaceStore, textScale: () => number) {
    this.#store = store;
    this.#textScale = textScale;
    this.#columns = new Columns(this.group, store, textScale);
    this.#title = createTitle(() => this.#heading());
    this.#title.moveTo(around(0, 0.49, 1.9));
    this.group.add(this.#title.mesh);
  }

  show(repo: Repo): void {
    this.#repo = repo;
    this.#columns.rebuild([repo], () => columnYaw);
    this.redraw();
  }

  updateRepo(repoId: string): void {
    if (repoId === this.#repo?.id) this.#columns.rebuildRepo(repoId);
  }

  move(_columns: number, rows: number): string | null {
    this.#columns.moveFocus(0, rows);
    return this.#columns.describe() || this.#describeShipping();
  }

  open(): boolean {
    const card = this.#columns.focused;
    if (card) void this.#store.show({ repoId: card.repoId, number: card.number });
    return card !== null;
  }

  focusedPlace(): Place | null {
    return this.#columns.focusedPlace();
  }

  animate(): void {}

  redraw(): void {
    this.#columns.redraw();
    this.#title.redraw();
    this.#shipping?.dispose();
    const rows = this.#rows();
    const empty = this.#repo ? shippingText(this.#store.deploys, this.#repo.id) : '';
    this.#shipping = createShipping(rows, empty, this.#textScale());
    this.group.add(this.#shipping.moveTo(around(-0.24, 0.06, 1.7)).mesh);
  }

  #rows() {
    const { services, deploys } = this.#store;
    if (services.status !== 'ready' || !this.#repo) return [];
    return deploysOf(deploys, this.#repo.id).flatMap((deploy) => {
      const service = services.value.services.find(({ id }) => id === deploy.serviceId);
      const press = () =>
        void this.#store.go({ ...this.#store.spot, repoId: null, serviceId: deploy.serviceId });
      return service ? [{ deploy, name: safeLine(service.name), press }] : [];
    });
  }

  describe(): string {
    return `Inside ${this.#repo?.name ?? ''}. ${this.#describeShipping()}`;
  }

  #describeShipping(): string {
    const rows = this.#rows().map(({ name, deploy }) => `${name}: ${deployText(deploy)}`);
    return rows.join('. ') || (this.#repo ? shippingText(this.#store.deploys, this.#repo.id) : '');
  }

  #heading(): { name: string; facts: string } {
    if (!this.#repo) return { name: '', facts: '' };
    return {
      name: safeLine(this.#repo.name),
      facts: shippingText(this.#store.deploys, this.#repo.id),
    };
  }
}
