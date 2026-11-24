// Loading progress from several sources (the code, the district data, the art, the scene build), each reporting
// its own 0..1 and weighted by how long it usually takes. Reports only ever move forward.

export function createProgress(weights, onChange) {
  const done = Object.fromEntries(Object.keys(weights).map((name) => [name, 0]));
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  const value = () => Object.entries(done).reduce((n, [name, f]) => n + f * weights[name], 0) / total;
  return {
    value,
    complete: () => Object.values(done).every((f) => f >= 1),
    source(name) {
      if (!(name in weights)) throw new Error(`unknown loading source ${name}`);
      return (fraction) => {
        const f = Math.min(1, Math.max(done[name], Number.isFinite(fraction) ? fraction : 0));
        if (f === done[name]) return;
        done[name] = f;
        onChange(value(), Object.values(done).every((x) => x >= 1));
      };
    },
  };
}
