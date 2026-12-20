# Benchmark Report

## Strands CPU compute fallback vs handwritten particle loop

This benchmark compares two ways of advancing 100 particles by one step:

1. Lowering a Strands compute shader to JavaScript using `strands_jsBackend.js` and running it for 100
   particles.
2. Running an equivalent handwritten JavaScript loop over 100 particles.

The handwritten loop mutates in place
(`particle.position = particle.position.add(particle.velocity)`), matching the
non-copy baseline we are trying to match. The CPU fallback still allocates when
reading shader vectors, since shader vectors are values.

Both are measured as a single unit of work. The Strands case clears the cached
compiled hook before every dispatch, so each iteration pays the lowering cost
(`compileCpuComputeHook`) plus the per-particle execution, matching the first
`compute()` call in a sketch.

## Machine

- Apple M5, macOS 27.2.1
- Chromium 156.0.8078.4 (Playwright 1.63.0), Vitest browser mode

## Script that we are benchmarking

`test/bench/strands_jsBackend.bench.js`:

Command:

```
npx vitest bench test/bench/strands_jsBackend.bench.js
```

## Methodology

- Runs in Vitest browser mode (Chromium). The config runs the bench file under
  both browser projects (`unit-tests` and `unit-tests-webgpu`), so each command
  produces two result blocks. Both are included in the aggregated results
  below.
- Bench options: `iterations: 20, time: 500`. Vitest reports the ops/sec and
  mean per-op time from thousands of samples per case.
- Current code and the backend at
  `94b962305633cd7e83a7c91bd89f51cbcf5ce5e8` were benchmarked in 3 alternating
  rounds with the rest of the tree and benchmark script held fixed. Each run
  produces one result block per browser project, so each condition has 6
  blocks.
- Per-particle cost is Vitest's printed mean time for one 100-particle iteration
  converted to ns per particle (`mean ms × 10,000`). Table values are rounded to
  the nearest ns; medians, ranges, and ratios are computed before that table
  rounding from the 6 blocks. Ratios use the median times; their ranges are the
  min-max of the 6 per-block ratios.
- The handwritten loop changed from copy semantics to the in-place target in
  this branch, so its previous report figure is not directly comparable.
- Results are given **per particle, in nanoseconds**, because per-particle cost
  is what stays comparable across machines.
- Particle count is 100. Each iteration does `position += velocity`.
- Lowering here means IR to JavaScript (`new Function` codegen). The IR itself
  is recorded once at `buildComputeShader()` time and is not re-recorded per
  iteration.

## Lowered JavaScript

`compileCpuComputeHook` emits a JavaScript function body and wraps it in
`new Function('__fields', 'return function (__idx, __s, __u, __v, H) { ... }')`,
called with the per-shader field descriptors. For the benchmark shader the
generated function is:

```js
function (__idx, __s, __u, __v, H) {
  let __t0 = H.swiz(__idx, "x");
  H.writeVectorField(__s["data"], __t0, __fields["data"]["position"], H.add(H.readVectorField(__s["data"], __t0, __fields["data"]["position"]), H.readVectorField(__s["data"], __t0, __fields["data"]["velocity"]), 2));
}
```

- `__idx` is the particle index, `__s` the bound storage buffers, `__u` the
  scalar uniforms, `__v` the shader locals, and `H` the helper set from
  `createCpuHelpers`.
- The lowered code is five helper calls: a swizzle, two field reads, one binary
  op, one field write. The binary op, both field reads and the field write are
  specialized at emit time (`H.add`, `H.readVectorField`, `H.writeVectorField`)
  instead of dispatching on an opcode or field kind at runtime.
- `__fields` is one shared object of field descriptors built once per compiled
  hook and captured by the generated function, so `__fields["data"]["position"]`
  is not recreated on each invocation. The descriptor also carries the schema
  `kind`.
- The trailing `2` on `H.add` is the vector dimension; only divide and modulo
  pass the base type as well.
- `dim: 2` because the benchmark particles are built with
  `createVector(50, 50)`, so only `x` and `y` are read and written.
- `"data"` is the storage name, taken from the shader's local `const data`.

Nothing here goes through a texture. `H.readVectorField` is
`buffer.data[index].values.slice()` on a plain array of objects holding
`p5.Vector`s, and `H.writeVectorField` writes the components back into the same
vector's `values` array, so what this benchmark times is ordinary JavaScript
property access, not storage-buffer emulation.

To print the current output for a shader:

```js
instance.compute(shader, 1); // compiles and caches the hook
console.log(shader._cpuComputeFn.toString());
```

## Results

Current code vs handwritten loop:

| case | ns / particle (median) | range across 6 blocks |
| --- | --- | --- |
| Strands CPU fallback | 172 | 162 - 181 |
| Handwritten loop, in-place `add` | 86 | 78 - 102 |
| Ratio | **2.0x** | 1.8 - 2.1x |

`strands_jsBackend.js` at `94b962305` vs current code, with every other file
and the benchmark script unchanged:

| `strands_jsBackend.js` | ns / particle (median) | range across 6 blocks |
| --- | --- | --- |
| At `94b962305` | 897 | 891 - 1,334 |
| Current | 172 | 162 - 181 |
| Change | **5.2x faster** (81% less time) | |

The handwritten loop median was 86 ns/particle in the current runs and 80
ns/particle in the baseline runs, within about 8%, so the comparison
environment was reasonably consistent. The table holds the rest of the tree and
benchmark script fixed, so the improvement is attributable to changes in
`strands_jsBackend.js`: specialized emit-time binary helpers,
schema-kind-specific field readers and writers, shared field descriptors,
direct vector component access, and simplified index handling. The
simplified vector path relies on the schema-normalized storage vectors; changes
outside this file, such as the strict storage validation in `p5.RendererGL.js`,
are not part of this isolated figure.

## Summary

- The handwritten loop is **2.0x** faster than the CPU fallback on this machine,
  ranging 1.8 - 2.1x.
- Compared with the same benchmark running `strands_jsBackend.js` at
  `94b962305`, the current backend is **5.2x faster** per particle (897 ns ->
  172 ns, about 81% less time) from specialized emit-time binary helpers,
  kind-specific field readers and writers, shared field descriptors, direct
  vector component access, and simplified index handling.
