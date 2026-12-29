import PixelBufferImageBackend from '../../../src/image/pixelBufferImageBackend.js';

const solid = (width, height, [r, g, b, a]) => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data.set([r, g, b, a], i);
  }
  return { width, height, data };
};

suite('PixelBufferImageBackend', function () {
  test('starts transparent at the requested size', function () {
    const backend = new PixelBufferImageBackend(3, 2);
    assert.equal(backend.width, 3);
    assert.equal(backend.height, 2);
    assert.deepEqual(
      Array.from(backend.getPixels(0, 0, 3, 2).data),
      new Array(24).fill(0)
    );
  });

  test('load takes the decoded pixels and size', function () {
    const backend = new PixelBufferImageBackend(1, 1);
    backend.load(solid(2, 2, [1, 2, 3, 4]));
    assert.equal(backend.width, 2);
    assert.equal(backend.height, 2);
    assert.deepEqual(Array.from(backend.getPixels(1, 1, 1, 1).data), [1, 2, 3, 4]);
  });

  test('setPixels writes at a position, clipped to the image', function () {
    const backend = new PixelBufferImageBackend(3, 3);
    backend.setPixels(solid(2, 2, [255, 0, 0, 255]), 2, 2);
    assert.deepEqual(Array.from(backend.getPixels(2, 2, 1, 1).data), [255, 0, 0, 255]);
    assert.deepEqual(Array.from(backend.getPixels(1, 1, 1, 1).data), [0, 0, 0, 0]);
  });

  test('setPixels with a dirty rect only writes that part', function () {
    const backend = new PixelBufferImageBackend(4, 4);
    backend.setPixels(solid(4, 4, [9, 9, 9, 9]), 0, 0, { x: 1, y: 1, w: 2, h: 2 });
    const alpha = Array.from(backend.getPixels(0, 0, 4, 4).data).filter(
      (_, i) => i % 4 === 3
    );
    assert.deepEqual(alpha, [
      0, 0, 0, 0,
      0, 9, 9, 0,
      0, 9, 9, 0,
      0, 0, 0, 0
    ]);
  });

  test('getPixels is transparent outside of the image', function () {
    const backend = new PixelBufferImageBackend(1, 1);
    backend.load(solid(1, 1, [5, 5, 5, 255]));
    const out = backend.getPixels(-1, 0, 2, 1);
    assert.deepEqual(Array.from(out.data), [0, 0, 0, 0, 5, 5, 5, 255]);
  });

  test('clear zeroes a region', function () {
    const backend = new PixelBufferImageBackend(2, 1);
    backend.load(solid(2, 1, [5, 5, 5, 255]));
    backend.clear(0, 0, 1, 1);
    assert.deepEqual(
      Array.from(backend.getPixels(0, 0, 2, 1).data),
      [0, 0, 0, 0, 5, 5, 5, 255]
    );
  });

  test('textureSource has the shape the renderer uploads', function () {
    const backend = new PixelBufferImageBackend(2, 3);
    const source = backend.textureSource();
    assert.equal(source.width, 2);
    assert.equal(source.height, 3);
    assert.equal(source.data.length, 2 * 3 * 4);
  });

  test('resize hands the pixels to native code and takes the result', function () {
    const calls = [];
    const nativeHooks = {
      resizeImage: (...args) => {
        calls.push(args);
        return new Uint8Array(4 * 4 * 4).fill(7);
      }
    };
    const backend = new PixelBufferImageBackend(2, 2, nativeHooks);
    backend.resize(4, 4);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].slice(1), [2, 2, 4, 4]);
    assert.equal(backend.width, 4);
    assert.equal(backend.height, 4);
    assert.deepEqual(Array.from(backend.getPixels(3, 3, 1, 1).data), [7, 7, 7, 7]);
  });

  test('operations that are not implemented throw', function () {
    const backend = new PixelBufferImageBackend(1, 1);
    assert.throws(() => backend.composite(), /not supported on node yet/);
    assert.throws(() => backend.replace(), /not supported on node yet/);
    assert.throws(() => backend.filter(), /not supported on node yet/);
    assert.throws(() => backend.mask(), /not supported on node yet/);
    assert.throws(() => backend.blend(), /not supported on node yet/);
    assert.throws(() => backend.encode(), /not supported on node yet/);
  });
});
