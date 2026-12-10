import p5 from '../../../src/app.js';
import { FES } from '../../../src/friendly_errors/fes.js';

suite('3D Primitives', function () {
  var myp5;

  beforeAll(function () {
    myp5 = new p5(function (p) {
      p.setup = function () {
        p.createCanvas(100, 100, p.WEBGL);
      };
    });
  });

  afterAll(function () {
    myp5.remove();
  });

  suite('p5.prototype.plane', function () {
    test('should be a function', function () {
      assert.ok(myp5.plane);
      assert.typeOf(myp5.plane, 'function');
    });
  });

  suite('p5.prototype.box', function () {
    test('should be a function', function () {
      assert.ok(myp5.box);
      assert.typeOf(myp5.box, 'function');
    });
  });

  suite('p5.prototype.sphere', function () {
    test('should be a function', function () {
      assert.ok(myp5.sphere);
      assert.typeOf(myp5.sphere, 'function');
    });
  });

  suite('p5.prototype.cylinder', function () {
    test('should be a function', function () {
      assert.ok(myp5.cylinder);
      assert.typeOf(myp5.cylinder, 'function');
    });

    suite('high-detail stroke warning (Fixes #8387)', function () {
      let warnSpy;

      beforeEach(function () {
        warnSpy = vi.spyOn(FES, 'warn');
        myp5.createCanvas(100, 100, myp5.WEBGL);
      });

      afterEach(function () {
        warnSpy.mockRestore();
      });

      test('warns via FES when drawing a high-detail cylinder with stroke', function () {
        myp5.stroke(0);
        myp5.cylinder(20, 100, 40, 40);
        expect(warnSpy).toHaveBeenCalled();
      });

      suite('with FES disabled', function () {
        let prevDisableFriendlyErrors;

        beforeEach(function () {
          prevDisableFriendlyErrors = p5.disableFriendlyErrors;
          p5.disableFriendlyErrors = true;
        });

        afterEach(function () {
          p5.disableFriendlyErrors = prevDisableFriendlyErrors;
        });

        test('no warning is logged', function () {
          myp5.stroke(0);
          myp5.cylinder(20, 100, 41, 40);
          expect(warnSpy).not.toHaveBeenCalled();
        });
      });

      test('no warning during buildGeometry', function () {
        myp5.stroke(0);
        myp5.buildGeometry(() => {
          myp5.cylinder(20, 100, 42, 40);
        });
        expect(warnSpy).not.toHaveBeenCalled();
      });
    });
  });

  suite('p5.prototype.cone', function () {
    test('should be a function', function () {
      assert.ok(myp5.cone);
      assert.typeOf(myp5.cone, 'function');
    });
  });

  suite('p5.prototype.ellipsoid', function () {
    test('should be a function', function () {
      assert.ok(myp5.ellipsoid);
      assert.typeOf(myp5.ellipsoid, 'function');
    });
  });

  suite('p5.prototype.torus', function () {
    test('should be a function', function () {
      assert.ok(myp5.torus);
      assert.typeOf(myp5.torus, 'function');
    });
  });
});
