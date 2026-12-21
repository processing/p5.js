import p5 from '../../../src/app.js';
import { vi } from 'vitest';

suite('Vertex', function () {
  var myp5;

  beforeEach(function () {
    new p5(function (p) {
      p.setup = function () {
        myp5 = p;
      };
    });
  });

  afterEach(function () {
    vi.restoreAllMocks();
    myp5.remove();
  });

  suite('p5.prototype.beginShape', function () {
    test('should be a function', function () {
      assert.ok(myp5.beginShape);
      assert.typeOf(myp5.beginShape, 'function');
    });
  });

  suite('p5.prototype.bezierVertex', function () {
    test('should be a function', function () {
      assert.ok(myp5.bezierVertex);
      assert.typeOf(myp5.bezierVertex, 'function');
    });
  });

  suite('p5.prototype.bezierOrder', function () {
    test('should be a function', function () {
      assert.ok(myp5.bezierOrder);
      assert.typeOf(myp5.bezierOrder,'function');
    });

    test('should warn when the order is not 2 or 3', function () {
      const _friendlyErrorStub = vi.spyOn(p5, '_friendlyError');
      myp5.bezierOrder(4);
      expect(_friendlyErrorStub).toHaveBeenCalledTimes(1);
    });

    test('should not warn for an order of 2', function () {
      const _friendlyErrorStub = vi.spyOn(p5, '_friendlyError');
      myp5.bezierOrder(2);
      expect(_friendlyErrorStub).not.toHaveBeenCalled();
    });

    test('should not warn for an order of 3', function () {
      const _friendlyErrorStub = vi.spyOn(p5, '_friendlyError');
      myp5.bezierOrder(3);
      expect(_friendlyErrorStub).not.toHaveBeenCalled();
    });

    test('should not warn when reading the current order', function () {
      const _friendlyErrorStub = vi.spyOn(p5, '_friendlyError');
      myp5.bezierOrder();
      expect(_friendlyErrorStub).not.toHaveBeenCalled();
    });

  });

  suite('p5.prototype.splineVertex', function () {
    test('should be a function', function () {
      assert.ok(myp5.splineVertex);
      assert.typeOf(myp5.splineVertex, 'function');
    });
  });

  suite('p5.prototype.arcVertex', function () {
    const toVertices = shape => {
      const converter = new p5.PrimitiveToVerticesConverter({ curveDetail: 1 });
      shape.accept(converter);
      return converter.contours;
    };

    test('should be a function', function () {
      assert.ok(myp5.arcVertex);
      assert.typeOf(myp5.arcVertex, 'function');
    });

    test('two calls build one arc segment after the previous vertex', function () {
      myp5.createCanvas(100, 100);
      myp5.beginShape();
      myp5.vertex(20, 50);
      myp5.arcVertex(50, 20);
      myp5.arcVertex(80, 50);
      myp5.arcVertex(50, 80);
      myp5.arcVertex(20, 50);
      myp5.endShape();
      const primitives = myp5._renderer.currentShape.contours[0].primitives;
      assert.equal(primitives.length, 3);
      assert.instanceOf(primitives[1], p5.ArcSegment);
      assert.instanceOf(primitives[2], p5.ArcSegment);
      assert.equal(primitives[1].vertexCount, 2);
    });

    test('samples a circular arc through the three points', function () {
      myp5.createCanvas(100, 100);
      myp5.beginShape();
      myp5.vertex(20, 50);
      myp5.arcVertex(50, 20);
      myp5.arcVertex(80, 50);
      myp5.endShape();
      const [contour] = toVertices(myp5._renderer.currentShape);

      assert.isAbove(contour.length, 10);
      for (const { position } of contour) {
        assert.closeTo(position.dist(myp5.createVector(50, 50)), 30, 1e-9);
        // The arc goes over the top, through (50, 20)
        assert.isAtMost(position.y, 50 + 1e-9);
      }
      assert.deepEqual(contour[0].position.array(), [20, 50, 0]);
      assert.isTrue(contour.some(v => v.position.dist(myp5.createVector(50, 20)) < 1e-9));
      assert.closeTo(contour.at(-1).position.x, 80, 1e-9);
      assert.closeTo(contour.at(-1).position.y, 50, 1e-9);
    });

    test('can sweep more than half a circle', function () {
      myp5.createCanvas(100, 100);
      myp5.beginShape();
      myp5.vertex(50, 20);
      myp5.arcVertex(80, 50);
      myp5.arcVertex(20, 50);
      myp5.endShape();
      const [contour] = toVertices(myp5._renderer.currentShape);
      // Three quarters of the circle, passing below the center
      assert.closeTo(contour.at(-1).position.x, 20, 1e-9);
      assert.isTrue(contour.some(v => v.position.y > 79));
    });

    test('draws straight lines when the points are collinear', function () {
      myp5.createCanvas(100, 100);
      myp5.beginShape();
      myp5.vertex(10, 10);
      myp5.arcVertex(20, 20);
      myp5.arcVertex(40, 40);
      myp5.endShape();
      const shape = myp5._renderer.currentShape;
      assert.isNull(shape.contours[0].primitives[1].getArcGeometry());
      const [contour] = toVertices(shape);
      assert.deepEqual(
        contour.map(v => v.position.array().slice(0, 2)),
        [[10, 10], [20, 20], [40, 40]]
      );
    });

    test('works inside beginContour()', function () {
      myp5.createCanvas(100, 100);
      myp5.beginShape();
      myp5.vertex(0, 0);
      myp5.vertex(100, 0);
      myp5.vertex(100, 100);
      myp5.beginContour();
      myp5.vertex(40, 50);
      myp5.arcVertex(50, 40);
      myp5.arcVertex(60, 50);
      myp5.endContour(myp5.CLOSE);
      myp5.endShape(myp5.CLOSE);
      const contours = myp5._renderer.currentShape.contours;
      assert.instanceOf(contours[1].primitives[1], p5.ArcSegment);
      const arc = contours[1].primitives[1].getArcGeometry();
      assert.closeTo(arc.center[0], 50, 1e-9);
      assert.closeTo(arc.center[1], 50, 1e-9);
      assert.closeTo(arc.radius, 10, 1e-9);
    });
  });

  suite('p5.prototype.endShape', function () {
    test('should be a function', function () {
      assert.ok(myp5.endShape);
      assert.typeOf(myp5.endShape, 'function');
    });
  });

  suite('p5.prototype.vertex', function () {
    test('should be a function', function () {
      assert.ok(myp5.vertex);
      assert.typeOf(myp5.vertex, 'function');
    });
  });

  suite('path segment batching', function () {
    test('consecutive line vertices batch into one segment', function () {
      myp5.createCanvas(50, 50);
      myp5.beginShape();
      for (let i = 0; i < 5; i++) {
        myp5.vertex(i * 10, 5);
      }
      const primitives = myp5._renderer.currentShape.contours[0].primitives;
      // one anchor plus one polyline segment holding the remaining vertices
      assert.equal(primitives.length, 2);
      assert.equal(primitives[1].vertexCount, 4);
      myp5.endShape();
    });

    test('endShape(CLOSE) keeps the closing vertex in its own segment', function () {
      myp5.createCanvas(50, 50);
      myp5.beginShape();
      myp5.vertex(0, 0);
      myp5.vertex(10, 0);
      myp5.vertex(10, 10);
      myp5.endShape(myp5.CLOSE);
      const primitives = myp5._renderer.currentShape.contours[0].primitives;
      // anchor + batched polyline + separate closing segment
      assert.equal(primitives.length, 3);
      assert.equal(primitives[1].vertexCount, 2);
      assert.isFalse(primitives[1].isClosing);
      assert.equal(primitives[2].vertexCount, 1);
      assert.isTrue(primitives[2].isClosing);
    });

    test('line vertices after a spline segment start a new segment', function () {
      myp5.createCanvas(50, 50);
      myp5.beginShape();
      myp5.vertex(0, 0);
      myp5.splineVertex(10, 0);
      myp5.vertex(20, 0);
      myp5.vertex(30, 0);
      const primitives = myp5._renderer.currentShape.contours[0].primitives;
      // anchor + spline segment + one batched polyline segment
      assert.equal(primitives.length, 3);
      assert.equal(primitives[2].vertexCount, 2);
      myp5.endShape();
    });

    test('beginContour() batches independently per contour', function () {
      myp5.createCanvas(50, 50);
      myp5.beginShape();
      myp5.vertex(0, 0);
      myp5.vertex(40, 0);
      myp5.vertex(40, 40);
      myp5.beginContour();
      myp5.vertex(10, 10);
      myp5.vertex(20, 10);
      myp5.vertex(20, 20);
      myp5.endContour();
      const contours = myp5._renderer.currentShape.contours;
      assert.equal(contours.length, 2);
      assert.equal(contours[0].primitives.length, 2);
      assert.equal(contours[0].primitives[1].vertexCount, 2);
      assert.equal(contours[1].primitives.length, 2);
      assert.equal(contours[1].primitives[1].vertexCount, 2);
      myp5.endShape();
    });

    test('non-PATH shapes keep using primitive capacity', function () {
      myp5.createCanvas(50, 50);
      myp5.beginShape(myp5.TRIANGLES);
      for (let i = 0; i < 6; i++) {
        myp5.vertex(i * 5, i * 5);
      }
      const primitives = myp5._renderer.currentShape.contours[0].primitives;
      assert.equal(primitives.length, 2);
      assert.equal(primitives[0].vertexCount, 3);
      assert.equal(primitives[1].vertexCount, 3);
      myp5.endShape();
    });
  });
});
