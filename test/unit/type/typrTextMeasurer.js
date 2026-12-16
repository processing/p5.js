import p5 from '../../../src/app.js';
import { TyprTextMeasurer } from '../../../src/type/typrTextMeasurer.js';

suite('TyprTextMeasurer', function () {
  suite('CSS strings', function () {
    const measurer = new TyprTextMeasurer();

    test('parseSizePx asks for a number instead', () => {
      assert.throws(() => measurer.parseSizePx('2em'), /textSize/);
    });

    test('parseFontShorthand asks for a loaded font instead', () => {
      assert.throws(
        () => measurer.parseFontShorthand('italic bold 32px serif'),
        /loadFont/
      );
    });
  });

  suite('state', function () {
    test('save and restore bring back the state', () => {
      const measurer = new TyprTextMeasurer();
      measurer.setBaseline('top');
      measurer.save();
      measurer.setBaseline('bottom');
      assert.equal(measurer.getBaseline(), 'bottom');
      measurer.restore();
      assert.equal(measurer.getBaseline(), 'top');
    });

    test('only font variation settings are kept as properties', () => {
      const measurer = new TyprTextMeasurer();
      assert.isFalse(measurer.hasContextProperty('letterSpacing'));
      assert.isTrue(measurer.hasStyleProperty('fontVariationSettings'));
      assert.isFalse(measurer.hasStyleProperty('color'));

      measurer.setStyleProperty('fontVariationSettings', '"wght" 300');
      assert.equal(
        measurer.getStyleProperty('fontVariationSettings'),
        '"wght" 300'
      );
    });

    test('align, baseline and direction can be read back', () => {
      const measurer = new TyprTextMeasurer();
      measurer.setAlign('center');
      measurer.setBaseline('top');
      measurer.setDirection('rtl');
      assert.equal(measurer.getContextProperty('textAlign'), 'center');
      assert.equal(measurer.getContextProperty('textBaseline'), 'top');
      assert.equal(measurer.getContextProperty('direction'), 'rtl');
    });

    test('measuring without font data throws', () => {
      const measurer = new TyprTextMeasurer();
      measurer.setFont({ family: 'sans-serif', size: 12 });
      assert.throws(() => measurer.measure('hi'), /loadFont/);
    });
  });

  suite('with a font', function () {
    const fontFile = 'test/unit/assets/acmesa.ttf';
    let myp5, pFont;

    // The canvas has to be made after the awaits in beforeEach, since p5
    // replaces the canvas with a default one when it starts up
    const createRenderer = () => {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      return myp5._renderer;
    };

    beforeEach(async function () {
      myp5 = new p5(function (p) {
        p.setup = function () {};
        p.draw = function () {};
      });
      pFont = await myp5.loadFont(fontFile);
    });

    afterEach(function () {
      myp5.remove();
    });

    test('2D mode only measures with the canvas', () => {
      myp5.createCanvas(100, 100);
      assert.throws(() => myp5._renderer.setTextMeasurer('fontData'), /2D mode/);
    });

    test('setTextMeasurer rejects unknown names', () => {
      const renderer = createRenderer();
      assert.throws(
        () => renderer.setTextMeasurer('nope'),
        /Unknown text measurer/
      );
    });

    // Browsers lay text out slightly differently from what the font data
    // says (hinting, subpixel positioning, kerning from tables we don't read),
    // so values only have to be close. Font metric rounding also varies by
    // platform (e.g. Linux vs macOS Chrome), which can shift baselines by
    // around a pixel
    const closeTo = (actual, expected, label) => {
      const tolerance = 1.5 + Math.abs(expected) * 0.03;
      assert.closeTo(actual, expected, tolerance, label);
    };

    // TextMetrics has its values on the prototype, so they have to be copied
    // by name
    const metricKeys = [
      'width',
      'actualBoundingBoxLeft',
      'actualBoundingBoxRight',
      'actualBoundingBoxAscent',
      'actualBoundingBoxDescent',
      'fontBoundingBoxAscent',
      'fontBoundingBoxDescent',
      'alphabeticBaseline'
    ];
    const copyMetrics = metrics =>
      Object.fromEntries(metricKeys.map(key => [key, metrics[key]]));

    const strings = ['Lorem ipsum', 'Hamburgefonstiv', 'gjpqy', 'WAVE.'];
    const sizes = [12, 40];
    const aligns = ['left', 'center', 'right'];
    const baselines = [
      'alphabetic',
      'top',
      'hanging',
      'middle',
      'ideographic',
      'bottom'
    ];

    test('measures close to a canvas for all aligns and baselines', () => {
      const renderer = createRenderer();
      myp5.textFont(pFont);

      for (const size of sizes) {
        for (const align of aligns) {
          for (const baseline of baselines) {
            renderer.setTextMeasurer('canvas');
            myp5.textFont(pFont);
            myp5.textSize(size);
            const measurer = renderer._textMeasurer();
            measurer.setAlign(align);
            measurer.setBaseline(baseline);
            const expected = strings.map(s => copyMetrics(measurer.measure(s)));

            renderer.setTextMeasurer('fontData');
            const typr = renderer._textMeasurer();
            typr.setAlign(align);
            typr.setBaseline(baseline);

            strings.forEach((str, i) => {
              const actual = typr.measure(str);
              const label = `"${str}" at ${size}px, ${align}, ${baseline}`;
              for (const key of metricKeys) {
                closeTo(actual[key], expected[i][key], `${key} of ${label}`);
              }
            });
          }
        }
      }
    });

    test('text measurement functions work with the typr measurer', () => {
      createRenderer().setTextMeasurer('fontData');
      myp5.textFont(pFont);
      myp5.textSize(32);

      assert.isAbove(myp5.textWidth('Hello'), 0);
      assert.isAbove(myp5.textAscent(), 0);
      assert.isAbove(myp5.textDescent(), 0);
      assert.isAbove(myp5.fontWidth('Hello'), myp5.textWidth('Hello') * 0.9);

      const bounds = myp5.textBounds('Hello', 10, 50);
      assert.isAbove(bounds.w, 0);
      assert.isAbove(bounds.h, 0);
      assert.isFalse(Number.isNaN(bounds.x));
    });

    test('a string font has no glyph data to measure', () => {
      createRenderer().setTextMeasurer('fontData');
      myp5.textFont('Arial');
      assert.throws(() => myp5.textWidth('Hello'), /loadFont/);
    });
  });

  suite('with a variable font', function () {
    const fontFile = 'test/unit/assets/BricolageGrotesque-Variable.ttf';
    let myp5, pFont;

    beforeEach(async function () {
      myp5 = new p5(function (p) {
        p.setup = function () {};
        p.draw = function () {};
      });
      pFont = await myp5.loadFont(fontFile);
    });

    afterEach(function () {
      myp5.remove();
    });

    const setUp = () => {
      myp5.createCanvas(100, 100, myp5.WEBGL);
      myp5._renderer.setTextMeasurer('fontData');
      myp5.textFont(pFont);
      myp5.textSize(40);
    };

    test('a heavier weight measures wider text', () => {
      setUp();
      myp5.textWeight(200);
      const light = myp5.fontWidth('Variable font');
      myp5.textWeight(800);
      const heavy = myp5.fontWidth('Variable font');
      assert.isBelow(light, heavy);
    });

    test('the weight in font variation settings sets the weight', () => {
      setUp();
      myp5.textWeight(300);
      const expected = myp5.fontWidth('Variable font');

      myp5.textWeight(800);
      myp5.textProperty('fontVariationSettings', '"wght" 300');
      assert.equal(myp5._renderer.states.fontWeight, 300);
      assert.equal(myp5.fontWidth('Variable font'), expected);
    });
  });
});
