/**
 * @module 3D
 * @for p5
 */

import * as constants from '../core/constants';
import { Graphics } from '../core/p5.Graphics';
import { Renderer } from './p5.Renderer';
import GeometryBuilder from '../webgl/GeometryBuilder';
import { Matrix } from '../math/p5.Matrix';
import { Camera } from '../webgl/p5.Camera';
import { Vector } from '../math/p5.Vector';
import { ShapeBuilder } from '../webgl/ShapeBuilder';
import { GeometryBufferCache } from '../webgl/GeometryBufferCache';
import { filterParamDefaults } from '../image/const';
import { PrimitiveToVerticesConverter } from '../shape/custom_shapes';
import { Color } from '../color/p5.Color';
import { RGB } from '../color/color_constants';
import { Element } from '../dom/p5.Element';
import { Framebuffer } from '../webgl/p5.Framebuffer';
import { DataArray } from '../webgl/p5.DataArray';
import { textCoreConstants } from '../type/textCore';
import { RenderBuffer } from '../webgl/p5.RenderBuffer';
import { Image } from '../image/p5.Image';
import { Texture } from '../webgl/p5.Texture';
import { makeFilterShader } from '../core/filterShaders';
import { getStrokeDefs } from '../webgl/enums';
import { markExperimental } from '../core/experimental';

const { STROKE_CAP_ENUM, STROKE_JOIN_ENUM } = getStrokeDefs(() => '');

// The most RGBA conversions each renderer keeps, and how many of the least
// recently used ones are removed together once it is full. See _colorToRGBA().
const COLOR_CACHE_SIZE = 1000;
const COLOR_CACHE_EVICT = 100;
// When colors rarely repeat, every lookup misses and only adds work. So after
// each COLOR_CACHE_CHECK lookups, if fewer than COLOR_CACHE_MIN_HITS of them
// found a saved result, the cache is skipped for the next COLOR_CACHE_SKIP
// colors before trying again.
const COLOR_CACHE_CHECK = 256;
const COLOR_CACHE_MIN_HITS = 32;
const COLOR_CACHE_SKIP = 2048;

export class Renderer3D extends Renderer {
  constructor(pInst, w, h, isMainCanvas, elt) {
    super(pInst, w, h, isMainCanvas);

    // Create new canvas
    this.canvas = this.elt = elt || document.createElement('canvas');
    this.contextReady = this.setupContext();

    if (this._isMainCanvas) {
      // for pixel method sharing with pimage
      this._pInst._curElement = this;
      this._pInst.canvas = this.canvas;
    } else {
      // hide if offscreen buffer by default
      this.canvas.style.display = 'none';
    }
    this.elt.id = 'defaultCanvas0';
    this.elt.classList.add('p5Canvas');

    // Set and return p5.Element
    this.wrappedElt = new Element(this.elt, this._pInst);

    // Extend renderer with methods of p5.Element with getters
    for (const p of Object.getOwnPropertyNames(Element.prototype)) {
      if (p !== 'constructor' && p[0] !== '_') {
        Object.defineProperty(this, p, {
          get() {
            return this.wrappedElt[p];
          }
        });
      }
    }

    const dimensions = this._adjustDimensions(w, h);
    w = dimensions.adjustedWidth;
    h = dimensions.adjustedHeight;

    this.width = w;
    this.height = h;

    // Set canvas size
    this.elt.width = w * this._pixelDensity;
    this.elt.height = h * this._pixelDensity;
    this.elt.style.width = `${w}px`;
    this.elt.style.height = `${h}px`;
    this._updateViewport();

    // Attach canvas element to DOM
    if (this._pInst._userNode) {
      // user input node case
      this._pInst._userNode.appendChild(this.elt);
    } else {
      //create main element
      if (document.getElementsByTagName('main').length === 0) {
        let m = document.createElement('main');
        document.body.appendChild(m);
      }
      //append canvas to main
      document.getElementsByTagName('main')[0].appendChild(this.elt);
    }

    this.isP3D = true; //lets us know we're in 3d mode

    // When constructing a new Geometry, this will represent the builder
    this.geometryBuilder = undefined;

    // Push/pop state
    this.states.uModelMatrix = new Matrix(4);
    this.states.uViewMatrix = new Matrix(4);
    this.states.uPMatrix = new Matrix(4);

    this.mainCamera = new Camera(this);
    if (!this.states.curCamera) {
      this.states.curCamera = this.mainCamera;
    }
    this.states.uPMatrix.set(this.states.curCamera.projMatrix);
    this.states.uViewMatrix.set(this.states.curCamera.cameraMatrix);

    this.states.enableLighting = false;
    this.states.ambientLightColors = [];
    this.states.specularColors = [1, 1, 1];
    this.states.directionalLightDirections = [];
    this.states.directionalLightDiffuseColors = [];
    this.states.directionalLightSpecularColors = [];
    this.states.pointLightPositions = [];
    this.states.pointLightDiffuseColors = [];
    this.states.pointLightSpecularColors = [];
    this.states.spotLightPositions = [];
    this.states.spotLightDirections = [];
    this.states.spotLightDiffuseColors = [];
    this.states.spotLightSpecularColors = [];
    this.states.spotLightAngle = [];
    this.states.spotLightConc = [];
    this.states.activeImageLight = null;

    this.states.curFillColor = [1, 1, 1, 1];
    this.states.curAmbientColor = [1, 1, 1, 1];
    this.states.curSpecularColor = [0, 0, 0, 0];
    this.states.curEmissiveColor = [0, 0, 0, 0];
    this.states.curStrokeColor = [0, 0, 0, 1];

    // RGBA arrays for colors passed to fill() and stroke(). See
    // _colorToRGBA().
    this._colorRGBACache = new Map();
    this._colorRGBACacheStats = { lookups: 0, hits: 0, skip: 0 };

    this.states.curBlendMode = constants.BLEND;

    this.states._hasSetAmbient = false;
    this.states._useSpecularMaterial = false;
    this.states._useEmissiveMaterial = false;
    this.states._useNormalMaterial = false;
    this.states._useShininess = 1;
    this.states._useMetalness = 0;

    this.states.tint = null;

    this.states.constantAttenuation = 1;
    this.states.linearAttenuation = 0;
    this.states.quadraticAttenuation = 0;

    this.states._currentNormal = new Vector(0, 0, 1);

    this.states.drawMode = constants.FILL;

    this.states._tex = null;
    this.states._specularTex = null;
    this.states._ambientTex = null;
    this.states._shininessTex = null;
    this.states._normalTex = null;
    this.states._normalScale = 1;
    // how to read _normalTex: 0 = tangent-space normal map (rgb is the normal),
    // 1 = bump map (brightness is height, the normal comes from its slope)
    this.states._normalMapMode = 0;
    this.states.textureMode = constants.IMAGE;
    this.states.textureWrapX = constants.CLAMP;
    this.states.textureWrapY = constants.CLAMP;

    // erasing
    this._isErasing = false;

    // simple lines
    this._simpleLines = false;

    // clipping
    this._clipDepths = [];
    this._textContextSavedStack = [];
    this._isClipApplied = false;
    this._stencilTestOn = false;

    this.mixedAmbientLight = [];
    this.mixedSpecularColor = [];

    // p5.framebuffer for this are calculated in getDiffusedTexture function
    this.diffusedTextures = new Map();
    // p5.framebuffer for this are calculated in getSpecularTexture function
    this.specularTextures = new Map();

    this.preEraseBlend = undefined;
    this._cachedFillStyle = [1, 1, 1, 1];
    this._cachedStrokeStyle = [0, 0, 0, 1];
    this._isBlending = false;

    this._useLineColor = false;
    this._useVertexColor = false;

    this.registerEnabled = new Set();

    // Camera
    this.mainCamera._computeCameraDefaultSettings();
    this.mainCamera._setDefaultCamera();

    // FilterCamera
    this.filterCamera = new Camera(this);
    this.filterCamera._computeCameraDefaultSettings();
    this.filterCamera._setDefaultCamera();
    // Information about the previous frame's touch object
    // for executing orbitControl()
    this.prevTouches = [];
    // Velocity variable for use with orbitControl()
    this.zoomVelocity = 0;
    this.rotateVelocity = new Vector(0, 0);
    this.moveVelocity = new Vector(0, 0);
    // Flags for recording the state of zooming, rotation and moving
    this.executeZoom = false;
    this.executeRotateAndMove = false;

    this._drawingFilter = false;
    this._drawingImage = false;

    this.specularShader = undefined;
    this.sphereMapping = undefined;
    this.diffusedShader = undefined;
    this._baseFilterShader = undefined;
    this._defaultLightShader = undefined;
    this._defaultImmediateModeShader = undefined;
    this._defaultNormalShader = undefined;
    this._defaultColorShader = undefined;

    this.states.userFillShader = undefined;
    this.states.userStrokeShader = undefined;
    this.states.userImageShader = undefined;

    this.states.curveDetail = 1 / 4;

    // Used by beginShape/endShape functions to construct a p5.Geometry
    this.shapeBuilder = new ShapeBuilder(this);

    this._largeTessellationAcknowledged = false;

    this.geometryBufferCache = new GeometryBufferCache(this);

    this.curStrokeCap = constants.ROUND;
    this.curStrokeJoin = constants.ROUND;

    // map of texture sources to textures created in this gl context via this.getTexture(src)
    this.textures = new Map();

    // set of framebuffers in use
    this.framebuffers = new Set();
    // stack of active framebuffers
    this.activeFramebuffers = [];

    // for post processing step
    this.states.filterShader = undefined;
    this.filterLayer = undefined;
    this.filterLayerTemp = undefined;
    this.defaultFilterShaders = {};

    this.fontInfos = {};

    this._curShader = undefined;
    this.drawShapeCount = 1;
    // Set by the instances() wrapper; undefined means "no instancing".
    this._instanceCount = undefined;

    this.scratchMat3 = new Matrix(3);

    // Whether or not to remove degenerate faces from geometry. This is usually
    // set to false for performance.
    this._validateFaces = false;

    this.buffers = {
      fill: [
        new RenderBuffer(
          3,
          'vertices',
          'vertexBuffer',
          'aPosition',
          this,
          this._vToNArray
        ),
        new RenderBuffer(
          3,
          'vertexNormals',
          'normalBuffer',
          'aNormal',
          this,
          this._vToNArray
        ),
        new RenderBuffer(
          4,
          'vertexColors',
          'colorBuffer',
          'aVertexColor',
          this
        ).default(geometry =>
          geometry.vertices.flatMap(() => [-1, -1, -1, -1])
        ),
        new RenderBuffer(
          3,
          'vertexAmbients',
          'ambientBuffer',
          'aAmbientColor',
          this
        ),
        new RenderBuffer(2, 'uvs', 'uvBuffer', 'aTexCoord', this, arr =>
          arr.flat()
        ),
        // surface tangents for normal mapping. [x, y, z, handedness] per vertex.
        // only computed for models with a normal map, and only read by the map
        // shader variant; defaults to a dummy so the attribute stays valid.
        new RenderBuffer(
          4,
          'vertexTangents',
          'tangentBuffer',
          'aTangent',
          this
        ).default(geometry => geometry.vertices.flatMap(() => [0, 0, 0, 1]))
      ],
      stroke: [
        new RenderBuffer(
          4,
          'lineVertexColors',
          'lineColorBuffer',
          'aVertexColor',
          this
        ).default(geometry =>
          geometry.lineVertices.flatMap(() => [-1, -1, -1, -1])
        ),
        new RenderBuffer(
          3,
          'lineVertices',
          'lineVerticesBuffer',
          'aPosition',
          this
        ),
        new RenderBuffer(
          3,
          'lineTangentsIn',
          'lineTangentsInBuffer',
          'aTangentIn',
          this
        ),
        new RenderBuffer(
          3,
          'lineTangentsOut',
          'lineTangentsOutBuffer',
          'aTangentOut',
          this
        ),
        new RenderBuffer(1, 'lineSides', 'lineSidesBuffer', 'aSide', this)
      ],
      text: [
        new RenderBuffer(
          3,
          'vertices',
          'vertexBuffer',
          'aPosition',
          this,
          this._vToNArray
        ),
        new RenderBuffer(2, 'uvs', 'uvBuffer', 'aTexCoord', this, arr =>
          arr.flat()
        )
      ],
      user: []
    };
  }

  //This is helper function to reset the context anytime the attributes
  //are changed with setAttributes()

