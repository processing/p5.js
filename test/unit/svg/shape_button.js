import { suite, vi } from 'vitest';
import p5 from '../../../src/app.js';
import {
  SVGOverlayManager,
  ShapeButton,
  getSVGOverlayManager
} from '../../../src/shape/svg/shape_button.js';

suite('SVGOverlayManager & ShapeButton', function () {
  let myp5;

  beforeEach(function () {
    myp5 = new p5(function (p) {
      p.setup = function () {
        p.createCanvas(300, 200);
      };
      p.draw = function () {};
    });
  });

  afterEach(function () {
    if (myp5) {
      myp5.remove();
      myp5 = null;
    }
  });

  test('mounts shared sibling <div> overlay after <canvas> and survives describe() and removeElements()', function () {
    const manager = getSVGOverlayManager(myp5);
    assert.instanceOf(manager, SVGOverlayManager);
    assert.strictEqual(getSVGOverlayManager(myp5), manager);

    const overlay = manager.container;
    assert.equal(overlay.tagName.toLowerCase(), 'div');
    assert.strictEqual(myp5.canvas.nextSibling, overlay);
    assert.equal(overlay.style.pointerEvents, 'none');
    assert.equal(overlay.style.overflow, 'visible');
    assert.equal(overlay.style.transformOrigin, '0px 0px');
    assert.equal(overlay.style.width, '300px');
    assert.equal(overlay.style.height, '200px');
    assert.isNull(overlay.getAttribute('role'));
    assert.isNull(overlay.getAttribute('aria-hidden'));

    myp5.describe('A test canvas');
    myp5.removeElements();
    assert.isNotNull(overlay.parentNode);
    assert.strictEqual(myp5._svgOverlayManager, manager);
  });

  test('syncs overlay CSS scale when canvas is CSS-scaled', function () {
    const manager = getSVGOverlayManager(myp5);
    myp5.canvas.style.width = '600px';
    myp5.canvas.style.height = '400px';
    manager.sync();

    assert.equal(manager.container.style.width, '300px');
    assert.equal(manager.container.style.height, '200px');
    assert.equal(manager.container.style.transform, 'scale(2, 2)');
  });

  test('destroys overlay and buttons when p5.remove() aborts _removeSignal', function () {
    const manager = getSVGOverlayManager(myp5);
    const s = myp5.buildShape(() => {
      myp5.rect(0, 0, 50, 30);
    });
    const btn = new ShapeButton(s, myp5, 'Play', {}, manager);
    const overlay = manager.container;

    assert.strictEqual(btn.elt.parentNode, overlay);
    myp5.remove();
    myp5 = null;

    assert.isNull(overlay.parentNode);
    assert.isNull(btn.elt.parentNode);
    assert.equal(manager.buttons.size, 0);
    assert.isNull(manager.container);
    assert.isNull(manager._resizeObserver);
  });

  test('creates a per-button <svg> root using _toSVG({ hitTarget: true, container })', function () {
    const manager = getSVGOverlayManager(myp5);
    const s = myp5.buildShape(() => {
      myp5.fill(255, 0, 0);
      myp5.rect(10, 20, 80, 40);
    });

    const btn = new ShapeButton(s, myp5, 'Play Game', {}, manager);
    assert.instanceOf(btn, ShapeButton);
    assert.instanceOf(btn, p5.Element);
    assert.equal(btn.elt.tagName.toLowerCase(), 'svg');
    assert.strictEqual(btn.elt.parentNode, manager.container);
    assert.equal(btn.elt.style.pointerEvents, 'none');
    assert.equal(btn.elt.style.overflow, 'visible');
    assert.equal(btn.elt.style.transformOrigin, '0px 0px');

    const rect = btn.elt.querySelector('rect');
    assert.isNotNull(rect);
    assert.equal(rect.getAttribute('fill'), 'transparent');
    assert.equal(rect.getAttribute('pointer-events'), 'visiblePainted');
  });

  test('sets ARIA attributes, unique canvas-prefixed id, and handles Enter/Space without bubbling', function () {
    const manager = getSVGOverlayManager(myp5);
    const s = myp5.buildShape(() => {
      myp5.rect(0, 0, 40, 40);
    });

    const btn1 = new ShapeButton(s, myp5, 'Start', {}, manager);
    const btn2 = new ShapeButton(s, myp5, 'Reset', {}, manager);

    assert.isNotEmpty(myp5.canvas.id);
    assert.notEqual(btn1.id(), btn2.id());
    assert.isTrue(btn1.id().startsWith(myp5.canvas.id));
    assert.equal(btn1.elt.getAttribute('role'), 'button');
    assert.equal(btn1.elt.getAttribute('tabindex'), '0');
    assert.equal(btn1.elt.getAttribute('aria-label'), 'Start');
    assert.equal(btn1.elt.getAttribute('data-p5-interactive'), 'true');
    assert.equal(btn1.elt.style.touchAction, 'none');

    const clicked = vi.fn();
    const windowClick = vi.fn();
    btn1.mouseClicked(clicked);
    window.addEventListener('click', windowClick);

    try {
      const enterEvent = new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true
      });
      btn1.elt.dispatchEvent(enterEvent);

      const repeatEvent = new KeyboardEvent('keydown', {
        key: 'Enter',
        repeat: true,
        bubbles: true
      });
      btn1.elt.dispatchEvent(repeatEvent);

      const otherKey = new KeyboardEvent('keydown', {
        key: 'a',
        bubbles: true,
        cancelable: true
      });
      btn1.elt.dispatchEvent(otherKey);

      const spaceEvent = new KeyboardEvent('keydown', {
        key: ' ',
        bubbles: true,
        cancelable: true
      });
      btn1.elt.dispatchEvent(spaceEvent);

      assert.equal(clicked.mock.calls.length, 2);
      assert.isFalse(enterEvent.defaultPrevented);
      assert.isFalse(otherKey.defaultPrevented);
      assert.isTrue(spaceEvent.defaultPrevented);
      assert.equal(windowClick.mock.calls.length, 0);
    } finally {
      window.removeEventListener('click', windowClick);
    }
  });

  test('SVG-safe p5.Element overrides work without throwing', function () {
    const manager = getSVGOverlayManager(myp5);
    const s = myp5.buildShape(() => {
      myp5.rect(0, 0, 50, 30);
    });

    const btn1 = new ShapeButton(s, myp5, 'First', {}, manager);
    const btn2 = new ShapeButton(s, myp5, 'Second', {}, manager);

    btn1.id('custom-btn-id');
    assert.equal(btn1.id(), 'custom-btn-id');

    btn1.class('primary');
    btn1.addClass('active bold');
    assert.equal(btn1.class(), 'primary active bold');

    btn1.size(120, 60);
    assert.deepEqual(btn1.size(), { width: 120, height: 60 });

    btn1.hide();
    assert.equal(btn1.elt.style.display, 'none');
    btn1.show();
    assert.equal(btn1.elt.style.display, '');

    const childNode = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    btn1.child(childNode);
    assert.strictEqual(childNode.parentNode, btn1.elt);

    assert.strictEqual(btn1.position(10, 20), btn1);
    assert.strictEqual(btn1.center(), btn1);
    assert.strictEqual(btn1.draggable(), btn1);

    assert.strictEqual(manager.container.lastChild, btn2.elt);
    btn1.bringToFront();
    assert.strictEqual(manager.container.lastChild, btn1.elt);

    btn1.remove();
    assert.isNull(btn1.elt.parentNode);
    assert.isFalse(manager.buttons.has(btn1));
    assert.strictEqual(btn2.elt.parentNode, manager.container);
  });

  test('remove() detaches _events and keydown listeners and destroy() detaches abort listener', function () {
    const ac = new AbortController();
    const removeAbortSpy = vi.spyOn(ac.signal, 'removeEventListener');
    const tempManager = new SVGOverlayManager({
      width: 100,
      height: 100,
      canvas: null,
      _removeSignal: ac.signal
    });

    const s = myp5.buildShape(() => {
      myp5.rect(0, 0, 40, 40);
    });
    const btn = new ShapeButton(s, myp5, 'Cleanup', {}, tempManager);
    const clicked = vi.fn();
    btn.mouseClicked(clicked);
    const detachedElt = btn.elt;

    btn.remove();
    detachedElt.dispatchEvent(new MouseEvent('click', { bubbles: false }));
    detachedElt.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    assert.equal(clicked.mock.calls.length, 0);

    tempManager.destroy();
    assert.isTrue(
      removeAbortSpy.mock.calls.some(call => call[0] === 'abort')
    );
    assert.isNull(tempManager.container);
    removeAbortSpy.mockRestore();
  });

  test('assigns unique fallback ids when overlayManager is null', function () {
    const s = myp5.buildShape(() => {
      myp5.rect(0, 0, 20, 20);
    });
    const a = new ShapeButton(s, myp5, 'A', {}, null);
    const b = new ShapeButton(s, myp5, 'B', {}, null);
    assert.notEqual(a.id(), b.id());
    a.remove();
    b.remove();
  });

  test('mirrors zIndex and display none on sync()', function () {
    const manager = getSVGOverlayManager(myp5);
    myp5.canvas.style.zIndex = '5';
    myp5.canvas.style.display = 'none';
    manager.sync();
    assert.equal(manager.container.style.zIndex, '5');
    assert.equal(manager.container.style.display, 'none');

    myp5.canvas.style.display = '';
    manager.sync();
    assert.equal(manager.container.style.display, '');
  });

  suite('positionHere() and 3D culling', function () {
    test('positionHere() applies unified matrix3d() in 2D and skips unchanged writes', function () {
      const s = myp5.buildShape(() => {
        myp5.rect(0, 0, 50, 30);
      });
      const btn = new ShapeButton(s, myp5, 'Move', {}, getSVGOverlayManager(myp5));

      myp5.frameCount = 1;
      myp5.push();
      myp5.translate(40, 20);
      btn.positionHere();
      myp5.pop();

      const firstTransform = btn.elt.style.transform;
      assert.include(firstTransform, 'matrix3d(');
      assert.equal(btn._lastSeenFrame, 1);

      // Simulate unchanged matrix on the next frame
      const styleSpy = vi.spyOn(btn.elt.style, 'transform', 'set');
      myp5.frameCount = 2;
      myp5.push();
      myp5.translate(40, 20);
      btn.positionHere();
      myp5.pop();

      assert.equal(styleSpy.mock.calls.length, 0);
      styleSpy.mockRestore();
    });

    test('positionHere() warns once when called twice on the same button in one frame', function () {
      const s = myp5.buildShape(() => {
        myp5.rect(0, 0, 40, 40);
      });
      const btn = new ShapeButton(s, myp5, 'Double', {}, getSVGOverlayManager(myp5));
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      myp5.frameCount = 5;
      btn.positionHere();
      btn.positionHere();
      assert.equal(warnSpy.mock.calls.length, 1);
      warnSpy.mockRestore();
    });

    test('positionHere() in 3D hides back-facing buttons and restores front-facing ones', async function () {
      let webgl;
      await new Promise(resolve => {
        webgl = new p5(p => {
          p.setup = () => {
            p.createCanvas(200, 200, p.WEBGL);
            resolve();
          };
          p.draw = () => {};
        });
      });

      try {
        const s = webgl.buildShape(() => {
          webgl.rect(-20, -20, 40, 40);
        });
        const btn = new ShapeButton(s, webgl, '3D', {}, getSVGOverlayManager(webgl));

        webgl.frameCount = 1;
        webgl.push();
        btn.positionHere();
        webgl.pop();
        assert.equal(btn.elt.style.display, '');
        assert.include(btn.elt.style.transform, 'matrix3d(');

        webgl.frameCount = 2;
        webgl.push();
        webgl.rotateY(Math.PI);
        btn.positionHere();
        webgl.pop();
        assert.equal(btn.elt.style.display, 'none');

        webgl.frameCount = 3;
        webgl.push();
        btn.positionHere();
        webgl.pop();
        assert.equal(btn.elt.style.display, '');
      } finally {
        webgl.remove();
      }
    });
  });

  suite('ShapeButtonAddon and toButton()', function () {
    test('attaches toButton() to ShapeCollection and p5.Shape via decorator', function () {
      const s = myp5.buildShape(() => {
        myp5.rect(0, 0, 60, 30);
      });

      assert.isFunction(p5.Shape.prototype.toButton);
      const btn = s.toButton('Play');
      assert.instanceOf(btn, p5.ShapeButton);
      assert.instanceOf(btn, p5.Element);
      assert.equal(btn.elt.getAttribute('aria-label'), 'Play');
    });

    test('toButton() warns once when creating over 100 buttons after setup', function () {
      const s = myp5.buildShape(() => {
        myp5.rect(0, 0, 10, 10);
      });
      myp5._setupDone = true;
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      for (let i = 0; i < 102; i++) {
        s.toButton(`Btn ${i}`);
      }
      assert.isAtLeast(warnSpy.mock.calls.length, 1);
      warnSpy.mockRestore();
    });

    test('toButton() on offscreen p5.Graphics warns once and returns null', function () {
      const pg = myp5.createGraphics(100, 100);
      const s = myp5.buildShape(() => {
        myp5.rect(0, 0, 20, 20);
      });
      s.p5 = pg;

      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const result = s.toButton('Offscreen');
      assert.isNull(result);
      assert.equal(warnSpy.mock.calls.length, 1);
      warnSpy.mockRestore();
      pg.remove();
    });
  });
});
