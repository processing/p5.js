import p5 from '../../../src/app.js';

suite('TableRow', function () {
  function createSampleTable() {
    const t = new p5.Table();
    t.addColumn('name');
    t.addColumn('species');
    const row = new p5.TableRow();
    t.addRow(row);
    row.set(0, 'Lion');
    row.set(1, 'Panthera leo');
    return { table: t, row };
  }

  test('set() updates valid non-negative integer column indexes', function () {
    const { row } = createSampleTable();
    row.set(0, 'Tiger');
    assert.strictEqual(row.arr[0], 'Tiger');
    assert.strictEqual(row.obj.name, 'Tiger');
  });

  test('set() rejects negative column indexes without mutating row', function () {
    const { table: t, row } = createSampleTable();
    assert.throws(() => {
      row.set(-1, 'changed');
    }, /Column #-1 is out of the range of this table/);

    assert.isFalse(Object.prototype.hasOwnProperty.call(row.arr, '-1'));
    assert.isFalse(Object.prototype.hasOwnProperty.call(row.obj, 'undefined'));
    assert.deepEqual(t.getArray(), [['Lion', 'Panthera leo']]);
  });

  test('set() rejects out-of-range, non-integer, and NaN column indexes', function () {
    const { row } = createSampleTable();
    for (const invalidIndex of [2, 0.5, -0.5, Number.NaN]) {
      assert.throws(() => {
        row.set(invalidIndex, 'bad');
      }, /out of the range of this table/);
    }
  });

  test('setNum(), setString(), and Table.set() reject negative column indexes', function () {
    const { table: t, row } = createSampleTable();
    assert.throws(() => {
      row.setNum(-1, 42);
    }, /Column #-1 is out of the range of this table/);
    assert.throws(() => {
      row.setString(-1, 'x');
    }, /Column #-1 is out of the range of this table/);
    assert.throws(() => {
      t.set(0, -1, 'changed');
    }, /Column #-1 is out of the range of this table/);
  });
});
