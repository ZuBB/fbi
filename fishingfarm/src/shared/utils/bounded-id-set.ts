export class BoundedIdSet {
  private readonly ids = new Set<string>();

  constructor(private readonly limit: number) {}

  has(id: string): boolean {
    return this.ids.has(id);
  }

  add(id: string): void {
    if (this.ids.has(id)) {
      this.ids.delete(id);
    }

    this.ids.add(id);

    if (this.ids.size <= this.limit) {
      return;
    }

    const oldestId = this.ids.values().next().value;

    if (oldestId) {
      this.ids.delete(oldestId);
    }
  }
}
