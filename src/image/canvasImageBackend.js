import Filters from './filters';

class CanvasImageBackend {
  constructor(width, height) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    this.drawingContext = this.canvas.getContext('2d');
  }

  get width() {
    return this.canvas.width;
  }

  get height() {
    return this.canvas.height;
  }

  setSize(width, height) {
    this.canvas.width = width;
    this.canvas.height = height;
  }

  load(decoded) {
    this.setSize(decoded.width, decoded.height);
    this.drawingContext.drawImage(decoded, 0, 0);
  }

  getPixels(x, y, w, h) {
    return this.drawingContext.getImageData(x, y, w, h);
  }

  setPixels(imageData, x, y, dirtyRect) {
    if (dirtyRect) {
      this.drawingContext.putImageData(
        imageData,
        x,
        y,
        dirtyRect.x,
        dirtyRect.y,
        dirtyRect.w,
        dirtyRect.h
      );
    } else {
      this.drawingContext.putImageData(imageData, x, y);
    }
  }

  clear(x, y, w, h) {
    this.drawingContext.clearRect(x, y, w, h);
  }

  resize(width, height) {
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = width;
    tempCanvas.height = height;
    tempCanvas
      .getContext('2d')
      .drawImage(
        this.canvas,
        0,
        0,
        this.canvas.width,
        this.canvas.height,
        0,
        0,
        width,
        height
      );

    // Resizing the canvas clears it, so copy the resampled pixels back
    this.setSize(width, height);
    this.drawingContext.drawImage(
      tempCanvas,
      0,
      0,
      width,
      height,
      0,
      0,
      width,
      height
    );
  }

  composite(src, sRect, dRect) {
    this.drawingContext.drawImage(
      src.canvas,
      sRect.x,
      sRect.y,
      sRect.w,
      sRect.h,
      dRect.x,
      dRect.y,
      dRect.w,
      dRect.h
    );
  }

  // Both run `draw`, which composites onto this backend (e.g. via copy()),
  // with the given blend applied
  mask(draw) {
    this._withComposite('destination-in', draw);
  }

  blend(blendMode, draw) {
    this._withComposite(blendMode, draw);
  }

  _withComposite(operation, draw) {
    const ctx = this.drawingContext;
    const currBlend = ctx.globalCompositeOperation;
    ctx.globalCompositeOperation = operation;
    draw();
    ctx.globalCompositeOperation = currBlend;
  }

  replace(src, x, y, scale, w, h) {
    const ctx = this.drawingContext;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(scale, scale);
    ctx.clearRect(x, y, w, h);
    ctx.drawImage(src.canvas, x, y);
    ctx.restore();
  }

  filter(func, value) {
    Filters.apply(this.canvas, func, value);
  }

  encode(mimeType) {
    return new Promise(resolve => {
      this.canvas.toBlob(resolve, mimeType);
    });
  }

  textureSource() {
    return this.canvas;
  }
}

export default CanvasImageBackend;
