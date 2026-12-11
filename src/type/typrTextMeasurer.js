import Typr from './lib/Typr.js';
import { quadraticBezierPoint, cubicBezierPoint } from '../math/bezier';

// A text measurer that uses the parsed Typr data of a p5.Font instead of a
// CanvasRenderingContext2D, so it works without a DOM. See canvasTextMeasurer.js
// for the list of methods a text measurer provides.
//
// It needs a font loaded with loadFont(), since system fonts have no data to
// measure. Browsers differ slightly in how they report font metrics, so the
// font bounding box values here follow the hhea table and are close to, but
// not exactly the same as, what every browser reports.

const HangingBaselineScale = 0.8; // as many browsers do without a BASE table

const MaxCachedStrings = 500;

// Real roots t in (0, 1) of a*t^2 + b*t + c
// Used for finding Bezier bounds. We're using this to find the max/min points
// of font bezier curves, which are not the same as the control points on the
// curves!
function rootsInUnitInterval(a, b, c) {
  let roots;
  if (Math.abs(a) < 1e-12) {
    roots = Math.abs(b) < 1e-12 ? [] : [-c / b];
  } else {
    // evaluating the quadratic formula
    const disc = b * b - 4 * a * c;
    if (disc < 0) return [];
    const sqrt = Math.sqrt(disc);
    roots = [(-b + sqrt) / (2 * a), (-b - sqrt) / (2 * a)];
  }
  return roots.filter(t => t > 0 && t < 1);
}

// Calculates the tight bounds of the glyphs that come out of Typr, in font
// units. Returns null for glyphs with no outline, like a space.
function computePathBounds({ cmds, crds: coords }) {
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  const include = (x, y) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };

  let i = 0;
  let cx = 0;
  let cy = 0;
  // Typr gives M and L (a point), Q (a quadratic curve), C (a cubic curve),
  // and Z (closes the path, and has no coordinates)
  for (const cmd of cmds) {
    switch (cmd) {
      case 'M':
      case 'L':
        cx = coords[i];
        cy = coords[i + 1];
        include(cx, cy);
        i += 2;
        break;
      case 'Q': {
        const [x1, y1, x2, y2] = coords.slice(i, i + 4);
        include(x2, y2);
        // The extreme values along each axis happen where the derivative is 0
        // (or at the end points, for lines). A quadratic's derivative is a line,
        // so that's at most once per axis.
        const axes = [
          [cx, x1, x2],
          [cy, y1, y2]
        ];
        for (const [p0, p1, p2] of axes) {
          const ts = rootsInUnitInterval(
            0,
            2 * (p0 - 2 * p1 + p2),
            2 * (p1 - p0)
          );
          for (const t of ts) {
            include(
              quadraticBezierPoint(cx, x1, x2, t),
              quadraticBezierPoint(cy, y1, y2, t)
            );
          }
        }
        cx = x2;
        cy = y2;
        i += 4;
        break;
      }
      case 'C': {
        const [x1, y1, x2, y2, x3, y3] = coords.slice(i, i + 6);
        include(x3, y3);
        // The same idea, but a cubic's derivative is a quadratic, so that can
        // be up to twice per axis
        const axes = [
          [cx, x1, x2, x3],
          [cy, y1, y2, y3]
        ];
        for (const [p0, p1, p2, p3] of axes) {
          const ts = rootsInUnitInterval(
            3 * (-p0 + 3 * p1 - 3 * p2 + p3),
            6 * (p0 - 2 * p1 + p2),
            3 * (p1 - p0)
          );
          for (const t of ts) {
            include(
              cubicBezierPoint(cx, x1, x2, x3, t),
              cubicBezierPoint(cy, y1, y2, y3, t)
            );
          }
        }
        cx = x3;
        cy = y3;
        i += 6;
        break;
      }
    }
  }

  return minX === Infinity ? null : { minX, maxX, minY, maxY };
}

