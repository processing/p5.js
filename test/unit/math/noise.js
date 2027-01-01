import noise from '../../../src/math/noise.js';
import { vi } from 'vitest';

suite('Noise', function () {
  const mockP5 = {
    _validateParameters: vi.fn()
  };
  const mockP5Prototype = {};

  beforeAll(function () {
    noise(mockP5, mockP5Prototype);
  });

  afterAll(function () {});

  // This could use some better  testing!
  // Just checking that we get an actual number now
  // 1D noise only

  var result;
  var results = [];

  suite('p5.prototype.noise', function () {
    beforeEach(function () {
      result = mockP5Prototype.noise(0);
    });
    test('should return a number', function () {
      assert.typeOf(result, 'number');
    });
    test('should return a number 0 < n < 1', function () {
      assert.isTrue(result > 0);
      assert.isTrue(result < 1);
    });
  });

  // Test for noiseSeed
  suite('p5.prototype.noiseSeed', function () {
    beforeEach(function () {
      mockP5Prototype.noiseSeed(99);
      var t = 0;
      for (var i = 0; i < 5; i++) {
        results[i] = mockP5Prototype.noise(t);
        t += 0.01;
      }
      mockP5Prototype.noiseSeed(99);
      t = 0;
      for (i = 5; i < 10; i++) {
        results[i] = mockP5Prototype.noise(t);
        t += 0.01;
      }
    });
    test('should return a number 0 < n < 1', function () {
      for (var i = 0; i < results.length; i++) {
        assert.typeOf(results[i], 'number');
        assert.isTrue(results[i] > 0);
        assert.isTrue(results[i] < 1);
      }
    });
    test('should return same sequence of numbers', function () {
      for (var i = 0; i < 5; i++) {
        assert.isTrue(results[i] === results[i + 5]);
      }
    });
  });

  
  suite('p5.prototype.noiseDetail', function () {
    afterEach(function () {
      // restore defaults so state doesn't leak into other tests
      mockP5Prototype.noiseDetail(4, 0.5);
    });

    test('defaults to 4 octaves and 0.5 falloff', function () {
      assert.equal(mockP5Prototype._getNoiseOctaves(), 4);
      assert.equal(mockP5Prototype._getNoiseAmpFalloff(), 0.5);
    });

    test('sets octaves and falloff', function () {
      mockP5Prototype.noiseDetail(8, 0.25);
      assert.equal(mockP5Prototype._getNoiseOctaves(), 8);
      assert.equal(mockP5Prototype._getNoiseAmpFalloff(), 0.25);
    });

    test('ignores zero and negative values', function () {
      mockP5Prototype.noiseDetail(6, 0.3);
      mockP5Prototype.noiseDetail(0, 0);
      mockP5Prototype.noiseDetail(-1, -0.2);
      assert.equal(mockP5Prototype._getNoiseOctaves(), 6);
      assert.equal(mockP5Prototype._getNoiseAmpFalloff(), 0.3);
    });

    test('resets falloff to 0.5 when it is omitted', function () {
      mockP5Prototype.noiseDetail(6, 0.25);
      mockP5Prototype.noiseDetail(8);
      assert.equal(mockP5Prototype._getNoiseOctaves(), 8);
      assert.equal(mockP5Prototype._getNoiseAmpFalloff(), 0.5);
    });

    test('changes the values returned by noise()', function () {
      mockP5Prototype.noiseSeed(99);
      mockP5Prototype.noiseDetail(1, 0.5);
      const smooth = mockP5Prototype.noise(0.37);
      mockP5Prototype.noiseSeed(99);
      mockP5Prototype.noiseDetail(8, 0.65);
      const detailed = mockP5Prototype.noise(0.37);
      assert.notEqual(smooth, detailed);
    });
  });

  // Each p5 instance should keep its own noise state, like random() does.
  suite('noise state per instance', function () {
    let instanceA, instanceB;

    beforeEach(function () {
      // Like real sketches, both instances share the same prototype methods
      instanceA = Object.create(mockP5Prototype);
      instanceB = Object.create(mockP5Prototype);
    });

    test('noiseSeed() on one instance does not change another', function () {
      instanceA.noiseSeed(1);
      const before = instanceA.noise(0.5);

      instanceB.noiseSeed(2);

      assert.strictEqual(instanceA.noise(0.5), before);
      assert.notStrictEqual(instanceB.noise(0.5), before);
    });

    test('noiseDetail() on one instance does not change another', function () {
      instanceA.noiseSeed(1);
      instanceB.noiseSeed(1);
      const before = instanceA.noise(0.5);

      instanceB.noiseDetail(8, 0.9);

      assert.strictEqual(instanceA.noise(0.5), before);
      assert.equal(instanceA._getNoiseOctaves(), 4);
      assert.equal(instanceA._getNoiseAmpFalloff(), 0.5);
      assert.equal(instanceB._getNoiseOctaves(), 8);
      assert.equal(instanceB._getNoiseAmpFalloff(), 0.9);
    });
  });
});
