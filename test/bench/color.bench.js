import { test } from 'vitest';
import p5 from '../../src/app';
import { WEBGL } from '../../src/core/constants';
import { HSB } from '../../src/color/color_constants';

// Isolated color benchmarks: color() construction, fill() and stroke(), with
// no shapes drawn. The p5 instance is created in beforeAll() and removed in
// afterAll() so instance creation is not part of the timed section.
//
// Each timed call runs CALLS operations, so time per operation is the
// reported mean divided by CALLS.
//
// Inputs rotate through a fixed palette of PALETTE_SIZE values. A single
// repeated value would let Renderer2D._setFill() skip the fillStyle write
// after the first call. A fixed palette also keeps the module-level
// serialization cache in p5.Color.js (used by toString() for non-RGB modes)
// warm without filling it, so HSB P2D results reflect cache hits after the
// first pass.
//
// Known state effects that are not reset between timed calls:
// - fill() and stroke() record fillColor/strokeColor (and curFillColor etc.
//   in WebGL) in the renderer's States at depth 0. The diff map only stores
//   each key once, so it does not grow.
// - The serialization cache is shared across all benchmarks in this file.
// - The 'changing' case keeps counting up across runs, so it never repeats a
//   value; it fills the serialization cache, which evicts its oldest entries.

const CALLS = 1000;
const PALETTE_SIZE = 16;
const options = { iterations: 20, time: 500 };
// Each test runs a group of benchmarks one after another; the time limit is
// for the whole group.
const GROUP_TIMEOUT = 300000;

const rgbPalette = Array.from({ length: PALETTE_SIZE }, (_, i) => [
  (i * 16) % 256,
  (i * 40) % 256,
  255 - i * 16
]);

const toHex = v => v.toString(16).padStart(2, '0');
const stringPalette = rgbPalette.map(
  ([r, g, b]) => `#${toHex(r)}${toHex(g)}${toHex(b)}`
);

const hsbPalette = Array.from({ length: PALETTE_SIZE }, (_, i) => [
  (i * 360) / PALETTE_SIZE,
  60 + (i % 4) * 10,
  70 + (i % 3) * 10
]);

const INPUTS = [
  {
    label: 'numeric RGB',
    colorMode: undefined,
    args: i => rgbPalette[i % PALETTE_SIZE]
  },
  {
    label: 'CSS hex string',
    colorMode: undefined,
    args: i => [stringPalette[i % PALETTE_SIZE]]
  },
  {
    label: 'numeric HSB',
    colorMode: HSB,
    args: i => hsbPalette[i % PALETTE_SIZE]
  }
];

// Precompute argument lists so array lookups are the only per-call overhead
// outside the code being measured.
for (const input of INPUTS) {
  input.argList = Array.from({ length: PALETTE_SIZE }, (_, i) => input.args(i));
}

// fill() with p5.Color objects created in beforeAll(). fill() passes an existing
// p5.Color through color() unchanged, so these cases leave out color
// construction. Colors are created per instance because each one keeps a
// reference to the sketch that made it.
//
// p5.Color converts lazily on first use. red() is called on each color in
// beforeAll() so that one-time conversion is also outside the timed section.
// The HSB case keeps HSB colors to show the cost of converting a non-RGB
// p5.Color on every fill() call.
const PRECREATED_INPUTS = [
  {
    label: 'pre-created p5.Color (RGB)',
    prepare: p => rgbPalette.map(args => [p.color(...args)])
  },
  {
    label: 'pre-created p5.Color (HSB)',
    prepare: p => {
      p.colorMode(HSB);
      const argList = hsbPalette.map(args => [p.color(...args)]);
      p.colorMode(p.RGB);
      return argList;
    }
  }
];