  async _resetContext(options, callback, ctor = Renderer3D) {
    const w = this.width;
    const h = this.height;
    const defaultId = this.canvas.id;
    const isPGraphics = this._pInst instanceof Graphics;

    // Preserve existing position and styles before recreation
    const prevStyle = {
      position: this.canvas.style.position,
      top: this.canvas.style.top,
      left: this.canvas.style.left
    };

    if (isPGraphics) {
      // Handle PGraphics: remove and recreate the canvas
      const pg = this._pInst;
      pg.canvas.parentNode.removeChild(pg.canvas);
      pg.canvas = document.createElement('canvas');
      const node = pg._pInst._userNode || document.body;
      node.appendChild(pg.canvas);
      Element.call(pg, pg.canvas, pg._pInst);
      // Restore previous width and height
      pg.width = w;
      pg.height = h;
    } else {
      // Handle main canvas: remove and recreate it
      let c = this.canvas;
      if (c) {
        c.parentNode.removeChild(c);
      }
      c = document.createElement('canvas');
      c.id = defaultId;
      // Attach the new canvas to the correct parent node
      if (this._pInst._userNode) {
        this._pInst._userNode.appendChild(c);
      } else {
        document.body.appendChild(c);
      }
      this._pInst.canvas = c;
      this.canvas = c;

      // Restore the saved position
      this.canvas.style.position = prevStyle.position;
      this.canvas.style.top = prevStyle.top;
      this.canvas.style.left = prevStyle.left;
    }

    const renderer = new ctor(
      this._pInst,
      w,
      h,
      !isPGraphics,
      this._pInst.canvas
    );
    this._pInst._renderer = renderer;

    renderer._applyDefaults();

    if (renderer.contextReady) {
      await renderer.contextReady;
    }

    if (typeof callback === 'function') {
      //setTimeout with 0 forces the task to the back of the queue, this ensures that
      //we finish switching out the renderer
      setTimeout(() => {
        callback.apply(window._renderer, options);
      }, 0);
    }
  }

  //////////////////////////////////////////////
  // Geometry Building
  //////////////////////////////////////////////

  /**
   * Starts creating a new p5.Geometry. Subsequent shapes drawn will be added
   * to the geometry and then returned when
   * <a href="#/p5/endGeometry">endGeometry()</a> is called. One can also use
   * <a href="#/p5/buildGeometry">buildGeometry()</a> to pass a function that
   * draws shapes.
   *
   * If you need to draw complex shapes every frame which don't change over time,
   * combining them upfront with `beginGeometry()` and `endGeometry()` and then
   * drawing that will run faster than repeatedly drawing the individual pieces.
   * @private
   */
  beginGeometry() {
    if (this.geometryBuilder) {
      throw new Error(
        'It looks like `beginGeometry()` is being called while another p5.Geometry is already being build.'
      );
    }
    this.geometryBuilder = new GeometryBuilder(this);
    this.geometryBuilder.prevFillColor = this.states.fillColor;
    this.fill(new Color([-1, -1, -1, -1]));
  }

  /**
   * Finishes creating a new <a href="#/p5.Geometry">p5.Geometry</a> that was
   * started using <a href="#/p5/beginGeometry">beginGeometry()</a>. One can also
   * use <a href="#/p5/buildGeometry">buildGeometry()</a> to pass a function that
   * draws shapes.
   * @private
   *
   * @returns {p5.Geometry} The model that was built.
   */
  endGeometry() {
    if (!this.geometryBuilder) {
      throw new Error(
        'Make sure you call beginGeometry() before endGeometry()!'
      );
    }
    const geometry = this.geometryBuilder.finish();
    if (this.geometryBuilder.prevFillColor) {
      this.fill(this.geometryBuilder.prevFillColor);
    } else {
      this.noFill();
    }
    this.geometryBuilder = undefined;
    return geometry;
  }

  /**
   * Creates a new <a href="#/p5.Geometry">p5.Geometry</a> that contains all
   * the shapes drawn in a provided callback function. The returned combined shape
   * can then be drawn all at once using <a href="#/p5/model">model()</a>.
   *
   * If you need to draw complex shapes every frame which don't change over time,
   * combining them with `buildGeometry()` once and then drawing that will run
   * faster than repeatedly drawing the individual pieces.
   *
   * @param {Function} callback A function that draws shapes.
   * @returns {p5.Geometry} The model that was built from the callback function.
   */
  buildGeometry(callback) {
    this.beginGeometry();
    callback();
    return this.endGeometry();
  }

  //////////////////////////////////////////////
  // Shape drawing
  //////////////////////////////////////////////

  beginShape(...args) {
    super.beginShape(...args);
    // TODO remove when shape refactor is complete
    // this.shapeBuilder.beginShape(...args);
  }

  curveDetail(d) {
    if (d === undefined) {
      return this.states.curveDetail;
    } else {
      this.states.setValue('curveDetail', d);
    }
  }

  drawShape(shape) {
    const visitor = new PrimitiveToVerticesConverter({
      curveDetail: this.states.curveDetail
    });
    shape.accept(visitor);
    this.shapeBuilder.constructFromContours(shape, visitor.contours);

    if (this.geometryBuilder) {
      this.geometryBuilder.addImmediate(
        this.shapeBuilder.geometry,
        this.shapeBuilder.shapeMode,
        { validateFaces: this._validateFaces }
      );
    } else if (this.states.fillColor || this.states.strokeColor) {
      this._drawGeometry(this.shapeBuilder.geometry, {
        mode: this.shapeBuilder.shapeMode,
        count: this.drawShapeCount
      });
    }
    this.drawShapeCount = 1;
  }

  endShape(mode, count) {
    this.drawShapeCount = count ?? this._instanceCount ?? 1;
    super.endShape(mode, count);
  }

  vertexProperty(...args) {
    this.currentShape.vertexProperty(...args);
  }

  normal(xorv, y, z) {
    if (xorv instanceof Vector) {
      this.states.setValue('_currentNormal', xorv);
    } else {
      this.states.setValue('_currentNormal', new Vector(xorv, y, z));
    }
    this.updateShapeVertexProperties();
  }

  model(model, count) {
    count = count ?? this._instanceCount ?? 1;
    if (model.vertices.length > 0 ||  model.parts.some(part => part.vertices.length > 0)) {
      if (this.geometryBuilder) {
        this.geometryBuilder.addRetained(model);
      } else {
        for (const part of model.parts) {
          if (!this.geometryInHash(part.gid)) {
            if (part.edges.length > 0) {
              part._edgesToVertices(this);
            }
            this._getOrMakeCachedBuffers(part);
          }
        }

        this._drawGeometry(model, { count });
      }
    }
  }

  _getOrMakeCachedBuffers(geometry) {
    return this.geometryBufferCache.ensureCached(geometry);
  }

  //////////////////////////////////////////////
  // Rendering
  //////////////////////////////////////////////

  _drawGeometry(geometry, { mode = constants.TRIANGLES, count = 1 } = {}) {
    for (const propName in geometry.userVertexProperties) {
      const prop = geometry.userVertexProperties[propName];
      this.buffers.user.push(
        new RenderBuffer(
          prop.getDataSize(),
          prop.getSrcName(),
          prop.getDstName(),
          prop.getName(),
          this
        )
      );
    }

    if (
      this.states.fillColor &&
      ![constants.LINES, constants.POINTS].includes(mode)
    ) {
      // draw every part. a geometry always has at least one part (the
      // constructor makes it its own single part when nothing else does), so no
      // fallback is needed. a part with no material state draws straight;
      // multi-material parts apply their own material around the draw.
      for (const part of geometry.parts) {
        if (part.vertices.length < 3) continue;
        const state = part.partState;
        // fill/ambientColor/specularColor are arrays and texture is a p5.Image,
        // so they're truthy when set; shininess is a number where 0 is valid.
        // `!= null` keeps every field consistent and treats a 0 as present.
        const hasMaterial =
          state &&
          (state.fill != null ||
            state.texture != null ||
            state.ambientColor != null ||
            state.specularColor != null ||
            state.shininess != null ||
            state.specularTexture != null ||
            state.ambientTexture != null ||
            state.shininessTexture != null);
        if (hasMaterial) {
          this.push();
          this._applyPartState(state);
          this._drawFills(part, { mode, count });
          this.pop();
        } else {
          this._drawFills(part, { mode, count });
        }
      }
    }

    if (this.states.strokeColor) {
      for (const part of geometry.parts) {
        if (part.lineVertices.length > 0) {
          this._drawStrokes(part, { count });
        }
      }
    }

    this.buffers.user = [];
  }

  _drawFills(geometry, { count, mode } = {}) {
    this._useVertexColor =
      geometry.vertexColors.length > 0 && !geometry.vertexColors.isDefault;

    // a normal map needs per-vertex tangents. loaded models compute them at load,
    // but geometry drawn with normalTexture() (built shapes, immediate mode) won't
    // have them, so build them on demand once (cached on the geometry).
    if (
      this.states._normalTex &&
      geometry.computeTangents &&
      (!geometry.vertexTangents || geometry.vertexTangents.length === 0) &&
      geometry.uvs.length > 0 &&
      geometry.vertexNormals.length > 0
    ) {
      geometry.computeTangents();
    }

    const shader =
      !this._drawingFilter && this.states.userFillShader
        ? this.states.userFillShader
        : this._getFillShader();
    shader.bindShader('fill');
    this._setGlobalUniforms(shader);
    this._setFillUniforms(shader);
    shader.bindTextures();

    for (const buff of this.buffers.fill) {
      buff._prepareBuffer(geometry, shader);
    }
    this._prepareUserAttributes(geometry, shader);
    this._disableRemainingAttributes(shader);

    this._applyColorBlend(
      this.states.curFillColor,
      geometry.hasFillTransparency()
    );

    this._drawBuffers(geometry, { mode, count });

    shader.unbindShader();
  }

  // apply a part's material to the renderer before it's drawn. only non-null
  // fields are set, so an empty part state leaves the uniforms untouched.
  _applyPartState(partState) {
    if (!partState) return;
    if (partState.fill) {
      // fill is always [r, g, b, a] in 0..1, so it maps straight onto
      // curFillColor (same shape/range as the array fill() sets).
      this.states.setValue('curFillColor', partState.fill);
    }
    if (partState.texture) {
      this.states.setValue('_tex', partState.texture);
      this.states.setValue('drawMode', constants.TEXTURE);
    }
    if (partState.ambientColor) {
      this.states.setValue('curAmbientColor', partState.ambientColor);
      this.states.setValue('_hasSetAmbient', true);
    }
    if (partState.ambientTexture) {
      // an ambient map modulates the ambient term, so make sure it is on
      this.states.setValue('_ambientTex', partState.ambientTexture);
      this.states.setValue('_hasSetAmbient', true);
    }
    if (partState.specularColor) {
      this.states.setValue('curSpecularColor', partState.specularColor);
      this.states.setValue('_useSpecularMaterial', true);
    }
    if (partState.specularTexture) {
      // a specular map modulates the specular term, so make sure that term is on
      this.states.setValue('_specularTex', partState.specularTexture);
      this.states.setValue('_useSpecularMaterial', true);
    }
    if (partState.shininess != null) {
      this.states.setValue('_useShininess', partState.shininess);
    }
    if (partState.shininessTexture) {
      this.states.setValue('_shininessTex', partState.shininessTexture);
    }
    if (partState.normalTexture) {
      this.states.setValue('_normalTex', partState.normalTexture);
      if (partState.normalScale != null) {
        this.states.setValue('_normalScale', partState.normalScale);
      }
      this.states.setValue('_normalMapMode', partState.normalMapMode ?? 0);
    }
  }

  _drawStrokes(geometry, { count } = {}) {
    this._useLineColor = geometry.vertexStrokeColors.length > 0;

    const shader = this._getStrokeShader();
    shader.bindShader('stroke');
    this._setGlobalUniforms(shader);
    this._setStrokeUniforms(shader);
    shader.bindTextures();

    for (const buff of this.buffers.stroke) {
      buff._prepareBuffer(geometry, shader);
    }
    this._prepareUserAttributes(geometry, shader);
    this._disableRemainingAttributes(shader);

    this._applyColorBlend(
      this.states.curStrokeColor,
      geometry.hasStrokeTransparency()
    );

    this._drawBuffers(geometry, { count });

    shader.unbindShader();
  }

