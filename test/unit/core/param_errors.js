import { vi } from 'vitest';
import validateParams from '../../../src/friendly_errors/param_validator.js';
import * as constants from '../../../src/core/constants.js';
import { FES } from '../../../src/friendly_errors/fes.js';

suite('Validate Params', function () {
  const mockP5 = {
    disableFriendlyErrors: false,
    Color: function () {
      return 'mock p5.Color';
    },
    Image: function () {
      return 'mock p5.Image';
    },
    Element: function () {
      return 'mock p5.Element';
    },
    Texture: function () {
      return 'mock p5.Texture';
    },
    Framebuffer: function () {
      return 'mock p5.Framebuffer';
    },
    FramebufferTexture: function () {
      return 'mock p5.FramebufferTexture';
    },
    Renderer: function () {
      return 'mock p5.Renderer';
    },
    Graphics: function () {
      return 'mock p5.Graphics';
    },
    _error: () => {},
    registerDecorator: () => {},
    _isStrandsContextActive: false
  };
  const mockP5Prototype = {};

  beforeAll(function () {
    validateParams(mockP5, mockP5Prototype, {});
  });

  afterAll(function () {});

  suite('validateParams: loadModel', function () {
    test('loadModel(): Boolean normalize argument', function () {
      const result = mockP5Prototype._validate('p5.loadModel', [
        'modellTest.obj',
        true
      ]);

      assert.isTrue(result.success);
    });
  });
  suite(
    'validateParams: multiple types allowed for single parameter',
    function () {
      test('saturation(): valid inputs', () => {
        const validInputs = [
          { input: ['rgb(255, 128, 128)'] },
          { input: [[0, 50, 100]] },
          { input: [new mockP5.Color()] }
        ];

        validInputs.forEach(({ input }) => {
          const result = mockP5Prototype._validate('saturation', input);
          assert.isTrue(result.success);
        });
      });

      test('saturation(): invalid inputs', () => {
        const invalidInputs = [
          { input: [true] },
          { input: [42] },
          { input: [{}] },
          { input: [null] }
        ];

        invalidInputs.forEach(({ input }) => {
          const result = mockP5Prototype._validate('p5.saturation', input);
          assert.isTrue(
            result.error
              .toString()
              .startsWith(
                'Expected Color or array or string at the first parameter'
              )
          );
        });
      });
    }
  );

  suite('validateParams: constant as parameter', function () {
    const validInputs = [
      { name: 'BLEND, no friendly-err-msg', input: constants.BLEND },
      { name: 'HARD_LIGHT, no friendly-err-msg', input: constants.HARD_LIGHT }
    ];

    validInputs.forEach(({ name, input }) => {
      test(`blendMode(): ${name}`, () => {
        const result = mockP5Prototype._validate('p5.blendMode', [input]);
        assert.isTrue(result.success);
      });
    });

    const FAKE_CONSTANT = 'fake-constant';
    const invalidInputs = [
      { name: 'invalid constant', input: FAKE_CONSTANT },
      { name: 'non-constant parameter', input: 100 }
    ];

    invalidInputs.forEach(({ name, input }) => {
      test(`blendMode(): ${name}`, () => {
        const result = mockP5Prototype._validate('p5.blendMode', [input]);
        const expectedError =
          'Expected constant (please refer to documentation for allowed values) at the first parameter, but received ' +
          input +
          ' in p5.blendMode().';
        assert.equal(result.error.toString(), expectedError);
      });
    });
  });

  suite('validateParams: numbers + optional constant for arc()', function () {
    const validInputs = [
      {
        name: 'no friendly-err-msg',
        input: [200, 100, 100, 80, 0, Math.PI, constants.PIE, 30]
      },
      {
        name: 'missing optional param #6 & #7, no friendly-err-msg',
        input: [200, 100, 100, 80, 0, Math.PI]
      }
    ];
    validInputs.forEach(({ name, input }) => {
      test(`arc(): ${name}`, () => {
        const result = mockP5Prototype._validate('p5.arc', input);
        assert.isTrue(result.success);
      });
    });

    const invalidInputs = [
      {
        name: 'missing required arc parameters #4, #5',
        input: [200, 100, 100, 80],
        msg: 'Expected at least 6 arguments, but received fewer in p5.arc(). For more information, see https://p5js.org/reference/p5/arc.'
      },
      {
        name: 'missing required param #0',
        input: [undefined, 100, 100, 80, 0, Math.PI, constants.PIE, 30],
        msg: 'Expected number at the first parameter, but received undefined in p5.arc().'
      },
      {
        name: 'missing required param #4',
        input: [200, 100, 100, 80, undefined, 0],
        msg: 'Expected number at the fifth parameter, but received undefined in p5.arc().'
      },
      {
        name: 'missing optional param #5',
        input: [200, 100, 100, 80, 0, undefined, Math.PI],
        msg: 'Expected number at the sixth parameter, but received undefined in p5.arc().'
      },
      {
        name: 'wrong param type at #0',
        input: ['a', 100, 100, 80, 0, Math.PI, constants.PIE, 30],
        msg: 'Expected number at the first parameter, but received string in p5.arc().'
      }
    ];

    invalidInputs.forEach(({ name, input, msg }) => {
      test(`arc(): ${name}`, () => {
        const result = mockP5Prototype._validate('p5.arc', input);
        assert.equal(result.error.toString(), msg);
      });
    });
  });

  suite('validateParams: optional mode + count for endShape()', function () {
    const validInputs = [
      { name: 'no args', input: [] },
      { name: 'CLOSE', input: [constants.CLOSE] },
      { name: 'OPEN', input: [constants.OPEN] },
      { name: 'count only', input: [60] },
      { name: 'OPEN + count', input: [constants.OPEN, 60] },
      { name: 'CLOSE + count', input: [constants.CLOSE, 60] },
      { name: 'undefined mode + count', input: [undefined, 60] }
    ];
    validInputs.forEach(({ name, input }) => {
      test(`endShape(): ${name}, no friendly-err-msg`, () => {
        const result = mockP5Prototype._validate('p5.endShape', input);
        assert.isTrue(result.success);
      });
    });

    test('endShape(): invalid constant', () => {
      const result = mockP5Prototype._validate('p5.endShape', [
        'fake-constant',
        60
      ]);
      assert.isFalse(result.success);
    });
  });

    suite('validateParams: modes object for textureWrap()', function () {
    test('textureWrap(): two constants', () => {
      const result = mockP5Prototype._validate('p5.textureWrap', [
        constants.REPEAT,
        constants.MIRROR
      ]);
      assert.isTrue(result.success);
    });

    test('textureWrap(): modes object from the getter', () => {
      const result = mockP5Prototype._validate('p5.textureWrap', [
        { x: constants.REPEAT, y: constants.MIRROR }
      ]);
      assert.isTrue(result.success);
    });

    test('textureWrap(): no args', () => {
      const result = mockP5Prototype._validate('p5.textureWrap', []);
      assert.isTrue(result.success);
    });

    test('textureWrap(): invalid constant', () => {
      const result = mockP5Prototype._validate('p5.textureWrap', [
        'fake-constant'
      ]);
      assert.isFalse(result.success);
    });
  });

  suite('validateParams: promise where no promise is expected', function () {
    test('image(): promise for first argument', function () {
      const result = mockP5Prototype._validate('p5.image', [
        Promise.resolve(),
        0,
        0
      ]);
      assert.equal(
        result.error.toString(),
        'Did you mean to put `await` before a loading function? An unexpected Promise was found. Expected Image or Element or Texture or Framebuffer or FramebufferTexture or Renderer or Graphics at the first parameter, but received Promise in p5.image().'
      );
    });
  });

  suite('validateParams: class, multi-types + optional numbers', function () {
    test('ambientLight(): no firendly-err-msg', function () {
      const result = mockP5Prototype._validate('p5.ambientLight', [
        new mockP5.Color()
      ]);
      assert.isTrue(result.success);
    });
  });

  suite('validateParams: a few edge cases', function () {
    const invalidInputs = [
      {
        fn: 'color',
        name: 'wrong type for optional parameter',
        input: [0, 0, 0, 'A'],
        msg: 'Expected number at the fourth parameter, but received string in p5.color().'
      },
      {
        fn: 'color',
        name: 'superfluous parameter',
        input: [[0, 0, 0], 0],
        msg: 'Expected number at the first parameter, but received array in p5.color().'
      },
      {
        fn: 'color',
        name: 'wrong element types',
        input: [['A', 'B', 'C']],
        msg: 'Expected number at the first parameter, but received array in p5.color().'
      },
      {
        fn: 'rect',
        name: 'null, non-trailing, optional parameter',
        input: [0, 0, 0, 0, null, 0, 0, 0],
        msg: 'Expected number at the fifth parameter, but received null in p5.rect().'
      },
      {
        fn: 'color',
        name: 'too many args + wrong types too',
        input: ['A', 'A', 0, 0, 0, 0, 0, 0, 0, 0],
        msg: 'Expected at most 4 arguments, but received more in p5.color(). For more information, see https://p5js.org/reference/p5/color.'
      },
      {
        fn: 'line',
        name: 'null string given',
        input: [1, 2, 4, 'null'],
        msg: 'Expected number at the fourth parameter, but received string in p5.line().'
      },
      {
        fn: 'line',
        name: 'NaN value given',
        input: [1, 2, 4, NaN],
        msg: 'Expected number at the fourth parameter, but received NaN in p5.line().'
      }
    ];

    invalidInputs.forEach(({ name, input, fn, msg }) => {
      test(`${fn}(): ${name}`, () => {
        const result = mockP5Prototype._validate(`p5.${fn}`, input);
        assert.equal(result.error.toString(), msg);
      });
    });
  });

  suite('validateParams: trailing undefined arguments', function () {
    const invalidInputs = [
      {
        fn: 'color',
        name: 'missing params #1, #2',
        input: [12, undefined, undefined],
        msg: 'Expected number at the second parameter, but received undefined in p5.color().'
      },
      // Even though the undefined arguments are technically allowed for
      // optional parameters, it is more likely that the user wanted to call
      // the function with meaningful arguments.
      {
        fn: 'random',
        name: 'missing params #0, #1',
        input: [undefined, undefined],
        msg: 'All arguments for p5.random() are undefined. There is likely an error in the code.'
      },
      {
        fn: 'circle',
        name: 'missing compulsory parameter #2',
        input: [5, 5, undefined],
        msg: 'Expected number at the third parameter, but received undefined in p5.circle().'
      }
    ];

    invalidInputs.forEach(({ fn, name, input, msg }) => {
      test(`${fn}(): ${name}`, () => {
        const result = mockP5Prototype._validate(`p5.${fn}`, input);
        assert.equal(result.error.toString(), msg);
      });
    });
  });

  suite('validateParams: multi-format', function () {
    const validInputs = [
      { name: 'no friendly-err-msg', input: [65] },
      { name: 'no friendly-err-msg', input: [65, 100] },
      { name: 'no friendly-err-msg', input: [65, 100, 100] }
    ];
    validInputs.forEach(({ name, input }) => {
      test(`color(): ${name}`, () => {
        const result = mockP5Prototype._validate('p5.color', input);
        assert.isTrue(result.success);
      });
    });

    const invalidInputs = [
      {
        name: 'optional parameter, incorrect type',
        input: [65, 100, 100, 'a'],
        msg: 'Expected number at the fourth parameter, but received string in p5.color().'
      },
      {
        name: 'extra parameter',
        input: [[65, 100, 100], 100],
        msg: 'Expected number at the first parameter, but received array in p5.color().'
      },
      {
        name: 'incorrect element type',
        input: ['A', 'B', 'C'],
        msg: 'Expected number at the first parameter, but received string in p5.color().'
      },
      {
        name: 'incorrect parameter count',
        input: ['A', 'A', 0, 0, 0, 0, 0, 0],
        msg: 'Expected at most 4 arguments, but received more in p5.color(). For more information, see https://p5js.org/reference/p5/color.'
      }
    ];

    invalidInputs.forEach(({ name, input, msg }) => {
      test(`color(): ${name}`, () => {
        const result = mockP5Prototype._validate('p5.color', input);

        assert.equal(result.error.toString(), msg);
      });
    });
  });

  suite('validateParameters: union types', function () {
    const validInputs = [
      { name: 'set() with Number', input: [0, 0, 0] },
      { name: 'set() with Number[]', input: [0, 0, [0, 0, 0, 255]] },
      { name: 'set() with Object', input: [0, 0, new mockP5.Color()] }
    ];
    validInputs.forEach(({ name, input }) => {
      test(`${name}`, function () {
        const result = mockP5Prototype._validate('p5.set', input);
        assert.isTrue(result.success);
      });
    });

    test('set() with Boolean (invalid)', function () {
      const result = mockP5Prototype._validate('p5.set', [0, 0, true]);
      assert.equal(
        result.error.toString(),
        'Expected number or array or object at the third parameter, but received boolean in p5.set().'
      );
    });
  });

  suite('validateParams: web API objects', function () {
    // TODO: fix this p5 error
    const audioContext = new AudioContext();
    const gainNode = audioContext.createGain();

    const testCases = [
      {
        fn: 'mouseMoved',
        name: 'no friendly-err-msg',
        input: [new MouseEvent('click')]
      },
      {
        fn: 'p5.MediaElement.connect',
        name: 'no friendly-err-msg',
        input: [gainNode]
      }
    ];

    testCases.forEach(({ fn, name, input }) => {
      test(`${fn}(): ${name}`, function () {
        const result = mockP5Prototype._validate(fn, input);
        assert.isTrue(result.success);
      });
    });
  });

  suite('validateParams: paletteLerp', function () {
    test('paletteLerp(): no firendly-err-msg', function () {
      const colorStops = [
        [new mockP5.Color(), 0.2],
        [new mockP5.Color(), 0.8],
        [new mockP5.Color(), 0.5]
      ];
      const result = mockP5Prototype._validate('p5.paletteLerp', [
        colorStops,
        0.5
      ]);
      assert.isTrue(result.success);
    });
  });

  suite('validateParams: variadic min/max', function () {
    ['min', 'max'].forEach(fn => {
      test(`${fn}(): works with two numbers`, function () {
        const result = mockP5Prototype._validate(`p5.${fn}`, [1, 2]);
        assert.isTrue(result.success);
      });
      test(`${fn}(): works with more than two numbers`, function () {
        const result = mockP5Prototype._validate(`p5.${fn}`, [1, 2, 3, 4]);
        assert.isTrue(result.success);
      });
      test(`${fn}(): works with a single array of numbers`, function () {
        const result = mockP5Prototype._validate(`p5.${fn}`, [[1, 2, 3, 4]]);
        assert.isTrue(result.success);
      });
      test(`${fn}(): fails with no args`, function () {
        const result = mockP5Prototype._validate(`p5.${fn}`, []);
        assert.isFalse(result.success);
      });
      test(`${fn}(): fails with a single number`, function () {
        const result = mockP5Prototype._validate(`p5.${fn}`, [5]);
        assert.isFalse(result.success);
      });
      test(`${fn}(): fails with a non-number among the rest`, function () {
        const result = mockP5Prototype._validate(`p5.${fn}`, [1, 2, '3', 4]);
        assert.isFalse(result.success);
      });
    });
  });

  suite('validateParams: rest arguments', function () {
    test('createVector(): works with no args', function () {
      const result = mockP5Prototype._validate('p5.createVector', []);
      assert.isTrue(result.success);
    });
    test('createVector(): works with one number', function () {
      const result = mockP5Prototype._validate('p5.createVector', [1]);
      assert.isTrue(result.success);
    });
    test('createVector(): works with many numbers', function () {
      const result = mockP5Prototype._validate('p5.createVector', [1, 2, 3, 4]);
      assert.isTrue(result.success);
    });
    test('createVector(): fails with a non-number', function () {
      const result = mockP5Prototype._validate('p5.createVector', ['1']);
      assert.isFalse(result.success);
    });
    test('createVector(): fails with any non-number', function () {
      const result = mockP5Prototype._validate('p5.createVector', [
        1,
        2,
        '3',
        4
      ]);
      assert.isFalse(result.success);
    });
  });

  suite('validateParams: p5.strands context', function () {
    const makeNode = (baseType = 'float', dimension = 1) => ({
      isStrandsNode: true,
      dimension,
      typeInfo: () => ({ baseType, dimension })
    });

    const scalarNode = makeNode('float', 1);
    const vec2Node = makeNode('float', 2);
    const vec3Node = makeNode('float', 3);
    const vec4Node = makeNode('float', 4);
    const mat3Node = makeNode('mat', 3);
    const mat4Node = makeNode('mat', 4);
    const samplerNode = makeNode('sampler2D', 1);
    const storageNode = makeNode('storage', 1);
    const minimalNode = { isStrandsNode: true };

    const withStrands = fn => {
      mockP5._isStrandsContextActive = true;
      try {
        return fn();
      } finally {
        mockP5._isStrandsContextActive = false;
      }
    };

    test('dual registry isolates regular validation from strands context', function () {
      assert.isFalse(mockP5Prototype._validate('p5.map', [scalarNode, 0, 1, 0, 100]).success);
      assert.isFalse(mockP5Prototype._validate('p5.atan', [1, 2]).success);
      assert.isFalse(mockP5Prototype._validate('p5.float', [10]).success);

      withStrands(() => {
        assert.isTrue(mockP5Prototype._validate('p5.map', [scalarNode, 0, 1, 0, 100]).success);
        assert.isTrue(mockP5Prototype._validate('p5.atan', [scalarNode, scalarNode]).success);
        assert.isTrue(mockP5Prototype._validate('p5.float', [10]).success);
      });

      assert.isFalse(mockP5Prototype._validate('p5.map', [scalarNode, 0, 1, 0, 100]).success);
      assert.isFalse(mockP5Prototype._validate('p5.atan', [1, 2]).success);
      assert.isFalse(mockP5Prototype._validate('p5.float', [10]).success);
    });

    test('genuine argument errors and StrandsNode type messages still report inside strands', function () {
      withStrands(() => {
        const mapBad = mockP5Prototype._validate('p5.map', ['a', 'b']);
        assert.isFalse(mapBad.success);
        assert.isTrue(mapBad.error.toString().includes('Expected at least 5 arguments'));

        const sinBad = mockP5Prototype._validate('p5.sin', ['bad']);
        assert.isFalse(sinBad.success);
        assert.equal(
          sinBad.error.toString(),
          'Expected number or StrandsNode or array at the first parameter, but received string in p5.sin().'
        );

        const redBad = mockP5Prototype._validate('p5.red', ['red']);
        assert.isFalse(redBad.success);
        assert.equal(
          redBad.error.toString(),
          'Expected StrandsNode or array at the first parameter, but received string in p5.red().'
        );

        const crossStr = mockP5Prototype._validate('p5.cross', ['bad', vec3Node]);
        assert.isFalse(crossStr.success);
        assert.equal(
          crossStr.error.toString(),
          'Expected StrandsNode or array at the first parameter, but received string in p5.cross().'
        );

        const crossBadArr = mockP5Prototype._validate('p5.cross', [
          [1, 2, 3, 4, 5],
          vec3Node
        ]);
        assert.isFalse(crossBadArr.success);
        assert.equal(
          crossBadArr.error.toString(),
          'Expected StrandsNode or array at the first parameter, but received array in p5.cross().'
        );

        const crossNull = mockP5Prototype._validate('p5.cross', [null, vec3Node]);
        assert.isFalse(crossNull.success);
        assert.equal(
          crossNull.error.toString(),
          'Expected StrandsNode or array at the first parameter, but received null in p5.cross().'
        );

        const crossNaN = mockP5Prototype._validate('p5.cross', [NaN, vec3Node]);
        assert.isFalse(crossNaN.success);
        assert.equal(
          crossNaN.error.toString(),
          'Expected StrandsNode or array at the first parameter, but received NaN in p5.cross().'
        );

        const rotateBadAxis = mockP5Prototype._validate('p5.rotateAxisAngle', [
          mat4Node,
          'bad',
          0.5
        ]);
        assert.isFalse(rotateBadAxis.success);
        assert.equal(
          rotateBadAxis.error.toString(),
          'Expected StrandsNode or array at the second parameter, but received string in p5.rotateAxisAngle().'
        );

        assert.isFalse(mockP5Prototype._validate('p5.randomSeed', ['abc']).success);
        assert.isFalse(mockP5Prototype._validate('p5.noiseDetail', ['fast']).success);
        assert.isFalse(mockP5Prototype._validate('p5.millis', [123]).success);
      });
    });

    test('GLSL builtins validate overloads, scoped arrays, and StrandsNode dimensions/baseTypes', function () {
      withStrands(() => {
        assert.isTrue(mockP5Prototype._validate('p5.sin', [vec3Node]).success);
        assert.isTrue(mockP5Prototype._validate('p5.sin', [minimalNode]).success);
        assert.isFalse(mockP5Prototype._validate('p5.sin', [mat3Node]).success);
        assert.isFalse(mockP5Prototype._validate('p5.sin', [samplerNode]).success);
        assert.isFalse(mockP5Prototype._validate('p5.sin', [storageNode]).success);

        assert.isTrue(mockP5Prototype._validate('p5.min', [vec3Node, 0.5]).success);
        assert.isFalse(mockP5Prototype._validate('p5.min', [1, 2, 3]).success);
        assert.isFalse(mockP5Prototype._validate('p5.min', [[1, 2]]).success);

        assert.isTrue(mockP5Prototype._validate('p5.clamp', [vec3Node, 0, 1]).success);
        assert.isTrue(mockP5Prototype._validate('p5.clamp', [[0.2, 0.8], 0, 1]).success);
        assert.isTrue(mockP5Prototype._validate('p5.mix', [[1, 0, 0, 1], [0, 0, 1, 1], 0.5]).success);
        assert.isTrue(mockP5Prototype._validate('p5.mix', [vec3Node, vec3Node, true]).success);
        assert.isTrue(mockP5Prototype._validate('p5.mix', [vec4Node, vec4Node, [true, false, true, false]]).success);
        assert.isFalse(mockP5Prototype._validate('p5.mix', [[], [0, 0, 1, 1], 0.5]).success);
        assert.isTrue(mockP5Prototype._validate('p5.dot', [[1, 2, 3], [4, 5, 6]]).success);
        assert.isTrue(mockP5Prototype._validate('p5.smoothstep', [0, 1, vec2Node]).success);
        assert.isFalse(mockP5Prototype._validate('p5.refract', [vec3Node, vec3Node, [1, 2]]).success);

        assert.isTrue(mockP5Prototype._validate('p5.cross', [vec3Node, vec3Node]).success);
        assert.isTrue(mockP5Prototype._validate('p5.cross', [[1, 0, 0], [0, 1, 0]]).success);
        assert.isFalse(mockP5Prototype._validate('p5.cross', [vec2Node, vec2Node]).success);
        assert.isFalse(mockP5Prototype._validate('p5.cross', [[1, 0], [0, 1, 0]]).success);

        assert.isTrue(mockP5Prototype._validate('p5.inverse', [mat3Node]).success);
        assert.isFalse(mockP5Prototype._validate('p5.inverse', [vec3Node]).success);
      });
    });

    test('dual-mode color, texture, constructor, transform, and uniform APIs validate inside strands', function () {
      withStrands(() => {
        assert.isTrue(mockP5Prototype._validate('p5.map', [[0.2, 0.5], 0, 1, [1, 0], [0, 1]]).success);
        assert.isTrue(mockP5Prototype._validate('p5.constrain', [[0.2, 1.5], 0, 1]).success);
        assert.isTrue(mockP5Prototype._validate('p5.dist', [vec2Node, vec2Node]).success);
        assert.isTrue(mockP5Prototype._validate('p5.dist', [0, 0, 1, 1]).success);

        assert.isTrue(mockP5Prototype._validate('p5.color', ['#ff0000']).success);
        assert.isFalse(mockP5Prototype._validate('p5.color', [scalarNode]).success);

        assert.isTrue(mockP5Prototype._validate('p5.lerpColor', [vec4Node, vec4Node, scalarNode]).success);
        assert.isTrue(mockP5Prototype._validate('p5.lerpColor', [[1, 0, 0, 1], [0, 0, 1, 1], 0.5]).success);
        assert.isTrue(mockP5Prototype._validate('p5.red', [vec4Node]).success);
        assert.isFalse(mockP5Prototype._validate('p5.red', ['red']).success);

        assert.isTrue(mockP5Prototype._validate('p5.texture', [samplerNode, vec2Node]).success);
        assert.isTrue(mockP5Prototype._validate('p5.texture', [samplerNode, [0.5, 0.5]]).success);
        assert.isFalse(mockP5Prototype._validate('p5.texture', [samplerNode]).success);
        assert.isFalse(mockP5Prototype._validate('p5.texture', [samplerNode, vec3Node]).success);

        assert.isTrue(mockP5Prototype._validate('p5.noise', [[10]]).success);
        assert.isTrue(mockP5Prototype._validate('p5.noise', [[10, 20, 30]]).success);
        assert.isTrue(mockP5Prototype._validate('p5.noise', [vec3Node]).success);
        assert.isFalse(mockP5Prototype._validate('p5.noise', [[]]).success);
        assert.isFalse(mockP5Prototype._validate('p5.noise', [[1, 2, 3, 4]]).success);
        assert.isFalse(mockP5Prototype._validate('p5.noise', [vec4Node]).success);

        assert.isTrue(mockP5Prototype._validate('p5.vec2', [1]).success);
        assert.isTrue(mockP5Prototype._validate('p5.vec2', [1, 2]).success);
        assert.isTrue(mockP5Prototype._validate('p5.vec2', [[1, 2]]).success);
        assert.isTrue(mockP5Prototype._validate('p5.vec2', [vec2Node]).success);
        assert.isFalse(mockP5Prototype._validate('p5.vec2', [vec3Node]).success);
        assert.isFalse(mockP5Prototype._validate('p5.vec2', [[1, 2, 3]]).success);
        assert.isFalse(mockP5Prototype._validate('p5.vec2', [vec2Node, 1]).success);
        assert.isFalse(mockP5Prototype._validate('p5.vec2', [1, 2, 3]).success);

        assert.isTrue(mockP5Prototype._validate('p5.vec3', [1]).success);
        assert.isTrue(mockP5Prototype._validate('p5.vec3', [scalarNode]).success);
        assert.isTrue(mockP5Prototype._validate('p5.vec3', [minimalNode]).success);
        assert.isTrue(mockP5Prototype._validate('p5.vec3', [vec3Node]).success);
        assert.isTrue(mockP5Prototype._validate('p5.vec3', [vec2Node, 1]).success);
        assert.isTrue(mockP5Prototype._validate('p5.vec3', [1, vec2Node]).success);
        assert.isTrue(mockP5Prototype._validate('p5.vec3', [[1, 2], 3]).success);
        assert.isTrue(mockP5Prototype._validate('p5.vec3', [1, [2, 3]]).success);
        assert.isTrue(mockP5Prototype._validate('p5.vec3', [1, 2, 3]).success);
        assert.isFalse(mockP5Prototype._validate('p5.vec3', []).success);
        assert.isFalse(mockP5Prototype._validate('p5.vec3', [1, 2]).success);
        assert.isFalse(mockP5Prototype._validate('p5.vec3', [vec2Node]).success);
        assert.isFalse(mockP5Prototype._validate('p5.vec3', [[1, 2]]).success);
        assert.isFalse(mockP5Prototype._validate('p5.vec3', [vec3Node, 1]).success);
        assert.isFalse(mockP5Prototype._validate('p5.vec3', [vec2Node, vec2Node]).success);
        assert.isFalse(mockP5Prototype._validate('p5.vec3', [[1, 2], [3, 4]]).success);
        assert.isFalse(mockP5Prototype._validate('p5.vec3', [1, 2, 3, 4]).success);

        assert.isTrue(mockP5Prototype._validate('p5.vec4', [[1, 2], [3, 4]]).success);
        assert.isTrue(mockP5Prototype._validate('p5.vec4', [1, vec2Node, 4]).success);
        assert.isTrue(mockP5Prototype._validate('p5.vec4', [vec3Node, 1]).success);
        assert.isFalse(mockP5Prototype._validate('p5.vec4', [1, 2, 3]).success);
        assert.isFalse(mockP5Prototype._validate('p5.vec4', [vec2Node, vec3Node]).success);
        assert.isFalse(mockP5Prototype._validate('p5.vec4', [[1, 2], [3, 4], 5]).success);

        assert.isTrue(mockP5Prototype._validate('p5.bvec2', [true, false]).success);
        assert.isTrue(mockP5Prototype._validate('p5.bvec2', [[true, false]]).success);
        assert.isTrue(mockP5Prototype._validate('p5.bvec3', [[true, false], true]).success);
        assert.isFalse(mockP5Prototype._validate('p5.bvec2', [true, false, true]).success);
        assert.isFalse(mockP5Prototype._validate('p5.ivec3', [1, 2]).success);

        assert.isTrue(mockP5Prototype._validate('p5.mat3', []).success);
        assert.isTrue(mockP5Prototype._validate('p5.mat3', [mat4Node]).success);
        assert.isTrue(mockP5Prototype._validate('p5.mat3', [vec3Node, vec3Node, vec3Node]).success);
        assert.isTrue(mockP5Prototype._validate('p5.mat3', [[1, 0, 0], [0, 1, 0], [0, 0, 1]]).success);
        assert.isFalse(mockP5Prototype._validate('p5.mat3', [vec3Node]).success);
        assert.isFalse(mockP5Prototype._validate('p5.mat3', [[1, 2]]).success);
        assert.isFalse(mockP5Prototype._validate('p5.mat3', [1, 2]).success);

        assert.isTrue(mockP5Prototype._validate('p5.translate', [mat3Node, 10, 20]).success);
        assert.isFalse(mockP5Prototype._validate('p5.translate', [mat3Node, 'bad', 20]).success);
        assert.isTrue(mockP5Prototype._validate('p5.rotateX', [mat4Node, 0.5]).success);
        assert.isFalse(mockP5Prototype._validate('p5.rotateX', [mat3Node, 0.5]).success);
        assert.isTrue(mockP5Prototype._validate('p5.rotateAxisAngle', [mat4Node, vec3Node, 0.5]).success);
        assert.isFalse(mockP5Prototype._validate('p5.rotateAxisAngle', [mat3Node, vec3Node, 0.5]).success);
        assert.isFalse(mockP5Prototype._validate('p5.rotateAxisAngle', [mat4Node, vec2Node, 0.5]).success);
        assert.isTrue(mockP5Prototype._validate('p5.transformPoint', [mat3Node, vec2Node]).success);
        assert.isFalse(mockP5Prototype._validate('p5.transformPoint', [mat3Node, vec4Node]).success);

        assert.isTrue(mockP5Prototype._validate('p5.uniformFloat', ['u']).success);
        assert.isTrue(mockP5Prototype._validate('p5.uniformFloat', ['u', () => 0.5]).success);
        assert.isFalse(mockP5Prototype._validate('p5.uniformFloat', [123]).success);
        assert.isTrue(mockP5Prototype._validate('p5.sharedVec3', ['v']).success);
        assert.isTrue(mockP5Prototype._validate('p5.uniformStorage', ['buf', { _isStorageBuffer: true }]).success);
        assert.isTrue(mockP5Prototype._validate('p5.uniformStorage', ['buf', { pos: 'vec2' }]).success);
        assert.isFalse(mockP5Prototype._validate('p5.uniformStorage', ['buf', 123]).success);

        assert.isTrue(
          mockP5Prototype._validate('p5.paletteLerp', [
            [[vec4Node, 0], [vec4Node, 1]],
            scalarNode
          ]).success
        );
        assert.isTrue(mockP5Prototype._validate('p5.discard', []).success);
        assert.isFalse(mockP5Prototype._validate('p5.discard', [1]).success);
        assert.isTrue(mockP5Prototype._validate('p5.break', [{ a: scalarNode }]).success);
      });
    });

    test('disableFriendlyErrors and _isUserCall decorator gating inside strands', function () {
      withStrands(() => {
        mockP5.disableFriendlyErrors = true;
        try {
          assert.isUndefined(mockP5Prototype._validate('p5.sin', ['bad']));
        } finally {
          mockP5.disableFriendlyErrors = false;
        }
      });

      const decorators = [];
      const localP5 = {
        disableFriendlyErrors: false,
        _isStrandsContextActive: false,
        _error: () => {},
        registerDecorator: (matcher, decorator) => {
          decorators.push({ matcher, decorator });
        }
      };
      const localProto = {
        sin: () => 'ok',
        internalHelper: function () {
          return this.sin('bad');
        },
        userShaderWrapper: function (cb) {
          const wasInternal = this._isUserCall;
          this._isUserCall = false;
          try {
            localP5._isStrandsContextActive = true;
            return cb();
          } finally {
            localP5._isStrandsContextActive = false;
            this._isUserCall = wasInternal;
          }
        }
      };
      validateParams(localP5, localProto, {});

      const { decorator } = decorators[0];
      const wrapped = {};
      for (const name of ['sin', 'internalHelper', 'userShaderWrapper']) {
        wrapped[name] = decorator(localProto[name], { kind: 'method', name });
      }
      const instance = Object.create(wrapped);

      const logSpy = vi.spyOn(FES, 'log');
      try {
        instance.internalHelper();
        expect(logSpy).not.toHaveBeenCalled();

        instance.userShaderWrapper(() => instance.sin('bad'));
        expect(logSpy).toHaveBeenCalled();
        const callsAfterShader = logSpy.mock.calls.length;

        assert.throws(() => {
          instance.userShaderWrapper(() => {
            throw new Error('boom');
          });
        }, 'boom');
        assert.isFalse(localP5._isStrandsContextActive);
        assert.isUndefined(instance._isUserCall);

        instance.sin('bad');
        expect(logSpy.mock.calls.length).toBeGreaterThan(callsAfterShader);
      } finally {
        logSpy.mockRestore();
      }
    });
  });
});
