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
  const ARC_STEP = Math.PI / 12;
  const CACHE_LIMIT = 500;
  const HALF_SIZES = {
    plane: (width = 50, height = width) => [width / 2, height / 2, 0],
    box: (width = 50, height = width, depth = height) => [
      width / 2,
      height / 2,
      depth / 2
    ],
    sphere: (radius = 50) => [radius, radius, radius],
    cylinder: (radius = 50, height = radius) => [radius, height / 2, radius],
    cone: (radius = 50, height = radius) => [radius, height / 2, radius],
    ellipsoid: (radiusX = 50, radiusY = radiusX, radiusZ = radiusX) => [
      radiusX,
      radiusY,
      radiusZ
    ],
    torus: (radius = 50, tube = 10) => [radius + tube, radius + tube, tube]
  };
  const SOLIDS = Object.keys(HALF_SIZES);

  const LIST_STYLE = {
    position: 'absolute',
    margin: '0',
    padding: '0',
    border: '0',
    overflow: 'clip',
    pointerEvents: 'none',
    outline: 'none'
  };
  const ITEM_STYLE = {
    position: 'absolute',
    margin: '0',
    padding: '0',
    color: 'transparent',
    forcedColorAdjust: 'none'
  };
  const GROUP_STYLE = { width: '100%', height: '100%', outline: 'none' };
  const TEXT_STYLE = {
    display: 'block',
    width: 'max-content',
    font: '10px/1 sans-serif',
    transformOrigin: '0 0',
    userSelect: 'none',
    webkitUserSelect: 'none',
    outline: 'none'
  };
  const LIVE_REGION_STYLE = {
    position: 'absolute',
    width: '1px',
    height: '1px',
    overflow: 'hidden',
    clip: 'rect(0 0 0 0)',
    whiteSpace: 'nowrap'
  };
  const RING_STYLE = {
    position: 'absolute',
    boxSizing: 'border-box',
    border: '3px solid CanvasText',
    boxShadow: '0 0 0 2px Canvas,inset 0 0 0 2px Canvas'
  };
  const RING_REACH = 5;
  const ARROW_STEPS = {
    [constants.RIGHT_ARROW]: 1,
    [constants.DOWN_ARROW]: 1,
    [constants.LEFT_ARROW]: -1,
    [constants.UP_ARROW]: -1
  };

  class Aria {
    constructor(pInst) {
      this._pInst = pInst;
      this._enabled = false;
      this._items = [];
      this._openGroups = [];
      this._pendingLabel = null;
      this._frameDone = true;
      this._updateQueued = false;
      this._itemsByKey = new Map();
      this._keepingFocus = false;
      this._textBoxes = new Map();
      this._list = null;
      this._ring = null;
      this._resizeObserver = null;
      this._liveRegions = {};
      this._elements = new Map();
    }

    /**
     * Lets screen readers and keyboards reach what is drawn on the canvas.
     * Named shapes, groups, and text are listed; `{ autoLabel: true }` lists every shape.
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
     *
     *   describe('A yellow sun and green grass on a blue sky.');
     * }
     *
     * @example
     * function setup() {
     *   createCanvas(200, 120);
     *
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
     * The options can make it a Tab stop (`tabIndex`).
     *
     * @method label
     * @for p5.Aria
     * @param {String|Number} text  name of the item or group.
     * @param {Object} [options]  object with `key` and `tabIndex` properties.
     *
     * @example
     * function setup() {
     *   createCanvas(200, 120);
     *   aria.enable({ autoLabel: true });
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
     * // Keys to try:
     * //   Tab and Shift+Tab: stop on sun. A ring shows where you are.
     * //   Arrow keys:        move between sun and cloud.
     * //   Escape:            leave the items. The ring goes around the canvas.
     *
     * function setup() {
     *   createCanvas(200, 200);
     *   aria.enable();
     * }
     *
     * function draw() {
     *   background('skyblue');
     *   noStroke();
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
     *   describe('A sun and a cloud on a blue sky.');
     * }
     */
    label(text, options = {}) {
      const label = { label: text, ...options };
      const group = this._openGroups.at(-1);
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
     *   background(on === true ? 'gold' : 220);
     *
     *   describe('A gray background. Pressing the mouse turns it gold.');
     * }
     *
     * function mousePressed() {
     *   on = !on;
     *
     *   // Tell the screen reader what changed.
     *   aria.announce(on === true ? 'Light on' : 'Light off');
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
     *   background(over === true ? 'salmon' : 220);
     *
     *   describe('A gray canvas. The space key adds a point and the Q key ends the game.');
     * }
     *
     * function keyPressed() {
     *   if (key === ' ') {
     *     score += 1;
     *
     *     // 'polite' waits until the screen reader finishes talking. It is the default.
     *     aria.announce(`Score ${score}`, 'polite');
     *   } else if (key === 'q') {
     *     over = true;
     *
     *     // 'assertive' is read right away. Use it only when it cannot wait.
     *     aria.announce('Game over', 'assertive');
     *   }
     * }
     */
    announce(text, politeness) {
      const kind = politeness === 'assertive' ? 'assertive' : 'polite';
      const region = this._liveRegions[kind];
      if (region) {
        const message = String(text);

        // Same text again is not read, so change it slightly.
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
     *   // Read the roof, wall, and door as one item.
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
     *     // Read each bar, its count, and its name as one item.
     *     aria.begin('group', `${fruits[i]}: ${counts[i]}`);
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
     *   describe('A bar chart with one bar each for apples, bananas, and cherries.');
     * }
     */
    begin(role, label) {
      const group = _createItem('group', label || 'group');
      this._addItem(group);
      this._openGroups.push(group);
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
     *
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
      this._openGroups.pop();
    }

    _prepareFrame(wiped = false) {
      let reset = wiped;
      if (!this._pInst._setupDone || this._pInst._inUserDraw) {
        reset = this._frameDone;
        this._frameDone = false;
      } else if (!this._updateQueued) {
        // Schedules an update for drawing outside setup() and draw().
        this._updateQueued = true;
        queueMicrotask(() => {
          this._updateQueued = false;
          this._update();
        });
      }

      if (reset) {
        // Clears previous items and groups for a new frame.
        this._items = [];
        this._openGroups = [];
      }
    }

    // Track unnamed items when auto-labeling is on, a label is pending,
    // or a group is open.
    _keepsUnnamed() {
      return (
        this._autoLabel ||
        this._pendingLabel !== null ||
        this._openGroups.length > 0
      );
    }

    // Applies any pending label and adds the item to the current group's
    // children or this._items.
    _addItem(item) {
      this._prepareFrame();
      if (this._pendingLabel) {
        _applyLabel(item, this._pendingLabel);
      }
      this._pendingLabel = null;
      (this._openGroups.at(-1)?.children ?? this._items).push(item);
    }

    _addShape(name, args) {
      this._prepareFrame();

      // Gets the shape's name, color, and outline.
      const { strokeColor, fillColor } = this._pInst._renderer.states;
      const stroked = name === 'line' || name === 'point';
      const color = stroked ? strokeColor : fillColor || strokeColor;
      const drawn =
        color && this._keepsUnnamed() && this._drawnShape(name, args);
      if (drawn) {
        const [shape, outline] = drawn;

        // Creates an item with its transformed outline.
        const item = _createItem('shape', null, this._place(outline));

        // Adds the item to this._items or the current group's children.
        this._addItem(item);

        // If no label is provided, sets item.label using the color and
        // shape name.
        if (item.label === null) {
          const rgba = color._getRGBA([255, 255, 255, 255]);
          item.label = `${this._pInst._rgbColorName(rgba)} ${shape}`;
        }
      }
      this._pendingLabel = null;
    }

    // Calculates the shape's boundary points based on its arguments and
    // drawing mode.
    // Returns the shape's name and outline as [shape, outline].
    _drawnShape(name, args) {
      const { states, isP3D } = this._pInst._renderer;
      const { rectMode, ellipseMode } = states;
      switch (name) {
        case 'rect':
        case 'square': {
          const [x, y, w] = args;
          const h = name === 'square' || args.length === 3 ? w : args[3];
          const box =
            rectMode === constants.CORNER
              ? { x, y, w, h }
              : canvas.modeAdjust(x, y, w, h, rectMode);
          return [box.w === box.h ? 'square' : 'rectangle', _boxOutline(box)];
        }
        case 'ellipse':
        case 'circle': {
          const [x, y, w, h = w] = name === 'circle' ? args.slice(0, 3) : args;
          return _ellipseShape(canvas.modeAdjust(x, y, w, h, ellipseMode));
        }
        case 'arc': {
          const [x, y, w, h, start, stop, mode] = args;
          if (start === stop) {
            return null;
          }
          const box = canvas.modeAdjust(x, y, w, h, ellipseMode);
          const angles = this._pInst._normalizeArcAngles(
            this._pInst._toRadians(start),
            this._pInst._toRadians(stop),
            box.w,
            box.h,
            true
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
          const [first] = args;
          const [x, y, z] =
            first instanceof p5.Vector ? [first.x, first.y, first.z] : args;
          return ['point', { points: [[x, y, isP3D ? z || 0 : 0]] }];
        }
        case 'quad':
          return [
            'quadrilateral',
            {
              points:
                isP3D && args.length >= 12
                  ? [0, 3, 6, 9].map(i => [args[i], args[i + 1], args[i + 2]])
                  : [0, 2, 4, 6].map(i => [args[i], args[i + 1]]),
              closed: true
            }
          ];
        case 'line':
          return [
            'line',
            {
              points:
                isP3D && args.length >= 6
                  ? [
                      [args[0], args[1], args[2]],
                      [args[3], args[4], args[5]]
                    ]
                  : [
                      [args[0], args[1]],
                      [args[2], args[3]]
                    ]
            }
          ];
        case 'triangle':
          return [
            'triangle',
            {
              points: [0, 2, 4].map(i => [args[i], args[i + 1]]),
              closed: true
            }
          ];
      }
    }

    _addText(str, bounds) {
      // Removes extra whitespace and skips empty text, clearing any pending
      // label.
      const label = String(str).replace(/\s+/g, ' ').trim();
      if (!label) {
        this._pendingLabel = null;
        return;
      }

      // Creates a text item with a transformed outline if bounds are
      // available, then adds it to the current group or this._items.
      this._addItem(
        _createItem(
          'text',
          label,
          bounds ? this._place(_boxOutline(bounds)) : null
        )
      );
    }

    _addGeometry(geometry) {
      this._prepareFrame();

      // Uses the original text from _a11yLabel for geometry created by
      // textToModel().
      const text = geometry?._a11yLabel;
      if (!text && !this._keepsUnnamed()) {
        return;
      }

      // Calculates the geometry's bounding box and projects it onto the
      // canvas.
      let outline = null;
      try {
        const { min, max } = geometry.calculateBoundingBox();
        outline = this._placeBox(
          _cubePoints(min.x, min.y, min.z, max.x, max.y, max.z)
        );
      } catch {}

      // Adds the geometry as a text or model item to the current group or
      // this._items.
      this._addItem(
        _createItem(text ? 'text' : 'model', text || 'model', outline)
      );
    }

    // Handles drawings that are not tracked as individual accessibility items,
    // such as images, 3D primitives, custom shapes, and Bezier curves.
    // Stores their outlines in the current group's children so they contribute
    // to the group's overall bounds.
    _addExtent(name, args) {
      const group = this._openGroups.at(-1);
      const outline = group && this._placeExtent(name, args);

      if (outline) {
        group.children.push(_createItem('extent', name, outline));
      }
    }

    // Calculates the outline of images, 3D primitives, custom shapes, and
    // Bezier curves using their dimensions, bounding boxes, or vertices.
    // Returns the outline in canvas coordinates, or null if no outline is
    // available.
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
      const points = this._project(outline.points);
      return { ...outline, points };
    }

    _placeBox(points) {
      const placed = this._place({ points, closed: true });
      return placed.points.length
        ? _boxOutline(_boundsOfPoints(placed.points))
        : placed;
    }

    // Example input  [[10, 20, 30], [100, 150, 200]]
    // Possible output [[210, 180], [350, 270]]
    _project(points) {
      // Projects 3D points onto the 2D canvas.
      const matrix = this._pInst._renderer.getWorldToScreenMatrix();
      const placed = points.map(([x, y, z = 0]) => {
        const screen = matrix.multiplyAndNormalizePoint({ x, y, z });
        return [screen.x, screen.y];
      });

      // Returns the projected coordinates or an empty array if invalid.
      return placed.flat().every(isFinite) ? placed : [];
    }

    _update() {
      if (!this._enabled) {
        return;
      }

      // Calculates item bounds.
      _measureItems(this._items);

      // Filters visible items and assigns unique keys.
      const visible = _listedItems(this._items, this._pInst);
      this._itemsByKey = _indexItems(_limitItems(visible));

      // Marks the frame as complete and resets temporary state.
      this._frameDone = true;
      this._openGroups.length = 0;
      this._pendingLabel = null;

      // Updates the accessibility DOM.
      this._createDOM();
      this._render();
    }

    _createDOM() {
      if (this._list || !this._pInst.canvas) {
        return;
      }

      // Creates the accessibility list next to the canvas and prepares the
      // focus ring.
      const list = document.createElement('div');
      list.setAttribute('role', 'list');
      list.setAttribute('aria-label', 'Canvas');
      Object.assign(list.style, LIST_STYLE);
      this._pInst.canvas.after(list);
      this._list = list;
      this._ring = document.createElement('div');
      this._ring.setAttribute('aria-hidden', 'true');
      Object.assign(this._ring.style, RING_STYLE);

      // Creates polite and assertive live regions for screen reader
      // announcements.
      for (const politeness of ['polite', 'assertive']) {
        const region = document.createElement('div');
        region.setAttribute('aria-live', politeness);
        region.setAttribute('aria-atomic', 'true');
        Object.assign(region.style, LIVE_REGION_STYLE);
        document.body.appendChild(region);
        this._liveRegions[politeness] = region;
      }

      // Sets up event listeners for keyboard navigation and focus changes.
      list.addEventListener(
        'focusin',
        event => {
          if (!this._keepingFocus && event.target.matches(':focus-visible')) {
            this._showRing();
          }
        },
        { signal: this._pInst._removeSignal }
      );
      list.addEventListener(
        'focusout',
        event => {
          this._ring.remove();
          if (event.target === list) {
            list.removeAttribute('tabindex');
          }
        },
        { signal: this._pInst._removeSignal }
      );
      list.addEventListener('keydown', event => this._onKeyDown(event), {
        signal: this._pInst._removeSignal
      });

      // Watches for size changes to keep the accessibility list aligned with
      // the canvas.
      window.addEventListener(
        'resize',
        () => {
          this._textBoxes.clear();
          this._render();
        },
        { signal: this._pInst._removeSignal }
      );
      this._resizeObserver = new ResizeObserver(() => this._render());
      for (const target of [document.body, this._pInst.canvas.parentElement]) {
        if (target) {
          this._resizeObserver.observe(target);
        }
      }
    }

    _removeDOM() {
      // Disables accessibility and removes the list and live regions from the
      // DOM.
      this._enabled = false;
      this._list?.remove();
      for (const region of Object.values(this._liveRegions)) {
        region.remove();
      }

      // Disconnects the resize observer to stop tracking size changes.
      this._resizeObserver?.disconnect();
    }

    // Updates the accessibility list to match the current drawing on the
    // canvas.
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
      const { width, height } = this._pInst;
      const { x, y } = this._pInst._renderer.position();
      _setBox(list, { x, y, w: width, h: height });

      // Removes items that are no longer present and reuses existing DOM
      // elements.
      for (const [key, element] of this._elements) {
        if (!this._itemsByKey.has(key)) {
          element.remove();
          this._elements.delete(key);
        }
      }

      const holder = focused?.closest('[data-key]');
      const texts = [];
      let previous = null;
      for (const item of this._itemsByKey.values()) {
        // Creates new elements for missing items and updates their content,
        // size, and position.
        let element = this._elements.get(item.key);
        if (!element) {
          element = document.createElement('div');
          element.setAttribute('role', 'listitem');
          element.dataset.key = item.key;
          Object.assign(element.style, ITEM_STYLE);
          this._elements.set(item.key, element);
        }
        const content = _fillElement(element, item);
        const box = _placeElement(
          element,
          _trimBox(item.bounds || { x: 0, y: 0, w: 0, h: 0 }, width, height)
        );
        if (content.tagName === 'SPAN') {
          texts.push({ span: content, box, text: content.textContent });
        }

        // Keeps the DOM elements in the same order as the drawing items.
        const expected = previous ? previous.nextSibling : list.firstChild;
        if (element !== expected && element !== holder) {
          list.insertBefore(element, expected);
        }
        previous = element;
      }

      // Scales text to fit its bounds.
      _stretchText(texts, this._textBoxes);

      // Restores keyboard focus and the focus ring if needed.
      if (focused && root.activeElement !== focused) {
        this._keepFocus(focused);
      }
      if (hadRing) {
        this._showRing();
      }
    }

    _keepFocus(element) {
      this._keepingFocus = true;

      // Restores focus to the previously focused element without scrolling.
      element.focus({ preventScroll: true });

      // If the element cannot receive focus, moves focus to the parent list.
      if (this._list.getRootNode().activeElement !== element) {
        this._focusList();
      }
      this._keepingFocus = false;
    }

    _onKeyDown(event) {
      const list = this._list;
      if (
        event.target === list ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      ) {
        return;
      }

      // Moves focus between items using arrow keys and returns focus to the
      // list on Escape.
      const step = ARROW_STEPS[event.key];
      if (event.key === constants.ESCAPE) {
        this._focusList();
      } else if (step) {
        const stops = [...list.querySelectorAll('[tabindex]')];
        stops[stops.indexOf(event.target) + step]?.focus();
        event.preventDefault();
      }

      // Shows the focus ring around the focused element.
      this._showRing();
    }

    // Makes the parent list focusable and moves focus to it without scrolling.
    _focusList() {
      const list = this._list;
      list.setAttribute('tabindex', '-1');
      list.focus({ preventScroll: true });
    }

    // Adds the focus ring to the list if needed and updates its position.
    _showRing() {
      if (this._ring.parentNode !== this._list) {
        this._list.appendChild(this._ring);
      }
      this._placeRing();
    }

    // Positions and resizes the focus ring around the focused item or the list.
    _placeRing() {
      const list = this._list;
      const ring = this._ring;
      const focused = list.getRootNode().activeElement;
      const width = parseFloat(list.style.width);
      const height = parseFloat(list.style.height);
      const box =
        focused === list
          ? { x: 0, y: 0, w: width, h: height }
          : list.contains(focused) && focused.closest('[data-key]')?._box;

      // Removes the ring if no valid focus area is found.
      if (!box) {
        ring.remove();
        return;
      }
      _setBox(ring, _trimBox(_growBox(box, RING_REACH), width, height));
    }
  }

  /**
   * Tools that make a sketch work with screen readers and keyboards.
   * Its methods are `enable()`, `label()`, `begin()`, `end()`, and `announce()`.
   *
   * @class p5.Aria
   * @param {p5} pInst  pointer to p5 instance.
   *
   * @example
   * function setup() {
   *   createCanvas(200, 120);
   *   aria.enable({ autoLabel: true });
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
      authorKey: null,
      tabIndex: null
    };
  }

  function _isGiven(value) {
    return value !== undefined && value !== null && value !== '';
  }

  // Applies the user-provided label, key, and tabIndex to the
  // item when valid.
  function _applyLabel(item, { label, key, tabIndex }) {
    if (_isGiven(label)) {
      item.label = String(label);
    }
    if (_isGiven(key)) {
      item.authorKey = String(key);
    }
    if (Number.isInteger(tabIndex)) {
      item.tabIndex = tabIndex;
    }
  }

  // Identifies a circle or ellipse and returns its closed outline.
  function _ellipseShape(box) {
    return [
      box.w === box.h ? 'circle' : 'ellipse',
      { points: _arcPoints(box, 0, Math.PI * 2), closed: true }
    ];
  }

  function _isInteractive(item) {
    return item.tabIndex !== null;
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
    if (!box) {
      return !item.outline;
    }

    return (
      box.x < width &&
      box.y < height &&
      box.x + Math.max(box.w, MIN_BOX) > 0 &&
      box.y + Math.max(box.h, MIN_BOX) > 0
    );
  }

  // Assigns a unique key to each item, handles duplicate keys,
  // and returns a Map for easy lookup and DOM reuse.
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
      for (let copy = 2; byKey.has(unique); copy += 1) {
        unique = `${key}#${copy}`;
      }

      item.key = unique;
      byKey.set(unique, item);
    }

    return byKey;
  }

  // Keeps all interactive items and limits the remaining items to the available space.
  // Adds a summary indicating how many items were omitted.
  function _limitItems(items) {
    let room = MAX_ITEMS - items.filter(_isInteractive).length;
    const kept = items.filter(item => {
      if (_isInteractive(item)) {
        return true;
      }
      const fits = room > 0;
      room -= 1;
      return fits;
    });
    const rest = items.length - kept.length;
    return rest > 0
      ? [...kept, _createItem('summary', `${rest} more items`)]
      : kept;
  }

  // Calculates points along the curved boundary between the start and stop angles.
  function _arcPoints({ x, y, w, h }, start, stop) {
    const angles = [start];
    for (
      let step = Math.floor(start / ARC_STEP) + 1;
      step * ARC_STEP < stop;
      step += 1
    ) {
      angles.push(step * ARC_STEP);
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
      points: [
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h]
      ],
      closed: true
    };
  }

  function _cubePoints(x1, y1, z1, x2, y2, z2) {
    return [
      [x1, y1, z1],
      [x2, y1, z1],
      [x2, y2, z1],
      [x1, y2, z1],
      [x1, y2, z2],
      [x2, y2, z2],
      [x2, y1, z2],
      [x1, y1, z2]
    ];
  }

  function _shapeVertices(shape) {
    return shape.contours.flatMap(contour =>
      contour.primitives.flatMap(primitive =>
        primitive.vertices.map(({ position }) => [
          position.x,
          position.y,
          position.z
        ])
      )
    );
  }

  function _boundsOfPoints(points) {
    return p5.Renderer.prototype._aggregateBounds(
      points.map(([x, y]) => ({ x, y, w: 0, h: 0 }))
    );
  }

  function _unionBounds(first, second) {
    return p5.Renderer.prototype._aggregateBounds([first, second]);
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

  function _outlineBounds({ points }) {
    if (points.length === 0) {
      return null;
    }
    const box = _boundsOfPoints(points);
    return points.length === 1 ? _growBox(box, POINT_RADIUS) : box;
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

  function _fillElement(element, item) {
    const tag = item.role === 'group' ? 'DIV' : 'SPAN';
    let content = element.firstElementChild;
    if (content?.tagName !== tag) {
      content = document.createElement(tag);
      if (tag === 'DIV') {
        content.setAttribute('role', 'img');
        content.setAttribute('aria-roledescription', 'group');
        Object.assign(content.style, GROUP_STYLE);
      } else {
        Object.assign(content.style, TEXT_STYLE);
      }
      element.replaceChildren(content);
    }
    _setAttribute(content, 'tabindex', item.tabIndex?.toString() ?? null);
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

  function _placeElement(element, bounds) {
    const box = {
      ...bounds,
      w: Math.max(bounds.w, MIN_BOX),
      h: Math.max(bounds.h, MIN_BOX)
    };
    const previous = element._box;
    if (
      !previous ||
      previous.x !== box.x ||
      previous.y !== box.y ||
      previous.w !== box.w ||
      previous.h !== box.h
    ) {
      _setBox(element, box);
      element._box = box;
    }
    return box;
  }

  function _stretchText(texts, textBoxes) {
    const unmeasured = texts.filter(({ text }) => text && !textBoxes.has(text));
    for (const { span } of unmeasured) {
      span.style.transform = '';
      span._stretch = '';
    }
    for (const { span, text } of unmeasured) {
      const textBox = _measureText(span);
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
        stretch = `translate(${-textBox.x * sx}px,${-textBox.y * sy}px) scale(${sx},${sy})`;
      }
      if (span._stretch !== stretch) {
        span.style.transform = stretch;
        span._stretch = stretch;
      }
    }
  }

  function _measureText(span) {
    const range = document.createRange();
    range.selectNodeContents(span);
    const text = range.getBoundingClientRect();
    const line = span.getBoundingClientRect();
    return {
      x: text.left - line.left,
      y: text.top - line.top,
      w: text.width,
      h: text.height
    };
  }

  p5.registerDecorator('p5.Renderer.prototype.text', function (target) {
    return function (str, x, y, width, height) {
      const pInst = this._pInst;
      if (pInst._aria?._enabled) {
        let bounds = null;
        try {
          bounds = this.textBounds(str, x, y, width, height);
        } catch {}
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
      'rect',
      'square',
      'ellipse',
      'circle',
      'arc',
      'line',
      'point',
      'triangle',
      'quad'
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
    ['image', 'endShape', 'bezier', 'spline', 'shape', ...SOLIDS].map(
      name => `p5.prototype.${name}`
    ),
    function (target, { name }) {
      return function (...args) {
        const aria = this._aria;
        if (!aria?._enabled) {
          return target.apply(this, args);
        }
        aria._prepareFrame();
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
          aria._prepareFrame();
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
          this._aria._prepareFrame(true);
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
   *
   *   describe('A yellow sun and green grass on a blue sky.');
   * }
   */
}

export default canvasNavigation;

if (typeof p5 !== 'undefined') {
  p5.registerAddon(canvasNavigation);
}
