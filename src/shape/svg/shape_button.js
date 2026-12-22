import { Element as P5Element } from '../../dom/p5.Element.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
let fallbackButtonCounter = 0;

/**
 * Manages a shared sibling `<div>` overlay aligned to a p5 `<canvas>`.
 * Each interactive button lives inside its own `<svg>` root inside this
 * container so CSS `matrix3d()` transforms work consistently across browsers.
 */
export class SVGOverlayManager {
  constructor(pInst) {
    this.p5 = pInst;
    this.container = null;
    this.buttons = new Set();
    this._buttonCounter = 0;
    this._resizeObserver = null;
    this._boundSync = () => this.sync();
    this._boundDestroy = () => this.destroy();
    this._removeSignal = pInst._removeSignal || null;
    this._createOverlay();
  }

  _createOverlay() {
    const canvas = this.p5.canvas;
    const container = document.createElement('div');
    container.setAttribute('data-p5-svg-overlay', 'true');
    container.style.position = 'absolute';
    container.style.margin = '0';
    container.style.padding = '0';
    container.style.pointerEvents = 'none';
    container.style.overflow = 'visible';
    container.style.transformOrigin = '0 0';

    if (canvas && canvas.parentNode) {
      canvas.parentNode.insertBefore(container, canvas.nextSibling);
    } else if (document.body) {
      document.body.appendChild(container);
    }

    this.container = container;
    this.sync();

    const signal = this.p5._removeSignal;
    if (
      typeof window !== 'undefined' &&
      typeof window.addEventListener === 'function'
    ) {
      window.addEventListener(
        'resize',
        this._boundSync,
        signal ? { signal } : undefined
      );
    }

    if (typeof ResizeObserver !== 'undefined' && canvas) {
      this._resizeObserver = new ResizeObserver(this._boundSync);
      this._resizeObserver.observe(canvas);
      if (canvas.parentElement) {
        this._resizeObserver.observe(canvas.parentElement);
      }
    }

    if (signal && typeof signal.addEventListener === 'function') {
      signal.addEventListener('abort', this._boundDestroy, { once: true });
    }
  }

  nextButtonId() {
    this._buttonCounter += 1;
    const prefix = this.p5.canvas?.id || 'p5canvas';
    return `${prefix}_btn_${this._buttonCounter}`;
  }

  sync() {
    if (!this.container) return;

    const canvas = this.p5.canvas;
    const logicalWidth = this.p5.width || 0;
    const logicalHeight = this.p5.height || 0;

    this.container.style.width = `${logicalWidth}px`;
    this.container.style.height = `${logicalHeight}px`;

    if (!canvas) return;

    const cs =
      typeof getComputedStyle === 'function' ? getComputedStyle(canvas) : null;
    if (cs) {
      this.container.style.zIndex = cs.zIndex;
      this.container.style.display = cs.display === 'none' ? 'none' : '';
    }

    const borderLeft = cs ? parseFloat(cs.borderLeftWidth) || 0 : 0;
    const borderTop = cs ? parseFloat(cs.borderTopWidth) || 0 : 0;
    const paddingLeft = cs ? parseFloat(cs.paddingLeft) || 0 : 0;
    const paddingTop = cs ? parseFloat(cs.paddingTop) || 0 : 0;
    const borderRight = cs ? parseFloat(cs.borderRightWidth) || 0 : 0;
    const borderBottom = cs ? parseFloat(cs.borderBottomWidth) || 0 : 0;
    const paddingRight = cs ? parseFloat(cs.paddingRight) || 0 : 0;
    const paddingBottom = cs ? parseFloat(cs.paddingBottom) || 0 : 0;

    const rect =
      typeof canvas.getBoundingClientRect === 'function'
        ? canvas.getBoundingClientRect()
        : null;
    const offsetParent = canvas.offsetParent;

    let left = canvas.offsetLeft || 0;
    let top = canvas.offsetTop || 0;

    if (rect && offsetParent === null) {
      left = rect.left + (window.scrollX || 0);
      top = rect.top + (window.scrollY || 0);
    } else if (
      rect &&
      offsetParent === document.body &&
      typeof getComputedStyle === 'function' &&
      getComputedStyle(document.body).position === 'static'
    ) {
      left = rect.left + (window.scrollX || 0);
      top = rect.top + (window.scrollY || 0);
    } else if (
      rect &&
      offsetParent &&
      typeof offsetParent.getBoundingClientRect === 'function'
    ) {
      const parentRect = offsetParent.getBoundingClientRect();
      const parentCs = getComputedStyle(offsetParent);
      const pBorderLeft = parseFloat(parentCs.borderLeftWidth) || 0;
      const pBorderTop = parseFloat(parentCs.borderTopWidth) || 0;
      left =
        rect.left - parentRect.left - pBorderLeft + (offsetParent.scrollLeft || 0);
      top =
        rect.top - parentRect.top - pBorderTop + (offsetParent.scrollTop || 0);
    }

    const contentWidth =
      rect && rect.width > 0
        ? Math.max(0, rect.width - borderLeft - borderRight - paddingLeft - paddingRight)
        : logicalWidth;
    const contentHeight =
      rect && rect.height > 0
        ? Math.max(0, rect.height - borderTop - borderBottom - paddingTop - paddingBottom)
        : logicalHeight;

    const scaleX = logicalWidth > 0 ? contentWidth / logicalWidth : 1;
    const scaleY = logicalHeight > 0 ? contentHeight / logicalHeight : 1;

    this.container.style.left = `${left + borderLeft + paddingLeft}px`;
    this.container.style.top = `${top + borderTop + paddingTop}px`;
    this.container.style.transformOrigin = '0 0';
    this.container.style.transform =
      scaleX === 1 && scaleY === 1 ? '' : `scale(${scaleX}, ${scaleY})`;
  }

