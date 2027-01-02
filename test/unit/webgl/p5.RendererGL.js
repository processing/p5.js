import { suite, vi } from 'vitest';
import p5 from '../../../src/app.js';
import '../../js/chai_helpers';
const toArray = typedArray => Array.from(typedArray);
import { FES } from '../../../src/friendly_errors/fes';
import { createCpuHelpers } from '../../../src/webgl/strands_jsBackend.js';

suite('p5.RendererGL', function () {
  var myp5;

  beforeEach(function () {
    myp5 = new p5(function (p) {
      p.setup = function () {};
      p.draw = function () {};
    });
  });

  afterEach(function () {
    myp5.remove();
  });

  suite('createCanvas(w, h, WEBGL)', function () {
    test('creates a p5.RendererGL renderer', function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      assert.instanceOf(myp5._renderer, p5.RendererGL);
    });
  });

  suite('noSmooth() canvas position preservation', function () {
    test('should maintain the canvas position after calling noSmooth()', function () {
      myp5.createCanvas(300, 300, myp5.WEBGL);
      let cnv = myp5.canvas;
      cnv.style.position = 'absolute';
      cnv.style.top = '150px';
      cnv.style.left = '50px';
      const originalTop = cnv.style.top;
      const originalLeft = cnv.style.left;

      // Calling noSmooth()
      myp5.noSmooth();
      assert.equal(cnv.style.top, originalTop);
      assert.equal(cnv.style.left, originalLeft);
    });
  });

  suite('webglVersion', function () {
    test('should return WEBGL2 by default', function () {
      myp5.createCanvas(10, 10, myp5.WEBGL);
      assert.equal(myp5.webglVersion, myp5.WEBGL2);
    });

    test('should return WEBGL1 after setAttributes', function () {
      myp5.createCanvas(10, 10, myp5.WEBGL);
      myp5.setAttributes({ version: 1 });
      assert.equal(myp5.webglVersion, myp5.WEBGL);
    });

    // NOTE: should graphics always create WebGL2 canvas?
    test.skip('works on p5.Graphics', function () {
      myp5.createCanvas(10, 10, myp5.WEBGL);
      myp5.setAttributes({ version: 1 });
      const g = myp5.createGraphics(10, 10, myp5.WEBGL);
      assert.equal(myp5.webglVersion, myp5.WEBGL);
      assert.equal(g.webglVersion, myp5.WEBGL2);
    });

    suite('when WebGL2 is unavailable', function () {
      let prevGetContext;
      beforeAll(function () {
        prevGetContext = HTMLCanvasElement.prototype.getContext;
        // Mock WebGL2 being unavailable
        HTMLCanvasElement.prototype.getContext = function (type, attrs) {
          if (type === 'webgl2') {
            return undefined;
          } else {
            return prevGetContext.call(this, type, attrs);
          }
        };
      });

      afterAll(function () {
        // Put back the actual implementation
        HTMLCanvasElement.prototype.getContext = prevGetContext;
      });

      test('should return WEBGL1', function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        assert.equal(myp5.webglVersion, myp5.WEBGL);
      });
    });
  });

  suite('p5.strands', function () {
    suite('experimental usage warning', function () {
      let logSpy;
      beforeEach(function() {
        logSpy = vi.spyOn(FES, 'log');
        myp5.createCanvas(5, 5, myp5.WEBGL);
      });

      afterEach(function() {
        logSpy.mockRestore();
      });

      test('shader creation logs a warning', function() {
        const shader = myp5.buildMaterialShader(() => {});
        expect(logSpy).toHaveBeenCalled();
        expect(logSpy.mock.calls.length).toEqual(1);
      });

      test('warning logs only once with multiple shaders', function() {
        const shader = myp5.buildMaterialShader(() => {});
        const shader2 = myp5.buildMaterialShader(() => {});
        expect(logSpy).toHaveBeenCalled();
        expect(logSpy.mock.calls.length).toEqual(1);
      });

      test('warning logs only once with multiple strands calls', function() {
        const shader = myp5.buildMaterialShader(() => {});
        const shader2 = myp5.buildFilterShader(() => {});
        expect(logSpy).toHaveBeenCalled();
        expect(logSpy.mock.calls.length).toEqual(1);
      });

      suite('with FES disabled', function() {
        let prevDisableFriendlyErrors;

        beforeEach(function() {
          prevDisableFriendlyErrors = p5.disableFriendlyErrors;
          p5.disableFriendlyErrors = true;
        });

        afterEach(function() {
          p5.disableFriendlyErrors = prevDisableFriendlyErrors;
        });

        test('no warnings are logged', function() {
          const shader = myp5.buildMaterialShader(() => {});
          expect(logSpy).not.toHaveBeenCalled();
        });
      });
    });

    suite('experimental transforms warning', function () {
      let logSpy;
      const transformsDocURL =
        'https://p5js.org/contribute/p5.strands/#transforms-and-matrices';

      beforeEach(function() {
        logSpy = vi.spyOn(FES, 'log');
        myp5.createCanvas(5, 5, myp5.WEBGL);
      });

      afterEach(function() {
        logSpy.mockRestore();
      });

      // FES.log is a tagged template, so each call is (strings, ...values), and
      // the link to the doc section is one of the values.
      const transformWarnings = () =>
        logSpy.mock.calls.filter(call => call.includes(transformsDocURL));

      function buildShaderWithTransforms() {
        return myp5.buildMaterialShader(() => {
          myp5.getWorldInputs(inputs => {
            let t = myp5.transform3D();
            t = myp5.translate(t, 10, 0, 0);
            t = myp5.rotateX(t, 0.5);
            inputs.position = myp5.transformPoint(t, inputs.position);
            return inputs;
          });
        }, { myp5 });
      }

      test('using transforms in a shader logs a warning linking to the doc section', function() {
        buildShaderWithTransforms();
        const warnings = transformWarnings();
        expect(warnings.length).toEqual(1);
        const [, message] = warnings[0];
        expect(message).toContain('p5.strands transforms are experimental');
        // The general p5.strands warning is still logged alongside it
        expect(logSpy.mock.calls.length).toEqual(2);
      });

      test('warning logs only once with multiple shaders', function() {
        buildShaderWithTransforms();
        buildShaderWithTransforms();
        expect(transformWarnings().length).toEqual(1);
      });

      test('regular transforms outside of a shader do not log a warning', function() {
        myp5.translate(10, 0, 0);
        myp5.rotate(0.5);
        myp5.rotateX(0.5);
        myp5.scale(2);
        expect(transformWarnings().length).toEqual(0);
      });

      suite('with FES disabled', function() {
        let prevDisableFriendlyErrors;

        beforeEach(function() {
          prevDisableFriendlyErrors = p5.disableFriendlyErrors;
          p5.disableFriendlyErrors = true;
        });

        afterEach(function() {
          p5.disableFriendlyErrors = prevDisableFriendlyErrors;
        });

        test('no warnings are logged', function() {
          buildShaderWithTransforms();
          expect(logSpy).not.toHaveBeenCalled();
        });
      });
    });

    test('a uniform whose name matches a hook parameter name does not break', function () {
      myp5.createCanvas(10, 10, myp5.WEBGL);
      myp5.pixelDensity(1);

      // 'color' is the GLSL parameter name of the getFinalColor hook's first argument.
      // Creating a uniform with the same name used to cause a GLSL name clash.
      const myShader = myp5.baseColorShader().modify(
        () => {
          const color = myp5.uniformFloat('color', 0.5);
          myp5.finalColor.begin();
          myp5.finalColor.set([color, color, color, 1]);
          myp5.finalColor.end();
        },
        { myp5 }
      );

      myp5.background(0);
      myp5.noStroke();
      myp5.shader(myShader);
      myp5.plane(myp5.width, myp5.height);

      const pixel = myp5.get(5, 5);
      assert.approximately(pixel[0], 128, 1);
      assert.equal(pixel[0], pixel[1]);
      assert.equal(pixel[1], pixel[2]);
      assert.equal(pixel[3], 255);
    });
  });

  suite('texture binding', function () {
    test('setting a custom texture works', function () {
      myp5.createCanvas(10, 10, myp5.WEBGL);
      myp5.background(255);

      const myShader = myp5.baseMaterialShader().modify({
        uniforms: {
          'sampler2D myTex': undefined
        },
        'Inputs getPixelInputs': `(Inputs inputs) {
          inputs.color = texture(myTex, inputs.texCoord);
          return inputs;
        }`
      });

      // Make a red texture
      const tex = myp5.createFramebuffer();
      tex.draw(() => myp5.background('red'));

      myp5.shader(myShader);
      myp5.fill('blue');
      myp5.noStroke();
      myShader.setUniform('myTex', tex);

      myp5.rectMode(myp5.CENTER);
      myp5.rect(0, 0, myp5.width, myp5.height);

      // It should be red
      assert.deepEqual(myp5.get(5, 5), [255, 0, 0, 255]);
    });

    test('textures remain bound after each draw call', function () {
      myp5.createCanvas(20, 10, myp5.WEBGL);
      myp5.background(255);

      const myShader = myp5.baseMaterialShader().modify({
        uniforms: {
          'sampler2D myTex': undefined
        },
        'Inputs getPixelInputs': `(Inputs inputs) {
          inputs.color = texture(myTex, inputs.texCoord);
          return inputs;
        }`
      });

      // Make a red texture
      const tex = myp5.createFramebuffer();
      tex.draw(() => myp5.background('red'));

      myp5.shader(myShader);
      myp5.noStroke();
      myShader.setUniform('myTex', tex);

      myp5.translate(-myp5.width / 2, -myp5.height / 2);
      myp5.rectMode(myp5.CORNER);

      // Draw once to the left
      myp5.rect(0, 0, 10, 10);

      // Draw once to the right
      myp5.rect(10, 0, 10, 10);

      // Both rectangles should be red
      assert.deepEqual(myp5.get(5, 5), [255, 0, 0, 255]);
      assert.deepEqual(myp5.get(15, 5), [255, 0, 0, 255]);
    });

    test('texture() does not remain bound', function () {
      myp5.createCanvas(20, 10, myp5.WEBGL);
      myp5.background(255);

      const myShader = myp5.baseMaterialShader().modify({});

      // Make a red texture
      const tex = myp5.createFramebuffer();
      tex.draw(() => myp5.background('red'));

      myp5.shader(myShader);
      const uSampler = myShader.samplers.find(s => s.name === 'uSampler');

      myp5.push();
      myp5.texture(tex);
      myp5.circle(0, 0, 20);
      expect(uSampler.texture.isFramebufferTexture).toBeTruthy();
      myp5.pop();

      myp5.push();
      // Texture should be unbound now
      myp5.circle(0, 0, 20);
      expect(uSampler.texture.isFramebufferTexture).toBeFalsy();
      myp5.pop();
    });

    test('user-set uSampler on custom shader is not overridden', function () {
      myp5.createCanvas(10, 10, myp5.WEBGL);

      const myShader = myp5.createFilterShader(`precision highp float;
uniform sampler2D uSampler;
varying vec2 vTexCoord;
void main() {
  gl_FragColor = texture2D(uSampler, vTexCoord);
}`);

      const fbo = myp5.createFramebuffer();
      fbo.draw(() => myp5.background('red'));

      myp5.shader(myShader);
      myp5.noStroke();
      myShader.setUniform('uSampler', fbo);

      myp5.plane(myp5.width, myp5.height);

      const pixel = myp5.get(5, 5);
      assert.deepEqual(pixel, [255, 0, 0, 255]);
    });
  });

  suite('default stroke shader', function () {
    test('check activate and deactivating fill and stroke', function () {
      myp5.noStroke();
      assert(
        !myp5._renderer.states.strokeColor,
        'stroke shader still active after noStroke()'
      );
      assert(
        !myp5._renderer.states.doFill,
        'fill shader deactivated by noStroke()'
      );
      myp5.stroke(0);
      myp5.noFill();
      assert(
        !!myp5._renderer.states.strokeColor,
        'stroke shader not active after stroke()'
      );
      assert.isTrue(
        !myp5._renderer.states.fillColor,
        'fill shader still active after noFill()'
      );
    });

    test('coplanar strokes match 2D', function () {
      const getColors = function (mode) {
        myp5.createCanvas(20, 20, mode);
        myp5.pixelDensity(1);
        myp5.background(255);
        myp5.strokeCap(myp5.SQUARE);
        myp5.strokeJoin(myp5.MITER);
        if (mode === myp5.WEBGL) {
          myp5.translate(-myp5.width / 2, -myp5.height / 2);
        }
        myp5.stroke('black');
        myp5.strokeWeight(4);
        myp5.fill('red');
        myp5.rect(10, 10, 15, 15);
        myp5.fill('blue');
        myp5.rect(0, 0, 15, 15);
        myp5.loadPixels();
        return [...myp5.pixels];
      };

      const getPixel = (colors, x, y) => {
        const idx = (y * 20 + x) * 4;
        return colors.slice(idx, idx + 4);
      };

      const colors2D = getColors(myp5.P2D);
      const colorsGL = getColors(myp5.WEBGL);

      assert.deepEqual(getPixel(colorsGL, 10, 10), getPixel(colors2D, 10, 10));
      assert.deepEqual(getPixel(colorsGL, 15, 15), getPixel(colors2D, 15, 15));
    });
  });

  suite('filter shader', function () {
    let frag;
    let notAllBlack;

    beforeAll(function () {
      frag = `precision highp float;
      varying vec2 vTexCoord;

      uniform sampler2D tex0;

      float luma(vec3 color) {
        return dot(color, vec3(0.299, 0.587, 0.114));
      }

      void main() {
        vec2 uv = vTexCoord;
        uv.y = 1.0 - uv.y;
        vec4 sampledColor = texture2D(tex0, uv);
        float gray = luma(sampledColor.rgb);
        gl_FragColor = vec4(gray, gray, gray, 1);
      }`;

      notAllBlack = (pixels, invert) => {
        // black/white canvas could be an indicator of failed shader logic
        let val = invert ? 255 : 0;
        for (let i = 0; i < pixels.length; i++) {
          if (
            pixels[i] !== val ||
            pixels[i + 1] !== val ||
            pixels[i + 2] !== val
          ) {
            return true;
          }
        }
        return false;
      };
    });

    suite('custom shaders', function () {
      function testFilterShader(target) {
        const fragSrc = `precision highp float;
        void main() {
          gl_FragColor = vec4(1.0, 1.0, 0.0, 1.0);
        }`;
        const s = target.createFilterShader(fragSrc);
        target.filter(s);
        target.loadPixels();
        assert.deepEqual(
          target.get(target.width / 2, target.height / 2),
          [255, 255, 0, 255]
        );
      }

      test('work with a 2D main canvas', function () {
        myp5.createCanvas(10, 10);
        testFilterShader(myp5);
      });

      test('work with a WebGL main canvas', function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        testFilterShader(myp5);
      });

      test('work with a 2D graphic', function () {
        myp5.createCanvas(10, 10);
        const graphic = myp5.createGraphics(10, 10);
        testFilterShader(graphic);
      });

      test('work with a WebGL graphic', function () {
        myp5.createCanvas(10, 10);
        const graphic = myp5.createGraphics(10, 10, myp5.WEBGL);
        testFilterShader(graphic);
      });
    });

    test('filter accepts correct params', function () {
      myp5.createCanvas(5, 5, myp5.WEBGL);
      let s = myp5.createFilterShader(frag);
      myp5.filter(s);
      myp5.filter(myp5.POSTERIZE, 64);
    });

    test('secondary graphics layer is instantiated', function () {
      let renderer = myp5.createCanvas(5, 5, myp5.WEBGL);
      let s = myp5.createFilterShader(frag);
      myp5.filter(s);
      assert.notStrictEqual(renderer.filterLayer, undefined);
    });

    test('custom shader makes changes to main canvas', function () {
      myp5.createCanvas(5, 5, myp5.WEBGL);
      let s = myp5.createFilterShader(frag);
      myp5.background('RED');
      myp5.loadPixels();
      let p1 = myp5.pixels.slice(); // copy before pixels is reassigned
      myp5.filter(s);
      myp5.loadPixels();
      let p2 = myp5.pixels;
      assert.notDeepEqual(p1, p2);
    });

    test('secondary graphics layer matches main canvas size', function () {
      let g1 = myp5.createCanvas(5, 5, myp5.WEBGL);
      let s = myp5.createFilterShader(frag);
      myp5.filter(s);
      let g2 = g1.filterLayer;
      assert.deepEqual([g1.width, g1.height], [g2.width, g2.height]);
      myp5.resizeCanvas(4, 4);
      assert.deepEqual([g1.width, g1.height], [g2.width, g2.height]);
    });

    test('Filter graphics layer get resized in 2D mode', function () {
      let g1 = myp5.createCanvas(10, 10);
      let s = myp5.createFilterShader(frag);
      myp5.filter(s);
      myp5.resizeCanvas(5, 15);
      myp5.filter(s);
      assert.equal(g1.width, 5);
      assert.equal(g1.height, 15);
    });

    test('create graphics is unaffected after filter', function () {
      myp5.createCanvas(5, 5, myp5.WEBGL);
      let pg = myp5.createGraphics(5, 5, myp5.WEBGL);
      pg.circle(1, 1, 1);
      pg.loadPixels();
      let p1 = pg.pixels.slice();
      let s = myp5.createFilterShader(frag);
      myp5.filter(s);
      pg.loadPixels();
      let p2 = pg.pixels;
      assert.deepEqual(p1, p2);
    });

    test('Applying filter when a camera is applied', function () {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      let s1 = myp5.createFilterShader(frag);
      myp5.push();
      myp5.background('RED');
      myp5.camera(0, 0, 800);
      myp5.fill('blue');
      myp5.square(-120, -120, -50);
      myp5.filter(s1);
      myp5.loadPixels();
      let p1 = myp5.pixels.slice();
      myp5.pop();
      myp5.clear();
      myp5.push();
      myp5.background('RED');
      myp5.fill('blue');
      myp5.square(-120, -120, -50);
      myp5.filter(s1);
      myp5.loadPixels();
      let p2 = myp5.pixels.slice();
      myp5.pop();
      assert.deepEqual(p1, p2);
    });

    test('stroke and other settings are unaffected after filter', function () {
      let c = myp5.createCanvas(5, 5, myp5.WEBGL);
      let getShapeAttributes = () => [
        c.states.ellipseMode,
        c.drawingContext.imageSmoothingEnabled,
        c.states.rectMode,
        c.curStrokeWeight,
        c.curStrokeCap,
        c.curStrokeJoin,
        c.curStrokeColor
      ];
      let a1 = getShapeAttributes();
      let s = myp5.createFilterShader(frag);
      myp5.filter(s);
      let a2 = getShapeAttributes();
      console.log(a1);
      assert.deepEqual(a1, a2);
    });

    test('geometries added after filter do not have shader applied', function () {
      myp5.createCanvas(4, 4, myp5.WEBGL);
      let s = myp5.createFilterShader(frag);
      myp5.filter(s);
      myp5.fill('RED');
      myp5.noStroke();
      myp5.rect(-2, -2, 2, 2);
      myp5.loadPixels();
      assert.equal(myp5.pixels[0], 255);
    });

    test('createFilterShader takes a custom frag shader src', function () {
      let testCreateFilterShader = () => {
        myp5.createCanvas(4, 4, myp5.WEBGL);
        let s = myp5.createFilterShader(frag);
        myp5.filter(s);
      };
      assert.doesNotThrow(testCreateFilterShader, 'this should not throw');
    });

    test('filter shader works on a p5.Graphics', function () {
      myp5.createCanvas(3, 3, myp5.WEBGL);
      let pg = myp5.createGraphics(3, 3, myp5.WEBGL);
      let s = pg.createFilterShader(frag);
      pg.background('RED');
      pg.loadPixels();
      let p1 = pg.pixels.slice();
      pg.filter(s);
      pg.loadPixels();
      let p2 = pg.pixels;
      assert.notDeepEqual(p1, p2);
    });

    test('POSTERIZE, BLUR, THRESHOLD work without supplied param', function () {
      let testDefaultParams = () => {
        myp5.createCanvas(3, 3, myp5.WEBGL);
        myp5.filter(myp5.POSTERIZE);
        myp5.filter(myp5.BLUR);
        myp5.filter(myp5.THRESHOLD);
      };
      assert.doesNotThrow(testDefaultParams, 'this should not throw');
    });

    test('filters make changes to canvas', function () {
      myp5.createCanvas(20, 20);
      myp5.circle(10, 10, 12);
      let operations = [
        myp5.BLUR,
        myp5.THRESHOLD,
        myp5.POSTERIZE,
        myp5.INVERT,
        myp5.DILATE,
        myp5.ERODE,
        myp5.GRAY,
        myp5.OPAQUE
      ];
      for (let operation of operations) {
        myp5.filter(operation);
        myp5.loadPixels();
        assert(notAllBlack(myp5.pixels));
        assert(notAllBlack(myp5.pixels, true));
      }
    });

    test('feedback effects can be prevented (ie. clear() works)', function () {
      myp5.createCanvas(20, 20);
      let drawAndFilter = () => {
        myp5.circle(5, 5, 8);
        myp5.filter(myp5.BLUR);
      };
      let getPixels = () => {
        myp5.loadPixels();
        return myp5.pixels.slice();
      };

      drawAndFilter();
      let p1 = getPixels();

      for (let i = 0; i < 5; i++) {
        myp5.clear();
        drawAndFilter();
      }
      let p2 = getPixels();

      assert.arrayApproximately(p1, p2, 1);
    });

    test('createFilterShader() accepts shader fragments in webgl version 2', function () {
      myp5.createCanvas(5, 5, myp5.WEBGL);
      let s = myp5.createFilterShader(`#version 300 es
        precision highp float;
        in vec2 vTexCoord;
        out vec4 outColor;

        uniform sampler2D tex0;

        void main() {
          vec4 sampledColor = texture(tex0, vTexCoord);
          sampledColor.b = 1.0;
          outColor = sampledColor;
        }
      `);
      myp5.filter(s);
    });

    test('BLUR parameters make different output', function () {
      myp5.createCanvas(10, 10, myp5.WEBGL);
      let startDraw = () => {
        myp5.clear();
        myp5.fill('RED');
        myp5.circle(0, 0, 8);
      };
      let getPixels = () => {
        myp5.loadPixels();
        return myp5.pixels.slice();
      };
      startDraw();
      myp5.filter(myp5.BLUR, 3);
      let p1 = getPixels();
      startDraw();
      myp5.filter(myp5.BLUR, 10);
      let p2 = getPixels();
      startDraw();
      myp5.filter(myp5.BLUR, 50);
      let p3 = getPixels();
      assert.notDeepEqual(p1, p2);
      assert.notDeepEqual(p2, p3);
    });

    test('POSTERIZE parameters make different output', function () {
      myp5.createCanvas(10, 10, myp5.WEBGL);
      let startDraw = () => {
        myp5.clear();
        myp5.fill('CORAL');
        myp5.circle(0, 0, 8);
        myp5.fill('CORNFLOWERBLUE');
        myp5.circle(2, 2, 8);
      };
      let getPixels = () => {
        myp5.loadPixels();
        return myp5.pixels.slice();
      };
      startDraw();
      myp5.filter(myp5.POSTERIZE, 2);
      let p1 = getPixels();
      startDraw();
      myp5.filter(myp5.POSTERIZE, 4);
      let p2 = getPixels();
      assert.notDeepEqual(p1, p2);
    });

    test('THRESHOLD parameters make different output', function () {
      myp5.createCanvas(10, 10, myp5.WEBGL);
      let startDraw = () => {
        myp5.clear();
        myp5.fill('RED');
        myp5.circle(0, 0, 8);
      };
      let getPixels = () => {
        myp5.loadPixels();
        return myp5.pixels.slice();
      };
      startDraw();
      myp5.filter(myp5.THRESHOLD, 0.1);
      let p1 = getPixels();
      startDraw();
      myp5.filter(myp5.THRESHOLD, 0.9);
      let p2 = getPixels();
      assert.notDeepEqual(p1, p2);
    });

    suite('external context', function () {
      const cases = [
        ['no modification', () => {}],
        ['corner rectMode', () => myp5.rectMode(myp5.CORNER)],
        ['corners rectMode', () => myp5.rectMode(myp5.CORNERS)],
        ['center rectMode', () => myp5.rectMode(myp5.CENTER)],
        ['corner imageMode', () => myp5.imageMode(myp5.CORNER)],
        ['corners imageMode', () => myp5.imageMode(myp5.CORNERS)],
        ['center imageMode', () => myp5.imageMode(myp5.CENTER)],
        ['blend blendMode', () => myp5.blendMode(myp5.BLEND)],
        ['add blendMode', () => myp5.blendMode(myp5.ADD)],
        ['multiply blendMode', () => myp5.blendMode(myp5.MULTIPLY)]
      ];

      const getFilteredPixels = (mode, initialize, filterType) => {
        myp5.createCanvas(10, 10, mode === 'p2d' ? myp5.P2D : myp5.WEBGL);
        myp5.pixelDensity(1);
        myp5.background(255);
        if (mode === 'webgl') {
          myp5.translate(-5, -5);
        }
        myp5.noStroke();
        myp5.fill(255, 0, 0);
        myp5.rectMode(myp5.CORNER);
        myp5.rect(3, 3, 4, 4);
        initialize();
        myp5.filter(filterType);
        myp5.loadPixels();
        const pixels = [...myp5.pixels];
        myp5.remove();
        return pixels;
      };

      for (const filterType of ['blur', 'invert']) {
        suite(`${filterType} filter`, function () {
          for (const mode of ['p2d', 'webgl']) {
            suite(`${mode} mode`, function () {
              let defaultPixels;
              beforeEach(() => {
                defaultPixels = getFilteredPixels('p2d', () => {}, filterType);
              });

              for (const [name, initialize] of cases) {
                test(name, function () {
                  const pixels = getFilteredPixels(
                    mode,
                    initialize,
                    filterType
                  );
                  assert.deepEqual(pixels, defaultPixels);
                });
              }
            });
          }
        });
      }
    });
  });

  test('contours match 2D', function () {
    const getColors = function (mode) {
      myp5.createCanvas(50, 50, mode);
      myp5.pixelDensity(1);
      myp5.background(200);
      myp5.strokeCap(myp5.SQUARE);
      myp5.strokeJoin(myp5.MITER);
      if (mode === myp5.WEBGL) {
        myp5.translate(-myp5.width / 2, -myp5.height / 2);
      }
      myp5.stroke('black');
      myp5.strokeWeight(2);
      myp5.translate(25, 25);
      myp5.beginShape();
      // Exterior part of shape, clockwise winding
      myp5.vertex(-20, -20);
      myp5.vertex(20, -20);
      myp5.vertex(20, 20);
      myp5.vertex(-20, 20);
      // Interior part of shape, counter-clockwise winding
      myp5.beginContour();
      myp5.vertex(-10, -10);
      myp5.vertex(-10, 10);
      myp5.vertex(10, 10);
      myp5.vertex(10, -10);
      myp5.endContour();
      myp5.endShape(myp5.CLOSE);
      myp5.loadPixels();
      const img = myp5._renderer.canvas.toDataURL();
      return { pixels: [...myp5.pixels], img };
    };

    let ok = true;
    const colors2D = getColors(myp5.P2D);
    const colorsGL = getColors(myp5.WEBGL);
    for (let i = 0; i < colors2D.pixels.length; i++) {
      if (colors2D.pixels[i] !== colorsGL.pixels[i]) {
        ok = false;
        break;
      }
    }
    if (!ok) {
      throw new Error(
        `Expected match:\n\n2D: ${colors2D.img}\n\nWebGL: ${colorsGL.img}`
      );
    }
  });

  suite('text shader', function () {
    test.todo('rendering looks the same in WebGL1 and 2', function () {
      myp5.loadFont('/test/unit/assets/Inconsolata-Bold.ttf', function (font) {
        const webgl2 = myp5.createGraphics(100, 20, myp5.WEBGL);
        const webgl1 = myp5.createGraphics(100, 20, myp5.WEBGL);
        webgl1.setAttributes({ version: 1 }); // no longer exists ?

        for (const graphic of [webgl1, webgl2]) {
          graphic.background(255);
          graphic.fill(0);
          graphic.textFont(font);
          graphic.textAlign(myp5.CENTER, myp5.CENTER);
          graphic.text(
            'Hello!',
            -graphic.width / 2,
            -graphic.height / 2,
            graphic.width,
            graphic.height
          );
          graphic.loadPixels();
        }

        assert.deepEqual(webgl1.pixels, webgl2.pixels);
      });
    });
  });

  suite('push() and pop() work in WEBGL Mode', function () {
    test('push/pop and translation works as expected in WEBGL Mode', function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      var modelMatrixBefore = myp5._renderer.states.uModelMatrix.copy();
      var viewMatrixBefore = myp5._renderer.states.uViewMatrix.copy();

      myp5.push();
      // Change view
      myp5.camera(0, 0, -500);
      // Change model
      myp5.rotateX(Math.random(0, 100));
      myp5.translate(20, 100, 5);
      // Check if the model matrix has changed
      assert.notDeepEqual(
        modelMatrixBefore.mat4,
        myp5._renderer.states.uModelMatrix.mat4
      );
      // Check if the view matrix has changed
      assert.notDeepEqual(
        viewMatrixBefore.mat4,
        myp5._renderer.states.uViewMatrix.mat4
      );
      myp5.pop();
      // Check if both the model and view matrices are restored after popping
      assert.deepEqual(
        modelMatrixBefore.mat4,
        myp5._renderer.states.uModelMatrix.mat4
      );
      assert.deepEqual(
        viewMatrixBefore.mat4,
        myp5._renderer.states.uViewMatrix.mat4
      );
    });

    test('push/pop and directionalLight() works', function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      myp5.directionalLight(255, 0, 0, 0, 0, 0);
      var dirDiffuseColors =
        myp5._renderer.states.directionalLightDiffuseColors.slice();
      var dirSpecularColors =
        myp5._renderer.states.directionalLightSpecularColors.slice();
      var dirLightDirections =
        myp5._renderer.states.directionalLightDirections.slice();
      myp5.push();
      myp5.directionalLight(0, 0, 255, 0, 10, 5);
      assert.notEqual(
        dirDiffuseColors,
        myp5._renderer.states.directionalLightDiffuseColors
      );
      assert.notEqual(
        dirSpecularColors,
        myp5._renderer.states.directionalLightSpecularColors
      );
      assert.notEqual(
        dirLightDirections,
        myp5._renderer.states.directionalLightDirections
      );
      myp5.pop();
      assert.deepEqual(
        dirDiffuseColors,
        myp5._renderer.states.directionalLightDiffuseColors
      );
      assert.deepEqual(
        dirSpecularColors,
        myp5._renderer.states.directionalLightSpecularColors
      );
      assert.deepEqual(
        dirLightDirections,
        myp5._renderer.states.directionalLightDirections
      );
    });

    test('push/pop and ambientLight() works', function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      myp5.ambientLight(100, 0, 100);
      myp5.ambientLight(0, 0, 200);
      var ambColors = myp5._renderer.states.ambientLightColors.slice();
      myp5.push();
      myp5.ambientLight(0, 0, 0);
      assert.notEqual(ambColors, myp5._renderer.states.ambientLightColors);
      myp5.pop();
      assert.deepEqual(ambColors, myp5._renderer.states.ambientLightColors);
    });

    test('push/pop and pointLight() works', function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      myp5.pointLight(255, 0, 0, 0, 0, 0);
      var pointDiffuseColors =
        myp5._renderer.states.pointLightDiffuseColors.slice();
      var pointSpecularColors =
        myp5._renderer.states.pointLightSpecularColors.slice();
      var pointLocs = myp5._renderer.states.pointLightPositions.slice();
      myp5.push();
      myp5.pointLight(0, 0, 255, 0, 10, 5);
      assert.notEqual(
        pointDiffuseColors,
        myp5._renderer.states.pointLightDiffuseColors
      );
      assert.notEqual(
        pointSpecularColors,
        myp5._renderer.states.pointLightSpecularColors
      );
      assert.notEqual(pointLocs, myp5._renderer.states.pointLightPositions);
      myp5.pop();
      assert.deepEqual(
        pointDiffuseColors,
        myp5._renderer.states.pointLightDiffuseColors
      );
      assert.deepEqual(
        pointSpecularColors,
        myp5._renderer.states.pointLightSpecularColors
      );
      assert.deepEqual(pointLocs, myp5._renderer.states.pointLightPositions);
    });

    test('push/pop and specularColor() works', function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      myp5.specularColor(255, 0, 0);
      var specularColors = myp5._renderer.states.specularColors.slice();
      myp5.push();
      myp5.specularColor(0, 0, 255);
      assert.notEqual(specularColors, myp5._renderer.states.specularColors);
      myp5.pop();
      assert.deepEqual(specularColors, myp5._renderer.states.specularColors);
    });

    test('push/pop and spotLight() works', function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      myp5.spotLight(255, 0, 255, 1, 2, 3, 0, 1, 0, Math.PI / 4, 7);
      let spotLightDiffuseColors =
        myp5._renderer.states.spotLightDiffuseColors.slice();
      let spotLightSpecularColors =
        myp5._renderer.states.spotLightSpecularColors.slice();
      let spotLightPositions = myp5._renderer.states.spotLightPositions.slice();
      let spotLightDirections =
        myp5._renderer.states.spotLightDirections.slice();
      let spotLightAngle = myp5._renderer.states.spotLightAngle.slice();
      let spotLightConc = myp5._renderer.states.spotLightConc.slice();
      myp5.push();
      myp5.spotLight(255, 0, 0, 2, 2, 3, 1, 0, 0, Math.PI / 3, 8);
      assert.notEqual(
        spotLightDiffuseColors,
        myp5._renderer.states.spotLightDiffuseColors
      );
      assert.notEqual(
        spotLightSpecularColors,
        myp5._renderer.states.spotLightSpecularColors
      );
      assert.notEqual(
        spotLightPositions,
        myp5._renderer.states.spotLightPositions
      );
      assert.notEqual(
        spotLightDirections,
        myp5._renderer.states.spotLightDirections
      );
      assert.notEqual(spotLightAngle, myp5._renderer.states.spotLightAngle);
      assert.notEqual(spotLightConc, myp5._renderer.states.spotLightConc);
      myp5.pop();
      assert.deepEqual(
        spotLightDiffuseColors,
        myp5._renderer.states.spotLightDiffuseColors
      );
      assert.deepEqual(
        spotLightSpecularColors,
        myp5._renderer.states.spotLightSpecularColors
      );
      assert.deepEqual(
        spotLightPositions,
        myp5._renderer.states.spotLightPositions
      );
      assert.deepEqual(
        spotLightDirections,
        myp5._renderer.states.spotLightDirections
      );
      assert.deepEqual(spotLightAngle, myp5._renderer.states.spotLightAngle);
      assert.deepEqual(spotLightConc, myp5._renderer.states.spotLightConc);
    });

    test('push/pop and noLights() works', function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      myp5.ambientLight(0, 0, 200);
      var ambColors = myp5._renderer.states.ambientLightColors.slice();
      myp5.push();
      myp5.ambientLight(0, 200, 0);
      var ambPopColors = myp5._renderer.states.ambientLightColors.slice();
      myp5.noLights();
      assert.notEqual(ambColors, myp5._renderer.states.ambientLightColors);
      assert.notEqual(ambPopColors, myp5._renderer.states.ambientLightColors);
      myp5.pop();
      assert.deepEqual(ambColors, myp5._renderer.states.ambientLightColors);
    });

    test('push/pop and texture() works', function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      var tex1 = myp5.createGraphics(1, 1);
      myp5.texture(tex1);
      assert.equal(tex1, myp5._renderer.states._tex);
      myp5.push();
      var tex2 = myp5.createGraphics(2, 2);
      myp5.texture(tex2);
      assert.equal(tex2, myp5._renderer.states._tex);
      assert.notEqual(tex1, myp5._renderer.states._tex);
      myp5.pop();
      assert.equal(tex1, myp5._renderer.states._tex);
    });

    test('ambientLight() changes when metalness is applied', function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      myp5.ambientLight(255, 255, 255);
      myp5.noStroke();
      myp5.metalness(100000);
      myp5.sphere(50);
      expect(myp5._renderer.mixedAmbientLight).to.not.deep.equal(
        myp5._renderer.states.ambientLightColors
      );
    });

    test('specularColor transforms to fill color when metalness is applied', function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      myp5.fill(0, 0, 0, 0);
      myp5.specularMaterial(255, 255, 255, 255);
      myp5.noStroke();
      myp5.metalness(100000);
      myp5.sphere(50);
      expect(myp5._renderer.mixedSpecularColor).to.deep.equal(
        myp5._renderer.states.curFillColor
      );
    });

    test('push/pop and shader() works with fill shaders by default', function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      var fillShader1 = myp5._renderer._getLightShader();
      var fillShader2 = myp5._renderer._getColorShader();
      myp5.shader(fillShader1);
      assert.equal(fillShader1, myp5._renderer.states.userFillShader);
      myp5.push();
      myp5.shader(fillShader2);
      assert.equal(fillShader2, myp5._renderer.states.userFillShader);
      assert.notEqual(fillShader1, myp5._renderer.states.userFillShader);
      myp5.pop();
      assert.equal(fillShader1, myp5._renderer.states.userFillShader);
    });

    test('push/pop builds/unbuilds stack properly', function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      var col1 = myp5.color(255, 0, 0);
      var col2 = myp5.color(0, 255, 0);
      for (var i = 0; i < 10; i++) {
        myp5.push();
        if (i % 2 === 0) {
          myp5.fill(col1);
        } else {
          myp5.fill(col2);
        }
      }
      for (var j = i; j > 0; j--) {
        if (j % 2 === 0) {
          assert.deepEqual(col2._array, myp5._renderer.states.curFillColor);
        } else {
          assert.deepEqual(col1._array, myp5._renderer.states.curFillColor);
        }
        myp5.pop();
      }
      assert.isTrue(myp5._styles.length === 0);
    });
  });

  suite('applying cameras', function () {
    test('changing cameras keeps transforms', function () {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      const origModelMatrix = myp5._renderer.states.uModelMatrix.copy();

      const cam2 = myp5.createCamera();
      cam2.setPosition(0, 0, -500);
      const cam1 = myp5.createCamera();

      // cam1 is applied right now so technically this is redundant
      myp5.setCamera(cam1);
      const cam1Matrix = cam1.cameraMatrix.copy();
      assert.deepEqual(
        toArray(myp5._renderer.states.uViewMatrix.mat4),
        toArray(cam1Matrix.mat4)
      );

      // Translation only changes the model matrix
      myp5.translate(100, 0, 0);
      assert.notDeepEqual(
        myp5._renderer.states.uModelMatrix.mat4,
        origModelMatrix.mat4
      );
      assert.deepEqual(
        toArray(myp5._renderer.states.uViewMatrix.mat4),
        toArray(cam1Matrix.mat4)
      );

      // Switchnig cameras only changes the view matrix
      const transformedModel = myp5._renderer.states.uModelMatrix.copy();
      myp5.setCamera(cam2);
      assert.deepEqual(
        toArray(myp5._renderer.states.uModelMatrix.mat4),
        toArray(transformedModel.mat4)
      );
      assert.notDeepEqual(
        myp5._renderer.states.uViewMatrix.mat4,
        cam1Matrix.mat4
      );
    });
  });

  suite('materials', function () {
    test('ambient color defaults to the fill color', function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      myp5.noStroke();
      myp5.lights();
      myp5.fill('red');
      myp5.sphere(25);
      const pixel = myp5.get(50, 50);
      expect(pixel[0]).to.equal(221);
      expect(pixel[1]).to.equal(0);
      expect(pixel[2]).to.equal(0);
    });

    test('ambient color can be set manually', function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      myp5.noStroke();
      myp5.lights();
      myp5.fill('red');
      myp5.ambientMaterial(255, 255, 255);
      myp5.sphere(25);
      const pixel = myp5.get(50, 50);
      expect(pixel[0]).to.equal(221);
      expect(pixel[1]).to.equal(128);
      expect(pixel[2]).to.equal(128);
    });

    test('specular is not lost by texture()', function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      const tex = myp5.createGraphics(100, 100);
      tex.background(64);
      myp5.noStroke();
      myp5.lights();

      myp5.specularMaterial(128);
      myp5.texture(tex);

      myp5.plane(100);
      const pixel = myp5.get(50, 50);
      assert.deepEqual(pixel, [184, 184, 184, 255]);
    });

    test('specularMaterial() does not kill texture', function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      const tex = myp5.createGraphics(100, 100);
      tex.background(64);
      myp5.noStroke();
      myp5.lights();

      myp5.texture(tex);
      myp5.specularMaterial(128);

      myp5.plane(100);
      const pixel = myp5.get(50, 50);
      assert.deepEqual(pixel, [184, 184, 184, 255]);
    });

    test('ambientMaterial() does not kill texture', function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      const tex = myp5.createGraphics(100, 100);
      tex.background(64);
      myp5.noStroke();
      myp5.lights();

      myp5.texture(tex);
      myp5.ambientMaterial(128);

      myp5.plane(100);
      const pixel = myp5.get(50, 50);
      assert.deepEqual(pixel, [88, 88, 88, 255]);
    });

    test('emissiveMaterial() does not kill texture', function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      const tex = myp5.createGraphics(100, 100);
      tex.background(64);
      myp5.noStroke();
      myp5.lights();

      myp5.texture(tex);
      myp5.emissiveMaterial(128);

      myp5.plane(100);
      const pixel = myp5.get(50, 50);
      assert.deepEqual(pixel, [184, 184, 184, 255]);
    });
  });

  suite('loadpixels()', function () {
    test('loadPixels color check', function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      myp5.background(0, 100, 0);
      myp5.loadPixels();
      var pixels = myp5.pixels;
      assert.deepEqual(pixels[1], 100);
      assert.deepEqual(pixels[3], 255);
    });

    test('get() singlePixel color and size, with loadPixels', function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      myp5.background(100, 115, 100);
      myp5.loadPixels();
      var img = myp5.get(0, 0);
      assert.isTrue(img[1] === 115);
      assert.isTrue(img.length === 4);
    });

    test('updatePixels() matches 2D mode', function () {
      myp5.createCanvas(20, 20);
      myp5.pixelDensity(1);
      const getColors = function (mode) {
        const g = myp5.createGraphics(20, 20, mode);
        g.pixelDensity(1);
        g.background(255);
        g.loadPixels();
        for (let y = 0; y < g.height; y++) {
          for (let x = 0; x < g.width; x++) {
            const idx = (y * g.width + x) * 4;
            g.pixels[idx] = (x / g.width) * 255;
            g.pixels[idx + 1] = (y / g.height) * 255;
            g.pixels[idx + 2] = 255;
            g.pixels[idx + 3] = 255;
          }
        }
        g.updatePixels();
        return g;
      };

      const p2d = getColors(myp5.P2D);
      const webgl = getColors(myp5.WEBGL);
      myp5.image(p2d, 0, 0);
      myp5.blendMode(myp5.DIFFERENCE);
      myp5.image(webgl, 0, 0);
      myp5.loadPixels();

      // There should be no difference, so the result should be all black
      // at 100% opacity. We add +/- 1 for wiggle room to account for precision
      // loss.
      for (let i = 0; i < myp5.pixels.length; i++) {
        expect(myp5.pixels[i]).to.be.closeTo(i % 4 === 3 ? 255 : 0, 1);
      }
    });
  });

  suite('get()', function () {
    var img;
    test('get() size check', function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      img = myp5.get();
      assert.deepEqual(img.width, myp5.width);
    });

    test('get() can create p5.Image', function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      assert.isTrue(img instanceof p5.Image);
    });

    test('get() singlePixel color and size', function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      myp5.background(100, 115, 100);
      img = myp5.get(0, 0);
      assert.isTrue(img[1] === 115);
      assert.isTrue(img.length === 4);
      myp5.loadPixels();
      img = myp5.get(0, 0);
      assert.isTrue(img[1] === 115);
      assert.isTrue(img.length === 4);
    });
  });

  suite('GL Renderer clear()', function () {
    var pg;
    var pixel;
    test('webgl graphics background draws into webgl canvas', function () {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      myp5.background(0, 255, 255, 255);
      pg = myp5.createGraphics(25, 50, myp5.WEBGL);
      pg.background(0);
      myp5.image(pg, -myp5.width / 2, -myp5.height / 2);
      pixel = myp5.get(0, 0);
      assert.deepEqual(pixel, [0, 0, 0, 255]);
    });

    test('transparent GL graphics with GL canvas', function () {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      pg = myp5.createGraphics(25, 50, myp5.WEBGL);
      myp5.background(0, 255, 255);
      pg.clear();
      myp5.image(pg, -myp5.width / 2, -myp5.height / 2);
      pixel = myp5.get(0, 0);
      assert.deepEqual(pixel, [0, 255, 255, 255]);
    });

    test('clear color with rgba arguments', function () {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      myp5.clear(1, 0, 0, 1);
      pixel = myp5.get(0, 0);
      assert.deepEqual(pixel, [255, 0, 0, 255]);
      pg = myp5.createGraphics(50, 50, myp5.WEBGL);
      pg.clear(1, 0, 0, 1);
      pixel = pg.get(0, 0);
      assert.deepEqual(pixel, [255, 0, 0, 255]);
    });

    test('semi-transparent GL graphics with GL canvas', function () {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      pg = myp5.createGraphics(25, 50, myp5.WEBGL);
      myp5.background(0, 255, 255);
      pg.background(100, 100, 100, 100);
      myp5.image(pg, -myp5.width / 2, -myp5.height / 2);
      pixel = myp5.get(0, 0);
      assert.deepEqual(pixel, [39, 194, 194, 255]);
    });

    test('webgl graphics background draws into 2D canvas', function () {
      myp5.createCanvas(50, 50);
      myp5.background(0, 255, 255, 255);
      pg = myp5.createGraphics(25, 50, myp5.WEBGL);
      pg.background(0);
      myp5.image(pg, 0, 0);
      pixel = myp5.get(0, 0);
      assert.deepEqual(pixel, [0, 0, 0, 255]);
    });

    test('transparent GL graphics with 2D canvas', function () {
      myp5.createCanvas(50, 50);
      pg = myp5.createGraphics(25, 50, myp5.WEBGL);
      myp5.background(0, 255, 255);
      pg.clear();
      myp5.image(pg, 0, 0);
      pixel = myp5.get(0, 0);
      assert.deepEqual(pixel, [0, 255, 255, 255]);
    });

    test('semi-transparent GL graphics with 2D canvas', function () {
      myp5.createCanvas(50, 50);
      pg = myp5.createGraphics(25, 50, myp5.WEBGL);
      myp5.background(0, 255, 255);
      pg.background(100, 100, 100, 100);
      myp5.image(pg, 0, 0);
      pixel = myp5.get(0, 0);
      assert.deepEqual(pixel, [39, 194, 194, 255]);
    });
  });

  suite('background()', function () {
    function assertAllPixelsAreColor(target, r, g, b, a) {
      target.loadPixels();
      const expectedPixels = [];
      for (let i = 0; i < target.width * target.height; i++) {
        expectedPixels.push(r, g, b, a);
      }
      assert.deepEqual([...target.pixels], expectedPixels);
    }

    function testDepthGetsCleared(target) {
      target.pixelDensity(1);
      target.noStroke();
      target.fill(255, 0, 0);
      target.plane(target.width, target.height);
      assertAllPixelsAreColor(target, 255, 0, 0, 255);

      target.background(255);
      target.push();
      target.translate(0, 0, -10); // Move farther away
      target.fill(0, 0, 255);
      // expanded to fill the screen
      target.plane(target.width * 4, target.height * 4);
      target.pop();
      // The farther-away plane should not be occluded because we cleared
      // the screen with background()
      assertAllPixelsAreColor(target, 0, 0, 255, 255);
    }

    test('background() resets the depth buffer of the main canvas', function () {
      myp5.createCanvas(10, 10, myp5.WEBGL);
      testDepthGetsCleared(myp5);
    });

    test('background() resets the depth buffer of p5.Graphics', function () {
      const graphics = myp5.createGraphics(10, 10, myp5.WEBGL);
      testDepthGetsCleared(graphics);
    });
  });

  suite('blendMode()', function () {
    var testBlend = function (mode, intended) {
      myp5.blendMode(mode);
      assert.deepEqual(intended, myp5._renderer.states.curBlendMode);
    };

    test('blendMode sets _curBlendMode correctly', function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      testBlend(myp5.ADD, myp5.ADD);
      testBlend(myp5.REPLACE, myp5.REPLACE);
      testBlend(myp5.SUBTRACT, myp5.SUBTRACT);
      testBlend(myp5.SCREEN, myp5.SCREEN);
      testBlend(myp5.EXCLUSION, myp5.EXCLUSION);
      testBlend(myp5.MULTIPLY, myp5.MULTIPLY);
      testBlend(myp5.LIGHTEST, myp5.LIGHTEST);
      testBlend(myp5.DARKEST, myp5.DARKEST);
    });

    test('blendMode doesnt change when mode unavailable in 3D', function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      myp5.blendMode(myp5.DARKEST);
      testBlend(myp5.BURN, myp5.DARKEST);
      testBlend(myp5.DODGE, myp5.DARKEST);
      testBlend(myp5.SOFT_LIGHT, myp5.DARKEST);
      testBlend(myp5.HARD_LIGHT, myp5.DARKEST);
      testBlend(myp5.OVERLAY, myp5.DARKEST);
    });

    var mixAndReturn = function (mode, bgCol) {
      myp5.background(bgCol);
      myp5.blendMode(mode);
      myp5.fill(255, 0, 0, 122);
      myp5.plane(10);
      myp5.fill(0, 0, 255, 122);
      myp5.plane(10);
      return myp5.get(5, 5);
    };

    test('blendModes change pixel colors as expected', function () {
      myp5.createCanvas(10, 10, myp5.WEBGL);
      myp5.noStroke();
      assert.deepEqual([122, 0, 122, 255], mixAndReturn(myp5.ADD, 0));
      assert.deepEqual([0, 0, 122, 122], mixAndReturn(myp5.REPLACE, 255));
      assert.deepEqual([133, 255, 133, 255], mixAndReturn(myp5.SUBTRACT, 255));
      assert.deepEqual([122, 0, 122, 255], mixAndReturn(myp5.SCREEN, 0));
      assert.deepEqual([133, 255, 133, 255], mixAndReturn(myp5.EXCLUSION, 255));
      // Note that in 2D mode, this would just return black, because 2D mode
      // ignores alpha in this case.
      assert.deepEqual([133, 69, 133, 255], mixAndReturn(myp5.MULTIPLY, 255));
      assert.deepEqual([122, 0, 122, 255], mixAndReturn(myp5.LIGHTEST, 0));
      assert.deepEqual([0, 0, 0, 255], mixAndReturn(myp5.DARKEST, 255));
    });

    test('blendModes match 2D mode', function () {
      myp5.createCanvas(10, 10, myp5.WEBGL);
      const ref = myp5.createGraphics(myp5.width, myp5.height);
      ref.translate(ref.width / 2, ref.height / 2); // Match WebGL mode

      const testBlend = function (target, colorA, colorB, mode) {
        target.clear();
        target.push();
        target.background(0);
        target.blendMode(mode);
        target.rectMode(myp5.CENTER);
        target.noStroke();
        target.fill(colorA);
        target.rect(0, 0, target.width, target.height);
        target.fill(colorB);
        target.rect(0, 0, target.width, target.height);
        target.pop();
        console.log(
          `${colorA} ${mode} ${colorB}: ` + target.canvas.toDataURL()
        );
        return target.get(0, 0);
      };

      const assertSameIn2D = function (colorA, colorB, mode) {
        const refColor = testBlend(myp5, colorA, colorB, mode);
        const webglColor = testBlend(ref, colorA, colorB, mode);
        // console.log(`Blending ${colorA} with ${colorB} using ${mode}: ${JSON.stringify(refColor)}, ${JSON.stringify(webglColor)}`)
        assert.arrayApproximately(
          refColor,
          webglColor,
          10,
          `Blending ${colorA} with ${colorB} using ${mode}`
        );
      };

      for (const alpha of [1, 200 / 255]) {
        const red = myp5.color('#F53');
        const blue = myp5.color('#13F');
        red.setAlpha(alpha);
        blue.setAlpha(alpha);
        assertSameIn2D(red, blue, myp5.BLEND);
        assertSameIn2D(red, blue, myp5.ADD);
        assertSameIn2D(red, blue, myp5.EXCLUSION);
        assertSameIn2D(red, blue, myp5.MULTIPLY);
        assertSameIn2D(red, blue, myp5.SCREEN);
        assertSameIn2D(red, blue, myp5.REMOVE);
      }
    });

    test('blendModes are included in push/pop', function () {
      myp5.createCanvas(10, 10, myp5.WEBGL);
      myp5.blendMode(myp5.MULTIPLY);
      myp5.push();
      myp5.blendMode(myp5.ADD);
      assert.equal(
        myp5._renderer.states.curBlendMode,
        myp5.ADD,
        'Changed to ADD'
      );
      myp5.pop();
      assert.equal(
        myp5._renderer.states.curBlendMode,
        myp5.MULTIPLY,
        'Resets to MULTIPLY'
      );
    });

    test('blendModes are applied to point drawing', function () {
      myp5.createCanvas(32, 32, myp5.WEBGL);
      myp5.background(0);
      myp5.blendMode(myp5.ADD);
      myp5.strokeWeight(32);
      myp5.stroke(255, 0, 0);
      myp5.point(0, 0, 0);
      myp5.stroke(0, 0, 255);
      myp5.point(0, 0, 0);
      assert.deepEqual(myp5.get(16, 16), [255, 0, 255, 255]);
    });

    test('transparency works the same with per-vertex colors', function () {
      myp5.createCanvas(20, 20, myp5.WEBGL);
      myp5.noStroke();

      function drawShapes() {
        myp5.fill(255, 0, 0, 100);
        myp5.rect(-10, -10, 15, 15);
        myp5.fill(0, 0, 255, 100);
        myp5.rect(-5, -5, 15, 15);
      }

      drawShapes();
      myp5.loadPixels();
      const eachShapeResult = [...myp5.pixels];

      myp5.clear();
      const shapes = myp5.buildGeometry(drawShapes);
      myp5.model(shapes);
      myp5.loadPixels();
      const singleShapeResult = [...myp5.pixels];

      assert.deepEqual(eachShapeResult, singleShapeResult);
    });
  });

  suite('BufferDef', function () {
    test('render buffer properties are correctly set', function () {
      var renderer = myp5.createCanvas(10, 10, myp5.WEBGL);

      myp5.fill(255);
      myp5.stroke(255);
      myp5.triangle(0, 0, 1, 0, 0, 1);

      const buffers = renderer.geometryBufferCache.getCachedID('tri');
      const geom = renderer.geometryBufferCache.getGeometryByID('tri');

      assert.isObject(buffers);
      assert.isDefined(buffers.indexBuffer);
      assert.isDefined(buffers.indexBufferType);
      assert.isDefined(buffers.vertexBuffer);
      assert.isDefined(buffers.lineVerticesBuffer);
      assert.isDefined(buffers.lineSidesBuffer);
      assert.isDefined(buffers.lineTangentsInBuffer);
      assert.isDefined(buffers.lineTangentsOutBuffer);
      assert.isDefined(buffers.vertexBuffer);

      assert.equal(geom.faces.length, 1);

      //   6 verts per line segment x3 (each is a quad made of 2 triangles)
      // + 12 verts per join x3 (2 quads each, 1 is discarded in the shader)
      // + 6 verts per line cap x0 (1 quad each)
      // = 54
      assert.equal(geom.lineVertices.length, 54 * 3);
    });
  });

  suite('tint() in WEBGL mode', function () {
    test('default tint value', function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      assert.deepEqual(
        myp5._renderer.states.tint?._getRGBA([255, 255, 255, 255]) ?? [
          255, 255, 255, 255
        ],
        [255, 255, 255, 255]
      );
    });

    test('tint value is modified correctly when tint() is called', function () {
      function assertColorEq(tint, colArray) {
        assert.deepEqual(tint._getRGBA([255, 255, 255, 255]), colArray);
      }

      myp5.createCanvas(100, 100, myp5.WEBGL);

      myp5.tint(0, 153, 204, 126);
      assertColorEq(myp5._renderer.states.tint, [0, 153, 204, 126]);

      myp5.tint(100, 120, 140);
      assertColorEq(myp5._renderer.states.tint, [100, 120, 140, 255]);

      myp5.tint('violet');
      // Note that in WEBGL mode, we don't convert color strings to arrays until the shader,
      // so the tint state is still the string 'violet' at this point, not the array [238, 130, 238, 255].
      //assertDeepEqualColor(myp5._renderer.states.tint, [238, 130, 238, 255]);
      assert.equal(myp5._renderer.states.tint, 'violet');

      myp5.tint(100);
      assertColorEq(myp5._renderer.states.tint, [100, 100, 100, 255]);

      myp5.tint(100, 126);
      assertColorEq(myp5._renderer.states.tint, [100, 100, 100, 126]);

      myp5.tint([100, 126, 0, 200]);
      assertColorEq(myp5._renderer.states.tint, [100, 126, 0, 200]);

      myp5.tint([100, 126, 0]);
      assertColorEq(myp5._renderer.states.tint, [100, 126, 0, 255]);

      myp5.tint([100]);
      assertColorEq(myp5._renderer.states.tint, [100, 100, 100, 255]);

      myp5.tint([100, 126]);
      assertColorEq(myp5._renderer.states.tint, [100, 100, 100, 126]);

      myp5.tint(myp5.color(255, 204, 0));
      assertColorEq(myp5._renderer.states.tint, [255, 204, 0, 255]);
    });

    test('tint should be reset after draw loop', function () {
      return new Promise(function (resolve, reject) {
        new p5(function (p) {
          p.setup = function () {
            p.createCanvas(100, 100, myp5.WEBGL);
          };
          p.draw = function () {
            if (p.frameCount === 2) {
              resolve(p._renderer.states.tint);
            }
            p.tint(0, 153, 204, 126);
          };
        });
      }).then(function (_tint) {
        assert.deepEqual(
          _tint?._getRGBA([255, 255, 255, 255]) ?? [255, 255, 255, 255],
          [255, 255, 255, 255]
        );
      });
    });
  });

  suite('beginShape() in WEBGL mode', function () {
    test('QUADS mode converts into triangles', function () {
      var renderer = myp5.createCanvas(10, 10, myp5.WEBGL);
      myp5.textureMode(myp5.NORMAL);
      myp5.beginShape(myp5.QUADS);
      myp5.fill(255, 0, 0);
      myp5.normal(0, 1, 2);
      myp5.vertex(0, 0, 0, 0, 0);
      myp5.fill(0, 255, 0);
      myp5.normal(3, 4, 5);
      myp5.vertex(0, 1, 1, 0, 1);
      myp5.fill(0, 0, 255);
      myp5.normal(6, 7, 8);
      myp5.vertex(1, 0, 2, 1, 0);
      myp5.fill(255, 0, 255);
      myp5.normal(9, 10, 11);
      myp5.vertex(1, 1, 3, 1, 1);

      myp5.fill(255, 0, 0);
      myp5.normal(12, 13, 14);
      myp5.vertex(2, 0, 4, 0, 0);
      myp5.fill(0, 255, 0);
      myp5.normal(15, 16, 17);
      myp5.vertex(2, 1, 5, 0, 1);
      myp5.fill(0, 0, 255);
      myp5.normal(18, 19, 20);
      myp5.vertex(3, 0, 6, 1, 0);
      myp5.fill(255, 0, 255);
      myp5.normal(21, 22, 23);
      myp5.vertex(3, 1, 7, 1, 1);
      myp5.endShape();

      const expectedVerts = [
        [0, 0, 0],
        [0, 1, 1],
        [1, 0, 2],

        [0, 0, 0],
        [1, 0, 2],
        [1, 1, 3],

        [2, 0, 4],
        [2, 1, 5],
        [3, 0, 6],

        [2, 0, 4],
        [3, 0, 6],
        [3, 1, 7]
      ];
      assert.equal(
        renderer.shapeBuilder.geometry.vertices.length,
        expectedVerts.length
      );
      expectedVerts.forEach(function ([x, y, z], i) {
        assert.equal(renderer.shapeBuilder.geometry.vertices[i].x, x);
        assert.equal(renderer.shapeBuilder.geometry.vertices[i].y, y);
        assert.equal(renderer.shapeBuilder.geometry.vertices[i].z, z);
      });

      const expectedUVs = [
        [0, 0],
        [0, 1],
        [1, 0],

        [0, 0],
        [1, 0],
        [1, 1],

        [0, 0],
        [0, 1],
        [1, 0],

        [0, 0],
        [1, 0],
        [1, 1]
      ].flat();
      assert.deepEqual(renderer.shapeBuilder.geometry.uvs, expectedUVs);

      const expectedColors = [
        [1, 0, 0, 1],
        [0, 1, 0, 1],
        [0, 0, 1, 1],

        [1, 0, 0, 1],
        [0, 0, 1, 1],
        [1, 0, 1, 1],

        [1, 0, 0, 1],
        [0, 1, 0, 1],
        [0, 0, 1, 1],

        [1, 0, 0, 1],
        [0, 0, 1, 1],
        [1, 0, 1, 1]
      ].flat();
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertexColors,
        expectedColors
      );

      const expectedNormals = [
        [0, 1, 2],
        [3, 4, 5],
        [6, 7, 8],

        [0, 1, 2],
        [6, 7, 8],
        [9, 10, 11],

        [12, 13, 14],
        [15, 16, 17],
        [18, 19, 20],

        [12, 13, 14],
        [18, 19, 20],
        [21, 22, 23]
      ];
      assert.equal(
        renderer.shapeBuilder.geometry.vertexNormals.length,
        expectedNormals.length
      );
      expectedNormals.forEach(function ([x, y, z], i) {
        assert.equal(renderer.shapeBuilder.geometry.vertexNormals[i].x, x);
        assert.equal(renderer.shapeBuilder.geometry.vertexNormals[i].y, y);
        assert.equal(renderer.shapeBuilder.geometry.vertexNormals[i].z, z);
      });
    });

    test('QUADS mode makes edges for quad outlines', function () {
      var renderer = myp5.createCanvas(10, 10, myp5.WEBGL);
      myp5.beginShape(myp5.QUADS);
      myp5.vertex(0, 0);
      myp5.vertex(0, 1);
      myp5.vertex(1, 0);
      myp5.vertex(1, 1);

      myp5.vertex(2, 0);
      myp5.vertex(2, 1);
      myp5.vertex(3, 0);
      myp5.vertex(3, 1);
      myp5.endShape();

      assert.equal(renderer.shapeBuilder.geometry.edges.length, 8);
    });

    test('QUAD_STRIP mode makes edges for strip outlines', function () {
      var renderer = myp5.createCanvas(10, 10, myp5.WEBGL);
      myp5.beginShape(myp5.QUAD_STRIP);
      myp5.vertex(0, 0);
      myp5.vertex(0, 1);
      myp5.vertex(1, 0);
      myp5.vertex(1, 1);
      myp5.vertex(2, 0);
      myp5.vertex(2, 1);
      myp5.vertex(3, 0);
      myp5.vertex(3, 1);
      myp5.endShape();

      // Two full quads (2 * 4) plus two edges connecting them
      assert.equal(renderer.shapeBuilder.geometry.edges.length, 10);
    });

    test('TRIANGLE_FAN mode makes edges for each triangle', function () {
      var renderer = myp5.createCanvas(10, 10, myp5.WEBGL);
      //    x
      //    | \
      // x--x--x
      //  \ | /
      //    x
      myp5.beginShape(myp5.TRIANGLE_FAN);
      myp5.vertex(0, 0);
      myp5.vertex(0, -5);
      myp5.vertex(5, 0);
      myp5.vertex(0, 5);
      myp5.vertex(-5, 0);
      myp5.endShape();

      assert.equal(renderer.shapeBuilder.geometry.edges.length, 7);
    });

    test('PATH preserves vertex data', function () {
      var renderer = myp5.createCanvas(10, 10, myp5.WEBGL);

      myp5.textureMode(myp5.NORMAL);
      myp5.beginShape(myp5.PATH);
      myp5.fill(255, 255, 255);
      myp5.normal(-1, -1, 1);
      myp5.vertexProperty('aCustom', [1, 1, 1]);
      myp5.vertex(-10, -10, 0, 0);
      myp5.fill(255, 0, 0);
      myp5.normal(1, -1, 1);
      myp5.vertexProperty('aCustom', [1, 0, 0]);
      myp5.vertex(10, -10, 1, 0);
      myp5.fill(0, 255, 0);
      myp5.normal(1, 1, 1);
      myp5.vertexProperty('aCustom', [0, 1, 0]);
      myp5.vertex(10, 10, 1, 1);
      myp5.fill(0, 0, 255);
      myp5.normal(-1, 1, 1);
      myp5.vertexProperty('aCustom', [0, 0, 1]);
      myp5.vertex(-10, 10, 0, 1);
      myp5.endShape(myp5.CLOSE);

      assert.equal(renderer.shapeBuilder.geometry.vertices.length, 6);
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertices[0].array(),
        [10, -10, 0]
      );
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertices[1].array(),
        [-10, 10, 0]
      );
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertices[2].array(),
        [-10, -10, 0]
      );
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertices[3].array(),
        [-10, 10, 0]
      );
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertices[4].array(),
        [10, -10, 0]
      );
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertices[5].array(),
        [10, 10, 0]
      );

      assert.equal(renderer.shapeBuilder.geometry.vertexNormals.length, 6);
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertexNormals[0].array(),
        [1, -1, 1]
      );
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertexNormals[1].array(),
        [-1, 1, 1]
      );
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertexNormals[2].array(),
        [-1, -1, 1]
      );
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertexNormals[3].array(),
        [-1, 1, 1]
      );
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertexNormals[4].array(),
        [1, -1, 1]
      );
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertexNormals[5].array(),
        [1, 1, 1]
      );

      assert.deepEqual(
        renderer.shapeBuilder.geometry.aCustomSrc,
        [1, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0, 1, 0]
      );

      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertexColors,
        [1, 0, 0, 1, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 1, 0, 1, 0, 1]
      );

      assert.deepEqual(
        renderer.shapeBuilder.geometry.uvs,
        [1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1]
      );
    });

    test('PATH does not affect stroke colors', function () {
      var renderer = myp5.createCanvas(10, 10, myp5.WEBGL);

      myp5.textureMode(myp5.NORMAL);
      myp5.beginShape(myp5.PATH);
      myp5.noFill();
      myp5.stroke(255, 255, 255);
      myp5.vertex(-10, -10, 0, 0);
      myp5.stroke(255, 0, 0);
      myp5.vertex(10, -10, 1, 0);
      myp5.stroke(0, 255, 0);
      myp5.vertex(10, 10, 1, 1);
      myp5.stroke(0, 0, 255);
      myp5.vertex(-10, 10, 0, 1);
      myp5.endShape(myp5.CLOSE);

      // Vertex stroke colors are not run through libtess
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertexStrokeColors,
        [1, 1, 1, 1, 1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 1, 1, 1, 1, 1]
      );
    });

    test('PATH does not affect texture coordinates', function () {
      var renderer = myp5.createCanvas(10, 10, myp5.WEBGL);
      const texture = new p5.Image(25, 25);

      myp5.textureMode(myp5.IMAGE);
      myp5.texture(texture);
      myp5.beginShape(myp5.PATH);
      myp5.noFill();
      myp5.vertex(-10, -10, 0, 0);
      myp5.vertex(10, -10, 25, 0);
      myp5.vertex(10, 10, 25, 25);
      myp5.vertex(-10, 10, 0, 25);
      myp5.endShape(myp5.CLOSE);

      // UVs are correctly translated through libtess
      assert.deepEqual(
        renderer.shapeBuilder.geometry.uvs,
        [
          1, 0, 0, 1, 0, 0,

          0, 1, 1, 0, 1, 1
        ]
      );
    });

    test('PATH interpolates vertex data at intersections', function () {
      var renderer = myp5.createCanvas(10, 10, myp5.WEBGL);

      // Hourglass shape:
      //
      // 1     3
      // o     o
      // | \ / |
      // | / \ |
      // o     o
      // 4     2
      //
      // Tessy will add a vertex in the middle
      myp5.textureMode(myp5.NORMAL);
      myp5.beginShape(myp5.PATH);
      myp5.fill(255, 255, 255);
      myp5.normal(-1, -1, 1);
      myp5.vertex(-10, -10, 0, 0);
      myp5.fill(0, 255, 0);
      myp5.normal(1, 1, 1);
      myp5.vertex(10, 10, 1, 1);
      myp5.fill(255, 0, 0);
      myp5.normal(1, -1, 1);
      myp5.vertex(10, -10, 1, 0);
      myp5.fill(0, 0, 255);
      myp5.normal(-1, 1, 1);
      myp5.vertex(-10, 10, 0, 1);
      myp5.endShape(myp5.CLOSE);

      assert.equal(renderer.shapeBuilder.geometry.vertices.length, 6);
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertices[0].array(),
        [0, 0, 0]
      );
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertices[1].array(),
        [-10, 10, 0]
      );
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertices[2].array(),
        [-10, -10, 0]
      );
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertices[3].array(),
        [10, 10, 0]
      );
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertices[4].array(),
        [0, 0, 0]
      );
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertices[5].array(),
        [10, -10, 0]
      );

      assert.equal(renderer.shapeBuilder.geometry.vertexNormals.length, 6);
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertexNormals[0].array(),
        [0, 0, 1]
      );
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertexNormals[1].array(),
        [-1, 1, 1]
      );
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertexNormals[2].array(),
        [-1, -1, 1]
      );
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertexNormals[3].array(),
        [1, 1, 1]
      );
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertexNormals[4].array(),
        [0, 0, 1]
      );
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertexNormals[5].array(),
        [1, -1, 1]
      );

      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertexColors,
        [
          0.5, 0.5, 0.5, 1, 0, 0, 1, 1, 1, 1, 1, 1, 0, 1, 0, 1, 0.5, 0.5, 0.5,
          1, 1, 0, 0, 1
        ]
      );

      assert.deepEqual(
        renderer.shapeBuilder.geometry.uvs,
        [0.5, 0.5, 0, 1, 0, 0, 1, 1, 0.5, 0.5, 1, 0]
      );
    });

    test('PATH handles vertex data perpendicular to the camera', function () {
      var renderer = myp5.createCanvas(10, 10, myp5.WEBGL);

      myp5.textureMode(myp5.NORMAL);
      myp5.beginShape(myp5.PATH);
      myp5.vertex(-10, 0, -10);
      myp5.vertex(10, 0, -10);
      myp5.vertex(10, 0, 10);
      myp5.vertex(-10, 0, 10);
      myp5.endShape(myp5.CLOSE);

      assert.equal(renderer.shapeBuilder.geometry.vertices.length, 6);
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertices[0].array(),
        [10, 0, 10]
      );
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertices[1].array(),
        [-10, 0, -10]
      );
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertices[2].array(),
        [10, 0, -10]
      );
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertices[3].array(),
        [-10, 0, -10]
      );
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertices[4].array(),
        [10, 0, 10]
      );
      assert.deepEqual(
        renderer.shapeBuilder.geometry.vertices[5].array(),
        [-10, 0, 10]
      );
    });

    suite('large tessellation guard', function () {
      test('prompts user before tessellating >50k vertices', function () {
        const renderer = myp5.createCanvas(10, 10, myp5.WEBGL);
        const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
        const tessSpy = vi
          .spyOn(renderer.shapeBuilder, '_tesselateShape')
          .mockImplementation(() => {});

        myp5.beginShape();
        for (let i = 0; i < 60000; i++) {
          myp5.vertex(i % 100, Math.floor(i / 100), 0);
        }
        myp5.endShape();

        expect(confirmSpy).toHaveBeenCalled();
        expect(confirmSpy.mock.calls[0][0]).toContain('60000');
        expect(tessSpy).not.toHaveBeenCalled();

        confirmSpy.mockRestore();
        tessSpy.mockRestore();
      });

      test('only prompts once when user approves large tessellation', function () {
        const renderer = myp5.createCanvas(10, 10, myp5.WEBGL);
        const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
        const tessSpy = vi
          .spyOn(renderer.shapeBuilder, '_tesselateShape')
          .mockImplementation(() => {});

        myp5.beginShape();
        for (let i = 0; i < 60000; i++) {
          myp5.vertex(i % 100, Math.floor(i / 100), 0);
        }
        myp5.endShape();

        expect(confirmSpy).toHaveBeenCalledTimes(1);
        expect(renderer._largeTessellationAcknowledged).toBe(true);

        myp5.beginShape();
        for (let i = 0; i < 60000; i++) {
          myp5.vertex(i % 100, Math.floor(i / 100), 0);
        }
        myp5.endShape();

        expect(confirmSpy).toHaveBeenCalledTimes(1);

        confirmSpy.mockRestore();
        tessSpy.mockRestore();
      });

      test('skips prompt when p5.disableFriendlyErrors is true', function () {
        const renderer = myp5.createCanvas(10, 10, myp5.WEBGL);
        const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
        const tessSpy = vi
          .spyOn(renderer.shapeBuilder, '_tesselateShape')
          .mockImplementation(() => {});
        p5.disableFriendlyErrors = true;

        myp5.beginShape();
        for (let i = 0; i < 60000; i++) {
          myp5.vertex(i % 100, Math.floor(i / 100), 0);
        }
        myp5.endShape();

        expect(confirmSpy).not.toHaveBeenCalled();
        expect(tessSpy).toHaveBeenCalled();

        p5.disableFriendlyErrors = false;
        confirmSpy.mockRestore();
        tessSpy.mockRestore();
      });

      test('works normally for <50k vertices', function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);

        myp5.beginShape();
        myp5.vertex(-10, -10, 0);
        myp5.vertex(10, -10, 0);
        myp5.vertex(10, 10, 0);
        myp5.vertex(-10, 10, 0);
        myp5.endShape(myp5.CLOSE);

        expect(confirmSpy).not.toHaveBeenCalled();

        confirmSpy.mockRestore();
      });
    });
  });

  suite('color interpolation', function () {
    test('strokes should interpolate colors between vertices', function () {
      myp5.createCanvas(512, 4, myp5.WEBGL);

      // far left color: (242, 236, 40)
      // far right color: (42, 36, 240)
      // expected middle color: (142, 136, 140)

      myp5.strokeWeight(4);
      myp5.beginShape();
      myp5.stroke(242, 236, 40);
      myp5.vertex(-256, 0);
      myp5.stroke(42, 36, 240);
      myp5.vertex(256, 0);
      myp5.endShape();

      assert.deepEqual(myp5.get(0, 2), [242, 236, 40, 255]);
      assert.deepEqual(myp5.get(256, 2), [142, 136, 140, 255]);
      assert.deepEqual(myp5.get(511, 2), [42, 36, 240, 255]);
    });

    test('geometry without stroke colors use curStrokeColor', function () {
      const renderer = myp5.createCanvas(256, 256, myp5.WEBGL);
      myp5.background(255);
      myp5.fill(255);
      myp5.stroke(0);
      myp5.strokeWeight(4);
      myp5.rectMode(myp5.CENTER);
      myp5.rect(0, 0, myp5.width, myp5.height);

      assert.equal(renderer._useLineColor, false);
      assert.deepEqual(myp5.get(128, 0), [0, 0, 0, 255]);
    });

    test('geometry with stroke colors use their colors', function () {
      const renderer = myp5.createCanvas(256, 256, myp5.WEBGL);
      const myGeom = new p5.Geometry(
        1,
        1,
        function () {
          this.gid = 'strokeColorTest';
          this.vertices.push(myp5.createVector(-128, -128));
          this.vertices.push(myp5.createVector(-128, 128));
          this.vertices.push(myp5.createVector(128, 128));
          this.vertices.push(myp5.createVector(128, -128));
          this.faces.push([0, 1, 2]);
          this.faces.push([0, 2, 3]);
          this.edges.push([0, 1]);
          this.edges.push([1, 2]);
          this.edges.push([2, 3]);
          this.edges.push([3, 0]);
          this.vertexStrokeColors.push(
            0,
            0,
            0,
            1,
            1,
            0,
            0,
            1,
            0,
            0,
            1,
            1,
            0,
            1,
            0,
            1
          );
          this._edgesToVertices(myp5._renderer);
        },
        myp5._renderer
      );
      myp5.background(255);
      myp5.fill(255);
      myp5.strokeWeight(4);
      myp5.stroke(0);
      myp5.model(myGeom);

      assert.equal(renderer._useLineColor, true);
      assert.deepEqual(myp5.get(128, 255), [127, 0, 128, 255]);
    });

    test('immediate mode uses stroke colors', function () {
      const renderer = myp5.createCanvas(256, 256, myp5.WEBGL);
      myp5.background(255);
      myp5.fill(255);
      myp5.strokeWeight(4);
      myp5.beginShape();
      myp5.stroke(0);
      myp5.vertex(-128, -128);
      myp5.stroke(255, 0, 0);
      myp5.vertex(-128, 128);
      myp5.stroke(0, 0, 255);
      myp5.vertex(128, 128);
      myp5.stroke(0, 255, 0);
      myp5.vertex(128, -128);
      myp5.endShape(myp5.CLOSE);

      assert.equal(renderer._useLineColor, true);
      assert.deepEqual(myp5.get(128, 255), [127, 0, 128, 255]);
    });
  });

  suite('interpolation of vertex colors', function () {
    test('immediate mode uses vertex colors (noLight)', function () {
      const renderer = myp5.createCanvas(256, 256, myp5.WEBGL);

      // upper color: (200, 0, 0, 255);
      // lower color: (0, 0, 200, 255);
      // expected center color: (100, 0, 100, 255);

      myp5.beginShape();
      myp5.fill(200, 0, 0);
      myp5.vertex(-128, -128);
      myp5.fill(200, 0, 0);
      myp5.vertex(128, -128);
      myp5.fill(0, 0, 200);
      myp5.vertex(128, 128);
      myp5.fill(0, 0, 200);
      myp5.vertex(-128, 128);
      myp5.endShape(myp5.CLOSE);

      assert.equal(renderer._useVertexColor, true);
      assert.deepEqual(myp5.get(128, 128), [100, 0, 100, 255]);
    });

    test('immediate mode uses vertex colors (light)', function () {
      const renderer = myp5.createCanvas(256, 256, myp5.WEBGL);

      myp5.directionalLight(255, 255, 255, 0, 0, -1);
      // diffuseFactor:0.73
      // so, expected color is (73, 0, 73, 255).

      myp5.beginShape();
      myp5.fill(200, 0, 0);
      myp5.vertex(-128, -128);
      myp5.fill(200, 0, 0);
      myp5.vertex(128, -128);
      myp5.fill(0, 0, 200);
      myp5.vertex(128, 128);
      myp5.fill(0, 0, 200);
      myp5.vertex(-128, 128);
      myp5.endShape(myp5.CLOSE);

      assert.equal(renderer._useVertexColor, true);
      assert.deepEqual(myp5.get(128, 128), [73, 0, 73, 255]);
    });

    test('geom without vertex colors use curFillCol (noLight)', function () {
      const renderer = myp5.createCanvas(256, 256, myp5.WEBGL);

      // expected center color is curFillColor.

      myp5.fill(200, 0, 200);
      myp5.rectMode(myp5.CENTER);
      myp5.rect(0, 0, myp5.width, myp5.height);

      assert.equal(renderer._useVertexColor, false);
      assert.deepEqual(myp5.get(128, 128), [200, 0, 200, 255]);
    });

    test('geom without vertex colors use curFillCol (light)', function () {
      const renderer = myp5.createCanvas(256, 256, myp5.WEBGL);

      myp5.directionalLight(255, 255, 255, 0, 0, -1);
      // diffuseFactor:0.73
      // so, expected color is (146, 0, 146, 255).

      myp5.fill(200, 0, 200);
      myp5.rectMode(myp5.CENTER);
      myp5.rect(0, 0, myp5.width, myp5.height);

      assert.equal(renderer._useVertexColor, false);
      assert.deepEqual(myp5.get(128, 128), [146, 0, 146, 255]);
    });

    test('geom with vertex colors use their color (noLight)', function () {
      const renderer = myp5.createCanvas(256, 256, myp5.WEBGL);

      // upper color: (200, 0, 0, 255);
      // lower color: (0, 0, 200, 255);
      // expected center color: (100, 0, 100, 255);

      const myGeom = new p5.Geometry(1, 1, function () {
        this.gid = 'vertexColorTestWithNoLights';
        this.vertices.push(myp5.createVector(-128, -128));
        this.vertices.push(myp5.createVector(128, -128));
        this.vertices.push(myp5.createVector(128, 128));
        this.vertices.push(myp5.createVector(-128, 128));
        this.faces.push([0, 1, 2]);
        this.faces.push([0, 2, 3]);
        this.vertexColors.push(
          200 / 255,
          0,
          0,
          1,
          200 / 255,
          0,
          0,
          1,
          0,
          0,
          200 / 255,
          1,
          0,
          0,
          200 / 255,
          1
        );
        this.computeNormals();
      });

      myp5.noStroke();
      myp5.model(myGeom);

      assert.equal(renderer._useVertexColor, true);
      assert.deepEqual(myp5.get(128, 128), [100, 0, 100, 255]);
    });

    test('geom with vertex colors use their color (light)', function () {
      const renderer = myp5.createCanvas(256, 256, myp5.WEBGL);

      const myGeom = new p5.Geometry(1, 1, function () {
        this.gid = 'vertexColorTestWithLighs';
        this.vertices.push(myp5.createVector(-128, -128));
        this.vertices.push(myp5.createVector(128, -128));
        this.vertices.push(myp5.createVector(128, 128));
        this.vertices.push(myp5.createVector(-128, 128));
        this.faces.push([0, 1, 2]);
        this.faces.push([0, 2, 3]);
        this.vertexColors.push(
          200 / 255,
          0,
          0,
          1,
          200 / 255,
          0,
          0,
          1,
          0,
          0,
          200 / 255,
          1,
          0,
          0,
          200 / 255,
          1
        );
        this.computeNormals();
      });

      myp5.directionalLight(255, 255, 255, 0, 0, -1);
      // diffuseFactor:0.73
      // so, expected color is (73, 0, 73, 255).
      myp5.noStroke();
      myp5.model(myGeom);

      assert.equal(renderer._useVertexColor, true);
      assert.deepEqual(myp5.get(128, 128), [73, 0, 73, 255]);
    });
  });

  suite('Test for register availability', function () {
    test('register enable/disable flag test', function () {
      const renderer = myp5.createCanvas(16, 16, myp5.WEBGL);

      // geometry without aTexCoord.
      const myGeom = new p5.Geometry(
        1,
        1,
        function () {
          this.gid = 'registerEnabledTest';
          this.vertices.push(myp5.createVector(-8, -8));
          this.vertices.push(myp5.createVector(8, -8));
          this.vertices.push(myp5.createVector(8, 8));
          this.vertices.push(myp5.createVector(-8, 8));
          this.faces.push([0, 1, 2]);
          this.faces.push([0, 2, 3]);
          this.computeNormals();
        },
        myp5._renderer
      );

      myp5.fill(255);
      myp5.noStroke();
      myp5.directionalLight(255, 255, 255, 0, 0, -1);

      myp5.triangle(-8, -8, 8, -8, 8, 8);

      // get register location of
      // lightingShader's aTexCoord attribute.
      const attributes = renderer._curShader.attributes;
      const loc = attributes.aTexCoord.location;

      assert.equal(renderer.registerEnabled.has(loc), true);

      myp5.model(myGeom);
      assert.equal(renderer.registerEnabled.has(loc), false);

      myp5.triangle(-8, -8, 8, 8, -8, 8);
      assert.equal(renderer.registerEnabled.has(loc), true);
    });
  });

  suite('setAttributes', function () {
    test('It leaves a reference to the correct canvas', function () {
      const renderer = myp5.createCanvas(10, 10, myp5.WEBGL);
      assert.equal(myp5.canvas, renderer.canvas);

      myp5.setAttributes({ alpha: true });
      assert.equal(myp5.canvas, renderer.canvas);
    });
  });

  suite('instancing', function () {
    test('instanced', function () {
      let defShader;

      const vertShader = `#version 300 es

      in vec3 aPosition;
      in vec2 aTexCoord;

      uniform mat4 uModelViewMatrix;
      uniform mat4 uProjectionMatrix;

      out vec2 vTexCoord;

      void main() {
        vTexCoord = aTexCoord;

        vec4 pos = vec4(aPosition, 1.0);
        pos.x += float(gl_InstanceID);
        vec4 wPos = uProjectionMatrix * uModelViewMatrix * pos;
        gl_Position = wPos;
      }`;

      const fragShader = `#version 300 es

      #ifdef GL_ES
      precision mediump float;
      #endif

      in vec2 vTexCoord;

      out vec4 fragColor;

      void main() {
        fragColor = vec4(1.0, 0.0, 0.0, 1.0);
      }
      `;

      myp5.createCanvas(2, 1, myp5.WEBGL);
      myp5.noStroke();
      myp5.pixelDensity(1);

      defShader = myp5.createShader(vertShader, fragShader);

      myp5.background(0);
      myp5.shader(defShader);
      {
        // Check to make sure that pixels are empty first
        assert.deepEqual(myp5.get(0, 0), [0, 0, 0, 255]);
        assert.deepEqual(myp5.get(1, 0), [0, 0, 0, 255]);

        const siz = 1;
        myp5.translate(-myp5.width / 2, -myp5.height / 2);
        myp5.beginShape();
        myp5.vertex(0, 0);
        myp5.vertex(0, siz);
        myp5.vertex(siz, siz);
        myp5.vertex(siz, 0);
        myp5.endShape(myp5.CLOSE, 2);

        // check the pixels after instancing to make sure that they're the correct color
        assert.deepEqual(myp5.get(0, 0), [255, 0, 0, 255]);
        assert.deepEqual(myp5.get(1, 0), [255, 0, 0, 255]);
      }
      myp5.resetShader();
    });
  });

  suite('instances() API', function () {
    let drawSpy;

    beforeEach(function () {
      myp5.createCanvas(10, 10, myp5.WEBGL);
      drawSpy = vi.spyOn(myp5._renderer, '_drawGeometry');
    });

    afterEach(function () {
      vi.restoreAllMocks();
    });

    test('instances(5).sphere() sets correct instanceCount on draw and clears it', function () {
      myp5.instances(5).sphere(10);

      expect(drawSpy).toHaveBeenCalled();
      const lastCall = drawSpy.mock.calls[drawSpy.mock.calls.length - 1];
      assert.equal(lastCall[1].count, 5);

      assert.isUndefined(myp5._renderer._instanceCount);
    });

    test('instances(5).box() sets correct instanceCount on draw and clears it', function () {
      myp5.instances(5).box(10);

      expect(drawSpy).toHaveBeenCalled();
      const lastCall = drawSpy.mock.calls[drawSpy.mock.calls.length - 1];
      assert.equal(lastCall[1].count, 5);

      assert.isUndefined(myp5._renderer._instanceCount);
    });

    test('instances(5).model(geom) uses instances count', function () {
      const geom = new p5.Geometry();
      geom.gid = 'instances_model_test';
      geom.vertices.push(myp5.createVector(0, 0, 0));
      geom.vertices.push(myp5.createVector(1, 0, 0));
      geom.vertices.push(myp5.createVector(1, 1, 0));

      myp5.instances(5).model(geom);

      expect(drawSpy).toHaveBeenCalled();
      const lastCall = drawSpy.mock.calls[drawSpy.mock.calls.length - 1];
      assert.equal(lastCall[1].count, 5);

      assert.isUndefined(myp5._renderer._instanceCount);
    });

    test('instances(10).model(geom, 1) has explicit-count precedence', function () {
      const geom = new p5.Geometry();
      geom.gid = 'instances_precedence_test';
      geom.vertices.push(myp5.createVector(0, 0, 0));
      geom.vertices.push(myp5.createVector(1, 0, 0));
      geom.vertices.push(myp5.createVector(1, 1, 0));

      myp5.instances(10).model(geom, 1);

      expect(drawSpy).toHaveBeenCalled();
      const lastCall = drawSpy.mock.calls[drawSpy.mock.calls.length - 1];
      assert.equal(lastCall[1].count, 1);

      assert.isUndefined(myp5._renderer._instanceCount);
    });

     test('instances(storageList).model(geom) uses _instanceList.length as fallback', function () {
      const geom = new p5.Geometry();
      geom.gid = 'instances_list_fallback_test';
      geom.vertices.push(myp5.createVector(0, 0, 0));
      geom.vertices.push(myp5.createVector(1, 0, 0));
      geom.vertices.push(myp5.createVector(1, 1, 0));

      // Create a StorageList with 3 items - this sets _instanceList in instances()
      const storageList = myp5.createStorageList(10, [
        { x: 1 }, { x: 2 }, { x: 3 }
      ]);

      myp5.instances(storageList).model(geom);

      expect(drawSpy).toHaveBeenCalled();
      const lastCall = drawSpy.mock.calls[drawSpy.mock.calls.length - 1];
      // Should use _instanceList.length (3) as the count
      assert.equal(lastCall[1].count, 3);

      assert.isUndefined(myp5._renderer._instanceCount);
      assert.isUndefined(myp5._renderer._instanceList);
    });

    test('instances(storageList).sphere() uses _instanceList.length as fallback', function () {
      // Create a StorageList with 5 items
      const storageList = myp5.createStorageList(10, [
        { x: 1 }, { x: 2 }, { x: 3 }, { x: 4 }, { x: 5 }
      ]);

      myp5.instances(storageList).sphere(10);

      expect(drawSpy).toHaveBeenCalled();
      const lastCall = drawSpy.mock.calls[drawSpy.mock.calls.length - 1];
      // Should use _instanceList.length (5) as the count
      assert.equal(lastCall[1].count, 5);

      assert.isUndefined(myp5._renderer._instanceCount);
      assert.isUndefined(myp5._renderer._instanceList);
    });
  });

  suite('clip()', function () {
    //let myp5;
    function getClippedPixels(mode, mask) {
      // Clean up the last myp5 instance, since this may be called more than
      // once per test
      myp5.remove();
      myp5 = new p5(function (p) {
        p.setup = function () {};
        p.draw = function () {};
      });

      myp5.createCanvas(50, 50, mode);
      myp5.pixelDensity(1);
      if (mode === myp5.WEBGL) {
        myp5.translate(-myp5.width / 2, -myp5.height / 2);
      }
      mask();
      myp5.loadPixels();
      return [...myp5.pixels];
    }

    function getPixel(pixels, x, y) {
      const start = (y * myp5.width + x) * 4;
      return pixels.slice(start, start + 4);
    }

    test('It can mask in a shape', function () {
      const mask = () => {
        myp5.background(255);
        myp5.noStroke();
        myp5.clip(() => myp5.rect(10, 10, 30, 30));
        myp5.fill('red');
        myp5.rect(5, 5, 40, 40);
        // console.log(myp5._renderer.canvas.toDataURL());
      };
      const pixels = getClippedPixels(myp5.WEBGL, mask);

      // Regions where nothing is drawn should be white
      assert.deepEqual(getPixel(pixels, 0, 0), [255, 255, 255, 255]);

      // Outside the clipped region should be white
      assert.deepEqual(getPixel(pixels, 7, 7), [255, 255, 255, 255]);

      // Inside the clipped region should be red
      assert.deepEqual(getPixel(pixels, 15, 15), [255, 0, 0, 255]);

      // It should match 2D mode
      assert.deepEqual(pixels, getClippedPixels(myp5.P2D, mask));
    });

    test('It can mask out a shape', function () {
      const mask = () => {
        myp5.background(255);
        myp5.noStroke();
        myp5.clip(() => myp5.rect(10, 10, 30, 30), { invert: true });
        myp5.fill('red');
        myp5.rect(5, 5, 40, 40);
      };
      const pixels = getClippedPixels(myp5.WEBGL, mask);

      // Regions where nothing is drawn should be white
      assert.deepEqual(getPixel(pixels, 0, 0), [255, 255, 255, 255]);

      // Outside the clipped region should be red
      assert.deepEqual(getPixel(pixels, 7, 7), [255, 0, 0, 255]);

      // Inside the clipped region should be white
      assert.deepEqual(getPixel(pixels, 15, 15), [255, 255, 255, 255]);

      // It should match 2D mode
      assert.deepEqual(pixels, getClippedPixels(myp5.P2D, mask));
    });

    test('It can mask multiple shapes', function () {
      const mask = () => {
        myp5.background(255);
        myp5.noStroke();
        myp5.clip(() => {
          myp5.rect(10, 10, 5, 5);
          myp5.rect(20, 20, 5, 5);
        });
        myp5.fill('red');
        myp5.rect(5, 5, 40, 40);
      };
      const pixels = getClippedPixels(myp5.WEBGL, mask);

      // Regions where nothing is drawn should be white
      assert.deepEqual(getPixel(pixels, 0, 0), [255, 255, 255, 255]);

      // Outside the clipped region should be white
      assert.deepEqual(getPixel(pixels, 7, 7), [255, 255, 255, 255]);

      // Inside the first rectangle should be red
      assert.deepEqual(getPixel(pixels, 12, 12), [255, 0, 0, 255]);

      // Between the rectangles should be white
      assert.deepEqual(getPixel(pixels, 17, 17), [255, 255, 255, 255]);

      // Inside the second rectangle should be red
      assert.deepEqual(getPixel(pixels, 22, 22), [255, 0, 0, 255]);

      // It should match 2D mode
      assert.deepEqual(pixels, getClippedPixels(myp5.P2D, mask));
    });

    test('It can mask in a shape in a framebuffer', function () {
      const mask = () => {
        const fbo = myp5.createFramebuffer({ antialias: false });
        myp5.background(255);
        myp5.noStroke();
        fbo.begin();
        myp5.clear();
        myp5.translate(-myp5.width / 2, -myp5.height / 2);
        myp5.clip(() => myp5.rect(10, 10, 30, 30));
        myp5.fill('red');
        myp5.rect(5, 5, 40, 40);
        fbo.end();
        fbo.loadPixels();
        myp5.image(fbo, 0, 0);
      };
      const pixels = getClippedPixels(myp5.WEBGL, mask);

      // Regions where nothing is drawn should be white
      assert.deepEqual(getPixel(pixels, 0, 0), [255, 255, 255, 255]);

      // Outside the clipped region should be white
      assert.deepEqual(getPixel(pixels, 7, 7), [255, 255, 255, 255]);

      // Inside the clipped region should be red
      assert.deepEqual(getPixel(pixels, 15, 15), [255, 0, 0, 255]);
    });

    test('It can mask a separate shape in a framebuffer from the main canvas', function () {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      myp5.noStroke();
      const fbo = myp5.createFramebuffer({ antialias: false });
      myp5.rectMode(myp5.CENTER);
      myp5.background('red');
      expect(myp5._renderer._clipDepths.length).to.equal(0);
      myp5.push();
      myp5.beginClip();
      myp5.rect(-5, -5, 20, 20);
      myp5.endClip();
      expect(myp5._renderer._clipDepths.length).to.equal(1);

      fbo.begin();
      myp5.beginClip();
      myp5.rect(5, 5, 20, 20);
      myp5.endClip();
      myp5.fill('blue');
      myp5.rect(0, 0, myp5.width, myp5.height);
      expect(myp5._renderer._clipDepths.length).to.equal(2);
      expect(myp5._renderer.drawTarget()).to.equal(fbo);
      expect(fbo._isClipApplied).to.equal(true);
      fbo.end();
      expect(fbo._isClipApplied).to.equal(false);
      expect(myp5._renderer._clipDepths.length).to.equal(1);
      expect(myp5._renderer.drawTarget()).to.equal(myp5._renderer);
      expect(myp5._renderer._isClipApplied).to.equal(true);

      myp5.imageMode(myp5.CENTER);
      myp5.image(fbo, 0, 0);
      myp5.pop();
      expect(myp5._renderer._clipDepths.length).to.equal(0);

      // In the middle of the canvas, the framebuffer's clip and the
      // main canvas's clip intersect, so the blue should show through
      assert.deepEqual(
        myp5.get(myp5.width / 2, myp5.height / 2),
        [0, 0, 255, 255]
      );

      // To either side of the center, nothing should be on top of
      // the red background color
      for (const side of [-1, 1]) {
        assert.deepEqual(
          myp5.get(myp5.width / 2 + side * 10, myp5.height / 2 + side * 10),
          [255, 0, 0, 255]
        );
      }
    });

    test('Main canvas masks do not apply to framebuffers', function () {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const fbo = myp5.createFramebuffer({ antialias: false });
      myp5.rectMode(myp5.CENTER);
      myp5.background('red');
      expect(myp5._renderer._stencilTestOn).to.equal(false);
      myp5.push();
      myp5.beginClip();
      myp5.rect(-20, -20, 40, 40);
      myp5.endClip();
      expect(myp5._renderer._stencilTestOn).to.equal(true);

      fbo.begin();
      expect(myp5._renderer._stencilTestOn).to.equal(false);
      myp5.noStroke();
      myp5.fill('blue');
      myp5.rect(0, 0, myp5.width, myp5.height);
      fbo.end();

      expect(myp5._renderer._stencilTestOn).to.equal(true);
      myp5.pop();
      expect(myp5._renderer._stencilTestOn).to.equal(false);

      myp5.imageMode(myp5.CENTER);
      myp5.image(fbo, 0, 0);

      // In the middle of the canvas, the framebuffer's clip and the
      // main canvas's clip intersect, so the blue should show through
      assert.deepEqual(
        myp5.get(myp5.width / 2, myp5.height / 2),
        [0, 0, 255, 255]
      );
    });
  });

  suite('vertexProperty()', function () {
    test('Immediate mode data and buffers created in beginShape', function () {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      myp5.noStroke();
      myp5.beginShape();
      myp5.vertexProperty('aCustom', 1);
      myp5.vertexProperty('aCustomVec3', [1, 2, 3]);
      myp5.vertex(0, 0, 0);
      myp5.vertex(0, 1, 0);
      myp5.vertex(1, 1, 0);
      myp5.endShape();

      expect(
        myp5._renderer.shapeBuilder.geometry.userVertexProperties.aCustom
      ).to.containSubset({
        name: 'aCustom',
        currentData: [1],
        dataSize: 1
      });
      expect(
        myp5._renderer.shapeBuilder.geometry.userVertexProperties.aCustomVec3
      ).to.containSubset({
        name: 'aCustomVec3',
        currentData: [1, 2, 3],
        dataSize: 3
      });
    });
    test('Immediate mode data and buffers deleted after beginShape', function () {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      myp5.beginShape();
      myp5.vertexProperty('aCustom', 1);
      myp5.vertexProperty('aCustomVec3', [1, 2, 3]);
      myp5.vertex(0, 0, 0);
      myp5.endShape();

      myp5.beginShape();
      myp5.endShape();
      assert.isUndefined(myp5._renderer.shapeBuilder.geometry.aCustomSrc);
      assert.isUndefined(myp5._renderer.shapeBuilder.geometry.aCustomVec3Src);
      assert.deepEqual(
        myp5._renderer.shapeBuilder.geometry.userVertexProperties,
        {}
      );
      assert.deepEqual(myp5._renderer.buffers.user, []);
    });
    test('Data copied over from beginGeometry', function () {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const myGeo = myp5.buildGeometry(() => {
        myp5.beginShape();
        myp5.vertexProperty('aCustom', 1);
        myp5.vertexProperty('aCustomVec3', [1, 2, 3]);
        myp5.vertex(0, 1, 0);
        myp5.vertex(-1, 0, 0);
        myp5.vertex(1, 0, 0);
        myp5.endShape();
      });
      assert.deepEqual(myGeo.aCustomSrc, [1, 1, 1]);
      assert.deepEqual(myGeo.aCustomVec3Src, [1, 2, 3, 1, 2, 3, 1, 2, 3]);
    });
    test('Retained mode buffers are created for rendering', function () {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      const prevDrawFills = myp5._renderer._drawFills;
      let called = false;
      myp5._renderer._drawFills = function (...args) {
        called = true;
        expect(myp5._renderer.buffers.user).to.containSubset([
          {
            size: 1,
            src: 'aCustomSrc',
            dst: 'aCustomBuffer',
            attr: 'aCustom'
          },
          {
            size: 3,
            src: 'aCustomVec3Src',
            dst: 'aCustomVec3Buffer',
            attr: 'aCustomVec3'
          }
        ]);

        prevDrawFills.apply(this, args);
      };

      try {
        const myGeo = myp5.buildGeometry(() => {
          myp5.beginShape();
          myp5.vertexProperty('aCustom', 1);
          myp5.vertexProperty('aCustomVec3', [1, 2, 3]);
          myp5.vertex(0, 0, 0);
          myp5.vertex(1, 0, 0);
          myp5.vertex(1, 1, 0);
          myp5.endShape();
        });
        myp5.model(myGeo);
        expect(called).to.equal(true);
      } finally {
        myp5._renderer._drawFills = prevDrawFills;
      }
    });
    test('Retained mode buffers deleted after rendering', function () {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const myGeo = myp5.buildGeometry(() => {
        myp5.beginShape();
        myp5.vertexProperty('aCustom', 1);
        myp5.vertexProperty('aCustomVec3', [1, 2, 3]);
        myp5.vertex(0, 0, 0);
        myp5.vertex(1, 0, 0);
        myp5.vertex(1, 1, 0);
        myp5.endShape();
      });
      myp5.model(myGeo);
      assert.equal(myp5._renderer.buffers.user.length, 0);
    });
    test.skip('Friendly error if different sizes used', function () {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const logs = [];
      const myLog = (...data) => logs.push(data.join(', '));
      const oldLog = console.log;
      console.log = myLog;
      myp5.beginShape();
      myp5.vertexProperty('aCustom', [1, 2, 3]);
      myp5.vertex(0, 0, 0);
      myp5.vertexProperty('aCustom', [1, 2]);
      myp5.vertex(1, 0, 0);
      myp5.endShape();
      console.log = oldLog;
      expect(logs.join('\n')).to.match(
        /Custom vertex property 'aCustom' has been set with various data sizes/
      );
    });
    test.skip('Friendly error too many values set', function () {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const logs = [];
      const myLog = (...data) => logs.push(data.join(', '));
      const oldLog = console.log;
      console.log = myLog;
      let myGeo = new p5.Geometry();
      myGeo.gid = 'myGeo';
      myGeo.vertices.push(new myp5.createVector(0, 0, 0));
      myGeo.vertices.push(new myp5.createVector(1, 0, 0));
      myGeo.vertices.push(new myp5.createVector(1, 1, 0));
      myGeo.vertexProperty('aCustom', 1);
      myGeo.vertexProperty('aCustom', 2);
      myGeo.vertexProperty('aCustom', 3);
      myGeo.vertexProperty('aCustom', 4);
      myp5.model(myGeo);
      console.log = oldLog;
      expect(logs.join('\n')).to.match(
        /One of the geometries has a custom vertex property 'aCustom' with more values than vertices./
      );
    });
    test.skip('Friendly error if too few values set', function () {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const logs = [];
      const myLog = (...data) => logs.push(data.join(', '));
      const oldLog = console.log;
      console.log = myLog;
      let myGeo = new p5.Geometry();
      myGeo.gid = 'myGeo';
      myGeo.vertices.push(new myp5.createVector(0, 0, 0));
      myGeo.vertices.push(new myp5.createVector(1, 0, 0));
      myGeo.vertices.push(new myp5.createVector(1, 1, 0));
      myGeo.vertexProperty('aCustom', 1);
      myp5.model(myGeo);
      console.log = oldLog;
      expect(logs.join('\n')).to.match(
        /One of the geometries has a custom vertex property 'aCustom' with fewer values than vertices./
      );
    });
  });

  suite('Stencil Test Tracking', function () {
    test('Stencil test is disabled by default', function () {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const gl = myp5._renderer.GL;
      const isEnabled = gl.isEnabled(gl.STENCIL_TEST);

      assert.equal(isEnabled, false);
      assert.equal(myp5._renderer._userEnabledStencil, false);
    });

    test('Tracks when user manually enables stencil test', function () {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const gl = myp5._renderer.GL;

      gl.enable(gl.STENCIL_TEST);
      assert.equal(myp5._renderer._userEnabledStencil, true);
      assert.equal(gl.isEnabled(gl.STENCIL_TEST), true);
    });

    test('Tracks when user manually disables stencil test', function () {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const gl = myp5._renderer.GL;

      gl.enable(gl.STENCIL_TEST);
      gl.disable(gl.STENCIL_TEST);

      assert.equal(myp5._renderer._userEnabledStencil, false);
      assert.equal(gl.isEnabled(gl.STENCIL_TEST), false);
    });

    test('Maintains stencil test state across draw cycles when user enabled', function () {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      // NOTE: redraw() is async and isn't awaited here, so this override runs
      // after the assertions below rather than before them. The stencil state
      // assertions are what this test actually verifies.
      const originalDraw = myp5.draw;

      myp5.draw = function () {
        if (originalDraw) originalDraw.call(myp5);
      };

      const gl = myp5._renderer.GL;
      gl.enable(gl.STENCIL_TEST);
      assert.equal(gl.isEnabled(gl.STENCIL_TEST), true);
      myp5.redraw();

      assert.equal(gl.isEnabled(gl.STENCIL_TEST), true);
      assert.equal(myp5._renderer._userEnabledStencil, true);

      myp5.draw = originalDraw;
    });

    test('Internal clip operations preserve user stencil test setting', function () {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const gl = myp5._renderer.GL;

      gl.enable(gl.STENCIL_TEST);

      myp5.push();
      myp5.clip(() => {
        myp5.rect(0, 0, 10, 10);
      });
      assert.equal(gl.isEnabled(gl.STENCIL_TEST), true);
      myp5.pop();

      assert.equal(myp5._renderer._userEnabledStencil, true);
      assert.equal(gl.isEnabled(gl.STENCIL_TEST), true);
    });

    test('Internal clip operations do not enable stencil test for future draw cycles', function () {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const gl = myp5._renderer.GL;

      gl.disable(gl.STENCIL_TEST);
      assert.equal(myp5._renderer._userEnabledStencil, false);

      myp5.push();
      myp5.clip(() => {
        myp5.rect(0, 0, 10, 10);
      });
      assert.equal(gl.isEnabled(gl.STENCIL_TEST), true);
      myp5.pop();

      myp5.redraw();

      assert.equal(myp5._renderer._userEnabledStencil, false);
      assert.equal(gl.isEnabled(gl.STENCIL_TEST), false);
    });
  });

  suite('Matrix getters', function () {
    test('uModelMatrix', function () {
      p5.registerAddon(function (p5, fn) {
        fn.checkModelMatrix = function () {
          assert.deepEqual(
            [...this._renderer.uModelMatrix.mat4],
            [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 0, 0, 1]
          );
        };
      });
      myp5.createCanvas(50, 50, myp5.WEBGL);
      myp5.translate(5, 0);
      myp5.camera(0, 0, 500, 0, 0, 0);
      myp5.checkModelMatrix();
    });

    test('uViewMatrix', function () {
      p5.registerAddon(function (p5, fn) {
        fn.checkViewMatrix = function () {
          assert.deepEqual(
            [...this._renderer.uViewMatrix.mat4],
            [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -500, 1]
          );
        };
      });
      myp5.createCanvas(50, 50, myp5.WEBGL);
      myp5.translate(5, 0);
      myp5.camera(0, 0, 500, 0, 0, 0);
      myp5.checkViewMatrix();
    });

    test('uMVMatrix', function () {
      p5.registerAddon(function (p5, fn) {
        fn.checkMVMatrix = function () {
          assert.deepEqual(
            [...this._renderer.uMVMatrix.mat4],
            [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 0, -500, 1]
          );
        };
      });
      myp5.createCanvas(50, 50, myp5.WEBGL);
      myp5.translate(5, 0);
      myp5.camera(0, 0, 500, 0, 0, 0);
      myp5.checkMVMatrix();
    });

    test('uPMatrix', function () {
      p5.registerAddon(function (p5, fn) {
        fn.checkPMatrix = function () {
          assert.deepEqual(
            [...this._renderer.uPMatrix.mat4],
            [
              32, 0, 0, 0, 0, -32, 0, 0, 0, 0, -1.0202020406723022, -1, 0, 0,
              -161.6161651611328, 0
            ]
          );
        };
      });
      myp5.createCanvas(50, 50, myp5.WEBGL);
      myp5.checkPMatrix();
    });
  });

  suite('buildGeometry', function () {
    test('captures geometry without drawing', function () {
      myp5.createCanvas(10, 10, myp5.WEBGL);
      myp5.background(255, 0, 0);
      const geom = myp5.buildGeometry(() => myp5.circle(0, 0, 5));
      expect(geom.vertices.length).toBeGreaterThan(0);
      expect(myp5.get(5, 5)).toEqual([255, 0, 0, 255]);
    });

    test('returns fill state back to a previous color', function () {
      myp5.createCanvas(10, 10, myp5.WEBGL);
      myp5.background(255, 0, 0);
      myp5.fill(0, 255, 0);
      const geom = myp5.buildGeometry(() => myp5.circle(0, 0, 10));
      myp5.model(geom);
      expect(myp5.get(5, 5)).toEqual([0, 255, 0, 255]);
    });
    test('returns fill state back to no fill', function () {
      myp5.createCanvas(10, 10, myp5.WEBGL);
      myp5.background(255, 0, 0);
      myp5.noFill();
      const geom = myp5.buildGeometry(() => myp5.circle(0, 0, 10));
      myp5.model(geom);
      expect(myp5.get(5, 5)).toEqual([255, 0, 0, 255]);
    });
    test('does not throw with a large number of vertices', function () {
      myp5.createCanvas(10, 10, myp5.WEBGL);
      // Enough triangles to exceed the ~65k argument limit of Function.prototype.apply,
      // which would cause a stack overflow if vertices were spread into push() calls.
      const numTriangles = 30000;
      expect(() => {
        myp5.buildGeometry(() => {
          myp5.beginShape(myp5.TRIANGLES);
          for (let i = 0; i < numTriangles; i++) {
            myp5.vertex(0, 0, 0);
            myp5.vertex(1, 0, 0);
            myp5.vertex(0, 1, 0);
          }
          myp5.endShape();
        });
      }).not.toThrow();
    });
  });

  suite('fontWidth', function () {
    test('respects textSize changes across push/pop', async function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      const font = await myp5.loadFont('test/unit/assets/acmesa.ttf');

      myp5.push();
      myp5.textFont(font);
      myp5.textSize(12);
      myp5.push();
      myp5.textSize(20);
      const widthAt20 = myp5.fontWidth('X');
      myp5.pop();
      const widthAt12 = myp5.fontWidth('X');
      myp5.pop();

      expect(widthAt20).toBeGreaterThan(widthAt12);
    });

    test('fontWidth restores correctly when font is unset inside push/pop', async function () {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      const font = await myp5.loadFont('test/unit/assets/acmesa.ttf');
      myp5.textFont(font);
      myp5.textSize(12);
      myp5.push();
      myp5.textFont('sans-serif'); // unset loaded font
      myp5.pop();
      // After pop, should be back to size 12 with loaded font
      const widthAfterPop = myp5.fontWidth('X');
      myp5.textSize(20);
      const widthAt20 = myp5.fontWidth('X');
      expect(widthAfterPop).toBeLessThan(widthAt20);
    });
  });

  suite('material map setters', function () {
    const img = { width: 1, height: 1 };

    test('normalTexture() sets the normal map + strength and null clears it',
      function () {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        myp5.normalTexture(img, 2);
        expect(myp5._renderer.states._normalTex).toBe(img);
        expect(myp5._renderer.states._normalScale).toEqual(2);
        myp5.normalTexture(null);
        expect(myp5._renderer.states._normalTex).toBeNull();
        expect(myp5._renderer.states._normalScale).toEqual(1);
      }
    );

    test('bumpTexture() sets the map in height mode and null clears it',
      function () {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        myp5.bumpTexture(img, 3);
        expect(myp5._renderer.states._normalTex).toBe(img);
        expect(myp5._renderer.states._normalScale).toEqual(3);
        // mode 1 tells the shader to read the map as heights
        expect(myp5._renderer.states._normalMapMode).toEqual(1);
        myp5.bumpTexture(null);
        expect(myp5._renderer.states._normalTex).toBeNull();
        expect(myp5._renderer.states._normalMapMode).toEqual(0);
      }
    );

    test('bump and normal maps share one slot, so setting one replaces the other',
      function () {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const other = { width: 1, height: 1 };

        myp5.bumpTexture(img);
        expect(myp5._renderer.states._normalMapMode).toEqual(1);

        // switching to a normal map keeps a single active map, in mode 0
        myp5.normalTexture(other);
        expect(myp5._renderer.states._normalTex).toBe(other);
        expect(myp5._renderer.states._normalMapMode).toEqual(0);

        myp5.bumpTexture(img);
        expect(myp5._renderer.states._normalTex).toBe(img);
        expect(myp5._renderer.states._normalMapMode).toEqual(1);
      }
    );

    test('specularTexture() sets the map and turns on the specular term',
      function () {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        myp5.specularTexture(img);
        expect(myp5._renderer.states._specularTex).toBe(img);
        expect(myp5._renderer.states._useSpecularMaterial).toBe(true);
        myp5.specularTexture(null);
        expect(myp5._renderer.states._specularTex).toBeNull();
      }
    );

    test('ambientTexture() sets the map and marks ambient as set', function () {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      myp5.ambientTexture(img);
      expect(myp5._renderer.states._ambientTex).toBe(img);
      expect(myp5._renderer.states._hasSetAmbient).toBe(true);
      myp5.ambientTexture(null);
      expect(myp5._renderer.states._ambientTex).toBeNull();
    });

    test('shininessTexture() sets and clears the map', function () {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      myp5.shininessTexture(img);
      expect(myp5._renderer.states._shininessTex).toBe(img);
      myp5.shininessTexture(null);
      expect(myp5._renderer.states._shininessTex).toBeNull();
    });
  });
  suite('CPU compute fallback', function () {
    suite('createStorage', function () {
      test('creates a zero-filled buffer from a count', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const buf = myp5.createStorage(4);
        expect(buf.length).to.equal(4);
        const result = await buf.read();
        expect(Array.from(result)).to.deep.equal([0, 0, 0, 0]);
      });

      test('copies float arrays instead of aliasing them', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const input = [1, 2, 3];
        const buf = myp5.createStorage(input);
        input[0] = 99;
        const result = await buf.read();
        expect(Array.from(result)).to.deep.equal([1, 2, 3]);
      });

      test('keeps the typed array type', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const buf = myp5.createStorage(new Float32Array([1, 2]));
        const result = await buf.read();
        expect(result).to.be.instanceOf(Float32Array);
      });

      test('update replaces contents and set writes one element', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const buf = myp5.createStorage(new Float32Array([1, 2, 3]));
        buf.update(new Float32Array([4, 5, 6]));
        buf.set(0, 7);
        expect(Array.from(await buf.read())).to.deep.equal([7, 5, 6]);
      });

      test('set out of bounds throws', function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const buf = myp5.createStorage(2);
        expect(() => buf.set(2, 1)).to.throw();
      });

      test('struct arrays keep objects and vector fields', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const buf = myp5.createStorage([
          { position: myp5.createVector(1, 2), speed: 5 }
        ]);
        expect(buf.length).to.equal(1);
        const result = await buf.read();
        expect(result[0].position.isVector).to.be.true;
        expect(result[0].position.x).to.be.closeTo(1, 0.001);
        expect(result[0].speed).to.be.closeTo(5, 0.001);
      });

      test('pads and truncates vectors to the schema dimension', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const padded = myp5.createStorage([
          { position: myp5.createVector(1, 2, 3) },
          { position: myp5.createVector(4, 5) }
        ]);
        const paddedResult = await padded.read();
        expect(paddedResult[1].position.values).to.deep.equal([4, 5, 0]);

        const truncated = myp5.createStorage([
          { position: myp5.createVector(1, 2) },
          { position: myp5.createVector(4, 5, 6) }
        ]);
        const truncatedResult = await truncated.read();
        expect(truncatedResult[1].position.values).to.deep.equal([4, 5]);
      });

      test('throws when an element field kind differs from element 0', function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        expect(() =>
          myp5.createStorage([
            { position: myp5.createVector(1, 2) },
            { position: [3, 4] }
          ])
        ).to.throw(
          /element 1 field "position": expected a p5\.Vector, got an array.*createVector/
        );
      });

      test('rejects kind mismatches even with friendly errors disabled', function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const previous = p5.disableFriendlyErrors;
        p5.disableFriendlyErrors = true;
        try {
          expect(() =>
            myp5.createStorage([
              { position: myp5.createVector(1, 2) },
              { position: [3, 4] }
            ])
          ).to.throw(/createVector/);
        } finally {
          p5.disableFriendlyErrors = previous;
        }
      });

      test('rejects kind mismatches in set and update', function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const buf = myp5.createStorage([
          { position: myp5.createVector(1, 2) },
          { position: myp5.createVector(3, 4) }
        ]);
        expect(() => buf.set(0, { position: [5, 6] })).to.throw(
          /set\(\) element 0 field "position".*createVector/
        );
        expect(() => buf.update([{ position: [5, 6] }])).to.throw(
          /update\(\) element 0 field "position".*createVector/
        );
        expect(() =>
          buf.update([
            { position: myp5.createVector(1, 2) },
            { position: [3, 4] }
          ])
        ).to.throw(/update\(\) element 1 field "position".*createVector/);
      });
    });

    suite('createStorageList', function () {
      test('float lists push, read and clear', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const list = myp5.createStorageList(4);
        list.push(1);
        list.push(2);
        expect(list.length).to.equal(2);
        expect(Array.from(await list.read())).to.deep.equal([1, 2]);
        list.clear();
        expect(list.length).to.equal(0);
      });

      test('pushing past maxCapacity throws', function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const list = myp5.createStorageList(1);
        list.push(1);
        expect(() => list.push(2)).to.throw();
      });

      test('struct lists keep a schema from a template object', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const list = myp5.createStorageList(4, {
          position: myp5.createVector(0, 0),
          life: 0
        });
        list.push({ position: myp5.createVector(1, 2), life: 0.5 });
        const result = await list.read();
        expect(result.length).to.equal(1);
        expect(result[0].life).to.be.closeTo(0.5, 0.001);
      });

      test('rejects kind mismatches in initial data, push and update', function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        expect(() =>
          myp5.createStorageList(4, [
            { position: myp5.createVector(0, 0) },
            { position: [1, 2] }
          ])
        ).to.throw(
          /createStorageList\(\) element 1 field "position".*createVector/
        );

        const list = myp5.createStorageList(4, {
          position: myp5.createVector(0, 0)
        });
        expect(() => list.push({ position: [1, 2] })).to.throw(
          /push\(\) element 0 field "position".*createVector/
        );
        expect(() =>
          list.update([
            { position: myp5.createVector(0, 0) },
            { position: [1, 2] }
          ])
        ).to.throw(/update\(\) element 1 field "position".*createVector/);
      });
    });

    suite('compute', function () {
      test('runs the same doubling example as the docs', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const buf = myp5.createStorage(new Float32Array([1, 2, 3, 4]));
        const shader = myp5.buildComputeShader(
          () => {
          const d = myp5.uniformStorage(buf);
          const idx = myp5.index.x;
          d[idx] = d[idx] * 2;
        }, { myp5, buf });
        myp5.compute(shader, 4);
        expect(Array.from(await buf.read())).to.deep.equal([2, 4, 6, 8]);
      });

      test('sees the invocation index', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const buf = myp5.createStorage(new Float32Array(3));
        const shader = myp5.buildComputeShader(
          () => {
          const d = myp5.uniformStorage(buf);
          d[myp5.index.x] = myp5.index.x;
        }, { myp5, buf });
        myp5.compute(shader, 3);
        expect(Array.from(await buf.read())).to.deep.equal([0, 1, 2]);
      });

      test('supports function uniforms and 2D dispatches', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const cells = myp5.createStorage(new Float32Array([0, 1, 0, 1]));
        const next = myp5.createStorage(4);
        const W = 2;
        const H = 2;
        const shader = myp5.buildComputeShader(
          () => {
          const current = myp5.uniformStorage(() => cells);
          const following = myp5.uniformStorage(() => next);
          const w = myp5.uniformInt(() => W);
          const h = myp5.uniformInt(() => H);
          const x = myp5.index.x;
          const y = myp5.index.y;
          following[y * w + x] = current[y * w + x] + w + h;
        }, { myp5, cells, next, W, H });
        myp5.compute(shader, W, H);
        expect(Array.from(await next.read())).to.deep.equal([4, 5, 4, 5]);
      });

      test('runs branches', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const src = myp5.createStorage(new Float32Array([0, 0.8, 0.2]));
        const dst = myp5.createStorage(3);
        const shader = myp5.buildComputeShader(
          () => {
          const cur = myp5.uniformStorage(() => src);
          const nxt = myp5.uniformStorage(() => dst);
          const i = myp5.index.x;
          if (cur[i] > 0.5) {
            nxt[i] = 1;
          } else {
            nxt[i] = 0;
          }
        }, { myp5, src, dst });
        myp5.compute(shader, 3);
        expect(Array.from(await dst.read())).to.deep.equal([0, 1, 0]);
      });

      test('runs loops with a Game of Life blinker step', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const W = 4;
        const H = 4;
        const initial = new Float32Array(W * H);
        // Horizontal blinker on row 1.
        initial[1 * W + 0] = 1;
        initial[1 * W + 1] = 1;
        initial[1 * W + 2] = 1;
        const cells = myp5.createStorage(initial);
        const following = myp5.createStorage(W * H);
        const shader = myp5.buildComputeShader(
          () => {
          const current = myp5.uniformStorage(() => cells);
          const next = myp5.uniformStorage(() => following);
          const w = myp5.uniformInt(() => W);
          const h = myp5.uniformInt(() => H);
          const x = myp5.index.x;
          const y = myp5.index.y;
          let n = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx !== 0 || dy !== 0) {
                const nx = (x + dx + w) % w;
                const ny = (y + dy + h) % h;
                n += current[ny * w + nx];
              }
            }
          }
          const alive = current[y * w + x];
          let out = 0;
          if (alive === 1) {
            if (n === 2 || n === 3) out = 1;
          } else {
            if (n === 3) out = 1;
          }
          next[y * w + x] = out;
        }, { myp5, cells, following, W, H });
        myp5.compute(shader, W, H);
        const result = await following.read();
        // Vertical blinker in column 1.
        const expected = new Float32Array(W * H);
        expected[0 * W + 1] = 1;
        expected[1 * W + 1] = 1;
        expected[2 * W + 1] = 1;
        expect(Array.from(result)).to.deep.equal(Array.from(expected));
      });

      test('keeps a value saved before a loop separate from the loop variable', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const out = myp5.createStorage(new Float32Array(1));
        const shader = myp5.buildComputeShader(
          () => {
          const dst = myp5.uniformStorage(out);
          // `start` is read three times: as the loop's starting value, inside
          // the loop, and after it. That makes the backend give it a temporary,
          // which the phi must not reuse as its own storage.
          const start = myp5.index.x + 10;
          let acc = start;
          for (let i = 0; i < 3; i++) {
            acc = acc + start;
          }
          dst[0] = acc + start;
        }, { myp5, out });
        myp5.compute(shader, 1);
        // start = 10, acc climbs 20, 30, 40, then 40 + 10.
        expect(Array.from(await out.read())).to.deep.equal([50]);
      });

      test('updates struct fields like the particle example', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const particles = myp5.createStorage([
          { position: myp5.createVector(0, 0), velocity: myp5.createVector(1, 2) }
        ]);
        const shader = myp5.buildComputeShader(
          () => {
          const d = myp5.uniformStorage(particles);
          const i = myp5.index.x;
          d[i].position = d[i].position + d[i].velocity;
        }, { myp5, particles });
        myp5.compute(shader, 1);
        const result = await particles.read();
        expect(result[0].position.x).to.be.closeTo(1, 0.001);
        expect(result[0].position.y).to.be.closeTo(2, 0.001);
      });

      test('emits kind-specific helpers for field reads and writes', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const data = myp5.createStorage([
          {
            count: 1,
            position: myp5.createVector(2, 3),
            tint: myp5.color(255, 0, 0),
            weights: [1, 2, 3]
          }
        ]);
        const shader = myp5.buildComputeShader(
          () => {
            const d = myp5.uniformStorage(data);
            const i = myp5.index.x;
            const w = d[i].weights.x;
            const r = d[i].tint.r;
            d[i].count = d[i].count + 1 + w + r;
            d[i].position = d[i].position + myp5.vec2(2, 2);
            d[i].position.x = 9;
            d[i].tint = myp5.vec4(0, 1, 0, 1);
            d[i].tint.g = 0.5;
            d[i].weights = myp5.vec3(6, 7, 8);
            d[i].weights.y = 9;
          },
          { myp5, data }
        );
        myp5.compute(shader, 1);
        const result = await data.read();
        expect(result[0].count).to.equal(4);
        expect(result[0].position.values).to.deep.equal([9, 5]);
        expect(result[0].tint.isColor).to.equal(true);
        const tint = result[0].tint._getRGBA();
        expect(tint[0]).to.be.closeTo(0, 0.001);
        expect(tint[1]).to.be.closeTo(0.5, 0.001);
        expect(tint[2]).to.be.closeTo(0, 0.001);
        expect(tint[3]).to.be.closeTo(1, 0.001);
        expect(result[0].weights).to.deep.equal([6, 9, 8]);
        const emitted = shader._cpuComputeFn.toString();
        for (const helper of [
          'readNumberField',
          'readVectorField',
          'readColorField',
          'readArrayField',
          'writeNumberField',
          'writeVectorField',
          'writeColorField',
          'writeArrayField'
        ]) {
          expect(emitted).to.include(`H.${helper}(`);
        }
        expect(emitted).to.include('__fields["d"]["count"]');
        expect(emitted).not.to.include('H.readFieldValue(');
        expect(emitted).not.to.include('H.writeFieldValue(');
        expect(emitted).not.to.include('{"name":');
      });

      test('borrows direct vector field reads into operations', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const data = myp5.createStorage([
          {
            position: myp5.createVector(1, 2),
            velocity: myp5.createVector(3, 4)
          }
        ]);
        const out = myp5.createStorage(new Float32Array(2));
        const shader = myp5.buildComputeShader(
          () => {
            const d = myp5.uniformStorage(data);
            const dst = myp5.uniformStorage(out);
            const i = myp5.index.x;
            d[i].position = d[i].position + d[i].velocity;
            dst[0] = d[i].position.y;
            dst[1] = myp5.abs(d[i].position).x;
          },
          { myp5, data, out }
        );
        myp5.compute(shader, 1);
        const result = await data.read();
        expect(result[0].position.values).to.deep.equal([4, 6]);
        expect(Array.from(await out.read())).to.deep.equal([6, 4]);
        const emitted = shader._cpuComputeFn.toString();
        expect(emitted).to.include('H.readVectorFieldRef(');
        expect(emitted).not.to.include('H.readVectorField(');
      });

      test('copies vector field reads that outlive an operation', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const data = myp5.createStorage([
          { position: myp5.createVector(1, 2) }
        ]);
        const out = myp5.createStorage(new Float32Array(4));
        const shader = myp5.buildComputeShader(
          () => {
            const d = myp5.uniformStorage(data);
            const dst = myp5.uniformStorage(out);
            const i = myp5.index.x;
            const p = d[i].position;
            const q = +d[i].position;
            d[i].position.x = 9;
            dst[0] = p.x;
            dst[1] = p.y;
            dst[2] = q.x;
            dst[3] = q.y;
          },
          { myp5, data, out }
        );
        myp5.compute(shader, 1);
        const result = await data.read();
        expect(result[0].position.values).to.deep.equal([9, 2]);
        expect(Array.from(await out.read())).to.deep.equal([1, 2, 1, 2]);
        expect(shader._cpuComputeFn.toString()).to.include(
          'H.readVectorField('
        );
        expect(shader._cpuComputeFn.toString()).not.to.include(
          'H.readVectorFieldRef('
        );
      });

      test('keeps a copy for vector field reads passed to mix', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const data = myp5.createStorage([
          { position: myp5.createVector(1, 2) }
        ]);
        const out = myp5.createStorage(new Float32Array(1));
        const shader = myp5.buildComputeShader(
          () => {
            const d = myp5.uniformStorage(data);
            const dst = myp5.uniformStorage(out);
            const i = myp5.index.x;
            dst[0] = myp5.mix(d[i].position, myp5.vec2(3, 4), true).x;
          },
          { myp5, data, out }
        );
        myp5.compute(shader, 1);
        expect(Array.from(await out.read())).to.deep.equal([3]);
        const emitted = shader._cpuComputeFn.toString();
        expect(emitted).to.include('H.call("mix", [H.readVectorField(');
        expect(emitted).not.to.include('H.readVectorFieldRef(');
      });

      test('borrows vector field reads for pushes without aliasing list items', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const data = myp5.createStorage([
          { position: myp5.createVector(1, 2) }
        ]);
        const list = myp5.createStorageList(4, {
          position: myp5.createVector(0, 0)
        });
        const shader = myp5.buildComputeShader(
          () => {
            const d = myp5.uniformStorage(data);
            const dst = myp5.uniformStorage(list);
            const i = myp5.index.x;
            dst.push({ position: d[i].position });
            dst.push({ position: d[i].position + myp5.vec2(1, 1) });
            d[i].position.x = 9;
          },
          { myp5, data, list }
        );
        myp5.compute(shader, 1);
        const result = await list.read();
        expect(result.map(item => item.position.values)).to.deep.equal([
          [1, 2],
          [2, 3]
        ]);
        expect(shader._cpuComputeFn.toString()).to.include(
          'H.makeStruct(["position"], [H.readVectorFieldRef('
        );
      });

      test('reports an out-of-bounds struct index', function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const particles = myp5.createStorage([
          { position: myp5.createVector(0, 0), velocity: myp5.createVector(1, 2) }
        ]);
        const shader = myp5.buildComputeShader(
          () => {
          const d = myp5.uniformStorage(particles);
          const i = myp5.index.x + 5;
          d[i].position = d[i].position + d[i].velocity;
        }, { myp5, particles });
        expect(() => myp5.compute(shader, 1)).to.throw(/out of bounds/);
      });

      test('pushes to storage lists from the shader', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const list = myp5.createStorageList(4);
        const shader = myp5.buildComputeShader(
          () => {
          const dst = myp5.uniformStorage(list);
          dst.push(myp5.index.x * 10);
        }, { myp5, list });
        myp5.compute(shader, 3);
        expect(Array.from(await list.read())).to.deep.equal([0, 10, 20]);
      });

      test('random() returns values in [0, 1) and follows randomSeed()', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const out = myp5.createStorage(new Float32Array(8));
        const shader = myp5.buildComputeShader(
          () => {
          myp5.randomSeed(1234);
          const dst = myp5.uniformStorage(out);
          dst[myp5.index.x] = myp5.random();
        }, { myp5, out });
        myp5.compute(shader, 8);
        const first = Array.from(await out.read());
        for (const value of first) {
          expect(value).to.be.at.least(0);
          expect(value).to.be.below(1);
        }
        // Each invocation gets its own value, not one shared constant.
        expect(new Set(first).size).to.be.greaterThan(1);
        myp5.compute(shader, 8);
        expect(Array.from(await out.read())).to.deep.equal(first);
      });

      test('step, smoothstep and mod broadcast over vectors', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const out = myp5.createStorage(new Float32Array(8));
        const shader = myp5.buildComputeShader(
          () => {
          const dst = myp5.uniformStorage(out);
          const v = myp5.vec2(0.25, 0.75);
          const stepped = myp5.step(myp5.vec2(0.5, 0.5), v);
          const smooth = myp5.smoothstep(0.0, 1.0, v);
          const wrapped = myp5.mod(v, 0.5);
          dst[0] = stepped.x;
          dst[1] = stepped.y;
          dst[2] = smooth.x;
          dst[3] = smooth.y;
          dst[4] = wrapped.x;
          dst[5] = wrapped.y;
          // Scalar forms keep working.
          dst[6] = myp5.step(0.5, 0.25);
          dst[7] = myp5.mod(0.75, 0.5);
        }, { myp5, out });
        myp5.compute(shader, 1);
        const result = Array.from(await out.read());
        expect(result[0]).to.equal(0);
        expect(result[1]).to.equal(1);
        expect(result[2]).to.be.closeTo(0.15625, 0.0001);
        expect(result[3]).to.be.closeTo(0.84375, 0.0001);
        expect(result[4]).to.be.closeTo(0.25, 0.0001);
        expect(result[5]).to.be.closeTo(0.25, 0.0001);
        expect(result[6]).to.equal(0);
        expect(result[7]).to.be.closeTo(0.25, 0.0001);
      });

      test('rejects non-compute shaders', function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const material = myp5.baseMaterialShader();
        expect(() => myp5.compute(material, 4)).to.throw();
      });

      test('accepts a StorageBuffer as the iteration count', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const data = myp5.createStorage(new Float32Array(4));
        const shader = myp5.buildComputeShader(
          () => {
            const d = myp5.uniformStorage(data);
            d[myp5.index.x] = myp5.index.x + 1;
          },
          { myp5, data }
        );
        myp5.compute(shader, data);
        expect(Array.from(await data.read())).to.deep.equal([1, 2, 3, 4]);
      });

      test('accepts a StorageList as the iteration count', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const list = myp5.createStorageList(8);
        list.push(1);
        list.push(2);
        list.push(3);
        const out = myp5.createStorage(new Float32Array(3));
        const shader = myp5.buildComputeShader(
          () => {
            const src = myp5.uniformStorage(list);
            const dst = myp5.uniformStorage(out);
            dst[myp5.index.x] = src[myp5.index.x] * 2;
          },
          { myp5, list, out }
        );
        myp5.compute(shader, list);
        expect(Array.from(await out.read())).to.deep.equal([2, 4, 6]);
      });

      test('rejects a storage count with y or z', function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const data = myp5.createStorage(new Float32Array(2));
        const shader = myp5.buildComputeShader(
          () => {
            const d = myp5.uniformStorage(data);
            d[myp5.index.x] = 1;
          },
          { myp5, data }
        );
        expect(() => myp5.compute(shader, data, 2)).to.throw();
      });

      test('reports an out-of-bounds scalar read', function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const data = myp5.createStorage(new Float32Array(2));
        const shader = myp5.buildComputeShader(
          () => {
            const d = myp5.uniformStorage(data);
            const i = myp5.index.x + 5;
            d[i] = d[i] + 1;
          },
          { myp5, data }
        );
        expect(() => myp5.compute(shader, 1)).to.throw(/out of bounds/);
      });

      test('reports an out-of-bounds scalar write', function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const data = myp5.createStorage(new Float32Array(2));
        const shader = myp5.buildComputeShader(
          () => {
            const d = myp5.uniformStorage(data);
            const i = myp5.index.x + 5;
            d[i] = 1;
          },
          { myp5, data }
        );
        expect(() => myp5.compute(shader, 1)).to.throw(/out of bounds/);
      });

      test('evaluates every binary operation with a dedicated helper', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const out = myp5.createStorage(new Float32Array(16));
        const shader = myp5.buildComputeShader(
          () => {
            const dst = myp5.uniformStorage(out);
            const a = 7;
            const b = 2;
            dst[0] = a + b;
            dst[1] = a - b;
            dst[2] = a * b;
            dst[3] = a / b;
            dst[4] = a % b;
            dst[5] = a > b ? 1 : 0;
            dst[6] = a >= b ? 1 : 0;
            dst[7] = a < b ? 1 : 0;
            dst[8] = a <= b ? 1 : 0;
            dst[9] = a === b ? 1 : 0;
            dst[10] = a !== b ? 1 : 0;
            dst[11] = a > b && b > 0 ? 1 : 0;
            dst[12] = a < b || b > 0 ? 1 : 0;
            dst[13] = a < b && b > 0 ? 1 : 0;
            dst[14] = a < b || b < 0 ? 1 : 0;
            dst[15] = -7.5 % 2;
          },
          { myp5, out }
        );
        myp5.compute(shader, 1);
        expect(Array.from(await out.read())).to.deep.equal([
          9, 5, 14, 3.5, 1, 1, 1, 0, 0, 0, 1, 1, 1, 0, 0, 0.5
        ]);
        const emitted = shader._cpuComputeFn.toString();
        for (const helper of [
          'addScalar',
          'subtractScalar',
          'multiplyScalar',
          'divideFloatScalar',
          'moduloFloatScalar',
          'equalScalar',
          'notEqualScalar',
          'greaterThanScalar',
          'greaterEqualScalar',
          'lessThanScalar',
          'lessEqualScalar',
          'logicalAndScalar',
          'logicalOrScalar'
        ]) {
          expect(emitted).to.include(`H.${helper}(`);
        }
        expect(emitted).not.to.include('H.binop(');
      });

      test('broadcasts binary operations over vectors', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const out = myp5.createStorage(new Float32Array(20));
        const shader = myp5.buildComputeShader(
          () => {
            const dst = myp5.uniformStorage(out);
            const v = myp5.vec2(3, 4);
            const w = myp5.vec2(2, 5);
            const sum = v + w;
            const diff = 10 - v;
            const prod = 2 * v;
            const quot = w / 2;
            const scalarQuot = 2 / myp5.vec2(2, 4);
            const rem = w % 2;
            const vectorDiff = w - v;
            dst[0] = sum.x;
            dst[1] = sum.y;
            dst[2] = diff.x;
            dst[3] = diff.y;
            dst[4] = prod.x;
            dst[5] = prod.y;
            dst[6] = quot.x;
            dst[7] = quot.y;
            dst[8] = scalarQuot.x;
            dst[9] = scalarQuot.y;
            dst[10] = rem.x;
            dst[11] = rem.y;
            dst[12] = vectorDiff.x;
            dst[13] = vectorDiff.y;
            dst[14] = v === w ? 1 : 0;
            dst[15] = v !== w ? 1 : 0;
            dst[16] = v === myp5.vec2(3, 4) ? 1 : 0;
            dst[17] = v !== myp5.vec2(3, 4) ? 1 : 0;
          },
          { myp5, out }
        );
        myp5.compute(shader, 1);
        const result = Array.from(await out.read());
        expect(result.slice(0, 2)).to.deep.equal([5, 9]);
        expect(result.slice(2, 4)).to.deep.equal([7, 6]);
        expect(result.slice(4, 6)).to.deep.equal([6, 8]);
        expect(result.slice(6, 8)).to.deep.equal([1, 2.5]);
        expect(result[8]).to.be.closeTo(1, 0.0001);
        expect(result[9]).to.be.closeTo(0.5, 0.0001);
        expect(result.slice(10, 12)).to.deep.equal([0, 1]);
        expect(result.slice(12, 14)).to.deep.equal([-1, 1]);
        expect(result.slice(14, 18)).to.deep.equal([0, 1, 1, 0]);
        const emitted = shader._cpuComputeFn.toString();
        for (const helper of [
          'add2',
          'subtract2',
          'multiply2',
          'divideFloat2',
          'moduloFloat2',
          'equal2',
          'notEqual2'
        ]) {
          expect(emitted).to.include(`H.${helper}(`);
        }
        for (const helper of [
          'add',
          'subtract',
          'multiply',
          'divide',
          'modulo',
          'equal',
          'notEqual'
        ]) {
          expect(emitted).not.to.include(`H.${helper}(`);
        }
      });

      test('emits fixed-dimension helpers for 3D and 4D vectors', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const out = myp5.createStorage(new Float32Array(16));
        const shader = myp5.buildComputeShader(
          () => {
            const dst = myp5.uniformStorage(out);
            const a3 = myp5.vec3(2.5, 4.5, 6.5);
            const b3 = myp5.vec3(1, 2, 4);
            const sum3 = a3 + b3;
            const diff3 = a3 - b3;
            const prod3 = a3 * b3;
            const quot3 = a3 / b3;
            const rem3 = a3 % b3;
            const a4 = myp5.vec4(2, 4, 6, 8);
            const b4 = myp5.vec4(1, 2, 3, 4);
            const sum4 = a4 + b4;
            const diff4 = a4 - b4;
            const same4 = a4 === b4 ? 1 : 0;
            const same3 = a3 === myp5.vec3(2.5, 4.5, 6.5) ? 1 : 0;
            dst[0] = sum3.x;
            dst[1] = sum3.y;
            dst[2] = sum3.z;
            dst[3] = diff3.x;
            dst[4] = prod3.y;
            dst[5] = quot3.z;
            dst[6] = rem3.x;
            dst[7] = rem3.z;
            dst[8] = sum4.x;
            dst[9] = sum4.w;
            dst[10] = diff4.z;
            dst[11] = diff4.w;
            dst[12] = same4;
            dst[13] = same3;
          },
          { myp5, out }
        );
        myp5.compute(shader, 1);
        const result = Array.from(await out.read());
        expect(result.slice(0, 3)).to.deep.equal([3.5, 6.5, 10.5]);
        expect(result[3]).to.equal(1.5);
        expect(result[4]).to.equal(9);
        expect(result[5]).to.be.closeTo(1.625, 0.0001);
        expect(result[6]).to.equal(0.5);
        expect(result[7]).to.equal(2.5);
        expect(result[8]).to.equal(3);
        expect(result[9]).to.equal(12);
        expect(result[10]).to.equal(3);
        expect(result[11]).to.equal(4);
        expect(result[12]).to.equal(0);
        expect(result[13]).to.equal(1);
        const emitted = shader._cpuComputeFn.toString();
        for (const helper of [
          'add3',
          'subtract3',
          'multiply3',
          'divideFloat3',
          'moduloFloat3',
          'equal3',
          'add4',
          'subtract4',
          'equal4'
        ]) {
          expect(emitted).to.include(`H.${helper}(`);
        }
        expect(emitted).not.to.include('H.add(');
      });

      test('fixed-dimension helpers match the generic helpers', function () {
        const helpers = createCpuHelpers(myp5);
        const dims = [1, 2, 3, 4];
        const valuesFor = (dim, offset) =>
          dim === 1
            ? 7 + offset
            : Array.from({ length: dim }, (_, i) => 2 + i + offset);
        const operandCases = dim => {
          const left = valuesFor(dim, 0);
          const right = valuesFor(dim, 3);
          if (dim === 1) {
            return [
              [left, right],
              [[left], [right]],
              [left, [right]],
              [[left], right]
            ];
          }
          return [
            [left, right],
            [left, 2],
            [2, left],
            [2, 3]
          ];
        };
        const checkSame = (name, expected, actual) => {
          expect(actual, name).to.deep.equal(expected);
        };

        for (const dim of dims) {
          const suffix = dim === 1 ? 'Scalar' : String(dim);
          for (const [left, right] of operandCases(dim)) {
            const label = `dim ${dim} (${JSON.stringify(left)}, ${JSON.stringify(right)})`;
            for (const [genericName, fixedRoot] of [
              ['add', 'add'],
              ['subtract', 'subtract'],
              ['multiply', 'multiply']
            ]) {
              checkSame(
                `${fixedRoot}${suffix} ${label}`,
                helpers[genericName](left, right, dim),
                helpers[`${fixedRoot}${suffix}`](left, right)
              );
            }
            const negativeLeft = Array.isArray(left)
              ? left.map(v => -v)
              : -left;
            for (const [genericName, fixedRoot, base] of [
              ['divide', 'divideInt', 'int'],
              ['divide', 'divideFloat', 'float'],
              ['modulo', 'moduloInt', 'int'],
              ['modulo', 'moduloFloat', 'float']
            ]) {
              checkSame(
                `${fixedRoot}${suffix} ${label}`,
                helpers[genericName](negativeLeft, right, base, dim),
                helpers[`${fixedRoot}${suffix}`](negativeLeft, right)
              );
            }
            checkSame(
              `equal${suffix} ${label}`,
              helpers.equal(left, right, dim),
              helpers[`equal${suffix}`](left, right)
            );
            checkSame(
              `notEqual${suffix} ${label}`,
              helpers.notEqual(left, right, dim),
              helpers[`notEqual${suffix}`](left, right)
            );

            if (dim > 1) {
              const values = valuesFor(dim, 0);
              const matchCases = [
                [values, values.slice()],
                [values[0], values],
                [values, values[0]]
              ];
              for (const [a, b] of matchCases) {
                checkSame(
                  `equal${suffix} match`,
                  helpers.equal(a, b, dim),
                  helpers[`equal${suffix}`](a, b)
                );
                checkSame(
                  `notEqual${suffix} match`,
                  helpers.notEqual(a, b, dim),
                  helpers[`notEqual${suffix}`](a, b)
                );
              }
            }
          }
        }

        for (const name of [
          'greaterThan',
          'greaterEqual',
          'lessThan',
          'lessEqual'
        ]) {
          for (const [left, right] of [
            [7, 2],
            [2, 7],
            [7, 7],
            [[7], 2],
            [7, [2]],
            [[7], [2]]
          ]) {
            checkSame(
              `${name}Scalar`,
              helpers[name](left, right, 1),
              helpers[`${name}Scalar`](left, right)
            );
          }
        }
        for (const name of ['logicalAnd', 'logicalOr']) {
          for (const [left, right] of [
            [true, false],
            [false, false],
            [[true], false],
            [true, [false]]
          ]) {
            checkSame(
              `${name}Scalar`,
              helpers[name](left, right, 1),
              helpers[`${name}Scalar`](left, right)
            );
          }
        }
      });

      test('keeps generic equality for matrix operands', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const out = myp5.createStorage(new Float32Array(2));
        const a = [1, 2, 3, 4];
        const b = [1, 2, 9, 9];
        const c = [1, 2, 3, 4];
        const shader = myp5.buildComputeShader(
          () => {
            const dst = myp5.uniformStorage(out);
            const ma = myp5.uniformMat2('ma', () => a);
            const mb = myp5.uniformMat2('mb', () => b);
            const mc = myp5.uniformMat2('mc', () => c);
            dst[0] = ma === mb ? 1 : 0;
            dst[1] = ma === mc ? 1 : 0;
          },
          { myp5, out, a, b, c }
        );
        myp5.compute(shader, 1);
        expect(Array.from(await out.read())).to.deep.equal([0, 1]);
        const emitted = shader._cpuComputeFn.toString();
        expect(emitted).to.include('H.equal(');
        expect(emitted).not.to.include('H.equal2(');
      });

      test('emits specialized helpers for single-channel swizzles', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const out = myp5.createStorage(new Float32Array(12));
        const shader = myp5.buildComputeShader(
          () => {
            const dst = myp5.uniformStorage(out);
            const v = myp5.vec4(1, 2, 3, 4);
            dst[0] = v.x;
            dst[1] = v.y;
            dst[2] = v.z;
            dst[3] = v.w;
            dst[4] = v.r;
            dst[5] = v.g;
            dst[6] = v.b;
            dst[7] = v.a;
            dst[8] = v.s;
            dst[9] = v.t;
            dst[10] = v.p;
            dst[11] = v.q;
          },
          { myp5, out }
        );
        myp5.compute(shader, 1);
        expect(Array.from(await out.read())).to.deep.equal([
          1, 2, 3, 4, 1, 2, 3, 4, 1, 2, 3, 4
        ]);
        const emitted = shader._cpuComputeFn.toString();
        for (const helper of ['swizX', 'swizY', 'swizZ', 'swizW']) {
          expect(emitted).to.include(`H.${helper}(`);
        }
        expect(emitted).not.to.include('H.swiz(');
      });

      test('keeps multi-channel swizzles on the generic helper', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const out = myp5.createStorage(new Float32Array(4));
        const shader = myp5.buildComputeShader(
          () => {
            const dst = myp5.uniformStorage(out);
            const sw = myp5.vec4(1, 2, 3, 4).wzyx;
            dst[0] = sw.x;
            dst[1] = sw.y;
            dst[2] = sw.z;
            dst[3] = sw.w;
          },
          { myp5, out }
        );
        myp5.compute(shader, 1);
        expect(Array.from(await out.read())).to.deep.equal([4, 3, 2, 1]);
        expect(shader._cpuComputeFn.toString()).to.include('H.swiz(');
      });

      test('single-channel swizzle helpers preserve scalar inputs', function () {
        const helpers = createCpuHelpers(myp5);
        expect(helpers.swizX(5)).to.equal(5);
        expect(helpers.swizY(5)).to.be.undefined;
        expect(helpers.swizZ(5)).to.be.undefined;
        expect(helpers.swizW(5)).to.be.undefined;
        expect(helpers.swizX([1, 2, 3, 4])).to.equal(1);
        expect(helpers.swizY([1, 2, 3, 4])).to.equal(2);
        expect(helpers.swizZ([1, 2, 3, 4])).to.equal(3);
        expect(helpers.swizW([1, 2, 3, 4])).to.equal(4);
      });

      test('uses truncating integer division and remainder', async function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const out = myp5.createStorage(new Float32Array(6));
        const shader = myp5.buildComputeShader(
          () => {
            const dst = myp5.uniformStorage(out);
            const a = myp5.uniformInt(() => -7);
            const b = myp5.uniformInt(() => 2);
            dst[0] = a / b;
            dst[1] = a % b;
            dst[2] = 7 / 2;
            dst[3] = 7 % 2;
            dst[4] = -7.5 % 2;
            dst[5] = 7.5 % -2;
          },
          { myp5, out }
        );
        myp5.compute(shader, 1);
        expect(Array.from(await out.read())).to.deep.equal([
          -3, -1, 3.5, 1, 0.5, -0.5
        ]);
        const emitted = shader._cpuComputeFn.toString();
        for (const helper of [
          'divideIntScalar',
          'moduloIntScalar',
          'divideFloatScalar',
          'moduloFloatScalar'
        ]) {
          expect(emitted).to.include(`H.${helper}(`);
        }
        expect(emitted).not.to.include('H.divide(');
        expect(emitted).not.to.include('H.modulo(');
      });
    });

    suite('CPU fallback warning', function () {
      let friendlySpy;

      function makeComputeShader() {
        const data = myp5.createStorage(new Float32Array(1));
        return myp5.buildComputeShader(
          () => {
            const d = myp5.uniformStorage(data);
            d[myp5.index.x] = 1;
          },
          { myp5, data }
        );
      }

      beforeEach(function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
      });

      afterEach(function () {
        if (friendlySpy) friendlySpy.mockRestore();
        friendlySpy = null;
      });

      test('logs once across dispatches', function () {
        const shader = makeComputeShader();
        friendlySpy = vi.spyOn(p5, '_friendlyError');
        myp5.compute(shader, 1);
        myp5.compute(shader, 1);
        expect(friendlySpy).toHaveBeenCalledTimes(1);
      });

      test('is skipped when FES is disabled', function () {
        const shader = makeComputeShader();
        const previous = p5.disableFriendlyErrors;
        p5.disableFriendlyErrors = true;
        friendlySpy = vi.spyOn(p5, '_friendlyError');
        try {
          myp5.compute(shader, 1);
          expect(friendlySpy).not.toHaveBeenCalled();
        } finally {
          p5.disableFriendlyErrors = previous;
        }
      });

      test('is skipped when WebGL fallback was explicitly enabled', function () {
        const shader = makeComputeShader();
        myp5.enableWebGLFallback();
        friendlySpy = vi.spyOn(p5, '_friendlyError');
        myp5.compute(shader, 1);
        expect(friendlySpy).not.toHaveBeenCalled();
      });
    });

    suite('render shaders reading CPU storage', function () {
      test('filter shaders read storage (Game of Life display pattern)', function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        myp5.pixelDensity(1);
        const W = 4;
        const H = 4;
        const initial = new Float32Array(W * H);
        initial[5] = 1;
        const cells = myp5.createStorage(initial);
        const display = myp5.buildFilterShader(
          () => {
            const data = myp5.uniformStorage(() => cells);
            const w = myp5.uniformInt(() => W);
            const h = myp5.uniformInt(() => H);
            myp5.filterColor.begin();
            const x = myp5.floor(myp5.filterColor.texCoord.x * w);
            const y = myp5.floor(myp5.filterColor.texCoord.y * h);
            const alive = data[y * w + x];
            myp5.filterColor.set([alive, alive, alive, 1]);
            myp5.filterColor.end();
          },
          { myp5, cells, W, H }
        );
        myp5.background(0);
        myp5.filter(display);
        myp5.loadPixels();
        let white = 0;
        let black = 0;
        for (let i = 0; i < myp5.pixels.length; i += 4) {
          if (myp5.pixels[i] > 200) white += 1;
          else if (myp5.pixels[i] < 50) black += 1;
        }
        expect(white).to.be.greaterThan(0);
        expect(black).to.be.greaterThan(0);
      });

      test('material shaders read struct storage per instance', function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        myp5.pixelDensity(1);
        const particles = myp5.createStorage([
          { position: myp5.createVector(2, 0), velocity: myp5.createVector(0, 0) },
          { position: myp5.createVector(-2, 0), velocity: myp5.createVector(0, 0) }
        ]);
        const display = myp5.buildMaterialShader(
          () => {
            const data = myp5.uniformStorage(particles);
            myp5.worldInputs.begin();
            const pos = data[myp5.instanceIndex].position;
            myp5.worldInputs.position.xy += pos;
            myp5.worldInputs.end();
            myp5.finalColor.begin();
            myp5.finalColor.set([1, 0, 0, 1]);
            myp5.finalColor.end();
          },
          { myp5, particles }
        );
        myp5.background(30);
        myp5.noStroke();
        myp5.shader(display);
        myp5.instances(2).sphere(3);
        myp5.loadPixels();
        let red = 0;
        for (let i = 0; i < myp5.pixels.length; i += 4) {
          if (myp5.pixels[i] > 200 && myp5.pixels[i + 1] < 50) red += 1;
        }
        expect(red).to.be.greaterThan(0);
      });

      test('instances() accepts CPU storage lists', function () {
        myp5.createCanvas(10, 10, myp5.WEBGL);
        const list = myp5.createStorageList(4, {
          position: myp5.createVector(0, 0)
        });
        list.push({ position: myp5.createVector(0, 0) });
        myp5.background(30);
        myp5.noStroke();
        expect(() => myp5.instances(list).sphere(2)).to.not.throw();
      });

    });
  });

});
