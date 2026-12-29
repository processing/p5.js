// Renderer fields, besides `states`, that belong to one graphics rather than
// to the renderer as a whole, with a factory for their initial value
const perGraphicsFields = {
  _pushPopStack: () => [],
  _pushPopDepth: () => 0,
  _currentShape: () => undefined,
  _clipping: () => false,
  _clipInvert: () => false,
  _clipDepths: () => [],
  _textContextSavedStack: () => [],
  _isClipApplied: () => false,
  _stencilTestOn: () => false,
  _isErasing: () => false,
  preEraseBlend: () => undefined,
  _simpleLines: () => false
};

export class GraphicsFramebufferAdapter {
  isGraphics = true;

  constructor(renderer, width, height) {
    this.renderer = renderer;
    this.fbo = this.renderer.createFramebuffer({ width, height });

    const states = renderer._createDefaultStates();
    const camera = this.fbo.defaultCamera;
    // Copying the camera's matrices avoids importing Matrix, which would
    // bundle a second copy of it and its dependencies into p5.webgpu.js
    states.uModelMatrix = camera.cameraMatrix.copy().reset();
    states.uViewMatrix = camera.cameraMatrix.copy();
    states.uPMatrix = camera.projMatrix.copy();
    states.curCamera = camera;

    // This graphics' copy of the renderer state while it is not active
    this.saved = { states };
    for (const key in perGraphicsFields) {
      this.saved[key] = perGraphicsFields[key]();
    }

    // The renderer's own values while this graphics is active
    this.outer = {};
    this._activeDepth = 0;
  }

  get width() {
    return this.fbo.width;
  }

  get height() {
    return this.fbo.height;
  }

  resizeCanvas(width, height) {
    this.fbo.resize(width, height);
    const { states } = this.saved;
    if (states.curCamera === this.fbo.defaultCamera) {
      states.uPMatrix.set(this.fbo.defaultCamera.projMatrix);
      states.uViewMatrix.set(this.fbo.defaultCamera.cameraMatrix);
    }
  }

  pixelDensity(d) {
    return this.fbo.pixelDensity(d);
  }

  get pixels() {
    return this.fbo.pixels;
  }

  loadPixels() {
    return this.fbo.loadPixels();
  }

  updatePixels() {
    return this.fbo.updatePixels();
  }

  get(...args) {
    return this.fbo.get(...args);
  }

  remove() {
    if (this._removed) return;
    this._removed = true;
    this.fbo.remove();
    this.onRemove?.();
  }

  activate() {
    if (this._activeDepth++ > 0) return;
    const renderer = this.renderer;
    for (const key in this.saved) {
      this.outer[key] = renderer[key];
      renderer[key] = this.saved[key];
    }
    this.fbo._attach();
    renderer._applyStencilTestIfClipping();
  }

  deactivate() {
    if (--this._activeDepth > 0) return;
    const renderer = this.renderer;
    for (const key in this.saved) {
      this.saved[key] = renderer[key];
      renderer[key] = this.outer[key];
    }
    this.fbo._detach();
    renderer._applyStencilTestIfClipping();
  }
}

export function graphicsFramebufferAdapter(p5) {
  for (const method in p5.Graphics.prototype) {
    if (!(method in GraphicsFramebufferAdapter.prototype)) {
      GraphicsFramebufferAdapter.prototype[method] = function(...args) {
        this.activate();
        const res = this.renderer._pInst[method](...args);
        if (res?.then) {
          return res.then((v) => {
            this.deactivate();
            return v;
          })
        } else {
          this.deactivate();
          return res;
        }
      };
    }
  }
}