  _prepareUserAttributes(geometry, shader) {
    for (const buff of this.buffers.user) {
      if (!this._pInst.constructor.disableFriendleErrors) {
        // Check for the right data size
        const prop = geometry.userVertexProperties[buff.attr];
        if (prop) {
          const adjustedLength = prop.getSrcArray().length / prop.getDataSize();
          if (adjustedLength > geometry.vertices.length) {
            this._pInst.constructor._friendlyError(
              `One of the geometries has a custom vertex property '${prop.getName()}' with more values than vertices. This is probably caused by directly using the Geometry.vertexProperty() method.`,
              'vertexProperty()'
            );
          } else if (adjustedLength < geometry.vertices.length) {
            this._pInst.constructor._friendlyError(
              `One of the geometries has a custom vertex property '${prop.getName()}' with fewer values than vertices. This is probably caused by directly using the Geometry.vertexProperty() method.`,
              'vertexProperty()'
            );
          }
        }
      }
      buff._prepareBuffer(geometry, shader);
    }
  }

  _drawGeometryScaled(model, scaleX, scaleY, scaleZ) {
    const count = this._instanceCount || 1;
    let originalModelMatrix = this.states.uModelMatrix;
    this.states.setValue('uModelMatrix', this.states.uModelMatrix.clone());
    try {
      this.states.uModelMatrix.scale(scaleX, scaleY, scaleZ);

      if (this.geometryBuilder) {
        this.geometryBuilder.addRetained(model);
      } else {
        this._drawGeometry(model, { count });
      }
    } finally {
      this.states.setValue('uModelMatrix', originalModelMatrix);
    }
  }

  _update() {
    // reset model view and apply initial camera transform
    // (containing only look at info; no projection).
    this.states.setValue('uModelMatrix', this.states.uModelMatrix.clone());
    this.states.uModelMatrix.reset();
    this.states.setValue('uViewMatrix', this.states.uViewMatrix.clone());
    this.states.uViewMatrix.set(this.states.curCamera.cameraMatrix);

    // reset light data for new frame.

    this.states.setValue('ambientLightColors', []);
    this.states.setValue('specularColors', [1, 1, 1]);

    this.states.setValue('directionalLightDirections', []);
    this.states.setValue('directionalLightDiffuseColors', []);
    this.states.setValue('directionalLightSpecularColors', []);

    this.states.setValue('pointLightPositions', []);
    this.states.setValue('pointLightDiffuseColors', []);
    this.states.setValue('pointLightSpecularColors', []);

    this.states.setValue('spotLightPositions', []);
    this.states.setValue('spotLightDirections', []);
    this.states.setValue('spotLightDiffuseColors', []);
    this.states.setValue('spotLightSpecularColors', []);
    this.states.setValue('spotLightAngle', []);
    this.states.setValue('spotLightConc', []);

    this.states.setValue('enableLighting', false);

    //reset tint value for new frame
    this.states.setValue('tint', new Color([1, 1, 1, 1]));

    //Clear depth every frame
    this._resetBuffersBeforeDraw();
  }

  background(...args) {
    const a0 = args[0];

    const isImageLike =
      a0 != null &&
      typeof a0 === 'object' &&
      typeof a0.width === 'number' &&
      typeof a0.height === 'number' &&
      (a0.canvas != null || a0.elt != null);

    // WEBGL / 3D: support background(image-like)
    if (isImageLike) {
      this._pInst.clear();
      this._pInst.push();
      this._pInst.resetMatrix();
      this._pInst.imageMode(constants.CENTER);
      this._pInst.image(a0, 0, 0, this._pInst.width, this._pInst.height);
      this._pInst.pop();
      return;
    }

    // Default: background(color)
    const _col = this._pInst.color(...args);
    this.clear(..._col._getRGBA());
  }

  //////////////////////////////////////////////
  // Positioning
  //////////////////////////////////////////////

  get uModelMatrix() {
    return this.states.uModelMatrix;
  }

  get uViewMatrix() {
    return this.states.uViewMatrix;
  }

  get uPMatrix() {
    return this.states.uPMatrix;
  }

  get uMVMatrix() {
    const m = this.uModelMatrix.copy();
    m.mult(this.uViewMatrix);
    return m;
  }

  /**
   * Get a matrix from world-space to screen-space
   */
  getWorldToScreenMatrix() {
    const modelMatrix = this.states.uModelMatrix;
    const viewMatrix = this.states.uViewMatrix;
    const projectionMatrix = this.states.uPMatrix;
    const projectedToScreenMatrix = new Matrix(4);
    projectedToScreenMatrix.scale(this.width, this.height, 1);
    projectedToScreenMatrix.translate([0.5, 0.5, 0.5]);
    projectedToScreenMatrix.scale(0.5, -0.5, 0.5);

    const modelViewMatrix = modelMatrix.copy().mult(viewMatrix);
    const modelViewProjectionMatrix = modelViewMatrix.mult(projectionMatrix);
    const worldToScreenMatrix = modelViewProjectionMatrix.mult(
      projectedToScreenMatrix
    );
    return worldToScreenMatrix;
  }

  //////////////////////////////////////////////
  // COLOR
  //////////////////////////////////////////////
  /**
   * Basic fill material for geometry with a given color
   * @param  {Number|Number[]|String|p5.Color} v1  gray value,
   * red or hue value (depending on the current color mode),
   * or color Array, or CSS color string
   * @param  {Number}            [v2] green or saturation value
   * @param  {Number}            [v3] blue or brightness value
   * @param  {Number}            [a]  opacity
   * @chainable
   * @example
   * function setup() {
   *   createCanvas(200, 200, WEBGL);
   * }
   *
   * function draw() {
   *   background(0);
   *   noStroke();
   *   fill(100, 100, 240);
   *   rotateX(frameCount * 0.01);
   *   rotateY(frameCount * 0.01);
   *   box(75, 75, 75);
   * }
   *
   * @alt
   * black canvas with purple cube spinning
   */
  fill(...args) {
    super.fill(...args);
    //see material.js for more info on color blending in webgl
    // const color = fn.color.apply(this._pInst, arguments);
    const color = this.states.fillColor;
    this.states.setValue('curFillColor', this._colorToRGBA(color));
    this.states.setValue('drawMode', constants.FILL);
    this.states.setValue('_useNormalMaterial', false);
    this.states.setValue('_tex', null);
  }

  /**
   * Basic stroke material for geometry with a given color
   * @param  {Number|Number[]|String|p5.Color} v1  gray value,
   * red or hue value (depending on the current color mode),
   * or color Array, or CSS color string
   * @param  {Number}            [v2] green or saturation value
   * @param  {Number}            [v3] blue or brightness value
   * @param  {Number}            [a]  opacity
   * @example
   * function setup() {
   *   createCanvas(200, 200, WEBGL);
   * }
   *
   * function draw() {
   *   background(0);
   *   stroke(240, 150, 150);
   *   fill(100, 100, 240);
   *   rotateX(frameCount * 0.01);
   *   rotateY(frameCount * 0.01);
   *   box(75, 75, 75);
   * }
   *
   * @alt
   * black canvas with purple cube with pink outline spinning
   */
  stroke(...args) {
    super.stroke(...args);
    // const color = fn.color.apply(this._pInst, arguments);
    const color = this.states.strokeColor;
    this.states.setValue('curStrokeColor', this._colorToRGBA(color));
  }

  // Returns the color as an RGBA array with values from 0 to 1. Converting a
  // color that isn't in RGB mode is slow, so results are saved by the color's
  // values, which also lets new p5.Color objects with the same values reuse
  // them. RGB colors only need a copy of their values, which is cheaper than
  // looking up a saved result, so they skip this. Changing a color with
  // setRed(), setAlpha() etc. changes its values, so it never matches an
  // outdated result. Once there are COLOR_CACHE_SIZE results, the
  // COLOR_CACHE_EVICT least recently used ones are removed. A copy is
  // returned each time so no two states share the same array.
  _colorToRGBA(color) {
    if (color.mode === RGB) {
      return color._array;
    }
    const stats = this._colorRGBACacheStats;
    if (stats.skip > 0) {
      stats.skip--;
      return color._array;
    }
    const { space, coords, alpha } = color._color;
    const key = `${space.id},${coords[0]},${coords[1]},${coords[2]},${alpha}`;
    const cache = this._colorRGBACache;
    let rgba = cache.get(key);
    if (rgba === undefined) {
      rgba = color._array;
      if (cache.size >= COLOR_CACHE_SIZE) {
        // A Map keeps keys in the order they were added, so the first ones
        // are the least recently used. Removing several at once is much
        // faster than removing one on every call.
        let count = COLOR_CACHE_EVICT;
        for (const oldKey of cache.keys()) {
          cache.delete(oldKey);
          if (--count === 0) break;
        }
      }
    } else {
      stats.hits++;
      // Remove and add it again to mark it as the most recently used
      cache.delete(key);
    }
    cache.set(key, rgba);
    if (++stats.lookups === COLOR_CACHE_CHECK) {
      if (stats.hits < COLOR_CACHE_MIN_HITS) {
        stats.skip = COLOR_CACHE_SKIP;
      }
      stats.lookups = 0;
      stats.hits = 0;
    }
    return rgba.slice();
  }

  getCommonVertexProperties() {
    return {
      ...super.getCommonVertexProperties(),
      stroke: this.states.strokeColor,
      fill: this.states.fillColor,
      normal: this.states._currentNormal
    };
  }

  getSupportedIndividualVertexProperties() {
    return {
      textureCoordinates: true
    };
  }

  strokeCap(cap) {
    this.curStrokeCap = cap;
  }

  strokeJoin(join) {
    this.curStrokeJoin = join;
  }
  getFilterLayer() {
    if (!this.filterLayer) {
      this.filterLayer = new Framebuffer(this);
    }
    return this.filterLayer;
  }
  getFilterLayerTemp() {
    if (!this.filterLayerTemp) {
      this.filterLayerTemp = new Framebuffer(this);
    }
    return this.filterLayerTemp;
  }
  matchSize(fboToMatch, target) {
    if (
      fboToMatch.width !== target.width ||
      fboToMatch.height !== target.height
    ) {
      fboToMatch.resize(target.width, target.height);
    }

    if (fboToMatch.pixelDensity() !== target.pixelDensity()) {
      fboToMatch.pixelDensity(target.pixelDensity());
    }
  }
  filter(...args) {
    let fbo = this.getFilterLayer();

    // use internal shader for filter constants BLUR, INVERT, etc
    let filterParameter = undefined;
    let operation = undefined;
    if (typeof args[0] === 'string') {
      operation = args[0];
      let useDefaultParam =
        operation in filterParamDefaults && args[1] === undefined;
      filterParameter = useDefaultParam
        ? filterParamDefaults[operation]
        : args[1];

      // Create and store shader for constants once on initial filter call.
      // Need to store multiple in case user calls different filters,
      // eg. filter(BLUR) then filter(GRAY)
      if (!(operation in this.defaultFilterShaders)) {
        this.defaultFilterShaders[operation] = this._makeFilterShader(
          fbo.renderer,
          operation
        );
      }
      this.states.setValue(
        'filterShader',
        this.defaultFilterShaders[operation]
      );
    }
    // use custom user-supplied shader
    else {
      this.states.setValue('filterShader', args[0]);
    }

    // Setting the target to the framebuffer when applying a filter to a framebuffer.

    const target = this.activeFramebuffer() || this;

    // Resize the framebuffer 'fbo' and adjust its pixel density if it doesn't match the target.
    this.matchSize(fbo, target);

    fbo.draw(() => this.clear()); // prevent undesirable feedback effects accumulating secretly.

    let texelSize = [
      1 / (target.width * target.pixelDensity()),
      1 / (target.height * target.pixelDensity())
    ];

    // apply blur shader with multiple passes.
    if (operation === constants.BLUR) {
      // Treating 'tmp' as a framebuffer.
      const tmp = this.getFilterLayerTemp();
      // Resize the framebuffer 'tmp' and adjust its pixel density if it doesn't match the target.
      this.matchSize(tmp, target);
      // setup
      this.push();
      this.states.setValue('strokeColor', null);
      this.blendMode(constants.BLEND);

      // draw main to temp buffer
      this.shader(this.states.filterShader);
      this.states.filterShader.setUniform('texelSize', texelSize);
      this.states.filterShader.setUniform('canvasSize', [
        target.width,
        target.height
      ]);
      this.states.filterShader.setUniform(
        'radius',
        Math.max(1, filterParameter)
      );

      // Horiz pass: draw `target` to `tmp`
      tmp.draw(() => {
        this.states.filterShader.setUniform('direction', [1, 0]);
        this.states.filterShader.setUniform('tex0', target);
        this.clear();
        this.shader(this.states.filterShader);
        this.noLights();
        this.plane(target.width, target.height);
      });

      // Vert pass: draw `tmp` to `fbo`
      fbo.draw(() => {
        this.states.filterShader.setUniform('direction', [0, 1]);
        this.states.filterShader.setUniform('tex0', tmp);
        this.clear();
        this.shader(this.states.filterShader);
        this.noLights();
        this.plane(target.width, target.height);
      });

      this.pop();
    }
    // every other non-blur shader uses single pass
    else {
      fbo.draw(() => {
        this.states.setValue('strokeColor', null);
        this.blendMode(constants.BLEND);
        this.shader(this.states.filterShader);
        this.states.filterShader.setUniform('tex0', target);
        this.states.filterShader.setUniform('texelSize', texelSize);
        this.states.filterShader.setUniform('canvasSize', [
          target.width,
          target.height
        ]);
        // filterParameter uniform only used for POSTERIZE, and THRESHOLD
        // but shouldn't hurt to always set
        this.states.filterShader.setUniform('filterParameter', filterParameter);
        this.noLights();
        this.plane(target.width, target.height);
      });
    }
    // draw fbo contents onto main renderer.
    this.push();
    this.states.setValue('strokeColor', null);
    this.clear();
    this.push();
    this.states.setValue('imageMode', constants.CORNER);
    this.blendMode(constants.BLEND);
    target.filterCamera._resize();
    this.setCamera(target.filterCamera);
    this.resetMatrix();
    this._drawingFilter = true;
    this.image(
      fbo,
      0,
      0,
      fbo.width,
      fbo.height,
      -target.width / 2,
      -target.height / 2,
      target.width,
      target.height
    );
    this._drawingFilter = false;
    this.clearDepth();
    this.pop();
    this.pop();
  }