  destroy() {
    if (
      this._removeSignal &&
      typeof this._removeSignal.removeEventListener === 'function'
    ) {
      this._removeSignal.removeEventListener('abort', this._boundDestroy);
    }
    this._removeSignal = null;
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
    if (
      typeof window !== 'undefined' &&
      typeof window.removeEventListener === 'function'
    ) {
      window.removeEventListener('resize', this._boundSync);
    }
    for (const btn of Array.from(this.buttons)) {
      btn.remove();
    }
    this.buttons.clear();
    if (this.container && this.container.parentNode) {
      this.container.parentNode.removeChild(this.container);
    }
    this.container = null;
    if (this.p5._svgOverlayManager === this) {
      this.p5._svgOverlayManager = null;
    }
  }
}

/**
 * Wraps a per-button invisible `<svg>` hit-target node as a `p5.Element`
 * with SVG-safe method overrides and keyboard/ARIA button semantics.
 */
export class ShapeButton extends P5Element {
  constructor(shape, pInst, label = '', options = {}, overlayManager = null) {
    const svgEl = document.createElementNS(SVG_NS, 'svg');
    super(svgEl, pInst);

    this._shape = shape;
    this._label = typeof label === 'string' ? label : '';
    this._options = options && typeof options === 'object' ? { ...options } : {};
    this._overlayManager = overlayManager;
    this._isHidden = false;
    this._hasExplicitSize = false;

    const btnId = overlayManager
      ? overlayManager.nextButtonId()
      : `${pInst?.canvas?.id || 'p5canvas'}_btn_${++fallbackButtonCounter}`;
    svgEl.id = btnId;
    svgEl.setAttribute('role', 'button');
    svgEl.setAttribute('tabindex', '0');
    svgEl.setAttribute('data-p5-interactive', 'true');
    svgEl.setAttribute('width', '0');
    svgEl.setAttribute('height', '0');
    if (this._label) {
      svgEl.setAttribute('aria-label', this._label);
    }

    svgEl.style.position = 'absolute';
    svgEl.style.left = '0';
    svgEl.style.top = '0';
    svgEl.style.margin = '0';
    svgEl.style.overflow = 'visible';
    svgEl.style.pointerEvents = 'none';
    svgEl.style.cursor =
      this._options.cursor !== undefined ? this._options.cursor : 'pointer';
    svgEl.style.touchAction = 'none';
    svgEl.style.transformOrigin = '0 0';

    if (shape && typeof shape._toSVG === 'function') {
      shape._toSVG({
        hitTarget: true,
        container: svgEl,
        p5: pInst
      });
    }

    if (overlayManager && overlayManager.container) {
      overlayManager.container.appendChild(svgEl);
      overlayManager.buttons.add(this);
    }

    this._keydownHandler = e => {
      if (e.repeat) return;
      if (e.key === 'Enter' || e.key === ' ') {
        if (e.key === ' ') {
          e.preventDefault();
        }
        svgEl.dispatchEvent(
          new MouseEvent('click', { bubbles: false, cancelable: true })
        );
      }
    };
    svgEl.addEventListener('keydown', this._keydownHandler);

    this._updateMeasuredDimensions();
  }

