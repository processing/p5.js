import { NORMAL } from '../core/constants';

const CommaDelimRe = /,\s+/;
const QuotedRe = /^".*"$/;
const SpecialCharRe = /\P{ASCII}/u; // Non-ascii

// allowable values for font-stretch property for context2d.font
const FontStretchKeys = [
  'ultra-condensed',
  'extra-condensed',
  'condensed',
  'semi-condensed',
  'normal',
  'semi-expanded',
  'expanded',
  'extra-expanded',
  'ultra-expanded'
];

// Renderers measure text through a text measurer instead of using a context2d
// directly, so that text layout doesn't *need* to depend on the DOM. A measurer provides:
// - measure(str): metrics for a line of text, like context2d.measureText
// - setFont/setStretch/setDirection/setAlign/setBaseline/getBaseline: the state
//   to measure with
// - has/get/setContextProperty, applyPending, has/get/setStyleProperty: generic
//   support for textProperty()
// - parseSizePx, parseFontShorthand: CSS parsing helpers
// - save, restore, onCanvasChanged, dispose
//
// This is the implementation that measures with a CanvasRenderingContext2D.
export class CanvasTextMeasurer {
  constructor() {
    this._contextQueue = undefined; // lazy
    this._cachedDiv = undefined; // lazy
  }

  _getCanvas() {
    throw new Error('_getCanvas must be implemented by the text measurer');
  }

  _getContext() {
    throw new Error('_getContext must be implemented by the text measurer');
  }

  measure(str) {
    return this._getContext().measureText(str);
  }

  getBaseline() {
    return this._getContext().textBaseline;
  }

  setBaseline(textBaseline) {
    this._getContext().textBaseline = textBaseline;
  }

  setAlign(textAlign) {
    this._getContext().textAlign = textAlign;
  }

  setDirection(direction) {
    this._getContext().direction = direction;
  }

  setStretch(stretch) {
    let context = this._getContext();
    if (FontStretchKeys.includes(stretch) && context.fontStretch !== stretch) {
      context.fontStretch = stretch;
    }
  }

  // Parse the font-family string to handle complex names, fallbacks, etc.
  _parseFontFamily(familyStr) {
    let parts = familyStr.split(CommaDelimRe);
    let family = parts
      .map(part => {
        part = part.trim();
        if (
          (part.indexOf(' ') > -1 || SpecialCharRe.test(part)) &&
          !QuotedRe.test(part)
        ) {
          part = `"${part}"`; // quote font names with spaces
        }
        return part;
      })
      .join(', ');

    return family;
  }

  setFont({ family, size, style, weight, variant, lineHeight }) {
    // Create the font-string according to the CSS font-string specification:
    // If font is specified as a shorthand for several font-related properties, then:
    // - it must include values for: <font-size> and <font-family>
    // - it may optionally include values for:
    //     [<font-style>, <font-variant>, <font-weight>, <font-stretch>, <line-height>]
    // Format:
    // - font-style, font-variant and font-weight must precede font-size
    // - font-variant may only specify the values defined in CSS 2.1, that is 'normal' and 'small-caps'.
    // - font-stretch may only be a single keyword value.
    // - line-height must immediately follow font-size, preceded by "/", eg 16px/3.
    // - font-family must be the last value specified.
    let drawingContext = this._getContext();

    family = this._parseFontFamily(family);
    style = style !== NORMAL ? `${style} ` : '';
    weight = weight !== NORMAL ? `${weight} ` : '';
    variant = variant !== NORMAL ? `${variant} ` : '';
    let fsize =
      `${size}px` + (lineHeight !== NORMAL ? `/${lineHeight} ` : ' ');
    let fontString = `${style}${variant}${weight}${fsize}${family}`.trim();
    //console.log('fontString="' + fontString + '"');

    // set the font string on the context
    drawingContext.font = fontString;

    // verify that it was set successfully
    if (drawingContext.font !== fontString) {
      let expected = fontString;
      let actual = drawingContext.font;
      if (expected !== actual) {
        //console.warn(`Unable to set font property on context2d. It may not be supported.`);
        //console.log('Expected "' + expected + '" but got: "' + actual + '"'); // TMP
        return false;
      }
    }
    return true;
  }

  hasContextProperty(prop) {
    return prop in this._getContext();
  }

  getContextProperty(prop) {
    return this._getContext()[prop];
  }

  // For properties not directly managed by the renderer in this.states
  // add the property to the context-queue for later application
  setContextProperty(prop, val, debug = false) {
    // check if the value is actually different, else short-circuit
    if (this._getContext()[prop] === val) {
      return;
    }

    // otherwise, we will set the property directly on the context
    // by adding [property, value] to context-queue for later application
    (this._contextQueue ??= []).push([prop, val]);

    if (debug) console.log('queued context2d.' + prop + '="' + val + '"');
  }

