/*
Browser adapter. Everything p5 needs from its host environment should go
through this module, so that non-browser builds can swap in
alternate implementations instead.
*/

import { validFontTypesRe, invalidFontError } from "../../type/fontTypes";
import CanvasImageBackend from "../../image/canvasImageBackend";

// How text is measured by default: with a canvas, or with font data
export const defaultTextMeasurer = 'canvas';

// How the main WebGPU canvas is composited with the page
export const mainCanvasAlphaMode = 'premultiplied';

export const createImageData = (width, height) => new ImageData(width, height);

// Fetches a path or URL, resolving to a Response
export const fetchResource = path =>
  fetch(path, { method: 'GET', mode: 'cors' });

export const createImageBackend = (width, height) =>
  new CanvasImageBackend(width, height);

export const decodeImage = (data, contentType) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    const blob = new Blob([data], { type: contentType });
    const url = URL.createObjectURL(blob);

    img.onerror = e => {
      URL.revokeObjectURL(url);
      reject(e);
    };

    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };

    img.src = url;
  });

// make a promise that resolves when the document is ready
export const waitForDocumentReady = () => {
  if (typeof document !== "undefined") {
    return new Promise((resolve, reject) => {
      // if the page is ready, initialize p5 immediately
      if (document.readyState === "complete") {
        resolve();
        // if the page is still loading, add an event listener
        // and initialize p5 as soon as it finishes loading
      } else {
        window.addEventListener("load", resolve, false);
      }
    });
  }
};

export const handleUncaughtErrors = (callback) => {
  const handler = (e) => {
    let error;
    if (e instanceof ErrorEvent) {
      error = e.error;
    } else if (e instanceof PromiseRejectionEvent) {
      error = e.reason;
      if (!(error instanceof Error)) return;
    }
    if (error) callback(error);
  };
  window.addEventListener("error", handler, false);
  window.addEventListener("unhandledrejection", handler, false);
};

export const getUserScript = () => {
  // TODO: think of a more robust way to get the user's code. Refer to
  // https://github.com/processing/p5.js/pull/7293.
  const scripts = document.querySelectorAll("script");
  return scripts[scripts.length - 1];
};

export const isCanvasElement = (data) => data instanceof HTMLCanvasElement;

// TODO is this the right API?
export const markP5Canvas = (elt, id) => {
  if (elt instanceof OffscreenCanvas) return;
  elt.id = id;
  elt.classList.add("p5Canvas");
};

export const disableTouchActions = (elt) => {
  elt.style["touch-action"] = "none";
};

// TODO is this the right API?
export const setCanvasSize = (elt, w, h, density) => {
  if (elt instanceof OffscreenCanvas) return;
  elt.width = w * density;
  elt.height = h * density;
  elt.style.width = `${w}px`;
  elt.style.height = `${h}px`;
};

// TODO is this the right API?
export const attachCanvas = (elt, userNode) => {
  if (elt instanceof OffscreenCanvas) return;
  if (userNode) {
    // user input node case
    userNode.appendChild(elt);
  } else {
    //create main element
    if (document.getElementsByTagName("main").length === 0) {
      let m = document.createElement("main");
      document.body.appendChild(m);
    }
    //append canvas to main
    document.getElementsByTagName("main")[0].appendChild(elt);
  }
};

export function currentTimeMillis() {
  return window.performance.now();
}

export const FontFaceClass = FontFace;

export function sanitizeFontName(name) {
  if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(name)) {
    name = "'" + String(name).replace(/[\\']/g, "\\$&") + "'";
  }
  return name;
}

export function createFontFace(name, path, descriptors, rawFont) {
  name = sanitizeFontName(name);
  let fontArg = rawFont?._compressedData ?? rawFont?._data;
  if (!fontArg) {
    if (!validFontTypesRe.test(path)) {
      throw Error(invalidFontError);
    }
    if (!path.startsWith("url(")) {
      path = "url(" + path + ")";
    }
    fontArg = path;
  }

  if ((rawFont?.fvar?.length ?? 0) > 0) {
    descriptors = descriptors || {};
    for (const [tag, minVal, , maxVal] of rawFont.fvar[0]) {
      if (tag === "wght") {
        descriptors.weight = `${minVal} ${maxVal}`;
      } else if (tag === "wdth") {
        descriptors.stretch = `${minVal}% ${maxVal}%`;
      }
      // TODO add other descriptors
    }
  }

  // create/return the FontFace object
  let face = new FontFace(name, fontArg, descriptors);
  if (face.status === "error") {
    throw Error('Failed to create FontFace for "' + name + '"');
  }
  return face;
}

export async function mountFontFace(face) {
  // load if we need to
  if (face.status !== 'loaded') await face.load();

  // add it to the document
  document.fonts.add(face);

  // ensure the font is ready to be rendered
  await document.fonts.ready;
}

export const ngpu = {
  Canvas: null,
  OffscreenCanvas,
  gpu: navigator.gpu,
  // These are individually defined to accommodate Linux not supporting WebGPU yet
  GPUTextureUsage: globalThis.GPUTextureUsage,
  GPUShaderStage: globalThis.GPUShaderStage,
  GPUBufferUsage: globalThis.GPUBufferUsage,
  GPUMapMode: globalThis.GPUMapMode
};
