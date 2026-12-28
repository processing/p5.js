/**
 * @module Environment
 * @submodule Environment
 * @for p5
 */

import * as constants from '../core/constants';
import canvas from '../core/helpers';

function canvasNavigation(p5, fn, lifecycles) {
  const MAX_ITEMS = 50;
  const GROUP_PADDING = 6;
  const POINT_RADIUS = 5;
  const MIN_BOX = 4;
  const LINE_REACH = 4;
  const EDGE_REACH = 1;
  const ARC_STEP = Math.PI / 12;
  const NEAR = 1e-3;
  const CACHE_LIMIT = 500;
  const HALF_SIZES = {
    plane: (w = 50, h = w) => [w / 2, h / 2, 0],
    box: (w = 50, h = w, d = h) => [w / 2, h / 2, d / 2],
    sphere: (r = 50) => [r, r, r],
    cylinder: (r = 50, h = r) => [r, h / 2, r],
    cone: (r = 50, h = r) => [r, h / 2, r],
    ellipsoid: (x = 50, y = x, z = x) => [x, y, z],
    torus: (r = 50, tube = 10) => [r + tube, r + tube, tube]
  };
  const SOLIDS = Object.keys(HALF_SIZES);

  const LIST_STYLE =
    'position:absolute;margin:0;padding:0;border:0;overflow:hidden;' +
    'overflow:clip;pointer-events:none;outline:none';
  const ITEM_STYLE =
    'position:absolute;margin:0;padding:0;white-space:nowrap;' +
    'font:1px/1 sans-serif;color:transparent;forced-color-adjust:none';
  const BUTTON_STYLE =
    'display:block;width:100%;height:100%;margin:0;padding:0;border:0;' +
    'background:transparent;color:transparent;font:inherit;outline:none;' +
    'forced-color-adjust:none';
  const GROUP_STYLE = 'display:block;width:100%;height:100%;outline:none';
  const TEXT_STYLE =
    'display:block;width:max-content;font:10px/1 sans-serif;' +
    'transform-origin:0 0;user-select:none;-webkit-user-select:none;' +
    'outline:none;forced-color-adjust:none';
  const LIVE_REGION_STYLE =
    'position:absolute;width:1px;height:1px;overflow:hidden;' +
    'clip:rect(0 0 0 0);white-space:nowrap';
  const RING_STYLE =
    'position:absolute;box-sizing:border-box;pointer-events:none;' +
    'border:3px solid CanvasText;' +
    'box-shadow:0 0 0 2px Canvas,inset 0 0 0 2px Canvas';
  const RING_REACH = 5;
  const ARROW_STEPS = {
    ArrowRight: 1,
    ArrowDown: 1,
    ArrowLeft: -1,
    ArrowUp: -1
  };

  class Aria {
    constructor(pInst) {
      this._pInst = pInst;
      this._enabled = false;
      this._items = [];
      this._groups = [];
      this._pendingLabel = null;
      this._sealed = true;
      this._updateQueued = false;
      this._itemsByKey = new Map();
      this._left = 0;
      this._top = 0;
      this._position = { sx: 1, sy: 1, padLeft: 0, padTop: 0 };
      this._keepingFocus = false;
      this._keyDown = false;
      this._textBoxes = new Map();
      this._list = null;
      this._ring = null;
      this._canvas = null;
      this._observer = null;
      this._liveRegions = {};
      this._elements = new Map();
    }

    /**
     * Lets screen readers and keyboards reach what is drawn on the canvas.
     * Named shapes, groups and text are listed; `{ autoLabel: true }` lists every shape.
     *
     * @method enable
     * @for p5.Aria
     * @param {Object} [options]  object with an `autoLabel` property.
     *
     * @example
     * function setup() {
     *   createCanvas(200, 200);
     *   aria.enable();
     * }
     *
     * function draw() {
     *   background('skyblue');
     *
     *   aria.label('sun');
     *   fill('yellow');
     *   circle(150, 50, 50);
     *
     *   aria.label('grass');
     *   fill('green');
     *   rect(0, 150, 200, 50);
     * }
     *
     * @example
     * function setup() {
     *   createCanvas(200, 120);
     *   // autoLabel names shapes by color and kind, such as "yellow circle".
     *   aria.enable({ autoLabel: true });
     *
     *   background('skyblue');
     *   noStroke();
     *   fill('yellow');
     *   circle(50, 60, 60);
     *
     *   fill('black');
     *   textSize(16);
     *   text('Sunny, 31°C', 100, 65);
     *
     *   describe('A yellow sun next to the text "Sunny, 31°C" on a blue sky.');
     * }
     */
    enable(options) {
      this._enabled = true;
      this._autoLabel = options?.autoLabel;
      this._createDOM();
    }

    /**
     * Names the next shape or text drawn, or the group it is called in.
     * The options can make it a button (`activate`) or a Tab stop (`tabIndex`).
     *
     * @method label
     * @for p5.Aria
     * @param {String|Number} text  name of the item or group.
     * @param {Object} [options]  object with `key`, `activate`
     *                            and `tabIndex` properties.
     *
     * @example
     * function setup() {
     *   createCanvas(200, 120);
     *   aria.enable({autoLabel: true});
     *
     *   background('skyblue');
     *   noStroke();
     *
     *   // Name the circle, so it is read as "sun".
     *   aria.label('sun');
     *   fill('yellow');
     *   circle(50, 60, 60);
     *
     *   fill('black');
     *   textSize(16);
     *   text('Sunny, 31°C', 100, 65);
     *
     *   circle(20, 20, 60);
     *   describe('A yellow sun next to the text "Sunny, 31°C" on a blue sky.');
     * }
     *
     * @example
     * let on = false;
     *
     * function setup() {
     *   createCanvas(200, 200);
     *   aria.enable();
     * }
     *
     * function draw() {
     *   background(on ? 'gold' : 220);
     *
     *   // Make the rectangle a button named "Light switch".
     *   aria.label('Light switch', { activate: toggleLight });
     *   fill('blue');
     *   rect(50, 70, 100, 60, 10);
     *
     *   describe('A blue button. Pressing it turns the gray background gold.');
     * }
     *
     * function toggleLight() {
     *   on = !on;
     * }
     *
     * @example
     * // Keys to try:
     * //   Tab and Shift+Tab: stop on Play and on sun. A ring shows where you are.
     * //   Arrow keys:        move between Play, sun and cloud.
     * //   Enter or Space:    press Play.
     * //   Escape:            leave the items. The ring goes around the canvas.
     *
     * let playing = false;
     *
     * function setup() {
     *   createCanvas(200, 200);
     *   aria.enable();
     * }
     *
     * function draw() {
     *   background(playing ? 'lightgreen' : 'skyblue');
     *   noStroke();
     *
     *   // A button is always a Tab stop.
     *   aria.label('Play', { activate: togglePlay });
     *   fill('blue');
     *   rect(20, 140, 70, 40, 5);
     *
     *   // tabIndex 0: Tab stops on the sun.
     *   aria.label('sun', { tabIndex: 0 });
     *   fill('yellow');
     *   circle(150, 50, 50);
     *
     *   // tabIndex -1: Tab skips the cloud, but the arrow keys reach it.
     *   aria.label('cloud', { tabIndex: -1 });
     *   fill('white');
     *   ellipse(60, 50, 70, 30);
     *
     *   describe('A sun, a cloud and a blue Play button on a blue sky.');
     * }
     *
     * function togglePlay() {
     *   playing = !playing;
     * }
     */
    label(text, options = {}) {
      const label = { label: text, ...options };
      const group = this._groups.at(-1);
      if (group) {
        _applyLabel(group, label);
      } else {
        this._pendingLabel = label;
      }
    }

    /**
     * Makes a screen reader read a message aloud.
     * It is `'polite'` by default; `'assertive'` is read right away.
     *
     * @method announce
     * @for p5.Aria
     * @param {String} text  message to read aloud.
     * @param {String} [politeness]  either `'polite'` or `'assertive'`.
     *                               Defaults to `'polite'`.
     *
     * @example
     * let on = false;
     *
     * function setup() {
     *   createCanvas(200, 200);
     *   aria.enable();
     * }
     *
     * function draw() {
     *   background(on ? 'gold' : 220);
     *
     *   // Make the rectangle a button named "Light switch".
     *   aria.label('Light switch', { activate: toggleLight });
     *   fill('blue');
     *   rect(50, 70, 100, 60, 10);
     *
     *   describe('A blue button. Pressing it turns the gray background gold.');
     * }
     *
     * function toggleLight() {
     *   on = !on;
     *
     *   // Tell the screen reader what changed.
     *   aria.announce(on ? 'Light on' : 'Light off');
     * }
     *
     * @example
     * let score = 0;
     * let over = false;
     *
     * function setup() {
     *   createCanvas(200, 120);
     *   aria.enable();
     * }
     *
     * function draw() {
     *   background(over ? 'salmon' : 220);
     *   noStroke();
     *   textSize(14);
     *   textAlign(CENTER, CENTER);
     *
     *   aria.label('Add a point', { activate: addPoint });
     *   fill('blue');
     *   rect(20, 40, 70, 40, 5);
     *
     *   aria.label('End game', { activate: endGame });
     *   fill('red');
     *   rect(110, 40, 70, 40, 5);
     *
     *   describe('A blue button that adds a point and a red button that ends the game.');
     * }
     *
     * function addPoint() {
     *   score += 1;
     *   // 'polite' waits until the screen reader finishes talking. It is the default.
     *   aria.announce('Score ' + score, 'polite');
     * }
     *
     * function endGame() {
     *   over = true;
     *   // 'assertive' is read right away. Use it only when it cannot wait.
     *   aria.announce('Game over', 'assertive');
     * }
     */
    announce(text, politeness) {
      const kind = politeness === 'assertive' ? 'assertive' : 'polite';
      const region = this._liveRegions[kind];
      if (region) {
        const message = String(text);
        region.textContent =
          region.textContent === message ? `${message}\u00a0` : message;
      }
    }

    /**
     * Starts a group, so the drawing calls after it are read as one item.
     * The first parameter is the role, `'group'`; the second is the name.
     *
     * @method begin
     * @for p5.Aria
     * @param {String} role  kind of thing being started. Use `'group'`.
     * @param {String} [label]  name of the group. Defaults to the role.
     *
     * @example
     * function setup() {
     *   createCanvas(200, 200);
     *   aria.enable();
     *
     *   background('skyblue');
     *   noStroke();
     *
     *   // Read the roof, wall and door as one item.
     *   aria.begin('group', 'house');
     *
     *   fill('red');
     *   triangle(40, 90, 100, 30, 160, 90);
     *
     *   fill('orange');
     *   square(60, 90, 80);
     *
     *   fill('blue');
     *   rect(90, 120, 20, 50);
     *
     *   aria.end('group');
     *
     *   fill('black');
     *   textSize(16);
     *   text('Home', 80, 190);
     *
     *   describe('An orange house with a red roof and a blue door, above the text "Home".');
     * }
     *
     * @example
     * function setup() {
     *   createCanvas(200, 200);
     *   aria.enable();
     *
     *   background(240);
     *   noStroke();
     *   textSize(12);
     *   textAlign(CENTER);
     *
     *   let fruits = ['Apples', 'Bananas', 'Cherries'];
     *   let counts = [5, 8, 3];
     *
     *   for (let i = 0; i < 3; i += 1) {
     *     let x = 20 + i * 60;
     *     let h = counts[i] * 15;
     *
     *     // Read each bar, its count and its name as one item.
     *     aria.begin('group', fruits[i] + ': ' + counts[i]);
     *
     *     fill('blue');
     *     rect(x, 160 - h, 40, h);
     *
     *     fill('black');
     *     text(counts[i], x + 20, 155 - h);
     *     text(fruits[i], x + 20, 180);
     *
     *     aria.end('group');
     *   }
     *
     *   describe('A bar chart with one bar each for apples, bananas and cherries.');
     * }
     */
    begin(role, label) {
      const group = _createItem('group', _isGiven(label) ? label : 'group');
      this._addItem(group);
      this._groups.push(group);
    }

    /**
     * Ends the group started with `aria.begin()`.
     * The role can be given again, as in `aria.end('group')`.
     *
     * @method end
     * @for p5.Aria
     * @param {String} [role]  role given to `aria.begin()`.
     *
     * @example
     * function setup() {
     *   createCanvas(200, 200);
     *   aria.enable();
     *
     *   background('skyblue');
     *   noStroke();
     *
     *   // 'group' is the ARIA role. It is the first parameter of begin().
     *   aria.begin('group');
     *   // The name is given inside the group. It names the group.
     *   aria.label('house');
     *
     *   fill('red');
     *   triangle(40, 90, 100, 30, 160, 90);
     *
     *   fill('orange');
     *   square(60, 90, 80);
     *
     *   fill('blue');
     *   rect(90, 120, 20, 50);
     *
     *   // The role is given again, so begin() and end() read as a pair.
     *   aria.end('group');
     *
     *   fill('black');
     *   textSize(16);
     *   text('Home', 80, 190);
     *
     *   describe('An orange house with a red roof and a blue door, above the text "Home".');
     * }
     */
    end(role) {
      this._groups.pop();
    }

    _frame(wiped = false) {
      if (this._pInst._setupDone && !this._pInst._inUserDraw) {
        this._queueUpdate();
      } else {
        wiped = this._sealed;
        this._sealed = false;
      }
      if (wiped) {
        this._items = [];
        this._groups = [];
      }
    }

    _queueUpdate() {
      if (this._updateQueued) return;

      this._updateQueued = true;
      queueMicrotask(() => {
        this._updateQueued = false;
        this._update();
      });
    }

    _keepsUnnamed() {
      return this._autoLabel || this._pendingLabel !== null ||
        this._groups.length > 0;
    }

    _addItem(item) {
      this._frame();
      if (this._pendingLabel) {
        _applyLabel(item, this._pendingLabel);
        this._pendingLabel = null;
      }
      (this._groups.at(-1)?.children ?? this._items).push(item);
    }

    _addShape(name, args) {
      this._frame();
      const { strokeColor, fillColor } = this._pInst._renderer.states;
      const stroked = name === 'line' || name === 'point';
      const color = stroked ? strokeColor : fillColor || strokeColor;
      const drawn =
        color && this._keepsUnnamed() ? this._drawnShape(name, args) : null;
      if (drawn) {
        const [shape, outline] = drawn;
        const item = _createItem('shape', null, this._place(outline));
        this._addItem(item);
        if (item.label === null) {
          const rgba = color._getRGBA([255, 255, 255, 255]);
          item.label = `${this._pInst._rgbColorName(rgba)} ${shape}`;
        }
      }
      this._pendingLabel = null;
    }

    _drawnShape(name, args) {
      const renderer = this._pInst._renderer;
      const { rectMode, ellipseMode, strokeWeight } = renderer.states;
      const is3D = renderer.isP3D;
      switch (name) {
        case 'rect':
        case 'square': {
          const [x, y, w] = args;
          const h = name === 'square' || args.length === 3 ? w : args[3];
          const box = rectMode === constants.CORNER
            ? { x, y, w, h }
            : canvas.modeAdjust(x, y, w, h, rectMode);
          return [box.w === box.h ? 'square' : 'rectangle', _boxOutline(box)];
        }
        case 'ellipse':
        case 'circle': {
          const [x, y, w] = args;
          const h = name === 'circle' || args[3] === undefined ? w : args[3];
          return _ellipseShape(canvas.modeAdjust(x, y, w, h, ellipseMode));
        }
        case 'arc': {
          const [x, y, w, h, start, stop, mode] = args;
          if (start === stop) {
            return null;
          }
          const box = canvas.modeAdjust(x, y, w, h, ellipseMode);
          const angles = this._pInst._normalizeArcAngles(
            this._pInst._toRadians(start), this._pInst._toRadians(stop),
            box.w, box.h, true
          );
          if (angles.correspondToSamePoint) {
            return _ellipseShape(box);
          }
          const points = _arcPoints(box, angles.start, angles.stop);
          if (mode !== constants.CHORD && mode !== constants.OPEN) {
            points.push([box.x + box.w / 2, box.y + box.h / 2]);
          }
          return ['arc', { points, closed: true }];
        }
        case 'point': {
          const [vector] = args;
          const isVector = args.length === 1 && vector instanceof p5.Vector;
          const [x, y, z] = isVector ? [vector.x, vector.y, vector.z] : args;
          return ['point', {
            points: [[x, y, is3D ? z || 0 : 0]],
            closed: false,
            reach: POINT_RADIUS
          }];
        }
        case 'quad':
          return ['quadrilateral', {
            points: is3D && args.length >= 12
              ? [0, 3, 6, 9].map(i => [args[i], args[i + 1], args[i + 2]])
              : [0, 2, 4, 6].map(i => [args[i], args[i + 1]]),
            closed: true
          }];
        case 'line':
          return ['line', {
            points: is3D && args.length >= 6
              ? [[args[0], args[1], args[2]], [args[3], args[4], args[5]]]
              : [[args[0], args[1]], [args[2], args[3]]],
            closed: false,
            reach: Math.max(strokeWeight / 2, LINE_REACH)
          }];
        case 'triangle':
          return ['triangle', {
            points: [0, 2, 4].map(i => [args[i], args[i + 1]]),
            closed: true
          }];
      }
    }

    _addText(str, bounds) {
      const label = String(str).replace(/\s+/g, ' ').trim();
      if (!label) {
        this._pendingLabel = null;
        return;
      }
      this._addItem(_createItem(
        'text', label, bounds ? this._place(_boxOutline(bounds)) : null
      ));
    }

    _addGeometry(geometry) {
      this._frame();
      const text = geometry?._a11yLabel;
      if (!text && !this._keepsUnnamed()) {
        return;
      }
      let outline = null;
      try {
        const { min, max } = geometry.calculateBoundingBox();
        outline = this._placeBox(
          _cubePoints(min.x, min.y, min.z, max.x, max.y, max.z)
        );
      } catch {
      }
      this._addItem(
        _createItem(text ? 'text' : 'model', text || 'model', outline)
      );
    }

    _addExtent(name, args) {
      const group = this._groups.at(-1);
      const outline = group && this._placeExtent(name, args);

      if (outline) {
        group.children.push(_createItem('extent', name, outline));
      }
    }

    _placeExtent(name, args) {
      const renderer = this._pInst._renderer;
      const { imageMode, strokeColor, fillColor } = renderer.states;
      if (name === 'image') {
        let [img, x, y, w, h] = args;
        w ||= img.width || img.elt?.videoWidth || img.elt?.width;
        h ||= img.height || img.elt?.videoHeight || img.elt?.height;
        const box = canvas.modeAdjust(x, y, w, h, imageMode);
        return this._place(_boxOutline(box));
      }
      if (name in HALF_SIZES) {
        const [x, y, z] = HALF_SIZES[name](...args);
        return this._placeBox(_cubePoints(-x, -y, -z, x, y, z));
      }
      const drawn = strokeColor || fillColor;
      if (name === 'endShape' || (name === 'bezier' && drawn)) {
        return this._placeBox(_shapeVertices(renderer.currentShape));
      }
      return null;
    }

    _place(outline) {
      const points = this._project(outline.points, outline.closed);
      return { ...outline, points };
    }

    _placeBox(points) {
      const placed = this._place({ points, closed: true });
      return placed.points.length
        ? _boxOutline(_boundsOfPoints(placed.points))
        : placed;
    }

    _project(points, closed) {
      const m = this._pInst._renderer.getWorldToScreenMatrix();
      const clip = points.map(([x, y, z = 0]) => m.multiplyVec4(x, y, z, 1));
      const cut = [];
      const count = clip.length;
      for (let i = 0; i < count; i++) {
        const a = clip[i];
        const b = clip[(i + 1) % count];
        const aShows = a[3] >= NEAR;
        if (aShows) {
          cut.push(a);
        }
        const joined = closed || i < count - 1;
        if (joined && aShows !== (b[3] >= NEAR)) {
          const t = (NEAR - a[3]) / (b[3] - a[3]);
          cut.push(a.map((value, k) => value + t * (b[k] - value)));
        }
      }
      const placed = cut.map(p => [p[0] / p[3], p[1] / p[3]]);
      return placed.flat().every(isFinite) ? placed : [];
    }

    _update() {
      if (!this._enabled) return;

      _measureItems(this._items);

      const visible = _listedItems(this._items, this._pInst);
      this._itemsByKey = _indexItems(_limitItems(visible));

      this._sealed = true;
      this._groups.length = 0;
      this._pendingLabel = null;

      this._createDOM();
      this._render();
    }

    _createDOM() {
      if (this._list || !this._pInst.canvas) return;

      const signal = this._pInst._removeSignal;

      const list = document.createElement('div');
      list.setAttribute('role', 'list');
      list.style.cssText = LIST_STYLE;
      this._pInst.canvas.after(list);
      this._list = list;
      this._ring = document.createElement('div');
      this._ring.setAttribute('aria-hidden', 'true');
      this._ring.style.cssText = RING_STYLE;

      for (const politeness of ['polite', 'assertive']) {
        const region = document.createElement('div');
        region.setAttribute('aria-live', politeness);
        region.setAttribute('aria-atomic', 'true');
        region.style.cssText = LIVE_REGION_STYLE;
        document.body.appendChild(region);
        this._liveRegions[politeness] = region;
      }

      list.addEventListener('focusin', e => {
        if (!this._keepingFocus && e.target.matches(':focus-visible')) {
          this._showRing();
        }
      }, { signal });
      list.addEventListener('focusout', e => {
        this._ring.remove();
        this._keyDown = false;
        if (e.target === list) {
          list.removeAttribute('tabindex');
        }
      }, { signal });
      list.addEventListener('keydown', e => this._onKeyDown(e), { signal });
      list.addEventListener('keyup', e => this._onKeyUp(e), { signal });
      window.addEventListener('scroll', () => this._placeList(), {
        capture: true,
        signal
      });
      window.addEventListener('resize', () => {
        this._textBoxes.clear();
        this._render();
      }, { signal });
      this._observer = new ResizeObserver(() => this._render());
      this._watchCanvas();
    }

    _watchCanvas() {
      const element = this._pInst.canvas;
      if (this._canvas === element) {
        return;
      }
      this._canvas = element;
      element.addEventListener('click', this._onCanvasClick, {
        signal: this._pInst._removeSignal
      });
      this._observer.disconnect();
      for (const target of [element, element.parentElement, document.body]) {
        if (target) this._observer.observe(target);
      }
    }

    _removeDOM() {
      this._enabled = false;
      this._list?.remove();
      for (const region of Object.values(this._liveRegions)) {
        region.remove();
      }
      this._observer?.disconnect();
    }

    _render() {
      const list = this._list;
      if (!list) {
        return;
      }
      const root = list.getRootNode();
      const active = root.activeElement;
      const focused = list.contains(active) ? active : null;
      const hadRing = this._ring.parentNode === list;

      if (list.previousElementSibling !== this._pInst.canvas) {
        this._pInst.canvas.after(list);
      }
      this._watchCanvas();
      _setAttribute(
        list, 'aria-label',
        this._pInst.descriptions?.fallback?.textContent || 'Canvas'
      );
      const { sx, sy } = this._placeList();

      for (const [key, element] of this._elements) {
        if (!this._itemsByKey.has(key)) {
          element.remove();
          this._elements.delete(key);
        }
      }

      const holder = focused?.closest('[data-key]');
      const { width, height } = this._pInst;
      const texts = [];
      let previous = null;
      for (const item of this._itemsByKey.values()) {
        let element = this._elements.get(item.key);
        if (!element) {
          element = document.createElement('div');
          element.setAttribute('role', 'listitem');
          element.dataset.key = item.key;
          element.style.cssText = ITEM_STYLE;
          this._elements.set(item.key, element);
        }
        const content = _fillElement(element, item, this._onClick);
        const box = _placeElement(
          element,
          _trimBox(item.bounds || { x: 0, y: 0, w: 0, h: 0 }, width, height),
          sx, sy
        );
        if (content.tagName === 'SPAN') {
          texts.push({ span: content, box, text: content.textContent });
        }
        const expected = previous ? previous.nextSibling : list.firstChild;
        if (element !== expected && element !== holder) {
          list.insertBefore(element, expected);
        }
        previous = element;
      }
      _stretchText(texts, list, this._textBoxes);
      if (focused && root.activeElement !== focused) {
        this._keepFocus(focused);
      }
      if (hadRing) {
        this._showRing();
      }
    }

    _keepFocus(element) {
      this._keepingFocus = true;
      element.focus({ preventScroll: true });
      if (this._list.getRootNode().activeElement !== element) {
        this._focusList();
      }
      this._keepingFocus = false;
    }

    _placeList() {
      const list = this._list;
      const element = this._pInst.canvas;
      const style = getComputedStyle(element);
      const rect = element.getClientRects()[0];
      list.style.display = rect ? '' : 'none';
      if (!rect) {
        return this._position;
      }
      list.style.position = style.position === 'fixed' ? 'fixed' : 'absolute';
      list.style.zIndex = style.zIndex === 'auto' ? '' : style.zIndex;

      const { offsetWidth, offsetHeight } = element;
      const kx = _pageScale(rect.width, offsetWidth);
      const ky = _pageScale(rect.height, offsetHeight);
      const padLeft = parseFloat(style.paddingLeft);
      const padTop = parseFloat(style.paddingTop);
      const padRight = parseFloat(style.paddingRight);
      const padBottom = parseFloat(style.paddingBottom);
      const borders = offsetWidth - element.clientWidth;
      const bordersY = offsetHeight - element.clientHeight;
      const w = Math.max(rect.width / kx - borders - padLeft - padRight, 0);
      const h = Math.max(rect.height / ky - bordersY - padTop - padBottom, 0);
      list.style.width = `${w}px`;
      list.style.height = `${h}px`;
      const over = list.getBoundingClientRect();
      const dx =
        (rect.left + (element.clientLeft + padLeft) * kx - over.left) / kx;
      const dy = (rect.top + (element.clientTop + padTop) * ky - over.top) / ky;
      if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
        this._left += dx;
        this._top += dy;
        list.style.left = `${this._left}px`;
        list.style.top = `${this._top}px`;
      }
      this._position = {
        sx: this._pInst.width ? w / this._pInst.width : 1,
        sy: this._pInst.height ? h / this._pInst.height : 1,
        padLeft,
        padTop
      };
      return this._position;
    }

    _press(element) {
      const key = element.closest('[data-key]')?.dataset.key;
      const item = this._itemsByKey.get(key);
      item?.activate?.call(this._pInst, item);
    }

    _onClick = event => {
      if (!this._keyDown) this._press(event.target);
    };

    _onCanvasClick = event => {
      if (event.target !== this._pInst.canvas) {
        return;
      }
      const { sx, sy, padLeft, padTop } = this._placeList();
      const x = (event.offsetX - padLeft) / sx;
      const y = (event.offsetY - padTop) / sy;
      const item = [...this._itemsByKey.values()].findLast(
        each => each.activate && _isOnItem(each, x, y)
      );
      item?.activate.call(this._pInst, item);
    };

    _onKeyDown(event) {
      const list = this._list;
      if (
        event.target === list ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
      ) {
        return;
      }
      const step = ARROW_STEPS[event.key];
      if (event.key === 'Escape') {
        this._focusList();
      } else if (step) {
        const stops = [...list.querySelectorAll('button, [tabindex]')];
        stops[stops.indexOf(event.target) + step]?.focus();
        event.preventDefault();
      }
      this._showRing();
      if (
        event.target.tagName === 'BUTTON' &&
        (event.key === 'Enter' || event.key === ' ')
      ) {
        event.preventDefault();
        this._keyDown = true;
        if (!event.repeat) {
          this._press(event.target);
        }
      }
    }

    _onKeyUp(event) {
      if (this._keyDown && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        this._keyDown = false;
      }
    }

    _focusList() {
      const list = this._list;
      list.setAttribute('tabindex', '-1');
      list.focus({ preventScroll: true });
    }

    _showRing() {
      if (this._ring.parentNode !== this._list) {
        this._list.appendChild(this._ring);
      }
      this._placeRing();
    }

    _placeRing() {
      const list = this._list;
      const ring = this._ring;
      const focused = list.getRootNode().activeElement;
      const width = parseFloat(list.style.width);
      const height = parseFloat(list.style.height);
      const box = focused === list
        ? { x: 0, y: 0, w: width, h: height }
        : list.contains(focused) && focused.closest('[data-key]')?._box;
      if (!box) {
        ring.remove();
        return;
      }
      _setBox(ring, _trimBox(_growBox(box, RING_REACH), width, height));
    }
  }

  /**
   * Tools that make a sketch work with screen readers and keyboards.
   * Its methods are `enable()`, `label()`, `begin()`, `end()` and `announce()`.
   *
   * @class p5.Aria
   * @param {p5} pInst  pointer to p5 instance.
   *
   * @example
   * function setup() {
   *   createCanvas(200, 120);
   *   aria.enable({autoLabel: true});
   *
   *   background('skyblue');
   *   noStroke();
   *
   *   // Name the circle, so it is read as "sun".
   *   aria.label('sun');
   *   fill('yellow');
   *   circle(50, 60, 60);
   *
   *   fill('black');
   *   textSize(16);
   *   text('Sunny, 31°C', 100, 65);
   *
   *   circle(20, 20, 60);
   *   describe('A yellow sun next to the text "Sunny, 31°C" on a blue sky.');
   * }
   */
  p5.Aria = Aria;

  Object.defineProperty(fn, 'aria', {
    configurable: true,
    enumerable: true,
    get() {
      if (!Object.hasOwn(this, '_aria')) {
        this._aria = new Aria(this);
      }
      return this._aria;
    }
  });

  function _createItem(role, label, outline = null) {
    return {
      key: null,
      role,
      label,
      outline,
      bounds: null,
      children: [],
      activate: null,
      authorKey: null,
      tabIndex: null
    };
  }

  function _isGiven(value) {
    return value !== undefined && value !== null && value !== '';
  }

  function _applyLabel(item, { label, key, activate, tabIndex }) {
    if (_isGiven(label)) {
      item.label = String(label);
    }
    if (_isGiven(key)) {
      item.authorKey = String(key);
    }
    if (Number.isInteger(tabIndex)) {
      item.tabIndex = tabIndex;
    }
    if (typeof activate === 'function') {
      item.activate = activate;
      item.role = 'button';
    }
  }

  function _ellipseShape(box) {
    return [
      box.w === box.h ? 'circle' : 'ellipse',
      { points: _arcPoints(box, 0, Math.PI * 2), closed: true }
    ];
  }

  function _isInteractive(item) {
    return item.activate || item.tabIndex !== null;
  }

  function _listedItems(items, size, inner = false, listed = []) {
    for (const item of items) {
      if ((!inner || _isInteractive(item)) && _isOnCanvas(item, size)) {
        listed.push(item);
      }
      _listedItems(item.children, size, true, listed);
    }
    return listed;
  }

  function _isOnCanvas(item, { width, height }) {
    const box = item.bounds;
    if (!box) return !item.outline;

    return (
      box.x < width &&
      box.y < height &&
      box.x + Math.max(box.w, MIN_BOX) > 0 &&
      box.y + Math.max(box.h, MIN_BOX) > 0
    );
  }

  function _indexItems(items) {
    const counts = new Map();
    const byKey = new Map();

    for (const item of items) {
      let key;
      if (item.authorKey !== null) {
        key = `@${item.authorKey}`;
      } else {
        const count = (counts.get(item.role) || 0) + 1;
        counts.set(item.role, count);
        key = `${item.role}|${count}`;
      }

      let unique = key;
      for (let n = 2; byKey.has(unique); n++) {
        unique = `${key}#${n}`;
      }

      item.key = unique;
      byKey.set(unique, item);
    }

    return byKey;
  }

  function _limitItems(items) {
    let room = MAX_ITEMS - items.filter(_isInteractive).length;
    const kept = items.filter(item => _isInteractive(item) || room-- > 0);
    const rest = items.length - kept.length;
    return rest > 0
      ? [...kept, _createItem('summary', `${rest} more items`)]
      : kept;
  }

  function _arcPoints({ x, y, w, h }, start, stop) {
    const angles = [start];
    for (let k = Math.floor(start / ARC_STEP) + 1; k * ARC_STEP < stop; k++) {
      angles.push(k * ARC_STEP);
    }
    if (stop - start < Math.PI * 2 - 1e-9) {
      angles.push(stop);
    }
    return angles.map(angle => [
      x + w / 2 + (w / 2) * Math.cos(angle),
      y + h / 2 + (h / 2) * Math.sin(angle)
    ]);
  }

  function _boxOutline({ x, y, w, h }) {
    return {
      points: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]],
      closed: true
    };
  }

  function _cubePoints(x1, y1, z1, x2, y2, z2) {
    return [
      [x1, y1, z1], [x2, y1, z1], [x2, y2, z1], [x1, y2, z1],
      [x1, y2, z2], [x2, y2, z2], [x2, y1, z2], [x1, y1, z2]
    ];
  }

  function _shapeVertices(shape) {
    return shape.contours.flatMap(contour =>
      contour.primitives.flatMap(primitive =>
        primitive.vertices.map(({ position }) =>
          [position.x, position.y, position.z]
        )
      )
    );
  }

  function _boundsOfPoints(points) {
    const xs = points.map(p => p[0]);
    const ys = points.map(p => p[1]);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }

  function _unionBounds(a, b) {
    return _boundsOfPoints([
      [Math.min(a.x, b.x), Math.min(a.y, b.y)],
      [Math.max(a.x + a.w, b.x + b.w), Math.max(a.y + a.h, b.y + b.h)]
    ]);
  }

  function _growBox(box, by) {
    return {
      x: box.x - by,
      y: box.y - by,
      w: box.w + by * 2,
      h: box.h + by * 2
    };
  }

  function _trimBox(box, width, height) {
    const x = Math.max(box.x, 0);
    const y = Math.max(box.y, 0);
    return {
      x,
      y,
      w: Math.max(Math.min(box.x + box.w, width) - x, 0),
      h: Math.max(Math.min(box.y + box.h, height) - y, 0)
    };
  }

  function _outlineBounds({ points, reach }) {
    if (points.length === 0) {
      return null;
    }
    const box = _boundsOfPoints(points);
    return points.length === 1 ? _growBox(box, reach) : box;
  }

  function _measureItems(items) {
    for (const item of items) {
      if (item.outline) {
        item.bounds = _outlineBounds(item.outline);
        continue;
      }
      _measureItems(item.children);
      let box = null;
      for (const child of item.children) {
        if (child.bounds) {
          box = box ? _unionBounds(box, child.bounds) : child.bounds;
        }
      }
      if (box) {
        item.bounds = _growBox(box, GROUP_PADDING);
      }
    }
  }

  function _isInPolygon(points, x, y) {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [xi, yi] = points[i];
      const [xj, yj] = points[j];
      if (
        yi > y !== yj > y &&
        x < ((xj - xi) * (y - yi)) / (yj - yi) + xi
      ) {
        inside = !inside;
      }
    }
    return inside;
  }

  function _distanceToLine(x, y, [x1, y1], [x2, y2]) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const length = dx * dx + dy * dy;
    const t = length
      ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / length))
      : 0;
    return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
  }

  function _isOnItem(item, x, y) {
    if (!item.outline) {
      const box = item.bounds;
      return box &&
        x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;
    }
    const { points, closed } = item.outline;
    const reach = item.outline.reach || EDGE_REACH;
    const count = closed ? points.length : Math.max(points.length - 1, 1);
    return (closed && _isInPolygon(points, x, y)) ||
      points.slice(0, count).some((point, i) =>
        _distanceToLine(x, y, point, points[(i + 1) % points.length]) <= reach
      );
  }

  function _setAttribute(element, name, value) {
    if (element.getAttribute(name) === value) {
      return;
    }
    if (value === null) {
      element.removeAttribute(name);
    } else {
      element.setAttribute(name, value);
    }
  }

  function _setBox(element, { x, y, w, h }) {
    element.style.left = `${x}px`;
    element.style.top = `${y}px`;
    element.style.width = `${w}px`;
    element.style.height = `${h}px`;
  }

  function _pageScale(onScreen, onPage) {
    const scale = onPage ? onScreen / onPage : 1;
    return scale > 0 && Math.abs(scale - 1) > 0.02 ? scale : 1;
  }

  function _fillElement(element, item, onClick) {
    let tag = 'SPAN';
    if (item.activate) {
      tag = 'BUTTON';
    } else if (item.role === 'group') {
      tag = 'DIV';
    }
    let content = element.firstElementChild;
    if (content?.tagName !== tag) {
      content = document.createElement(tag);
      if (tag === 'BUTTON') {
        content.type = 'button';
        content.addEventListener('click', onClick);
        content.style.cssText = BUTTON_STYLE;
      } else if (tag === 'DIV') {
        content.setAttribute('role', 'img');
        content.setAttribute('aria-roledescription', 'group');
        content.style.cssText = GROUP_STYLE;
      } else {
        content.style.cssText = TEXT_STYLE;
      }
      element.replaceChildren(content);
    }
    _setAttribute(
      content, 'tabindex',
      item.tabIndex === null ? null : String(item.tabIndex)
    );
    const name = String(item.label);
    if (tag === 'DIV') {
      _setAttribute(content, 'aria-label', name);
    } else if (!content.firstChild) {
      content.textContent = name;
    } else if (content.firstChild.data !== name) {
      content.firstChild.data = name;
    }
    return content;
  }

  function _placeElement(element, bounds, sx, sy) {
    const box = {
      x: bounds.x * sx,
      y: bounds.y * sy,
      w: Math.max(bounds.w * sx, MIN_BOX),
      h: Math.max(bounds.h * sy, MIN_BOX)
    };
    const previous = element._box;
    if (
      !previous || previous.x !== box.x || previous.y !== box.y ||
      previous.w !== box.w || previous.h !== box.h
    ) {
      _setBox(element, box);
      element._box = box;
    }
    return box;
  }

  function _stretchText(texts, list, textBoxes) {
    const unmeasured = texts.filter(
      ({ text }) => text && !textBoxes.has(text)
    );
    for (const { span } of unmeasured) {
      span.style.transform = '';
      span._stretch = '';
    }
    let kx = 1;
    let ky = 1;
    if (unmeasured.length) {
      const shown = list.getBoundingClientRect();
      kx = 1 / _pageScale(shown.width, list.offsetWidth);
      ky = 1 / _pageScale(shown.height, list.offsetHeight);
    }
    for (const { span, text } of unmeasured) {
      const textBox = _measureText(span, kx, ky);
      if (textBox.w > 0 && textBox.h > 0) {
        if (textBoxes.size >= CACHE_LIMIT) {
          textBoxes.clear();
        }
        textBoxes.set(text, textBox);
      }
    }
    for (const { span, box, text } of texts) {
      const textBox = textBoxes.get(text);
      let stretch = '';
      if (textBox) {
        const sx = box.w / textBox.w;
        const sy = box.h / textBox.h;
        stretch =
          `translate(${-textBox.x * sx}px,${-textBox.y * sy}px) ` +
          `scale(${sx},${sy})`;
      }
      if (span._stretch !== stretch) {
        span.style.transform = stretch;
        span._stretch = stretch;
      }
    }
  }

  function _measureText(span, kx, ky) {
    const range = document.createRange();
    range.selectNodeContents(span);
    const text = range.getBoundingClientRect();
    const line = span.getBoundingClientRect();
    return {
      x: (text.left - line.left) * kx,
      y: (text.top - line.top) * ky,
      w: text.width * kx,
      h: text.height * ky
    };
  }

  function _textBox(renderer, str, x, y, width, height) {
    const context = renderer.textDrawingContext();
    const baseline = context.textBaseline;
    const box = renderer._handleRectMode(x, y, width, height);
    let lines = renderer._processLines(str, box.width, box.height);
    lines = renderer._positionLines(box.x, box.y, box.width, box.height, lines);
    const boxes = lines
      .filter(line => line.text.trim())
      .map(line => renderer._textBoundsSingle(line.text, line.x, line.y));
    context.textBaseline = baseline;
    return boxes.length ? renderer._aggregateBounds(boxes) : null;
  }

  p5.registerDecorator('p5.Renderer.prototype.text', function (target) {
    return function (str, x, y, width, height) {
      const pInst = this._pInst;
      if (pInst._aria?._enabled) {
        let bounds = null;
        try {
          bounds = this.isP3D
            ? this.textBounds(str, x, y, width, height)
            : _textBox(this, str, x, y, width, height);
        } catch {
        }
        pInst._aria._addText(str, bounds);
      }
      return target.call(this, str, x, y, width, height);
    };
  });

  p5.registerDecorator('p5.prototype.model', function (target) {
    return function (...args) {
      if (this._aria?._enabled) {
        this._aria._addGeometry(args[0]);
      }
      return target.apply(this, args);
    };
  });

  p5.registerDecorator('p5.Font.prototype.textToModel', function (target) {
    return function (str, ...rest) {
      const geometry = target.call(this, str, ...rest);
      geometry._a11yLabel = String(str);
      return geometry;
    };
  });

  p5.registerDecorator(
    [
      'rect', 'square', 'ellipse', 'circle', 'arc', 'line', 'point',
      'triangle', 'quad'
    ].map(name => `p5.prototype.${name}`),
    function (target, { name }) {
      return function (...args) {
        const result = target.apply(this, args);
        if (this._aria?._enabled) {
          this._aria._addShape(name, args);
        }
        return result;
      };
    }
  );

  p5.registerDecorator(
    [
      'image', 'endShape', 'bezier', 'spline', 'shape', ...SOLIDS
    ].map(name => `p5.prototype.${name}`),
    function (target, { name }) {
      return function (...args) {
        const aria = this._aria;
        if (!aria?._enabled) {
          return target.apply(this, args);
        }
        aria._frame();
        aria._pendingLabel = null;
        const result = target.apply(this, args);
        aria._addExtent(name, args);
        return result;
      };
    }
  );

  p5.registerDecorator('p5.prototype.instances', function (target) {
    return function (...args) {
      const drawing = target.apply(this, args);
      const aria = this._aria;
      if (!aria?._enabled) {
        return drawing;
      }
      for (const name of [...SOLIDS, 'model']) {
        const draw = drawing[name];
        drawing[name] = (...rest) => {
          aria._frame();
          aria._pendingLabel = null;
          return draw(...rest);
        };
      }
      return drawing;
    };
  });

  p5.registerDecorator(
    ['p5.prototype.background', 'p5.prototype.clear'],
    function (target) {
      return function (...args) {
        if (this._aria?._enabled) {
          this._aria._frame(true);
        }
        return target.apply(this, args);
      };
    }
  );

  lifecycles.postsetup = lifecycles.postdraw = function () {
    this._aria?._update();
  };
  lifecycles.remove = function () {
    this._aria?._removeDOM();
  };

  /**
   * The sketch's `p5.Aria` object.
   * It has tools for screen readers and keyboards.
   *
   * @property {p5.Aria} aria
   * @for p5
   * @readOnly
   *
   * @example
   * function setup() {
   *   createCanvas(200, 200);
   *   aria.enable();
   * }
   *
   * function draw() {
   *   background('skyblue');
   *
   *   aria.label('sun');
   *   fill('yellow');
   *   circle(150, 50, 50);
   *
   *   aria.label('grass');
   *   fill('green');
   *   rect(0, 150, 200, 50);
   * }
   */
}

export default canvasNavigation;

if (typeof p5 !== 'undefined') {
  p5.registerAddon(canvasNavigation);
}