  // Apply each property in queue after the font so they're not overridden
  applyPending(debug = false) {
    let context = this._getContext();
    let contextQueue = this._contextQueue;
    while (contextQueue?.length) {
      let [prop, val] = contextQueue.shift();
      if (debug)
        console.log('apply context property "' + prop + '" = "' + val + '"');
      context[prop] = val;

      // check if the value was set successfully
      if (context[prop] !== val) {
        console.warn(
          `Unable to set '${prop}' property on context2d. It may not be supported.`
        ); // FES?
        console.log('Expected "' + val + '" but got: "' + context[prop] + '"');
      }
    }
  }

  hasStyleProperty(prop) {
    return prop in this._getCanvas().style;
  }

  getStyleProperty(prop) {
    return this._getCanvas().style[prop];
  }

  // Attempts to set a property directly on the canvas.style object
  setStyleProperty(opt, value, debug) {
    let canvas = this._getCanvas();

    // lets try to set it on the canvas style
    canvas.style[opt] = value;

    // check if the value was set successfully
    if (canvas.style[opt] !== value) {
      // fails on precision for floating points, also quotes and spaces

      if (debug)
        console.warn(
          `Unable to set '${opt}' property` + // FES?
            ' on canvas.style. It may not be supported. Expected "' +
            value +
            '" but got: "' +
            canvas.style[opt] +
            "'"
        );
    }
  }

  // Get the computed font-size in pixels for a given size string
  parseSizePx(theSize, family) {
    let ele = this._getCachedDiv({ fontSize: theSize });
    ele.style.fontSize = theSize;
    ele.style.fontFamily = family;
    let fontSizeStr = getComputedStyle(ele).fontSize;
    let fontSize = parseFloat(fontSizeStr);
    if (typeof fontSize !== 'number') {
      throw Error('textSize: invalid font-size');
    }
    return fontSize;
  }

  parseFontShorthand(font, defaults) {
    let el = this._getCachedDiv(defaults);
    el.style.font = font;
    let style = getComputedStyle(el);
    let parsed = {};
    Object.keys(defaults).forEach(prop => {
      parsed[prop] = style[prop];
    });
    return { ...parsed, family: style.fontFamily, size: style.fontSize };
  }

  _getCachedDiv(props) {
    if (typeof this._cachedDiv === 'undefined') {
      let ele = document.createElement('div');
      ele.ariaHidden = 'true';
      ele.style.display = 'none';
      Object.entries(props).forEach(([prop, val]) => {
        ele.style[prop] = val;
      });
      this._getCanvas().appendChild(ele);
      this._cachedDiv = ele;
    }
    return this._cachedDiv;
  }

  save() {
    this._getContext().save();
  }

  restore() {
    this._getContext().restore();
  }

  // The cached div lives inside the canvas, so it has to be recreated too
  onCanvasChanged() {
    this._cachedDiv = undefined;
  }

  dispose() {}
}

// Measures with the renderer's own canvas and context.
export class MainCanvasTextMeasurer extends CanvasTextMeasurer {
  constructor(getCanvas, getContext) {
    super();
    // We need a getter for the canvas because some calls, like setAttributes, recreate the canvas
    this._canvasGetter = getCanvas;
    this._contextGetter = getContext;
  }

  _getCanvas() {
    return this._canvasGetter();
  }

  _getContext() {
    return this._contextGetter();
  }
}

// Measures with a hidden canvas of its own, created next to the main canvas the
// first time it is needed. Used when the renderer's own context can't measure
// text, as in WebGL and WebGPU.
export class HiddenCanvasTextMeasurer extends CanvasTextMeasurer {
  constructor(getMainCanvas) {
    super();
    this._getMainCanvas = getMainCanvas;
    this._canvas = undefined; // lazy
    this._context = undefined; // lazy
  }

  _getCanvas() {
    if (!this._canvas) {
      this._canvas = document.createElement('canvas');
      this._canvas.width = 1;
      this._canvas.height = 1;
      this._canvas.style.display = 'none';
      // Has to be added to the DOM for measureText to work properly!
      const mainCanvas = this._getMainCanvas();
      mainCanvas.parentElement.insertBefore(this._canvas, mainCanvas);
    }
    return this._canvas;
  }

  _getContext() {
    if (!this._context) {
      this._context = this._getCanvas().getContext('2d');
    }
    return this._context;
  }

  // Remove the hidden canvas so that it's recreated next to the new main canvas
  onCanvasChanged() {
    super.onCanvasChanged();
    this.dispose();
    this._canvas = undefined;
    this._context = undefined;
  }

  dispose() {
    if (this._canvas) {
      this._canvas.parentElement.removeChild(this._canvas);
    }
  }
}