export class TyprTextMeasurer {
  // `getRenderer` gives the renderer this measures for, since the variable font
  // axes to use depend on its states
  constructor(getRenderer) {
    this._getRenderer = getRenderer;
    // `family` is only used for the error when there is no font data. The
    // variable font axes come from the renderer's states, and the variation
    // settings in `style` (see p5.Font._currentAxes).
    this._state = {
      font: undefined,
      family: 'sans-serif',
      size: 10,
      direction: 'ltr',
      align: 'start',
      baseline: 'alphabetic',
      style: {}
    };
    this._saved = [];
    // Per font data: glyph bounds, and the metrics of recently seen strings.
    // Both are in font units, so they don't depend on the size
    this._glyphBounds = new WeakMap();
    this._stringMetrics = new WeakMap();
  }

  setFont({ family, size, font }) {
    this._state.font = font;
    this._state.family = family;
    this._state.size = size;
    return true;
  }

  // The stretch is read from the renderer's states when the axes of a variable
  // font are worked out, in p5.Font._currentAxes
  setStretch() {}

  setDirection(direction) {
    // p5's default is 'inherit', which has nothing to inherit from here
    this._state.direction = direction === 'rtl' ? 'rtl' : 'ltr';
  }

  setAlign(textAlign) {
    this._state.align = textAlign;
  }

  setBaseline(textBaseline) {
    this._state.baseline = textBaseline;
  }

  getBaseline() {
    return this._state.baseline;
  }

  _requireFontData() {
    const { font, family } = this._state;
    if (typeof font !== 'object' || font === null || font.data === undefined) {
      throw Error(
        `Measuring text here needs a font with glyph data, but "${family}" has none. ` +
          'Load a font file with loadFont() and pass it to textFont().'
      );
    }
    return font;
  }

  // The ascent and descent of the font itself, in font units. These come from
  // the hhea table, which every font has. Nothing else in p5 reads them from
  // the font, since measuring used to be left to the canvas.
  _fontExtent(data) {
    return {
      ascent: data.hhea.ascender,
      descent: Math.abs(data.hhea.descender)
    };
  }

  _getGlyphBounds(data, gid, axs, axesKey) {
    let cache = this._glyphBounds.get(data);
    if (!cache) {
      cache = new Map();
      this._glyphBounds.set(data, cache);
    }
    const key = `${gid}|${axesKey}`;
    if (!cache.has(key)) {
      const path = Typr.U.glyphToPath(data, gid, true, axs);
      cache.set(key, computePathBounds(path));
    }
    return cache.get(key);
  }

  // The advance and ink bounds of a line, in font units, before any
  // alignment is applied
  _getStringMetrics(data, str, axs) {
    const axesKey = axs ? axs.join(',') : '';
    let cache = this._stringMetrics.get(data);
    if (!cache || cache.size > MaxCachedStrings) {
      cache = new Map();
      this._stringMetrics.set(data, cache);
    }
    const key = `${axesKey}|${str}`;
    let metrics = cache.get(key);
    if (!metrics) {
      let pen = 0;
      let minX = Infinity,
        maxX = -Infinity,
        minY = Infinity,
        maxY = -Infinity;
      for (const glyph of Typr.U.shape(data, str, { axs })) {
        const bounds = this._getGlyphBounds(data, glyph.g, axs, axesKey);
        if (bounds) {
          minX = Math.min(minX, pen + glyph.dx + bounds.minX);
          maxX = Math.max(maxX, pen + glyph.dx + bounds.maxX);
          minY = Math.min(minY, glyph.dy + bounds.minY);
          maxY = Math.max(maxY, glyph.dy + bounds.maxY);
        }
        pen += glyph.ax;
      }
      const hasInk = minX !== Infinity;
      metrics = { advance: pen, hasInk, minX, maxX, minY, maxY };
      cache.set(key, metrics);
    }
    return metrics;
  }

