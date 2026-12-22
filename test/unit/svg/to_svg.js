import { suite } from 'vitest';
import p5 from '../../../src/app.js';

suite('_toSVG() & SVGVisitor hitTarget/container options', function () {
  let myp5;

  beforeEach(function () {
    myp5 = new p5(function (p) {
      p.setup = function () {
        p.createCanvas(200, 200);
      };
      p.draw = function () {};
    });
  });

  afterEach(function () {
    myp5.remove();
  });

  test('returns a <g> with visual fill and stroke by default', function () {
    const s = myp5.buildShape(() => {
      myp5.fill(255, 0, 0);
      myp5.stroke(0, 0, 255);
      myp5.strokeWeight(3);
      myp5.rect(10, 20, 50, 30);
    });

    const g = s._toSVG();
    assert.equal(g.tagName.toLowerCase(), 'g');
    const rect = g.querySelector('rect');
    assert.isNotNull(rect);
    assert.equal(rect.getAttribute('fill'), '#ff0000');
    assert.equal(rect.getAttribute('stroke'), '#0000ff');
    assert.equal(rect.getAttribute('stroke-width'), '3');
  });

  test('renders into provided container without overwriting container attributes', function () {
    const s = myp5.buildShape(() => {
      myp5.rect(0, 0, 40, 20);
    });
    const container = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    container.setAttribute('id', 'custom-container');

    const result = s._toSVG({ hitTarget: true, container });
    assert.strictEqual(result, container);
    assert.equal(container.getAttribute('id'), 'custom-container');
    assert.isNull(container.getAttribute('viewBox'));
    assert.isNull(container.getAttribute('width'));
    assert.isNotNull(container.querySelector('rect'));
  });

  test('hitTarget mode uses transparent fill/stroke, preserves strokeWeight/strokeCap, and omits opacity', function () {
    const s = myp5.buildShape(() => {
      myp5.fill(255, 0, 0, 128);
      myp5.stroke(0, 255, 0, 200);
      myp5.strokeWeight(5);
      myp5.strokeCap(myp5.ROUND);
      myp5.rect(10, 10, 60, 40);
    });

    const g = s._toSVG({ hitTarget: true });
    const rect = g.querySelector('rect');
    assert.isNotNull(rect);
    assert.equal(rect.getAttribute('fill'), 'transparent');
    assert.equal(rect.getAttribute('stroke'), 'transparent');
    assert.equal(rect.getAttribute('stroke-width'), '5');
    assert.equal(rect.getAttribute('stroke-linecap'), 'round');
    assert.equal(rect.getAttribute('pointer-events'), 'visiblePainted');
    assert.isNull(rect.getAttribute('fill-opacity'));
    assert.isNull(rect.getAttribute('stroke-opacity'));
  });

  test('hitTarget mode keeps noFill() and alpha=0 shapes as fill="none" / stroke="none"', function () {
    const s = myp5.buildShape(() => {
      myp5.noFill();
      myp5.stroke(0);
      myp5.strokeWeight(4);
      myp5.rect(5, 5, 30, 30);

      myp5.fill(255, 0, 0, 0);
      myp5.stroke(0, 0, 255, 0);
      myp5.circle(80, 80, 20);
    });

    const g = s._toSVG({ hitTarget: true });
    const rect = g.querySelector('rect');
    assert.equal(rect.getAttribute('fill'), 'none');
    assert.equal(rect.getAttribute('stroke'), 'transparent');

    const circle = g.querySelector('circle');
    assert.equal(circle.getAttribute('fill'), 'none');
    assert.equal(circle.getAttribute('stroke'), 'none');
  });

  test('hitTarget mode treats strokeWeight(0) as stroke="none" and supports custom pointerEvents', function () {
    const s = myp5.buildShape(() => {
      myp5.fill(255, 0, 0);
      myp5.stroke(0);
      myp5.strokeWeight(0);
      myp5.rect(0, 0, 40, 40);
    });

    const g = s._toSVG({ hitTarget: true, pointerEvents: 'all' });
    const rect = g.querySelector('rect');
    assert.equal(rect.getAttribute('fill'), 'transparent');
    assert.equal(rect.getAttribute('stroke'), 'none');
    assert.isNull(rect.getAttribute('stroke-width'));
    assert.equal(rect.getAttribute('pointer-events'), 'all');
  });

  test('hitTarget mode preserves nested ScopeNode transforms and closed beginShape() paths', function () {
    const s = myp5.buildShape(() => {
      myp5.push();
      myp5.translate(15, 25);
      myp5.fill(0, 128, 255);
      myp5.noStroke();
      myp5.beginShape();
      myp5.vertex(0, 0);
      myp5.vertex(30, 0);
      myp5.vertex(15, 20);
      myp5.endShape(myp5.CLOSE);
      myp5.pop();
    });

    const g = s._toSVG({ hitTarget: true });
    const wrapper = g.querySelector('g[transform]');
    assert.isNotNull(wrapper);
    assert.include(wrapper.getAttribute('transform'), 'matrix(');
    const path = wrapper.querySelector('path');
    assert.isNotNull(path);
    assert.include(path.getAttribute('d'), 'Z');
    assert.equal(path.getAttribute('fill'), 'transparent');
    assert.equal(path.getAttribute('stroke'), 'none');
  });

  test('hitTarget mode skips BackgroundNode and scopes ClearNode to container', function () {
    const parentSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const siblingG = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    siblingG.setAttribute('id', 'keep-me');
    const targetG = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    parentSvg.appendChild(siblingG);
    parentSvg.appendChild(targetG);

    const s = myp5.buildShape(() => {
      myp5.background(100);
      myp5.rect(0, 0, 10, 10);
      myp5.clear();
      myp5.fill(255);
      myp5.circle(50, 50, 20);
    });

    s._toSVG({ hitTarget: true, container: targetG });
    assert.strictEqual(siblingG.parentNode, parentSvg);
    assert.equal(targetG.querySelectorAll('rect').length, 0);
    assert.equal(targetG.querySelectorAll('circle').length, 1);
  });

  test('hitTarget mode converts ImageNode to a transparent rect without defs or clipPath', function () {
    const img = myp5.createImage(40, 30);
    const s = myp5.buildShape(() => {
      myp5.image(img, 10, 15, 40, 30);
    });

    const g = s._toSVG({ hitTarget: true });
    assert.equal(g.querySelectorAll('defs').length, 0);
    assert.equal(g.querySelectorAll('clipPath').length, 0);
    assert.equal(g.querySelectorAll('image').length, 0);

    const rect = g.querySelector('rect');
    assert.isNotNull(rect);
    assert.equal(rect.getAttribute('x'), '10');
    assert.equal(rect.getAttribute('y'), '15');
    assert.equal(rect.getAttribute('width'), '40');
    assert.equal(rect.getAttribute('height'), '30');
    assert.equal(rect.getAttribute('fill'), 'transparent');
    assert.equal(rect.getAttribute('stroke'), 'none');
  });

  test('hitTarget mode handles default-mode arc fill and stroke paths cleanly', function () {
    const s = myp5.buildShape(() => {
      myp5.fill(255, 0, 0);
      myp5.stroke(0);
      myp5.strokeWeight(3);
      myp5.arc(50, 50, 60, 60, 0, Math.PI);
    });

    const g = s._toSVG({ hitTarget: true });
    const paths = g.querySelectorAll('path');
    assert.equal(paths.length, 2);
    assert.equal(paths[0].getAttribute('fill'), 'transparent');
    assert.equal(paths[0].getAttribute('stroke'), 'none');
    assert.equal(paths[1].getAttribute('fill'), 'none');
    assert.equal(paths[1].getAttribute('stroke'), 'transparent');
  });

  test('works on p5.Shape.prototype and generic accept(visitor) shapes without currentState', function () {
    assert.isFunction(p5.Shape.prototype._toSVG);

    const genericShape = {
      p5: myp5,
      accept(visitor) {
        visitor.visitRectPrimitive({ x: 5, y: 6, w: 20, h: 10 });
      }
    };

    const g = p5.Shape.prototype._toSVG.call(genericShape, { hitTarget: true });
    const rect = g.querySelector('rect');
    assert.isNotNull(rect);
    assert.equal(rect.getAttribute('fill'), 'transparent');
    assert.equal(rect.getAttribute('stroke'), 'transparent');
    assert.equal(rect.getAttribute('pointer-events'), 'visiblePainted');
  });
});
