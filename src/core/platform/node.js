/*
Node adapter, used in place of `platform.js` by the p5.node build.
*/

import { performance } from 'node:perf_hooks'

// There is no document to wait for
export const waitForDocumentReady = () => Promise.resolve();

export const handleUncaughtErrors = callback => {
  // Node rethrows unhandled promise rejections as uncaught exceptions, so they
  // are caught here too
  process.on('uncaughtExceptionMonitor', error => {
    if (error instanceof Error) callback(error);
  });
};

// TODO: maybe read process.argv[1]?
export const getUserScript = () => undefined;

// This prop is added in the wgpu code so we can identify it here
export const isCanvasElement = data => data?.isP5WGPUCanvas === true;

// TODO is this the right API?
export const markP5Canvas = () => {};

export const disableTouchActions = () => {};

// TODO is this the right API?
// TODO resize the window and surface once ngpu supports it
export const setCanvasSize = (elt, w, h, density) => {
  elt.width = w * density;
  elt.height = h * density;
};

// TODO is this the right API?
// No page to attach to on desktop
export const attachCanvas = () => {};

export function currentTimeMillis() {
  return performance.now();
}

// There are no canvases to measure text with, so use the font data
export const defaultTextMeasurer = 'fontData';

// Transparent main canvases aren't supported on node
export const mainCanvasAlphaMode = 'opaque';

// There is no ImageData in node, but anything with a width, height and data
// is accepted in its place
export const createImageData = (width, height) => ({
  width,
  height,
  data: new Uint8ClampedArray(width * height * 4)
});

// TODO: implement with a pixel buffer backend
export const createImageBackend = () => {
  throw new Error('Images are not supported on node yet');
};

export const decodeImage = () => {
  throw new Error('Images are not supported on node yet');
};

class FontFaceStub {
  constructor(family) {
    this.family = family
  }
  status = 'loaded';
  load() {
    return Promise.resolve();
  }
}

export let FontFaceClass = FontFaceStub;

export function createFontFace(name, path, descriptors, rawFont) {
  // TODO: put stuff in here so that p5.Font.variations() and p5.Font.metadata() work
  return new FontFaceStub(name)
}

export function mountFontFace(face) {
  return Promise.resolve()
}

// ngpu
import { Canvas, gpu, GPUTextureUsage, GPUShaderStage, GPUBufferUsage, GPUMapMode } from "ngpu";
export const ngpu = {
  Canvas, gpu, GPUTextureUsage, GPUShaderStage, GPUBufferUsage, GPUMapMode
};
