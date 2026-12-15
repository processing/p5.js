import p5 from '../../../src/app.js';
import { vi } from 'vitest';
import { cdp, userEvent } from 'vitest/browser';

suite('canvasNavigation', function () {
  // Returns the list element that follows the canvas
  function list(p) {
    return p.canvas.nextElementSibling;
  }

  // Returns the items of the list, in order. The focus ring is in the list
  // too while it shows, and isn't one of them.
  function items(p) {
    return [...list(p).querySelectorAll(':scope > [role="listitem"]')];
  }

  // Returns the labels of the items in the list, in order. A group has its
  // label in aria-label, the other items have it as their text.
  function labels(p) {
    return items(p).map(el => {
      const group = el.querySelector('[aria-roledescription="group"]');
      return group ? group.getAttribute('aria-label') : el.textContent;
    });
  }

  // Returns the focus ring of the list, or null while it isn't showing
  function ring(p) {
    return list(p).querySelector(':scope > [aria-hidden="true"]');
  }

  // Returns where an element was put in the list, as
  // [left, top, width, height] in pixels
  function box(el) {
    return ['left', 'top', 'width', 'height'].map(side =>
      parseFloat(el.style[side])
    );
  }

  // Returns the name of the element that has focus: its text, or its
  // aria-label when it has one
  function focused() {
    const el = document.activeElement;
    return el.getAttribute('aria-label') || el.textContent;
  }

  // Resolves once the sketch has drawn `count` more frames and the list
  // shows the last of them
  function frames(p, count = 2) {
    const target = p.frameCount + count;
    return new Promise(resolve => {
      const check = () => {
        if (p.frameCount >= target) {
          resolve();
        } else {
          requestAnimationFrame(check);
        }
      };
      check();
    });
  }

  // Runs check(p) on a sketch that keeps drawing, with canvas navigation
  // on, so that a test can press keys and look at later frames.
  // draw(p, frame) runs every frame. The sketch is removed, with the
  // elements passed to p.extra(), once check() is done.
  async function live(draw, check) {
    const extras = [];
    const p = new p5(function (p) {
      p.setup = function () {
        p.createCanvas(100, 100);
        p.aria.enable();
        p.noStroke();
      };
      p.draw = function () {
        p.background(200);
        draw(p, p.frameCount);
      };
    });
    // Remembers an element that the test added to the page
    p.extra = el => {
      extras.push(el);
      return el;
    };
    try {
      await frames(p, 2);
      await check(p);
    } finally {
      extras.forEach(el => el.remove());
      p.remove();
      window.scrollTo(0, 0);
    }
  }

  // Adds a button to the page before the canvas and one after the list, so
  // that a test can move focus into and out of the canvas. Returns both.
  function around(p) {
    const before = p.extra(document.createElement('button'));
    before.textContent = 'before';
    p.canvas.before(before);
    const after = p.extra(document.createElement('button'));
    after.textContent = 'after';
    list(p).after(after);
    return { before, after };
  }

  // Presses a key the way a keyboard does, and returns the names of the
  // elements that had focus after each press
  async function press(...keys) {
    const seen = [];
    for (const key of keys) {
      await userEvent.keyboard(key);
      seen.push(focused());
    }
    return seen;
  }

  // Runs check(p) on a sketch with canvas navigation on, once its live
  // regions have been on the page long enough for a message to be written
  // into them right away. A message that comes sooner waits for that.
  async function ready(check) {
    const p = new p5(function (p) {
      p.setup = function () {
        p.createCanvas(100, 100);
        p.aria.enable();
        p.noLoop();
      };
    });
    try {
      await wait(150);
      await check(p);
    } finally {
      p.remove();
    }
  }

  // Resolves after `ms` milliseconds
  function wait(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // Returns the element screen readers read messages of one politeness
  // from, 'polite' or 'assertive'. The most recent sketch owns the last one
  // on the page.
  function liveRegion(politeness = 'polite') {
    const regions = document.querySelectorAll(`[aria-live="${politeness}"]`);
    return regions[regions.length - 1];
  }

  // Runs setup(p) inside setup() with canvas navigation on, then runs
  // check() in draw() at frame `frames`. draw(p, frame) runs every frame
  // before that. The canvas is a WebGL one when `webgl` is true. Shapes
  // without a name are listed when `autoLabel` is true. Canvas navigation
  // stays off when `enable` is false.
  function run(
    { setup, draw, frames = 1, webgl = false, autoLabel = false, enable = true },
    check
  ) {
    return new Promise(function (resolve, reject) {
      new p5(function (p) {
        p.setup = function () {
          if (webgl) {
            p.createCanvas(100, 100, p.WEBGL);
          } else {
            p.createCanvas(100, 100);
          }
          if (enable && autoLabel) {
            p.aria.enable({ autoLabel: true });
          } else if (enable) {
            p.aria.enable();
          }
          p.noStroke();
          if (setup) setup(p);
        };
        p.draw = function () {
          if (draw) draw(p, p.frameCount);
          if (p.frameCount !== frames) return;
          try {
            check(p);
            resolve();
          } catch (e) {
            reject(e);
          } finally {
            p.remove();
          }
        };
      });
    });
  }

  suite('p5.prototype.aria', function () {
    test('should be an object with the toolkit methods', function () {
      const descriptor = Object.getOwnPropertyDescriptor(p5.prototype, 'aria');
      assert.typeOf(descriptor.get, 'function');
      return run({}, p => {
        assert.typeOf(p.aria, 'object');
        for (const name of ['enable', 'label', 'announce', 'begin', 'end']) {
          assert.typeOf(p.aria[name], 'function', name);
        }
        assert.strictEqual(p.aria, p.aria);
      });
    });
  });

  suite('aria.enable', function () {
    test('should add a list right after the canvas and leave the canvas alone', function () {
      return run({}, p => {
        assert.equal(list(p).getAttribute('role'), 'list');
        assert.isNull(p.canvas.getAttribute('tabindex'));
        assert.isNull(p.canvas.getAttribute('role'));
      });
    });

    test('should list text, named shapes, and groups, and leave out shapes without a name', function () {
      return run({
        setup(p) {
          p.circle(50, 50, 20);
          p.aria.label('sun');
          p.circle(80, 20, 20);
          p.square(10, 10, 20);
          p.aria.begin('group', 'house');
          p.triangle(20, 50, 50, 20, 80, 50);
          p.aria.end('group');
          p.rect(0, 90, 100, 10);
          p.text('hello', 10, 80);
        }
      }, p => {
        assert.deepEqual(labels(p), ['sun', 'house', 'hello']);
      });
    });

    test('should list shapes without a name by color and type with autoLabel', function () {
      return run({
        autoLabel: true,
        setup(p) {
          p.fill(255, 0, 0);
          p.circle(50, 50, 20);
          p.square(10, 10, 20);
        }
      }, p => {
        assert.deepEqual(labels(p), ['red circle', 'red square']);
        for (const el of list(p).children) {
          assert.equal(el.getAttribute('role'), 'listitem');
        }
      });
    });

    test('should place each item over its shape', function () {
      return run({ autoLabel: true, setup(p) { p.rect(10, 20, 30, 40); } }, p => {
        const { left, top, width, height } = list(p).firstElementChild.style;
        assert.deepEqual([left, top, width, height], ['10px', '20px', '30px', '40px']);
      });
    });

    test('should place each item over its shape in WebGL', function () {
      // WebGL draws from the middle of the canvas
      return run({
        webgl: true,
        autoLabel: true,
        setup(p) {
          p.rect(-20, -10, 40, 20);
          p.translate(10, 20);
          p.square(0, 0, 10);
        }
      }, p => {
        const boxes = [...list(p).children].map(el =>
          ['left', 'top', 'width', 'height'].map(side => parseFloat(el.style[side]))
        );
        const expected = [[30, 40, 40, 20], [60, 70, 10, 10]];
        expected.forEach((box, i) => {
          box.forEach((value, side) => {
            assert.closeTo(boxes[i][side], value, 0.5, `item ${i} side ${side}`);
          });
        });
      });
    });

    test('should stretch the text of each item over the item', function () {
      // A screen reader draws its highlight around the text of an item
      return run({
        autoLabel: true,
        setup(p) { p.circle(50, 50, 60); p.text('hi', 10, 20); }
      }, p => {
        for (const el of list(p).children) {
          const range = document.createRange();
          range.selectNodeContents(el);
          const text = range.getBoundingClientRect();
          const box = el.getBoundingClientRect();
          for (const side of ['left', 'top', 'width', 'height']) {
            assert.closeTo(text[side], box[side], 0.5, `${el.textContent} ${side}`);
          }
        }
      });
    });

    test('should use the text as the label', function () {
      return run({ setup(p) { p.text('hello', 10, 50); } }, p => {
        assert.deepEqual(labels(p), ['hello']);
      });
    });

    test('should keep long text whole', function () {
      const long = 'word '.repeat(60).trim();
      return run({ setup(p) { p.text(long, 10, 50); } }, p => {
        assert.deepEqual(labels(p), [long]);
      });
    });

    test('should name the list after describe()', function () {
      return run({ setup(p) { p.describe('A sunny beach.'); p.circle(50, 50, 20); } }, p => {
        assert.equal(list(p).getAttribute('aria-label'), 'A sunny beach.');
      });
    });

    test('should summarize the list after 50 items', function () {
      return run({
        autoLabel: true,
        setup(p) { for (let i = 0; i < 60; i++) p.circle(50, 50, 20); }
      }, p => {
        const all = labels(p);
        assert.equal(all.length, 51);
        assert.equal(all[50], '10 more items');
      });
    });

    test('should keep an item\'s element across frames when it has a key', function () {
      let first;
      return run({
        frames: 3,
        autoLabel: true,
        draw(p, frame) {
          // The list shows the previous frame, so frame 1's ball is on the
          // page during frame 2
          if (frame === 2) first = list(p).querySelector('[data-key="@ball"]');
          p.background(255);
          if (frame === 2) p.circle(10, 10, 10);
          p.aria.label('ball', { key: 'ball' });
          p.circle(50 + frame, 50, 20);
        }
      }, p => {
        assert.strictEqual(list(p).querySelector('[data-key="@ball"]'), first);
        assert.deepEqual(labels(p), ['white circle', 'ball']);
      });
    });

    test('should keep an item\'s text when its label changes', function () {
      // New text would be a new item to a screen reader
      const text = p => list(p).firstElementChild.firstElementChild.firstChild;
      let first;
      return run({
        frames: 3,
        draw(p, frame) {
          if (frame === 2) first = text(p);
          p.background(255);
          p.text(`frame ${frame}`, 10, 20);
        }
      }, p => {
        assert.strictEqual(text(p), first);
        assert.deepEqual(labels(p), ['frame 2']);
      });
    });

    test('should empty the list when a frame only draws shapes without a name', function () {
      let first;
      return run({
        frames: 3,
        draw(p, frame) {
          if (frame === 2) first = labels(p);
          p.background(255);
          if (frame === 1) p.aria.label('ball');
          p.circle(50, 50, 20);
        }
      }, p => {
        assert.deepEqual(first, ['ball']);
        // The list shows frame 2, where the circle has no name
        assert.deepEqual(labels(p), []);
      });
    });

    test('should leave out a model without a name', function () {
      return run({
        webgl: true,
        setup(p) {
          const ball = p.buildGeometry(() => p.sphere(10));
          p.model(ball);
          p.aria.label('ball');
          p.model(ball);
        }
      }, p => {
        assert.deepEqual(labels(p), ['ball']);
      });
    });

    test('should list a model without a name with autoLabel', function () {
      return run({
        webgl: true,
        autoLabel: true,
        setup(p) {
          p.model(p.buildGeometry(() => p.sphere(10)));
        }
      }, p => {
        const all = labels(p);
        assert.lengthOf(all, 1);
        assert.match(all[0], /^model/);
      });
    });
  });

  suite('aria.label', function () {
    test('should list the next shape under its name', function () {
      return run({
        setup(p) {
          p.aria.label('sun');
          p.circle(50, 50, 20);
          p.square(10, 10, 20);
        }
      }, p => {
        assert.deepEqual(labels(p), ['sun']);
      });
    });

    test('should name the next shape only', function () {
      return run({
        autoLabel: true,
        setup(p) {
          p.aria.label('sun');
          p.circle(50, 50, 20);
          p.square(10, 10, 20);
        }
      }, p => {
        assert.deepEqual(labels(p), ['sun', 'white square']);
      });
    });

    for (const webgl of [false, true]) {
      test(`should name each kind of shape${webgl ? ' in WebGL' : ''}`, function () {
        const shapes = {
          arc: p => p.arc(0, 0, 40, 40, 0, p.PI),
          ellipse: p => p.ellipse(0, 0, 40, 20),
          circle: p => p.circle(0, 0, 20),
          line: p => p.line(0, 0, 20, 20),
          point: p => p.point(10, 10),
          quad: p => p.quad(0, 0, 20, 0, 25, 20, 5, 20),
          rect: p => p.rect(0, 0, 40, 20),
          'rounded rect': p => p.rect(0, 0, 40, 20, 5),
          square: p => p.square(0, 0, 20),
          triangle: p => p.triangle(0, 20, 10, 0, 20, 20)
        };
        // quad() isn't listed in WebGL
        if (webgl) delete shapes.quad;
        return run({
          webgl,
          setup(p) {
            p.stroke(0);
            for (const [name, draw] of Object.entries(shapes)) {
              p.aria.label(name);
              draw(p);
            }
          }
        }, p => {
          assert.deepEqual(labels(p), Object.keys(shapes));
        });
      });
    }

    test('should name the group when called inside one', function () {
      return run({
        autoLabel: true,
        setup(p) {
          // Right after begin()
          p.aria.begin('group');
          p.aria.label('house');
          p.triangle(20, 50, 50, 20, 80, 50);
          p.square(30, 50, 40);
          p.aria.end('group');

          // After the shapes of the group
          p.aria.begin('group');
          p.circle(80, 15, 20);
          p.aria.label('sun');
          p.aria.end('group');

          p.square(0, 0, 10);
        }
      }, p => {
        assert.deepEqual(labels(p), ['house', 'sun', 'white square']);
      });
    });

    test('should give the group its key when called inside one', function () {
      return run({
        setup(p) {
          p.aria.begin('group');
          p.aria.label('house', { key: 'home' });
          p.square(30, 50, 40);
          p.aria.end('group');
        }
      }, p => {
        const group = list(p).querySelector('[data-key="@home"] [aria-roledescription="group"]');
        assert.equal(group.getAttribute('aria-label'), 'house');
      });
    });

    // A name that isn't dropped ends up on the next shape. Without
    // autoLabel, that shape would then be listed.
    for (const autoLabel of [false, true]) {
      const mode = autoLabel ? ' with autoLabel' : '';

      test(`should drop a name that no drawing call used when the frame ends${mode}`, function () {
        return run({
          frames: 3,
          autoLabel,
          draw(p, frame) {
            p.background(255);
            p.circle(50, 50, 20);
            if (frame === 1) p.aria.label('late');
          }
        }, p => {
          // The list shows frame 2, the frame after the unused name
          assert.deepEqual(labels(p), autoLabel ? ['white circle'] : []);
        });
      });

      test(`should drop the name at a drawing call that isn't listed${mode}`, function () {
        return run({
          autoLabel,
          setup(p) {
            p.aria.label('logo');
            p.image(p.createImage(10, 10), 0, 0);
            p.circle(50, 50, 20);

            p.aria.label('star');
            p.beginShape();
            p.vertex(10, 10);
            p.vertex(30, 10);
            p.vertex(20, 30);
            p.endShape(p.CLOSE);
            p.square(60, 60, 20);
          }
        }, p => {
          assert.deepEqual(
            labels(p),
            autoLabel ? ['white circle', 'white square'] : []
          );
        });
      });

      test(`should drop the name at a 3D shape that isn't listed${mode}`, function () {
        return run({
          webgl: true,
          autoLabel,
          setup(p) {
            p.aria.label('crate');
            p.box(20);
            p.rect(-20, -10, 40, 20);
          }
        }, p => {
          assert.deepEqual(labels(p), autoLabel ? ['white rectangle'] : []);
        });
      });
    }

    test('should turn an item with activate into a button that a click presses', function () {
      let pressed = 0;
      return run({
        setup(p) {
          p.aria.label('press me', { activate: () => { pressed += 1; } });
          p.rect(10, 10, 50, 30);
        }
      }, p => {
        const button = list(p).querySelector('button');
        assert.ok(button);
        assert.equal(button.textContent, 'press me');
        button.click();
        assert.equal(pressed, 1);
      });
    });

    test('should listen for clicks on buttons only', function () {
      // A screen reader calls an item clickable when the item, or the list
      // it's in, listens for clicks
      const spy = vi.spyOn(EventTarget.prototype, 'addEventListener');
      return run({
        autoLabel: true,
        setup(p) {
          p.circle(50, 50, 20);
          p.aria.label('press me', { activate() {} });
          p.rect(10, 10, 50, 30);
        }
      }, p => {
        const listening = spy.mock.contexts.filter((target, i) =>
          spy.mock.calls[i][0] === 'click' &&
          target instanceof Node &&
          list(p).contains(target)
        );
        assert.lengthOf(listening, 1);
        assert.strictEqual(listening[0], list(p).querySelector('button'));
      }).finally(() => spy.mockRestore());
    });
  });

  suite('aria.announce', function () {
    test('should add an empty region for each politeness', function () {
      // A screen reader only reads what's written into a region that's
      // already on the page
      return run({}, p => {
        for (const politeness of ['polite', 'assertive']) {
          const region = liveRegion(politeness);
          assert.ok(region, politeness);
          assert.equal(region.textContent, '', politeness);
          assert.equal(region.getAttribute('aria-atomic'), 'true', politeness);
        }
      });
    });

    test('should write the message into the polite region by default', function () {
      return ready(p => {
        p.aria.announce('game over');
        assert.equal(liveRegion('polite').textContent, 'game over');
        assert.equal(liveRegion('assertive').textContent, '');
      });
    });

    test('should write a polite message into the polite region', function () {
      return ready(p => {
        p.aria.announce('game over', 'polite');
        assert.equal(liveRegion('polite').textContent, 'game over');
        assert.equal(liveRegion('assertive').textContent, '');
      });
    });

    test('should write an assertive message into the assertive region only', function () {
      return ready(p => {
        p.aria.announce('time is up', 'assertive');
        assert.equal(liveRegion('assertive').textContent, 'time is up');
        assert.equal(liveRegion('polite').textContent, '');
      });
    });

    test('should treat a politeness it doesn\'t know as polite', function () {
      return ready(p => {
        for (const politeness of ['rude', 'toString', null, 1]) {
          p.aria.announce(`level ${politeness}`, politeness);
          assert.equal(liveRegion('polite').textContent, `level ${politeness}`);
        }
        assert.equal(liveRegion('assertive').textContent, '');
      });
    });

    test('should change the text when the same message is announced again', function () {
      // A screen reader only reads a region when its text changes
      return ready(p => {
        for (const politeness of ['polite', 'assertive']) {
          const seen = [];
          for (let i = 0; i < 3; i++) {
            p.aria.announce('score 1', politeness);
            seen.push(liveRegion(politeness).textContent);
          }
          assert.notEqual(seen[1], seen[0], politeness);
          assert.notEqual(seen[2], seen[1], politeness);
          for (const text of seen) {
            assert.equal(text.trim(), 'score 1', politeness);
          }
        }
      });
    });

    test('should keep the two regions apart', function () {
      return ready(p => {
        p.aria.announce('score 1');
        p.aria.announce('score 1', 'assertive');
        // The same message is new to the other region
        assert.equal(liveRegion('assertive').textContent, 'score 1');
        // A message in one region leaves the other as it was, so that a
        // message isn't taken away before it's read
        assert.equal(liveRegion('polite').textContent, 'score 1');
      });
    });

    test('should read a message announced in setup() once the regions are ready', async function () {
      const p = new p5(function (p) {
        p.setup = function () {
          p.createCanvas(100, 100);
          p.aria.enable();
          p.aria.announce('Game ready.');
          p.aria.announce('Press Tab to start.');
          p.aria.announce('3 seconds left.', 'assertive');
          p.noLoop();
        };
      });
      try {
        await wait(20);
        // A region that was just added isn't read, so nothing is written
        // into it yet
        assert.equal(liveRegion('polite').textContent, '');
        assert.equal(liveRegion('assertive').textContent, '');
        await wait(150);
        // Messages that waited together are read together
        assert.equal(
          liveRegion('polite').textContent, 'Game ready. Press Tab to start.'
        );
        assert.equal(liveRegion('assertive').textContent, '3 seconds left.');
        // From then on a message is written right away
        p.aria.announce('Go.');
        assert.equal(liveRegion('polite').textContent, 'Go.');
      } finally {
        p.remove();
      }
    });

    test('should drop a message that\'s waiting when the sketch is removed', async function () {
      const p = new p5(function (p) {
        p.setup = function () {
          p.createCanvas(100, 100);
          p.aria.enable();
          p.aria.announce('Game ready.');
          p.noLoop();
        };
      });
      await wait(20);
      const region = liveRegion('polite');
      p.remove();
      await wait(150);
      assert.equal(region.textContent, '');
      assert.isFalse(region.isConnected);
    });

    test('should do nothing before aria.enable()', function () {
      const before = document.querySelectorAll('[aria-live]').length;
      return run({ enable: false }, p => {
        p.aria.announce('too early');
        p.aria.announce('too early', 'assertive');
        assert.equal(document.querySelectorAll('[aria-live]').length, before);
      });
    });
  });

  suite('aria.begin', function () {
    test('should list the shapes inside as one item', function () {
      return run({
        setup(p) {
          p.aria.begin('group', 'face');
          p.circle(50, 50, 60);
          p.circle(40, 40, 8);
          p.circle(60, 40, 8);
          p.aria.end('group');
        }
      }, p => {
        assert.deepEqual(labels(p), ['face']);
      });
    });

    test('should give the item the group role, its name, and nothing to read inside', function () {
      return run({
        autoLabel: true,
        setup(p) {
          p.aria.begin('group', 'face');
          p.circle(50, 50, 60);
          p.aria.end('group');
          p.square(10, 10, 20);
        }
      }, p => {
        const [face, square] = list(p).children;
        // The group sits inside a list item, so that it's counted with the
        // other items
        assert.equal(face.getAttribute('role'), 'listitem');
        const group = face.firstElementChild;
        // One element with nothing inside it is read as "face, group". The
        // ARIA role `group` would be read as an "empty group".
        assert.equal(group.getAttribute('role'), 'img');
        assert.equal(group.getAttribute('aria-roledescription'), 'group');
        assert.equal(group.getAttribute('aria-label'), 'face');
        assert.equal(face.textContent, '');
        assert.equal(group.childElementCount, 0);
        // A shape on its own isn't a group
        assert.isNull(square.querySelector('[aria-roledescription="group"]'));
      });
    });

    test('should put the item around the shapes inside, named or not', function () {
      return run({
        setup(p) {
          p.aria.begin('group', 'face');
          p.circle(50, 50, 60);
          p.aria.label('face');
          p.square(70, 70, 20);
          p.aria.end('group');
        }
      }, p => {
        // The box around the circle and the square, and 6 pixels around it
        const { left, top, width, height } = list(p).firstElementChild.style;
        assert.deepEqual([left, top, width, height], ['14px', '14px', '82px', '82px']);
      });
    });

    test('should make the group as large as its item', function () {
      // A screen reader draws its highlight around the group
      return run({
        setup(p) {
          p.aria.begin('group', 'face');
          p.circle(50, 50, 60);
          p.aria.end('group');
        }
      }, p => {
        const item = list(p).firstElementChild;
        const box = item.getBoundingClientRect();
        const group = item.firstElementChild.getBoundingClientRect();
        for (const side of ['left', 'top', 'width', 'height']) {
          assert.closeTo(group[side], box[side], 0.5, side);
        }
        assert.isAbove(box.width, 60);
      });
    });

    test('should keep a group\'s element when its label changes', function () {
      const group = p => list(p).querySelector('[aria-roledescription="group"]');
      let first;
      return run({
        frames: 3,
        draw(p, frame) {
          if (frame === 2) first = group(p);
          p.background(255);
          p.aria.begin('group', `frame ${frame}`);
          p.circle(50, 50, 20);
          p.aria.end('group');
        }
      }, p => {
        assert.strictEqual(group(p), first);
        assert.deepEqual(labels(p), ['frame 2']);
      });
    });

    test('should name a group without a label after its role', function () {
      return run({
        setup(p) {
          p.aria.begin('group');
          p.circle(50, 50, 60);
          p.aria.end('group');
        }
      }, p => {
        assert.deepEqual(labels(p), ['group']);
      });
    });
  });

  suite('aria.end', function () {
    for (const autoLabel of [false, true]) {
      const mode = autoLabel ? ' with autoLabel' : '';

      test(`should end the group, with or without the role${mode}`, function () {
        return run({
          autoLabel,
          setup(p) {
            p.aria.begin('group', 'face');
            p.circle(50, 50, 60);
            p.aria.end('group');
            p.square(10, 10, 20);

            p.aria.begin('group', 'hat');
            p.rect(30, 10, 40, 10);
            p.aria.end();
            p.text('hello', 10, 90);
          }
        }, p => {
          // What's drawn after a group isn't part of it
          assert.deepEqual(
            labels(p),
            autoLabel
              ? ['face', 'white square', 'hat', 'hello']
              : ['face', 'hat', 'hello']
          );
        });
      });
    }
  });

  suite('keyboard', function () {
    // Two buttons with a shape that takes focus, a button that's out of the
    // Tab order, and a shape that doesn't take focus between them
    function controls(p) {
      p.aria.label('a', { key: 'a', activate() {} });
      p.rect(10, 10, 20, 10);
      p.aria.label('plain');
      p.circle(50, 15, 10);
      p.aria.label('sun', { key: 'sun', tabIndex: 0 });
      p.circle(80, 15, 10);
      p.aria.label('skipped', { key: 'skipped', activate() {}, tabIndex: -1 });
      p.rect(10, 40, 20, 10);
      p.aria.label('b', { key: 'b', activate() {} });
      p.rect(40, 40, 20, 10);
    }

    test('should give a shape, text, and a group the tab index from label()', function () {
      return live(p => {
        p.aria.label('sun', { tabIndex: 0 });
        p.circle(20, 20, 20);
        p.aria.label('caption', { tabIndex: -1 });
        p.text('hello', 10, 60);
        p.aria.begin('group');
        p.aria.label('house', { tabIndex: 0 });
        p.square(60, 60, 20);
        p.aria.end('group');
        p.aria.label('plain');
        p.circle(80, 20, 10);
      }, p => {
        const [sun, caption, house, plain] = items(p).map(el => el.firstElementChild);
        assert.equal(sun.tagName, 'SPAN');
        assert.equal(sun.getAttribute('tabindex'), '0');
        assert.equal(caption.getAttribute('tabindex'), '-1');
        assert.equal(house.getAttribute('aria-roledescription'), 'group');
        assert.equal(house.getAttribute('tabindex'), '0');
        assert.isNull(plain.getAttribute('tabindex'));
      });
    });

    test('should keep a button in the Tab order unless its tab index says otherwise', function () {
      return live(p => {
        p.aria.label('one', { activate() {} });
        p.rect(10, 10, 20, 10);
        p.aria.label('two', { activate() {}, tabIndex: -1 });
        p.rect(10, 40, 20, 10);
      }, p => {
        const [one, two] = list(p).querySelectorAll('button');
        assert.isNull(one.getAttribute('tabindex'));
        assert.equal(one.tabIndex, 0);
        assert.equal(two.getAttribute('tabindex'), '-1');
      });
    });

    test('should take the tab index away when the sketch stops giving it', function () {
      let give = true;
      return live(p => {
        p.aria.label('sun', give ? { key: 'sun', tabIndex: 0 } : { key: 'sun' });
        p.circle(20, 20, 20);
      }, async p => {
        const sun = list(p).querySelector('span');
        assert.equal(sun.getAttribute('tabindex'), '0');
        give = false;
        await frames(p);
        assert.strictEqual(list(p).querySelector('span'), sun);
        assert.isNull(sun.getAttribute('tabindex'));
      });
    });

    test('should ignore a tab index that isn\'t a whole number', function () {
      return live(p => {
        for (const tabIndex of ['0', 1.5, NaN, null, true]) {
          p.aria.label('shape', { tabIndex });
          p.circle(20, 20, 20);
        }
      }, p => {
        assert.lengthOf(items(p), 5);
        assert.lengthOf(list(p).querySelectorAll('[tabindex]'), 0);
      });
    });

    test('should stop on buttons and on items with tab index 0, in drawing order, with Tab and Shift+Tab', function () {
      return live(controls, async p => {
        around(p).before.focus();
        assert.deepEqual(
          await press('{Tab}', '{Tab}', '{Tab}', '{Tab}'),
          ['a', 'sun', 'b', 'after']
        );
        const back = '{Shift>}{Tab}{/Shift}';
        assert.deepEqual(
          await press(back, back, back, back),
          ['b', 'sun', 'a', 'before']
        );
      });
    });

    test('should move focus between the items that can take it with the arrow keys', function () {
      return live(controls, async p => {
        // Events that reach the window, with what the list did to them
        const prevented = [];
        const listen = e => prevented.push(e.defaultPrevented);
        window.addEventListener('keydown', listen);
        try {
          around(p).before.focus();
          await press('{Tab}');
          prevented.length = 0;
          assert.deepEqual(
            await press('{ArrowRight}', '{ArrowDown}', '{ArrowRight}', '{ArrowDown}'),
            // 'plain' can't take focus. 'skipped' can, though Tab passes it.
            // The last item is the end.
            ['sun', 'skipped', 'b', 'b']
          );
          assert.deepEqual(
            await press('{ArrowLeft}', '{ArrowUp}', '{ArrowLeft}', '{ArrowUp}'),
            ['skipped', 'sun', 'a', 'a']
          );
          // The page doesn't scroll, and the sketch still gets the keys
          assert.deepEqual(prevented, Array(8).fill(true));
        } finally {
          window.removeEventListener('keydown', listen);
        }
      });
    });

    test('should leave the arrow keys alone while a modifier is held', function () {
      return live(controls, async p => {
        around(p).before.focus();
        await press('{Tab}');
        const a = document.activeElement;
        for (const modifier of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey']) {
          const event = new KeyboardEvent('keydown', {
            key: 'ArrowRight',
            [modifier]: true,
            bubbles: true,
            cancelable: true
          });
          a.dispatchEvent(event);
          assert.strictEqual(document.activeElement, a, modifier);
          assert.isFalse(event.defaultPrevented, modifier);
        }
      });
    });

    test('should still send the keys it handles to keyPressed()', function () {
      const keys = [];
      return live(controls, async p => {
        p.keyPressed = () => { keys.push(p.key); };
        around(p).before.focus();
        await press('{Tab}', '{ArrowRight}', '{Escape}');
        assert.includeMembers(keys, ['ArrowRight', 'Escape']);
      });
    });

    test('should move focus from an item to the list with Escape', function () {
      return live(controls, async p => {
        const { before } = around(p);
        before.focus();
        await press('{Tab}', '{ArrowRight}', '{Escape}');
        assert.strictEqual(document.activeElement, list(p));
        assert.equal(list(p).getAttribute('tabindex'), '-1');
        // The canvas is left alone
        assert.isNull(p.canvas.getAttribute('tabindex'));

        // On the list, the keys are the sketch's
        const event = new KeyboardEvent('keydown', {
          key: 'ArrowRight',
          bubbles: true,
          cancelable: true
        });
        list(p).dispatchEvent(event);
        assert.isFalse(event.defaultPrevented);
        await press('{ArrowRight}', '{Escape}');
        assert.strictEqual(document.activeElement, list(p));

        // Tab goes back in at the first item, and the list stops taking
        // focus
        assert.deepEqual(await press('{Tab}'), ['a']);
        assert.isNull(list(p).getAttribute('tabindex'));

        // Shift+Tab from the list leaves the canvas
        await press('{Escape}');
        assert.deepEqual(await press('{Shift>}{Tab}{/Shift}'), ['before']);
      });
    });

    test('should show a ring around the item that has keyboard focus', function () {
      return live(controls, async p => {
        around(p).before.focus();
        assert.isNull(ring(p));
        await press('{Tab}');
        assert.ok(ring(p));
        assert.equal(ring(p).getAttribute('aria-hidden'), 'true');
        assert.equal(getComputedStyle(ring(p)).pointerEvents, 'none');
        // The item's box and 5 pixels around it
        assert.deepEqual(box(ring(p)), [5, 5, 30, 20]);
        // The ring comes after the items and isn't one of them
        assert.strictEqual(list(p).lastElementChild, ring(p));
        assert.deepEqual(labels(p), ['a', 'plain', 'sun', 'skipped', 'b']);

        // It follows focus to an item that isn't a button
        await press('{ArrowRight}');
        assert.deepEqual(box(ring(p)), [70, 5, 20, 20]);
        assert.deepEqual(labels(p), ['a', 'plain', 'sun', 'skipped', 'b']);
      });
    });

    test('should show no ring for focus that didn\'t come from the keyboard, until a key is pressed', function () {
      return live(controls, async p => {
        // The mouse can't put focus on a button: it never reaches one. A
        // script or a screen reader can, and after the mouse was used the
        // browser doesn't count that as keyboard focus.
        await userEvent.click(p.canvas, { position: { x: 90, y: 90 } });
        const a = list(p).querySelector('button');
        a.focus({ focusVisible: false });
        assert.strictEqual(document.activeElement, a);
        assert.isNull(ring(p));
        await press('x');
        assert.deepEqual(box(ring(p)), [5, 5, 30, 20]);
      });
    });

    test('should keep the ring inside the canvas', function () {
      return live(p => {
        p.aria.label('corner', { activate() {} });
        p.rect(0, 0, 40, 20);
        p.aria.label('edge', { activate() {} });
        p.rect(70, 80, 30, 20);
        p.aria.label('all', { activate() {} });
        p.rect(0, 0, 100, 100);
        p.aria.label('outside', { activate() {} });
        p.rect(150, 150, 20, 20);
      }, async p => {
        around(p).before.focus();
        await press('{Tab}');
        assert.deepEqual(box(ring(p)), [0, 0, 45, 25]);
        await press('{Tab}');
        assert.deepEqual(box(ring(p)), [65, 75, 35, 25]);
        await press('{Tab}');
        assert.deepEqual(box(ring(p)), [0, 0, 100, 100]);
        // An item that's off the canvas can't be seen, so it isn't listed
        // and Tab doesn't stop on it
        assert.deepEqual(labels(p), ['corner', 'edge', 'all']);
        assert.deepEqual(await press('{Tab}'), ['after']);
      });
    });

    test('should move the ring with the item', function () {
      let x = 10;
      return live(p => {
        p.aria.label('ball', { key: 'ball', activate() {} });
        p.rect(x, 10, 20, 10);
      }, async p => {
        around(p).before.focus();
        await press('{Tab}');
        assert.deepEqual(box(ring(p)), [5, 5, 30, 20]);
        x = 50;
        await frames(p);
        assert.equal(focused(), 'ball');
        assert.deepEqual(box(ring(p)), [45, 5, 30, 20]);
      });
    });

    test('should put the ring around the canvas when the list has focus', function () {
      return live(controls, async p => {
        around(p).before.focus();
        await press('{Tab}', '{Escape}');
        assert.deepEqual(box(ring(p)), [0, 0, 100, 100]);
      });
    });

    test('should take the ring away when focus leaves the list', function () {
      return live(controls, async p => {
        const { before } = around(p);
        before.focus();
        await press('{Tab}');
        assert.ok(ring(p));
        await press('{Shift>}{Tab}{/Shift}');
        assert.strictEqual(document.activeElement, before);
        assert.isNull(ring(p));
      });
    });

    test('should move focus to the list when the item that has it is no longer drawn', function () {
      let start = true;
      return live(p => {
        if (start) {
          p.aria.label('start', { key: 'start', activate() {} });
          p.rect(10, 10, 20, 10);
        }
        p.aria.label('next', { key: 'next', activate() {} });
        p.rect(10, 40, 20, 10);
      }, async p => {
        around(p).before.focus();
        await press('{Tab}');
        assert.equal(focused(), 'start');
        start = false;
        await frames(p);
        // Focus keeps its place on the canvas, and the ring shows it
        assert.strictEqual(document.activeElement, list(p));
        assert.deepEqual(box(ring(p)), [0, 0, 100, 100]);
        assert.deepEqual(labels(p), ['next']);
        // Tab goes on with the items that are left
        assert.deepEqual(await press('{Tab}'), ['next']);
      });
    });

    test('should move focus to the list when the item that has it stops taking focus', function () {
      let button = true;
      return live(p => {
        p.aria.label('thing', button ? { key: 'thing', activate() {} } : { key: 'thing' });
        p.rect(10, 10, 20, 10);
      }, async p => {
        around(p).before.focus();
        await press('{Tab}');
        assert.equal(focused(), 'thing');
        // The item stops being a button, so its button is replaced
        button = false;
        await frames(p);
        assert.isNull(list(p).querySelector('button'));
        assert.strictEqual(document.activeElement, list(p));
        assert.deepEqual(box(ring(p)), [0, 0, 100, 100]);
      });
    });

    test('should show no ring on the list when focus didn\'t come from the keyboard', function () {
      let start = true;
      return live(p => {
        if (start) {
          p.aria.label('start', { key: 'start', activate() {} });
          p.rect(10, 10, 20, 10);
        }
        p.circle(80, 80, 10);
      }, async p => {
        // The mouse was used last, and focus was put on the button by a
        // script, the way a screen reader does it
        await userEvent.click(p.canvas, { position: { x: 90, y: 90 } });
        list(p).querySelector('button').focus({ focusVisible: false });
        assert.equal(focused(), 'start');
        start = false;
        await frames(p);
        assert.strictEqual(document.activeElement, list(p));
        assert.isNull(ring(p));
        // Keys are the sketch's now, so they don't bring the ring back
        await press('{ArrowRight}', 'x');
        assert.isNull(ring(p));
      });
    });

    test('should keep focus on an item that changes place in drawing order', function () {
      let swapped = false;
      const one = p => {
        p.aria.label('one', { key: 'one', activate() {} });
        p.rect(10, 10, 20, 10);
      };
      const two = p => {
        p.aria.label('two', { key: 'two', activate() {} });
        p.rect(10, 40, 20, 10);
      };
      return live(p => {
        (swapped ? [two, one] : [one, two]).forEach(draw => draw(p));
      }, async p => {
        around(p).before.focus();
        await press('{Tab}', '{Tab}');
        const button = document.activeElement;
        assert.equal(focused(), 'two');
        swapped = true;
        await frames(p);
        assert.deepEqual(labels(p), ['two', 'one']);
        assert.strictEqual(document.activeElement, button);
        assert.deepEqual(box(ring(p)), [5, 35, 30, 20]);
      });
    });

    test('should bring the canvas into view when an item gets keyboard focus', function () {
      return live(controls, async p => {
        const { before } = around(p);
        // Push the canvas far below the part of the page that shows
        const spacer = p.extra(document.createElement('div'));
        spacer.style.height = `${window.innerHeight * 3}px`;
        p.canvas.before(spacer);
        spacer.before(before);
        window.scrollTo(0, 0);
        assert.isAbove(p.canvas.getBoundingClientRect().top, window.innerHeight);

        before.focus({ preventScroll: true });
        await press('{Tab}');
        assert.equal(focused(), 'a');
        const canvas = p.canvas.getBoundingClientRect();
        assert.isAtLeast(canvas.top, 0);
        assert.isAtMost(canvas.bottom, window.innerHeight);
        // The list is still on the canvas
        const overlay = list(p).getBoundingClientRect();
        assert.closeTo(overlay.top, canvas.top, 0.5);
        assert.closeTo(overlay.left, canvas.left, 0.5);
      });
    });

    test('should not scroll the list when an item that hangs off the canvas gets focus', function () {
      return live(p => {
        p.aria.label('hanging', { activate() {} });
        p.rect(70, 40, 80, 20);
        p.aria.label('low', { activate() {} });
        p.rect(40, 90, 20, 40);
      }, async p => {
        around(p).before.focus();
        await press('{Tab}', '{Tab}');
        assert.equal(focused(), 'low');
        assert.equal(list(p).scrollLeft, 0);
        assert.equal(list(p).scrollTop, 0);
      });
    });

    test('should press a button once with Enter and once with Space', function () {
      let pressed = 0;
      return live(p => {
        p.aria.label('play', { key: 'play', activate: () => { pressed += 1; } });
        p.rect(10, 10, 20, 10);
      }, async p => {
        around(p).before.focus();
        await press('{Tab}');
        await userEvent.keyboard('{Enter}');
        assert.equal(pressed, 1);
        await userEvent.keyboard(' ');
        assert.equal(pressed, 2);
        // Holding a key down presses once
        await userEvent.keyboard('{Enter>3/}');
        assert.equal(pressed, 3);
        await wait(20);
        assert.equal(pressed, 3);
        // A click from a screen reader still presses after the keys
        list(p).querySelector('button').click();
        assert.equal(pressed, 4);
      });
    });

    test('should press a button with Enter and Space when keyPressed() returns false', function () {
      let pressed = 0;
      const keys = [];
      return live(p => {
        p.aria.label('play', { key: 'play', activate: () => { pressed += 1; } });
        p.rect(10, 10, 20, 10);
      }, async p => {
        around(p).before.focus();
        await press('{Tab}');
        // A sketch does this to keep the page from scrolling
        p.keyPressed = () => {
          keys.push(p.key);
          return false;
        };
        await userEvent.keyboard('{Enter}');
        assert.equal(pressed, 1);
        await userEvent.keyboard(' ');
        assert.equal(pressed, 2);
        await wait(20);
        assert.equal(pressed, 2);
        // The sketch got the keys too
        assert.includeMembers(keys, ['Enter', ' ']);
      });
    });

    test('should leave Enter and Space alone on an item that isn\'t a button', function () {
      return live(controls, async p => {
        around(p).before.focus();
        await press('{Tab}', '{Tab}');
        assert.equal(focused(), 'sun');
        let prevented = false;
        const listener = e => { prevented = prevented || e.defaultPrevented; };
        window.addEventListener('keydown', listener);
        await userEvent.keyboard(' ');
        window.removeEventListener('keydown', listener);
        assert.isFalse(prevented);
      });
    });

    test('should not take focus off an item when an item before it is no longer drawn', function () {
      let first = true;
      return live(p => {
        if (first) {
          p.aria.label('a', { key: 'a', activate() {} });
          p.rect(10, 10, 20, 10);
        }
        p.aria.label('b', { key: 'b', activate() {} });
        p.rect(10, 40, 20, 10);
        p.aria.label('c', { key: 'c', activate() {} });
        p.rect(10, 70, 20, 10);
      }, async p => {
        const { before } = around(p);
        // A page that can scroll
        const spacer = p.extra(document.createElement('div'));
        spacer.style.height = `${window.innerHeight * 3}px`;
        list(p).after(spacer);
        before.focus();
        await press('{Tab}', '{Tab}');
        assert.equal(focused(), 'b');
        const b = document.activeElement;
        let blurs = 0;
        b.addEventListener('blur', () => { blurs += 1; });
        // The user scrolls away from the canvas while focus is on it
        window.scrollTo(0, window.innerHeight);
        const scrolled = window.scrollY;
        assert.isAbove(scrolled, 0);
        first = false;
        await frames(p);
        assert.deepEqual(labels(p), ['b', 'c']);
        assert.strictEqual(document.activeElement, b);
        assert.equal(blurs, 0);
        assert.equal(window.scrollY, scrolled);
      });
    });

    test('should not move the element that has focus when items change places', function () {
      let order = ['one', 'two', 'three'];
      return live(p => {
        order.forEach((name, i) => {
          p.aria.label(name, { key: name, activate() {} });
          p.rect(10, 10 + i * 30, 20, 10);
        });
      }, async p => {
        around(p).before.focus();
        await press('{Tab}', '{Tab}');
        assert.equal(focused(), 'two');
        const two = document.activeElement;
        let blurs = 0;
        two.addEventListener('blur', () => { blurs += 1; });
        order = ['three', 'two', 'one'];
        await frames(p);
        assert.deepEqual(labels(p), ['three', 'two', 'one']);
        order = ['two', 'one', 'three'];
        await frames(p);
        assert.deepEqual(labels(p), ['two', 'one', 'three']);
        assert.strictEqual(document.activeElement, two);
        assert.equal(blurs, 0);
        // The ring is still the last thing in the list
        assert.strictEqual(list(p).lastElementChild, ring(p));
      });
    });

    test('should not scroll the page when focus goes to the list because its item is gone', function () {
      let start = true;
      return live(p => {
        if (start) {
          p.aria.label('start', { key: 'start', activate() {} });
          p.rect(10, 10, 20, 10);
        }
      }, async p => {
        const { before } = around(p);
        const spacer = p.extra(document.createElement('div'));
        spacer.style.height = `${window.innerHeight * 3}px`;
        list(p).after(spacer);
        before.focus();
        await press('{Tab}');
        window.scrollTo(0, window.innerHeight);
        const scrolled = window.scrollY;
        start = false;
        await frames(p);
        assert.strictEqual(document.activeElement, list(p));
        assert.equal(window.scrollY, scrolled);
      });
    });

    test('should bring an item of a tall canvas into view when it gets keyboard focus', async function () {
      const p = new p5(function (p) {
        p.setup = function () {
          p.createCanvas(100, window.innerHeight * 3);
          p.aria.enable();
          p.noLoop();
        };
        p.draw = function () {
          p.aria.label('top', { activate() {} });
          p.rect(10, 10, 20, 10);
          p.aria.label('low', { activate() {} });
          p.rect(10, p.height - 40, 20, 10);
        };
      });
      const before = document.createElement('button');
      try {
        await wait(50);
        p.canvas.before(before);
        window.scrollTo(0, 0);
        before.focus();
        await press('{Tab}');
        assert.equal(focused(), 'top');
        // Tab and the arrow keys both bring the item into view
        for (const key of ['{Tab}', '{ArrowUp}', '{ArrowDown}']) {
          await press(key);
          const expected = key === '{ArrowUp}' ? 'top' : 'low';
          assert.equal(focused(), expected, key);
          const item = document.activeElement.getBoundingClientRect();
          assert.isAtLeast(item.top, 0, key);
          assert.isAtMost(item.bottom, window.innerHeight, key);
        }
      } finally {
        before.remove();
        p.remove();
        window.scrollTo(0, 0);
      }
    });
  });

  suite('what the list holds', function () {
    test('should empty the list when a frame only paints the background', function () {
      let start = true;
      let pressed = 0;
      return live(p => {
        if (start) {
          p.aria.label('start', { activate: () => { pressed += 1; } });
          p.rect(20, 20, 60, 30);
        }
      }, async p => {
        assert.deepEqual(labels(p), ['start']);
        start = false;
        await frames(p);
        // A button that's no longer drawn is gone from the page
        assert.deepEqual(labels(p), []);
        assert.isNull(list(p).querySelector('button'));
        await userEvent.click(p.canvas, { position: { x: 50, y: 35 } });
        assert.equal(pressed, 0);
      });
    });

    test('should empty the list when a frame only makes drawing calls that aren\'t listed', function () {
      return run({
        frames: 3,
        draw(p, frame) {
          if (frame === 1) {
            p.aria.label('ball');
            p.circle(50, 50, 20);
          } else {
            p.beginShape();
            p.vertex(10, 10);
            p.vertex(40, 10);
            p.vertex(25, 40);
            p.endShape(p.CLOSE);
          }
        }
      }, p => {
        assert.deepEqual(labels(p), []);
      });
    });

    test('should keep the list when a frame draws nothing', function () {
      return run({
        frames: 3,
        setup(p) {
          p.aria.label('ball');
          p.circle(50, 50, 20);
        }
      }, p => {
        assert.deepEqual(labels(p), ['ball']);
      });
    });

    test('should leave out what\'s drawn off the canvas', function () {
      return run({
        setup(p) {
          p.aria.label('outside', { activate() {} });
          p.rect(150, 150, 20, 20);
          p.aria.label('left of it');
          p.rect(-60, 10, 40, 20);
          p.aria.label('partly on');
          p.rect(90, 90, 40, 40);
          p.aria.label('on the edge');
          p.stroke(0);
          p.line(0, 0, 0, 50);
        }
      }, p => {
        assert.deepEqual(labels(p), ['partly on', 'on the edge']);
        assert.isNull(list(p).querySelector('button'));
      });
    });

    test('should always keep buttons and items that take focus when the list is cut short', function () {
      let pressed = 0;
      return live(p => {
        p.fill(0);
        for (let i = 0; i < 60; i++) {
          p.text(`tick ${i}`, 0, 10);
        }
        p.aria.label('sun', { tabIndex: 0 });
        p.circle(80, 20, 10);
        p.aria.label('next page', { activate: () => { pressed += 1; } });
        p.rect(50, 50, 40, 20);
      }, async p => {
        const names = labels(p);
        // 48 of the 60 texts, the two items that take focus, and a summary
        // of the 12 texts that are left out
        assert.lengthOf(names, 51);
        assert.includeMembers(names, ['sun', 'next page', 'tick 0', 'tick 47']);
        assert.notInclude(names, 'tick 48');
        assert.equal(names[50], '12 more items');
        around(p).before.focus();
        assert.deepEqual(await press('{Tab}', '{Tab}'), ['sun', 'next page']);
        await userEvent.click(p.canvas, { position: { x: 70, y: 60 } });
        assert.equal(pressed, 1);
      });
    });

    test('should list a button in a group that\'s inside another group', function () {
      let pressed = 0;
      return live(p => {
        p.aria.begin('group', 'toolbar');
        p.rect(5, 5, 90, 30);
        p.aria.begin('group', 'play');
        p.aria.label('Play', { activate: () => { pressed += 1; } });
        p.rect(10, 10, 40, 20);
        p.aria.end();
        // A group that's only a part of the toolbar stays inside it
        p.aria.begin('group', 'decoration');
        p.circle(80, 20, 10);
        p.aria.end();
        p.aria.end();
      }, async p => {
        assert.deepEqual(labels(p), ['toolbar', 'Play']);
        const button = list(p).querySelector('button');
        assert.equal(button.textContent, 'Play');
        around(p).before.focus();
        assert.deepEqual(await press('{Tab}'), ['Play']);
        await userEvent.click(p.canvas, { position: { x: 30, y: 20 } });
        assert.equal(pressed, 1);
      });
    });

    test('should take 0 as a name and as a key', function () {
      return run({
        setup(p) {
          p.aria.label(0, { key: 0 });
          p.rect(10, 10, 40, 40);
          p.aria.begin('group', 0);
          p.circle(70, 70, 10);
          p.aria.end();
        }
      }, p => {
        assert.deepEqual(labels(p), ['0', '0']);
        assert.equal(items(p)[0].dataset.key, '@0');
      });
    });

    test('should leave the text of a number label alone while it stays the same', function () {
      return live(p => {
        p.aria.label(5, { key: 'score' });
        p.rect(10, 10, 40, 40);
      }, async p => {
        assert.deepEqual(labels(p), ['5']);
        let changes = 0;
        const observer = new MutationObserver(records => {
          changes += records.length;
        });
        observer.observe(list(p), {
          characterData: true, childList: true, subtree: true
        });
        await frames(p, 3);
        observer.disconnect();
        assert.equal(changes, 0);
      });
    });

    test('should name the list only when its name changes', function () {
      return live(p => {
        p.aria.label('ball');
        p.circle(50, 50, 20);
      }, async p => {
        let changes = 0;
        const observer = new MutationObserver(records => {
          changes += records.length;
        });
        observer.observe(list(p), { attributes: true });
        await frames(p, 3);
        observer.disconnect();
        assert.equal(changes, 0);
      });
    });

    test('should leave out what\'s drawn into a framebuffer, a geometry, or a clipping mask', function () {
      return run({
        webgl: true,
        autoLabel: true,
        setup(p) {
          const layer = p.createFramebuffer();
          p.aria.label('play', { activate() {} });
          layer.draw(() => {
            p.rect(0, 0, 20, 20);
            p.text('hidden', 0, 0);
          });
          const shape = p.buildGeometry(() => p.rect(0, 0, 10, 10));
          // The name is still waiting, and goes to what's drawn on the canvas
          p.circle(0, 0, 20);
          p.model(shape);
        }
      }, p => {
        assert.deepEqual(labels(p), ['play', 'model']);
      });
    });

    test('should leave out the shapes of a clipping mask', function () {
      return run({
        autoLabel: true,
        setup(p) {
          p.beginClip();
          p.circle(50, 50, 40);
          p.endClip();
          p.aria.label('picture');
          p.rect(10, 10, 80, 80);
        }
      }, p => {
        assert.deepEqual(labels(p), ['picture']);
      });
    });

    test('should list a model without a name as "model"', function () {
      return run({
        webgl: true,
        autoLabel: true,
        setup(p) {
          p.model(p.buildGeometry(() => p.sphere(10)));
        }
      }, p => {
        assert.deepEqual(labels(p), ['model']);
      });
    });

    test('should leave out a shape that\'s behind the camera in WebGL', function () {
      return run({
        webgl: true,
        setup(p) {
          p.aria.label('near', { activate() {} });
          p.rect(-10, -10, 20, 20);
          p.translate(0, 0, 2000);
          p.aria.label('door', { activate() {} });
          p.rect(-10, -10, 20, 20);
          p.aria.label('sign');
          p.fill(0);
          p.circle(0, 0, 10);
        }
      }, p => {
        assert.deepEqual(labels(p), ['near']);
      });
    });
  });

  suite('drawing outside setup() and draw()', function () {
    // Runs check(p) on a sketch without draw() that drew `a` in setup()
    async function still(check) {
      const p = new p5(function (p) {
        p.setup = function () {
          p.createCanvas(100, 100);
          p.aria.enable();
          p.fill(0);
          p.text('a', 10, 20);
        };
      });
      try {
        await wait(50);
        await check(p);
      } finally {
        p.remove();
      }
    }

    test('should add to the list and update the page', function () {
      return still(async p => {
        assert.deepEqual(labels(p), ['a']);
        // What a function such as mousePressed() draws
        p.text('b', 10, 50);
        p.aria.label('c');
        p.rect(60, 60, 20, 20);
        await wait(0);
        assert.deepEqual(labels(p), ['a', 'b', 'c']);
      });
    });

    test('should start the list again at background() and clear()', function () {
      return still(async p => {
        p.background(255);
        await wait(0);
        assert.deepEqual(labels(p), []);
        p.text('b', 10, 50);
        await wait(0);
        assert.deepEqual(labels(p), ['b']);
        p.clear();
        p.text('c', 10, 50);
        await wait(0);
        assert.deepEqual(labels(p), ['c']);
      });
    });

    test('should not keep items without end', function () {
      return still(async p => {
        for (let i = 0; i < 1200; i++) {
          p.text(`dot ${i}`, 10, 50);
        }
        await wait(0);
        assert.isAtMost(p._navState().items.length, 500);
        // The page shows the usual 50 and a summary
        assert.lengthOf(labels(p), 51);
      });
    });
  });

  suite('names that wait for a drawing call', function () {
    test('should drop a name at a shape drawn without fill and stroke', function () {
      return run({
        setup(p) {
          p.noFill();
          p.aria.label('play', { activate() {} });
          p.rect(10, 10, 50, 50);
          p.aria.label('ring');
          p.circle(50, 50, 10);
          p.aria.label('slice');
          p.arc(50, 50, 20, 20, 0, 1);
          p.aria.label('tile');
          p.quad(0, 0, 10, 0, 10, 10, 0, 10);
          p.aria.label('edge');
          p.line(0, 0, 10, 10);
          p.aria.label('roof');
          p.triangle(0, 0, 10, 0, 5, 5);
          p.aria.label('dot');
          p.point(5, 5);
          p.fill(0);
          p.text('Score: 3', 10, 90);
        }
      }, p => {
        assert.deepEqual(labels(p), ['Score: 3']);
        assert.isNull(list(p).querySelector('button'));
      });
    });

    test('should drop a name at an arc with no length', function () {
      return run({
        setup(p) {
          p.aria.label('nothing');
          p.arc(30, 30, 40, 40, 1, 1);
          p.circle(80, 80, 5);
        }
      }, p => {
        assert.deepEqual(labels(p), []);
      });
    });

    test('should list an arc that goes all the way around as the ellipse it\'s drawn as', function () {
      return run({
        setup(p) {
          p.aria.label('moon');
          p.arc(30, 30, 40, 40, 0, p.TWO_PI);
          p.circle(80, 80, 5);
        }
      }, p => {
        assert.deepEqual(labels(p), ['moon']);
        assert.deepEqual(box(items(p)[0]), [10, 10, 40, 40]);
      });
    });

    test('should list a point given as a vector', function () {
      return run({
        setup(p) {
          p.stroke(0);
          p.aria.label('star');
          p.point(p.createVector(20, 30));
          p.circle(80, 80, 5);
        }
      }, p => {
        assert.deepEqual(labels(p), ['star']);
        assert.deepEqual(box(items(p)[0]), [15, 25, 10, 10]);
      });
    });

    test('should list a WebGL quad given with 2D corners', function () {
      return run({
        webgl: true,
        setup(p) {
          p.aria.label('door', { activate() {} });
          p.quad(-20, -20, 20, -20, 20, 20, -20, 20);
          p.circle(30, 30, 10);
        }
      }, p => {
        assert.deepEqual(labels(p), ['door']);
        const [left, top, width, height] = box(items(p)[0]);
        assert.closeTo(left, 30, 0.01);
        assert.closeTo(top, 30, 0.01);
        assert.closeTo(width, 40, 0.01);
        assert.closeTo(height, 40, 0.01);
      });
    });

    test('should drop a name at a shape drawn with instances()', function () {
      return run({
        webgl: true,
        setup(p) {
          p.aria.label('swarm');
          p.instances(2).sphere(5);
          p.circle(0, 0, 10);
        }
      }, p => {
        assert.deepEqual(labels(p), []);
      });
    });
  });

  suite('boxes', function () {
    // Returns the box around what's drawn dark on the canvas, in canvas
    // pixels, as [left, top, width, height]
    function ink(p) {
      const density = p.pixelDensity();
      const { width, height } = p.canvas;
      const { data } = p.drawingContext.getImageData(0, 0, width, height);
      let x1 = Infinity;
      let y1 = Infinity;
      let x2 = -Infinity;
      let y2 = -Infinity;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (data[(y * width + x) * 4] < 128) {
            x1 = Math.min(x1, x);
            y1 = Math.min(y1, y);
            x2 = Math.max(x2, x);
            y2 = Math.max(y2, y);
          }
        }
      }
      return [x1, y1, x2 - x1 + 1, y2 - y1 + 1].map(n => n / density);
    }

    // Draws text in black on white with the given settings and checks that
    // its item lies over the letters
    function textCase(name, settings, draw) {
      test(`should put text where it's drawn: ${name}`, function () {
        return run({
          setup(p) {
            p.background(255);
            p.fill(0);
            p.textSize(16);
            settings(p);
            draw(p);
          }
        }, p => {
          assert.lengthOf(items(p), 1);
          const drawn = ink(p);
          const placed = box(items(p)[0]);
          for (let i = 0; i < 4; i++) {
            assert.closeTo(placed[i], drawn[i], 2, `${name} ${i}`);
          }
        });
      });
    }

    textCase('on its own',
      () => {},
      p => p.text('Start', 20, 40));
    textCase('centered in a box',
      p => p.textAlign(p.CENTER, p.CENTER),
      p => p.text('Start', 10, 20, 80, 40));
    textCase('to the right of a box',
      p => p.textAlign(p.RIGHT, p.TOP),
      p => p.text('Start', 10, 20, 80, 40));
    textCase('at the bottom of a box',
      p => p.textAlign(p.LEFT, p.BOTTOM),
      p => p.text('Start', 10, 20, 80, 60));
    textCase('in a box drawn from its center',
      p => { p.rectMode(p.CENTER); p.textAlign(p.LEFT, p.TOP); },
      p => p.text('Start', 50, 50, 60, 40));
    textCase('centered in a box drawn from its center',
      p => { p.rectMode(p.CENTER); p.textAlign(p.CENTER, p.CENTER); },
      p => p.text('Start', 50, 50, 80, 40));
    textCase('on several lines in a box',
      p => p.textAlign(p.CENTER, p.TOP),
      p => p.text('Start the game now', 20, 10, 60, 80));
    textCase('centered on a point',
      p => p.textAlign(p.CENTER, p.CENTER),
      p => p.text('Start', 50, 50));

    test('should put an arc\'s item around the part that\'s drawn', function () {
      return run({
        setup(p) {
          for (let i = 0; i < 4; i++) {
            p.aria.label(`slice ${i}`);
            p.arc(50, 50, 80, 80, i * p.HALF_PI, (i + 1) * p.HALF_PI, p.PIE);
          }
          p.aria.label('bowl');
          p.arc(50, 50, 80, 80, 0, p.PI, p.CHORD);
        }
      }, p => {
        const boxes = items(p).map(el => box(el).map(n => Math.round(n)));
        assert.deepEqual(boxes, [
          [50, 50, 40, 40],
          [10, 50, 40, 40],
          [10, 10, 40, 40],
          [50, 10, 40, 40],
          [10, 50, 80, 40]
        ]);
      });
    });

    test('should put a rotated shape\'s item around the shape', function () {
      return run({
        setup(p) {
          p.translate(50, 50);
          p.rotate(p.QUARTER_PI);
          p.aria.label('kite');
          p.triangle(0, -20, 20, 20, -20, 20);
        }
      }, p => {
        // The corners of the triangle, turned an eighth of a turn
        const turn = ([x, y]) => [
          50 + (x - y) * Math.SQRT1_2,
          50 + (x + y) * Math.SQRT1_2
        ];
        const corners = [[0, -20], [20, 20], [-20, 20]].map(turn);
        const xs = corners.map(c => c[0]);
        const ys = corners.map(c => c[1]);
        const placed = box(items(p)[0]);
        assert.closeTo(placed[0], Math.min(...xs), 0.01);
        assert.closeTo(placed[1], Math.min(...ys), 0.01);
        assert.closeTo(placed[2], Math.max(...xs) - Math.min(...xs), 0.01);
        assert.closeTo(placed[3], Math.max(...ys) - Math.min(...ys), 0.01);
      });
    });

    test('should read the z of a WebGL line and quad', function () {
      return run({
        webgl: true,
        setup(p) {
          p.stroke(0);
          p.aria.label('rope');
          p.line(-40, 0, 0, 40, 0, 0);
          p.aria.label('tile');
          p.quad(-30, -10, 0, 10, -20, 0, 20, 30, 0, -25, 25, 0);
        }
      }, p => {
        const [rope, tile] = items(p).map(box);
        assert.closeTo(rope[0], 10, 0.01);
        assert.closeTo(rope[2], 80, 0.01);
        // A line that lies flat is as thin as an item gets
        assert.closeTo(rope[1], 50, 0.01);
        assert.equal(rope[3], 4);
        [20, 30, 50, 50].forEach((n, i) => assert.closeTo(tile[i], n, 0.01));
      });
    });

    test('should put a group around an image and a custom shape', function () {
      let pressed = 0;
      return live(p => {
        p.aria.begin('group', 'photo');
        p.image(p.createImage(20, 20), 20, 60);
        p.aria.end();
        p.aria.begin('group', 'star');
        p.aria.label('star', { activate: () => { pressed += 1; } });
        p.beginShape();
        p.vertex(60, 10);
        p.vertex(90, 10);
        p.vertex(75, 40);
        p.endShape(p.CLOSE);
        p.aria.end();
        p.aria.begin('group', 'wave');
        p.bezier(10, 10, 20, 0, 30, 20, 40, 10);
        p.aria.end();
      }, async p => {
        assert.deepEqual(labels(p), ['photo', 'star', 'wave']);
        assert.deepEqual(items(p).map(box), [
          [14, 54, 32, 32],
          [54, 4, 42, 42],
          [4, -6, 42, 32]
        ]);
        await userEvent.click(p.canvas, { position: { x: 75, y: 20 } });
        assert.equal(pressed, 1);
      });
    });

    test('should follow imageMode() for an image in a group', function () {
      return run({
        setup(p) {
          p.imageMode(p.CENTER);
          p.aria.begin('group', 'photo');
          p.image(p.createImage(20, 20), 50, 50, 40, 20);
          p.aria.end();
        }
      }, p => {
        assert.deepEqual(box(items(p)[0]), [24, 34, 52, 32]);
      });
    });

    test('should put a group around a 3D shape', function () {
      return run({
        webgl: true,
        setup(p) {
          p.aria.begin('group', 'crate');
          p.box(20);
          p.aria.end();
        }
      }, p => {
        const [left, top, width, height] = box(items(p)[0]);
        // Not the dot in the corner that an item without a box gets
        assert.isAbove(width, 20);
        assert.isAbove(height, 20);
        assert.closeTo(left + width / 2, 50, 1);
        assert.closeTo(top + height / 2, 50, 1);
      });
    });
  });

  suite('automatic names', function () {
    test('should name a shape by the color it\'s drawn with', function () {
      return run({
        autoLabel: true,
        setup(p) {
          p.push();
          p.fill('red');
          p.circle(20, 20, 10);
          p.pop();
          // The fill is white again after pop()
          p.circle(60, 60, 10);
          p.noFill();
          p.stroke('blue');
          p.circle(20, 60, 10);
          p.line(0, 0, 10, 10);
        }
      }, p => {
        assert.deepEqual(labels(p), [
          'red circle', 'white circle', 'blue circle', 'blue line'
        ]);
      });
    });

    test('should name a shape by its color in WebGL', function () {
      return run({
        webgl: true,
        autoLabel: true,
        setup(p) {
          p.fill('red');
          p.circle(0, 0, 40);
          p.stroke('blue');
          p.line(-10, 0, 10, 0);
        }
      }, p => {
        assert.deepEqual(labels(p), ['red circle', 'blue line']);
      });
    });

    test('should use a fill set before aria.enable()', async function () {
      const p = new p5(function (p) {
        p.setup = function () {
          p.createCanvas(100, 100);
          p.fill('red');
          p.aria.enable({ autoLabel: true });
          p.circle(50, 50, 20);
          p.noLoop();
        };
      });
      try {
        await wait(50);
        assert.deepEqual(labels(p), ['red circle']);
      } finally {
        p.remove();
      }
    });

    test('should call a dark or gray color black or gray', function () {
      return run({
        autoLabel: true,
        setup(p) {
          p.fill(30, 40, 30);
          p.circle(20, 20, 10);
          p.fill(128, 128, 120);
          p.circle(50, 20, 10);
          p.fill(120, 125, 128);
          p.circle(80, 20, 10);
          p.fill(20, 10, 30);
          p.circle(20, 60, 10);
          p.fill(0, 128, 0);
          p.circle(50, 60, 10);
        }
      }, p => {
        assert.deepEqual(labels(p), [
          'black circle', 'gray circle', 'gray circle', 'black circle',
          'dark green circle'
        ]);
      });
    });

    test('should not name colors that no item is named by', function () {
      const spy = vi.spyOn(p5.prototype, '_rgbColorName');
      return live(p => {
        p.fill('red');
        p.stroke('blue');
        p.aria.label('ball');
        p.circle(50, 50, 20);
        p.noStroke();
      }, async p => {
        await frames(p, 3);
        assert.equal(spy.mock.calls.length, 0);
      }).finally(() => spy.mockRestore());
    });
  });

  suite('the mouse', function () {
    // Four slices of a pie, each a button that adds its number to `pressed`
    function pie(pressed) {
      return p => {
        for (let i = 0; i < 4; i++) {
          p.aria.label(`slice ${i}`, { activate: () => pressed.push(i) });
          p.arc(50, 50, 80, 80, i * p.HALF_PI, (i + 1) * p.HALF_PI, p.PIE);
        }
      };
    }

    // Clicks the canvas at a point given in canvas pixels
    function click(p, x, y) {
      return userEvent.click(p.canvas, { position: { x, y } });
    }

    test('should press the button that\'s drawn where the canvas is clicked', function () {
      const pressed = [];
      return live(pie(pressed), async p => {
        await click(p, 65, 65);
        await click(p, 35, 65);
        await click(p, 35, 35);
        await click(p, 65, 35);
        assert.deepEqual(pressed, [0, 1, 2, 3]);
        // Inside the box of the first slice, outside the pie
        await click(p, 88, 88);
        assert.deepEqual(pressed, [0, 1, 2, 3]);
      });
    });

    test('should test a click against the shape and not its box', function () {
      const pressed = [];
      return live(p => {
        p.aria.label('roof', { activate: () => pressed.push('roof') });
        p.triangle(10, 40, 30, 10, 50, 40);
        p.push();
        p.translate(70, 70);
        p.rotate(p.QUARTER_PI);
        p.aria.label('bar', { activate: () => pressed.push('bar') });
        p.rect(-20, -5, 40, 10);
        p.pop();
        p.aria.label('ball', { activate: () => pressed.push('ball') });
        p.circle(80, 20, 30);
      }, async p => {
        await click(p, 30, 30);
        // In the corner of the triangle's box
        await click(p, 12, 12);
        await click(p, 80, 80);
        // In the bar's box, beside the bar
        await click(p, 82, 60);
        await click(p, 80, 20);
        // In the corner of the circle's box
        await click(p, 67, 7);
        assert.deepEqual(pressed, ['roof', 'bar', 'ball']);
      });
    });

    test('should press the button drawn last where buttons overlap, and a button under text', function () {
      const pressed = [];
      return live(p => {
        p.aria.label('under', { activate: () => pressed.push('under') });
        p.rect(10, 10, 50, 50);
        p.aria.label('over', { activate: () => pressed.push('over') });
        p.rect(40, 40, 50, 50);
        p.fill(0);
        p.text('label', 12, 30);
        p.fill(255);
      }, async p => {
        await click(p, 50, 50);
        await click(p, 20, 26);
        assert.deepEqual(pressed, ['over', 'under']);
      });
    });

    test('should press a line and a point that are clicked close enough', function () {
      const pressed = [];
      return live(p => {
        p.stroke(0);
        p.aria.label('rope', { activate: () => pressed.push('rope') });
        p.line(10, 10, 90, 10);
        p.aria.label('dot', { activate: () => pressed.push('dot') });
        p.point(50, 50);
        p.noStroke();
      }, async p => {
        await click(p, 50, 12);
        await click(p, 50, 20);
        await click(p, 52, 52);
        await click(p, 60, 60);
        assert.deepEqual(pressed, ['rope', 'dot']);
      });
    });

    test('should leave the mouse to the canvas', function () {
      let pressed = 0;
      let downs = 0;
      let clicks = 0;
      return live(p => {
        p.aria.label('play', { activate: () => { pressed += 1; } });
        p.rect(10, 10, 40, 40);
      }, async p => {
        p.canvas.addEventListener('pointerdown', () => { downs += 1; });
        p.mouseClicked = () => { clicks += 1; };
        const button = list(p).querySelector('button');
        assert.equal(getComputedStyle(button).pointerEvents, 'none');
        // What's under the pointer on the button is the canvas, with its
        // cursor and its touch handling
        const { left, top } = p.canvas.getBoundingClientRect();
        assert.strictEqual(
          document.elementFromPoint(left + 30, top + 30), p.canvas
        );
        const { before } = around(p);
        before.focus();
        await click(p, 30, 30);
        // One press, and the sketch's own mouse code ran once too
        assert.equal(pressed, 1);
        assert.equal(downs, 1);
        assert.equal(clicks, 1);
        // The click didn't put focus on the button, so the keys that the
        // sketch uses don't press it or move focus through the list
        assert.isFalse(list(p).contains(document.activeElement));
        await userEvent.keyboard(' ');
        await userEvent.keyboard('{Enter}');
        await userEvent.keyboard('{ArrowRight}');
        assert.equal(pressed, 1);
        assert.isFalse(list(p).contains(document.activeElement));
        assert.isNull(ring(p));
      });
    });

    test('should still press a button that a screen reader clicks', function () {
      let pressed = 0;
      return live(p => {
        p.aria.label('play', { activate: () => { pressed += 1; } });
        p.rect(10, 10, 40, 40);
      }, async p => {
        list(p).querySelector('button').click();
        assert.equal(pressed, 1);
      });
    });
  });

  suite('the page around the canvas', function () {
    // Checks that the list lies over the part of the canvas that's drawn
    // on, given how far that part is from the canvas's edge
    function assertOver(p, inset = 0, message = '') {
      const canvas = p.canvas.getBoundingClientRect();
      const over = list(p).getBoundingClientRect();
      assert.closeTo(over.left, canvas.left + inset, 0.6, `${message} left`);
      assert.closeTo(over.top, canvas.top + inset, 0.6, `${message} top`);
      assert.closeTo(
        over.width, canvas.width - inset * 2, 0.6, `${message} width`
      );
      assert.closeTo(
        over.height, canvas.height - inset * 2, 0.6, `${message} height`
      );
    }

    // A button and text. `words` can be changed to draw other text.
    function scene(pressed, words = { text: 'hello' }) {
      return p => {
        p.aria.label('play', { key: 'play', activate: () => pressed.push('play') });
        p.rect(10, 60, 40, 20);
        p.fill(0);
        p.text(words.text, 10, 30);
        p.fill(255);
      };
    }

    test('should place the list with the canvas and stack it with the canvas', function () {
      return live(scene([]), async p => {
        const style = getComputedStyle(list(p));
        assert.equal(style.position, 'absolute');
        assert.equal(style.zIndex, 'auto');
        assertOver(p);
        // A canvas with a place in the stacking order shares it
        p.canvas.style.position = 'relative';
        p.canvas.style.zIndex = '5';
        await frames(p);
        assert.equal(getComputedStyle(list(p)).zIndex, '5');
        assertOver(p);
      });
    });

    test('should stay on a canvas inside an element with a transform', function () {
      const pressed = [];
      const words = { text: 'hello' };
      return live(scene(pressed, words), async p => {
        const holder = p.extra(document.createElement('div'));
        holder.style.cssText =
          'will-change:transform;margin:30px 0 0 60px;width:300px;padding:7px';
        p.canvas.before(holder);
        holder.append(p.canvas);
        await frames(p);
        assert.strictEqual(list(p).parentNode, holder);
        assertOver(p, 0, 'will-change');

        holder.style.transform = 'translate(20px, 10px) scale(2)';
        holder.style.transformOrigin = '0 0';
        // Text that's measured for the first time while the page is scaled
        words.text = 'twice as large';
        await frames(p);
        assertOver(p, 0, 'scale');
        // An item is on its shape, at twice the size
        const canvas = p.canvas.getBoundingClientRect();
        const item = items(p)[0].getBoundingClientRect();
        assert.closeTo(item.left - canvas.left, 20, 0.6);
        assert.closeTo(item.top - canvas.top, 120, 0.6);
        assert.closeTo(item.width, 80, 0.6);
        // Text is still stretched over its item
        const text = items(p)[1];
        const range = document.createRange();
        range.selectNodeContents(text);
        const letters = range.getBoundingClientRect();
        const around = text.getBoundingClientRect();
        assert.closeTo(letters.width, around.width, 1);
        assert.closeTo(letters.left, around.left, 1);
        // A click lands on the button that's drawn there
        await userEvent.click(p.canvas, { position: { x: 60, y: 140 } });
        assert.deepEqual(pressed, ['play']);
        p.canvas.after(list(p));
        holder.before(p.canvas);
      });
    });

    test('should be clipped with the canvas by what the canvas is in', function () {
      return live(scene([]), async p => {
        const holder = p.extra(document.createElement('div'));
        holder.style.cssText = 'overflow:hidden;width:50px;height:50px';
        p.canvas.before(holder);
        holder.append(p.canvas);
        await frames(p);
        assert.strictEqual(list(p).parentNode, holder);
        assertOver(p);
        // The list doesn't make the element it's in any larger than the
        // canvas alone does
        const withList = [holder.scrollWidth, holder.scrollHeight];
        list(p).style.display = 'none';
        assert.deepEqual([holder.scrollWidth, holder.scrollHeight], withList);
        holder.before(p.canvas);
      });
    });

    test('should follow a canvas that\'s fixed to the window', function () {
      return live(scene([]), async p => {
        p.canvas.style.cssText += 'position:fixed;left:40px;top:30px';
        await frames(p);
        assert.equal(getComputedStyle(list(p)).position, 'fixed');
        assertOver(p);
      });
    });

    test('should follow the canvas when the page moves it without a frame being drawn', async function () {
      const p = new p5(function (p) {
        p.setup = function () {
          p.createCanvas(100, 100);
          p.aria.enable();
          p.aria.label('ball');
          p.circle(50, 50, 20);
          p.noLoop();
        };
      });
      const above = document.createElement('div');
      try {
        await wait(50);
        assertOver(p, 0, 'before');
        const top = p.canvas.getBoundingClientRect().top;
        p.canvas.before(above);
        above.style.height = '150px';
        await wait(100);
        assert.closeTo(p.canvas.getBoundingClientRect().top, top + 150, 0.6);
        assertOver(p, 0, 'after');
      } finally {
        above.remove();
        p.remove();
      }
    });

    test('should scale items along each axis when CSS stretches the canvas unevenly', function () {
      const pressed = [];
      return live(scene(pressed), async p => {
        // Half as wide, one and a half times as tall
        p.canvas.style.width = '50px';
        p.canvas.style.height = '150px';
        await frames(p);
        assertOver(p);
        assert.deepEqual(box(items(p)[0]), [5, 90, 20, 30]);
        await userEvent.click(p.canvas, { position: { x: 15, y: 105 } });
        assert.deepEqual(pressed, ['play']);
        // Above the button on the page, where it would be without the
        // stretch
        await userEvent.click(p.canvas, { position: { x: 15, y: 70 } });
        assert.deepEqual(pressed, ['play']);
      });
    });

    test('should lie inside the border and padding of the canvas', function () {
      const pressed = [];
      return live(scene(pressed), async p => {
        p.canvas.style.border = '10px solid black';
        p.canvas.style.padding = '5px';
        await frames(p);
        assertOver(p, 15);
        assert.deepEqual(box(items(p)[0]), [10, 60, 40, 20]);
        // A click is given from the corner inside the border
        await userEvent.click(p.canvas, { position: { x: 5 + 30, y: 5 + 70 } });
        assert.deepEqual(pressed, ['play']);
      });
    });

    test('should hide the list while the canvas is hidden', function () {
      return live(scene([]), async p => {
        p.canvas.style.display = 'none';
        await frames(p);
        assert.equal(getComputedStyle(list(p)).display, 'none');
        p.canvas.style.display = '';
        await frames(p);
        assert.notEqual(getComputedStyle(list(p)).display, 'none');
        assertOver(p);
      });
    });

    test('should follow a canvas that the sketch creates again or moves', function () {
      const pressed = [];
      return live(scene(pressed), async p => {
        const first = p.canvas;
        const holder = p.extra(document.createElement('div'));
        first.before(holder);
        p.createCanvas(100, 100);
        p.noStroke();
        await frames(p);
        assert.notStrictEqual(p.canvas, first);
        assert.strictEqual(list(p), p.canvas.nextElementSibling);
        assertOver(p, 0, 'new canvas');
        p.canvas.parentNode.querySelectorAll('canvas').length;
        holder.append(p.canvas);
        await frames(p);
        assert.strictEqual(list(p).parentNode, holder);
        assertOver(p, 0, 'moved');
        // Only the canvas that's in use presses buttons
        await userEvent.click(p.canvas, { position: { x: 30, y: 70 } });
        assert.deepEqual(pressed, ['play']);
        // A click on the old canvas, where the button was drawn on it
        document.body.append(first);
        const old = first.getBoundingClientRect();
        first.dispatchEvent(new MouseEvent('click', {
          bubbles: true, clientX: old.left + 30, clientY: old.top + 70
        }));
        first.remove();
        assert.deepEqual(pressed, ['play']);
        holder.before(p.canvas);
      });
    });

    test('should keep focus on an item, without scrolling, when the list moves to a new canvas', function () {
      return live(scene([]), async p => {
        const { before } = around(p);
        const spacer = p.extra(document.createElement('div'));
        spacer.style.height = `${window.innerHeight * 3}px`;
        list(p).after(spacer);
        before.focus();
        await press('{Tab}');
        assert.equal(focused(), 'play');
        const button = document.activeElement;
        // The canvas goes somewhere else on the page, and the list with it
        const holder = p.extra(document.createElement('div'));
        spacer.after(holder);
        holder.append(p.canvas);
        window.scrollTo(0, 0);
        await frames(p);
        assert.strictEqual(list(p).parentNode, holder);
        assert.strictEqual(document.activeElement, button);
        assert.ok(ring(p));
        assert.equal(window.scrollY, 0);
        before.after(p.canvas);
      });
    });

    test('should follow a canvas in a box that scrolls', function () {
      const pressed = [];
      return live(scene(pressed), async p => {
        // A box that scrolls its content and isn't what the list is placed
        // from: the list doesn't scroll with it by itself
        const holder = p.extra(document.createElement('div'));
        holder.style.cssText = 'overflow:auto;width:150px;height:80px';
        const tall = document.createElement('div');
        tall.style.height = '400px';
        p.canvas.before(holder);
        holder.append(p.canvas, tall);
        await frames(p);
        assertOver(p, 0, 'before');
        // No frame has to be drawn for the list to follow
        p.noLoop();
        await wait(60);
        const drawn = p.frameCount;
        holder.scrollTop = 30;
        await wait(60);
        assert.equal(p.frameCount, drawn);
        assert.equal(holder.scrollTop, 30);
        assertOver(p, 0, 'scrolled');
        p.loop();
        holder.before(p.canvas);
      });
    });

    test('should follow a canvas that sticks to the window while the page scrolls', function () {
      return live(scene([]), async p => {
        const spacer = p.extra(document.createElement('div'));
        spacer.style.height = `${window.innerHeight * 3}px`;
        list(p).after(spacer);
        p.canvas.style.position = 'sticky';
        p.canvas.style.top = '0px';
        await frames(p);
        p.noLoop();
        await wait(60);
        const drawn = p.frameCount;
        window.scrollTo(0, window.innerHeight);
        await wait(60);
        assert.equal(p.frameCount, drawn);
        assert.closeTo(p.canvas.getBoundingClientRect().top, 0, 0.6);
        assertOver(p, 0, 'stuck');
        p.loop();
      });
    });


    test('should keep its text out of sight when the system forces colors', async function () {
      // Only Chromium can be asked to force colors from a test
      let session;
      try {
        session = cdp();
        await session.send('Emulation.setEmulatedMedia', {
          features: [{ name: 'forced-colors', value: 'active' }]
        });
      } catch {
        session = null;
      }
      try {
        await live(scene([]), async p => {
          if (session) {
            assert.isTrue(matchMedia('(forced-colors: active)').matches);
          }
          const shown = [
            ...list(p).querySelectorAll('[role="listitem"], button, span')
          ];
          assert.isAbove(shown.length, 2);
          for (const el of shown) {
            const style = getComputedStyle(el);
            assert.equal(style.forcedColorAdjust, 'none', el.tagName);
            assert.equal(style.color, 'rgba(0, 0, 0, 0)', el.tagName);
            assert.equal(
              style.backgroundColor, 'rgba(0, 0, 0, 0)', el.tagName
            );
          }
        });
      } finally {
        if (session) {
          await session.send('Emulation.setEmulatedMedia', { features: [] });
        }
      }
    });
  });

  suite('remove()', function () {
    test('should remove the elements it added to the page', async function () {
      const sketch = await new Promise(function (resolve) {
        const inst = new p5(function (p) {
          p.setup = function () {
            p.createCanvas(100, 100);
            p.aria.enable();
          };
          p.draw = function () {
            p.noLoop();
            resolve(inst);
          };
        });
      });
      // The list and the two regions that messages are read from
      const added = '[role="list"], [aria-live="polite"], [aria-live="assertive"]';
      const before = document.querySelectorAll(added).length;
      await sketch.remove();
      const after = document.querySelectorAll(added).length;
      assert.equal(after, before - 3);
    });
  });
});
