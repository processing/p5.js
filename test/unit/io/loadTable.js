import { mockP5, mockP5Prototype, httpMock } from '../../js/mocks';
import files from '../../../src/io/files';
import table from '../../../src/io/p5.Table';
import tableRow from '../../../src/io/p5.TableRow';

suite('loadTable', function () {
  const invalidFile = '404file';
  const validFile = '/test/unit/assets/csv.csv';

  beforeAll(async () => {
    files(mockP5, mockP5Prototype);
    table(mockP5, mockP5Prototype);
    tableRow(mockP5, mockP5Prototype);
    await httpMock.start({ quiet: true });
  });

  test('throws error when encountering HTTP errors', async () => {
    await expect(mockP5Prototype.loadTable(invalidFile)).rejects.toThrow(
      'Not Found'
    );
  });

  test('error callback is called', async () => {
    await new Promise((resolve, reject) => {
      mockP5Prototype.loadTable(
        invalidFile,
        () => {
          reject('Success callback executed');
        },
        () => {
          // Wait a bit so that if both callbacks are executed we will get an error.
          setTimeout(resolve, 50);
        }
      );
    });
  });

  test('success callback is called', async () => {
    await new Promise((resolve, reject) => {
      mockP5Prototype.loadTable(
        validFile,
        () => {
          // Wait a bit so that if both callbacks are executed we will get an error.
          setTimeout(resolve, 50);
        },
        err => {
          reject(`Error callback called: ${err.toString()}`);
        }
      );
    });
  });

  test('returns an object with correct data', async () => {
    const table = await mockP5Prototype.loadTable(validFile);
    assert.equal(table.getRowCount(), 4);
    assert.strictEqual(table.getRow(1).getString(0), 'David');
    assert.strictEqual(table.getRow(1).getNum(1), 31);
  });

  test('passes an object with correct data to success callback', async () => {
    await mockP5Prototype.loadTable(validFile, table => {
      assert.equal(table.getRowCount(), 4);
      assert.strictEqual(table.getRow(1).getString(0), 'David');
      assert.strictEqual(table.getRow(1).getNum(1), 31);
    });
  });

  test('separator option returns the correct data', async () => {
    const table = await mockP5Prototype.loadTable(validFile, ',');
    assert.equal(table.getRowCount(), 4);
    assert.strictEqual(table.getRow(1).getString(0), 'David');
    assert.strictEqual(table.getRow(1).getNum(1), 31);
  });

  test('keeps the last row of a one-column file without a trailing newline', async () => {
    const table = await mockP5Prototype.loadTable('/test/unit/assets/csv_one_column.csv');
    assert.equal(table.getRowCount(), 3);
    assert.strictEqual(table.getRow(2).getString(0), 'carol');
  });

  test('loads a file holding a single value', async () => {
    const table = await mockP5Prototype.loadTable('/test/unit/assets/csv_one_value.csv');
    assert.equal(table.getRowCount(), 1);
    assert.strictEqual(table.getRow(0).getNum(0), 42);
  });

  test('loads an empty file as an empty table', async () => {
    const table = await mockP5Prototype.loadTable('/test/unit/assets/csv_empty.csv');
    assert.equal(table.getRowCount(), 0);
  });

  test('loads an empty file with the header option as an empty table', async () => {
    // With no rows to take the header from, the columns fall back to [].
    const table = await mockP5Prototype.loadTable('/test/unit/assets/csv_empty.csv', ',', true);
    assert.equal(table.getRowCount(), 0);
    assert.deepEqual(table.columns, []);
  });

  test('using the header option works', async () => {
    const table = await mockP5Prototype.loadTable(validFile, ',', true);
    assert.equal(table.getRowCount(), 3);
    assert.strictEqual(table.getRow(0).getString(0), 'David');
    assert.strictEqual(table.getRow(0).getNum(1), 31);
  });

  test('CSV files should handle commas within quoted fields', async () => {
    const table = await mockP5Prototype.loadTable(validFile);
    assert.equal(table.getRowCount(), 4);
    assert.equal(table.getRow(2).get(0), 'David, Jr.');
    assert.equal(table.getRow(2).getString(0), 'David, Jr.');
    assert.equal(table.getRow(2).get(1), '11');
    assert.equal(table.getRow(2).getString(1), 11);
  });

  test('CSV files should handle escaped quotes and returns within quoted fields', async () => {
    // TODO: Current parsing does not handle quoted fields
    const table = await mockP5Prototype.loadTable(validFile);
    assert.equal(table.getRowCount(), 4);
    const value = table.getRow(3).get(0).replace(/\r\n/g, '\n');
    assert.equal(value, 'David,\nSr. "the boss"');
  });

  test('TableRow.set rejects negative column indexes', async () => {
    const table = await mockP5Prototype.loadTable(validFile);
    const row = table.getRow(1);
    const originalValue = row.get(0);

    assert.throws(
      () => row.set(-1, 'unexpected'),
      /Column #-1 is out of the range of this table/
    );

    assert.strictEqual(row.get(0), originalValue);

    row.set(0, 'Updated');
    assert.strictEqual(row.get(0), 'Updated');
  });
});