  _updateMeasuredDimensions() {
    if (typeof this.elt.getBBox === 'function') {
      try {
        const box = this.elt.getBBox();
        this.width = box.width;
        this.height = box.height;
        return;
      } catch {
        // Element may not be laid out yet
      }
    }
    const rect =
      typeof this.elt.getBoundingClientRect === 'function'
        ? this.elt.getBoundingClientRect()
        : null;
    this.width = rect ? rect.width : 0;
    this.height = rect ? rect.height : 0;
  }

  id(id) {
    if (typeof id === 'undefined') {
      return this.elt.id;
    }
    this.elt.id = id;
    if (!this._hasExplicitSize) {
      this._updateMeasuredDimensions();
    }
    return this;
  }

  class(c) {
    if (typeof c === 'undefined') {
      return this.elt.getAttribute('class') || '';
    }
    this.elt.setAttribute('class', c);
    return this;
  }

  addClass(c) {
    if (c) {
      for (const cls of String(c).split(/\s+/)) {
        if (cls) this.elt.classList.add(cls);
      }
    }
    return this;
  }

  size(w, h) {
    if (arguments.length === 0) {
      if (!this._hasExplicitSize) {
        this._updateMeasuredDimensions();
      }
      return { width: this.width, height: this.height };
    }
    this._hasExplicitSize = true;
    if (typeof w === 'number') {
      this.elt.style.width = `${w}px`;
      this.width = w;
    }
    if (typeof h === 'number') {
      this.elt.style.height = `${h}px`;
      this.height = h;
    }
    return this;
  }

  child(childNode) {
    if (typeof childNode === 'undefined') {
      return this.elt.childNodes;
    }
    if (childNode && childNode.elt) {
      this.elt.appendChild(childNode.elt);
    } else if (childNode instanceof Element) {
      this.elt.appendChild(childNode);
    }
    return this;
  }

  position(...args) {
    if (args.length === 0) {
      const rect =
        typeof this.elt.getBoundingClientRect === 'function'
          ? this.elt.getBoundingClientRect()
          : { left: 0, top: 0 };
      return { x: rect.left, y: rect.top };
    }
    return this;
  }

  center() {
    return this;
  }

  draggable() {
    return this;
  }

  show() {
    this._isHidden = false;
    this.elt.style.display = '';
    return this;
  }

  hide() {
    this._isHidden = true;
    this.elt.style.display = 'none';
    return this;
  }

  bringToFront() {
    if (this.elt.parentNode) {
      this.elt.parentNode.appendChild(this.elt);
    }
    return this;
  }

  remove() {
    if (this._keydownHandler && this.elt) {
      this.elt.removeEventListener('keydown', this._keydownHandler);
      this._keydownHandler = null;
    }
    if (this._overlayManager) {
      this._overlayManager.buttons.delete(this);
    }
    if (this.elt && this.elt.parentNode) {
      this.elt.parentNode.removeChild(this.elt);
    }
    for (const key of Object.keys(this._events)) {
      if (this._events[key] && this.elt) {
        this.elt.removeEventListener(key, this._events[key]);
      }
      this._events[key] = null;
    }
  }
}

export function getSVGOverlayManager(pInst) {
  if (!pInst) return null;
  if (!pInst._svgOverlayManager) {
    pInst._svgOverlayManager = new SVGOverlayManager(pInst);
  }
  return pInst._svgOverlayManager;
}
