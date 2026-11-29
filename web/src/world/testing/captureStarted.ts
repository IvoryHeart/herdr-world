/** A prior capture's delayed transport notification cannot release a new step. */
export function captureStarted() {
  let pending: { id: number; resolve(): void } | undefined;
  return {
    expect(id: number) {
      const started = Promise.withResolvers<void>();
      pending = { id, resolve: started.resolve };
      return started.promise;
    },
    observe(id: number) {
      if (pending?.id !== id) return false;
      pending.resolve();
      pending = undefined;
      return true;
    },
  };
}
