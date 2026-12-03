# Benchmark Report

## Strands CPU compute fallback vs handwritten particle loop

This benchmark compares two ways of advancing 100 particles by one step:

1. Lowering a Strands compute shader to JavaScript using `strands_jsBackend.js` and running it for 100
   particles.
2. Running an equivalent handwritten JavaScript loop over 100 particles.

The handwritten loop uses copy semantics
(`particle.position = particle.position.copy().add(particle.velocity)`) rather
than mutating in place, because the CPU fallback has to allocate on every step:
shader vectors are values, so an in-place baseline would compare less work.

Both are measured as a single unit of work. The Strands case clears the cached
compiled hook before every dispatch, so each iteration pays the lowering cost
(`compileCpuComputeHook`) plus the per-particle execution, matching the first
`compute()` call in a sketch.

## Machine

- Apple M5, macOS 26.5.2
- Chromium 156.0.8078.4 (Playwright), Vitest browser mode

## Script that we are benchmarking

`test/bench/strands_jsBackend.bench.js`:

Command:

```
npx vitest bench test/bench/strands_jsBackend.bench.js
```

## Methodology

- Runs in Vitest browser mode (Chromium). The config runs the bench file under
  both browser projects (`unit-tests` and `unit-tests-webgpu`), so each command
  produces two result blocks. Both are reported below.
- Bench options: `iterations: 20, time: 500`. Vitest reports the ops/sec and
  mean per-op time from thousands of samples per case.
- The whole command was run 3 times, giving 6 result blocks. Reported values are
  the median across those blocks, with the min-max range.
- Results are given **per particle, in nanoseconds**, because per-particle cost
  is what stays comparable across machines.
- Particle count is 100. Each iteration does `position += velocity`.
- Lowering here means IR to JavaScript (`new Function` codegen). The IR itself
  is recorded once at `buildComputeShader()` time and is not re-recorded per
  iteration.

## Lowered JavaScript

`compileCpuComputeHook` emits a JavaScript function body and compiles it with
`new Function('__idx', '__s', '__u', '__v', 'H', body)`. For the benchmark
shader the generated body is:

```js
function anonymous(__idx,__s,__u,__v,H) {
  let __t0 = H.swiz(__idx, "x");
  H.writeFieldValue(
    __s["data"], __t0, {"name":"position","dim":2},
    H.binop(
      0,
      H.readFieldValue(__s["data"], __t0, {"name":"position","dim":2}),
      H.readFieldValue(__s["data"], __t0, {"name":"velocity","dim":2}),
      "float", 2
    )
  );
}
```

- `__idx` is the particle index, `__s` the bound storage buffers, `__u` the
  scalar uniforms, `__v` the shader locals, and `H` the helper set from
  `createCpuHelpers`.
- The lowered code is five helper calls: a swizzle, two field reads, one binary
  op, one field write. Nothing is specialised per type; the field name and
  dimension are passed as a fresh object literal on every call, and `binop`
  receives the opcode as a number rather than a direct `+`.
- `0` is `OpCode.Binary.ADD`, `"float"` the base type of the operands.
- `dim: 2` because the benchmark particles are built with
  `createVector(50, 50)`, so only `x` and `y` are read and written.
- `"data"` is the storage name, taken from the shader's local `const data`.

Nothing here goes through a texture. `H.readFieldValue` is
`buffer.data[index]` on a plain array of objects holding `p5.Vector`s, and
`H.writeFieldValue` writes `x`/`y` back onto those same objects, so what this
benchmark times is ordinary JavaScript property access, not storage-buffer
emulation.

To print the current output for a shader:

```js
instance.compute(shader, 1); // compiles and caches the hook
console.log(shader._cpuComputeFn.toString());
```

## Results

| case | ns / particle (median) | range across 6 blocks |
| --- | --- | --- |
| Strands CPU fallback | 2,270 | 2,130 - 2,850 |
| Handwritten loop, copy semantics | 305 | 221 - 379 |
| Ratio | **7.5x** | 7.1 - 9.9x |

## Summary

- The handwritten loop is **7.5x** faster than the CPU fallback on this machine,
  ranging 7.1 - 9.9x across runs: about 0.3 us per particle against 2.3 us.
- Lowering (`new Function` codegen) is not the bottleneck: it costs about 1.6 us
  per dispatch, roughly 1% of a 100-particle dispatch. Nearly all of the Strands
  cost is the per-particle storage read and write.