  measure(str) {
    const font = this._requireFontData();
    const data = font.data;
    const { size, align, direction, baseline } = this._state;

    const scale = size / (data.head?.unitsPerEm || 1000);
    const axs = font._currentAxes(this._getRenderer?.());
    const metrics = this._getStringMetrics(data, str, axs);
    const extent = this._fontExtent(data);
    const fontAscent = extent.ascent * scale;
    const fontDescent = extent.descent * scale;
    const width = metrics.advance * scale;

    // Where the text is anchored, relative to the start of the line and the
    // alphabetic baseline. +y is up here, not down like in p5's canvas, because
    // that is how font data is stored.
    let anchorX = 0;
    let resolvedAlign = align;
    if (align === 'start') resolvedAlign = direction === 'rtl' ? 'right' : 'left';
    if (align === 'end') resolvedAlign = direction === 'rtl' ? 'left' : 'right';
    if (resolvedAlign === 'center') anchorX = width / 2;
    if (resolvedAlign === 'right') anchorX = width;

    // The em square is the font size, split between the ascent and descent in
    // the same proportion as the font's metrics
    const emScale = size / (fontAscent + fontDescent) || 0;
    const emAscent = fontAscent * emScale;
    const emDescent = fontDescent * emScale;
    let anchorY = 0;
    switch (baseline) {
      case 'top':
        anchorY = emAscent;
        break;
      case 'hanging':
        anchorY = fontAscent * HangingBaselineScale;
        break;
      case 'middle':
        anchorY = (emAscent - emDescent) / 2;
        break;
      case 'ideographic':
        anchorY = -fontDescent;
        break;
      case 'bottom':
        anchorY = -emDescent;
        break;
    }

    return {
      width,
      actualBoundingBoxLeft: metrics.hasInk ? anchorX - metrics.minX * scale : 0,
      actualBoundingBoxRight: metrics.hasInk ? metrics.maxX * scale - anchorX : 0,
      actualBoundingBoxAscent: metrics.hasInk ? metrics.maxY * scale - anchorY : 0,
      actualBoundingBoxDescent: metrics.hasInk ? anchorY - metrics.minY * scale : 0,
      fontBoundingBoxAscent: fontAscent - anchorY,
      fontBoundingBoxDescent: fontDescent + anchorY,
      alphabeticBaseline: -anchorY
    };
  }

  // None of the other properties of a canvas context change what is measured
  hasContextProperty() {
    return false;
  }

  // textProperties() reads these from the measurer
  getContextProperty(prop) {
    switch (prop) {
      case 'direction':
        return this._state.direction;
      case 'textAlign':
        return this._state.align;
      case 'textBaseline':
        return this._state.baseline;
    }
  }

  applyPending() {}

  hasStyleProperty(prop) {
    return prop === 'fontVariationSettings';
  }

  getStyleProperty(prop) {
    return this._state.style[prop];
  }

  setStyleProperty(opt, value) {
    this._state.style[opt] = value;
  }

  // Used by textSize() when it is given a string like '2em'. A canvas leaves
  // the parsing to the browser, which isn't available here, so only numbers work
  parseSizePx(theSize) {
    throw Error(
      `textSize: can't use "${theSize}" here, since CSS sizes aren't supported without a canvas. Use a number instead.`
    );
  }

  // Used by textFont() when it is given a string with a size in it, like
  // 'italic bold 32px serif'. Just used for 2D canvas stuff, unimplemented here.
  parseFontShorthand(font) {
    throw Error(
      `textFont: can't use the font string "${font}" here, since there is no glyph data for it. ` +
        'Load a font file with loadFont() and pass it to textFont().'
    );
  }

  save() {
    const { style, ...rest } = this._state;
    this._saved.push({ ...rest, style: { ...style } });
  }

  restore() {
    const saved = this._saved.pop();
    if (saved) this._state = saved;
  }

  onCanvasChanged() {}

  dispose() {}
}
