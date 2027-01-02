import p5 from '../../../src/app.js';

suite('p5.DataArray', function () {
  test('push() keeps all values when it grows past its capacity', function () {
    const array = new p5.DataArray(4);
    array.push(1, 2, 3);
    array.push(4, 5, 6, 7, 8, 9);
    expect(array.data.length).toEqual(16);
    expect(array.length).toEqual(9);
    expect(Array.from(array.dataArray())).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
});