  colorField(fieldShader) {
    // Draws into whatever is currently being drawn to (the canvas, or the
    // active framebuffer). Unlike filter(), nothing is read back from the
    // target, so no intermediate framebuffer is needed.
    const target = this.activeFramebuffer() || this;
    this.push();
    this.states.setValue('strokeColor', null);
    // The plane is skipped when there's no fill color (e.g. after noFill())
    this.fill(0);
    target.filterCamera._resize();
    this.setCamera(target.filterCamera);
    this.resetMatrix();
    this.clearDepth();
    this.noLights();
    this.shader(fieldShader);
    this.plane(target.width, target.height);
    // Don't let the full-screen plane affect geometry drawn afterwards
    this.clearDepth();
    this.pop();
  }

  // Pass this off to the host instance so that we can treat a renderer and a
  // framebuffer the same in filter()

  pixelDensity(newDensity) {
    if (newDensity) {
      return this._pInst.pixelDensity(newDensity);
    }
    return this._pInst.pixelDensity();
  }

  blendMode(mode) {
    if (
      mode === constants.DARKEST ||
      mode === constants.LIGHTEST ||
      mode === constants.ADD ||
      mode === constants.BLEND ||
      mode === constants.SUBTRACT ||
      mode === constants.SCREEN ||
      mode === constants.EXCLUSION ||
      mode === constants.REPLACE ||
      mode === constants.MULTIPLY ||
      mode === constants.REMOVE
    )
      this.states.setValue('curBlendMode', mode);
    else if (
      mode === constants.BURN ||
      mode === constants.OVERLAY ||
      mode === constants.HARD_LIGHT ||
      mode === constants.SOFT_LIGHT ||
      mode === constants.DODGE
    ) {
      console.warn(
        'BURN, OVERLAY, HARD_LIGHT, SOFT_LIGHT, and DODGE only work for blendMode in 2D mode.'
      );
    }
  }

  erase(opacityFill, opacityStroke) {
    if (!this._isErasing) {
      this.preEraseBlend = this.states.curBlendMode;
      this._isErasing = true;
      this.blendMode(constants.REMOVE);
      this._cachedFillStyle = this.states.curFillColor.slice();
      this.states.setValue('curFillColor', [1, 1, 1, opacityFill / 255]);
      this._cachedStrokeStyle = this.states.curStrokeColor.slice();
      this.states.setValue('curStrokeColor', [1, 1, 1, opacityStroke / 255]);
    }
  }

  noErase() {
    if (this._isErasing) {
      // Restore colors
      this.states.setValue('curFillColor', this._cachedFillStyle.slice());
      this.states.setValue('curStrokeColor', this._cachedStrokeStyle.slice());
      // Restore blend mode
      this.states.setValue('curBlendMode', this.preEraseBlend);
      this.blendMode(this.preEraseBlend);
      // Ensure that _applyBlendMode() sets preEraseBlend back to the original blend mode
      this._isErasing = false;
      this._applyBlendMode();
    }
  }

  _applyBlendMode() {
    // By default, a noop
  }

  drawTarget() {
    return this.activeFramebuffers[this.activeFramebuffers.length - 1] || this;
  }

  beginClip(options = {}) {
    super.beginClip(options);

    this.drawTarget()._isClipApplied = true;

    this._applyClip();

    this.push();
    this.resetShader();
    if (this.states.fillColor) this.fill(0, 0);
    if (this.states.strokeColor) this.stroke(0, 0);
  }

  endClip() {
    this.pop();

    this._unapplyClip();

    // Mark the depth at which the clip has been applied so that we can clear it
    // when we pop past this depth
    this._clipDepths.push(this._pushPopDepth);

    super.endClip();
  }

  _clearClip() {
    this._clearClipBuffer();
    if (this._clipDepths.length > 0) {
      this._clipDepths.pop();
    }
    this.drawTarget()._isClipApplied = false;
  }

  /**
   * @private
   * @returns {p5.Framebuffer} A p5.Framebuffer set to match the size and settings
   * of the renderer's canvas. It will be created if it does not yet exist, and
   * reused if it does.
   */
  _getTempFramebuffer() {
    if (!this._tempFramebuffer) {
      this._tempFramebuffer = new Framebuffer(this, {
        format: constants.UNSIGNED_BYTE,
        useDepth: this._pInst._glAttributes.depth,
        depthFormat: constants.UNSIGNED_INT,
        antialias: this._pInst._glAttributes.antialias
      });
    }
    return this._tempFramebuffer;
  }

  //////////////////////////////////////////////
  // HASH | for geometry
  //////////////////////////////////////////////

  geometryInHash(gid) {
    return this.geometryBufferCache.isCached(gid);
  }

  /**
   * [resize description]
   * @private
   * @param  {Number} w [description]
   * @param  {Number} h [description]
   */
  resize(w, h) {
    super.resize(w, h);

    // save canvas properties
    const props = {};
    for (const key in this.drawingContext) {
      const val = this.drawingContext[key];
      if (typeof val !== 'object' && typeof val !== 'function') {
        props[key] = val;
      }
    }

    const dimensions = this._adjustDimensions(w, h);
    w = dimensions.adjustedWidth;
    h = dimensions.adjustedHeight;

    this.width = w;
    this.height = h;

    this.canvas.width = w * this._pixelDensity;
    this.canvas.height = h * this._pixelDensity;
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this._updateViewport();
    this._updateSize();

    this.mainCamera._resize();
    if (this.states.curCamera !== this.mainCamera) {
      this.states.curCamera._resize();
    }

    //resize pixels buffer
    if (typeof this.pixels !== 'undefined') {
      this._createPixelsArray();
    }

    for (const framebuffer of this.framebuffers) {
      // Notify framebuffers of the resize so that any auto-sized framebuffers
      // can also update their size
      this.flushDraw?.();
      framebuffer._canvasSizeChanged();
    }
    this.flushDraw?.();

    // reset canvas properties
    for (const savedKey in props) {
      try {
        this.drawingContext[savedKey] = props[savedKey];
      } catch {
        // ignore read-only property errors
      }
    }
  }

  applyMatrix(a, b, c, d, e, f) {
    this.states.setValue('uModelMatrix', this.states.uModelMatrix.clone());
    if (arguments.length === 16) {
      // this.states.uModelMatrix.apply(arguments);
      Matrix.prototype.apply.apply(this.states.uModelMatrix, arguments);
    } else {
      this.states.uModelMatrix.apply([
        a,
        b,
        0,
        0,
        c,
        d,
        0,
        0,
        0,
        0,
        1,
        0,
        e,
        f,
        0,
        1
      ]);
    }
  }

  /**
   * [translate description]
   * @private
   * @param  {Number} x [description]
   * @param  {Number} y [description]
   * @param  {Number} z [description]
   * @chainable
   * @todo implement handle for components or vector as args
   */
  translate(x, y, z) {
    if (x instanceof Vector) {
      z = x.z;
      y = x.y;
      x = x.x;
    }
    this.states.setValue('uModelMatrix', this.states.uModelMatrix.clone());
    this.states.uModelMatrix.translate([x, y, z]);
    return this;
  }

  /**
   * Scales the Model View Matrix by a vector
   * @private
   * @param  {Number | p5.Vector | Array} x [description]
   * @param  {Number} [y] y-axis scalar
   * @param  {Number} [z] z-axis scalar
   * @chainable
   */
  scale(x, y, z) {
    this.states.setValue('uModelMatrix', this.states.uModelMatrix.clone());
    this.states.uModelMatrix.scale(x, y, z);
    return this;
  }

  rotate(rad, axis) {
    if (typeof axis === 'undefined') {
      return this.rotateZ(rad);
    }
    this.states.setValue('uModelMatrix', this.states.uModelMatrix.clone());
    Matrix.prototype.rotate4x4.apply(this.states.uModelMatrix, arguments);
    return this;
  }

  rotateX(rad) {
    this.rotate(rad, 1, 0, 0);
    return this;
  }

  rotateY(rad) {
    this.rotate(rad, 0, 1, 0);
    return this;
  }

  rotateZ(rad) {
    this.rotate(rad, 0, 0, 1);
    return this;
  }

  push() {
    super.push();
    const saved = !!this.states.textFont?.font;
    if (saved) {
      this.textDrawingContext().save();
    }
    this._textContextSavedStack.push(saved);
  }

  pop(...args) {
    if (
      this._clipDepths.length > 0 &&
      this._pushPopDepth === this._clipDepths[this._clipDepths.length - 1]
    ) {
      this._clearClip();
    }
    if (this._textContextSavedStack.pop()) {
      this.textDrawingContext().restore();
    }
    super.pop(...args);
    this._applyStencilTestIfClipping();
  }

  resetMatrix() {
    this.states.setValue('uModelMatrix', this.states.uModelMatrix.clone());
    this.states.uModelMatrix.reset();
    this.states.setValue('uViewMatrix', this.states.uViewMatrix.clone());
    this.states.uViewMatrix.set(this.states.curCamera.cameraMatrix);
    return this;
  }

  //////////////////////////////////////////////
  // SHADER
  //////////////////////////////////////////////

  _getStrokeShader() {
    // select the stroke shader to use
    const stroke = this.states.userStrokeShader;
    if (stroke) {
      return stroke;
    }
    return this._getLineShader();
  }

  /*
   * This method will handle both image shaders and
   * fill shaders, returning the appropriate shader
   * depending on the current context (image or shape).
   */
  _getFillShader() {
    // If drawing an image, check for user-defined image shader and filters
    if (this._drawingImage) {
      // Use user-defined image shader if available and no filter is applied
      if (this.states.userImageShader && !this._drawingFilter) {
        return this.states.userImageShader;
      } else {
        return this._getLightShader(); // Fallback to light shader
      }
    }
    // If user has defined a fill shader, return that
    else if (this.states.userFillShader) {
      return this.states.userFillShader;
    }
    // Use normal shader if normal material is active
    else if (this.states._useNormalMaterial) {
      return this._getNormalShader();
    }
    // Use light shader if lighting or textures are enabled. only reach for the
    // heavier map variant when the current part actually binds an mtl map.
    else if (this.states.enableLighting || this.states._tex) {
      return this._getLightShader(this._hasActiveTextureMap());
    }
    // Default to color shader if no other conditions are met
    return this._getColorShader();
  }

