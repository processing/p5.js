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
  const POLITENESS = ['polite', 'assertive'];
  const SOLIDS = [
    'plane', 'box', 'sphere', 'cylinder', 'cone', 'ellipsoid', 'torus'
  ];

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
      this._autoLabel = false;
      this._items = [];
      this._groups = [];
      this._pendingLabel = null;
      this._sealed = true;
      this._updateQueued = false;
      this._itemsByKey = new Map();
      this._left = 0;
      this._top = 0;
      this._position = { sx: 1, sy: 1, padLeft: 0, padTop: 0 };
      this._canvasClickListener = null;
      this._clickListener = null;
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
      if (this._liveRegions[kind]) {
        _writeRegion(this._liveRegions[kind], String(text));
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
        if (wiped) {
          this._items = [];
          this._groups = [];
        }
      } else if (this._sealed) {
        this._items = [];
        this._groups = [];
        this._sealed = false;
      }
    }

    _queueUpdate() {
      if (this._updateQueued) {
        return;
      }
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
      const group = this._groups.at(-1);
      if (group) {
        group.children.push(item);
        return;
      }
      this._items.push(item);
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
        const item = _createItem('shape', null, {
          outline: this._place(outline)
        });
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
          const box = canvas.modeAdjust(x, y, w, h, rectMode);
          if (rectMode === constants.CORNER) {
            box.w = w;
            box.h = h;
          }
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
          if (is3D && args.length < 8) {
            return null;
          }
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
        default:
          return null;
      }
    }

    _addText(str, bounds) {
      const label = String(str).replace(/\s+/g, ' ').trim();
      if (!label) {
        this._pendingLabel = null;
        return;
      }
      this._addItem(_createItem('text', label, {
        outline: this._place(_boxOutline(bounds))
      }));
    }

    _addGeometry(geometry) {
      this._frame();
      const text = geometry && geometry._a11yLabel;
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
        _createItem(text ? 'text' : 'model', text || 'model', { outline })
      );
    }

    _addExtent(name, args) {
      const group = this._groups.at(-1);
      if (!group) {
        return;
      }
      let outline = null;
      try {
        outline = this._placeExtent(name, args);
      } catch {
      }
      if (outline) {
        group.children.push(_createItem('extent', name, { outline }));
      }
    }

    _placeExtent(name, args) {
      const n = i => Number(args[i]);
      const or = (i, fallback) =>
        args[i] === undefined ? fallback : Number(args[i]);
      switch (name) {
        case 'image': {
          const img = args[0];
          if (!img) {
            return null;
          }
          const elt = img.elt || {};
          const w = args[3] || img.width || elt.videoWidth || elt.width;
          const h = args[4] || img.height || elt.videoHeight || elt.height;
          const v = canvas.modeAdjust(
            args[1], args[2], w, h, this._pInst._renderer.states.imageMode
          );
          return this._place(_boxOutline(v));
        }
        case 'endShape': {
          const points = _shapeVertices(this._pInst._renderer._currentShape);
          return points.length ? this._placeBox(points) : null;
        }
        case 'bezier':
        case 'spline': {
          const size = args.length >= 12 ? 3 : 2;
          const points = [0, 1, 2, 3].map(i => [
            n(i * size), n(i * size + 1), size === 3 ? n(i * size + 2) : 0
          ]);
          return this._placeBox(points);
        }
        case 'plane': {
          const w = or(0, 50) / 2;
          const h = or(1, w * 2) / 2;
          return this._placeBox(_cubePoints(-w, -h, 0, w, h, 0));
        }
        case 'box': {
          const w = or(0, 50) / 2;
          const h = or(1, w * 2) / 2;
          const d = or(2, h * 2) / 2;
          return this._placeBox(_cubePoints(-w, -h, -d, w, h, d));
        }
        case 'sphere': {
          const r = or(0, 50);
          return this._placeBox(_cubePoints(-r, -r, -r, r, r, r));
        }
        case 'cylinder':
        case 'cone': {
          const r = or(0, 50);
          const h = or(1, r) / 2;
          return this._placeBox(_cubePoints(-r, -h, -r, r, h, r));
        }
        case 'ellipsoid': {
          const rx = or(0, 50);
          const ry = or(1, rx);
          const rz = or(2, rx);
          return this._placeBox(_cubePoints(-rx, -ry, -rz, rx, ry, rz));
        }
        case 'torus': {
          const r = or(0, 50);
          const tube = or(1, 10);
          const reach = r + tube;
          return this._placeBox(
            _cubePoints(-reach, -reach, -tube, reach, reach, tube)
          );
        }
        default:
          return null;
      }
    }

    _place(outline, boxed = false) {
      if (!outline) {
        return null;
      }
      const m = this._transform();
      if (m) {
        const points = outline.points.map(([x, y]) => [
          m[0] * x + m[2] * y + m[4],
          m[1] * x + m[3] * y + m[5]
        ]);
        return { ...outline, points };
      }
      const points = this._project(outline.points, outline.closed);
      if (!points) {
        return null;
      }
      return boxed && points.length
        ? _boxOutline(_boundsOfPoints(points))
        : { ...outline, points };
    }

    _placeBox(points) {
      return this._place({ points, closed: true }, true);
    }

    _project(points, closed) {
      let clip;
      try {
        const m = this._pInst._renderer.getWorldToScreenMatrix();
        clip = points.map(([x, y, z = 0]) => m.multiplyVec4(x, y, z, 1));
      } catch {
        return null;
      }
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
      if (placed.some(p => !isFinite(p[0]) || !isFinite(p[1]))) {
        return null;
      }
      return placed;
    }

    _transform() {
      const renderer = this._pInst._renderer;
      const context = renderer && renderer.drawingContext;
      if (!context || typeof context.getTransform !== 'function') {
        return null;
      }
      let m;
      try {
        m = context.getTransform();
      } catch {
        return null;
      }
      const density = renderer._pixelDensity || 1;
      return [m.a, m.b, m.c, m.d, m.e, m.f].map(n => n / density);
    }

    _update() {
      if (!this._enabled) {
        return;
      }
      _measureItems(this._items);
      const tree = _limitItems(
        _listedItems(this._items).filter(item =>
          _isOnCanvas(item, this._pInst.width, this._pInst.height)
        )
      );
      _assignKeys(tree);

      this._itemsByKey = new Map(tree.map(item => [item.key, item]));
      this._sealed = true;
      this._groups = [];
      this._pendingLabel = null;

      this._createDOM();
      this._render();
    }

    _createDOM() {
      if (!this._pInst.canvas || this._list) {
        return;
      }
      const signal = this._pInst._removeSignal;

      const list = document.createElement('div');
      list.setAttribute('role', 'list');
      list.style.cssText = LIST_STYLE;
      this._pInst.canvas.after(list);
      this._list = list;
      this._left = 0;
      this._top = 0;

      for (const politeness of POLITENESS) {
        const region = document.createElement('div');
        region.setAttribute('aria-live', politeness);
        region.setAttribute('aria-atomic', 'true');
        region.style.cssText =
          'position:absolute;width:1px;height:1px;overflow:hidden;' +
          'clip:rect(0 0 0 0);white-space:nowrap';
        document.body.appendChild(region);
        this._liveRegions[politeness] = region;
      }

      this._clickListener = e => this._onClick(e);
      this._canvasClickListener = e => this._onCanvasClick(e);
      list.addEventListener('focusin', e => {
        if (!this._keepingFocus && e.target.matches(':focus-visible')) {
          this._showRing();
        }
      }, { signal });
      list.addEventListener('focusout', e => {
        this._ring?.remove();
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
      if (typeof ResizeObserver === 'function') {
        this._observer = new ResizeObserver(() => this._render());
      }
      this._watchCanvas();
    }

    _watchCanvas() {
      const element = this._pInst.canvas;
      if (this._canvas === element) {
        return;
      }
      if (this._canvas) {
        this._canvas.removeEventListener('click', this._canvasClickListener);
      }
      this._canvas = element;
      element.addEventListener('click', this._canvasClickListener);
      if (this._observer) {
        this._observer.disconnect();
        for (const target of new Set([
          element, element.parentElement, document.body
        ])) {
          if (target) {
            this._observer.observe(target);
          }
        }
      }
    }

    _removeDOM() {
      this._enabled = false;
      if (this._list) {
        this._list.remove();
      }
      for (const region of Object.values(this._liveRegions)) {
        region.remove();
      }
      if (this._observer) {
        this._observer.disconnect();
      }
      if (this._canvas) {
        this._canvas.removeEventListener('click', this._canvasClickListener);
      }
    }

    _render() {
      const list = this._list;
      if (!list || !this._pInst.canvas) {
        return;
      }
      const root = list.getRootNode();
      const active = root.activeElement;
      const focused = list.contains(active) ? active : null;
      const hadRing = Boolean(this._ring && this._ring.parentNode === list);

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

      const holder = focused && focused.closest('[data-key]');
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
        const content = _fillElement(element, item, this._clickListener);
        const box = _placeElement(
          element,
          _trimBox(item.bounds, this._pInst.width, this._pInst.height),
          sx, sy
        );
        if (content.tagName === 'SPAN') {
          texts.push({ span: content, box, text: content.textContent });
        }
        let expected = previous ? previous.nextSibling : list.firstChild;
        if (element !== expected) {
          if (element === holder && element.parentNode === list) {
            while (expected && expected !== element) {
              const next = expected.nextSibling;
              list.appendChild(expected);
              expected = next;
            }
          } else {
            list.insertBefore(element, expected);
          }
        }
        previous = element;
      }
      if (hadRing && list.lastChild !== this._ring) {
        list.appendChild(this._ring);
      }
      _stretchText(texts, list, this._textBoxes);
      if (focused && root.activeElement !== focused) {
        this._keepFocus(focused, hadRing);
      }
      this._placeRing();
    }

    _keepFocus(element, hadRing) {
      const list = this._list;
      this._keepingFocus = true;
      try {
        if (list.contains(element)) {
          element.focus({ preventScroll: true });
        }
        if (list.getRootNode().activeElement !== element) {
          this._focusList();
        }
      } finally {
        this._keepingFocus = false;
      }
      if (hadRing) {
        this._showRing();
      }
    }

    _placeList() {
      const list = this._list;
      const element = this._pInst.canvas;
      if (!list || !element) {
        return this._position;
      }
      const style = getComputedStyle(element);
      const shown = element.getClientRects().length > 0;
      list.style.display = shown ? '' : 'none';
      if (!shown) {
        return this._position;
      }
      list.style.position = style.position === 'fixed' ? 'fixed' : 'absolute';
      list.style.zIndex = style.zIndex === 'auto' ? '' : style.zIndex;

      const rect = element.getBoundingClientRect();
      const { offsetWidth, offsetHeight } = element;
      const kx = _pageScale(rect.width, offsetWidth);
      const ky = _pageScale(rect.height, offsetHeight);
      const padLeft = parseFloat(style.paddingLeft) || 0;
      const padTop = parseFloat(style.paddingTop) || 0;
      const padRight = parseFloat(style.paddingRight) || 0;
      const padBottom = parseFloat(style.paddingBottom) || 0;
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
      const holder = element.closest('[data-key]');
      const item = holder && this._itemsByKey.get(holder.dataset.key);
      if (item && item.activate) {
        item.activate.call(this._pInst, item);
      }
    }

    _onClick(event) {
      if (!this._keyDown) {
        this._press(event.target);
      }
    }

    _onCanvasClick(event) {
      if (event.target !== this._pInst.canvas) {
        return;
      }
      const { sx, sy, padLeft, padTop } = this._placeList();
      if (!sx || !sy) {
        return;
      }
      const x = (event.offsetX - padLeft) / sx;
      const y = (event.offsetY - padTop) / sy;
      const item = [...this._itemsByKey.values()].reverse().find(
        each => each.activate && _isOnItem(each, x, y)
      );
      if (item) {
        item.activate.call(this._pInst, item);
      }
    }

    _onKeyDown(event) {
      const list = this._list;
      if (
        event.target === list ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
      ) {
        return;
      }
      this._showRing();
      const step = ARROW_STEPS[event.key];
      if (event.key === 'Escape') {
        this._focusList();
        this._showRing();
      } else if (step) {
        const stops = [...list.querySelectorAll('button, [tabindex]')];
        const next = stops[stops.indexOf(event.target) + step];
        if (next) {
          next.focus();
        }
        event.preventDefault();
        this._showRing();
      } else if (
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
      if (!this._keyDown || (event.key !== 'Enter' && event.key !== ' ')) {
        return;
      }
      event.preventDefault();
      setTimeout(() => {
        this._keyDown = false;
      }, 0);
    }

    _focusList() {
      const list = this._list;
      list.setAttribute('tabindex', '-1');
      list.focus({ preventScroll: true });
    }

    _showRing() {
      if (!this._list) {
        return;
      }
      if (!this._ring) {
        this._ring = document.createElement('div');
        this._ring.setAttribute('aria-hidden', 'true');
        this._ring.style.cssText = RING_STYLE;
      }
      if (this._ring.parentNode !== this._list) {
        this._list.appendChild(this._ring);
      }
      this._placeRing();
    }

    _placeRing() {
      const list = this._list;
      const ring = this._ring;
      if (!list || !ring || ring.parentNode !== list) {
        return;
      }
      const focused = list.getRootNode().activeElement;
      const width = parseFloat(list.style.width) || 0;
      const height = parseFloat(list.style.height) || 0;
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

  function _createItem(role, label, extra = {}) {
    return {
      key: null,
      role,
      label,
      outline: null,
      bounds: null,
      children: [],
      activate: null,
      authorKey: null,
      tabIndex: null,
      ...extra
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
    return Boolean(item.activate) || item.tabIndex !== null;
  }

  function _listedItems(items, inner = false, listed = []) {
    for (const item of items) {
      if (!inner || _isInteractive(item)) {
        listed.push(item);
      }
      _listedItems(item.children, true, listed);
    }
    return listed;
  }

  function _isOnCanvas(item, width, height) {
    if (item.outline && item.outline.points.length === 0) {
      return false;
    }
    const box = item.bounds;
    if (!box) {
      return true;
    }
    return (
      box.x < width &&
      box.y < height &&
      box.x + Math.max(box.w, MIN_BOX) > 0 &&
      box.y + Math.max(box.h, MIN_BOX) > 0
    );
  }

  function _assignKeys(items) {
    const counts = new Map();
    const used = new Set();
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
      for (let n = 2; used.has(unique); n++) {
        unique = `${key}#${n}`;
      }
      used.add(unique);
      item.key = unique;
    }
  }

  function _limitItems(items) {
    if (items.length <= MAX_ITEMS) {
      return items;
    }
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

  function _boxOutline(box) {
    if (!box) {
      return null;
    }
    const { x, y, w, h } = box;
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
    const points = [];
    for (const contour of shape.contours) {
      for (const primitive of contour.primitives) {
        for (const { position } of primitive.vertices) {
          if (position && isFinite(position.x) && isFinite(position.y)) {
            points.push([position.x, position.y, position.z || 0]);
          }
        }
      }
    }
    return points;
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
    if (!box) {
      return null;
    }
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
    const aroundPoint = points.length === 1 ? reach || 0 : 0;
    return _growBox(_boundsOfPoints(points), aroundPoint);
  }

  function _measureItems(items) {
    for (const item of items) {
      if (item.outline) {
        item.bounds = _outlineBounds(item.outline);
        continue;
      }
      if (!item.children.length) {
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
      return Boolean(box) &&
        x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;
    }
    const { points, closed } = item.outline;
    if (closed && points.length > 2 && _isInPolygon(points, x, y)) {
      return true;
    }
    const reach = Math.max(item.outline.reach || 0, EDGE_REACH);
    const last = closed ? points.length : points.length - 1;
    for (let i = 0; i < Math.max(last, 1); i++) {
      const next = points[(i + 1) % points.length];
      if (_distanceToLine(x, y, points[i], next) <= reach) {
        return true;
      }
    }
    return false;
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

  function _writeRegion(region, text) {
    region.textContent =
      region.textContent === text ? `${text} ` : text;
  }

  function _fillElement(element, item, onClick) {
    let tag = 'SPAN';
    if (item.activate) {
      tag = 'BUTTON';
    } else if (item.role === 'group') {
      tag = 'DIV';
    }
    let content = element.firstElementChild;
    if (!content || content.tagName !== tag) {
      element.textContent = '';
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
      element.appendChild(content);
    }
    _setAttribute(
      content, 'tabindex',
      item.tabIndex === null ? null : String(item.tabIndex)
    );
    const name = String(item.label);
    if (tag === 'DIV') {
      _setAttribute(content, 'aria-label', name);
      return content;
    }
    const text = content.firstChild;
    if (!text) {
      content.textContent = name;
    } else if (text.data !== name) {
      text.data = name;
    }
    return content;
  }

  function _placeElement(element, bounds, sx, sy) {
    const b = bounds || { x: 0, y: 0, w: 0, h: 0 };
    const box = {
      x: b.x * sx,
      y: b.y * sy,
      w: Math.max(b.w * sx, MIN_BOX),
      h: Math.max(b.h * sy, MIN_BOX)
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
    try {
      const box = renderer._handleRectMode(x, y, width, height);
      let lines = renderer._processLines(str, box.width, box.height);
      lines = renderer._positionLines(box.x, box.y, box.width, box.height, lines);
      const boxes = lines
        .filter(line => String(line.text).trim())
        .map(line => renderer._textBoundsSingle(line.text, line.x, line.y));
      return boxes.length ? renderer._aggregateBounds(boxes) : null;
    } finally {
      context.textBaseline = baseline;
    }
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
      if (geometry) {
        geometry._a11yLabel = String(str);
      }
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
      if (!aria?._enabled || !drawing) {
        return drawing;
      }
      for (const name of [...SOLIDS, 'model']) {
        const draw = drawing[name];
        if (typeof draw === 'function') {
          drawing[name] = (...rest) => {
            aria._frame();
            aria._pendingLabel = null;
            return draw(...rest);
          };
        }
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
