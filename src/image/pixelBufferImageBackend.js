/*
Node image backend: pixels are just an RGBA Uint8ClampedArray with
unmultiplied alpha, like p5's `pixels`. This is also the format we upload data
to the GPU in.
*/

// A Uint8Array view of the Uint8ClampedArray data, used to send to native
// functions that need this format
const asBytes = data => new Uint8Array(data.buffer, data.byteOffset, data.length);
// The reverse, for bringing back the results from native functions
const asClamped = bytes =>
  new Uint8ClampedArray(bytes.buffer, bytes.byteOffset, bytes.length);

// Copies the w x h block at (sx, sy) in src to (dx, dy) in dst, skipping
// whatever falls outside of either buffer
const copyRect = (src, sw, sh, sx, sy, dst, dw, dh, dx, dy, w, h) => {
  if (sx < 0) { dx -= sx; w += sx; sx = 0; }
  if (sy < 0) { dy -= sy; h += sy; sy = 0; }
  if (dx < 0) { sx -= dx; w += dx; dx = 0; }
  if (dy < 0) { sy -= dy; h += dy; dy = 0; }
  w = Math.min(w, sw - sx, dw - dx);
  h = Math.min(h, sh - sy, dh - dy);
  if (w <= 0 || h <= 0) return;
  for (let row = 0; row < h; row++) {
    const from = ((sy + row) * sw + sx) * 4;
    const to = ((dy + row) * dw + dx) * 4;
    dst.set(src.subarray(from, from + w * 4), to);
  }
};

class PixelBufferImageBackend {
  constructor(width, height, nativeHooks) {
    this._nativeHooks = nativeHooks;
    this.setSize(width, height);
  }

  get width() {
    return this._width;
  }

  get height() {
    return this._height;
  }

  setSize(width, height) {
    this._width = width;
    this._height = height;
    this.data = new Uint8ClampedArray(width * height * 4);
  }

  load(decoded) {
    this._width = decoded.width;
    this._height = decoded.height;
    this.data = new Uint8ClampedArray(
      decoded.data.buffer,
      decoded.data.byteOffset,
      decoded.data.length
    );
  }

  getPixels(x, y, w, h) {
    const out = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
    copyRect(this.data, this._width, this._height, x, y, out.data, w, h, 0, 0, w, h);
    return out;
  }

  setPixels(imageData, x, y, dirtyRect) {
    const { x: dx, y: dy, w, h } = dirtyRect || {
      x: 0,
      y: 0,
      w: imageData.width,
      h: imageData.height
    };
    copyRect(
      imageData.data, imageData.width, imageData.height, dx, dy,
      this.data, this._width, this._height, x + dx, y + dy, w, h
    );
  }

  clear(x, y, w, h) {
    const zeros = new Uint8ClampedArray(Math.max(w, 0) * Math.max(h, 0) * 4);
    copyRect(zeros, w, h, 0, 0, this.data, this._width, this._height, x, y, w, h);
  }

  textureSource() {
    return { width: this._width, height: this._height, data: this.data };
  }

  resize(width, height) {
    this.data = asClamped(
      this._nativeHooks.resizeImage(
        asBytes(this.data),
        this._width,
        this._height,
        width,
        height
      )
    );
    this._width = width;
    this._height = height;
  }

  composite() {
    throw new Error('Copying between images is not supported on node yet');
  }

  replace() {
    throw new Error('p5.Image.set with an image is not supported on node yet');
  }

  mask() {
    throw new Error('p5.Image.mask is not supported on node yet');
  }

  blend() {
    throw new Error('p5.Image.blend is not supported on node yet');
  }

  filter() {
    throw new Error('p5.Image.filter is not supported on node yet');
  }

  encode() {
    throw new Error('Saving images is not supported on node yet');
  }
}

export default PixelBufferImageBackend;
