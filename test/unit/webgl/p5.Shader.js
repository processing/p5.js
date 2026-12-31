import p5 from '../../../src/app.js';
import { beforeEach, vi } from 'vitest';

const mockUserError = vi.fn();
vi.mock('../../../src/strands/strands_FES', () => {
  const userError = (...args) => {
    mockUserError(...args);
    const prefixedMessage = `[p5.strands ${args[0]}]: ${args[1]}`;
    throw new Error(prefixedMessage);
  };
  return {
    userError,
    internalError: msg => {
      throw new Error(`[p5.strands internal error]: ${msg}`);
    },
    dimensionMismatchError: (declaredDim, actualDim, varName) => {
      userError(
        'dimension mismatch',
        `Cannot assign a value of dimension ${actualDim} to \`${varName}\`, which expects dimension ${declaredDim}.`
      );
    }
  };
});

suite('p5.Shader', function () {
  var myp5;
  beforeAll(function () {
    window.IS_MINIFIED = true;
    myp5 = new p5(function (p) {
      p.setup = function () {
        p.createCanvas(100, 100, p.WEBGL);
        p.pointLight(250, 250, 250, 100, 100, 0);
        p.ambientMaterial(250);
      };
    });
  });
  var testUniforms = function (shaderName, uniforms, expectedUniforms) {
    // assert(expectedUniforms.length === Object.keys(uniforms).length,
    //   shaderName + ' expected ' + expectedUniforms.length + ' uniforms but has ' +
    //   Object.keys(uniforms).length);
    // test each one
    for (var i = 0; i < expectedUniforms.length; i++) {
      var uniform = uniforms[expectedUniforms[i]];
      assert(
        uniform !== undefined,
        shaderName + ' missing expectedUniform: ' + expectedUniforms[i]
      );
    }
  };
  var testAttributes = function (shaderName, attributes, expectedAttributes) {
    // assert(expectedAttributes.length === Object.keys(attributes).length,
    //   shaderName + ' expected ' + expectedAttributes.length +
    //   ' attributes but has ' + Object.keys(attributes).length);
    // test each one
    for (var i = 0; i < expectedAttributes.length; i++) {
      var attribute = attributes[expectedAttributes[i]];
      assert(
        attribute !== undefined,
        shaderName + ' missing expected attribute: ' + expectedAttributes[i]
      );
    }
  };
  var testShader = function (
    shaderName,
    shaderObj,
    expectedAttributes,
    expectedUniforms
  ) {
    shaderObj.bindShader();
    testAttributes(shaderName, shaderObj.attributes, expectedAttributes);
    testUniforms(shaderName, shaderObj.uniforms, expectedUniforms);
    shaderObj.unbindShader();
  };
  afterAll(function () {
    myp5.remove();
  });
  suite('Shader', function () {
    test('Light Shader', function () {
      var expectedAttributes = ['aPosition', 'aNormal', 'aTexCoord'];
      var expectedUniforms = [
        'uModelViewMatrix',
        'uProjectionMatrix',
        'uNormalMatrix',
        'uDirectionalLightCount',
        'uPointLightCount',
        'uAmbientColor',
        'uLightingDirection',
        'uDirectionalDiffuseColors',
        'uDirectionalSpecularColors',
        'uPointLightLocation',
        'uPointLightDiffuseColors',
        'uPointLightSpecularColors',
        'uSpotLightCount',
        'uSpotLightAngle',
        'uSpotLightConc',
        'uSpotLightDiffuseColors',
        'uSpotLightSpecularColors',
        'uSpotLightLocation',
        'uSpotLightDirection',
        'uSpecular',
        'uShininess',
        'uMaterialColor',
        'uSampler',
        'isTexture',
        'uConstantAttenuation',
        'uLinearAttenuation',
        'uQuadraticAttenuation'
      ];
      testShader(
        'Light Shader',
        myp5._renderer._getLightShader(),
        expectedAttributes,
        expectedUniforms
      );
    });
    test('Color Shader definition', function () {
      var expectedAttributes = ['aPosition'];
      var expectedUniforms = [
        'uModelViewMatrix',
        'uProjectionMatrix',
        'uMaterialColor'
      ];
      testShader(
        'Color Shader',
        myp5._renderer._getColorShader(),
        expectedAttributes,
        expectedUniforms
      );
    });
    test('Immediate Mode Shader definition', function () {
      var expectedAttributes = ['aPosition', 'aVertexColor'];
      var expectedUniforms = ['uModelViewMatrix', 'uProjectionMatrix'];
      testShader(
        'Immediate Mode Shader',
        myp5._renderer._getColorShader(),
        expectedAttributes,
        expectedUniforms
      );
    });
    test('Normal Shader definition', function () {
      var expectedAttributes = ['aPosition', 'aNormal'];
      var expectedUniforms = [
        'uModelViewMatrix',
        'uProjectionMatrix',
        'uNormalMatrix'
      ];
      testShader(
        'Normal Shader',
        myp5._renderer._getNormalShader(),
        expectedAttributes,
        expectedUniforms
      );
    });
    test('Color Shader is set after fill()', function () {
      myp5.fill(0);
      var retainedColorShader = myp5._renderer._getColorShader();
      var texLightShader = myp5._renderer._getLightShader();
      var immediateColorShader = myp5._renderer._getColorShader();
      var selectedRetainedShader = myp5._renderer._getFillShader();
      var selectedImmediateShader = myp5._renderer._getFillShader();
      // both color and light shader are valid, depending on
      // conditions set earlier.
      assert(
        retainedColorShader === selectedRetainedShader ||
          texLightShader === selectedRetainedShader,
        "_renderer's retain mode shader was not color shader after fill"
      );
      assert(
        immediateColorShader === selectedImmediateShader ||
          texLightShader === selectedImmediateShader,
        "_renderer's immediate mode shader was not color shader after fill"
      );
    });
    test('Normal Shader is set after normalMaterial()', function () {
      myp5.normalMaterial();
      var normalShader = myp5._renderer._getNormalShader();
      var selectedRetainedShader = myp5._renderer._getFillShader();
      var selectedImmediateShader = myp5._renderer._getFillShader();
      assert(
        normalShader === selectedRetainedShader,
        "_renderer's retain mode shader was not normal shader"
      );
      assert(
        normalShader === selectedImmediateShader,
        "_renderer's retain mode shader was not normal shader"
      );
    });
    test('Light shader set after ambientMaterial()', function () {
      var lightShader = myp5._renderer._getLightShader();
      myp5.ambientMaterial(128);
      var selectedRetainedShader = myp5._renderer._getFillShader();
      var selectedImmediateShader = myp5._renderer._getFillShader();
      assert(
        lightShader === selectedRetainedShader,
        "_renderer's retain mode shader was not light shader " +
          'after call to ambientMaterial()'
      );
      assert(
        lightShader === selectedImmediateShader,
        "_renderer's immediate mode shader was not light shader" +
          'after call to ambientMaterial()'
      );
    });
    test('Light shader set after specularMaterial()', function () {
      var lightShader = myp5._renderer._getLightShader();
      myp5.specularMaterial(128);
      var selectedRetainedShader = myp5._renderer._getFillShader();
      var selectedImmediateShader = myp5._renderer._getFillShader();
      assert(
        lightShader === selectedRetainedShader,
        "_renderer's retain mode shader was not light shader " +
          'after call to specularMaterial()'
      );
      assert(
        lightShader === selectedImmediateShader,
        "_renderer's immediate mode shader was not light shader " +
          'after call to specularMaterial()'
      );
    });
    test('Light shader set after emissiveMaterial()', function () {
      var lightShader = myp5._renderer._getLightShader();
      myp5.emissiveMaterial(128);
      var selectedRetainedShader = myp5._renderer._getFillShader();
      var selectedImmediateShader = myp5._renderer._getFillShader();
      assert(
        lightShader === selectedRetainedShader,
        "_renderer's retain mode shader was not light shader " +
          'after call to emissiveMaterial()'
      );
      assert(
        lightShader === selectedImmediateShader,
        "_renderer's immediate mode shader was not light shader " +
          'after call to emissiveMaterial()'
      );
    });
    test('Able to setUniform empty arrays', function () {
      myp5.shader(myp5._renderer._getLightShader());
      var s = myp5._renderer.states.userFillShader;
      s.setUniform('uMaterialColor', []);
      s.setUniform('uLightingDirection', []);
    });
    test('Able to set shininess', function () {
      assert.deepEqual(myp5._renderer.states._useShininess, 1);
      myp5.shininess(50);
      assert.deepEqual(myp5._renderer.states._useShininess, 50);
    });
    test('Shader is reset after resetShader is called', function () {
      myp5.shader(myp5._renderer._getColorShader());
      var prevShader = myp5._renderer.states.userFillShader;
      assert.isTrue(prevShader !== null);
      myp5.resetShader();
      var curShader = myp5._renderer.states.userFillShader;
      assert.isTrue(curShader === null);
    });
    test('version() detects a #version directive', function () {
      const shader = myp5.createShader(
        `
          #version 300 es
          precision highp float;
          attribute vec3 aPosition;
          uniform mat4 uModelViewMatrix;
          uniform mat4 uProjectionMatrix;

          void main() {
            gl_Position = uProjectionMatrix * uModelViewMatrix * vec4(aPosition, 1.0);
          }
        `,
        `
          precision highp float;

          void main() {
            gl_FragColor = vec4(1.0);
          }
        `
      );
      assert.strictEqual(shader.version(), '300 es');
    });
    suite('Hooks', function () {
      let myShader;
      beforeEach(function () {
        myShader = myp5.createShader(
          `
            precision highp float;
            attribute vec3 aPosition;
            attribute vec2 aTexCoord;
            attribute vec4 aVertexColor;
            uniform mat4 uModelViewMatrix;
            uniform mat4 uProjectionMatrix;
            varying vec2 vTexCoord;
            varying vec4 vVertexColor;
            void main() {
                // Apply the camera transform
                vec4 viewModelPosition =
                  uModelViewMatrix *
                  vec4(aPosition, 1.0);
                // Tell WebGL where the vertex goes
                gl_Position =
                  uProjectionMatrix *
                  viewModelPosition;
                // Pass along data to the fragment shader
                vTexCoord = aTexCoord;
                vVertexColor = aVertexColor;
            }
          `,
          `
            precision highp float;
            varying vec2 vTexCoord;
            varying vec4 vVertexColor;
            void main() {
              // Tell WebGL what color to make the pixel
              gl_FragColor = HOOK_getVertexColor(vVertexColor);
            }
          `,
          {
            fragment: {
              'vec4 getVertexColor': '(vec4 color) { return color; }'
            }
          }
        );
      });
      test('available hooks show up in inspectHooks()', function () {
        const logs = [];
        const myLog = (...data) => logs.push(data.join(', '));
        const oldLog = console.log;
        console.log = myLog;
        myShader.inspectHooks();
        console.log = oldLog;
        expect(logs.join('\n')).to.match(/vec4 getVertexColor/);
      });
      test('unfilled hooks do not have an AUGMENTED_HOOK define', function () {
        const modified = myShader.modify({});
        expect(modified.fragSrc()).not.to.match(
          /#define AUGMENTED_HOOK_getVertexColor/
        );
      });
      test('anonymous function shaderModifier does not throw when parsed', function () {
        const callModify = () => myShader.modify(function () {});
        expect(callModify).not.toThrowError();
      });
      test('filled hooks do have an AUGMENTED_HOOK define', function () {
        const modified = myShader.modify({
          'vec4 getVertexColor': `(vec4 c) {
            return vec4(1., 0., 0., 1.);
          }`
        });
        expect(modified.fragSrc()).to.match(
          /#define AUGMENTED_HOOK_getVertexColor/
        );
      });
    });
    test('framebuffer textures are unbound when you draw to the framebuffer', function () {
      const sh = myp5.baseMaterialShader().modify({
        uniforms: {
          'sampler2D myTex': null
        },
        'vec4 getFinalColor': `(vec4 c, vec2 texCoord) {
          return getTexture(myTex, vec2(0.,0.));
        }`
      });
      const fbo = myp5.createFramebuffer();
      myp5.shader(sh);
      sh.setUniform('myTex', fbo);
      fbo.draw(() => myp5.background('red'));
      sh.setUniform('myTex', fbo);
      myp5.noStroke();
      myp5.plane(myp5.width, myp5.height);
      assert.deepEqual(myp5.get(0, 0), [255, 0, 0, 255]);
    });
  });
  suite('hookTypes', function () {
    test('Produces expected types on baseFilterShader()', function () {
      const types = myp5.baseFilterShader().hookTypes('vec4 getColor');
      assert.deepEqual(types, {
        name: 'getColor',
        returnType: {
          typeName: 'vec4',
          qualifiers: [],
          properties: undefined,
          dataType: {
            baseType: 'float',
            dimension: 4,
            fnName: 'vec4',
            priority: 3
          }
        },
        parameters: [
          {
            name: 'inputs',
            type: {
              typeName: 'FilterInputs',
              qualifiers: [],
              dataType: null,
              properties: [
                {
                  name: 'texCoord',
                  type: {
                    typeName: 'vec2',
                    qualifiers: [],
                    properties: undefined,
                    dataType: {
                      baseType: 'float',
                      dimension: 2,
                      fnName: 'vec2',
                      priority: 3
                    }
                  }
                },
                {
                  name: 'canvasSize',
                  type: {
                    typeName: 'vec2',
                    qualifiers: [],
                    properties: undefined,
                    dataType: {
                      baseType: 'float',
                      dimension: 2,
                      fnName: 'vec2',
                      priority: 3
                    }
                  }
                },
                {
                  name: 'texelSize',
                  type: {
                    typeName: 'vec2',
                    qualifiers: [],
                    properties: undefined,
                    dataType: {
                      baseType: 'float',
                      dimension: 2,
                      fnName: 'vec2',
                      priority: 3
                    }
                  }
                }
              ]
            }
          },
          {
            name: 'canvasContent',
            type: {
              typeName: 'sampler2D',
              qualifiers: ['in'],
              properties: undefined,
              dataType: {
                baseType: 'sampler2D',
                dimension: 1,
                fnName: 'sampler2D',
                priority: -10
              }
            }
          }
        ]
      });
    });
  });
  suite('p5.strands', () => {
    test('handles named function callbacks', () => {
      myp5.createCanvas(5, 5, myp5.WEBGL);
      function myMaterial() {
        myp5.getPixelInputs(inputs => {
          inputs.color = [1, 0, 0, 1];
          return inputs;
        });
      }
      const myShader = myp5.baseMaterialShader().modify(myMaterial, { myp5 });
      expect(() => {
        myp5.shader(myShader);
        myp5.plane(myp5.width, myp5.height);
      }).not.toThrowError();
    });

    test('does not break when arrays are in uniform callbacks', () => {
      myp5.createCanvas(5, 5, myp5.WEBGL);
      const myShader = myp5.baseMaterialShader().modify(
        () => {
          const size = myp5.uniformVector2(() => [myp5.width, myp5.height]);
          myp5.getPixelInputs(inputs => {
            inputs.color = [size / 1000, 0, 1];
            return inputs;
          });
        },
        { myp5 }
      );
      expect(() => {
        myp5.shader(myShader);
        myp5.plane(myp5.width, myp5.height);
      }).not.toThrowError();
    });

    test('buildFilterShader can use numeric constants from scope', () => {
      myp5.createCanvas(5, 5, myp5.WEBGL);
      const constants = { val: 100 };
      const myShader = myp5.buildFilterShader(
        ({ constants }) => {
          filterColor.begin();
          let c = 0;
          c += constants.val / 255;
          filterColor.set([c, c, c, 1]);
          filterColor.end();
        },
        { constants }
      );
      expect(() => {
        myp5.filter(myShader);
      }).not.toThrowError();
    });

    test('buildColorFieldShader colors the canvas from texCoord', () => {
      myp5.createCanvas(5, 5, myp5.WEBGL);
      myp5.pixelDensity(1);
      const myShader = myp5.buildColorFieldShader(() => {
        fieldColor.begin();
        fieldColor.set([1, 0, 0, 1]);
        fieldColor.end();
      });
      myp5.background(0);
      myp5.colorField(myShader);
      myp5.loadPixels();
      expect(Array.from(myp5.pixels.slice(0, 4))).toEqual([255, 0, 0, 255]);
    });

    test('colorField does not leave depth behind for later geometry', () => {
      myp5.createCanvas(5, 5, myp5.WEBGL);
      myp5.pixelDensity(1);
      const myShader = myp5.buildColorFieldShader(() => {
        fieldColor.begin();
        fieldColor.set([1, 0, 0, 1]);
        fieldColor.end();
      });
      myp5.background(0);
      myp5.colorField(myShader);
      myp5.noStroke();
      myp5.fill(0, 0, 255);
      // Slightly behind the field's plane, so it only shows if the field's
      // depth was cleared afterwards
      myp5.translate(0, 0, -1);
      myp5.plane(myp5.width * 2, myp5.height * 2);
      myp5.loadPixels();
      expect(Array.from(myp5.pixels.slice(0, 4))).toEqual([0, 0, 255, 255]);
    });

    test('colorField still draws after noFill()', () => {
      myp5.createCanvas(5, 5, myp5.WEBGL);
      myp5.pixelDensity(1);
      const myShader = myp5.buildColorFieldShader(() => {
        fieldColor.begin();
        fieldColor.set([1, 0, 0, 1]);
        fieldColor.end();
      });
      myp5.background(0);
      myp5.noFill();
      myp5.colorField(myShader);
      myp5.loadPixels();
      expect(Array.from(myp5.pixels.slice(0, 4))).toEqual([255, 0, 0, 255]);
    });

    test('accepts an arrow function with an unparenthesized parameter', () => {
      myp5.createCanvas(5, 5, myp5.WEBGL);
      expect(() => {
        // Source text, so this does not depend on how the test file is transformed.
        const myShader = myp5.buildMaterialShader(
          `param => {
            const { myp5 } = param;
            myp5.getPixelInputs(inputs => {
              inputs.color = [1, 0, 0, 1];
              return inputs;
            });
          }`,
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(myShader);
        myp5.plane(myp5.width, myp5.height);
      }).not.toThrowError();
    });

    test('buildMaterialShader forwards scope to modify', () => {
      myp5.createCanvas(5, 5, myp5.WEBGL);
      expect(() => {
        const myShader = myp5.buildMaterialShader(
          () => {
            myp5.getPixelInputs(inputs => {
              inputs.color = [1, 0, 0, 1];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(myShader);
        myp5.plane(myp5.width, myp5.height);
      }).not.toThrowError();
    });

    test('returns numbers for builtin globals outside hooks and a strandNode when called inside hooks', () => {
      myp5.createCanvas(5, 5, myp5.WEBGL);
      myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs(inputs => {
            const mxInHook = myp5.mouseX;
            const wInHook = myp5.width;
            assert.isTrue(mxInHook.isStrandsNode);
            assert.isTrue(wInHook.isStrandsNode);
            inputs.color = [1, 0, 0, 1];
            return inputs;
          });
        },
        { myp5 }
      );

      const mx = myp5.mouseX;
      const w = myp5.width;
      assert.isNumber(mx);
      assert.isNumber(w);
      assert.strictEqual(w, myp5.width);
    });

    test('builtin global accessors remain usable across modify calls and after failures', () => {
      myp5.createCanvas(5, 5, myp5.WEBGL);

      myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs(inputs => {
            inputs.color = [myp5.mouseX / myp5.width, 0, 0, 1];
            return inputs;
          });
        },
        { myp5 }
      );

      expect(() => {
        myp5.baseMaterialShader().modify(
          () => {
            throw new Error('intentional failure');
          },
          { myp5 }
        );
      }).toThrowError('intentional failure');

      myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs(inputs => {
            // global accessors are still usable
            // meaning _builtinGlobalsAccessorsInstalled is not accidentally reset
            const mxInHook = myp5.mouseX;
            const wInHook = myp5.width;
            // inside modify hooks, global accessors return strands nodes
            assert.isTrue(mxInHook.isStrandsNode);
            assert.isTrue(wInHook.isStrandsNode);
            inputs.color = [1, 0, 0, 1];
            return inputs;
          });
        },
        { myp5 }
      );

      // after modify finishes, global accessors go back to ordinary p5 values
      assert.isNumber(myp5.mouseX);
      assert.isNumber(myp5.width);
    });

    test('instanceIndex is a value and instanceID() is a compatibility alias', () => {
      myp5.createCanvas(5, 5, myp5.WEBGL);
      myp5.baseMaterialShader().modify(
        () => {
          myp5.getWorldInputs(inputs => {
            // instanceIndex is a property — no parentheses
            const idx = myp5.instanceIndex;
            assert.isTrue(idx.isStrandsNode);

            // instanceID() is a function kept for compatibility
            const idxCompat = myp5.instanceID();
            assert.isTrue(idxCompat.isStrandsNode);

            return inputs;
          });
        },
        { myp5 }
      );
    });
    test('map() works inside a strands modify callback', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs(inputs => {
            const v = myp5.map(0.25, 0, 1, 0, 1);
            inputs.color = [v, v, v, 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 64, 5);
      assert.approximately(pixelColor[1], 64, 5);
      assert.approximately(pixelColor[2], 64, 5);
    });

    test('map() with withinBounds clamps the result inside strands', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs(inputs => {
            const v = myp5.map(2.0, 0, 1, 0, 1, true);
            inputs.color = [v, v, v, 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 255, 5);
      assert.approximately(pixelColor[1], 255, 5);
      assert.approximately(pixelColor[2], 255, 5);
    });

    test('map() shrinks a wider input range into a narrower output range', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs(inputs => {
            const v = myp5.map(5, 0, 10, 0, 1);
            inputs.color = [v, v, v, 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 128, 5);
      assert.approximately(pixelColor[1], 128, 5);
      assert.approximately(pixelColor[2], 128, 5);
    });

    test('map() handles offset output ranges correctly', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs(inputs => {
            const v = myp5.map(0.5, 0, 1, 0.2, 0.8);
            inputs.color = [v, v, v, 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 128, 5);
      assert.approximately(pixelColor[1], 128, 5);
      assert.approximately(pixelColor[2], 128, 5);
    });

    test('map() handles a negative input range', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs(inputs => {
            const v = myp5.map(0, -1, 1, 0, 1);
            inputs.color = [v, v, v, 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 128, 5);
      assert.approximately(pixelColor[1], 128, 5);
      assert.approximately(pixelColor[2], 128, 5);
    });

    test('map() remaps texCoord.x into a horizontal gradient', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs(inputs => {
            const v = myp5.map(inputs.texCoord.x, 0, 1, 0.2, 0.8);
            inputs.color = [v, v, v, 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      const left = myp5.get(2, 25);
      const middle = myp5.get(25, 25);
      const right = myp5.get(47, 25);
      assert.approximately(left[0], 51, 10);
      assert.approximately(middle[0], 128, 10);
      assert.approximately(right[0], 204, 10);
    });

    test('constrain() clamps values inside a strands modify callback', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs(inputs => {
            const inside = myp5.constrain(0.5, 0.2, 0.8);
            const below = myp5.constrain(0.0, 0.2, 0.8);
            const above = myp5.constrain(1.0, 0.2, 0.8);
            inputs.color = [inside, below, above, 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 128, 5);
      assert.approximately(pixelColor[1], 51, 5);
      assert.approximately(pixelColor[2], 204, 5);
    });

    test('constrain() matches CPU behavior when low > high inside strands', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs(inputs => {
            const v = myp5.constrain(0.5, 0.8, 0.2);
            inputs.color = [v, v, v, 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 204, 5);
      assert.approximately(pixelColor[1], 204, 5);
      assert.approximately(pixelColor[2], 204, 5);
    });

    test('dist() computes 2D distance inside strands', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs(inputs => {
            const d = myp5.dist(0, 0, 0.3, 0.4);
            inputs.color = [d, d, d, 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 128, 5);
      assert.approximately(pixelColor[1], 128, 5);
      assert.approximately(pixelColor[2], 128, 5);
    });

    test('dist() computes 3D distance inside strands', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs(inputs => {
            const d = myp5.dist(0, 0, 0, 0.2, 0.3, 0.6);
            inputs.color = [d, d, d, 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 179, 5);
      assert.approximately(pixelColor[1], 179, 5);
      assert.approximately(pixelColor[2], 179, 5);
    });

    test('dist() computes distance between two vectors inside strands', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs(inputs => {
            const d2 = myp5.dist(myp5.vec2(0, 0), myp5.vec2(0.3, 0.4));
            const d3 = myp5.dist(
              myp5.vec3(0, 0, 0),
              myp5.vec3(0.2, 0.3, 0.6)
            );
            inputs.color = [d2, d3, 0.0, 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 128, 5);
      assert.approximately(pixelColor[1], 179, 5);
    });

    test('mag() computes 2D vector magnitude inside strands', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs(inputs => {
            const m = myp5.mag(0.3, 0.4);
            inputs.color = [m, m, m, 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 128, 5);
      assert.approximately(pixelColor[1], 128, 5);
      assert.approximately(pixelColor[2], 128, 5);
    });

    test('norm() normalizes values inside strands', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs(inputs => {
            const v = myp5.norm(5, 0, 10);
            const neg = myp5.norm(0, -1, 1);
            inputs.color = [v, neg, myp5.norm(inputs.texCoord.x, 0, 1), 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      const left = myp5.get(2, 25);
      const middle = myp5.get(25, 25);
      const right = myp5.get(47, 25);
      assert.approximately(middle[0], 128, 5);
      assert.approximately(middle[1], 128, 5);
      assert.approximately(left[2], 10, 15);
      assert.approximately(middle[2], 128, 10);
      assert.approximately(right[2], 245, 15);
    });

    test('sq() squares values inside strands', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs(inputs => {
            const pos = myp5.sq(0.5);
            const neg = myp5.sq(-0.5);
            const node = myp5.sq(inputs.texCoord.x);
            inputs.color = [pos, neg, node, 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      const middle = myp5.get(25, 25);
      assert.approximately(middle[0], 64, 5);
      assert.approximately(middle[1], 64, 5);
      assert.approximately(middle[2], 64, 10);
    });

    test('paletteLerp() blends between multiple stops', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs(inputs => {
            inputs.color = myp5.paletteLerp(
              [
                [[1, 0, 0, 1], 0.0],
                [[0, 1, 0, 1], 0.5],
                [[0, 0, 1, 1], 1.0]
              ],
              inputs.texCoord.x
            );
            return inputs;
          });
        },
        { myp5 }
      );

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      const left = myp5.get(1, 25);
      const middle = myp5.get(25, 25);
      const right = myp5.get(48, 25);
      // Near the first stop: mostly red
      assert.isAbove(left[0], 200);
      assert.isBelow(left[2], 40);
      // At the middle stop: mostly green
      assert.isAbove(middle[1], 220);
      assert.isBelow(middle[0], 40);
      assert.isBelow(middle[2], 40);
      // Near the last stop: mostly blue
      assert.isAbove(right[2], 200);
      assert.isBelow(right[0], 40);
    });

    test('paletteLerp() supports more than 4 stops', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      // Array literals normally have to be 2-4 elements long since they
      // become vectors, but the stops list must not be treated that way.
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs(inputs => {
            inputs.color = myp5.paletteLerp(
              [
                [[1, 0, 0, 1], 0.0],
                [[1, 1, 0, 1], 0.25],
                [[0, 1, 0, 1], 0.5],
                [[0, 1, 1, 1], 0.75],
                [[0, 0, 1, 1], 1.0]
              ],
              inputs.texCoord.x
            );
            return inputs;
          });
        },
        { myp5 }
      );
      expect(() => {
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
      }).not.toThrowError();
    });

    test('paletteLerp() clamps t outside of the first and last stops', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs(inputs => {
            // Stops only cover the middle of the 0-1 range
            inputs.color = myp5.paletteLerp(
              [
                [[1, 0, 0, 1], 0.3],
                [[0, 0, 1, 1], 0.7]
              ],
              inputs.texCoord.x
            );
            return inputs;
          });
        },
        { myp5 }
      );

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      const left = myp5.get(1, 25);
      const right = myp5.get(48, 25);
      assert.approximately(left[0], 255, 10);
      assert.approximately(left[2], 0, 10);
      assert.approximately(right[0], 0, 10);
      assert.approximately(right[2], 255, 10);
    });

    test('paletteLerp() shows an error for malformed stops', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const makeShader = stops =>
        myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              inputs.color = myp5.paletteLerp(stops, inputs.texCoord.x);
              return inputs;
            });
          },
          { myp5, stops }
        );
      // Not enough stops
      expect(() => makeShader([[[1, 0, 0, 1], 0]])).toThrowError(/2.8/);
      // A stop that isn't a [color, position] pair
      expect(() =>
        makeShader([[[1, 0, 0, 1], 0], [[0, 0, 1, 1]]])
      ).toThrowError(/2-element array/);
    });

    test('argTypes keeps declared array levels as arrays', () => {
      myp5.createCanvas(5, 5, myp5.WEBGL);
      let received;
      // A stand-in for a function that wants a list of [value, number]
      // pairs. The outer list and the pairs are plain arrays, but
      // anything nested any deeper should still become a vector.
      p5.prototype.testArgTypesFn = function (stops) {
        received = stops;
      };
      p5.prototype.testArgTypesFn.argTypes = [
        {
          type: 'Array',
          subtype: {
            type: 'Array',
            subtype: 'any'
          }
        }
      ];
      try {
        myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              myp5.testArgTypesFn([
                [[1, 0, 0], 0],
                [[0, 0, 1], 1]
              ]);
              return inputs;
            });
          },
          { myp5 }
        );
      } finally {
        delete p5.prototype.testArgTypesFn;
      }

      assert.isArray(received);
      assert.lengthOf(received, 2);
      for (const pair of received) {
        // The pair is still a plain array...
        assert.isArray(pair);
        assert.lengthOf(pair, 2);
        // ...but the color inside it has been turned into a vector
        assert.isFalse(Array.isArray(pair[0]));
        assert.isTrue(pair[0].isStrandsNode);
        assert.strictEqual(pair[0].dimension, 3);
      }
    });
    
    test('paletteLerp keeps its argTypes after p5 decorates its methods', () => {
      // p5 wraps prototype methods (e.g. for parameter validation), which
      // would drop the argTypes the transpiler reads if they weren't carried over
      assert.isArray(p5.prototype.paletteLerp.argTypes);
    });

    test('paletteLerp() falls back to the CPU implementation outside of strands', () => {
      myp5.colorMode(myp5.RGB);
      const c = myp5.paletteLerp(
        [
          [myp5.color(255, 0, 0), 0],
          [myp5.color(0, 0, 255), 1]
        ],
        0.5
      );
      assert.isDefined(c);
      assert.closeTo(c._color.coords[0] * 255, 127.5, 1);
      assert.closeTo(c._color.coords[1] * 255, 0, 1);
      assert.closeTo(c._color.coords[2] * 255, 127.5, 1);
    });

    test('arrays outside of argTypes arguments still become vectors', () => {
      myp5.createCanvas(5, 5, myp5.WEBGL);
      // More than 4 elements would be an error if this were a vector
      expect(() => {
        myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              const tooLong = [1, 2, 3, 4, 5];
              inputs.color = [tooLong, 0, 0, 1];
              return inputs;
            });
          },
          { myp5 }
        );
      }).toThrowError(/2-4 elements/);
    });
    test('color() with hex string returns correct vec4 in strands', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs(inputs => {
            const c = myp5.color('#ff0000');
            inputs.color = [c.x, c.y, c.z, 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 255, 5);
      assert.approximately(pixelColor[1], 0, 5);
      assert.approximately(pixelColor[2], 0, 5);
    });

    test('color() with CSS named color returns correct vec4 in strands', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs(inputs => {
            const c = myp5.color('blue');
            inputs.color = [c.x, c.y, c.z, 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 0, 5);
      assert.approximately(pixelColor[1], 0, 5);
      assert.approximately(pixelColor[2], 255, 5);
    });

    test('lerpColor() interpolates between two colors in strands', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs(inputs => {
            const c1 = myp5.color('#ff0000');
            const c2 = myp5.color('#0000ff');
            const mixed = myp5.lerpColor(c1, c2, 0.5);
            inputs.color = [mixed.x, mixed.y, mixed.z, 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 128, 10);
      assert.approximately(pixelColor[1], 0, 5);
      assert.approximately(pixelColor[2], 128, 10);
    });

    test('red(), green(), blue(), alpha() extract correct channels in strands', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs(inputs => {
            const c = myp5.color('#ff8000');
            const r = myp5.red(c);
            const g = myp5.green(c);
            const b = myp5.blue(c);
            inputs.color = [r, g, b, 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 255, 5);
      assert.approximately(pixelColor[1], 128, 10);
      assert.approximately(pixelColor[2], 0, 5);
    });

    test('hue() returns normalized hue value in strands', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs(inputs => {
            // Pure red has hue 0
            const c = myp5.color('#ff0000');
            const h = myp5.hue(c);
            inputs.color = [h, h, h, 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 0, 5);
    });

    suite('colorMode()', () => {
      const getCenterPixel = testShader => {
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        return myp5.get(25, 25);
      };

      test('color() uses the sketch colorMode when colorMode() is not called in strands', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        myp5.colorMode(myp5.HSB);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              inputs.color = myp5.color(240, 100, 100);
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.colorMode(myp5.RGB);

        const pixelColor = getCenterPixel(testShader);
        assert.approximately(pixelColor[0], 0, 5);
        assert.approximately(pixelColor[1], 0, 5);
        assert.approximately(pixelColor[2], 255, 5);
      });

      test('colorMode() in strands changes how color() reads its values', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.colorMode(myp5.HSB, 1);
            myp5.getPixelInputs(inputs => {
              inputs.color = myp5.color(0.5, 1, 1);
              return inputs;
            });
          },
          { myp5 }
        );

        const pixelColor = getCenterPixel(testShader);
        assert.approximately(pixelColor[0], 0, 5);
        assert.approximately(pixelColor[1], 255, 5);
        assert.approximately(pixelColor[2], 255, 5);
      });

      test('colorMode() in strands does not change the sketch colorMode', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        myp5.baseMaterialShader().modify(
          () => {
            myp5.colorMode(myp5.HSB, 1);
            myp5.getPixelInputs(inputs => inputs);
          },
          { myp5 }
        );

        assert.equal(myp5.colorMode(), myp5.RGB);
        assert.deepEqual(
          myp5._renderer.states.colorMaxes[myp5.HSB],
          [360, 100, 100, 1]
        );
        assert.equal(myp5.red(myp5.color(255, 0, 0)), 255);
      });

      test('colorMode() state does not leak across modify calls', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        myp5.baseMaterialShader().modify(
          () => {
            myp5.colorMode(myp5.HSB);
            myp5.getPixelInputs(inputs => inputs);
          },
          { myp5 }
        );
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              // Would be black if this were read as HSB
              inputs.color = myp5.color(255, 0, 0);
              return inputs;
            });
          },
          { myp5 }
        );

        const pixelColor = getCenterPixel(testShader);
        assert.approximately(pixelColor[0], 255, 5);
        assert.approximately(pixelColor[1], 0, 5);
        assert.approximately(pixelColor[2], 0, 5);
      });

      test('colorMode() in strands rejects shader values as ranges', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        expect(() => {
          myp5.baseMaterialShader().modify(
            () => {
              const range = myp5.uniformFloat(() => 1);
              myp5.colorMode(myp5.HSB, range);
              myp5.getPixelInputs(inputs => inputs);
            },
            { myp5 }
          );
        }).toThrowError(/colorMode\(\) in p5\.strands needs plain numbers/);
      });

      // #ff8080 has an HSB saturation of 0.5 and an HSL saturation of 1
      test('saturation() returns HSB saturation in HSB mode', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.colorMode(myp5.HSB, 1);
            myp5.getPixelInputs(inputs => {
              const s = myp5.saturation(myp5.color('#ff8080'));
              inputs.color = [s, s, s, 1];
              return inputs;
            });
          },
          { myp5 }
        );

        const pixelColor = getCenterPixel(testShader);
        assert.approximately(pixelColor[0], 127, 5);
      });

      test('saturation() uses the sketch colorMode when colorMode() is not called in strands', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        myp5.colorMode(myp5.HSB);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              const s = myp5.saturation(myp5.color('#ff8080'));
              inputs.color = [s, s, s, 1];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.colorMode(myp5.RGB);

        const pixelColor = getCenterPixel(testShader);
        assert.approximately(pixelColor[0], 127, 5);
      });

      test('saturation() returns HSL saturation outside of HSB mode', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              const s = myp5.saturation(myp5.color('#ff8080'));
              inputs.color = [s, s, s, 1];
              return inputs;
            });
          },
          { myp5 }
        );

        const pixelColor = getCenterPixel(testShader);
        assert.approximately(pixelColor[0], 255, 5);
      });

      const shaderValueCases = [
        {
          name: 'shader HSB values',
          setMode: () => myp5.colorMode(myp5.HSB, 1),
          value: 0.5,
          build: u => myp5.color(u, 1, 1),
          expected: [0, 255, 255]
        },
        {
          name: 'shader HSL values',
          setMode: () => myp5.colorMode(myp5.HSL, 1),
          value: 1 / 3,
          build: u => myp5.color(u, 1, 0.5),
          expected: [0, 255, 0]
        },
        {
          name: 'shader RGB values',
          setMode: () => myp5.colorMode(myp5.RGB),
          value: 255,
          build: u => myp5.color(u, 0, 0),
          expected: [255, 0, 0]
        },
        {
          name: 'shader values in the colorMode ranges',
          setMode: () => myp5.colorMode(myp5.HSB),
          value: 240,
          build: u => myp5.color(u, 100, 100),
          expected: [0, 0, 255]
        },
        {
          name: 'an array of shader values',
          setMode: () => myp5.colorMode(myp5.HSB, 1),
          value: 0.5,
          build: u => myp5.color([u, 1, 1]),
          expected: [0, 255, 255]
        },
        {
          name: 'a grayscale shader value',
          setMode: () => myp5.colorMode(myp5.RGB, 1),
          value: 0.5,
          build: u => myp5.color(u),
          expected: [128, 128, 128]
        }
      ];
      for (const { name, setMode, value, build, expected } of shaderValueCases) {
        test(`color() builds colors from ${name}`, () => {
          myp5.createCanvas(50, 50, myp5.WEBGL);
          const testShader = myp5.baseMaterialShader().modify(
            () => {
              const u = myp5.uniformFloat(() => value);
              // Not myp5[mode]: the transpiler turns that into array indexing
              setMode();
              myp5.getPixelInputs(inputs => {
                inputs.color = build(u);
                return inputs;
              });
            },
            { myp5, setMode, value, build }
          );

          const pixelColor = getCenterPixel(testShader);
          assert.approximately(pixelColor[0], expected[0], 5);
          assert.approximately(pixelColor[1], expected[1], 5);
          assert.approximately(pixelColor[2], expected[2], 5);
        });
      }

      test('color() rebuilds a color from hue(), saturation() and brightness()', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.colorMode(myp5.HSB, 1);
            myp5.getPixelInputs(inputs => {
              const c = myp5.color('#ff8080');
              inputs.color = myp5.color(
                myp5.hue(c),
                myp5.saturation(c),
                myp5.brightness(c)
              );
              return inputs;
            });
          },
          { myp5 }
        );

        const pixelColor = getCenterPixel(testShader);
        assert.approximately(pixelColor[0], 255, 5);
        assert.approximately(pixelColor[1], 128, 5);
        assert.approximately(pixelColor[2], 128, 5);
      });

      test('color() wraps hues from shader values', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.colorMode(myp5.HSB, 1);
            myp5.getPixelInputs(inputs => {
              // Red's hue is 0, so this is the same hue as 0.25
              const h = myp5.hue(myp5.color('red')) + 1.25;
              inputs.color = myp5.color(h, 1, 1);
              return inputs;
            });
          },
          { myp5 }
        );

        const pixelColor = getCenterPixel(testShader);
        assert.approximately(pixelColor[0], 128, 5);
        assert.approximately(pixelColor[1], 255, 5);
        assert.approximately(pixelColor[2], 0, 5);
      });

      test('color() with shader values gives a friendly error in unsupported color modes', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        expect(() => {
          myp5.baseMaterialShader().modify(
            () => {
              const u = myp5.uniformFloat(() => 50);
              myp5.colorMode(myp5.LAB);
              myp5.getPixelInputs(inputs => {
                inputs.color = myp5.color(u, 0, 0);
                return inputs;
              });
            },
            { myp5 }
          );
        }).toThrowError(/works in RGB, HSB and HSL color modes for now, not lab/);
      });

      test('color() with shader values gives a friendly error for more than 4 values', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        expect(() => {
          myp5.baseMaterialShader().modify(
            () => {
              const u = myp5.uniformFloat(() => 1);
              myp5.getPixelInputs(inputs => {
                inputs.color = myp5.color(u, 0, 0, 1, 1);
                return inputs;
              });
            },
            { myp5 }
          );
        }).toThrowError(/expects 1 to 4 values, but 5 were provided/);
      });

      test('color() passes an existing color through unchanged', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.colorMode(myp5.HSB, 1);
            myp5.getPixelInputs(inputs => {
              inputs.color = myp5.color(myp5.color('red'));
              return inputs;
            });
          },
          { myp5 }
        );

        const pixelColor = getCenterPixel(testShader);
        assert.approximately(pixelColor[0], 255, 5);
        assert.approximately(pixelColor[1], 0, 5);
        assert.approximately(pixelColor[2], 0, 5);
      });

      test('color() passes a hook color through unchanged', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              inputs.color = myp5.color(inputs.color);
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.fill(255, 0, 0);
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 255, 5);
        assert.approximately(pixelColor[1], 0, 5);
        assert.approximately(pixelColor[2], 0, 5);
      });

      test('color() reads a vec3 as an RGB color', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.colorMode(myp5.HSB, 1);
            myp5.getPixelInputs(inputs => {
              inputs.color = myp5.color(myp5.vec3(1, 0, 0));
              return inputs;
            });
          },
          { myp5 }
        );

        const pixelColor = getCenterPixel(testShader);
        assert.approximately(pixelColor[0], 255, 5);
        assert.approximately(pixelColor[1], 0, 5);
        assert.approximately(pixelColor[2], 0, 5);
        assert.approximately(pixelColor[3], 255, 5);
      });

      test('color() reads array literals as channels in the colorMode', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.colorMode(myp5.HSB);
            const u = myp5.uniformFloat(() => 120);
            myp5.getPixelInputs(inputs => {
              // Blue from constants, plus green from a shader value
              inputs.color = myp5.color([240, 100, 100]) + myp5.color([u, 100, 100]);
              return inputs;
            });
          },
          { myp5 }
        );

        const pixelColor = getCenterPixel(testShader);
        assert.approximately(pixelColor[0], 0, 5);
        assert.approximately(pixelColor[1], 255, 5);
        assert.approximately(pixelColor[2], 255, 5);
      });

      for (const { value, expected } of [
        { value: 1, expected: [0, 255, 255] },
        { value: 0, expected: [128, 255, 255] }
      ]) {
        test(`colorMode() can pick the mode in the shader (${value ? 'HSB' : 'RGB'})`, () => {
          myp5.createCanvas(50, 50, myp5.WEBGL);
          const testShader = myp5.baseMaterialShader().modify(
            () => {
              const u = myp5.uniformFloat(() => value);
              myp5.colorMode(u > 0.5 ? myp5.HSB : myp5.RGB, 1);
              myp5.getPixelInputs(inputs => {
                inputs.color = myp5.color(0.5, 1, 1);
                return inputs;
              });
            },
            { myp5, value }
          );

          const pixelColor = getCenterPixel(testShader);
          assert.approximately(pixelColor[0], expected[0], 5);
          assert.approximately(pixelColor[1], expected[1], 5);
          assert.approximately(pixelColor[2], expected[2], 5);
        });
      }

      for (const { value, expected } of [
        { value: 1, expected: 127 },
        { value: 0, expected: 255 }
      ]) {
        test(`saturation() follows a mode picked in the shader (${value ? 'HSB' : 'RGB'})`, () => {
          myp5.createCanvas(50, 50, myp5.WEBGL);
          const testShader = myp5.baseMaterialShader().modify(
            () => {
              const u = myp5.uniformFloat(() => value);
              myp5.colorMode(u > 0.5 ? myp5.HSB : myp5.RGB, 1);
              myp5.getPixelInputs(inputs => {
                const s = myp5.saturation(myp5.color('#ff8080'));
                inputs.color = [s, s, s, 1];
                return inputs;
              });
            },
            { myp5, value }
          );

          const pixelColor = getCenterPixel(testShader);
          assert.approximately(pixelColor[0], expected, 5);
        });
      }

      test('color() reads color strings when the mode is picked in the shader', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const u = myp5.uniformFloat(() => 1);
            myp5.colorMode(u > 0.5 ? myp5.HSB : myp5.RGB);
            myp5.getPixelInputs(inputs => {
              inputs.color = myp5.color('#ff0000');
              return inputs;
            });
          },
          { myp5 }
        );

        const pixelColor = getCenterPixel(testShader);
        assert.approximately(pixelColor[0], 255, 5);
        assert.approximately(pixelColor[1], 0, 5);
        assert.approximately(pixelColor[2], 0, 5);
      });

      test('colorMode() returns the strands color mode', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        myp5.baseMaterialShader().modify(
          () => {
            assert.equal(myp5.colorMode(myp5.HSB), myp5.HSB);
            assert.equal(myp5.colorMode(), myp5.HSB);
            myp5.getPixelInputs(inputs => inputs);
          },
          { myp5, assert }
        );
        assert.equal(myp5.HSB, 'hsb');
      });

      test('color() gives a friendly error for a vector mixed with other values', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        expect(() => {
          myp5.baseMaterialShader().modify(
            () => {
              const u = myp5.uniformFloat(() => 1);
              myp5.getPixelInputs(inputs => {
                inputs.color = myp5.color(myp5.vec3(u, 0, 0), 1);
                return inputs;
              });
            },
            { myp5 }
          );
        }).toThrowError(/takes a vec3 or vec4 color, or one value for each channel/);
      });
    });

    test('handle custom uniform names with automatic values', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          // Variable name is 'brightness' but uniform name is 'customBrightness'
          const brightness = myp5.uniformFloat('customBrightness', () => 0.8);
          myp5.getPixelInputs(inputs => {
            inputs.color = [brightness, brightness, brightness, 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      // Check that the shader uses the automatic value (0.8)
      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 204, 5); // 0.8 * 255 = 204
      assert.approximately(pixelColor[1], 204, 5);
      assert.approximately(pixelColor[2], 204, 5);
    });

    test('handle custom uniform names with template strings', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          // Variable name is 'brightness' but uniform name is 'customBrightness'
          const brightness = myp5.uniformFloat(`customBrightness`, () => 0.8);
          myp5.getPixelInputs(inputs => {
            inputs.color = [brightness, brightness, brightness, 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      // Check that the shader uses the automatic value (0.8)
      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 204, 5); // 0.8 * 255 = 204
      assert.approximately(pixelColor[1], 204, 5);
      assert.approximately(pixelColor[2], 204, 5);
    });

    test('handle custom uniform names with manual setUniform', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          // Variable name is 'brightness' but uniform name is 'customBrightness'
          const brightness = myp5.uniformFloat('customBrightness');
          myp5.getPixelInputs(inputs => {
            inputs.color = [brightness, brightness, brightness, 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      // Set the uniform using the custom name
      testShader.setUniform('customBrightness', 0.6);

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      // Check that the shader uses the manual value (0.6)
      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 153, 5); // 0.6 * 255 = 153
      assert.approximately(pixelColor[1], 153, 5);
      assert.approximately(pixelColor[2], 153, 5);
    });

    test('renames only problematic inferred uniform names', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          // Names containing two underscores are treated as problematic because of GLSL
          // naming constraints, so p5.strands remaps them through a shared naming layer.
          const __val = myp5.uniformFloat(() => 0.8);
          const brightness = myp5.uniformFloat(() => 0.2);
          myp5.getPixelInputs(inputs => {
            inputs.color = [__val, brightness, brightness, 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      assert.strictEqual(
        testShader.hooks.shaderNameMap.externalToInternal.__val,
        '_p5_strands_0'
      );
      assert.strictEqual(
        testShader.hooks.shaderNameMap.internalToExternal._p5_strands_0,
        '__val'
      );
      assert.strictEqual(
        testShader.hooks.shaderNameMap.externalToInternal.brightness,
        undefined
      );

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 204, 5); // Red channel should be ~204 (0.8 * 255)
      assert.approximately(pixelColor[1], 51, 5); // Green channel should be ~51 (0.2 * 255)
      assert.approximately(pixelColor[2], 51, 5); // Blue channel should be ~51 (0.2 * 255)
    });

    test('handles implicit uniform names containing two underscores', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      myp5.pixelDensity(1);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          // using implicit uniform name with two underscores, which should be remapped
          const __val = myp5.uniformFloat();
          myp5.getPixelInputs(inputs => {
            inputs.color = [__val, __val, __val, 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      // setting the uniform using the original name
      testShader.setUniform('__val', 0.6);

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 153, 5); // Red channel should be ~153 (0.6 * 255)
      assert.approximately(pixelColor[1], 153, 5); // Green channel should be ~153 (0.6 * 255)
      assert.approximately(pixelColor[2], 153, 5); // Blue channel should be ~153 (0.6 * 255)
    });

    test('handles explicit uniform names containing two underscores', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      myp5.pixelDensity(1);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          // using explicit uniform name with two underscores, which should be remapped
          const val = myp5.uniformFloat('__val');
          myp5.getPixelInputs(inputs => {
            inputs.color = [val, val, val, 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      // setting the uniform using the original name
      testShader.setUniform('__val', 0.6);

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 153, 5); // Red channel should be ~153 (0.6 * 255)
      assert.approximately(pixelColor[1], 153, 5); // Green channel should be ~153 (0.6 * 255)
      assert.approximately(pixelColor[2], 153, 5); // Blue channel should be ~153 (0.6 * 255)
    });

    test('continues inferred uniform suffixes across chained modify calls', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);
      const shader1 = myp5.baseMaterialShader().modify(
        () => {
          const __first = myp5.uniformFloat(() => 0.2);
          myp5.getPixelInputs(inputs => {
            inputs.color.r = __first;
            return inputs;
          });
        },
        { myp5 }
      );

      const shader2 = shader1.modify(
        () => {
          const __second = myp5.uniformFloat(() => 0.8);
          myp5.getWorldInputs(inputs => {
            inputs.position.y += __second * 0.0;
            return inputs;
          });
        },
        { myp5 }
      );

      assert.strictEqual(
        shader2.hooks.shaderNameMap.externalToInternal.__first,
        '_p5_strands_0'
      );
      assert.strictEqual(
        shader2.hooks.shaderNameMap.externalToInternal.__second,
        '_p5_strands_1'
      );
      assert.strictEqual(shader2.hooks.shaderNameState.nextSuffix, 2);
    });

    test('does not leak shared/varying state into later modify calls', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      const firstShader = myp5.baseMaterialShader().modify(
        () => {
          let __worldPos = myp5.varyingVec3();
          myp5.getWorldInputs(inputs => {
            __worldPos = inputs.position.xyz;
            return inputs;
          });
          myp5.getFinalColor(() => {
            return [myp5.abs(__worldPos / 25), 1];
          });
        },
        { myp5 }
      );

      const internalName =
        firstShader.hooks.shaderNameMap.externalToInternal.__worldPos;
      assert.deepEqual(firstShader.hooks.varyingVariables, [
        `vec3 ${internalName}`
      ]);

      const secondShader = myp5.baseFilterShader().modify(
        () => {
          myp5.filterColor.begin();
          myp5.filterColor.set([1, 0, 0, 1]);
          myp5.filterColor.end();
        },
        { myp5 }
      );

      assert.deepEqual(secondShader.hooks.varyingVariables, []);
      assert.notInclude(secondShader.vertSrc(), '__worldPos');
      assert.notInclude(secondShader.fragSrc(), '__worldPos');
    });

    test('rejects explicit use of the reserved internal strands prefix', () => {
      expect(() => {
        myp5.baseMaterialShader().modify(
          () => {
            const brightness = myp5.uniformFloat('_p5_strands_forbidden');
            myp5.getPixelInputs(inputs => {
              inputs.color = [brightness, brightness, brightness, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
      }).toThrow('reserved internal p5.strands prefix');
    });

    test('restores original inferred names in WebGL compile errors', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      // First build a valid strands shader so the inferred name '__val' is
      // remapped through the normal shaderNameMap path.
      const mappedShader = myp5.baseMaterialShader().modify(
        () => {
          const __val = myp5.uniformFloat(() => 0.8);
          myp5.getWorldInputs(inputs => {
            inputs.position.x += __val * 0.0;
            return inputs;
          });
        },
        { myp5 }
      );

      const internalName =
        mappedShader.hooks.shaderNameMap.externalToInternal.__val;

      // Then override the vertex hook with invalid GLSL using the internal
      // remapped name. The `+ ;` is a deliberate syntax error, which forces
      // WebGL compilation to fail and exercise original-name restoration in
      // the reported error text.
      const badShader = mappedShader.modify({
        'Vertex getWorldInputs': `(Vertex inputs) {
          inputs.position.x = ${internalName} + ;
          return inputs;
        }`
      });

      expect(() => {
        myp5.shader(badShader);
        myp5.plane(myp5.width, myp5.height);
      }).toThrow('__val');
    });

    suite('array indexing on non-storage vectors (#8756)', () => {
      afterEach(() => {
        mockUserError.mockClear();
      });

      test('indexing into array returned from helper function works in WebGL', () => {
        myp5.createCanvas(5, 5, myp5.WEBGL);
        const myShader = myp5.baseMaterialShader().modify(
          () => {
            const brightness = myp5.uniformFloat();
            function getArr() {
              return [1, 2];
            }
            const arr = getArr();
            myp5.getPixelInputs(inputs => {
              inputs.color = [arr[0] * brightness, arr[1], 0, 1];
              return inputs;
            });
          },
          { myp5 }
        );
        expect(() => {
          myp5.shader(myShader);
          myp5.plane(myp5.width, myp5.height);
        }).not.toThrowError();
      });

      test('inline literal indexing [1, 2][0] works in WebGL', () => {
        myp5.createCanvas(5, 5, myp5.WEBGL);
        const myShader = myp5.baseMaterialShader().modify(
          () => {
            const brightness = myp5.uniformFloat();
            myp5.getPixelInputs(inputs => {
              inputs.color = [[1, 2][0] * brightness, 0, 0, 1];
              return inputs;
            });
          },
          { myp5 }
        );
        expect(() => {
          myp5.shader(myShader);
          myp5.plane(myp5.width, myp5.height);
        }).not.toThrowError();
      });

      test('array literal with 1 element throws descriptive error in WebGL', () => {
        myp5.createCanvas(5, 5, myp5.WEBGL);
        expect(() => {
          myp5.baseMaterialShader().modify(
            () => {
              const arr = [1];
              myp5.getPixelInputs(inputs => {
                inputs.color = [arr[0], 0, 0, 1];
                return inputs;
              });
            },
            { myp5 }
          );
        }).toThrowError('and must have 2-4 elements (got 1)');
      });

      test('array literal with 5 elements throws descriptive error in WebGL', () => {
        myp5.createCanvas(5, 5, myp5.WEBGL);
        expect(() => {
          myp5.baseMaterialShader().modify(
            () => {
              const arr = [1, 2, 3, 4, 5];
              myp5.getPixelInputs(inputs => {
                inputs.color = [arr[0], 0, 0, 1];
                return inputs;
              });
            },
            { myp5 }
          );
        }).toThrowError('and must have 2-4 elements (got 5)');
      });

      test('valid array lengths 2, 3, 4 work in WebGL', () => {
        myp5.createCanvas(5, 5, myp5.WEBGL);
        expect(() => {
          const s2 = myp5.baseMaterialShader().modify(
            () => {
              const arr = [1, 2];
              myp5.getPixelInputs(inputs => {
                inputs.color = [arr[0], 0, 0, 1];
                return inputs;
              });
            },
            { myp5 }
          );
          myp5.shader(s2);
          myp5.plane(myp5.width, myp5.height);

          const s3 = myp5.baseMaterialShader().modify(
            () => {
              const arr = [1, 2, 3];
              myp5.getPixelInputs(inputs => {
                inputs.color = [arr[0], 0, 0, 1];
                return inputs;
              });
            },
            { myp5 }
          );
          myp5.shader(s3);
          myp5.plane(myp5.width, myp5.height);

          const s4 = myp5.baseMaterialShader().modify(
            () => {
              const arr = [1, 2, 3, 4];
              myp5.getPixelInputs(inputs => {
                inputs.color = [arr[0], 0, 0, 1];
                return inputs;
              });
            },
            { myp5 }
          );
          myp5.shader(s4);
          myp5.plane(myp5.width, myp5.height);
        }).not.toThrowError();
      });
    });

    suite('temporary installs', () => {
      // Hooks, aliases and options.hook properties must not outlive the build.
      const targets = () => [
        ['window', window],
        ['p5.prototype', p5.prototype],
        ['p5.Graphics.prototype', p5.Graphics.prototype],
        ['p5.Graphics', p5.Graphics]
      ];
      const snapshot = () =>
        new Map(
          targets().map(([label, target]) => [
            label,
            Object.getOwnPropertyDescriptors(target)
          ])
        );
      const sameDescriptor = (a, b) =>
        ['value', 'get', 'set', 'writable', 'enumerable', 'configurable'].every(
          key => Object.is(a[key], b[key])
        );
      const differences = (before, after) => {
        const out = [];
        for (const [label, descriptors] of before) {
          const now = after.get(label);
          for (const name of new Set([
            ...Object.keys(descriptors),
            ...Object.keys(now)
          ])) {
            if (!(name in descriptors)) out.push(`${label}.${name} added`);
            else if (!(name in now)) out.push(`${label}.${name} removed`);
            else if (!sameDescriptor(descriptors[name], now[name])) {
              out.push(`${label}.${name} changed`);
            }
          }
        }
        return out;
      };
      const catchError = run => {
        try {
          run();
        } catch (e) {
          return e;
        }
        return null;
      };
      // Strands overrides map() only while a build is active.
      const strandsInactive = () => myp5.map(5, 0, 10, 0, 100) === 50;
      // Warm up permanent builtin accessors before taking snapshots.
      beforeEach(() => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        myp5.baseFilterShader().modify(() => {}, { myp5 });
      });
      // Set aliases through the constructor; modify(object) cannot set them.
      const aliasedShader = aliases => {
        const base = myp5.baseMaterialShader();
        return new p5.Shader(base._renderer, base._vertSrc, base._fragSrc, {
          declarations: base.hooks.declarations,
          uniforms: { ...base.hooks.uniforms },
          vertex: { ...base.hooks.vertex },
          fragment: { ...base.hooks.fragment },
          hookAliases: { ...base.hooks.hookAliases, getPixelInputs: aliases }
        });
      };
      const redBuild = testShader =>
        testShader.modify(() => {
          myp5.getPixelInputs(inputs => {
            inputs.color = [1, 0, 0, 1];
            return inputs;
          });
        }, { myp5 });
      const drawCenter = testShader => {
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        return [...myp5.get(25, 25)].slice(0, 3);
      };

      test('a successful build leaves no temporary property behind', () => {
        const before = snapshot();
        const testShader = redBuild(myp5.baseMaterialShader());
        assert.deepEqual(differences(before, snapshot()), []);
        assert.deepEqual(drawCenter(testShader), [255, 0, 0]);
      });

      test('a failed build leaves no temporary property behind and keeps the thrown value', () => {
        const thrown = { reason: 'hook failed' };
        const testShader = aliasedShader(['tmpInstallFailAlias']);
        const before = snapshot();
        let installedDuring = false;
        const error = catchError(() =>
          testShader.modify(() => {
            myp5.getPixelInputs(inputs => {
              fail();
              return inputs;
            });
          }, {
            myp5,
            fail: () => {
              installedDuring =
                window.tmpInstallFailAlias === p5.prototype.getPixelInputs;
              throw thrown;
            }
          })
        );
        assert.isTrue(installedDuring);
        assert.strictEqual(error, thrown);
        assert.isTrue(strandsInactive());
        assert.deepEqual(differences(before, snapshot()), []);
      });

      test('existing properties are replaced without running setters and restored exactly', () => {
        const testShader = aliasedShader(['tmpInstallExisting']);
        let setterCalls = 0;
        Object.defineProperty(window, 'tmpInstallExisting', {
          value: 'window original', writable: true, enumerable: false, configurable: true
        });
        Object.defineProperty(p5.prototype, 'tmpInstallExisting', {
          get: () => 'fn original', set: () => { setterCalls++; },
          enumerable: false, configurable: true
        });
        Object.defineProperty(p5.Graphics.prototype, 'tmpInstallExisting', {
          value: 'read-only original', writable: false, enumerable: true, configurable: true
        });
        try {
          const before = snapshot();
          const during = {};
          const built = testShader.modify(() => {
            probe();
            myp5.getPixelInputs(inputs => {
              inputs.color = [0, 1, 0, 1];
              return inputs;
            });
          }, {
            myp5,
            probe: () => {
              const hook = p5.prototype.getPixelInputs;
              for (const [label, target] of targets().slice(0, 3)) {
                during[label] =
                  Object.getOwnPropertyDescriptor(target, 'tmpInstallExisting')
                    ?.value === hook;
              }
            }
          });
          assert.deepEqual(during, {
            window: true, 'p5.prototype': true, 'p5.Graphics.prototype': true
          });
          assert.strictEqual(setterCalls, 0);
          assert.deepEqual(differences(before, snapshot()), []);
          assert.deepEqual(drawCenter(built), [0, 255, 0]);
        } finally {
          delete window.tmpInstallExisting;
          delete p5.prototype.tmpInstallExisting;
          delete p5.Graphics.prototype.tmpInstallExisting;
        }
      });

      test('a name installed twice in one build gets its original back', () => {
        const testShader = aliasedShader(['tmpInstallTwice', 'tmpInstallTwice']);
        const original = function original() {};
        window.tmpInstallTwice = original;
        try {
          const before = snapshot();
          redBuild(testShader);
          assert.strictEqual(window.tmpInstallTwice, original);
          assert.deepEqual(differences(before, snapshot()), []);
        } finally {
          delete window.tmpInstallTwice;
        }
      });

      test('options.hook properties are removed from p5.Graphics.prototype', () => {
        const before = snapshot();
        const testShader = myp5.baseMaterialShader().modify(() => {
          myp5.getFinalColor.set(myp5.vec4(1, 0, 1, 1));
        }, { myp5 }, { hook: 'getFinalColor' });
        assert.deepEqual(differences(before, snapshot()), []);
        assert.deepEqual(drawCenter(testShader), [255, 0, 255]);
      });

      test('a non-configurable writable property is assigned and restored', () => {
        // Like a global `var`. It can't be deleted, so it stays on this page.
        const original = function original() {};
        Object.defineProperty(window, 'tmpInstallVarLike', {
          value: original, writable: true, enumerable: true, configurable: false
        });
        const testShader = aliasedShader(['tmpInstallVarLike']);
        const before = snapshot();
        let during = false;
        testShader.modify(() => {
          probe();
          myp5.getPixelInputs(inputs => inputs);
        }, {
          myp5,
          probe: () => {
            during = window.tmpInstallVarLike === p5.prototype.getPixelInputs;
          }
        });
        assert.isTrue(during);
        assert.strictEqual(window.tmpInstallVarLike, original);
        assert.deepEqual(differences(before, snapshot()), []);
      });

      test('a property that can be neither redefined nor assigned is rejected before it is written', () => {
        // Can't be deleted, so it stays on this page.
        const getter = () => 'locked';
        Object.defineProperty(p5.prototype, 'tmpInstallLocked', {
          get: getter, enumerable: false, configurable: false
        });
        const testShader = aliasedShader(['tmpInstallLocked']);
        const before = snapshot();
        const error = catchError(() => redBuild(testShader));
        assert.instanceOf(error, TypeError);
        assert.include(error.message, 'tmpInstallLocked');
        assert.strictEqual(
          Object.getOwnPropertyDescriptor(p5.prototype, 'tmpInstallLocked').get,
          getter
        );
        assert.isTrue(strandsInactive());
        assert.deepEqual(differences(before, snapshot()), []);
      });

      test('a restore that fails is reported without replacing a build error', () => {
        // Freeze each alias to force a restore failure; it remains on this page.
        const freezeBuild = (name, thrown) =>
          catchError(() =>
            aliasedShader([name]).modify(() => {
              freeze();
              myp5.getPixelInputs(inputs => inputs);
              fail();
            }, {
              myp5,
              freeze: () => Object.defineProperty(p5.Graphics.prototype, name, {
                value: 'frozen', writable: false, configurable: false
              }),
              fail: () => {
                if (thrown) throw thrown;
              }
            })
          );
        const thrown = { reason: 'build failed' };
        const successError = freezeBuild('tmpInstallFrozenA', null);
        const failureError = freezeBuild('tmpInstallFrozenB', thrown);
        assert.instanceOf(successError, TypeError);
        assert.strictEqual(failureError, thrown);
        for (const name of ['tmpInstallFrozenA', 'tmpInstallFrozenB']) {
          assert.isFalse(Object.hasOwn(window, name));
          assert.isFalse(Object.hasOwn(p5.prototype, name));
        }
        assert.isTrue(strandsInactive());
      });

      test('modify() is rejected inside another build, which still succeeds', () => {
        // A failure here must not leave friendly errors switched off.
        const previousFES = p5.disableFriendlyErrors;
        try {
          const message =
            "[p5.strands scope error]: modify() can't be called while a p5.strands shader is being built.";
          const blueHooks = {
            'vec4 getFinalColor': `(vec4 color, vec2 texCoord) {
              return vec4(0., 0., 1., 1.);
            }`
          };
          const before = snapshot();
          const outer = aliasedShader(['tmpInstallOuterAlias']);
          const seen = {};
          const built = outer.modify(() => {
            tryInner();
            myp5.getPixelInputs(inputs => {
              inputs.color = [0, 1, 0, 1];
              return inputs;
            });
          }, {
            myp5,
            tryInner: () => {
              seen.callback = catchError(() => redBuild(myp5.baseMaterialShader()))?.message;
              seen.object = catchError(() => myp5.baseMaterialShader().modify(blueHooks))?.message;
              // The outer build is still active, with its alias installed.
              seen.active = !strandsInactive();
              seen.alias = typeof window.tmpInstallOuterAlias;
            }
          });
          assert.deepEqual(seen, { callback: message, object: message, active: true, alias: 'function' });
          assert.isTrue(strandsInactive());
          assert.strictEqual(p5.disableFriendlyErrors, previousFES);
          assert.deepEqual(differences(before, snapshot()), []);
          assert.deepEqual(drawCenter(built), [0, 255, 0]);
          // Object-form modify() still works outside a build.
          assert.deepEqual(drawCenter(myp5.baseMaterialShader().modify(blueHooks)), [0, 0, 255]);
        } finally {
          p5.disableFriendlyErrors = previousFES;
        }
      });

      test('a build that fails after rejecting a nested modify() cleans up', () => {
        // A failure here must not leave friendly errors switched off.
        const previousFES = p5.disableFriendlyErrors;
        try {
          const before = snapshot();
          const failure = new Error('outer failure');
          let innerError = null;
          const thrown = catchError(() =>
            aliasedShader(['tmpInstallOuterAlias']).modify(() => {
              tryInner();
              fail();
            }, {
              myp5,
              tryInner: () => {
                innerError = catchError(() => redBuild(myp5.baseMaterialShader()));
              },
              fail: () => {
                throw failure;
              }
            })
          );
          assert.instanceOf(innerError, Error);
          assert.strictEqual(thrown, failure);
          assert.isTrue(strandsInactive());
          assert.strictEqual(p5.disableFriendlyErrors, previousFES);
          assert.deepEqual(differences(before, snapshot()), []);
          assert.deepEqual(drawCenter(redBuild(myp5.baseMaterialShader())), [255, 0, 0]);
        } finally {
          p5.disableFriendlyErrors = previousFES;
        }
      });
    });

    suite('registered state', () => {
      function stateTestAddon(p5, fn) {
        fn.testLight = p5.registerStrandsState('testLight', {
          init(base) {
            return {
              config: {},
              state: { scoped: {}, global: { color: p5.strandsNode(base) } }
            };
          },
          update: {
            mixTo(state, config, target, amount) {
              return {
                scoped: {},
                global: { color: this.mix(state.global.color, target, amount) }
              };
            },
            toVec2(state) {
              return { scoped: {}, global: { color: state.global.color.xy } };
            }
          },
          read: {
            get: state => state.global.color,
            mutateAndGet(state) {
              state.global.color.x = 1;
              return state.global.color;
            }
          }
        });
        fn.testMeter = p5.registerStrandsState('testMeter', {
          init(gain) {
            return {
              config: {},
              state: {
                scoped: { gain: p5.strandsNode(gain) },
                global: { total: p5.strandsNode(0) }
              }
            };
          },
          update: {
            setGain(state, config, gain) {
              return { scoped: { gain: p5.strandsNode(gain) }, global: state.global };
            },
            add(state, config, amount) {
              return {
                scoped: state.scoped,
                global: { total: state.global.total.add(state.scoped.gain.mult(amount)) }
              };
            }
          },
          read: { total: state => state.global.total }
        });
        // A scoped transform, and a global one that commit() multiplies into.
        fn.testMatrix = p5.registerStrandsState('testMatrix', {
          init(scale) {
            return {
              config: {},
              state: {
                scoped: { transform: this.mat2(scale) },
                global: { applied: this.mat2(1) }
              }
            };
          },
          update: {
            scale(state, config, amount) {
              return {
                scoped: { transform: state.scoped.transform.mult(this.mat2(amount)) },
                global: state.global
              };
            },
            commit(state) {
              return {
                scoped: state.scoped,
                global: { applied: state.global.applied.mult(state.scoped.transform) }
              };
            },
            toMat3(state) {
              return { scoped: { transform: this.mat3(state.scoped.transform) }, global: state.global };
            },
            toVec2(state) {
              const column = state.scoped.transform.mult(p5.strandsNode([1, 0]));
              return { scoped: { transform: column }, global: state.global };
            }
          },
          read: {
            transformed: (state, config, v) => state.scoped.transform.mult(p5.strandsNode(v)),
            applied: (state, config, v) => state.global.applied.mult(p5.strandsNode(v))
          }
        });
        // Takes any node; used to check which types state fields accept.
        fn.testValue = p5.registerStrandsState('testValue', {
          init(value) {
            return { config: {}, state: { scoped: {}, global: { value } } };
          },
          update: { put: (state, config, value) => ({ scoped: {}, global: { value } }) },
          read: { value: state => state.global.value }
        });
      }

      // Undo registration after this suite.
      const addedNames = ['testLight', 'testMeter', 'testMatrix', 'testValue'];
      let savedDescriptors;
      let registeredAddons;
      beforeAll(() => {
        savedDescriptors = addedNames.map(name => ({
          name,
          descriptor: Object.getOwnPropertyDescriptor(p5.prototype, name)
        }));
        registeredAddons = p5._registeredAddons;
        p5.registerAddon(stateTestAddon);
      });
      afterAll(() => {
        for (const { name, descriptor } of savedDescriptors) {
          if (descriptor) Object.defineProperty(p5.prototype, name, descriptor);
          else delete p5.prototype[name];
        }
        registeredAddons.delete(stateTestAddon);
      });
      beforeEach(() => {
        mockUserError.mockClear();
      });

      const render = (callback, scope = {}) => {
        myp5.createCanvas(100, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(callback, { myp5, ...scope });
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
      };
      const sample = (...xs) => xs.map(x => [...myp5.get(x, 25)].slice(0, 3));
      const assertRGB = (actual, expected) => {
        for (let i = 0; i < 3; i++) {
          assert.approximately(actual[i], expected[i], 5);
        }
      };
      const buildError = (callback, scope = {}) => {
        try {
          myp5.createCanvas(100, 50, myp5.WEBGL);
          myp5.baseMaterialShader().modify(callback, { myp5, ...scope });
        } catch (e) {
          return e;
        }
        return null;
      };
      const assertUserError = (error, type, message) => {
        assert.instanceOf(error, Error);
        assert.strictEqual(error.message, `[p5.strands ${type}]: ${message}`);
      };
      // After a rejected build, the next one still works.
      const assertRecovers = () => {
        render(() => {
          myp5.getPixelInputs(inputs => {
            inputs.color = [myp5.testLight([0, 0, 1]).get(), 1];
            return inputs;
          });
        });
        const [left, right] = sample(25, 75);
        assertRGB(left, [0, 0, 255]);
        assertRGB(right, [0, 0, 255]);
      };

      test('registration returns a factory and installs nothing', () => {
        const targets = [window, p5.prototype, p5.Graphics.prototype];
        const before = targets.map(t => Object.getOwnPropertyNames(t).length);
        const factory = p5.registerStrandsState('unusedState', {
          init: () => ({ config: {}, state: { scoped: {}, global: {} } }),
          update: { change: state => state },
          read: { value: () => 0 }
        });
        assert.isFunction(factory);
        assert.deepEqual(targets.map(t => Object.getOwnPropertyNames(t).length), before);
        for (const target of targets) {
          for (const name of ['unusedState', 'change', 'value']) {
            assert.isFalse(Object.hasOwn(target, name), name);
          }
        }
      });

      test('registration rejects an invalid description', () => {
        const attempt = (...args) => {
          try {
            p5.registerStrandsState(...args);
          } catch (e) {
            return e;
          }
          return null;
        };
        const read = { get: () => 0 };
        assertUserError(attempt(1, { init() {}, update: {}, read }), 'type error',
          'registerStrandsState expects a string name.');
        assertUserError(attempt('bad', { update: {}, read }), 'type error',
          'registerStrandsState expects an object with an init function.');
        assertUserError(attempt('bad', { init() {}, update: [], read }), 'type error',
          'registerStrandsState expects update to be an object of functions.');
        assertUserError(attempt('bad', { init() {}, update: { get: 1 }, read }), 'type error',
          'registerStrandsState update.get must be a function.');
        assertUserError(attempt('bad', { init() {}, update: { get() {} }, read }), 'type error',
          'registerStrandsState cannot use "get" in both update and read.');
        assertUserError(attempt('bad', { init() {}, update: { push() {} }, read: {} }), 'type error',
          'registerStrandsState reserves "push" for saving and restoring helper state, so it cannot be a method name.');
        assertUserError(attempt('bad', { init() {}, update: {}, read: { pop() {} } }), 'type error',
          'registerStrandsState reserves "pop" for saving and restoring helper state, so it cannot be a method name.');
      });

      test('registration reserves set in update and read', () => {
        const message =
          'registerStrandsState reserves "set" because p5.strands treats .set() inside if and for as a hook setter, so it cannot be a method name.';
        for (const spec of [
          { init() {}, update: { set() {} }, read: {} },
          { init() {}, update: {}, read: { set: () => 0 } }
        ]) {
          let error = null;
          try {
            p5.registerStrandsState('withSet', spec);
          } catch (e) {
            error = e;
          }
          assertUserError(error, 'type error', message);
        }
      });

      test('chained updates commit in order', () => {
        render(() => {
          myp5.getPixelInputs(inputs => {
            const light = myp5.testLight([0, 0, 1]);
            light.mixTo([1, 0, 0], 0.5).mixTo([1, 0, 0], 0.5);
            inputs.color = [light.get(), 1];
            return inputs;
          });
        });
        assertRGB(sample(25)[0], [191, 0, 64]);
      });

      test('each factory call is independent and an alias shares its state', () => {
        render(() => {
          myp5.getPixelInputs(inputs => {
            const a = myp5.testLight([0, 0, 1]);
            const b = myp5.testLight([0, 1, 0]);
            const alias = a;
            alias.mixTo([1, 0, 0], 0.5);
            inputs.color = [a.get().x, b.get().y, a.get().z, 1];
            return inputs;
          });
        });
        assertRGB(sample(25)[0], [128, 255, 128]);
      });

      test('reads do not change stored state, even when they change their arguments', () => {
        render(() => {
          myp5.getPixelInputs(inputs => {
            const light = myp5.testLight([0, 0, 1]);
            const c = light.get();
            c.x = 1;
            const m = light.mutateAndGet();
            inputs.color = [c.x, m.x, light.get().x, 1];
            return inputs;
          });
        });
        assertRGB(sample(25)[0], [255, 255, 0]);
      });

      test('an update in one branch is merged per pixel', () => {
        render(() => {
          myp5.getPixelInputs(inputs => {
            const light = myp5.testLight([0, 0, 1]);
            if (inputs.texCoord.x > 0.5) {
              light.mixTo([1, 0, 0], 0.5);
            }
            inputs.color = [light.get(), 1];
            return inputs;
          });
        });
        const [left, right] = sample(25, 75);
        assertRGB(left, [0, 0, 255]);
        assertRGB(right, [128, 0, 128]);
      });

      test('both branches start from the state before the if', () => {
        render(() => {
          myp5.getPixelInputs(inputs => {
            const light = myp5.testLight([0, 0, 1]);
            if (inputs.texCoord.x > 0.5) {
              light.mixTo([1, 0, 0], 0.5);
            } else {
              light.mixTo([0, 1, 0], 0.5);
            }
            inputs.color = [light.get(), 1];
            return inputs;
          });
        });
        const [left, right] = sample(25, 75);
        assertRGB(left, [0, 128, 128]);
        assertRGB(right, [128, 0, 128]);
      });

      test('nested ifs and else-if chains merge updates', () => {
        render(() => {
          myp5.getPixelInputs(inputs => {
            const nested = myp5.testLight([0, 0, 1]);
            const chain = myp5.testLight([0, 0, 1]);
            if (inputs.texCoord.x > 0.5) {
              nested.mixTo([1, 0, 0], 0.5);
              if (inputs.texCoord.x > 0.75) {
                nested.mixTo([0, 1, 0], 0.5);
              }
            }
            if (inputs.texCoord.x > 0.75) {
              chain.mixTo([1, 0, 0], 0.5);
            } else if (inputs.texCoord.x > 0.5) {
              chain.mixTo([0, 1, 0], 0.5);
            }
            inputs.color = [nested.get().x, nested.get().y, chain.get().x, 1];
            return inputs;
          });
        });
        const [left, middle, right] = sample(25, 60, 85);
        assertRGB(left, [0, 0, 0]);
        assertRGB(middle, [128, 0, 0]);
        assertRGB(right, [64, 128, 128]);
      });

      test('a value read before an if keeps its value after a branch updates the helper', () => {
        render(() => {
          myp5.getPixelInputs(inputs => {
            const level = myp5.testLight(myp5.float(0.2) + inputs.texCoord.x * 0.2);
            const saved = level.get();
            if (inputs.texCoord.x > 0.5) {
              // unchanged on this side
            } else {
              level.mixTo(1.0, 0.5);
            }
            inputs.color = [saved, level.get(), 0, 1];
            return inputs;
          });
        });
        const [left, right] = sample(25, 75);
        // left: saved = 0.2 + 0.25 * 0.2, then mixed halfway to 1
        assertRGB(left, [64, 159, 0]);
        assertRGB(right, [89, 89, 0]);
      });

      test('updates are carried through loop iterations', () => {
        render(() => {
          myp5.getPixelInputs(inputs => {
            const level = myp5.testLight(myp5.float(0));
            for (let i = 0; i < 3; i++) {
              level.mixTo(1.0, 0.5);
            }
            const value = level.get();
            inputs.color = [value, value, 0, 1];
            return inputs;
          });
        });
        assertRGB(sample(25)[0], [223, 223, 0]);
      });

      test('a loop that runs zero times keeps the state before it', () => {
        render(() => {
          myp5.getPixelInputs(inputs => {
            const level = myp5.testLight(myp5.float(0));
            const count = inputs.texCoord.x > 0.5 ? 3 : 0;
            for (let i = 0; i < count; i++) {
              level.mixTo(1.0, 0.5);
            }
            const value = level.get();
            inputs.color = [value, value, 0, 1];
            return inputs;
          });
        });
        const [left, right] = sample(25, 75);
        assertRGB(left, [0, 0, 0]);
        assertRGB(right, [223, 223, 0]);
      });

      test('an if inside a loop merges each iteration', () => {
        render(() => {
          myp5.getPixelInputs(inputs => {
            const level = myp5.testLight(myp5.float(0));
            for (let i = 0; i < 3; i++) {
              if (inputs.texCoord.x > 0.5) {
                level.mixTo(1.0, 0.5);
              }
            }
            const value = level.get();
            inputs.color = [value, value, 0, 1];
            return inputs;
          });
        });
        const [left, right] = sample(25, 75);
        assertRGB(left, [0, 0, 0]);
        assertRGB(right, [223, 223, 0]);
      });

      test('a loop reads helper and variable values from the start of the iteration', () => {
        render(() => {
          myp5.getPixelInputs(inputs => {
            let a = 0.2;
            const h = myp5.testValue(myp5.float(0.8));
            for (let i = 0; i < 2; i++) {
              const old = a;
              a = h.value() * 0.5;
              h.put(old + 0.25);
            }
            inputs.color = [a, h.value(), 0, 1];
            return inputs;
          });
        });
        // (0.2, 0.8) -> (0.4, 0.45) -> (0.225, 0.65)
        assertRGB(sample(25)[0], [57, 166, 0]);
      });

      test('pop() restores scoped fields and keeps global ones', () => {
        render(() => {
          myp5.getPixelInputs(inputs => {
            const meter = myp5.testMeter(0.5);
            myp5.push();
            meter.setGain(1).add(0.2);
            myp5.pop();
            meter.add(0.4);
            // 0.2 * 1 before the pop, then 0.4 * 0.5 with the restored gain
            const total = meter.total();
            inputs.color = [total, total, total, 1];
            return inputs;
          });
        });
        assertRGB(sample(25)[0], [102, 102, 102]);
      });

      test('push and pop inside a branch and a loop body are merged', () => {
        render(() => {
          myp5.getPixelInputs(inputs => {
            const meter = myp5.testMeter(0.5);
            if (inputs.texCoord.x > 0.5) {
              myp5.push();
              meter.setGain(1).add(0.2);
              myp5.pop();
            }
            for (let i = 0; i < 2; i++) {
              myp5.push();
              meter.setGain(0.25).add(0.4);
              myp5.pop();
            }
            meter.add(0.2);
            const total = meter.total();
            inputs.color = [total, total, total, 1];
            return inputs;
          });
        });
        const [left, right] = sample(25, 75);
        // left: 2 * 0.25 * 0.4 + 0.5 * 0.2 = 0.3; right adds 0.2
        assertRGB(left, [77, 77, 77]);
        assertRGB(right, [128, 128, 128]);
      });

      test('push() and pop() keep their drawing behaviour outside builds', () => {
        const checkDrawingStack = target => {
          const renderer = target._renderer;
          const depth = renderer._pushPopDepth;
          const weight = renderer.states.strokeWeight;
          target.push();
          target.strokeWeight(weight + 3);
          assert.strictEqual(renderer._pushPopDepth, depth + 1);
          target.pop();
          assert.strictEqual(renderer._pushPopDepth, depth);
          assert.strictEqual(renderer.states.strokeWeight, weight);
        };
        const stateBuild = target =>
          target.baseMaterialShader().modify(() => {
            target.getPixelInputs(inputs => {
              const meter = myp5.testMeter(0.5);
              target.push();
              meter.setGain(1);
              target.pop();
              inputs.color = [meter.total(), 0, 0, 1];
              return inputs;
            });
          }, { myp5, target });

        myp5.createCanvas(100, 50, myp5.WEBGL);
        checkDrawingStack(myp5);
        const depth = myp5._renderer._pushPopDepth;
        stateBuild(myp5);
        assert.strictEqual(myp5._renderer._pushPopDepth, depth);
        checkDrawingStack(myp5);
        assert.instanceOf(buildError(() => {
          myp5.getPixelInputs(() => {
            myp5.testMeter(0.5);
            myp5.push();
            throw new Error('stop after an unmatched push');
          });
        }), Error);
        checkDrawingStack(myp5);

        const graphics = myp5.createGraphics(20, 20, myp5.WEBGL);
        try {
          const graphicsDepth = graphics._renderer._pushPopDepth;
          stateBuild(graphics);
          assert.strictEqual(graphics._renderer._pushPopDepth, graphicsDepth);
          checkDrawingStack(graphics);
        } finally {
          graphics.remove();
        }
      });

      test('push() and pop() work by name in global-mode builds', () => {
        const before = window.push;
        myp5._runStrandsInGlobalMode = true;
        try {
          render(() => {
            getPixelInputs(inputs => {
              const meter = testMeter(0.5);
              push();
              meter.setGain(1).add(0.2);
              pop();
              meter.add(0.4);
              const total = meter.total();
              inputs.color = [total, total, total, 1];
              return inputs;
            });
          });
        } finally {
          delete myp5._runStrandsInGlobalMode;
        }
        assertRGB(sample(25)[0], [102, 102, 102]);
        // withTempGlobalMode restores values by assignment, not descriptors.
        assert.strictEqual(window.push, before);
      });

      test('matrix fields can be initialized, updated and read', () => {
        render(() => {
          myp5.getPixelInputs(inputs => {
            const frame = myp5.testMatrix(1);
            frame.scale(0.5).commit().scale(0.5);
            const scoped = frame.transformed([1, 1]);
            const applied = frame.applied([1, 1]);
            inputs.color = [scoped.x, applied.y, 0, 1];
            return inputs;
          });
        });
        assertRGB(sample(25)[0], [64, 128, 0]);
      });

      test('matrix fields are merged across branches', () => {
        render(() => {
          myp5.getPixelInputs(inputs => {
            const frame = myp5.testMatrix(1);
            if (inputs.texCoord.x > 0.5) {
              frame.scale(0.5);
            } else {
              frame.scale(0.25).commit();
            }
            const scoped = frame.transformed([1, 1]);
            const applied = frame.applied([1, 1]);
            inputs.color = [scoped.x, applied.x, 0, 1];
            return inputs;
          });
        });
        const [left, right] = sample(25, 75);
        assertRGB(left, [64, 64, 0]);
        assertRGB(right, [128, 255, 0]);
      });

      test('matrix fields are carried through loops, including loops that run zero times', () => {
        render(() => {
          myp5.getPixelInputs(inputs => {
            const frame = myp5.testMatrix(1);
            const count = inputs.texCoord.x > 0.5 ? 2 : 0;
            for (let i = 0; i < count; i++) {
              frame.scale(0.5).commit();
            }
            const scoped = frame.transformed([1, 1]);
            const applied = frame.applied([1, 1]);
            inputs.color = [scoped.x, applied.x, 0, 1];
            return inputs;
          });
        });
        const [left, right] = sample(25, 75);
        // right: scoped 0.5^2; applied 0.5 * 0.25
        assertRGB(left, [255, 255, 0]);
        assertRGB(right, [64, 32, 0]);
      });

      test('push() and pop() restore matrix fields and keep global ones', () => {
        render(() => {
          myp5.getPixelInputs(inputs => {
            const frame = myp5.testMatrix(1);
            if (inputs.texCoord.x > 0.5) {
              myp5.push();
              frame.scale(0.5).commit();
              myp5.pop();
            }
            for (let i = 0; i < 2; i++) {
              myp5.push();
              frame.scale(0.5).commit();
              myp5.pop();
            }
            frame.commit();
            const scoped = frame.transformed([1, 1]);
            const applied = frame.applied([1, 1]);
            inputs.color = [scoped.x, applied.x, 0, 1];
            return inputs;
          });
        });
        const [left, right] = sample(25, 75);
        // Each pop restores the identity, so commit() after it changes nothing.
        assertRGB(left, [255, 64, 0]);
        assertRGB(right, [255, 32, 0]);
      });

      test('matrix updates must keep the same size and type', () => {
        const message =
          'testMatrix updates must return the same fields as init, with the same types and sizes.';
        for (const callback of [
          () => {
            myp5.getPixelInputs(inputs => {
              myp5.testMatrix(1).toMat3();
              return inputs;
            });
          },
          () => {
            myp5.getPixelInputs(inputs => {
              myp5.testMatrix(1).toVec2();
              return inputs;
            });
          }
        ]) {
          assertUserError(buildError(callback), 'type error', message);
        }
        assertRecovers();
      });

      test('int and bool fields, including vectors, are merged across branches and loops', () => {
        render(() => {
          myp5.getPixelInputs(inputs => {
            const flag = myp5.testValue(inputs.texCoord.x > 2);
            const flags = myp5.testValue(myp5.equal([0.5, 1], [1, 1]));
            const counts = myp5.testValue(myp5.ivec2(myp5.int(1), myp5.int(0)));
            if (inputs.texCoord.x > 0.5) {
              flag.put(inputs.texCoord.x > 0);
              flags.put(myp5.equal([1, 1], [1, 1]));
            }
            for (let i = 0; i < 2; i++) {
              counts.put(counts.value() + myp5.ivec2(myp5.int(1), myp5.int(0)));
            }
            const count = myp5.float(counts.value().x) / 4;
            inputs.color = [flag.value() ? 1 : 0, flags.value().x ? 1 : 0, count, 1];
            return inputs;
          });
        });
        const [left, right] = sample(25, 75);
        assertRGB(left, [0, 0, 191]);
        assertRGB(right, [255, 255, 191]);
      });

      test('fields cannot be samplers or structs', () => {
        const message =
          'testValue.global.value must be a float, int or bool scalar or vector, or a mat2, mat3 or mat4.';
        assertUserError(buildError(() => {
          const tex = myp5.uniformTexture('tex');
          myp5.getPixelInputs(inputs => {
            myp5.testValue(tex);
            return inputs;
          });
        }), 'type error', message);
        assertUserError(buildError(() => {
          myp5.getPixelInputs(inputs => {
            myp5.testValue(inputs);
            return inputs;
          });
        }), 'type error', message);
        assertRecovers();
      });

      test('reads are allowed inside ?: and && operands', () => {
        render(() => {
          myp5.getPixelInputs(inputs => {
            const light = myp5.testLight([0, 0, 1]);
            const color = inputs.texCoord.x > 0.5 ? light.get() : myp5.vec3(1, 0, 0);
            const both = inputs.texCoord.x > 0.5 && light.get().z > 0.5;
            inputs.color = [color.x, both ? 1 : 0, color.z, 1];
            return inputs;
          });
        });
        const [left, right] = sample(25, 75);
        assertRGB(left, [255, 0, 0]);
        assertRGB(right, [0, 255, 255]);
      });

      test('helpers are rejected outside the hook call that created them', () => {
        const kept = [];
        const keep = helper => kept.push(helper);
        const take = () => kept[kept.length - 1];
        const factory = 'testLight must be created inside an active Strands hook.';
        const helper = 'testLight helper must be used in the hook invocation that created it.';
        assertUserError(buildError(() => {
          myp5.testLight([0, 0, 1]);
        }), 'scope error', factory);
        assertUserError((() => {
          try {
            myp5.testLight([0, 0, 1]);
          } catch (e) {
            return e;
          }
        })(), 'scope error', factory);
        assertUserError(buildError(() => {
          myp5.getWorldInputs(inputs => {
            keep(myp5.testLight([0, 0, 1]));
            return inputs;
          });
          myp5.getPixelInputs(inputs => {
            inputs.color = [take().get(), 1];
            return inputs;
          });
        }, { keep, take }), 'scope error', helper);
        assertUserError(buildError(() => {
          myp5.getPixelInputs(inputs => {
            take().mixTo([1, 0, 0], 0.5);
            return inputs;
          });
        }, { take }), 'scope error', helper);
        assertRecovers();
      });

      test('helpers cannot be created inside an if or a loop', () => {
        assertUserError(buildError(() => {
          myp5.getPixelInputs(inputs => {
            if (inputs.texCoord.x > 0.5) {
              myp5.testLight([0, 0, 1]);
            }
            return inputs;
          });
        }), 'scope error', 'testLight must be created before an if/else, not inside one of its branches.');
        assertUserError(buildError(() => {
          myp5.getPixelInputs(inputs => {
            for (let i = 0; i < 3; i++) {
              myp5.testLight([0, 0, 1]);
            }
            return inputs;
          });
        }), 'scope error', 'testLight must be created before a for loop, not inside it.');
        assertRecovers();
      });

      test('helpers and the state stack are rejected in loop headers', () => {
        const header = "testMeter helper can only be used in a for loop's body, not its initializer, condition or update.";
        const limit = () => {
          myp5.push();
          return 3;
        };
        assertUserError(buildError(() => {
          myp5.getPixelInputs(inputs => {
            const meter = myp5.testMeter(0.5);
            for (let i = meter.total(); i < 3; i++) {
              inputs.color = [1, 0, 0, 1];
            }
            return inputs;
          });
        }), 'scope error', header);
        assertUserError(buildError(() => {
          myp5.getPixelInputs(inputs => {
            const meter = myp5.testMeter(0.5);
            for (let i = 0; i < meter.total(); i++) {
              inputs.color = [1, 0, 0, 1];
            }
            return inputs;
          });
        }), 'scope error', header);
        assertUserError(buildError(() => {
          myp5.getPixelInputs(inputs => {
            const meter = myp5.testMeter(0.5);
            for (let i = 0; i < 3; i += meter.total()) {
              inputs.color = [1, 0, 0, 1];
            }
            return inputs;
          });
        }), 'scope error', header);
        assertUserError(buildError(() => {
          myp5.getPixelInputs(inputs => {
            myp5.testMeter(0.5);
            for (let i = 0; i < limit(); i++) {
              inputs.color = [1, 0, 0, 1];
            }
            return inputs;
          });
        }, { limit }), 'scope error',
          "push() can only be used in a for loop's body, not its initializer, condition or update.");
        assertRecovers();
      });

      test('break and early return are rejected in a loop body while helpers exist', () => {
        assertUserError(buildError(() => {
          myp5.getPixelInputs(inputs => {
            const light = myp5.testLight([0, 0, 1]);
            for (let i = 0; i < 3; i++) {
              if (inputs.texCoord.x > 0.5) {
                break;
              }
            }
            inputs.color = [light.get(), 1];
            return inputs;
          });
        }), 'scope error',
          "break can't be used inside a for loop body while registered Strands helpers exist in this hook.");
        assertUserError(buildError(() => {
          myp5.getPixelInputs(inputs => {
            const light = myp5.testLight([0, 0, 1]);
            inputs.color = [light.get(), 1];
            for (let i = 0; i < 3; i++) {
              if (inputs.texCoord.x > 0.5) {
                return inputs;
              }
            }
            return inputs;
          });
        }), 'scope error',
          "An early return can't be used inside a for loop body while registered Strands helpers exist in this hook.");
        assertRecovers();
      });

      test('updates, creation and the state stack are rejected inside ?: and && operands', () => {
        const assertOperandError = (callback, subject, where) =>
          assertUserError(buildError(callback), 'scope error',
            `${subject} can't be used inside ${where}. Use it in its own statement before the expression.`);
        assertOperandError(() => {
          myp5.getPixelInputs(inputs => {
            const light = myp5.testLight([0, 0, 1]);
            const color = inputs.texCoord.x > 0.5 ? light.mixTo([1, 0, 0], 0.5).get() : light.get();
            inputs.color = [color, 1];
            return inputs;
          });
        }, 'testLight helper', 'a branch of a ?: expression');
        assertOperandError(() => {
          myp5.getPixelInputs(inputs => {
            const light = myp5.testLight([0, 0, 1]);
            const both = inputs.texCoord.x > 0.5 && light.mixTo([1, 0, 0], 0.5).get().x > 0.5;
            inputs.color = [both ? 1 : 0, 0, 0, 1];
            return inputs;
          });
        }, 'testLight helper', 'an operand of &&');
        assertOperandError(() => {
          myp5.getPixelInputs(inputs => {
            const color = inputs.texCoord.x > 0.5 ? myp5.testLight([0, 0, 1]).get() : myp5.vec3(0);
            inputs.color = [color, 1];
            return inputs;
          });
        }, 'testLight', 'a branch of a ?: expression');
        assertOperandError(() => {
          myp5.getPixelInputs(inputs => {
            myp5.testMeter(0.5);
            const keep = inputs.texCoord.x > 0.5 || myp5.push();
            inputs.color = [keep ? 1 : 0, 0, 0, 1];
            return inputs;
          });
        }, 'push()', 'an operand of ||');
        assertRecovers();
      });

      test('state must keep its fields and types', () => {
        assertUserError(buildError(() => {
          myp5.getPixelInputs(inputs => {
            const light = myp5.testLight([0, 0, 1]);
            light.toVec2();
            inputs.color = [light.get(), 1];
            return inputs;
          });
        }), 'type error',
          'testLight updates must return the same fields as init, with the same types and sizes.');
      });

      test('the state stack must be balanced', () => {
        assertUserError(buildError(() => {
          myp5.getPixelInputs(inputs => {
            myp5.testMeter(0.5);
            myp5.push();
            return inputs;
          });
        }), 'scope error', 'push() needs a matching pop() before the hook ends.');
        assertUserError(buildError(() => {
          myp5.getPixelInputs(inputs => {
            myp5.pop();
            return inputs;
          });
        }), 'scope error', 'pop() has no matching push().');
        assertUserError(buildError(() => {
          myp5.getPixelInputs(inputs => {
            myp5.push();
            if (inputs.texCoord.x > 0.5) {
              myp5.pop();
            }
            myp5.pop();
            return inputs;
          });
        }), 'scope error',
          "pop() can't pop a push() made outside the current if/else branch or for loop body.");
        assertUserError(buildError(() => {
          myp5.getPixelInputs(inputs => {
            if (inputs.texCoord.x > 0.5) {
              myp5.push();
            }
            return inputs;
          });
        }), 'scope error',
          'push() and pop() must be balanced inside each if/else branch.');
        assertRecovers();
      });
    });

    suite('hook failures caught in sketch code', () => {
      function failureTestAddon(p5, fn) {
        fn.testCounter = p5.registerStrandsState('testCounter', {
          init(start) {
            return {
              config: {},
              state: { scoped: {}, global: { total: p5.strandsNode(start) } }
            };
          },
          update: {
            add(state, config, amount) {
              return { scoped: {}, global: { total: state.global.total.add(amount) } };
            }
          },
          read: { total: state => state.global.total }
        });
      }
      let savedDescriptor;
      let registeredAddons;
      beforeAll(() => {
        savedDescriptor = Object.getOwnPropertyDescriptor(p5.prototype, 'testCounter');
        registeredAddons = p5._registeredAddons;
        p5.registerAddon(failureTestAddon);
      });
      afterAll(() => {
        if (savedDescriptor) {
          Object.defineProperty(p5.prototype, 'testCounter', savedDescriptor);
        } else {
          delete p5.prototype.testCounter;
        }
        registeredAddons.delete(failureTestAddon);
      });

      // Untranspiled scope functions preserve the original thrown values.
      const makeRig = () => {
        const rig = { caught: [], after: null, kept: null };
        const attempt = run => {
          try {
            run();
            return 'accepted';
          } catch (e) {
            return e instanceof Error ? e.message : e;
          }
        };
        rig.scope = {
          record: value => rig.caught.push(value),
          keep: helper => {
            rig.kept = helper;
          },
          // Helper operations after the failure, outside any hook.
          probe: () => {
            rig.after = {
              factory: attempt(() => myp5.testCounter(0)),
              helper: attempt(() => rig.kept.total()),
              push: attempt(() => myp5.push())
            };
          }
        };
        return rig;
      };
      const outsideHook = {
        factory: '[p5.strands scope error]: testCounter must be created inside an active Strands hook.',
        helper: '[p5.strands scope error]: testCounter helper must be used in the hook invocation that created it.',
        push: '[p5.strands scope error]: push() must be called inside an active Strands hook.'
      };
      const build = (callback, scope, options) => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        try {
          myp5.baseMaterialShader().modify(callback, { myp5, ...scope }, options);
        } catch (e) {
          return { threw: true, value: e };
        }
        return { threw: false };
      };
      const assertNextBuildWorks = () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(() => {
          myp5.getPixelInputs(inputs => {
            const counter = myp5.testCounter(0.25);
            counter.add(0.25);
            inputs.color = [counter.total(), 0, 0, 1];
            return inputs;
          });
        }, { myp5 });
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        assert.approximately(myp5.get(25, 25)[0], 128, 5);
      };

      for (const [name, thrown] of [
        ['an Error', new Error('hook failed')],
        ['undefined', undefined],
        ['null', null],
        ['a string', 'hook failed']
      ]) {
        test(`a caught throw of ${name} still fails the build with the same value`, () => {
          const rig = makeRig();
          const result = build(() => {
            try {
              myp5.getPixelInputs(inputs => {
                keep(myp5.testCounter(0));
                myp5.push();
                raise();
                return inputs;
              });
            } catch (e) {
              record(e);
            }
            probe();
          }, { ...rig.scope, raise: () => { throw thrown; } });
          assert.strictEqual(rig.caught.length, 1);
          assert.isTrue(Object.is(rig.caught[0], thrown));
          // Code after the catch still runs, but the helper scope is gone.
          assert.deepEqual(rig.after, outsideHook);
          assert.isTrue(result.threw);
          assert.isTrue(Object.is(result.value, thrown));
          assertNextBuildWorks();
        });
      }

      test('the first caught failure is the one rethrown', () => {
        const first = { which: 'first' };
        const second = { which: 'second' };
        const rig = makeRig();
        const result = build(() => {
          try {
            myp5.getWorldInputs(inputs => {
              raiseFirst();
              return inputs;
            });
          } catch (e) {
            record(e);
          }
          try {
            myp5.getPixelInputs(inputs => {
              raiseSecond();
              return inputs;
            });
          } catch (e) {
            record(e);
          }
        }, {
          ...rig.scope,
          raiseFirst: () => { throw first; },
          raiseSecond: () => { throw second; }
        });
        assert.deepEqual(rig.caught, [first, second]);
        assert.strictEqual(result.value, first);
        assertNextBuildWorks();
      });

      test('an uncaught failure after a caught one leaves modify() unchanged', () => {
        const caught = { which: 'caught' };
        const uncaught = { which: 'uncaught' };
        const result = build(() => {
          try {
            myp5.getWorldInputs(inputs => {
              raiseCaught();
              return inputs;
            });
          } catch {
            // ignored by the sketch
          }
          myp5.getPixelInputs(inputs => {
            raiseUncaught();
            return inputs;
          });
        }, {
          raiseCaught: () => { throw caught; },
          raiseUncaught: () => { throw uncaught; }
        });
        assert.strictEqual(result.value, uncaught);
        assertNextBuildWorks();
      });

      test('caught failures at the end of a hook still fail the build', () => {
        const rig = makeRig();
        const unmatched = build(() => {
          try {
            myp5.getPixelInputs(inputs => {
              keep(myp5.testCounter(0));
              myp5.push();
              return inputs;
            });
          } catch (e) {
            record(e);
          }
          probe();
        }, rig.scope);
        assert.strictEqual(
          rig.caught[0]?.message,
          '[p5.strands scope error]: push() needs a matching pop() before the hook ends.'
        );
        assert.deepEqual(rig.after, outsideHook);
        assert.strictEqual(unmatched.value, rig.caught[0]);

        const flat = makeRig();
        const missingValue = build(() => {
          myp5.finalColor.begin();
          try {
            myp5.finalColor.end();
          } catch (e) {
            record(e);
          }
        }, flat.scope);
        assert.include(String(flat.caught[0]?.message), 'finalColor requires a value');
        assert.strictEqual(missingValue.value, flat.caught[0]);
        assertNextBuildWorks();
      });

      test('a caught failure while a hook is being set up still fails the build', () => {
        const fault = new Error('setup failed');
        const rig = makeRig();
        let callbackRan = false;
        const result = build(() => {
          breakSetup();
          try {
            myp5.getPixelInputs(inputs => {
              ran();
              return inputs;
            });
          } catch (e) {
            record(e);
          }
        }, {
          ...rig.scope,
          // setupHook() calls set() for getPixelInputs once it is active.
          breakSetup: () => {
            myp5.getPixelInputs.set = () => { throw fault; };
          },
          ran: () => {
            callbackRan = true;
          }
        });
        assert.isFalse(callbackRan);
        assert.deepEqual(rig.caught, [fault]);
        assert.strictEqual(result.value, fault);
        assertNextBuildWorks();
      });

      test('a caught failure in a hook without helpers also fails the build', () => {
        const thrown = { reason: 'no helpers' };
        const result = build(() => {
          try {
            myp5.getPixelInputs(inputs => {
              raise();
              return inputs;
            });
          } catch {
            // ignored by the sketch
          }
        }, { raise: () => { throw thrown; } });
        assert.strictEqual(result.value, thrown);
        assertNextBuildWorks();
      });

      test('a caught failure inside an options.hook build still fails the build', () => {
        const thrown = { reason: 'inner hook' };
        const result = build(() => {
          try {
            myp5.getPixelInputs(inputs => {
              raise();
              return inputs;
            });
          } catch {
            // ignored by the sketch
          }
          myp5.getFinalColor.set(myp5.vec4(1, 0, 0, 1));
        }, { raise: () => { throw thrown; } }, { hook: 'getFinalColor' });
        assert.strictEqual(result.value, thrown);
        assertNextBuildWorks();
      });
    });

    suite('shared registered state instance', () => {
      // Deliberately shadow p5's get() for the duration of the build.
      function brushTestAddon(p5, fn) {
        fn.testBrush = p5.registerStrandsState('testBrush', {
          init(base) {
            return {
              config: {},
              state: { scoped: {}, global: { color: p5.strandsNode(base) } }
            };
          },
          update: {
            paint(state, config, target, amount) {
              return {
                scoped: {},
                global: { color: this.mix(state.global.color, target, amount) }
              };
            }
          },
          read: { get: state => state.global.color }
        });
      }
      const brushNames = ['paint', 'get'];
      let savedDescriptor;
      let registeredAddons;
      beforeAll(() => {
        savedDescriptor = Object.getOwnPropertyDescriptor(p5.prototype, 'testBrush');
        registeredAddons = p5._registeredAddons;
        p5.registerAddon(brushTestAddon);
      });
      afterAll(() => {
        if (savedDescriptor) {
          Object.defineProperty(p5.prototype, 'testBrush', savedDescriptor);
        } else {
          delete p5.prototype.testBrush;
        }
        registeredAddons.delete(brushTestAddon);
      });
      beforeEach(() => {
        mockUserError.mockClear();
        // The first build in a page permanently installs builtin accessors.
        myp5.createCanvas(50, 50, myp5.WEBGL);
        myp5.baseFilterShader().modify(() => {}, { myp5 });
      });

      const descriptorsOf = () =>
        [window, p5.prototype, p5.Graphics.prototype].map(target =>
          Object.getOwnPropertyDescriptors(target)
        );
      const assertSameDescriptors = (before, after) => {
        for (let i = 0; i < before.length; i++) {
          const names = new Set([...Object.keys(before[i]), ...Object.keys(after[i])]);
          for (const name of names) {
            const a = before[i][name];
            const b = after[i][name];
            assert.isTrue(
              !!a && !!b &&
                ['value', 'get', 'set', 'writable', 'enumerable', 'configurable']
                  .every(key => Object.is(a[key], b[key])),
              `${name} changed on target ${i}`
            );
          }
        }
      };
      const shared = { hook: 'getFinalColor', globalInstance() { return this.testBrush([0, 0, 1]); } };
      const render = (callback, scope = {}, options = shared) => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(callback, { myp5, ...scope }, options);
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        return [...myp5.get(25, 25)].slice(0, 3);
      };
      const buildError = (callback, scope = {}, options = shared) => {
        try {
          myp5.createCanvas(50, 50, myp5.WEBGL);
          myp5.baseMaterialShader().modify(callback, { myp5, ...scope }, options);
        } catch (e) {
          return e;
        }
        return null;
      };
      const assertRGB = (actual, expected) => {
        for (let i = 0; i < 3; i++) {
          assert.approximately(actual[i], expected[i], 5);
        }
      };

      test('options.globalInstance makes a shared instance usable like p5 functions', () => {
        const color = render(() => {
          myp5.paint([1, 0, 0], 0.5);
          myp5.getFinalColor.set([myp5.get(), 1]);
        });
        assertRGB(color, [128, 0, 128]);
      });

      test('the shared instance is carried through loops and stays independent of factory helpers', () => {
        const color = render(() => {
          const own = myp5.testBrush([0, 0, 0]);
          for (let i = 0; i < 3; i++) {
            myp5.paint([1, 1, 0], 0.5);
          }
          own.paint([0, 0, 1], 0.5);
          myp5.getFinalColor.set([myp5.get().x, own.get().z, myp5.get().z, 1]);
        }, {}, { ...shared, globalInstance() { return this.testBrush([0, 0, 0]); } });
        assertRGB(color, [223, 128, 0]);
      });

      test('installed methods replace existing properties only during the build', () => {
        const originalGet = p5.prototype.get;
        const before = descriptorsOf();
        const during = {};
        render(() => {
          probe();
          myp5.getFinalColor.set([myp5.get(), 1]);
        }, {
          probe: () => {
            during.window = brushNames.every(name => typeof window[name] === 'function');
            during.fn = p5.prototype.get !== originalGet;
            during.graphics = p5.Graphics.prototype.paint === p5.prototype.paint;
          }
        });
        assert.deepEqual(during, { window: true, fn: true, graphics: true });
        assert.strictEqual(p5.prototype.get, originalGet);
        assertSameDescriptors(before, descriptorsOf());
      });

      test('installed methods are restored after a failed build and the error is kept', () => {
        const thrown = { reason: 'build failed' };
        const before = descriptorsOf();
        const error = buildError(() => {
          myp5.paint([1, 0, 0], 0.5);
          fail();
        }, { fail: () => { throw thrown; } });
        assert.strictEqual(error, thrown);
        assertSameDescriptors(before, descriptorsOf());
      });

      test('a helper can install its methods itself inside a hook', () => {
        const before = descriptorsOf();
        const color = render(() => {
          myp5.getPixelInputs(inputs => {
            myp5.testBrush([0, 0, 1])._installGlobal();
            myp5.paint([1, 0, 0], 0.5);
            inputs.color = [myp5.get(), 1];
            return inputs;
          });
        }, {}, {});
        assertRGB(color, [128, 0, 128]);
        assertSameDescriptors(before, descriptorsOf());
      });

      test('a property that cannot be replaced safely is rejected before it is written', () => {
        // Can't be deleted, so it stays on this page.
        const getter = () => 'locked';
        Object.defineProperty(p5.prototype, 'tmpBrushLocked', {
          get: getter, enumerable: false, configurable: false
        });
        const lockedState = p5.registerStrandsState('lockedBrush', {
          init: () => ({ config: {}, state: { scoped: {}, global: { v: p5.strandsNode(0) } } }),
          update: {},
          read: { tmpBrushLocked: state => state.global.v }
        });
        const before = descriptorsOf();
        const error = buildError(() => {
          myp5.getFinalColor.set(myp5.vec4(1));
        }, {}, { hook: 'getFinalColor', globalInstance: () => lockedState.call(myp5) });
        assert.instanceOf(error, TypeError);
        assert.include(error.message, 'tmpBrushLocked');
        assert.strictEqual(Object.getOwnPropertyDescriptor(p5.prototype, 'tmpBrushLocked').get, getter);
        assertSameDescriptors(before, descriptorsOf());
      });

      test('invalid shared-instance options are rejected', () => {
        const assertTypeError = (error, message) => {
          assert.instanceOf(error, Error);
          assert.strictEqual(error.message, `[p5.strands type error]: ${message}`);
        };
        const needsHelper =
          'options.globalInstance must be a function that returns a helper made by a registerStrandsState() factory.';
        assertTypeError(
          buildError(() => {}, {}, { globalInstance: shared.globalInstance }),
          'options.globalInstance needs options.hook, the hook its shared instance is created in.'
        );
        assertTypeError(buildError(() => {}, {}, { hook: 'getFinalColor', globalInstance: {} }), needsHelper);
        assertTypeError(
          buildError(() => {}, {}, { hook: 'getFinalColor', globalInstance: () => ({}) }),
          needsHelper
        );
        let reserved = null;
        try {
          p5.registerStrandsState('reservedName', {
            init() {}, update: { _installGlobal() {} }, read: {}
          });
        } catch (e) {
          reserved = e;
        }
        assertTypeError(
          reserved,
          'registerStrandsState reserves "_installGlobal" for every helper, so it cannot be a method name.'
        );
      });

      test('methods cannot be installed inside an if or a loop', () => {
        const message =
          "testBrush helper's methods must be installed before an if/else or for loop, not inside one.";
        for (const callback of [
          () => {
            myp5.getPixelInputs(inputs => {
              const brush = myp5.testBrush([0, 0, 1]);
              if (inputs.texCoord.x > 0.5) {
                brush._installGlobal();
              }
              return inputs;
            });
          },
          () => {
            myp5.getPixelInputs(inputs => {
              const brush = myp5.testBrush([0, 0, 1]);
              for (let i = 0; i < 2; i++) {
                brush._installGlobal();
              }
              return inputs;
            });
          }
        ]) {
          const error = buildError(callback, {}, {});
          assert.strictEqual(error?.message, `[p5.strands scope error]: ${message}`);
        }
      });
    });

    suite('if statement conditionals', () => {
      test('handle simple if statement with true condition', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const condition = myp5.uniformFloat(() => 1.0); // true condition
            myp5.getPixelInputs(inputs => {
              let color = myp5.float(0.5); // initial gray
              if (condition > 0.5) {
                color = myp5.float(1.0); // set to white in if branch
              }
              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        // Check that the center pixel is white (condition was true)
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 255, 5); // Red channel should be 255 (white)
        assert.approximately(pixelColor[1], 255, 5); // Green channel should be 255
        assert.approximately(pixelColor[2], 255, 5); // Blue channel should be 255
      });
      test('handle simple if statement with condition that is not a swizzle', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const x = myp5.uniformFloat(() => 1.0); // true condition
            myp5.getPixelInputs(inputs => {
              let color = myp5.float(0.5); // initial gray
              if (x > 0.5) {
                color = myp5.float(1.0); // set to white in if branch
              }
              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        // Check that the center pixel is white (condition was true)
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 255, 5); // Red channel should be 255 (white)
        assert.approximately(pixelColor[1], 255, 5); // Green channel should be 255
        assert.approximately(pixelColor[2], 255, 5); // Blue channel should be 255
      });
      test('handle simple if statement with simpler assignment', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const condition = myp5.uniformFloat(() => 1.0); // true condition
            myp5.getPixelInputs(inputs => {
              let color = 1; // initial gray
              if (condition > 0.5) {
                color = 1; // set to white in if branch
              }
              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        // Check that the center pixel is white (condition was true)
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 255, 5); // Red channel should be 255 (white)
        assert.approximately(pixelColor[1], 255, 5); // Green channel should be 255
        assert.approximately(pixelColor[2], 255, 5); // Blue channel should be 255
      });
      test('handle simple if statement with false condition', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const condition = myp5.uniformFloat(() => 0.0); // false condition
            myp5.getPixelInputs(inputs => {
              let color = myp5.float(0.5); // initial gray
              if (condition > 0.5) {
                color = myp5.float(1.0); // set to white in if branch
              }
              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        // Check that the center pixel is gray (condition was false, original value kept)
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 127, 5); // Red channel should be ~127 (gray)
        assert.approximately(pixelColor[1], 127, 5); // Green channel should be ~127
        assert.approximately(pixelColor[2], 127, 5); // Blue channel should be ~127
      });
      test('handle if-else statement', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const condition = myp5.uniformFloat(() => 0.0); // false condition
            myp5.getPixelInputs(inputs => {
              let color = myp5.float(0.5); // initial gray
              if (condition > 0.5) {
                color = myp5.float(1.0); // white for true
              } else {
                color = myp5.float(0.0); // black for false
              }
              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        // Check that the center pixel is black (else branch executed)
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 0, 5); // Red channel should be ~0 (black)
        assert.approximately(pixelColor[1], 0, 5); // Green channel should be ~0
        assert.approximately(pixelColor[2], 0, 5); // Blue channel should be ~0
      });
      test('handle multiple variable assignments in if statement', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const condition = myp5.uniformFloat(() => 1.0); // true condition
            myp5.getPixelInputs(inputs => {
              let red = myp5.float(0.0);
              let green = myp5.float(0.0);
              let blue = myp5.float(0.0);
              if (condition > 0.5) {
                red = myp5.float(1.0);
                green = myp5.float(0.5);
                blue = myp5.float(0.0);
              }
              inputs.color = [red, green, blue, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        // Check that the center pixel has the expected color (red=1.0, green=0.5, blue=0.0)
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 255, 5); // Red channel should be 255
        assert.approximately(pixelColor[1], 127, 5); // Green channel should be ~127
        assert.approximately(pixelColor[2], 0, 5); // Blue channel should be ~0
      });
      test('handle modifications after if statement', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const condition = myp5.uniformFloat(() => 1.0); // true condition
            myp5.getPixelInputs(inputs => {
              let color = myp5.float(0.0); // start with black
              if (condition > 0.5) {
                color = myp5.float(1.0); // set to white in if branch
              } else {
                color = myp5.float(0.5); // set to gray in else branch
              }
              // Modify the color after the if statement
              color = color * 0.5; // Should result in 0.5 * 1.0 = 0.5 (gray)
              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        // Check that the center pixel is gray (white * 0.5 = gray)
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 127, 5); // Red channel should be ~127 (gray)
        assert.approximately(pixelColor[1], 127, 5); // Green channel should be ~127
        assert.approximately(pixelColor[2], 127, 5); // Blue channel should be ~127
      });
      test('handle modifications after if statement in both branches', () => {
        myp5.createCanvas(100, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              const uv = inputs.texCoord;
              const condition = uv.x > 0.5; // left half false, right half true
              let color = myp5.float(0.0);
              if (condition) {
                color = myp5.float(1.0); // white on right side
              } else {
                color = myp5.float(0.8); // light gray on left side
              }
              // Multiply by 0.5 after the if statement
              color = color * 0.5;
              // Right side: 1.0 * 0.5 = 0.5 (medium gray)
              // Left side: 0.8 * 0.5 = 0.4 (darker gray)
              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        // Check left side (false condition)
        const leftPixel = myp5.get(25, 25);
        assert.approximately(leftPixel[0], 102, 5); // 0.4 * 255 ≈ 102
        // Check right side (true condition)
        const rightPixel = myp5.get(75, 25);
        assert.approximately(rightPixel[0], 127, 5); // 0.5 * 255 ≈ 127
      });

      test('preserves a value saved before an if-else when only the else branch updates it', () => {
        myp5.createCanvas(100, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let color = myp5.float(0.2) + inputs.texCoord.x * 0.2;
              const saved = color;
              if (inputs.texCoord.x > 0.5) {
                // Keep color unchanged.
              } else {
                color = color + 0.3;
              }
              inputs.color = [saved, color, 0, 1];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        const leftPixel = myp5.get(25, 25);
        assert.approximately(leftPixel[0], 64, 5);
        assert.approximately(leftPixel[1], 140, 5);
        const rightPixel = myp5.get(75, 25);
        assert.approximately(rightPixel[0], 89, 5);
        assert.approximately(rightPixel[1], 89, 5);
      });
      test('handle if-else-if chains', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const value = myp5.uniformFloat(() => 0.5); // middle value
            myp5.getPixelInputs(inputs => {
              let color = myp5.float(0.0);
              if (value > 0.8) {
                color = myp5.float(1.0); // white for high values
              } else if (value > 0.3) {
                color = myp5.float(0.5); // gray for medium values
              } else {
                color = myp5.float(0.0); // black for low values
              }
              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        // Check that the center pixel is gray (medium condition was true)
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 127, 5); // Red channel should be ~127 (gray)
        assert.approximately(pixelColor[1], 127, 5); // Green channel should be ~127
        assert.approximately(pixelColor[2], 127, 5); // Blue channel should be ~127
      });
      test('handle if-else-if chains in the else branch', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const value = myp5.uniformFloat(() => 0.2); // middle value
            myp5.getPixelInputs(inputs => {
              let color = myp5.float(0.0);
              if (value > 0.8) {
                color = myp5.float(1.0); // white for high values
              } else if (value > 0.3) {
                color = myp5.float(0.5); // gray for medium values
              } else {
                color = myp5.float(0.0); // black for low values
              }
              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        // Check that the center pixel is black (else condition was true)
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 0, 5);
        assert.approximately(pixelColor[1], 0, 5);
        assert.approximately(pixelColor[2], 0, 5);
      });
      test('handle conditional assignment in if-else-if chains', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const val = myp5.uniformFloat(() => Math.PI * 8);
            myp5.getPixelInputs(inputs => {
              let shininess = 0;
              let color = 0;
              if (val > 5) {
                const elevation = myp5.sin(val);
                if (elevation > 0.4) {
                  shininess = 0;
                } else if (elevation > 0.25) {
                  shininess = 30;
                } else {
                  color = 1;
                  shininess = 100;
                }
              } else {
                shininess += 25;
              }
              inputs.shininess = shininess;
              inputs.color = [color, color, color, 1];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        // Check that the center pixel is 255 (hit nested else statement)
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 255, 5);
        assert.approximately(pixelColor[1], 255, 5);
        assert.approximately(pixelColor[2], 255, 5);
      });
      test('handle nested if statements', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const outerCondition = myp5.uniformFloat(() => 1.0); // true
            const innerCondition = myp5.uniformFloat(() => 1.0); // true
            myp5.getPixelInputs(inputs => {
              let color = myp5.float(0.0);
              if (outerCondition > 0.5) {
                if (innerCondition > 0.5) {
                  color = myp5.float(1.0); // white for both conditions true
                } else {
                  color = myp5.float(0.5); // gray for outer true, inner false
                }
              } else {
                color = myp5.float(0.0); // black for outer false
              }
              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        // Check that the center pixel is white (both conditions were true)
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 255, 5); // Red channel should be 255 (white)
        assert.approximately(pixelColor[1], 255, 5); // Green channel should be 255
        assert.approximately(pixelColor[2], 255, 5); // Blue channel should be 255
      });
      test('handle if statement with || (OR) operator', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let c = [1, 1, 1, 1];
              if (
                myp5.abs(inputs.texCoord.x - 0.5) > 0.2 ||
                myp5.abs(inputs.texCoord.y - 0.5) > 0.2
              ) {
                c = [1, 0, 0, 1];
              }
              inputs.color = c;
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        const centerPixel = myp5.get(25, 25);
        assert.approximately(centerPixel[0], 255, 5);
        assert.approximately(centerPixel[1], 255, 5);
        assert.approximately(centerPixel[2], 255, 5);
        const leftEdgePixel = myp5.get(5, 25);
        assert.approximately(leftEdgePixel[0], 255, 5);
        assert.approximately(leftEdgePixel[1], 0, 5);
        assert.approximately(leftEdgePixel[2], 0, 5);
        const topEdgePixel = myp5.get(25, 5);
        assert.approximately(topEdgePixel[0], 255, 5);
        assert.approximately(topEdgePixel[1], 0, 5);
        assert.approximately(topEdgePixel[2], 0, 5);
      });
      test('handle if statement with && (AND) operator', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let color = myp5.float(0.0);
              if (inputs.texCoord.x > 0.5 && inputs.texCoord.y > 0.5) {
                color = myp5.float(1.0);
              }
              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        const bottomRightPixel = myp5.get(45, 45);
        assert.approximately(bottomRightPixel[0], 255, 5);
        assert.approximately(bottomRightPixel[1], 255, 5);
        assert.approximately(bottomRightPixel[2], 255, 5);
        const topLeftPixel = myp5.get(5, 5);
        assert.approximately(topLeftPixel[0], 0, 5);
        assert.approximately(topLeftPixel[1], 0, 5);
        assert.approximately(topLeftPixel[2], 0, 5);
        const topRightPixel = myp5.get(45, 5);
        assert.approximately(topRightPixel[0], 0, 5);
        assert.approximately(topRightPixel[1], 0, 5);
        assert.approximately(topRightPixel[2], 0, 5);
        const bottomLeftPixel = myp5.get(5, 45);
        assert.approximately(bottomLeftPixel[0], 0, 5);
        assert.approximately(bottomLeftPixel[1], 0, 5);
        assert.approximately(bottomLeftPixel[2], 0, 5);
      });
      test('handle struct property assignment in if-else branches', () => {
        myp5.createCanvas(100, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              if (inputs.texCoord.x > 0.5) {
                inputs.color = [1, 0, 0, 1];
              } else {
                inputs.color = [0, 0, 1, 1];
              }
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const leftPixel = myp5.get(25, 25);
        assert.approximately(leftPixel[0], 0, 5);
        assert.approximately(leftPixel[1], 0, 5);
        assert.approximately(leftPixel[2], 255, 5);

        const rightPixel = myp5.get(75, 25);
        assert.approximately(rightPixel[0], 255, 5);
        assert.approximately(rightPixel[1], 0, 5);
        assert.approximately(rightPixel[2], 0, 5);
      });

      // Keep one direct API test for completeness
      test('handle direct StrandsIf API usage', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const conditionValue = myp5.uniformFloat(() => 1.0); // true condition
            myp5.getPixelInputs(inputs => {
              let color = myp5.float(0.5); // initial gray
              const assignments = myp5
                .strandsIf(conditionValue.greaterThan(0), () => {
                  let tmp = color.copy();
                  tmp = myp5.float(1.0); // set to white in if branch
                  return { color: tmp };
                })
                .Else(() => {
                  return { color: color }; // keep original in else branch
                });
              color = assignments.color;
              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        // Check that the center pixel is white (condition was true)
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 255, 5); // Red channel should be 255 (white)
        assert.approximately(pixelColor[1], 255, 5); // Green channel should be 255
        assert.approximately(pixelColor[2], 255, 5); // Blue channel should be 255
      });
      test('handle direct StrandsIf ElseIf API usage', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const value = myp5.uniformFloat(() => 0.5); // middle value
            myp5.getPixelInputs(inputs => {
              let color = myp5.float(0.0); // initial black
              const assignments = myp5
                .strandsIf(value.greaterThan(0.8), () => {
                  let tmp = color.copy();
                  tmp = myp5.float(1.0); // white for high values
                  return { color: tmp };
                })
                .ElseIf(value.greaterThan(0.3), () => {
                  let tmp = color.copy();
                  tmp = myp5.float(0.5); // gray for medium values
                  return { color: tmp };
                })
                .Else(() => {
                  let tmp = color.copy();
                  tmp = myp5.float(0.0); // black for low values
                  return { color: tmp };
                });
              color = assignments.color;
              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        // Check that the center pixel is gray (medium condition was true)
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 127, 5); // Red channel should be ~127 (gray)
        assert.approximately(pixelColor[1], 127, 5); // Green channel should be ~127
        assert.approximately(pixelColor[2], 127, 5); // Blue channel should be ~127
      });

      test('handle comma-separated expressions with assignments', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const condition = myp5.uniformFloat(() => 1.0); // true condition
            myp5.getPixelInputs(inputs => {
              let red = myp5.float(0.0);
              let green = myp5.float(0.0);
              let blue = myp5.float(0.0);

              if (condition > 0.5) {
                // Use comma-separated expressions with assignments
                ((red = myp5.float(1.0)),
                  (green = myp5.float(0.5)),
                  (blue = myp5.float(0.2)));
              } else {
                ((red = myp5.float(0.0)),
                  (green = myp5.float(0.0)),
                  (blue = myp5.float(0.0)));
              }

              inputs.color = [red, green, blue, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // Check that the center pixel has the expected color (condition was true)
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 255, 5);
        assert.approximately(pixelColor[1], 127, 5);
        assert.approximately(pixelColor[2], 51, 5);
      });

      test('handle early return in if-else branches', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseFilterShader().modify(
          () => {
            myp5.getColor((inputs, canvasContent) => {
              let value = 1;
              if (value > 0.5) {
                return [1, 0, 0, 1];
              } else {
                return [0, 1, 0, 1];
              }
            });
          },
          { myp5 }
        );

        myp5.background(255, 255, 255);
        myp5.filter(testShader);

        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 255, 5);
        assert.approximately(pixelColor[1], 0, 5);
        assert.approximately(pixelColor[2], 0, 5);
      });

      test('handle early return in if with content afterwards', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseFilterShader().modify(
          () => {
            myp5.getColor((inputs, canvasContent) => {
              let value = 1;
              if (value > 0.5) {
                return [1, 0, 0, 1];
              }

              let otherValue = 0.2;
              otherValue *= 2;
              return [otherValue, 0, 0, 1];
            });
          },
          { myp5 }
        );

        myp5.background(255, 255, 255);
        myp5.filter(testShader);

        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 255, 5);
        assert.approximately(pixelColor[1], 0, 5);
        assert.approximately(pixelColor[2], 0, 5);
      });

      test('handle false early return in if with content afterwards', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseFilterShader().modify(
          () => {
            myp5.getColor((inputs, canvasContent) => {
              let value = 1;
              if (value < 0.5) {
                return [1, 0, 0, 1];
              }

              let otherValue = 0.2;
              otherValue *= 2;
              return [otherValue, 0, 0, 1];
            });
          },
          { myp5 }
        );

        myp5.background(255, 255, 255);
        myp5.filter(testShader);

        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 0.4 * 255, 5);
        assert.approximately(pixelColor[1], 0, 5);
        assert.approximately(pixelColor[2], 0, 5);
      });

      test('using boolean intermediate variables', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseFilterShader().modify(
          () => {
            // The constant comparisons below are the subject of this test: they
            // exercise how p5.strands transpiles boolean intermediate variables.
            /* oxlint-disable no-constant-binary-expression */
            myp5.getColor((inputs, canvasContent) => {
              let value = 1;
              let condition = 1 > 2;

              if (value < 0.5) {
                condition = 0.5 < 2;
              }

              if (condition) {
                return [1, 0, 0, 1];
              }

              return [0.4, 0, 0, 1];
            });
            /* oxlint-enable no-constant-binary-expression */
          },
          { myp5 }
        );

        myp5.background(255, 255, 255);
        myp5.filter(testShader);

        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 0.4 * 255, 5);
        assert.approximately(pixelColor[1], 0, 5);
        assert.approximately(pixelColor[2], 0, 5);
      });

      test('using boolean intermediate variables in functions', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseFilterShader().modify(
          () => {
            // The constant comparisons below are the subject of this test: they
            // exercise how p5.strands transpiles boolean intermediate variables.
            /* oxlint-disable no-constant-binary-expression */
            const conditionMet = () => {
              let condition = 1 > 2;
              let value = 1;
              if (value < 0.5) {
                condition = 0.5 < 2;
              }
              return !condition;
            };
            /* oxlint-enable no-constant-binary-expression */
            myp5.getColor((inputs, canvasContent) => {
              if (conditionMet()) {
                return [1, 0, 0, 1];
              }

              return [0.4, 0, 0, 1];
            });
          },
          { myp5 }
        );

        myp5.background(255, 255, 255);
        myp5.filter(testShader);

        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 255, 5);
        assert.approximately(pixelColor[1], 0, 5);
        assert.approximately(pixelColor[2], 0, 5);
      });

      test('using boolean intermediate variables in functions with early returns', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseFilterShader().modify(
          () => {
            const conditionMet = () => {
              let value = 1;
              if (value < 0.5) {
                return true;
              }
              return false;
            };
            myp5.getColor((inputs, canvasContent) => {
              if (conditionMet()) {
                return [1, 0, 0, 1];
              }

              return [0.4, 0, 0, 1];
            });
          },
          { myp5 }
        );
        console.log(testShader.fragSrc());

        myp5.background(255, 255, 255);
        myp5.filter(testShader);

        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 102, 5);
        assert.approximately(pixelColor[1], 0, 5);
        assert.approximately(pixelColor[2], 0, 5);
      });
    });

    suite('ternary expressions', () => {
      test('ternary changes color based on left/right side of canvas', () => {
        myp5.createCanvas(50, 25, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              inputs.color =
                inputs.texCoord.x > 0.5 ? [1, 0, 0, 1] : [0, 0, 1, 1];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const leftPixel = myp5.get(12, 12);
        assert.approximately(leftPixel[0], 0, 5);
        assert.approximately(leftPixel[1], 0, 5);
        assert.approximately(leftPixel[2], 255, 5);

        const rightPixel = myp5.get(37, 12);
        assert.approximately(rightPixel[0], 255, 5);
        assert.approximately(rightPixel[1], 0, 5);
        assert.approximately(rightPixel[2], 0, 5);
      });

      test('ternary with scalar values', () => {
        myp5.createCanvas(50, 25, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              const brightness = inputs.texCoord.x > 0.5 ? 1.0 : 0.0;
              inputs.color = [brightness, brightness, brightness, 1];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const leftPixel = myp5.get(12, 12);
        assert.approximately(leftPixel[0], 0, 5);
        assert.approximately(leftPixel[1], 0, 5);
        assert.approximately(leftPixel[2], 0, 5);

        const rightPixel = myp5.get(37, 12);
        assert.approximately(rightPixel[0], 255, 5);
        assert.approximately(rightPixel[1], 255, 5);
        assert.approximately(rightPixel[2], 255, 5);
      });
    });

    suite('for loop statements', () => {
      test('handle simple for loop with known iteration count', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let color = myp5.float(0.0);

              for (let i = 0; i < 3; i++) {
                color = color + 0.1;
              }

              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // Should loop 3 times: 0.0 + 0.1 + 0.1 + 0.1 = 0.3
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 77, 5); // 0.3 * 255 ≈ 77
        assert.approximately(pixelColor[1], 77, 5);
        assert.approximately(pixelColor[2], 77, 5);
      });

      test('handle swizzle assignments in loops', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let color = [0, 0, 0, 1];

              for (let i = 0; i < 3; i++) {
                color.rgb += 0.1;
              }

              inputs.color = color;
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // Should loop 3 times: 0.0 + 0.1 + 0.1 + 0.1 = 0.3
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 77, 5); // 0.3 * 255 ≈ 77
        assert.approximately(pixelColor[1], 77, 5);
        assert.approximately(pixelColor[2], 77, 5);
      });

      test('handle swizzle assignments on hook color in loops', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              inputs.color = [0, 0, 0, 1];

              for (let i = 0; i < 3; i++) {
                inputs.color.rgb += 0.1;
              }

              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 77, 5);
        assert.approximately(pixelColor[1], 77, 5);
        assert.approximately(pixelColor[2], 77, 5);
      });

      test('handle for loop with variable as loop bound', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const maxIterations = myp5.uniformInt(() => 2);

            myp5.getPixelInputs(inputs => {
              let result = myp5.float(0.0);

              for (let i = 0; i < maxIterations; i++) {
                result = result + 0.25;
              }

              inputs.color = [result, result, result, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // Should loop 2 times: 0.0 + 0.25 + 0.25 = 0.5
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 127, 5); // 0.5 * 255 ≈ 127
        assert.approximately(pixelColor[1], 127, 5);
        assert.approximately(pixelColor[2], 127, 5);
      });

      test('handle for loop modifying multiple variables', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let red = myp5.float(0.0);
              let green = myp5.float(0.0);

              for (let i = 0; i < 4; i++) {
                red = red + 0.125; // 4 * 0.125 = 0.5
                green = green + 0.25; // 4 * 0.25 = 1.0
              }

              inputs.color = [red, green, 0.0, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 127, 5); // 0.5 * 255 ≈ 127
        assert.approximately(pixelColor[1], 255, 5); // 1.0 * 255 = 255
        assert.approximately(pixelColor[2], 0, 5); // 0.0 * 255 = 0
      });

      test('handle for loop modifying multiple variables after minification', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let red = myp5.float(0.0);
              let green = myp5.float(0.0);

              for (let i = 0; i < 4; i++) {
                // Note the comma!
                ((red =
                  red +
                  0.125), // 4 * 0.125 = 0.5
                  (green = green + 0.25)); // 4 * 0.25 = 1.0
              }

              inputs.color = [red, green, 0.0, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 127, 5); // 0.5 * 255 ≈ 127
        assert.approximately(pixelColor[1], 255, 5); // 1.0 * 255 = 255
        assert.approximately(pixelColor[2], 0, 5); // 0.0 * 255 = 0
      });

      test('handle for loop with conditional inside', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let sum = myp5.float(0.0);

              for (let i = 0; i < 5; i++) {
                if (i % 2 === 0) {
                  sum = sum + 0.1; // Add on even iterations: 0, 2, 4
                }
              }

              inputs.color = [sum, sum, sum, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // Should add 0.1 three times (iterations 0, 2, 4): 3 * 0.1 = 0.3
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 77, 5); // 0.3 * 255 ≈ 77
        assert.approximately(pixelColor[1], 77, 5);
        assert.approximately(pixelColor[2], 77, 5);
      });

      test('handle nested for loops', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let total = myp5.float(0.0);

              for (let i = 0; i < 2; i++) {
                for (let j = 0; j < 3; j++) {
                  total = total + 0.05; // 2 * 3 = 6 iterations
                }
              }

              inputs.color = [total, total, total, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // Should run 6 times: 6 * 0.05 = 0.3
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 77, 5); // 0.3 * 255 ≈ 77
        assert.approximately(pixelColor[1], 77, 5);
        assert.approximately(pixelColor[2], 77, 5);
      });

      test('handle complex nested for loops with multiple phi assignments', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let outerSum = myp5.float(0.0);
              let globalCounter = myp5.float(0.0);

              // Outer for loop modifying multiple variables
              for (let i = 0; i < 2; i++) {
                let innerSum = myp5.float(0.0);
                let localCounter = myp5.float(0.0);

                // Inner for loop also modifying multiple variables
                for (let j = 0; j < 2; j++) {
                  innerSum = innerSum + 0.1;
                  localCounter = localCounter + 1.0;
                  globalCounter = globalCounter + 0.5; // This modifies outer scope
                }

                // Complex state modification between loops involving all variables
                innerSum = innerSum * localCounter; // 0.2 * 2.0 = 0.4
                outerSum = outerSum + innerSum; // Add to outer sum
                globalCounter = globalCounter * 0.5; // Modify global again
              }

              // Final result should be: 2 iterations * 0.4 = 0.8 for outerSum
              // globalCounter: ((0 + 2*0.5)*0.5 + 2*0.5)*0.5 = ((1)*0.5 + 1)*0.5 = 1.5*0.5 = 0.75
              inputs.color = [outerSum, globalCounter, 0.0, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 204, 5); // 0.8 * 255 ≈ 204
        assert.approximately(pixelColor[1], 191, 5); // 0.75 * 255 ≈ 191
        assert.approximately(pixelColor[2], 0, 5);
      });

      test('handle nested for loops with state modification between loops', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let total = myp5.float(0.0);

              // Outer for loop
              for (let i = 0; i < 2; i++) {
                let innerSum = myp5.float(0.0);

                // Inner for loop
                for (let j = 0; j < 3; j++) {
                  innerSum = innerSum + 0.1; // 3 * 0.1 = 0.3 per outer iteration
                }

                // State modification between inner and outer loop
                innerSum = innerSum * 0.5; // Multiply by 0.5: 0.3 * 0.5 = 0.15
                total = total + innerSum; // Add to total: 2 * 0.15 = 0.3
              }

              inputs.color = [total, total, total, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // Should be: 2 iterations * (3 * 0.1 * 0.5) = 2 * 0.15 = 0.3
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 77, 5); // 0.3 * 255 ≈ 77
        assert.approximately(pixelColor[1], 77, 5);
        assert.approximately(pixelColor[2], 77, 5);
      });

      test('handle for loop using loop variable in calculations', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let sum = myp5.float(0.0);

              for (let i = 1; i <= 3; i++) {
                sum = sum + i * 0.1; // 1*0.1 + 2*0.1 + 3*0.1 = 0.6
              }

              inputs.color = [sum, sum, sum, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // Should be: 0.1 + 0.2 + 0.3 = 0.6
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 153, 5); // 0.6 * 255 ≈ 153
        assert.approximately(pixelColor[1], 153, 5);
        assert.approximately(pixelColor[2], 153, 5);
      });

      // Keep one direct API test for completeness
      test('handle direct StrandsFor API usage', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let accumulator = myp5.float(0.0);

              const loopResult = myp5.strandsFor(
                () => 0,
                loopVar => loopVar < 4,
                loopVar => loopVar + 1,
                (loopVar, vars) => {
                  let newValue = vars.accumulator.copy();
                  newValue = newValue + 0.125;
                  return { accumulator: newValue };
                },
                { accumulator: accumulator.copy() }
              );

              accumulator = loopResult.accumulator;
              inputs.color = [accumulator, accumulator, accumulator, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // Should loop 4 times: 4 * 0.125 = 0.5
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 127, 5); // 0.5 * 255 ≈ 127
        assert.approximately(pixelColor[1], 127, 5);
        assert.approximately(pixelColor[2], 127, 5);
      });

      test('handle for loop with break statement', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let color = 0;
              let maxIterations = 5;

              for (let i = 0; i < 100; i++) {
                if (i >= maxIterations) {
                  break;
                }
                color = color + 0.1;
              }

              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // Should break after 5 iterations: 5 * 0.1 = 0.5
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 127, 5); // 0.5 * 255 ≈ 127
      });

      test('keep a value updated before break in a for loop', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let c = 0;
              for (let i = 0; i < 4; i++) {
                c += 0.25;
                if (i >= 1) break;
              }
              inputs.color = [c, 0, 0, 1];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 127, 5);
      });

      test('keep a value assigned in the branch that breaks', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let c = 0;
              for (let i = 0; i < 4; i++) {
                if (i >= 1) {
                  c = 0.5;
                  break;
                }
              }
              inputs.color = [c, 0, 0, 1];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 127, 5);
      });

      test('keep each loop value as it was at the break', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let a = 0;
              let b = 0;
              for (let i = 0; i < 4; i++) {
                b += 0.25;
                if (i >= 2) break;
                a += 0.25;
              }
              inputs.color = [a, b, 0, 1];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 127, 5);
        assert.approximately(pixelColor[1], 191, 5);
      });

      test('keep a value when an outer loop breaks after an inner loop', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let c = 0;
              for (let j = 0; j < 4; j++) {
                for (let i = 0; i < 2; i++) {
                  c += 0.125;
                }
                if (j >= 1) break;
              }
              inputs.color = [c, 0, 0, 1];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 127, 5);
      });

      test('keep an outer value updated in the branch where an inner loop breaks', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let c = 0;
              let d = 0;
              for (let j = 0; j < 2; j++) {
                for (let i = 0; i < 4; i++) {
                  c += 0.125;
                  if (i >= 1) {
                    d += 0.375;
                    break;
                  }
                }
              }
              inputs.color = [c, d, 0, 1];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 127, 5);
        assert.approximately(pixelColor[1], 191, 5);
      });

      test('handle statements after for loop before return', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let avg = myp5.vec3(0.0);
              let total = 0.0;

              // Simulate blur-like accumulation in for loop
              for (let i = 0; i < 3; i++) {
                const sample = myp5.vec3(0.2, 0.1, 0.3);
                const weight = 1.0;
                avg += weight * sample;
                total += weight;
              }

              const blended = avg / total;

              inputs.color = [blended.x, blended.y, blended.z, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // Expected result: (3 * [0.2, 0.1, 0.3]) / 3 = [0.2, 0.1, 0.3]
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 51, 5); // 0.2 * 255 ≈ 51
        assert.approximately(pixelColor[1], 25, 5); // 0.1 * 255 ≈ 25
        assert.approximately(pixelColor[2], 77, 5); // 0.3 * 255 ≈ 77
      });

      test('handle nested loops with accumulator modified in inner loop', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseFilterShader().modify(
          () => {
            myp5.getColor((inputs, canvasContent) => {
              let aliveNeighbours = 0;

              for (let xOff = -1; xOff <= 1; xOff++) {
                for (let yOff = -1; yOff <= 1; yOff++) {
                  if (xOff !== 0 || yOff !== 0) {
                    aliveNeighbours += 0.1;
                  }
                }
              }

              // 8 neighbors (all except center): 8 * 0.1 = 0.8
              return [aliveNeighbours, aliveNeighbours, aliveNeighbours, 1];
            });
          },
          { myp5 }
        );

        myp5.background(255, 0, 0); // Red background
        myp5.filter(testShader);

        // Should be: 8 * 0.1 = 0.8
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 204, 5); // 0.8 * 255 ≈ 204
        assert.approximately(pixelColor[1], 204, 5);
        assert.approximately(pixelColor[2], 204, 5);
      });

      // Each iteration reads the values it started with.
      suite('values carried between iterations', () => {
        const renderRG = callback => {
          myp5.createCanvas(50, 50, myp5.WEBGL);
          const testShader = myp5.baseMaterialShader().modify(callback, { myp5 });
          myp5.noStroke();
          myp5.shader(testShader);
          myp5.plane(myp5.width, myp5.height);
          return myp5.get(25, 25).slice(0, 2);
        };
        const assertRG = (actual, expected) => {
          assert.approximately(actual[0], expected[0], 5);
          assert.approximately(actual[1], expected[1], 5);
        };

        test('swap two values', () => {
          const rg = renderRG(() => {
            myp5.getPixelInputs(inputs => {
              let a = 0.25;
              let b = 0.75;
              for (let i = 0; i < 1; i++) {
                const t = a;
                a = b;
                b = t;
              }
              inputs.color = [a, b, 0, 1];
              return inputs;
            });
          });
          // a = 0.75, b = 0.25
          assertRG(rg, [191, 64]);
        });

        test('compute a recurrence from the previous values', () => {
          const rg = renderRG(() => {
            myp5.getPixelInputs(inputs => {
              let a = 0;
              let b = 0.0625;
              for (let i = 0; i < 5; i++) {
                const t = a + b;
                a = b;
                b = t;
              }
              inputs.color = [a, b, 0, 1];
              return inputs;
            });
          });
          // Fibonacci in sixteenths: a = 5/16, b = 8/16
          assertRG(rg, [80, 128]);
        });

        test('give the same result whichever order the values are assigned in', () => {
          const aFirst = renderRG(() => {
            myp5.getPixelInputs(inputs => {
              let a = 0.2;
              let b = 0.6;
              for (let i = 0; i < 2; i++) {
                const nextA = b * 0.5;
                const nextB = a + 0.25;
                a = nextA;
                b = nextB;
              }
              inputs.color = [a, b, 0, 1];
              return inputs;
            });
          });
          const bFirst = renderRG(() => {
            myp5.getPixelInputs(inputs => {
              let a = 0.2;
              let b = 0.6;
              for (let i = 0; i < 2; i++) {
                const nextB = a + 0.25;
                const nextA = b * 0.5;
                b = nextB;
                a = nextA;
              }
              inputs.color = [a, b, 0, 1];
              return inputs;
            });
          });
          // (0.2, 0.6) -> (0.3, 0.45) -> (0.225, 0.55)
          assertRG(aFirst, [57, 140]);
          assertRG(bFirst, [57, 140]);
        });

        test('keep swapped values when breaking after the swap', () => {
          const rg = renderRG(() => {
            myp5.getPixelInputs(inputs => {
              let a = 0.2;
              let b = 0.6;
              for (let i = 0; i < 10; i++) {
                const t = a;
                a = b;
                b = t;
                if (i >= 2) break;
              }
              inputs.color = [a, b, 0, 1];
              return inputs;
            });
          });
          // Three swaps: a = 0.6, b = 0.2
          assertRG(rg, [153, 51]);
        });

        test('read outer values from the start of the outer iteration around an inner loop', () => {
          const rg = renderRG(() => {
            myp5.getPixelInputs(inputs => {
              let a = 0.1;
              let b = 0.3;
              for (let i = 0; i < 2; i++) {
                for (let j = 0; j < 3; j++) {
                  const t = a;
                  a = b;
                  b = t + 0.05;
                }
                const u = a;
                a = b + 0.1;
                b = u;
              }
              inputs.color = [a, b, 0, 1];
              return inputs;
            });
          });
          // i = 0: inner gives (0.35, 0.2), then (0.3, 0.35)
          // i = 1: inner gives (0.4, 0.4), then (0.5, 0.4)
          assertRG(rg, [128, 102]);
        });

        test('take the type of a variable that is first assigned in the loop', () => {
          const rg = renderRG(() => {
            myp5.getPixelInputs(inputs => {
              let a = 0.1;
              let last;
              for (let i = 0; i < 3; i++) {
                last = a;
                a = a + 0.1;
              }
              const doubled = last * 2;
              inputs.color = [doubled, a, 0, 1];
              return inputs;
            });
          });
          // last = 0.3, a = 0.4
          assertRG(rg, [153, 102]);
        });
      });
    });

    suite('passing data between shaders', () => {
      test('does not leak shared variable metadata into later shaders', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const firstShader = myp5.baseMaterialShader().modify(
          () => {
            let worldPos = myp5.varyingVec3();
            myp5.getWorldInputs(inputs => {
              worldPos = inputs.position.xyz;
              return inputs;
            });
            myp5.getFinalColor(() => [myp5.abs(worldPos / 25), 1]);
          },
          { myp5 }
        );

        const secondShader = myp5.baseFilterShader().modify(
          () => {
            myp5.filterColor.begin();
            myp5.filterColor.set([1, 0, 0, 1]);
            myp5.filterColor.end();
          },
          { myp5 }
        );

        assert.deepEqual(firstShader.hooks.varyingVariables, ['vec3 worldPos']);
        assert.deepEqual(secondShader.hooks.varyingVariables, []);
        assert.notInclude(secondShader.vertSrc(), 'worldPos');
        assert.notInclude(secondShader.fragSrc(), 'worldPos');
      });

      test('handle passing a value from a vertex hook to a fragment hook', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        myp5.pixelDensity(1);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            let worldPos = myp5.varyingVec3();
            myp5.getWorldInputs(inputs => {
              worldPos = inputs.position.xyz;
              return inputs;
            });
            myp5.getFinalColor(c => {
              return [myp5.abs(worldPos / 25), 1];
            });
          },
          { myp5 }
        );

        myp5.background(0, 0, 255); // Make the background blue to tell it apart
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // The middle should have position 0,0 which translates to black
        const midColor = myp5.get(25, 25);
        assert.approximately(midColor[0], 0, 5);
        assert.approximately(midColor[1], 0, 5);
        assert.approximately(midColor[2], 0, 5);

        // The corner should have position 1,1 which translates to yellow
        const cornerColor = myp5.get(0, 0);
        assert.approximately(cornerColor[0], 255, 5);
        assert.approximately(cornerColor[1], 255, 5);
        assert.approximately(cornerColor[2], 0, 5);
      });

      test('handle passing a value from a vertex hook to a fragment hook with swizzle assignment', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        myp5.pixelDensity(1);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            let worldPos = myp5.varyingVec3();
            myp5.getWorldInputs(inputs => {
              worldPos.xyz = inputs.position.xyz;
              return inputs;
            });
            myp5.getFinalColor(c => {
              return [myp5.abs(worldPos / 25), 1];
            });
          },
          { myp5 }
        );

        myp5.background(0, 0, 255); // Make the background blue to tell it apart
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // The middle should have position 0,0 which translates to black
        const midColor = myp5.get(25, 25);
        assert.approximately(midColor[0], 0, 5);
        assert.approximately(midColor[1], 0, 5);
        assert.approximately(midColor[2], 0, 5);

        // The corner should have position 1,1 which translates to yellow
        const cornerColor = myp5.get(0, 0);
        assert.approximately(cornerColor[0], 255, 5);
        assert.approximately(cornerColor[1], 255, 5);
        assert.approximately(cornerColor[2], 0, 5);
      });

      test('handles inferred varying names containing two underscores', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        myp5.pixelDensity(1);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            // using implicit varying name with two underscores, which should be remapped
            let __worldPos = myp5.varyingVec3();
            myp5.getWorldInputs(inputs => {
              __worldPos = inputs.position.xyz;
              return inputs;
            });
            myp5.getFinalColor(() => {
              return [myp5.abs(__worldPos / 25), 1];
            });
          },
          { myp5 }
        );

        myp5.background(0, 0, 255);
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const midColor = myp5.get(25, 25);
        assert.approximately(midColor[0], 0, 5); // Red channel should be ~0
        assert.approximately(midColor[1], 0, 5); // Green channel should be ~0
        assert.approximately(midColor[2], 0, 5); // Blue channel should be ~0

        const cornerColor = myp5.get(0, 0);
        assert.approximately(cornerColor[0], 255, 5); // Red channel should be ~255
        assert.approximately(cornerColor[1], 255, 5); // Green channel should be ~255
        assert.approximately(cornerColor[2], 0, 5); // Blue channel should be ~0
      });

      test('handles explicit varying names containing two underscores', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        myp5.pixelDensity(1);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            // using explicit varying name with two underscores, which should be remapped
            let worldPos = myp5.varyingVec3('__worldPos');
            myp5.getWorldInputs(inputs => {
              worldPos = inputs.position.xyz;
              return inputs;
            });
            myp5.getFinalColor(() => {
              return [myp5.abs(worldPos / 25), 1];
            });
          },
          { myp5 }
        );

        myp5.background(0, 0, 255);
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const midColor = myp5.get(25, 25);
        assert.approximately(midColor[0], 0, 5); // Red channel should be ~0
        assert.approximately(midColor[1], 0, 5); // Green channel should be ~0
        assert.approximately(midColor[2], 0, 5); // Blue channel should be ~0

        const cornerColor = myp5.get(0, 0);
        assert.approximately(cornerColor[0], 255, 5); // Red channel should be ~255
        assert.approximately(cornerColor[1], 255, 5); // Green channel should be ~255
        assert.approximately(cornerColor[2], 0, 5); // Blue channel should be ~0
      });

      test('handle passing a value from a vertex hook to a fragment hook as part of hook output', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        myp5.pixelDensity(1);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            let worldPos = myp5.varyingVec3();
            myp5.getWorldInputs(inputs => {
              worldPos = inputs.position.xyz;
              inputs.position.xyz = worldPos + [25, 25, 0];
              return inputs;
            });
            myp5.getFinalColor(c => {
              return [myp5.abs(worldPos / 25), 1];
            });
          },
          { myp5 }
        );

        myp5.background(0, 0, 255); // Make the background blue to tell it apart
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // The middle (shifted +25,25) should have position 0,0 which translates to black
        const midColor = myp5.get(49, 49);
        assert.approximately(midColor[0], 0, 5);
        assert.approximately(midColor[1], 0, 5);
        assert.approximately(midColor[2], 0, 5);

        // The corner (shifted +25,25) should have position 1,1 which translates to yellow
        const cornerColor = myp5.get(25, 25);
        assert.approximately(cornerColor[0], 255, 5);
        assert.approximately(cornerColor[1], 255, 5);
        assert.approximately(cornerColor[2], 0, 5);
      });

      suite('stroke shader tangent transforms', () => {
        test('pass through getWorldInputs preserves uModelMatrix on tangents', () => {
          myp5.createCanvas(50, 50, myp5.WEBGL);
          myp5.pixelDensity(1);

          const testShader = myp5.baseStrokeShader().modify(
            () => {
              myp5.getWorldInputs(inputs => inputs);
            },
            { myp5 }
          );

          myp5.background(0);
          myp5.push();
          myp5.rotateZ(myp5.PI / 2);
          myp5.strokeShader(testShader);
          myp5.stroke(255);
          myp5.strokeWeight(12);
          myp5.line(-15, 0, 15, 0);
          myp5.pop();

          const offsetColor = myp5.get(29, 25);
          assert.approximately(offsetColor[0], 255, 5);
          assert.approximately(offsetColor[1], 255, 5);
          assert.approximately(offsetColor[2], 255, 5);
        });

        test('preserves getObjectInputs and getWorldInputs tangent edits', () => {
          myp5.createCanvas(50, 50, myp5.WEBGL);
          myp5.pixelDensity(1);

          const testShader = myp5.baseStrokeShader().modify(
            () => {
              myp5.getObjectInputs(inputs => {
                inputs.tangentIn = [
                  -inputs.tangentIn.y,
                  inputs.tangentIn.x,
                  inputs.tangentIn.z
                ];
                inputs.tangentOut = [
                  -inputs.tangentOut.y,
                  inputs.tangentOut.x,
                  inputs.tangentOut.z
                ];
                return inputs;
              });
              myp5.getWorldInputs(inputs => inputs);
            },
            { myp5 }
          );

          myp5.background(0);
          myp5.strokeShader(testShader);
          myp5.stroke(255);
          myp5.strokeWeight(12);
          myp5.line(-15, 0, 15, 0);

          const verticalOffset = myp5.get(25, 29);
          assert.approximately(verticalOffset[0], 0, 5);
          assert.approximately(verticalOffset[1], 0, 5);
          assert.approximately(verticalOffset[2], 0, 5);

          const worldOnlyShader = myp5.baseStrokeShader().modify(
            () => {
              myp5.getWorldInputs(inputs => {
                inputs.tangentIn = [
                  -inputs.tangentIn.y,
                  inputs.tangentIn.x,
                  inputs.tangentIn.z
                ];
                inputs.tangentOut = [
                  -inputs.tangentOut.y,
                  inputs.tangentOut.x,
                  inputs.tangentOut.z
                ];
                return inputs;
              });
            },
            { myp5 }
          );

          myp5.background(0);
          myp5.strokeShader(worldOnlyShader);
          myp5.line(-15, 0, 15, 0);

          const worldVerticalOffset = myp5.get(25, 29);
          assert.approximately(worldVerticalOffset[0], 0, 5);
          assert.approximately(worldVerticalOffset[1], 0, 5);
          assert.approximately(worldVerticalOffset[2], 0, 5);
        });
      });

      test('handle passing a value between fragment hooks only', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        myp5.pixelDensity(1);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            let processedNormal = myp5.sharedVec3();
            myp5.getPixelInputs(inputs => {
              processedNormal = myp5.normalize(inputs.normal);
              return inputs;
            });
            myp5.getFinalColor(c => {
              // Use the processed normal to create a color - should be [0, 0, 1] for plane facing camera
              return [myp5.abs(processedNormal), 1];
            });
          },
          { myp5 }
        );

        myp5.background(255, 0, 0); // Red background to distinguish from result
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // Normal of plane facing camera should be [0, 0, 1], so color should be [0, 0, 255]
        const centerColor = myp5.get(25, 25);
        assert.approximately(centerColor[0], 0, 5); // Red component
        assert.approximately(centerColor[1], 0, 5); // Green component
        assert.approximately(centerColor[2], 255, 5); // Blue component
      });

      test('handle passing a value between fragment hooks only while having a vertex hook', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        myp5.pixelDensity(1);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            let processedNormal = myp5.sharedVec3();
            myp5.objectInputs.begin();
            myp5.objectInputs.position += [0, 0, 0];
            myp5.objectInputs.end();

            myp5.pixelInputs.begin();
            processedNormal = myp5.normalize(myp5.pixelInputs.normal);
            myp5.pixelInputs.end();

            myp5.finalColor.begin();
            // Use the processed normal to create a color - should be [0, 0, 1] for plane facing camera
            myp5.finalColor.set([myp5.abs(processedNormal), 1]);
            myp5.finalColor.end();
          },
          { myp5 }
        );

        myp5.background(255, 0, 0); // Red background to distinguish from result
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // Normal of plane facing camera should be [0, 0, 1], so color should be [0, 0, 255]
        const centerColor = myp5.get(25, 25);
        assert.approximately(centerColor[0], 0, 5); // Red component
        assert.approximately(centerColor[1], 0, 5); // Green component
        assert.approximately(centerColor[2], 255, 5); // Blue component
      });

      test('handles inferred shared names containing two underscores', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        myp5.pixelDensity(1);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            // using implicit shared name with two underscores, which should be remapped
            let __processedNormal = myp5.sharedVec3();
            myp5.getPixelInputs(inputs => {
              __processedNormal = myp5.normalize(inputs.normal);
              return inputs;
            });
            myp5.getFinalColor(() => {
              return [myp5.abs(__processedNormal), 1];
            });
          },
          { myp5 }
        );

        myp5.background(255, 0, 0);
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const centerColor = myp5.get(25, 25);
        assert.approximately(centerColor[0], 0, 5);
        assert.approximately(centerColor[1], 0, 5);
        assert.approximately(centerColor[2], 255, 5);
      });

      test('handles explicit shared names containing two underscores', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        myp5.pixelDensity(1);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            // using explicit shared name with two underscores, which should be remapped
            let processedNormal = myp5.sharedVec3('__processedNormal');
            myp5.getPixelInputs(inputs => {
              processedNormal = myp5.normalize(inputs.normal);
              return inputs;
            });
            myp5.getFinalColor(() => {
              return [myp5.abs(processedNormal), 1];
            });
          },
          { myp5 }
        );

        myp5.background(255, 0, 0);
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const centerColor = myp5.get(25, 25);
        assert.approximately(centerColor[0], 0, 5);
        assert.approximately(centerColor[1], 0, 5);
        assert.approximately(centerColor[2], 255, 5);
      });

      test('handle passing a value from a vertex hook to a fragment hook using shared*', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        myp5.pixelDensity(1);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            let worldPos = myp5.sharedVec3();
            myp5.getWorldInputs(inputs => {
              worldPos = inputs.position.xyz;
              return inputs;
            });
            myp5.getFinalColor(c => {
              return [myp5.abs(worldPos / 25), 1];
            });
          },
          { myp5 }
        );

        myp5.background(0, 0, 255); // Make the background blue to tell it apart
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // The middle should have position 0,0 which translates to black
        const midColor = myp5.get(25, 25);
        assert.approximately(midColor[0], 0, 5);
        assert.approximately(midColor[1], 0, 5);
        assert.approximately(midColor[2], 0, 5);

        // The corner should have position 1,1 which translates to yellow
        const cornerColor = myp5.get(0, 0);
        assert.approximately(cornerColor[0], 255, 5);
        assert.approximately(cornerColor[1], 255, 5);
        assert.approximately(cornerColor[2], 0, 5);
      });
    });

    suite('reading and writing shared variables (#9412)', () => {
      const renderRGB = callback => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(callback, { myp5 });
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        return myp5.get(25, 25).slice(0, 3);
      };
      const assertRGB = (actual, expected, message) => {
        assert.approximately(actual[0], expected[0], 5, message);
        assert.approximately(actual[1], expected[1], 5, message);
        assert.approximately(actual[2], expected[2], 5, message);
      };

      suite('scalars', () => {
        test('keep values read before =, += and ++', () => {
          const rgb = renderRGB(() => {
            let v = myp5.sharedFloat();
            myp5.getPixelInputs(inputs => {
              v = 0.25;
              const a = v;
              v = 0.5;
              const b = v;
              v += 0.25;
              v++;
              inputs.color = [a, b, v - 1, 1];
              return inputs;
            });
          });
          assertRGB(rgb, [64, 128, 191]);
        });

        test('swap through a temporary', () => {
          const rgb = renderRGB(() => {
            let a = myp5.sharedFloat();
            let b = myp5.sharedFloat();
            myp5.getPixelInputs(inputs => {
              a = 0.25;
              b = 0.75;
              const t = a;
              a = b;
              b = t;
              inputs.color = [a, b, 0, 1];
              return inputs;
            });
          });
          assertRGB(rgb, [191, 64, 0]);
        });

        test('assignments evaluate to the assigned value', () => {
          const rgb = renderRGB(() => {
            let v = myp5.sharedFloat();
            myp5.getPixelInputs(inputs => {
              v = 0.25;
              const y = (v = 0.5);
              const z = (v += 0.25);
              v = 0;
              inputs.color = [y, z, v, 1];
              return inputs;
            });
          });
          assertRGB(rgb, [128, 191, 0]);
        });

        test('are read again in each for loop condition', () => {
          const rgb = renderRGB(() => {
            let v = myp5.sharedFloat();
            myp5.getPixelInputs(inputs => {
              v = 0.5;
              let count = 0;
              for (let i = 0; i < v; i += 0.25) {
                count += 0.125;
                v = v - 0.25;
              }
              inputs.color = [count, v, 0, 1];
              return inputs;
            });
          });
          assertRGB(rgb, [32, 64, 0]);
        });

        test('keep a saved value used as an if condition', () => {
          const rgb = renderRGB(() => {
            let flag = myp5.sharedBool();
            myp5.getPixelInputs(inputs => {
              flag = true;
              const wasSet = flag;
              flag = false;
              let r = 0;
              if (wasSet) {
                r = 1;
              }
              inputs.color = [r, 0, 0, 1];
              return inputs;
            });
          });
          assertRGB(rgb, [255, 0, 0]);
        });
      });

      suite('vectors', () => {
        test('share component writes with aliases', () => {
          const rgb = renderRGB(() => {
            let v = myp5.sharedVec3();
            myp5.getPixelInputs(inputs => {
              v = [0.25, 0.5, 0.75];
              const old = v;
              const alias = old;
              v.x = 0.9;
              inputs.color = [old.x, alias.x, old.z, 1];
              return inputs;
            });
          });
          assertRGB(rgb, [230, 230, 191]);
        });

        test('take component writes through an alias', () => {
          const rgb = renderRGB(() => {
            let v = myp5.sharedVec3();
            myp5.getPixelInputs(inputs => {
              v = [0.25, 0.5, 0.75];
              const alias = v;
              alias.x = 0.9;
              return inputs;
            });
            myp5.getFinalColor(color => [v, 1]);
          });
          assertRGB(rgb, [230, 128, 191]);
        });

        test('detach aliases on = and +=', () => {
          const rgb = renderRGB(() => {
            let v = myp5.sharedVec3();
            myp5.getPixelInputs(inputs => {
              v = [0.25, 0.5, 0.75];
              const old = v;
              v = [0.1, 0.1, 0.1];
              const mid = v;
              v += [0.1, 0.1, 0.1];
              inputs.color = [old.x, mid.x, v.x, 1];
              return inputs;
            });
          });
          assertRGB(rgb, [64, 26, 51]);
        });

        test('ignore writes through a detached alias', () => {
          const rgb = renderRGB(() => {
            let v = myp5.sharedVec3();
            myp5.getPixelInputs(inputs => {
              v = [0.25, 0.5, 0.75];
              const old = v;
              v = [0.1, 0.1, 0.1];
              const fresh = v;
              old.x = 0.9;
              inputs.color = [old.x, fresh.x, 0, 1];
              return inputs;
            });
            myp5.getFinalColor(color => [v.x, color.x, color.y, 1]);
          });
          assertRGB(rgb, [26, 230, 26]);
        });

        test('keep a component read before a write', () => {
          const rgb = renderRGB(() => {
            let v = myp5.sharedVec3();
            myp5.getPixelInputs(inputs => {
              v = [0.25, 0.5, 0.75];
              const x = v.x;
              v.x = 0.9;
              inputs.color = [x, v.x, 0, 1];
              return inputs;
            });
          });
          assertRGB(rgb, [64, 230, 0]);
        });

        test('copy on component writes inside if and for, like local vectors', () => {
          const cases = [
            [
              'if',
              () => {
                let v = myp5.sharedVec3();
                const one = myp5.uniformFloat(() => 1);
                myp5.getPixelInputs(inputs => {
                  v = [0.25, 0.5, 0.75];
                  const old = v;
                  if (one > 0.5) {
                    v.x = 0.9;
                  }
                  inputs.color = [old.x, v.x, 0, 1];
                  return inputs;
                });
              },
              () => {
                const one = myp5.uniformFloat(() => 1);
                myp5.getPixelInputs(inputs => {
                  let v = [0.25, 0.5, 0.75];
                  const old = v;
                  if (one > 0.5) {
                    v.x = 0.9;
                  }
                  inputs.color = [old.x, v.x, 0, 1];
                  return inputs;
                });
              },
              [64, 230, 0]
            ],
            [
              'for',
              () => {
                let v = myp5.sharedVec3();
                myp5.getPixelInputs(inputs => {
                  v = [0.25, 0.5, 0.75];
                  const old = v;
                  for (let i = 0; i < 2; i++) {
                    v.x += 0.25;
                  }
                  inputs.color = [old.x, v.x, 0, 1];
                  return inputs;
                });
              },
              () => {
                myp5.getPixelInputs(inputs => {
                  let v = [0.25, 0.5, 0.75];
                  const old = v;
                  for (let i = 0; i < 2; i++) {
                    v.x += 0.25;
                  }
                  inputs.color = [old.x, v.x, 0, 1];
                  return inputs;
                });
              },
              [64, 191, 0]
            ],
            [
              'alias made inside if',
              () => {
                let v = myp5.sharedVec3();
                const one = myp5.uniformFloat(() => 1);
                myp5.getPixelInputs(inputs => {
                  v = [0.25, 0.5, 0.75];
                  const old = v;
                  let r = 0;
                  if (one > 0.5) {
                    const inner = v;
                    v.x = 0.9;
                    r = inner.x;
                  }
                  inputs.color = [r, v.x, old.x, 1];
                  return inputs;
                });
              },
              () => {
                const one = myp5.uniformFloat(() => 1);
                myp5.getPixelInputs(inputs => {
                  let v = [0.25, 0.5, 0.75];
                  const old = v;
                  let r = 0;
                  if (one > 0.5) {
                    const inner = v;
                    v.x = 0.9;
                    r = inner.x;
                  }
                  inputs.color = [r, v.x, old.x, 1];
                  return inputs;
                });
              },
              [230, 230, 64]
            ]
          ];
          for (const [name, shared, local, expected] of cases) {
            assertRGB(renderRGB(local), expected, `local, ${name}`);
            assertRGB(renderRGB(shared), expected, `shared, ${name}`);
          }
        });

        test('copy on component writes through an alias made inside an if', () => {
          const rgb = renderRGB(() => {
            let v = myp5.sharedVec3();
            let w = myp5.sharedVec3();
            const one = myp5.uniformFloat(() => 1);
            myp5.getPixelInputs(inputs => {
              v = [0.25, 0.5, 0.75];
              w = [0.25, 0.5, 0.75];
              const oldV = v;
              const oldW = w;
              if (one > 0.5) {
                const a = v;
                a.x = 0.9;
              }
              if (one < 0.5) {
                const b = w;
                b.x = 0.9;
              }
              inputs.color = [v.x, oldV.x, w.x + oldW.x, 1];
              return inputs;
            });
          });
          assertRGB(rgb, [230, 64, 128]);
        });

        test('keep aliases through an if or for that only reads', () => {
          const cases = [
            [
              'write to v after if',
              () => {
                let v = myp5.sharedVec3();
                const one = myp5.uniformFloat(() => 1);
                myp5.getPixelInputs(inputs => {
                  v = [0.25, 0.5, 0.75];
                  const old = v;
                  let r = 0;
                  if (one > 0.5) {
                    r = v.y;
                  }
                  v.x = 0.9;
                  inputs.color = [old.x, v.x, r, 1];
                  return inputs;
                });
              }
            ],
            [
              'write to v after for',
              () => {
                let v = myp5.sharedVec3();
                myp5.getPixelInputs(inputs => {
                  v = [0.25, 0.5, 0.75];
                  const old = v;
                  let r = 0;
                  for (let i = 0; i < 2; i++) {
                    r = v.y;
                  }
                  v.x = 0.9;
                  inputs.color = [old.x, v.x, r, 1];
                  return inputs;
                });
              }
            ],
            [
              'write to alias after for',
              () => {
                let v = myp5.sharedVec3();
                myp5.getPixelInputs(inputs => {
                  v = [0.25, 0.5, 0.75];
                  const old = v;
                  let r = 0;
                  for (let i = 0; i < 2; i++) {
                    r = v.y;
                  }
                  old.x = 0.9;
                  inputs.color = [v.x, old.x, r, 1];
                  return inputs;
                });
              }
            ]
          ];
          for (const [name, callback] of cases) {
            assertRGB(renderRGB(callback), [230, 230, 128], name);
          }
        });

        test('compile a helper writing to an alias in a for loop', () => {
          const rgb = renderRGB(() => {
            let v = myp5.sharedVec3();
            myp5.getPixelInputs(inputs => {
              // The helper hides the write from the loop lowering. Like other
              // component writes in a for body, it doesn't reach v.
              const setX = (vector, value) => {
                vector.x = value;
              };
              v = [0.25, 0.5, 0.75];
              const old = v;
              for (let i = 0; i < 1; i++) {
                setX(old, 0.9);
              }
              inputs.color = [v.x, old.x, 0, 1];
              return inputs;
            });
          });
          assertRGB(rgb, [64, 230, 0]);
        });
      });

      suite('swizzle assignment', () => {
        test('writes a number, node or array to the named components', () => {
          const forms = [
            [
              '.xy = number',
              () => {
                let v = myp5.sharedVec3();
                myp5.getPixelInputs(inputs => {
                  v = [0.25, 0.5, 0.75];
                  v.xy = 0.9;
                  inputs.color = [v, 1];
                  return inputs;
                });
              },
              [230, 230, 191]
            ],
            [
              '.xy = node',
              () => {
                let v = myp5.sharedVec3();
                const one = myp5.uniformFloat(() => 1);
                myp5.getPixelInputs(inputs => {
                  v = [0.25, 0.5, 0.75];
                  v.xy = one * 0.9;
                  inputs.color = [v, 1];
                  return inputs;
                });
              },
              [230, 230, 191]
            ],
            [
              '.bgr = array',
              () => {
                let v = myp5.sharedVec3();
                myp5.getPixelInputs(inputs => {
                  v = [0.25, 0.5, 0.75];
                  v.bgr = [0.1, 0.2, 0.3];
                  inputs.color = [v, 1];
                  return inputs;
                });
              },
              [77, 51, 26]
            ],
            [
              '.st = array',
              () => {
                let v = myp5.sharedVec3();
                myp5.getPixelInputs(inputs => {
                  v = [0.25, 0.5, 0.75];
                  v.st = [0.9, 0.1];
                  inputs.color = [v, 1];
                  return inputs;
                });
              },
              [230, 26, 191]
            ]
          ];
          for (const [name, callback, expected] of forms) {
            assertRGB(renderRGB(callback), expected, name);
          }
        });

        test('evaluates to the assigned value', () => {
          const rgb = renderRGB(() => {
            let v = myp5.sharedVec3();
            myp5.getPixelInputs(inputs => {
              v = [0.25, 0.5, 0.75];
              const y = (v.x = 0.9);
              inputs.color = [y, v.x, v.z, 1];
              return inputs;
            });
          });
          assertRGB(rgb, [230, 230, 191]);
        });

        test('rejects invalid swizzles', () => {
          const invalid = [
            [
              'v.xx',
              () => {
                let v = myp5.sharedVec3();
                myp5.getPixelInputs(inputs => {
                  v.xx = 0.5;
                  return inputs;
                });
              }
            ],
            [
              'v.w',
              () => {
                let v = myp5.sharedVec3();
                myp5.getPixelInputs(inputs => {
                  v.w = 0.5;
                  return inputs;
                });
              }
            ],
            [
              'v.xg',
              () => {
                let v = myp5.sharedVec3();
                myp5.getPixelInputs(inputs => {
                  v.xg = [0.5, 0.5];
                  return inputs;
                });
              }
            ]
          ];
          for (const [name, callback] of invalid) {
            myp5.createCanvas(50, 50, myp5.WEBGL);
            assert.throws(
              () => myp5.baseMaterialShader().modify(callback, { myp5 }),
              `Can't assign to \`${name}\``
            );
          }
        });
      });

      suite('between hooks', () => {
        test('keep a vertex value saved before a reassignment', () => {
          const rgb = renderRGB(() => {
            let saved = myp5.varyingVec3();
            let current = myp5.varyingVec3();
            myp5.getWorldInputs(inputs => {
              current = [0.25, 0.5, 0.75];
              const old = current;
              current = [0.9, 0.9, 0.9];
              saved = old;
              return inputs;
            });
            myp5.getFinalColor(color => [saved.x, saved.y, current.z, 1]);
          });
          assertRGB(rgb, [64, 128, 230]);
        });

        test('unused reads do not create varyings', () => {
          myp5.createCanvas(50, 50, myp5.WEBGL);
          const testShader = myp5.baseMaterialShader().modify(
            () => {
              let count = myp5.sharedInt();
              myp5.getWorldInputs(inputs => {
                count = 1;
                return inputs;
              });
              myp5.getFinalColor(color => {
                /* oxlint-disable-next-line no-unused-vars */
                const unused = count;
                return [0.25, 0.5, 0.75, 1];
              });
            },
            { myp5 }
          );
          assert.deepEqual(testShader.hooks.varyingVariables, []);
          myp5.noStroke();
          myp5.shader(testShader);
          myp5.plane(myp5.width, myp5.height);
          assertRGB(myp5.get(25, 25), [64, 128, 191]);
        });
      });
    });

    suite('filter shader hooks', () => {
      test('handle getColor hook with non-struct return type', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseFilterShader().modify(
          () => {
            myp5.getColor((inputs, canvasContent) => {
              // Simple test - just return a constant color
              return [1.0, 0.5, 0.0, 1.0]; // Orange color
            });
          },
          { myp5 }
        );

        // Create a simple scene to filter
        myp5.background(0, 0, 255); // Blue background

        // Apply the filter
        myp5.filter(testShader);

        // Check that the filter was applied (should be orange)
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 255, 5); // Red channel should be 255
        assert.approximately(pixelColor[1], 127, 5); // Green channel should be ~127
        assert.approximately(pixelColor[2], 0, 5); // Blue channel should be 0
      });

      test('simple vector multiplication in filter shader', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        // Compiling the shader without throwing is what this test checks.
        myp5.baseFilterShader().modify(
          () => {
            myp5.getColor((inputs, canvasContent) => {
              // Test simple scalar * vector operation
              const scalar = 0.5;
              const vector = [1, 2];
              const result = scalar * vector;
              return [result.x, result.y, 0, 1];
            });
          },
          { myp5 }
        );
      });

      test('handle complex filter shader with for loop and vector operations', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseFilterShader().modify(
          () => {
            const r = myp5.uniformFloat(() => 3); // Small value for testing
            myp5.getColor((inputs, canvasContent) => {
              let sum = [0, 0, 0, 0];
              let samples = 1;

              for (let i = 0; i < r; i++) {
                samples++;
                sum += myp5.texture(
                  canvasContent,
                  inputs.texCoord +
                    (i / r) *
                      [
                        myp5.sin((4 * myp5.PI * i) / r),
                        myp5.cos((4 * myp5.PI * i) / r)
                      ]
                );
              }

              return sum / samples;
            });
          },
          { myp5 }
        );

        // Create a simple scene to filter
        myp5.background(255, 0, 0); // Red background

        // Apply the filter
        myp5.filter(testShader);

        // The result should be some variation of the red background
        const pixelColor = myp5.get(25, 25);
        // Just verify it ran without crashing - exact color will depend on sampling
        assert.isNumber(pixelColor[0]);
        assert.isNumber(pixelColor[1]);
        assert.isNumber(pixelColor[2]);
      });

      test('custom sampler2D uniform works on a 2D canvas filter shader (#9459)', () => {
        myp5.createCanvas(50, 50); // 2D canvas, not WEBGL

        const testShader = myp5.createFilterShader(`
          precision highp float;
          uniform sampler2D tex0;
          uniform sampler2D myTexture;
          varying vec2 vTexCoord;
          void main() {
            gl_FragColor = texture2D(myTexture, vTexCoord);
          }
        `);

        const img = myp5.createImage(2, 1);

        // Used to throw `ReferenceError: Framebuffer is not defined` because
        // filterRenderer2D.js's getTexture() referenced Framebuffer without
        // importing it, which only ever got hit for custom sampler2D
        // uniforms (not the built-in tex0).
        assert.doesNotThrow(() => testShader.setUniform('myTexture', img));
      });
    });

    suite('noise()', () => {
      test('noiseDetail state does not leak across modify calls', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const firstShader = myp5.baseFilterShader().modify(
          () => {
            // changes the default noiseDetail settings
            myp5.noiseDetail(7, 0.2);
            myp5.getColor(() => [myp5.noise(10), 0, 0, 1]);
          },
          { myp5 }
        );

        const secondShader = myp5.baseFilterShader().modify(
          () => {
            // does not change noiseDetail settings, so should use defaults
            myp5.getColor(() => [myp5.noise(10), 0, 0, 1]);
          },
          { myp5 }
        );

        const explicitDefaultShader = myp5.baseFilterShader().modify(
          () => {
            // uses the default noiseDetail settings
            myp5.noiseDetail(4, 0.5);
            myp5.getColor(() => [myp5.noise(10), 0, 0, 1]);
          },
          { myp5 }
        );

        const firstHook = firstShader.hooks.fragment['vec4 getColor'];
        const secondHook = secondShader.hooks.fragment['vec4 getColor'];
        const defaultHook =
          explicitDefaultShader.hooks.fragment['vec4 getColor'];

        assert.notStrictEqual(firstHook, secondHook);
        assert.strictEqual(secondHook, defaultHook);
      });

      test('uses the sketch noiseDetail settings when none are set in the shader', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const insideShader = myp5.baseFilterShader().modify(
          () => {
            myp5.noiseDetail(7, 0.2);
            myp5.getColor(() => [myp5.noise(10), 0, 0, 1]);
          },
          { myp5 }
        );

        // set on the sketch, outside of the shader
        myp5.noiseDetail(7, 0.2);
        const sketchShader = myp5.baseFilterShader().modify(
          () => {
            myp5.getColor(() => [myp5.noise(10), 0, 0, 1]);
          },
          { myp5 }
        );
        myp5.noiseDetail(4, 0.5);

        assert.strictEqual(
          sketchShader.hooks.fragment['vec4 getColor'],
          insideShader.hooks.fragment['vec4 getColor']
        );
      });

      for (let i = 1; i <= 3; i++) {
        test(`works with ${i}D vectors`, () => {
          expect(() => {
            myp5.createCanvas(50, 50, myp5.WEBGL);
            const input = new Array(i).fill(10);
            const testShader = myp5.baseFilterShader().modify(
              () => {
                myp5.getColor(() => {
                  return [myp5.noise(input), 0, 0, 1];
                });
              },
              { myp5, input }
            );
            myp5.shader(testShader);
            myp5.plane(10, 10);
          }).not.toThrowError();
        });

        test(`works with ${i}D positional arguments`, () => {
          expect(() => {
            myp5.createCanvas(50, 50, myp5.WEBGL);
            const input = new Array(i).fill(10);
            const testShader = myp5.baseFilterShader().modify(
              () => {
                myp5.getColor(() => {
                  return [myp5.noise(...input), 0, 0, 1];
                });
              },
              { myp5, input }
            );
            myp5.shader(testShader);
            myp5.plane(10, 10);
          }).not.toThrowError();
        });
      }

      for (const i of [0, 4]) {
        test(`Does not work in ${i}D`, () => {
          expect(() => {
            myp5.createCanvas(50, 50, myp5.WEBGL);
            const input = new Array(i).fill(10);
            const testShader = myp5.baseFilterShader().modify(
              () => {
                myp5.getColor(() => {
                  return [myp5.noise(input), 0, 0, 1];
                });
              },
              { myp5, input }
            );
            myp5.shader(testShader);
            myp5.plane(10, 10);
          }).toThrowError();
        });

        test(`Does not work in ${i}D with positional arguments`, () => {
          expect(() => {
            myp5.createCanvas(50, 50, myp5.WEBGL);
            const input = new Array(i).fill(10);
            const testShader = myp5.baseFilterShader().modify(
              () => {
                myp5.getColor(() => {
                  return [myp5.noise(...input), 0, 0, 1];
                });
              },
              { myp5, input }
            );
            myp5.shader(testShader);
            myp5.plane(10, 10);
          }).toThrowError();
        });
      }
    });

    test('randomSeed state does not leak across modify calls', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      const firstShader = myp5.baseFilterShader().modify(
        () => {
          myp5.randomSeed(12);
          myp5.getColor(() => [myp5.random(), 0, 0, 1]);
        },
        { myp5 }
      );

      const secondShader = myp5.baseFilterShader().modify(
        () => {
          myp5.getColor(() => [myp5.random(), 0, 0, 1]);
        },
        { myp5 }
      );

      assert.strictEqual(
        firstShader.hooks.uniforms['float _p5_randomSeed'](),
        12
      );
      assert.notStrictEqual(
        secondShader.hooks.uniforms['float _p5_randomSeed'](),
        12
      );
    });

    test('instanceID varying does not leak across modify calls', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      const firstShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getFinalColor(() => {
            const id = myp5.instanceID();
            return [id / 10, 0, 0, 1];
          });
        },
        { myp5 }
      );

      const secondShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getFinalColor(() => [1, 0, 0, 1]);
        },
        { myp5 }
      );

      assert.isDefined(firstShader.hooks.instanceIDVarying);
      assert.isNull(secondShader.hooks.instanceIDVarying);
    });

    test('Can use begin/end API for hooks with result', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      const testShader = myp5.baseFilterShader().modify(
        () => {
          myp5.getColor.begin();
          myp5.getColor.set([1.0, 0.5, 0.0, 1.0]);
          myp5.getColor.end();
        },
        { myp5 }
      );

      // Create a simple scene to filter
      myp5.background(0, 0, 255); // Blue background

      // Apply the filter
      myp5.filter(testShader);

      // Check that the filter was applied (should be orange)
      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 255, 5);
      assert.approximately(pixelColor[1], 127, 5);
      assert.approximately(pixelColor[2], 0, 5);
    });

    test('Can use begin/end API for hooks with hook alias', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      const testShader = myp5.baseFilterShader().modify(
        () => {
          myp5.filterColor.begin();
          myp5.filterColor.set([1.0, 0.5, 0.0, 1.0]);
          myp5.filterColor.end();
        },
        { myp5 }
      );

      // Create a simple scene to filter
      myp5.background(0, 0, 255); // Blue background

      // Apply the filter
      myp5.filter(testShader);

      // Check that the filter was applied (should be orange)
      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 255, 5);
      assert.approximately(pixelColor[1], 127, 5);
      assert.approximately(pixelColor[2], 0, 5);
    });

    test('Can use begin/end API for hooks modifying inputs', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      const testShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs.begin();
          myp5.getPixelInputs.color = [1.0, 0.5, 0.0, 1.0];
          myp5.getPixelInputs.end();
        },
        { myp5 }
      );

      // Create a simple scene to filter
      myp5.background(0, 0, 255); // Blue background

      // Draw a fullscreen rectangle
      myp5.noStroke();
      myp5.fill('red');
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      // Check that the filter was applied (should be orange)
      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 255, 5);
      assert.approximately(pixelColor[1], 127, 5);
      assert.approximately(pixelColor[2], 0, 5);
    });

    test('Can use begin/end API for hooks with struct access', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      const testShader = myp5.baseFilterShader().modify(
        () => {
          myp5.filterColor.begin();
          let c = myp5.getTexture(
            myp5.filterColor.canvasContent,
            myp5.filterColor.texCoord
          );
          c.r = 1;
          myp5.filterColor.set(c);
          myp5.filterColor.end();
        },
        { myp5 }
      );

      // Create a simple scene to filter
      myp5.background(0, 0, 255); // Blue background

      // Apply the filter
      myp5.filter(testShader);

      // Check that the filter was applied (should be magenta)
      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 255, 5);
      assert.approximately(pixelColor[1], 0, 5);
      assert.approximately(pixelColor[2], 255, 5);
    });

    test('Can use begin/end API for hooks with get* prefix removed', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      const testShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.pixelInputs.begin();
          myp5.pixelInputs.color = [1.0, 0.5, 0.0, 1.0];
          myp5.pixelInputs.end();
        },
        { myp5 }
      );

      // Create a simple scene to filter
      myp5.background(0, 0, 255); // Blue background

      // Draw a fullscreen rectangle
      myp5.noStroke();
      myp5.fill('red');
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      // Check that the filter was applied (should be orange)
      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 255, 5);
      assert.approximately(pixelColor[1], 127, 5);
      assert.approximately(pixelColor[2], 0, 5);
    });

    test('handle .set() in if-else branches with flat API', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      const testShader = myp5.baseFilterShader().modify(
        () => {
          myp5.filterColor.begin();
          let value = 1;
          if (value > 0.5) {
            myp5.filterColor.set([1, 0, 0, 1]);
          } else {
            myp5.filterColor.set([0, 1, 0, 1]);
          }
          myp5.filterColor.end();
        },
        { myp5 }
      );

      myp5.background(255, 255, 255);
      myp5.filter(testShader);

      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 255, 5);
      assert.approximately(pixelColor[1], 0, 5);
      assert.approximately(pixelColor[2], 0, 5);
    });

    suite('comma operator (#9178)', () => {
      test('handles comma-joined hook calls with a shared variable', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        myp5.pixelDensity(1);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            let processedNormal = myp5.sharedVec3();
            myp5.objectInputs.begin();
            myp5.objectInputs.position += [0, 0, 0];
            myp5.objectInputs.end();

            // Comma-joined, as a JavaScript minifier would emit it
            myp5.pixelInputs.begin(),
              (processedNormal = myp5.normalize(myp5.pixelInputs.normal)),
              myp5.pixelInputs.end();

            myp5.finalColor.begin();
            myp5.finalColor.set([myp5.abs(processedNormal), 1]);
            myp5.finalColor.end();
          },
          { myp5 }
        );

        myp5.background(255, 0, 0);
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const centerColor = myp5.get(25, 25);
        assert.approximately(centerColor[0], 0, 5);
        assert.approximately(centerColor[1], 0, 5);
        assert.approximately(centerColor[2], 255, 5);
      });

      test('handles a comma-joined swizzle assignment', () => {
        myp5.createCanvas(5, 5, myp5.WEBGL);

        expect(() => {
          myp5.baseMaterialShader().modify(
            () => {
              // The shared variable is consumed by the p5.strands transpiler, not by JS.
              /* oxlint-disable-next-line no-unused-vars */
              let processedNormal = myp5.sharedVec3();
              myp5.pixelInputs.begin(),
                (processedNormal.xy = myp5.pixelInputs.normal.xy),
                myp5.pixelInputs.end();
            },
            { myp5 }
          );
        }).not.toThrow();
      });

      test('keeps sibling expressions around a .set() call in control flow', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseFilterShader().modify(
          () => {
            myp5.filterColor.begin();
            let value = 1;
            let c = [0, 1, 0, 1];
            if (value > 0.5) {
              (c = [1, 0, 0, 1]), myp5.filterColor.set(c);
            }
            myp5.filterColor.end();
          },
          { myp5 }
        );

        myp5.background(255, 255, 255);
        myp5.filter(testShader);

        // Red only if the `c = [1, 0, 0, 1]` sibling survived transpilation
        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 255, 5);
        assert.approximately(pixelColor[1], 0, 5);
        assert.approximately(pixelColor[2], 0, 5);
      });

      test('finds .begin() and .end() inside comma expressions', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseFilterShader().modify(
          () => {
            let step = 0;
            myp5.filterColor.begin(), (step = 1);
            if (step > 0.5) {
              myp5.filterColor.set([1, 0, 0, 1]);
            }
            myp5.filterColor.end(), (step = 2);
          },
          { myp5 }
        );

        myp5.background(255, 255, 255);
        myp5.filter(testShader);

        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 255, 5);
        assert.approximately(pixelColor[1], 0, 5);
        assert.approximately(pixelColor[2], 0, 5);
      });

      test('handles .set() right after .begin() in the same comma expression', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);

        const testShader = myp5.baseFilterShader().modify(
          () => {
            myp5.filterColor.begin(), myp5.filterColor.set([0, 1, 0, 1]);
            let value = 1;
            if (value > 0.5) {
              myp5.filterColor.set([1, 0, 0, 1]);
            }
            myp5.filterColor.end();
          },
          { myp5 }
        );

        myp5.background(255, 255, 255);
        myp5.filter(testShader);

        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 255, 5);
        assert.approximately(pixelColor[1], 0, 5);
        assert.approximately(pixelColor[2], 0, 5);
      });
    });

    test('hook .set() inside an if works through a const alias and destructuring', () => {
      const throughAlias = () => {
        const hook = myp5.filterColor;
        hook.begin();
        if (hook.texCoord.x > 0.5) {
          hook.set([1, 0, 0, 1]);
        } else {
          hook.set([0, 0, 1, 1]);
        }
        hook.end();
      };
      const throughDestructuring = () => {
        const { filterColor } = myp5;
        filterColor.begin();
        if (filterColor.texCoord.x > 0.5) {
          filterColor.set([1, 0, 0, 1]);
        } else {
          filterColor.set([0, 0, 1, 1]);
        }
        filterColor.end();
      };
      for (const callback of [throughAlias, throughDestructuring]) {
        myp5.createCanvas(100, 50, myp5.WEBGL);
        const testShader = myp5.baseFilterShader().modify(callback, { myp5 });
        myp5.background(255, 255, 255);
        myp5.filter(testShader);
        // Blue on the left, red on the right: each branch's set() is kept.
        const pixels = [25, 75].map(x => [...myp5.get(x, 25)].slice(0, 3));
        const expected = [[0, 0, 255], [255, 0, 0]];
        for (let side = 0; side < 2; side++) {
          for (let i = 0; i < 3; i++) {
            assert.approximately(pixels[side][i], expected[side][i], 5);
          }
        }
      }
    });

    test('handle .set() in for loop with flat API', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      const testShader = myp5.baseFilterShader().modify(
        () => {
          myp5.filterColor.begin();
          for (let i = 0; i < 3; i++) {
            if (i === 2) {
              myp5.filterColor.set([i / 2, 0, 0, 1]);
            }
          }
          myp5.filterColor.end();
        },
        { myp5 }
      );

      myp5.background(255, 255, 255);
      myp5.filter(testShader);

      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 255, 5);
      assert.approximately(pixelColor[1], 0, 5);
      assert.approximately(pixelColor[2], 0, 5);
    });

    test('handle uniformFloat with control flow in callback', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      const testShader = myp5.baseFilterShader().modify(
        () => {
          // Uniform callback with an if-statement and multiple return paths
          const pastOneSecond = myp5.uniformFloat(() => {
            if (myp5.frameCount > 1000) {
              return 1;
            }
            return 0;
          });

          myp5.filterColor.begin();
          myp5.filterColor.set(
            myp5.mix([1, 0, 0, 1], [0, 1, 0, 1], pastOneSecond)
          );
          myp5.filterColor.end();
        },
        { myp5 }
      );

      myp5.background(255, 255, 255);
      myp5.filter(testShader);

      // frameCount <= 1000 so pastOneSecond = 0, mix returns [1, 0, 0, 1] = red
      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 255, 5);
      assert.approximately(pixelColor[1], 0, 5);
      assert.approximately(pixelColor[2], 0, 5);
    });

    test('handle uniformFloat with for loop in callback', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      const testShader = myp5.baseFilterShader().modify(
        () => {
          // Uniform callback with a for loop accumulating a value
          const brightness = myp5.uniformFloat(() => {
            let sum = 0;
            for (let i = 0; i < 3; i++) {
              sum += i;
            }
            return sum / 10; // 0+1+2=3, 3/10=0.3
          });

          myp5.filterColor.begin();
          myp5.filterColor.set([brightness, 0, 0, 1]);
          myp5.filterColor.end();
        },
        { myp5 }
      );

      myp5.background(255, 255, 255);
      myp5.filter(testShader);

      // brightness = 0.3, so red channel = 0.3 * 255 ≈ 76
      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 0.3 * 255, 5);
      assert.approximately(pixelColor[1], 0, 5);
      assert.approximately(pixelColor[2], 0, 5);
    });

    test('handle uniformFloat with sub-function call in callback', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      const testShader = myp5.baseFilterShader().modify(
        () => {
          // Uniform callback that calls a sub-function
          const brightness = myp5.uniformFloat(() => {
            const getValue = () => 0.6;
            return getValue();
          });

          myp5.filterColor.begin();
          myp5.filterColor.set([brightness, 0, 0, 1]);
          myp5.filterColor.end();
        },
        { myp5 }
      );

      myp5.background(255, 255, 255);
      myp5.filter(testShader);

      // brightness = 0.6, so red channel = 0.6 * 255 ≈ 153
      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 0.6 * 255, 5);
      assert.approximately(pixelColor[1], 0, 5);
      assert.approximately(pixelColor[2], 0, 5);
    });

    test('handle uniformFloat with control flow in non-inline callback', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      const testShader = myp5.baseFilterShader().modify(
        () => {
          function pastOneSecondValue() {
            if (myp5.frameCount > 1000) {
              return 1;
            }
            return 0;
          }
          const pastOneSecond = myp5.uniformFloat(pastOneSecondValue);

          myp5.filterColor.begin();
          myp5.filterColor.set(
            myp5.mix([1, 0, 0, 1], [0, 1, 0, 1], pastOneSecond)
          );
          myp5.filterColor.end();
        },
        { myp5 }
      );

      myp5.background(255, 255, 255);
      myp5.filter(testShader);

      // frameCount <= 1000 so pastOneSecond = 0, mix returns [1, 0, 0, 1] = red
      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 255, 5);
      assert.approximately(pixelColor[1], 0, 5);
      assert.approximately(pixelColor[2], 0, 5);
    });

    test('handle uniformFloat with for loop in non-inline callback', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      const testShader = myp5.baseFilterShader().modify(
        () => {
          function brightnessValue() {
            let sum = 0;
            for (let i = 0; i < 3; i++) {
              sum += i;
            }
            return sum / 10; // 0+1+2=3, 3/10=0.3
          }
          const brightness = myp5.uniformFloat(brightnessValue);

          myp5.filterColor.begin();
          myp5.filterColor.set([brightness, 0, 0, 1]);
          myp5.filterColor.end();
        },
        { myp5 }
      );

      myp5.background(255, 255, 255);
      myp5.filter(testShader);

      // brightness = 0.3, so red channel = 0.3 * 255 ≈ 76
      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 0.3 * 255, 5);
      assert.approximately(pixelColor[1], 0, 5);
      assert.approximately(pixelColor[2], 0, 5);
    });

    test('handle uniformFloat with sub-function call in non-inline callback', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      const testShader = myp5.baseFilterShader().modify(
        () => {
          function getValue() {
            return 0.6;
          }
          function brightnessValue() {
            return getValue();
          }
          const brightness = myp5.uniformFloat(brightnessValue);

          myp5.filterColor.begin();
          myp5.filterColor.set([brightness, 0, 0, 1]);
          myp5.filterColor.end();
        },
        { myp5 }
      );

      myp5.background(255, 255, 255);
      myp5.filter(testShader);

      // brightness = 0.6, so red channel = 0.6 * 255 ≈ 153
      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 0.6 * 255, 5);
      assert.approximately(pixelColor[1], 0, 5);
      assert.approximately(pixelColor[2], 0, 5);
    });

    test('handle false .set() in if with content afterwards with flat API', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      const testShader = myp5.baseFilterShader().modify(
        () => {
          myp5.filterColor.begin();
          let value = 1;
          if (value < 0.5) {
            myp5.filterColor.set([1, 0, 0, 1]);
          }

          let otherValue = 0.2;
          otherValue *= 2;
          myp5.filterColor.set([otherValue, 0, 0, 1]);
          myp5.filterColor.end();
        },
        { myp5 }
      );

      myp5.background(255, 255, 255);
      myp5.filter(testShader);

      const pixelColor = myp5.get(25, 25);
      assert.approximately(pixelColor[0], 0.4 * 255, 5);
      assert.approximately(pixelColor[1], 0, 5);
      assert.approximately(pixelColor[2], 0, 5);
    });

    test('allows scalar broadcast when assigning a scalar to a sharedVec3 (bridge)', async () => {
      await myp5.createCanvas(5, 5, myp5.WEBGL);

      expect(() => {
        myp5.baseMaterialShader().modify(
          () => {
            // The shared variable is consumed by the p5.strands transpiler, not by JS.
            /* oxlint-disable-next-line no-unused-vars */
            let worldPosX = myp5.sharedVec3();
            myp5.getWorldInputs(inputs => {
              worldPosX = inputs.position.x; // scalar → vec3, valid broadcast
              return inputs;
            });
          },
          { myp5 }
        );
      }).not.toThrow();
    });

    test('reports a friendly error when assigning a vec2 to a sharedVec3 (bridge)', async () => {
      await myp5.createCanvas(5, 5, myp5.WEBGL);

      expect(() => {
        myp5.baseMaterialShader().modify(
          () => {
            // The shared variable is consumed by the p5.strands transpiler, not by JS.
            /* oxlint-disable-next-line no-unused-vars */
            let myVec = myp5.sharedVec3();
            myp5.getWorldInputs(inputs => {
              myVec = inputs.position.xy; // vec2 → vec3 mismatch
              return inputs;
            });
          },
          { myp5 }
        );
      }).toThrow(/dimension mismatch/);
    });

    test('reports a friendly error on dimension mismatch via swizzle write (bridgeSwizzle)', async () => {
      await myp5.createCanvas(5, 5, myp5.WEBGL);

      expect(() => {
        myp5.baseMaterialShader().modify(
          () => {
            let myVec = myp5.sharedVec3();
            myp5.getWorldInputs(inputs => {
              myVec.xy = inputs.position; // vec3 → 2-component swizzle mismatch
              return inputs;
            });
          },
          { myp5 }
        );
      }).toThrow(/dimension mismatch/);
    });

    test('does not error when shared variable assignment dimensions match', async () => {
      await myp5.createCanvas(5, 5, myp5.WEBGL);

      expect(() => {
        myp5.baseMaterialShader().modify(
          () => {
            // The shared variable is consumed by the p5.strands transpiler, not by JS.
            /* oxlint-disable-next-line no-unused-vars */
            let myVec = myp5.sharedVec3();
            myp5.getWorldInputs(inputs => {
              myVec = inputs.position; // vec3 → vec3, OK
              return inputs;
            });
          },
          { myp5 }
        );
      }).not.toThrow();
    });

    suite('exponentiation operator', () => {
      test('** gives the same result as pow()', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseFilterShader().modify(
          () => {
            myp5.getColor(() => {
              let v = 0.5;
              return [v ** 2, 0, 0, 1];
            });
          },
          { myp5 }
        );
        myp5.background(0);
        myp5.filter(testShader);
        const c = myp5.get(25, 25);
        assert.approximately(c[0], 64, 5); // 0.5 ** 2 = 0.25 -> ~64
      });

      test('**= works', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.baseFilterShader().modify(
          () => {
            myp5.getColor(() => {
              let v = 0.5;
              v **= 2;
              return [v, 0, 0, 1];
            });
          },
          { myp5 }
        );
        myp5.background(0);
        myp5.filter(testShader);
        const c = myp5.get(25, 25);
        assert.approximately(c[0], 64, 5);
      });

      test('unsupported operators throw a clear error', () => {
        myp5.createCanvas(5, 5, myp5.WEBGL);
        expect(() => {
          myp5.baseFilterShader().modify(
            () => {
              myp5.getColor(() => {
                let v = 1;
                return [v & 1, 0, 0, 1];
              });
            },
            { myp5 }
          );
        }).toThrow(/unsupported operator/);
      });
    });

    suite('matrix uniforms (#8992)', () => {
      test('short aliases declare the same uniforms as the NxN names', () => {
        myp5.createCanvas(5, 5, myp5.WEBGL);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.uniformMat2('uShort2');
            myp5.uniformMat3('uShort3');
            myp5.uniformMat4('uShort4');
            myp5.uniformMat3x3('uLong3');
          },
          { myp5 }
        );

        expect(() => {
          myp5.shader(testShader);
          myp5.plane(myp5.width, myp5.height);
        }).not.toThrowError();

        const src = testShader.fragSrc();
        assert.include(src, 'uniform mat2x2 uShort2;');
        assert.include(src, 'uniform mat3x3 uShort3;');
        assert.include(src, 'uniform mat4x4 uShort4;');
        assert.include(src, 'uniform mat3x3 uLong3;');
      });

      test('setUniform accepts a p5.Matrix', () => {
        myp5.createCanvas(50, 50, myp5.WEBGL);
        const testShader = myp5.createFilterShader(`
          precision highp float;
          uniform mat3 uM;
          void main() {
            gl_FragColor = vec4(uM[0][0], uM[1][0], uM[2][2], 1.0);
          }
        `);

        // Column-major: index 3 is column 1, row 0 -> uM[1][0]
        const m = myp5.createMatrix([
          1.0, 0.0, 0.0,
          0.5, 0.0, 0.0,
          0.0, 0.0, 0.25
        ]);

        myp5.background(0);
        testShader.setUniform('uM', m);
        myp5.filter(testShader);

        const pixelColor = myp5.get(25, 25);
        assert.approximately(pixelColor[0], 255, 5); // uM[0][0] = 1.0
        assert.approximately(pixelColor[1], 128, 5); // uM[1][0] = 0.5
        assert.approximately(pixelColor[2], 64, 5); // uM[2][2] = 0.25
      });
  });

    suite('float literals (#8884)', () => {
      test('keep full precision instead of rounding to 4 decimals', () => {
        myp5.createCanvas(5, 5, myp5.WEBGL);
        const testShader = myp5.baseFilterShader().modify(
          () => {
            myp5.getColor(() => {
              return [0.00001, 0.123456, 1, 1];
            });
          },
          { myp5 }
        );
        myp5.filter(testShader);

        const src = testShader.fragSrc();
        assert.include(src, '0.00001');
        assert.include(src, '0.123456');
        assert.notInclude(src, '0.1235');
      });
    });
  });

  suite('p5.strands error messages', () => {
    const expectLoopProtectionError = run => {
      let err;

      try {
        run();
      } catch (e) {
        err = e;
      }

      assert.instanceOf(err, Error);
      assert.include(err.message, 'Loop protection');
      assert.include(err.message, '// noprotect');
    };

    beforeEach(() => {
      mockUserError.mockClear();
    });

    test('wrong type in struct hook shows actual type and expected properties', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      try {
        myp5.baseMaterialShader().modify(
          () => {
            myp5.getWorldInputs(() => [1, 2, 3, 4]); // vec4 instead of Vertex struct
          },
          { myp5 }
        );
      } catch {
        /* expected */
      }

      assert.isAbove(
        mockUserError.mock.calls.length,
        0,
        'FES.userError should have been called'
      );
      const errMsg = mockUserError.mock.calls[0][1];
      assert.notInclude(errMsg, 'a undefined'); //
      assert.include(errMsg, 'float4');
      assert.include(errMsg, 'getWorldInputs');
      assert.include(errMsg, 'Vertex');
      assert.include(errMsg, 'properties');
    });

    test('vector dimension mismatch shows actual and expected types', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      try {
        myp5.baseMaterialShader().modify(
          () => {
            myp5.getFinalColor(c => [c.r, c.g, c.b]); // vec3 instead of vec4
          },
          { myp5 }
        );
      } catch {
        /* expected */
      }

      assert.isAbove(
        mockUserError.mock.calls.length,
        0,
        'FES.userError should have been called, btw: ' + globalThis.FESCalled
      );
      const errMsg = mockUserError.mock.calls[0][1];
      assert.include(errMsg, 'float3');
      assert.include(errMsg, 'float4');
    });

    test('incomplete struct shows expected vs received properties', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      try {
        myp5.baseMaterialShader().modify(
          () => {
            myp5.getWorldInputs(inputs => {
              return { position: inputs.position };
            });
          },
          { myp5 }
        );
      } catch {
        /* expected */
      }

      assert.isAbove(
        mockUserError.mock.calls.length,
        0,
        'FES.userError should have been called'
      );
      const errMsg = mockUserError.mock.calls[0][1];
      assert.include(errMsg, 'Expected properties');
      assert.include(errMsg, 'Received properties');
    });

    test('ternary with mismatched branch types shows both types in error', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      try {
        myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              // float1 vs float4 - type mismatch
              const val =
                inputs.texCoord.x > 0.5 ? myp5.float(1.0) : [1, 0, 0, 1];
              inputs.color = [val, val, val, 1];
              return inputs;
            });
          },
          { myp5 }
        );
      } catch {
        /* expected */
      }

      assert.isAbove(
        mockUserError.mock.calls.length,
        0,
        'FES.userError should have been called'
      );
      const errMsg = mockUserError.mock.calls[0][1];
      assert.include(errMsg, 'ternary');
      assert.include(errMsg, 'float1');
      assert.include(errMsg, 'float4');
    });

    test('ordering comparison with a vector operand throws a clear strands type error', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      try {
        myp5.baseMaterialShader().modify(
          () => {
            myp5.getFinalColor(color => {
              if (color < 2) {
                color = [1, 1, 1, 1];
              }
              return color;
            });
          },
          { myp5 }
        );
      } catch {
        /* expected */
      }

      assert.isAbove(
        mockUserError.mock.calls.length,
        0,
        'FES.userError should have been called'
      );
      const errMsg = mockUserError.mock.calls[0][1];
      assert.include(errMsg, '<');
      assert.include(errMsg, 'only defined for scalars');
      assert.include(errMsg, 'float4');
      assert.include(errMsg, 'float1');
    });

    test('ordering comparison between scalars is allowed', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      myp5.baseMaterialShader().modify(
        () => {
          myp5.getFinalColor(color => {
            if (color.r < 0.5) {
              color = [1, 1, 1, 1];
            }
            return color;
          });
        },
        { myp5 }
      );

      assert.equal(mockUserError.mock.calls.length, 0);
    });

    test('equality comparison between matching vectors is allowed', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      myp5.baseMaterialShader().modify(
        () => {
          myp5.getFinalColor(color => {
            if (color.equalTo([1, 1, 1, 1])) {
              color = [1, 1, 1, 1];
            }
            return color;
          });
        },
        { myp5 }
      );

      assert.equal(mockUserError.mock.calls.length, 0);
    });

    test('logical and with non-boolean operands throws a clear strands type error', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      try {
        myp5.baseMaterialShader().modify(
          () => {
            myp5.getFinalColor(color => {
              if (color.r && color.g) {
                color = [1, 1, 1, 1];
              }
              return color;
            });
          },
          { myp5 }
        );
      } catch {
        /* expected */
      }

      assert.isAbove(
        mockUserError.mock.calls.length,
        0,
        'FES.userError should have been called'
      );
      const errMsg = mockUserError.mock.calls[0][1];
      assert.include(errMsg, '&&');
      assert.include(errMsg, 'requires two bool scalars');
    });

    test('logical and between two boolean scalars is allowed', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      myp5.baseMaterialShader().modify(
        () => {
          myp5.getFinalColor(color => {
            if (color.r < 0.5 && color.g > 0.5) {
              color = [1, 1, 1, 1];
            }
            return color;
          });
        },
        { myp5 }
      );

      assert.equal(mockUserError.mock.calls.length, 0);
    });

    test('ordering comparison with a boolean operand throws a clear strands type error', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      try {
        myp5.baseMaterialShader().modify(
          () => {
            myp5.getFinalColor(color => {
              if (myp5.bool(true) < 0.5) {
                color = [1, 1, 1, 1];
              }
              return color;
            });
          },
          { myp5 }
        );
      } catch {
        /* expected */
      }

      assert.isAbove(
        mockUserError.mock.calls.length,
        0,
        'FES.userError should have been called'
      );
      const errMsg = mockUserError.mock.calls[0][1];
      assert.include(errMsg, '<');
      assert.include(errMsg, 'not defined for boolean values');
    });

    test('ordering comparison between two booleans throws a clear strands type error', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      try {
        myp5.baseMaterialShader().modify(
          () => {
            myp5.getFinalColor(color => {
              if (myp5.bool(true) > myp5.bool(false)) {
                color = [1, 1, 1, 1];
              }
              return color;
            });
          },
          { myp5 }
        );
      } catch {
        /* expected */
      }

      assert.isAbove(
        mockUserError.mock.calls.length,
        0,
        'FES.userError should have been called'
      );
      const errMsg = mockUserError.mock.calls[0][1];
      assert.include(errMsg, '>');
      assert.include(errMsg, 'not defined for boolean values');
    });

    test('equality comparison between boolean and numeric types throws a clear strands type error', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      try {
        myp5.baseMaterialShader().modify(
          () => {
            myp5.getFinalColor(color => {
              if (myp5.bool(true).equalTo(1.0)) {
                color = [1, 1, 1, 1];
              }
              return color;
            });
          },
          { myp5 }
        );
      } catch {
        /* expected */
      }

      assert.isAbove(
        mockUserError.mock.calls.length,
        0,
        'FES.userError should have been called'
      );
      const errMsg = mockUserError.mock.calls[0][1];
      assert.include(errMsg, '==');
      assert.include(errMsg, 'between boolean and numeric');
    });

    test('inequality comparison between numeric and boolean types throws a clear strands type error', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      try {
        myp5.baseMaterialShader().modify(
          () => {
            myp5.getFinalColor(color => {
              if (myp5.float(1.0).notEqual(myp5.bool(false))) {
                color = [1, 1, 1, 1];
              }
              return color;
            });
          },
          { myp5 }
        );
      } catch {
        /* expected */
      }

      assert.isAbove(
        mockUserError.mock.calls.length,
        0,
        'FES.userError should have been called'
      );
      const errMsg = mockUserError.mock.calls[0][1];
      assert.include(errMsg, '!=');
      assert.include(errMsg, 'between boolean and numeric');
    });

    test('equality comparison between two booleans is allowed', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      myp5.baseMaterialShader().modify(
        () => {
          myp5.getFinalColor(color => {
            if (myp5.bool(true).equalTo(myp5.bool(false))) {
              color = [1, 1, 1, 1];
            }
            return color;
          });
        },
        { myp5 }
      );

      assert.equal(mockUserError.mock.calls.length, 0);
    });

    test('shows a helpful error for web editor loop protection', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      expectLoopProtectionError(() => {
        myp5.baseFilterShader().modify(
          () => {
            myp5.filterColor.begin();
            {
              loopProtect.protect({ line: 11, reset: true });
              for (let i = 0; i < 10; i++) {
                if (loopProtect.protect({ line: 11 })) {
                  break;
                }
              }
            }
            myp5.filterColor.set([1, 0, 0, 1]);
            myp5.filterColor.end();
          },
          { myp5 }
        );
      });
    });

    test('shows a helpful error for OpenProcessing loop protection', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      expectLoopProtectionError(() => {
        myp5.baseFilterShader().modify(
          () => {
            myp5.filterColor.begin();
            for (let i = 0; i < 10; i++) {
              window.$OP && $OP.loopProtect({ line: 11, ch: 2 });
            }
            myp5.filterColor.set([1, 0, 0, 1]);
            myp5.filterColor.end();
          },
          { myp5 }
        );
      });
    });

    test('set() outside a hook block reports a scope error', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      try {
        myp5.baseFilterShader().modify(
          () => {
            myp5.filterColor.begin();
            myp5.filterColor.set([1, 0, 0, 1]);
            myp5.filterColor.end();
            myp5.filterColor.set([0, 1, 0, 1]);
          },
          { myp5 }
        );
      } catch {
        /* expected */
      }

      const scopeCall = mockUserError.mock.calls.find(
        call => call[0] === 'scope error' && call[1].includes('set()')
      );
      assert.isDefined(scopeCall, 'scope error should have been called');
      assert.include(scopeCall[1], 'filterColor.set()');
      assert.notInclude(scopeCall[1], 'getColor');
    });

    test('ending a value-returning hook without a value reports a scope error', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      try {
        myp5.baseFilterShader().modify(
          () => {
            myp5.filterColor.begin();
            myp5.filterColor.end();
          },
          { myp5 }
        );
      } catch {
        /* expected */
      }

      const scopeCall = mockUserError.mock.calls.find(
        call =>
          call[0] === 'scope error' &&
          call[1].includes('requires a value')
      );
      assert.isDefined(scopeCall, 'scope error should have been called');
      assert.include(scopeCall[1], 'filterColor requires a value');
      assert.include(
        scopeCall[1],
        'filterColor.set(value) before filterColor.end()'
      );
      assert.notInclude(scopeCall[1], 'getColor');
    });

    test('value-required error uses the hook\'s own public name', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      try {
        myp5.baseMaterialShader().modify(
          () => {
            myp5.finalColor.begin();
            myp5.finalColor.end();
          },
          { myp5 }
        );
      } catch {
        /* expected */
      }

      const scopeCall = mockUserError.mock.calls.find(
        call =>
          call[0] === 'scope error' &&
          call[1].includes('requires a value')
      );
      assert.isDefined(scopeCall, 'scope error should have been called');
      assert.include(scopeCall[1], 'finalColor requires a value');
      assert.include(
        scopeCall[1],
        'finalColor.set(value) before finalColor.end()'
      );
      assert.notInclude(scopeCall[1], 'getFinalColor');
      assert.notInclude(scopeCall[1], 'filterColor');
    });

    test('missing end() reports a scope error', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      try {
        myp5.baseFilterShader().modify(
          () => {
            myp5.filterColor.begin();
            myp5.filterColor.set([1, 0, 0, 1]);
          },
          { myp5 }
        );
      } catch {
        /* expected */
      }
      const scopeCall = mockUserError.mock.calls.find(
        call =>
          call[0] === 'scope error' &&
          call[1].includes('without a matching')
      );
      assert.isDefined(scopeCall, 'scope error should have been called');
      assert.include(
        scopeCall[1],
        'filterColor.begin() was called without a matching filterColor.end()'
      );
    });

    test('scope error uses unprefixed hook name', () => {
      myp5.createCanvas(50, 50, myp5.WEBGL);

      try {
        myp5.baseMaterialShader().modify(
          () => {
            myp5.getWorldInputs.begin();
            myp5.getWorldInputs.end();
            // Reading `.position` outside the hook scope is what should error.
            /* oxlint-disable-next-line no-unused-vars */
            const pos = myp5.getWorldInputs.position;
          },
          { myp5 }
        );
      } catch {
        /* expected */
      }

      assert.isAbove(
        mockUserError.mock.calls.length,
        0,
        'FES.userError should have been called'
      );
      const scopeCall = mockUserError.mock.calls.find(
        call => call[0] === 'scope error'
      );
      assert.isDefined(scopeCall, 'scope error should have been called');
      const errMsg = scopeCall[1];
      assert.include(errMsg, 'worldInputs');
      assert.notInclude(errMsg, 'getWorldInputs');
      assert.include(errMsg, 'begin()');
      assert.include(errMsg, 'end()');
    });
  });
});