  // true when the current material has any mtl texture map bound (specular,
  // ambient, shininess or normal). drives both shader-variant selection and
  // whether the map uniforms are worth binding at all.
  _hasActiveTextureMap() {
    return !!(
      this.states._specularTex ||
      this.states._ambientTex ||
      this.states._shininessTex ||
      this.states._normalTex
    );
  }

  baseMaterialShader() {
    return this._getLightShader();
  }

  baseNormalShader() {
    return this._getNormalShader();
  }

  baseColorShader() {
    return this._getColorShader();
  }

  baseStrokeShader() {
    return this._getLineShader();
  }

  /**
   * @private
   * @returns {p5.Framebuffer|null} The currently active framebuffer, or null if
   * the main canvas is the current draw target.
   */
  activeFramebuffer() {
    return this.activeFramebuffers[this.activeFramebuffers.length - 1] || null;
  }

  createFramebuffer(options) {
    return new Framebuffer(this, options);
  }

  _setGlobalUniforms(shader) {
    const modelMatrix = this.states.uModelMatrix;
    const viewMatrix = this.states.uViewMatrix;
    const projectionMatrix = this.states.uPMatrix;
    const modelViewMatrix = modelMatrix.copy().mult(viewMatrix);

    shader.setUniform(
      'uPerspective',
      this.states.curCamera.useLinePerspective ? 1 : 0
    );
    shader.setUniform('uViewMatrix', viewMatrix.mat4);
    shader.setUniform('uProjectionMatrix', projectionMatrix.mat4);
    shader.setUniform('uModelMatrix', modelMatrix.mat4);
    shader.setUniform('uModelViewMatrix', modelViewMatrix.mat4);
    if (shader.uniforms.uModelViewProjectionMatrix) {
      const modelViewProjectionMatrix = modelViewMatrix.copy();
      modelViewProjectionMatrix.mult(projectionMatrix);
      shader.setUniform(
        'uModelViewProjectionMatrix',
        modelViewProjectionMatrix.mat4
      );
    }
    if (shader.uniforms.uNormalMatrix) {
      this.scratchMat3.inverseTranspose4x4(modelViewMatrix);
      shader.setUniform('uNormalMatrix', this.scratchMat3.mat3);
    }
    if (shader.uniforms.uModelNormalMatrix) {
      this.scratchMat3.inverseTranspose4x4(this.states.uModelMatrix);
      shader.setUniform('uModelNormalMatrix', this.scratchMat3.mat3);
    }
    if (shader.uniforms.uCameraNormalMatrix) {
      this.scratchMat3.inverseTranspose4x4(this.states.uViewMatrix);
      shader.setUniform('uCameraNormalMatrix', this.scratchMat3.mat3);
    }
    shader.setUniform('uViewport', this._viewport);
  }

  _setStrokeUniforms(strokeShader) {
    // set the uniform values
    strokeShader.setUniform('uSimpleLines', this._simpleLines);
    strokeShader.setUniform('uUseLineColor', this._useLineColor);
    strokeShader.setUniform('uMaterialColor', this.states.curStrokeColor);
    strokeShader.setUniform('uStrokeWeight', this.states.strokeWeight);
    strokeShader.setUniform('uStrokeCap', STROKE_CAP_ENUM[this.curStrokeCap]);
    strokeShader.setUniform(
      'uStrokeJoin',
      STROKE_JOIN_ENUM[this.curStrokeJoin]
    );
  }

  _setFillUniforms(fillShader) {
    this.mixedSpecularColor = [...this.states.curSpecularColor];
    const empty = this._getEmptyTexture();

    if (this.states._useMetalness > 0) {
      this.mixedSpecularColor = this.mixedSpecularColor.map(
        (mixedSpecularColor, index) =>
          this.states.curFillColor[index] * this.states._useMetalness +
          mixedSpecularColor * (1 - this.states._useMetalness)
      );
    }

    // TODO: optimize
    fillShader.setUniform('uUseVertexColor', this._useVertexColor);
    fillShader.setUniform('uMaterialColor', this.states.curFillColor);
    fillShader.setUniform('isTexture', !!this.states._tex);
    // We need to explicitly set uSampler back to an empty texture here.
    // In general, we record the last set texture so we can re-apply it
    // the next time a shader is used. However, the texture() function
    // works differently and is global p5 state. If the p5 state has
    // been cleared, we also need to clear the value in uSampler to match.
    this._settingFillUniforms = true;
    if (this.states._tex || !fillShader._userSetSampler) {
      fillShader.setUniform('uSampler', this.states._tex || empty);
    }
    this._settingFillUniforms = false;
    // mtl texture maps only exist in the USE_TEXTURE_MAPS shader variant, which
    // is only selected when a part actually binds one. so for the common case
    // (lit scene, no maps) we skip all of these setUniform calls entirely and
    // the plain phong shader carries none of the map uniforms. bind all four
    // pairs together since the variant declares all of them.
    if (this._hasActiveTextureMap()) {
      // specular map (map_Ks)
      fillShader.setUniform('uHasSpecularTex', !!this.states._specularTex);
      fillShader.setUniform('uSpecularSampler', this.states._specularTex || empty);
      // ambient map (map_Ka)
      fillShader.setUniform('uHasAmbientTex', !!this.states._ambientTex);
      fillShader.setUniform('uAmbientSampler', this.states._ambientTex || empty);
      // shininess map (map_Ns): scales base shininess by the map's red channel
      fillShader.setUniform('uHasShininessTex', !!this.states._shininessTex);
      fillShader.setUniform(
        'uShininessSampler',
        this.states._shininessTex || empty
      );
      // normal map (map_Bump): perturbs the surface normal in tangent space
      fillShader.setUniform('uHasNormalMap', !!this.states._normalTex);
      fillShader.setUniform('uNormalSampler', this.states._normalTex || empty);
      fillShader.setUniform('uNormalScale', this.states._normalScale);
      fillShader.setUniform('uNormalMapMode', this.states._normalMapMode);
      // a bump map reads its neighbours to find the slope, so it needs to know
      // how far apart texels are. falls back to a sane size for sources that
      // don't report their dimensions.
      const normalTex = this.states._normalTex;
      fillShader.setUniform('uNormalTexelSize', [
        1 / (normalTex && normalTex.width ? normalTex.width : 256),
        1 / (normalTex && normalTex.height ? normalTex.height : 256)
      ]);
    }
    fillShader.setUniform(
      'uTint',
      this.states.tint?._getRGBA([255, 255, 255, 255]) ?? [255, 255, 255, 255]
    );

    fillShader.setUniform('uHasSetAmbient', this.states._hasSetAmbient);
    fillShader.setUniform('uAmbientMatColor', this.states.curAmbientColor);
    fillShader.setUniform('uSpecularMatColor', this.mixedSpecularColor);
    fillShader.setUniform('uEmissiveMatColor', this.states.curEmissiveColor);
    fillShader.setUniform('uSpecular', this.states._useSpecularMaterial);
    fillShader.setUniform('uEmissive', this.states._useEmissiveMaterial);
    fillShader.setUniform('uShininess', this.states._useShininess);
    fillShader.setUniform('uMetallic', this.states._useMetalness);

    this._setImageLightUniforms(fillShader);

    fillShader.setUniform('uUseLighting', this.states.enableLighting);

    const pointLightCount = this.states.pointLightDiffuseColors.length / 3;
    fillShader.setUniform('uPointLightCount', pointLightCount);
    fillShader.setUniform(
      'uPointLightLocation',
      this.states.pointLightPositions
    );
    fillShader.setUniform(
      'uPointLightDiffuseColors',
      this.states.pointLightDiffuseColors
    );
    fillShader.setUniform(
      'uPointLightSpecularColors',
      this.states.pointLightSpecularColors
    );

    const directionalLightCount =
      this.states.directionalLightDiffuseColors.length / 3;
    fillShader.setUniform('uDirectionalLightCount', directionalLightCount);
    fillShader.setUniform(
      'uLightingDirection',
      this.states.directionalLightDirections
    );
    fillShader.setUniform(
      'uDirectionalDiffuseColors',
      this.states.directionalLightDiffuseColors
    );
    fillShader.setUniform(
      'uDirectionalSpecularColors',
      this.states.directionalLightSpecularColors
    );

    // TODO: sum these here...
    let mixedAmbientLight = [0, 0, 0];
    for (let i = 0; i < this.states.ambientLightColors.length; i += 3) {
      for (let off = 0; off < 3; off++) {
        if (this.states._useMetalness > 0) {
          mixedAmbientLight[off] += Math.max(
            0,
            this.states.ambientLightColors[i + off] - this.states._useMetalness
          );
        } else {
          mixedAmbientLight[off] += this.states.ambientLightColors[i + off];
        }
      }
    }
    fillShader.setUniform('uAmbientColor', mixedAmbientLight);

    const spotLightCount = this.states.spotLightDiffuseColors.length / 3;
    fillShader.setUniform('uSpotLightCount', spotLightCount);
    fillShader.setUniform('uSpotLightAngle', this.states.spotLightAngle);
    fillShader.setUniform('uSpotLightConc', this.states.spotLightConc);
    fillShader.setUniform(
      'uSpotLightDiffuseColors',
      this.states.spotLightDiffuseColors
    );
    fillShader.setUniform(
      'uSpotLightSpecularColors',
      this.states.spotLightSpecularColors
    );
    fillShader.setUniform('uSpotLightLocation', this.states.spotLightPositions);
    fillShader.setUniform(
      'uSpotLightDirection',
      this.states.spotLightDirections
    );

    fillShader.setUniform(
      'uConstantAttenuation',
      this.states.constantAttenuation
    );
    fillShader.setUniform('uLinearAttenuation', this.states.linearAttenuation);
    fillShader.setUniform(
      'uQuadraticAttenuation',
      this.states.quadraticAttenuation
    );
  }

  // getting called from _setFillUniforms
  _setImageLightUniforms(shader) {
    //set uniform values
    shader.setUniform('uUseImageLight', this.states.activeImageLight != null);
    // true
    if (this.states.activeImageLight) {
      // this.states.activeImageLight has image as a key
      // look up the texture from the diffusedTexture map
      let diffusedLight = this.getDiffusedTexture(this.states.activeImageLight);
      shader.setUniform('environmentMapDiffused', diffusedLight);
      let specularLight = this.getSpecularTexture(this.states.activeImageLight);

      shader.setUniform('environmentMapSpecular', specularLight);
    } else {
      shader.setUniform('environmentMapDiffused', this._getEmptyTexture());
      shader.setUniform('environmentMapSpecular', this._getEmptyTexture());
    }
  }

  /**
   * @private
   * Note: DO NOT CALL THIS while in the middle of binding another texture,
   * since it will change the texture binding in order to allocate the empty
   * texture! Grab its value beforehand!
   */
  _getEmptyTexture() {
    if (!this._emptyTexture) {
      // a plain white texture RGBA, full alpha, single pixel.
      const im = new Image(1, 1);
      im.set(0, 0, 255);
      this._emptyTexture = new Texture(this, im);
    }
    return this._emptyTexture;
  }

  getTexture(input) {
    let src = input;
    if (src instanceof Framebuffer) {
      src = src.color;
    }

    const texture = this.textures.get(src);
    if (texture && !this.textureNeedsRecreating(texture)) {
      return texture;
    }
    if (texture) {
      texture.remove();
      this.textures.delete(src);
    }

    const tex = new Texture(this, src);
    this.textures.set(src, tex);
    return tex;
  }
  
  freeTexture(input){
    if(!input) return;
    if(input instanceof Framebuffer){
      return;
    }
    const texture = this.textures.get(input);
    if(texture){
      texture.remove();
      this.textures.delete(input);
    }

    // Also clean up derived environments
    const diffused = this.diffusedTextures.get(input);
    if(diffused){
      diffused.remove()
      this.diffusedTextures.delete(input);
    }

    const specular = this.specularTextures.get(input);
    if(specular){
      specular.remove()
      this.specularTextures.delete(input)
    }
  }


  //////////////////////////////////////////////
  // Buffers
  //////////////////////////////////////////////

  _normalizeBufferData(values, type = Float32Array) {
    if (!values) return null;
    if (values instanceof DataArray) {
      return values.dataArray();
    }
    if (values instanceof type) {
      return values;
    }
    return new type(values);
  }

  ///////////////////////////////
  //// UTILITY FUNCTIONS
  //////////////////////////////
  _arraysEqual(a, b) {
    const aLength = a.length;
    if (aLength !== b.length) return false;
    return a.every((ai, i) => ai === b[i]);
  }

