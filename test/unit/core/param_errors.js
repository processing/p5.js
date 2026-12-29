import validateParams from '../../../src/friendly_errors/param_validator.js';
import * as constants from '../../../src/core/constants.js';
import * as colorConstants from '../../../src/color/color_constants.js';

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
    registerDecorator: () => {}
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

  suite('validateParams: options object properties (#7752)', function () {
    test('loadModel(): valid options object passes', function () {
      const result = mockP5Prototype._validate('p5.loadModel', [
        'model.obj',
        { normalize: true, fileType: '.obj' }
      ]);
      assert.isTrue(result.success);
    });

    test('loadModel(): omitted optional options object passes', function () {
      const result = mockP5Prototype._validate('p5.loadModel', [
        'model.obj'
      ]);
      assert.isTrue(result.success);
    });

    test('loadModel(): invalid property type targets options overload and names property', function () {
      const result = mockP5Prototype._validate('p5.loadModel', [
        'model.obj',
        { normalize: 'NOT_A_BOOLEAN' }
      ]);
      assert.isFalse(result.success);
      assert.include(
        result.error.toString(),
        "Expected boolean for property 'normalize' in the second parameter"
      );
    });

    test('loadModel(): unlisted extra properties pass without false positives', function () {
      const result = mockP5Prototype._validate('p5.loadModel', [
        'model.obj',
        { normalize: true, customVendorFlag: 123 }
      ]);
      assert.isTrue(result.success);
    });

    test('saveGif(): valid options with string literal union passes', function () {
      const result = mockP5Prototype._validate('p5.saveGif', [
        'sketch',
        5,
        { delay: 1, units: 'frames' }
      ]);
      assert.isTrue(result.success);
    });

    test('saveGif(): invalid string literal in options reports property error', function () {
      const result = mockP5Prototype._validate('p5.saveGif', [
        'sketch',
        5,
        { units: 'hours' }
      ]);
      assert.isFalse(result.success);
      assert.include(
        result.error.toString(),
        "property 'units'"
      );
      assert.include(
        result.error.toString(),
        'received hours'
      );
    });

    test('orbitControl(): invalid option property type reports property error', function () {
      const result = mockP5Prototype._validate('p5.orbitControl', [
        1,
        2,
        3,
        { disableTouchActions: 'NOT_A_BOOLEAN' }
      ]);
      assert.isFalse(result.success);
      assert.include(
        result.error.toString(),
        "property 'disableTouchActions'"
      );
    });

    test('loadModel(): invalid callback option reports Function property error', function () {
      const result = mockP5Prototype._validate('p5.loadModel', [
        'model.obj',
        { successCallback: 123 }
      ]);
      assert.isFalse(result.success);
      assert.include(
        result.error.toString(),
        "Expected Function for property 'successCallback' in the second parameter"
      );
    });

    test('saveGif(): empty string literal in options reports received empty string', function () {
      const result = mockP5Prototype._validate('p5.saveGif', [
        'sketch',
        5,
        { units: '' }
      ]);
      assert.isFalse(result.success);
      assert.include(result.error.toString(), "property 'units'");
      assert.include(result.error.toString(), "received ''");
    });

    test('lerpColor(): valid and invalid options with color constants work without Color module', function () {
      const valid = mockP5Prototype._validate('p5.lerpColor', [
        new mockP5.Color(),
        new mockP5.Color(),
        { amount: 0.5, lerpMode: colorConstants.OKLAB }
      ]);
      assert.isTrue(valid.success);

      const invalid = mockP5Prototype._validate('p5.lerpColor', [
        new mockP5.Color(),
        new mockP5.Color(),
        { lerpMode: 'invalid-mode' }
      ]);
      assert.isFalse(invalid.success);
      assert.include(invalid.error.toString(), "property 'lerpMode'");
      assert.include(invalid.error.toString(), 'received invalid-mode');
    });

    test('createFramebuffer(): valid and invalid options with color constants work', function () {
      const valid = mockP5Prototype._validate('p5.createFramebuffer', [
        { channels: colorConstants.RGBA, format: constants.FLOAT }
      ]);
      assert.isTrue(valid.success);

      const invalid = mockP5Prototype._validate('p5.createFramebuffer', [
        { channels: 'invalid-channel' }
      ]);
      assert.isFalse(invalid.success);
      assert.include(invalid.error.toString(), "property 'channels'");
      assert.include(invalid.error.toString(), 'received invalid-channel');
    });

    test('scoreSchema: class instance does not receive plain-object penalty', function () {
      mockP5.extendParameterValidation({
        p5: {
          _testPlainObjScore: {
            overloads: [
              ['p5.Image', 'Number'],
              [{ type: 'Object', properties: { flag: 'Boolean?' } }, 'String']
            ]
          }
        }
      });

      const classArg = mockP5Prototype._validate('p5._testPlainObjScore', [
        new mockP5.Color(),
        42
      ]);
      assert.isFalse(classArg.success);
      assert.include(
        classArg.error.toString(),
        'Expected Image at the first parameter'
      );

      const plainObjArg = mockP5Prototype._validate('p5._testPlainObjScore', [
        { flag: 'bad' },
        'ok'
      ]);
      assert.isFalse(plainObjArg.success);
      assert.include(
        plainObjArg.error.toString(),
        "Expected boolean for property 'flag' in the first parameter"
      );
    });

    test('invalid_value: quotes literal and reports received value', function () {
      mockP5.extendParameterValidation({
        p5: {
          _testSingleLiteral: {
            overloads: [[{ type: 'Object', properties: { mode: "'fast'" } }]]
          },
          _testSingleConstant: {
            overloads: [['WEBGPU']]
          }
        }
      });

      const litResult = mockP5Prototype._validate('p5._testSingleLiteral', [
        { mode: 'slow' }
      ]);
      assert.isFalse(litResult.success);
      assert.include(
        litResult.error.toString(),
        "Expected 'fast' for property 'mode' in the first parameter, but received slow"
      );

      const emptyResult = mockP5Prototype._validate('p5._testSingleLiteral', [
        { mode: '' }
      ]);
      assert.isFalse(emptyResult.success);
      assert.include(emptyResult.error.toString(), "received ''");

      const constResult = mockP5Prototype._validate('p5._testSingleConstant', [
        'invalid-renderer'
      ]);
      assert.isFalse(constResult.success);
      assert.include(
        constResult.error.toString(),
        'Expected constant (please refer to documentation for allowed values) at the first parameter, but received invalid-renderer'
      );
    });

    test('shape handles __proto__ property key safely without mutating prototype', function () {
      const props = JSON.parse('{"__proto__":"Boolean?","flag":"Number?"}');
      mockP5.extendParameterValidation({
        p5: {
          _testProtoKey: {
            overloads: [[{ type: 'Object', properties: props }]]
          }
        }
      });

      const valid = mockP5Prototype._validate('p5._testProtoKey', [
        { flag: 1 }
      ]);
      assert.isTrue(valid.success);

      const protoResult = mockP5Prototype._validate('p5._testProtoKey', [
        JSON.parse('{"__proto__":"not-a-bool"}')
      ]);
      // Zod v4 ignores '__proto__' keys in object schemas; ensure no crash and
      // sibling properties are still validated cleanly.
      assert.isTrue(protoResult.success);

      const siblingInvalid = mockP5Prototype._validate('p5._testProtoKey', [
        { flag: 'not-a-number' }
      ]);
      assert.isFalse(siblingInvalid.success);
      assert.include(
        siblingInvalid.error.toString(),
        "Expected number for property 'flag' in the first parameter"
      );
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
});