// Cases with their own loop instead of a fixed argument list.
// - Continuously changing input: a new hue on every call, so nothing that
//   caches by value or by object can hit.
// - A new p5.Color made on every call from a repeating palette, as in
//   fill(color(...)) inside draw().
// - Pre-created colors changed with setAlpha() before each use, so anything
//   that caches per p5.Color object has to notice the change every time.
// - More colors than the WebGL cache holds (1000), used in the same order
//   again and again, so each one may be dropped before it comes back.
let hueCounter = 0;
const CYCLE_SIZE = 1200;
const hsbCycle = Array.from({ length: CYCLE_SIZE }, (_, i) => [
  (i * 360) / CYCLE_SIZE,
  80,
  90
]);
let cycleCounter = 0;
const CUSTOM_INPUTS = [
  {
    label: 'continuously changing HSB',
    colorMode: HSB,
    run: (myp5, method) => {
      for (let i = 0; i < CALLS; i++) {
        myp5[method]((hueCounter++ * 0.37) % 360, 80, 90);
      }
    }
  },
  {
    label: 'new p5.Color each call, repeating values (HSB)',
    colorMode: HSB,
    run: (myp5, method) => {
      for (let i = 0; i < CALLS; i++) {
        myp5[method](myp5.color(...hsbPalette[i % PALETTE_SIZE]));
      }
    }
  },
  {
    label: `${CYCLE_SIZE} HSB colors in the same order, repeating`,
    colorMode: HSB,
    run: (myp5, method) => {
      for (let i = 0; i < CALLS; i++) {
        myp5[method](...hsbCycle[cycleCounter++ % CYCLE_SIZE]);
      }
    }
  },
  {
    label: 'pre-created p5.Color (HSB), changed before each call',
    prepare: PRECREATED_INPUTS[1].prepare,
    run: (myp5, method, argList) => {
      for (let i = 0; i < CALLS; i++) {
        const c = argList[i % PALETTE_SIZE][0];
        // Alternates per pass through the palette. Alpha uses the sketch's
        // current RGB range, 0 to 255.
        c.setAlpha((i >> 4) & 1 ? 128 : 255);
        myp5[method](c);
      }
    }
  }
];

function prepareColors(myp5, input) {
  input.argList = input.prepare(myp5);
  for (const [c] of input.argList) myp5.red(c);
}

async function bootstrap(renderer) {
  let myp5;
  new p5(function (p) {
    p.setup = function () {
      p.createCanvas(100, 100, renderer);
      myp5 = p;
    };
  });
  await vi.waitFor(() => {
    if (myp5 === undefined) throw new Error('not ready');
  });
  return myp5;
}

// Keeps results reachable so construction cannot be optimized away.
let sink;

// Each bench creates its own sketch in beforeAll() and removes it in
// afterAll(), with FES set for that bench only.
function lifecycle(fesOff, makeSketch, removeSketch) {
  let previousFES;
  return {
    beforeAll: async () => {
      previousFES = p5.disableFriendlyErrors;
      p5.disableFriendlyErrors = fesOff;
      await makeSketch();
    },
    afterAll: () => {
      removeSketch();
      p5.disableFriendlyErrors = previousFES;
    }
  };
}

for (const fesOff of [false, true]) {
  const fesLabel = fesOff ? 'FES off' : 'FES on';

  test(`color() construction, ${fesLabel}`, { timeout: GROUP_TIMEOUT }, async ({
    bench
  }) => {
    let myp5;
    await bench.compare(
      ...INPUTS.map(input => {
        const hooks = lifecycle(
          fesOff,
          async () => {
            myp5 = await bootstrap();
            if (input.colorMode) myp5.colorMode(input.colorMode);
          },
          () => myp5.remove()
        );
        return bench(
          `color() ${input.label} x${CALLS}`,
          hooks,
          () => {
            const argList = input.argList;
            for (let i = 0; i < CALLS; i++) {
              sink = myp5.color(...argList[i % PALETTE_SIZE]);
            }
          }
        );
      }),
      options
    );
  });

  for (const [rendererLabel, renderer] of [
    ['P2D', undefined],
    ['WebGL', WEBGL]
  ]) {
    for (const method of ['fill', 'stroke']) {
      test(`${method}() ${rendererLabel}, ${fesLabel}`, { timeout: GROUP_TIMEOUT }, async ({
        bench
      }) => {
        let myp5;
        await bench.compare(
          ...[...INPUTS, ...PRECREATED_INPUTS, ...CUSTOM_INPUTS].map(input => {
            const hooks = lifecycle(
              fesOff,
              async () => {
                myp5 = await bootstrap(renderer);
                if (input.prepare) prepareColors(myp5, input);
                if (input.colorMode) myp5.colorMode(input.colorMode);
              },
              () => myp5.remove()
            );
            return bench(
              `${method}() ${input.label} x${CALLS}`,
              hooks,
              input.run
                ? () => input.run(myp5, method, input.argList)
                : () => {
                  const argList = input.argList;
                  for (let i = 0; i < CALLS; i++) {
                    myp5[method](...argList[i % PALETTE_SIZE]);
                  }
                }
            );
          }),
          options
        );
      });
    }
  }
}