  _isTypedArray(arr) {
    return [
      Float32Array,
      Float64Array,
      Int16Array,
      Uint16Array,
      Uint32Array
    ].some(x => arr instanceof x);
  }

  /**
   * turn a p5.Vector Array into a one dimensional number array
   * @private
   * @param  {p5.Vector[]} arr  an array of p5.Vector
   * @return {Number[]}     a one dimensional array of numbers
   * [p5.Vector(1, 2, 3), p5.Vector(4, 5, 6)] ->
   * [1, 2, 3, 4, 5, 6]
   */
  _vToNArray(arr) {
    return arr.flatMap(item => [item.x, item.y, item.z]);
  }

  ///////////////////////////////
  //// TEXT SUPPORT METHODS
  //////////////////////////////

  _beforeDrawText() {}
  _afterDrawText() {}

  textCanvas() {
    if (!this._textCanvas) {
      this._textCanvas = document.createElement('canvas');
      this._textCanvas.width = 1;
      this._textCanvas.height = 1;
      this._textCanvas.style.display = 'none';
      // Has to be added to the DOM for measureText to work properly!
      this.canvas.parentElement.insertBefore(this._textCanvas, this.canvas);
    }
    return this._textCanvas;
  }

  textDrawingContext() {
    if (!this._textDrawingContext) {
      const textCanvas = this.textCanvas();
      this._textDrawingContext = textCanvas.getContext('2d');
    }
    return this._textDrawingContext;
  }

  _positionLines(x, y, width, height, lines) {
    let { textLeading, textAlign } = this.states;
    const widths = lines.map(line => this._fontWidthSingle(line));
    let adjustedX,
      lineData = new Array(lines.length);
    let adjustedW =
      typeof width === 'undefined' ? Math.max(0, ...widths) : width;
    let adjustedH = typeof height === 'undefined' ? 0 : height;

    for (let i = 0; i < lines.length; i++) {
      switch (textAlign) {
        case textCoreConstants.START:
          throw new Error('textBounds: START not yet supported for textAlign'); // default to LEFT
        case constants.LEFT:
          adjustedX = x;
          break;
        case constants.CENTER:
          adjustedX =
            x + (adjustedW - widths[i]) / 2 - adjustedW / 2 + (width || 0) / 2;
          break;
        case constants.RIGHT:
          adjustedX = x + adjustedW - widths[i] - adjustedW + (width || 0);
          break;
        case textCoreConstants.END:
          throw new Error('textBounds: END not yet supported for textAlign');
        default:
          adjustedX = x;
          break;
      }
      lineData[i] = { text: lines[i], x: adjustedX, y: y + i * textLeading };
    }

    return this._yAlignOffset(lineData, adjustedH);
  }

  _verticalAlignFont = function () {
    const ctx = this.textDrawingContext();
    const metrics = ctx.measureText('X');
    return (
      -metrics.alphabeticBaseline ||
      -metrics.fontBoundingBoxAscent + metrics.fontBoundingBoxDescent
    );
  };

  _yAlignOffset(dataArr, height) {
    if (typeof height === 'undefined') {
      throw Error('_yAlignOffset: height is required');
    }

    /* oxlint-disable-next-line no-unused-vars */
    let { textLeading, textBaseline, textSize, textFont } = this.states;
    let yOff = 0,
      numLines = dataArr.length;
    let totalHeight =
      textSize * numLines + (textLeading - textSize) * (numLines - 1);
    switch (
      textBaseline // drawingContext ?
    ) {
      case constants.TOP:
        yOff = this._verticalAlignFont();
        break;
      case constants.BASELINE:
        break;
      case textCoreConstants._CTX_MIDDLE:
        yOff =
          (-totalHeight + textSize + (height || 0)) / 2 +
          this._verticalAlignFont() +
          this._middleAlignOffset();
        break;
      case constants.BOTTOM:
        yOff = -(totalHeight - textSize) + (height || 0);
        break;
      default:
        console.warn(`${textBaseline} is not supported in WebGL mode.`); // FES?
        break;
    }
    dataArr.forEach(ele => (ele.y += yOff));
    return dataArr;
  }

  _makeFilterShader(renderer, operation) {
    const p5 = this._pInst;

    return makeFilterShader(this, operation, p5);
  }

  /*
   * As part of imageLight(): we need to create a texture representing
   * the diffused light hitting an object from each angle. This will
   * accumulate light from angles in a hemisphere, weighted according to
   * how head-on the light angle is.
   *
   * This method returns a p5.Framebuffer that stores these values, mapping
   * an angle to each pixel. This creates and caches textures for reuse, since
   * creating this texture is somewhat expensive.
   */
  makeDiffusedTexture(input) {
    // if one already exists for a given input image
    if (this.diffusedTextures.get(input) != null) {
      return this.diffusedTextures.get(input);
    }
    // if not, only then create one
    let newFramebuffer;
    // hardcoded to 200px, because it's going to be blurry and smooth
    let smallWidth = 200;
    let width = smallWidth;
    let height = Math.floor(smallWidth * (input.height / input.width));
    newFramebuffer = new Framebuffer(this, {
      width,
      height,
      density: 1
    });
    // create framebuffer is like making a new sketch, all functions on main
    // sketch it would be available on framebuffer
    if (!this.diffusedShader) {
      this.diffusedShader = this._createImageLightShader('diffused');
    }
    newFramebuffer.draw(() => {
      this.shader(this.diffusedShader);
      this._setImageLightShaderUniforms(this.diffusedShader, input);
      this.states.setValue('strokeColor', null);
      this.noLights();
      this.plane(width, height);
    });
    this.diffusedTextures.set(input, newFramebuffer);
    return newFramebuffer;
  }
  getDiffusedTexture(input) {
    return this.diffusedTextures.get(input);
  }

  /*
   * used in imageLight,
   * To create a texture from the input non blurry image, if it doesn't already exist
   * Creating 8 different levels of textures according to different
   * sizes and storing them in `levels` array
   * Creating a new Mipmap texture with that `levels` array
   * Storing the texture for input image in map called `specularTextures`
   * maps the input Image to a p5.MipmapTexture
   */
  makeSpecularTexture(input) {
    // check if already exits (there are tex of diff resolution so which one to check)
    // currently doing the whole array
    if (this.specularTextures.get(input) != null) {
      return this.specularTextures.get(input);
    }
    // Hardcoded size
    const size = 512;
    let tex;
    let count = Math.floor(Math.log2(size)) + 1; // Actual number of mip levels from size down to 1x1

    if (!this.specularShader) {
      this.specularShader = this._createImageLightShader('specular');
    }

    // Prepare mipmap level accumulator
    const mipmapData = this._prepareMipmapData(size, count);

    const framebuffer = new Framebuffer(this, {
      width: size,
      height: size,
      density: 1
    });

    // currently only 8 levels
    // This loop calculates 8 framebuffers of varying size of canvas
    // and corresponding different roughness levels.
    // Roughness increases with the decrease in canvas size,
    // because rougher surfaces have less detailed/more blurry reflections.
    let mipLevel = 0;
    for (let w = size; w >= 1; w /= 2) {
      framebuffer.resize(w, w);
      let currCount = Math.log(w) / Math.log(2);
      let roughness = 1 - currCount / count;
      framebuffer.draw(() => {
        this.shader(this.specularShader);
        this.clear();
        this._setImageLightShaderUniforms(
          this.specularShader,
          input,
          roughness
        );
        this.states.setValue('strokeColor', null);
        this.noLights();
        this.plane(w, w);
      });

      // Accumulate framebuffer content for this mip level
      this._accumulateMipLevel(framebuffer, mipmapData, mipLevel, w, w);
      mipLevel++;
    }

    // Free the Framebuffer
    framebuffer.remove();

    // Create the final MipmapTexture from accumulated data
    tex = this._finalizeMipmapTexture(mipmapData);
    this.specularTextures.set(input, tex);
    return tex;
  }
  getSpecularTexture(input) {
    return this.specularTextures.get(input);
  }

  _getSphereMapping(img) {
    if (!this.sphereMapping) {
      const p5 = this._pInst;
      this.sphereMapping = this.baseFilterShader().modify(
        ({ p5 }) => {
          const uEnvMap = p5.uniformTexture('uEnvMap');
          const uFovY = p5.uniformFloat('uFovY');
          const uAspect = p5.uniformFloat('uAspect');
          // Hack: we don't have matrix uniforms yet; use three vectors
          const uN1 = p5.uniformVec3('uN1');
          const uN2 = p5.uniformVec3('uN2');
          const uN3 = p5.uniformVec3('uN3');
          p5.getColor(inputs => {
            const uFovX = uFovY * uAspect;
            const angleY = p5.mix(uFovY / 2.0, -uFovY / 2.0, inputs.texCoord.y);
            const angleX = p5.mix(uFovX / 2.0, -uFovX / 2.0, inputs.texCoord.x);
            let rotatedNormal = p5.normalize([angleX, angleY, 1]);
            rotatedNormal = [
              // Don't mind me, just doing matrix vector multiplication...
              p5.dot(rotatedNormal, uN1),
              p5.dot(rotatedNormal, uN2),
              p5.dot(rotatedNormal, uN3)
            ];
            const temp = rotatedNormal.z;
            rotatedNormal.z = rotatedNormal.x;
            rotatedNormal.x = -temp;
            const suv = [
              p5.atan(rotatedNormal.z, rotatedNormal.x) / (2.0 * p5.PI) + 0.5,
              0.5 + 0.5 * -rotatedNormal.y
            ];
            return p5.getTexture(uEnvMap, suv);
          });
        },
        { p5 }
      );
    }
    this.scratchMat3.inverseTranspose4x4(this.states.uViewMatrix);
    this.scratchMat3.invert(this.scratchMat3); // uNMMatrix is 3x3
    this.sphereMapping.setUniform('uFovY', this.states.curCamera.cameraFOV);
    this.sphereMapping.setUniform('uAspect', this.states.curCamera.aspectRatio);
    // Pass in the normal matrix as three vectors. TODO replace this with
    // an actual matrix uniform once we have those again.
    const m = this.scratchMat3.mat3;
    this.sphereMapping.setUniform('uN1', [m[0], m[3], m[6]]);
    this.sphereMapping.setUniform('uN2', [m[1], m[4], m[7]]);
    this.sphereMapping.setUniform('uN3', [m[2], m[5], m[8]]);
    this.sphereMapping.setUniform('uEnvMap', img);
    return this.sphereMapping;
  }

  /*
   * Abstract methods to be implemented by specific renderers
   */
  _createImageLightShader(type) {
    throw new Error(
      '_createImageLightShader must be implemented by the renderer'
    );
  }

  _setImageLightShaderUniforms(shader, input, roughness) {
    shader.setUniform('environmentMap', input);
    if (roughness !== undefined) {
      shader.setUniform('roughness', roughness);
    }
  }

  _createMipmapTexture(levels) {
    throw new Error('_createMipmapTexture must be implemented by the renderer');
  }

  _prepareMipmapData(size, mipLevels) {
    throw new Error('_prepareMipmapData must be implemented by the renderer');
  }

  _accumulateMipLevel(framebuffer, mipmapData, mipLevel, width, height) {
    throw new Error('_accumulateMipLevel must be implemented by the renderer');
  }

  _finalizeMipmapTexture(mipmapData) {
    throw new Error(
      '_finalizeMipmapTexture must be implemented by the renderer'
    );
  }

  remove() {
    if (this._textCanvas) {
      this._textCanvas.parentElement.removeChild(this._textCanvas);
    }
    this.wrappedElt.remove();
    this.wrappedElt = null;
    this.canvas = null;
    this.elt = null;
    super.remove();
  }
}

const webGPUAddonMessage =
  'Add the WebGPU add-on to your project and pass WEBGPU as the last argument to createCanvas.';

