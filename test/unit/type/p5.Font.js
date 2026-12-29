import p5 from '../../../src/app.js';
import { sanitizeFontName as _sanitizeFontName } from '../../../src/core/platform/browser.js';

suite('p5.Font', function () {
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

  // tests ////////////////////////////////////////////////
  const fontFile = 'test/unit/assets/acmesa.ttf';
  const textString = 'Lorem ipsum dolor sit amet.';

  test('textBounds', async () => {
    const pFont = await myp5.loadFont(fontFile);
    let bbox = pFont.textBounds(textString, 10, 30, 12);
    //console.log(bbox);
    assert.isObject(bbox);
    assert.property(bbox, 'x');
    assert.property(bbox, 'y');
    assert.property(bbox, 'w');
    assert.property(bbox, 'h');
  });

  test('fontBounds', async () => {
    const pFont = await myp5.loadFont(fontFile);
    let bbox = pFont.fontBounds(textString, 10, 30, 12);
    //console.log(bbox);
    assert.isObject(bbox);
    assert.property(bbox, 'x');
    assert.property(bbox, 'y');
    assert.property(bbox, 'w');
    assert.property(bbox, 'h');
  });

  test('fontBounds no NaN (multiline + CENTER)', async () => {
    const pFont = await myp5.loadFont(fontFile);
    myp5.textAlign(myp5.CENTER, myp5.CENTER);
    const b = pFont.fontBounds('Hello,\nWorld!', 50, 50, 24);
    expect(b.x).not.toBeNaN();
    expect(b.y).not.toBeNaN();
    expect(b.w).not.toBeNaN();
    expect(b.h).not.toBeNaN();
  });

  suite('textToPoints', () => {
    test('contains no NaNs', async () => {
      const pFont = await myp5.loadFont(fontFile);
      const pts = pFont.textToPoints('hello, world!', 0, 0);
      for (const pt of pts) {
        expect(pt.x).not.toBeNaN();
        expect(pt.y).not.toBeNaN();
      }
    });

    test('simplifies collinear points', async () => {
      const font = await myp5.loadFont(fontFile);
      myp5.textSize(50);
      const pts = font.textToPoints('T', 0, 0);
      const simplifiedPts = font.textToPoints('T', 0, 0, {
        simplifyThreshold: Math.PI * 0.01
      });
      expect(pts.length).toBeGreaterThan(simplifiedPts.length);
    });
  });

  test('extruded textToModel uses single-part edge ownership', async () => {
    myp5.createCanvas(10, 10, myp5.WEBGL);
    const pFont = await myp5.loadFont(fontFile);
    const geom = pFont.textToModel('p5', 0, 0, {
      extrude: 5,
      sampleFactor: 2
    });

    expect(geom.parts).toHaveLength(1);
    expect(geom.edges.length).toBeGreaterThan(0);
  });
});

suite('p5.Font variable font axes', function () {
  let myp5, font;

  beforeEach(async function () {
    myp5 = new p5(function (p) {
      p.setup = function () {};
      p.draw = function () {};
    });
    font = await myp5.loadFont(
      'test/unit/assets/BricolageGrotesque-Variable.ttf'
    );
  });

  afterEach(function () {
    myp5.remove();
  });

  // The axes in the order the font lists them
  const axesFor = (settings, fontWeight = 400) => {
    const renderer = {
      states: { fontWeight },
      _textMeasurer: () => ({ getStyleProperty: () => settings })
    };
    const tags = font.data.fvar[0].map(axis => axis[0]);
    const axes = font._currentAxes(renderer);
    return Object.fromEntries(tags.map((tag, i) => [tag, axes[i]]));
  };

  test('axes other than weight and width come from fontVariationSettings', function () {
    assert.equal(axesFor('"opsz" 12, "wght" 300').opsz, 12);
    assert.equal(axesFor('opsz 20').opsz, 20);
    assert.equal(axesFor("'opsz' 14.5").opsz, 14.5);
  });

  test('axes use their default without a setting for them', function () {
    const defaultOpsz = font.data.fvar[0].find(axis => axis[0] === 'opsz')[2];
    assert.equal(axesFor(undefined).opsz, defaultOpsz);
    assert.equal(axesFor('"wght" 300').opsz, defaultOpsz);
  });

  test('the weight still comes from the font weight', function () {
    assert.equal(axesFor('"opsz" 12', 650).wght, 650);
  });
});

suite('sanitizeFontName', function () {
  test('fully alphabetic or alpha-leading alnum do not need quotes', function () {
    assert.equal(_sanitizeFontName('Arial'), 'Arial');
    assert.equal(_sanitizeFontName('Family900'), 'Family900');
    assert.equal(_sanitizeFontName('A_b-c'), 'A_b-c');
  });

  test('names starting with a digit need quotes', function () {
    assert.equal(_sanitizeFontName('9lives'), "'9lives'");
  });

  test('names with spaces need quotes', function () {
    assert.equal(_sanitizeFontName('My Font'), "'My Font'");
  });

  test('names with commas need quotes', function () {
    assert.equal(_sanitizeFontName('Foo,Bar'), "'Foo,Bar'");
  });

  test('quotes and backslashes are escaped', function () {
    assert.equal(_sanitizeFontName("It's"), "'It\\'s'");
    assert.equal(_sanitizeFontName('Foo\\'), "'Foo\\\\'");
    assert.equal(_sanitizeFontName("a\\'b"), "'a\\\\\\'b'");
  });
});
