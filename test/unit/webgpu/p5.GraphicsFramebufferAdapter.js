import p5 from '../../../src/app.js';
import rendererWebGPU from '../../../src/webgpu/p5.RendererWebGPU';
import {
  GraphicsFramebufferAdapter,
  graphicsFramebufferAdapter
} from '../../../src/webgpu/p5.GraphicsFramebufferAdapter';

p5.registerAddon(rendererWebGPU);
p5.disableWebGLFallback = true;
graphicsFramebufferAdapter(p5);

suite('WebGPU GraphicsFramebufferAdapter', function () {
  let myp5;
  let prevPixelRatio;
  let adapter;

  const fillOf = (states) => [...states.fillColor._getRGBA()];

  beforeAll(async function () {
    prevPixelRatio = window.devicePixelRatio;
    window.devicePixelRatio = 1;
    myp5 = await new Promise((res) => {
      new p5(function (p) {
        p.setup = function () {
          res(p);
        };
      });
    });
  });

  beforeEach(async function () {
    await myp5.createCanvas(20, 20, myp5.WEBGPU);
    adapter = new GraphicsFramebufferAdapter(myp5._renderer, 10, 10);
  });

  afterAll(function () {
    myp5.remove();
    window.devicePixelRatio = prevPixelRatio;
  });

  test('state set through the adapter does not change the main canvas', function () {
    const renderer = myp5._renderer;
    myp5.fill(255, 0, 0);
    const mainFill = fillOf(renderer.states);

    adapter.fill(0, 0, 255);

    expect(fillOf(renderer.states)).toEqual(mainFill);
    expect(fillOf(adapter.saved.states)).toEqual([0, 0, 1, 1]);
  });

  test('the adapter keeps its state between calls', function () {
    adapter.fill(0, 0, 255);
    myp5.fill(255, 0, 0);
    adapter.noStroke();

    expect(fillOf(adapter.saved.states)).toEqual([0, 0, 1, 1]);
    expect(adapter.saved.states.strokeColor).toBeNull();
    expect(myp5._renderer.states.strokeColor).not.toBeNull();
  });

  test('a new adapter starts from default state, not the main canvas state', function () {
    myp5.fill(255, 0, 0);
    const fresh = new GraphicsFramebufferAdapter(myp5._renderer, 10, 10);
    expect(fillOf(fresh.saved.states)).toEqual([1, 1, 1, 1]);
  });

  test('push and pop pair up across separate calls without touching the main stack', function () {
    const renderer = myp5._renderer;
    const mainDepth = renderer._pushPopDepth;

    adapter.fill(0, 0, 255);
    adapter.push();
    adapter.fill(0, 255, 0);
    expect(fillOf(adapter.saved.states)).toEqual([0, 1, 0, 1]);
    expect(renderer._pushPopDepth).toEqual(mainDepth);
    adapter.pop();

    expect(fillOf(adapter.saved.states)).toEqual([0, 0, 1, 1]);
    expect(renderer._pushPopDepth).toEqual(mainDepth);
  });

  test('draws into its own framebuffer and leaves the main target restored', async function () {
    const renderer = myp5._renderer;
    const targetBefore = renderer.activeFramebuffer();
    adapter.background(255, 0, 0);
    expect(renderer.activeFramebuffer()).toBe(targetBefore);
    expect(renderer.activeFramebuffers).not.toContain(adapter.fbo);

    await adapter.fbo.loadPixels();
    expect([...adapter.fbo.pixels.slice(0, 4)]).toEqual([255, 0, 0, 255]);
  });
});