function renderer3D(p5, fn) {
  p5.Renderer3D = Renderer3D;

  ShapeBuilder.prototype.friendlyErrorsDisabled = function () {
    return Boolean(p5.disableFriendlyErrors);
  };

  /**
   * Creates a <a href="#/p5/p5.StorageBuffer">`p5.StorageBuffer`</a>, which is
   * a block of data that shaders can read from, and compute shaders
   * can also write to. This is only available in WebGPU mode.
   *
   * To read or write the data inside a shader, use
   * <a href="#/p5/uniformStorage">`uniformStorage()`</a>. To update its contents
   * from JavaScript, call <a href="#/p5.StorageBuffer/update">`.update()`</a>
   * on the result with new data.
   *
   * Pass an array of objects to store a list of items, each with named
   * properties. The properties can be numbers, arrays of numbers, vectors
   * created with <a href="#/p5/createVector">`createVector()`</a>, or colors
   * created with <a href="#/p5/color">`color()`</a>. Inside the shader, each
   * item is accessed by index, and its properties are available by name.
   *
   * ```js example
   * let instanceData;
   * let instancesShader;
   * let count = 5;
   *
   * async function setup() {
   *   await createCanvas(200, 200, WEBGPU);
   *
   *   let data = [];
   *   for (let i = 0; i < count; i++) {
   *     data.push({
   *       position: createVector(
   *         random(-1, 1) * width / 2,
   *         random(-1, 1) * height / 2,
   *         0,
   *       ),
   *       color: color(
   *         random(255),
   *         random(255),
   *         random(255)
   *       )
   *     });
   *   }
   *   instanceData = createStorage(data);
   *   instancesShader = buildMaterialShader(drawInstances);
   *   describe('Five spheres at random positions, each a different random color.');
   * }
   *
   * function drawInstances() {
   *   let data = uniformStorage(instanceData);
   *   let itemColor = sharedVec4();
   *
   *   worldInputs.begin();
   *   let item = data[instanceIndex];
   *   itemColor = item.color;
   *   worldInputs.position += item.position;
   *   worldInputs.end();
   *
   *   finalColor.begin();
   *   finalColor.set(itemColor);
   *   finalColor.end();
   * }
   *
   * function draw() {
   *   background(220);
   *   lights();
   *   noStroke();
   *   shader(instancesShader);
   *   instances(count).sphere(15);
   * }
   * ```
   *
   * You can also store a plain list of numbers by passing an array of numbers.
   * Inside the shader, each number is accessed by index directly. To create an
   * empty list to be filled in by a compute shader, pass a count instead.
   *
   * ```js example
   * let cells;
   * let nextCells;
   * let gameShader;
   * let displayShader;
   * const W = 100;
   * const H = 100;
   *
   * async function setup() {
   *   await createCanvas(100, 100, WEBGPU);
   *
   *   let initial = new Float32Array(W * H);
   *   for (let i = 0; i < initial.length; i++) {
   *     initial[i] = random() > 0.7 ? 1 : 0;
   *   }
   *   cells = createStorage(initial);
   *   nextCells = createStorage(W * H);
   *
   *   gameShader = buildComputeShader(simulate);
   *   displayShader = buildFilterShader(display);
   *   describe('An animated Game of Life simulation displayed as black and white pixels.');
   * }
   *
   * function simulate() {
   *   let current = uniformStorage(() => cells);
   *   let next = uniformStorage(() => nextCells);
   *   let w = uniformInt(() => W);
   *   let h = uniformInt(() => H);
   *   let x = index.x;
   *   let y = index.y;
   *
   *   let n = 0;
   *   for (let dy = -1; dy <= 1; dy++) {
   *     for (let dx = -1; dx <= 1; dx++) {
   *       if (dx != 0 || dy != 0) {
   *         let nx = (x + dx + w) % w;
   *         let ny = (y + dy + h) % h;
   *         n += current[ny * w + nx];
   *       }
   *     }
   *   }
   *
   *   let alive = current[y * w + x];
   *   let nextOutput = 0;
   *   if (alive == 1) {
   *     if (abs(n - 2) < 0.1 || abs(n - 3) < 0.1) {
   *       nextOutput = 1;
   *     }
   *   } else {
   *     if (abs(n - 3) < 0.1) {
   *       nextOutput = 1;
   *     }
   *   }
   *   next[y * w + x] = nextOutput;
   * }
   *
   * function display() {
   *   let data = uniformStorage(() => cells);
   *   let w = uniformInt(() => W);
   *   let h = uniformInt(() => H);
   *
   *   filterColor.begin();
   *   let x = floor(filterColor.texCoord.x * w);
   *   let y = floor(filterColor.texCoord.y * h);
   *   let alive = data[y * w + x];
   *   filterColor.set([alive, alive, alive, 1]);
   *   filterColor.end();
   * }
   *
   * function draw() {
   *   compute(gameShader, W, H);
   *   [nextCells, cells] = [cells, nextCells];
   *   filter(displayShader);
   * }
   * ```
   *
   * @method createStorage
   * @submodule p5.strands
   * @beta
   * @webgpu
   * @webgpuOnly
   * @param {Number|Array|Float32Array|Uint32Array|Int32Array|Object[]} dataOrCount Either a number specifying the count of elements,
   *   an array/TypedArray of values, or an array of objects describing struct elements.
   * @returns {p5.StorageBuffer} A storage buffer.
   */
  fn.createStorage = function (dataOrCount) {
    if (!this._renderer.createStorage) {
      throw new Error(
        `createStorage() is only available with the WebGPU renderer. ${webGPUAddonMessage}`
      );
    }
    return this._renderer.createStorage(dataOrCount);
  };
  p5.registerDecorator('p5.prototype.createStorage', markExperimental('webgpu', p5));

  /**
   * Creates a <a href="#/p5/p5.StorageList">`p5.StorageList`</a>, which is a
   * variable-length block of data that compute shaders can push elements
   * into, and regular shaders can read from. This is only available in WebGPU mode.
   *
   * It takes the maximum number of items that can be in the list, and then an optional
   * example object of what you will push into the list. If you do not provide an example
   * object, the list will be of numbers rather than objects.
   *
   * `p5.StorageList`s are similar to <a href="#/p5/p5.StorageBuffer">`p5.StorageBuffer`s</a>,
   * created with <a href="#/p5/p5.createStorage">`createStorage()`</a>, which can also be read from
   * and written to by shaders. Those are fixed-length, so the number of items never changes.
   * `p5.StorageList`s have a `push()` method that can be called from compute shaders, making
   * this helpful for cases when the number of items might change.
   *
   * For example, you may want create particle systems where the number of particles visible
   * is not fixed. Pass the `p5.StorageList` into <a href="#/p5/instances">`instances()`</a>
   * to draw one instance per item in the list:
   *
   * ```js example
   * let particles, nextParticles; // Data
   * let removeOld, emitNew; // Compute
   * let drawParticles; // Rendering
   * const MAX_PARTICLES = 300;
   *
   * async function setup() {
   *   await createCanvas(200, 200, WEBGPU);
   *
   *   const schema = { position: createVector(0, 0), velocity: createVector(0, 0), life: 0 };
   *   particles = createStorageList(MAX_PARTICLES, schema);
   *   nextParticles = createStorageList(MAX_PARTICLES, schema);
   *
   *   // Move any alive particles into nextParticles and simulate
   *   removeOld = buildComputeShader(() => {
   *     let src = uniformStorage(() => particles);
   *     let dst = uniformStorage(() => nextParticles);
   *     if (index.x < src.length) {
   *       let p = src[index.x];
   *       p.velocity.y += 0.08; // gravity
   *       p.position += p.velocity;
   *       p.life -= 0.02;
   *       if (p.life > 0) {
   *         dst.push(p);
   *       }
   *     }
   *   });
   *
   *   // Emit new particles at the cursor with random outward velocities
   *   emitNew = buildComputeShader(() => {
   *     let dst = uniformStorage(() => nextParticles);
   *     let angle = random() * TWO_PI;
   *     dst.push({
   *       position: [mouseX, mouseY] - [width, height] / 2,
   *       velocity: [cos(angle), sin(angle) - 2.5], // shoot slightly upward
   *       life: 1.0
   *     });
   *   });
   *
   *   drawParticles = buildMaterialShader(() => {
   *     let particleData = uniformStorage(() => particles);
   *     let p = particleData[instanceIndex];
   *
   *     worldInputs.begin();
   *     worldInputs.position.xy += p.position;
   *     worldInputs.end();
   *
   *     finalColor.begin();
   *     finalColor.set([1, p.life * 0.4, 0, p.life]);
   *     finalColor.end();
   *   });
   *
   *   describe('Orange particles emitting from the cursor, arcing upward then falling with gravity.');
   * }
   *
   * function draw() {
   *   background(0);
   *   noStroke();
   *
   *   nextParticles.clear();
   *   compute(removeOld, MAX_PARTICLES);
   *   compute(emitNew, 5);
   *
   *   // Swap so particles always holds the freshly built list for drawing and
   *   // for the next frame's filter pass.
   *   [particles, nextParticles] = [nextParticles, particles];
   *
   *   shader(drawParticles);
   *   blendMode(ADD);
   *   instances(particles).circle(0, 0, 4);
   * }
   * ```
   *
   * Another thing you might want to do is draw a different number of instances of a shape
   * every frame, but where you calculate the instances in a compute shader for speed, where
   * it can happen in parallel:
   *
   * ```js example
   * let cellLocs, circleIndices, squareIndices;
   * let updateCells, drawParticles;
   * const COLS = 10, ROWS = 10;
   *
   * async function setup() {
   *   await createCanvas(200, 200, WEBGPU);
   *
   *   let locs = [];
   *   for (let x = 0; x < COLS; x++) {
   *     for (let y = 0; y < ROWS; y++) {
   *       locs.push({ position: createVector(x * 20 - 90, y * 20 - 90) });
   *     }
   *   }
   *   cellLocs = createStorage(locs);
   *   circleIndices = createStorageList(locs.length);
   *   squareIndices = createStorageList(locs.length);
   *
   *   updateCells = buildComputeShader(() => {
   *     let locs = uniformStorage(cellLocs);
   *     let circles = uniformStorage(circleIndices);
   *     let squares = uniformStorage(squareIndices);
   *     let loc = locs[index.x].position;
   *     let r = 50 + 30 * sin(millis() * 0.004);
   *     if (distance(loc, [mouseX, mouseY] - [width, height] / 2) < r) {
   *       circles.push(index.x);
   *     } else {
   *       squares.push(index.x);
   *     }
   *   });
   *
   *   drawParticles = buildMaterialShader(() => {
   *     let data = uniformStorage(cellLocs);
   *     let indices = uniformStorage(0);
   *     worldInputs.begin();
   *     worldInputs.position.xy += data[indices[instanceIndex]].position;
   *     worldInputs.end();
   *   });
   *
   *   describe('A 10x10 grid of cells that switch between circles and squares based on mouse proximity.');
   * }
   *
   * function draw() {
   *   background(255);
   *   noStroke();
   *
   *   circleIndices.clear();
   *   squareIndices.clear();
   *   compute(updateCells, cellLocs.length);
   *
   *   shader(drawParticles);
   *
   *   fill('blue');
   *   drawParticles.setUniform('indices', circleIndices);
   *   instances(circleIndices).circle(0, 0, 12);
   *
   *   fill('red');
   *   drawParticles.setUniform('indices', squareIndices);
   *   rectMode(CENTER);
   *   instances(squareIndices).rect(0, 0, 10, 10);
   * }
   * ```
   *
   * @method createStorageList
   * @submodule p5.strands
   * @beta
   * @webgpu
   * @webgpuOnly
   * @param {Number} maxCapacity Maximum number of elements the list can hold.
   * @param {Object|Object[]} [schemaOrData] A schema template object or initial
   *   array of struct objects. Omit for a float list.
   * @returns {p5.StorageList}
   */
  fn.createStorageList = function (maxCapacity, schemaOrData) {
    if (!this._renderer.createStorageList) {
      throw new Error(
        `createStorageList() is only available with the WebGPU renderer. ${webGPUAddonMessage}`
      );
    }
    return this._renderer.createStorageList(maxCapacity, schemaOrData);
  };

  /**
   * Returns the default shader used for compute operations.
   *
   * Calling <a href="#/p5/buildComputeShader">`buildComputeShader(shaderFunction)`</a>
   * is equivalent to calling `baseComputeShader().modify(shaderFunction)`.
   *
   * Read <a href="#/p5/buildComputeShader">the `buildComputeShader` reference</a> or
   * call `baseComputeShader().inspectHooks()` for more information on what you can do with
   * the base compute shader.
   *
   * @method baseComputeShader
   * @submodule p5.strands
   * @beta
   * @webgpu
   * @webgpuOnly
   * @returns {p5.Shader} The base compute shader.
   */
  fn.baseComputeShader = function () {
    if (!this._renderer.baseComputeShader) {
      throw new Error(
        `baseComputeShader() is only available with the WebGPU renderer. ${webGPUAddonMessage}`
      );
    }
    return this._renderer.baseComputeShader();
  };

  /**
   * Create a new compute shader using p5.strands.
   *
   * A compute shader lets you run many calculations all at once on your GPU. They
   * are similar to a <a href="#/p5/for>`for` loop,</a> but each iteration of the
   * loop happens in parallel on the GPU rather than running one after the other.
   * This makes them ideal for calculations or simulations involving many items.
   *
   * You create a compute shader by passing a function to `buildComputeShader`.
   * The function represents one iteration of a loop.
   *
   * The compute shader can be run by calling <a href="#/p5/compute">`compute()`</a>
   * and passing the shader in, along with the number of iterations in up to three
   * dimensions. Use the <a href="#/p5/index">`index`</a> vector inside of your
   * iteration function to refer to the current iteration of the loop. The `x`, `y`,
   * and `z` properties will count up from zero to the count in each dimension passed
   * into `compute`.
   *
   * A compute shader will read from and write to storage, which is often an array of
   * numbers or objects. Use <a href="#/p5/createStorage">`createStorage`</a>
   * or <a href="#/p5/createStorageList">`createStorageList`</a> to construct
   * initial data. Connect your iteration function to the storage by passing the storage
   * into <a href="#/p5/uniformStorage">`uniformStorage`</a>.
   *
   * Often, compute shaders are paired with <a href="#/p5/instances">`instances(count)`</a>
   * to draw one instance per object in the storage, and a shader that uses
   * <a href="#/p5/instanceIndex">`instanceIndex`</a> to position each instance.
   *
   * ```js example
   * let particles;
   * let computeShader;
   * let displayShader;
   * const numParticles = 100;
   *
   * async function setup() {
   *   await createCanvas(100, 100, WEBGPU);
   *   particles = createStorage(makeParticles(width / 2, height / 2));
   *   computeShader = buildComputeShader(simulate);
   *   displayShader = buildMaterialShader(display);
   *   describe('100 orange particles shooting outward.');
   * }
   *
   * function makeParticles(x, y) {
   *   let data = [];
   *   for (let i = 0; i < numParticles; i++) {
   *     let angle = (i / numParticles) * TWO_PI;
   *     let speed = random(0.5, 2);
   *     data.push({
   *       position: createVector(x, y),
   *       velocity: createVector(cos(angle) * speed, sin(angle) * speed),
   *     });
   *   }
   *   return data;
   * }
   *
   * function simulate() {
   *   let data = uniformStorage(particles);
   *   let idx = index.x;
   *   data[idx].position = data[idx].position + data[idx].velocity;
   * }
   *
   * function display() {
   *   let data = uniformStorage(particles);
   *   worldInputs.begin();
   *   let pos = data[instanceIndex].position;
   *   worldInputs.position.xy += pos - [width / 2, height / 2];
   *   worldInputs.end();
   * }
   *
   * function draw() {
   *   background(30);
   *   if (frameCount % 60 === 0) {
   *     particles.update(makeParticles(random(width), random(height)));
   *   }
   *   compute(computeShader, numParticles);
   *   noStroke();
   *   fill(255, 200, 50);
   *   shader(displayShader);
   *   instances(numParticles).sphere(2);
   * }
   * ```
   *
   * ```js example
   * let particles;
   * let computeShader;
   * let displayShader;
   * const numParticles = 50;
   *
   * async function setup() {
   *   await createCanvas(100, 100, WEBGPU);
   *
   *   let data = [];
   *   for (let i = 0; i < numParticles; i++) {
   *     data.push({
   *       position: createVector(
   *         random(-40, 40),
   *         random(-40, 40)
   *       ),
   *       velocity: createVector(
   *         random(-1, 1),
   *         random(-1, 1)
   *       ),
   *     });
   *   }
   *   particles = createStorage(data);
   *
   *   computeShader = buildComputeShader(simulate);
   *   displayShader = buildMaterialShader(display);
   *   describe('50 white spheres bouncing around the canvas.');
   * }
   *
   * function simulate() {
   *   let r = 3;
   *   let data = uniformStorage(particles);
   *   let idx = index.x;
   *   let pos = data[idx].position;
   *   let vel = data[idx].velocity;
   *   pos = pos + vel;
   *   if (pos.x > width/2 - r || pos.x < -height/2 + r) {
   *     vel.x = -vel.x;
   *     pos.x = clamp(pos.x, -width/2 + r, width/2 - r);
   *   }
   *   if (pos.y > height/2 - r || pos.y < -height/2 + r) {
   *     vel.y = -vel.y;
   *     pos.y = clamp(pos.y, -height/2 + r, height/2 - r);
   *   }
   *   data[idx].position = pos;
   *   data[idx].velocity = vel;
   * }
   *
   * function display() {
   *   let data = uniformStorage(particles);
   *   worldInputs.begin();
   *   let pos = data[instanceIndex].position;
   *   worldInputs.position.xy += pos;
   *   worldInputs.end();
   * }
   *
   * function draw() {
   *   background(30);
   *   compute(computeShader, numParticles);
   *   noStroke();
   *   fill(255);
   *   lights();
   *   shader(displayShader);
   *   instances(numParticles).sphere(3);
   * }
   * ```
   *
   * @method buildComputeShader
   * @submodule p5.strands
   * @beta
   * @webgpu
   * @webgpuOnly
   * @param {Function} callback A function building a p5.strands compute shader.
   * @param {Object} [scope] An optional scope object passed to .modify().
   * @returns {p5.Shader} The compute shader.
   */
  /**
   * @method buildComputeShader
   * @param {Object} hooks An object specifying p5.strands hooks in WGSL.
   * @param {Object} [scope] An optional scope object passed to .modify().
   * @returns {p5.Shader} The compute shader.
   */
  fn.buildComputeShader = function (cb, context) {
    if (!this._renderer.baseComputeShader) {
      throw new Error(
        `buildComputeShader() is only available with the WebGPU renderer. ${webGPUAddonMessage}`
      );
    }
    return this.baseComputeShader().modify(cb, context, { hook: 'iteration' });
  };
  p5.registerDecorator('p5.prototype.buildComputeShader', markExperimental('webgpu', p5));

  /**
   * Dispatches a compute shader to run on the GPU.
   *
   * The first parameter, `shader`, is a compute shader created with
   * <a href="#/p5/buildComputeShader">`buildComputeShader`</a>.
   *
   * Pass a number for `x` to run a simple loop. Inside the shader's iteration
   * function, <a href="#/p5/index">`index.x`</a> will count up from 0 to
   * that number.
   *
   * ```js example
   * let particles;
   * let computeShader;
   * let displayShader;
   * const numParticles = 50;
   *
   * async function setup() {
   *   await createCanvas(100, 100, WEBGPU);
   *
   *   let data = [];
   *   for (let i = 0; i < numParticles; i++) {
   *     data.push({
   *       position: createVector(
   *         random(-40, 40),
   *         random(-40, 40)
   *       ),
   *       velocity: createVector(
   *         random(-1, 1),
   *         random(-1, 1)
   *       ),
   *     });
   *   }
   *   particles = createStorage(data);
   *
   *   computeShader = buildComputeShader(simulate);
   *   displayShader = buildMaterialShader(display);
   *   describe('50 white spheres bouncing around the canvas.');
   * }
   *
   * function simulate() {
   *   let r = 3;
   *   let data = uniformStorage(particles);
   *   let idx = index.x;
   *   let pos = data[idx].position;
   *   let vel = data[idx].velocity;
   *   pos = pos + vel;
   *   if (pos.x > width/2 - r || pos.x < -height/2 + r) {
   *     vel.x = -vel.x;
   *     pos.x = clamp(pos.x, -width/2 + r, width/2 - r);
   *   }
   *   if (pos.y > height/2 - r || pos.y < -height/2 + r) {
   *     vel.y = -vel.y;
   *     pos.y = clamp(pos.y, -height/2 + r, height/2 - r);
   *   }
   *   data[idx].position = pos;
   *   data[idx].velocity = vel;
   * }
   *
   * function display() {
   *   let data = uniformStorage(particles);
   *   worldInputs.begin();
   *   let pos = data[instanceIndex].position;
   *   worldInputs.position.xy += pos;
   *   worldInputs.end();
   * }
   *
   * function draw() {
   *   background(30);
   *   compute(computeShader, numParticles);
   *   noStroke();
   *   fill(255);
   *   lights();
   *   shader(displayShader);
   *   instances(numParticles).sphere(3);
   * }
   * ```
   *
   * You can also pass `y` and `z` to loop in up to three dimensions, using
   * `index.y` and `index.z` to get the position in each. This is useful for
   * working with 2D grids, like in the Game of Life example below.
   *
   * ```js example
   * let cells;
   * let nextCells;
   * let gameShader;
   * let displayShader;
   * const W = 100;
   * const H = 100;
   *
   * async function setup() {
   *   await createCanvas(100, 100, WEBGPU);
   *
   *   let initial = new Float32Array(W * H);
   *   for (let i = 0; i < initial.length; i++) {
   *     initial[i] = random() > 0.7 ? 1 : 0;
   *   }
   *   cells = createStorage(initial);
   *   nextCells = createStorage(W * H);
   *
   *   gameShader = buildComputeShader(simulate);
   *   displayShader = buildFilterShader(display);
   *   describe('An animated Game of Life simulation displayed as black and white pixels.');
   * }
   *
   * function simulate() {
   *   let current = uniformStorage(() => cells);
   *   let next = uniformStorage(() => nextCells);
   *   let w = uniformInt(() => W);
   *   let h = uniformInt(() => H);
   *   let x = index.x;
   *   let y = index.y;
   *
   *   let n = 0;
   *   for (let dy = -1; dy <= 1; dy++) {
   *     for (let dx = -1; dx <= 1; dx++) {
   *       if (dx != 0 || dy != 0) {
   *         let nx = (x + dx + w) % w;
   *         let ny = (y + dy + h) % h;
   *         n += current[ny * w + nx];
   *       }
   *     }
   *   }
   *
   *   let alive = current[y * w + x];
   *   let nextOutput = 0;
   *   if (alive == 1) {
   *     if (abs(n - 2) < 0.1 || abs(n - 3) < 0.1) {
   *       nextOutput = 1;
   *     }
   *   } else {
   *     if (abs(n - 3) < 0.1) {
   *       nextOutput = 1;
   *     }
   *   }
   *   next[y * w + x] = nextOutput;
   * }
   *
   * function display() {
   *   let data = uniformStorage(() => cells);
   *   let w = uniformInt(() => W);
   *   let h = uniformInt(() => H);
   *
   *   filterColor.begin();
   *   let x = floor(filterColor.texCoord.x * w);
   *   let y = floor(filterColor.texCoord.y * h);
   *   let alive = data[y * w + x];
   *   filterColor.set([alive, alive, alive, 1]);
   *   filterColor.end();
   * }
   *
   * function draw() {
   *   compute(gameShader, W, H);
   *   [nextCells, cells] = [cells, nextCells];
   *   filter(displayShader);
   * }
   * ```
   *
   * @method compute
   * @submodule p5.strands
   * @beta
   * @webgpu
   * @webgpuOnly
   * @param {p5.Shader} shader The compute shader to run.
   * @param {Number} x Number of invocations in the X dimension.
   * @param {Number} [y=1] Number of invocations in the Y dimension.
   * @param {Number} [z=1] Number of invocations in the Z dimension.
   */
  fn.compute = function (shader, x, y, z) {
    if (!this._renderer.compute) {
      throw new Error(
        `compute() is only available with the WebGPU renderer. ${webGPUAddonMessage}`
      );
    }
    this._renderer.compute(shader, x, y, z);
  };

  /**
   * Information about the current iteration of a compute shader.
   *
   * Use it inside a
   * <a href="#/p5/buildComputeShader">`buildComputeShader()`</a>
   * function to write a loop that runs in parallel on the GPU.
   *
   * `index` is a three-component vector with the current index
   *  across all dimensions passed to
   *  <a href="#/p5/compute">`compute()`</a>. For example, use
   *  `index.x` to get the index when looping in one dimension.
   *
   * @property index
   * @submodule p5.strands
   * @beta
   * @webgpu
   * @webgpuOnly
   */
}

export default renderer3D;

if (typeof p5 !== 'undefined') {
  p5.registerAddon(renderer3D);
}
