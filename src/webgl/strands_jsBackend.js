import { sortCFG } from '../strands/ir_cfg';
import {
  BlockType,
  NodeType,
  OpCode,
  BaseType,
  StatementType,
  HOOK_PARAM_PREFIX
} from '../strands/ir_types';
import { getNodeDataFromID } from '../strands/ir_dag';
import * as FES from '../strands/strands_FES';

const INDEX_PARAM = `${HOOK_PARAM_PREFIX}index`;
const TEMP_PREFIX = '__t';

function shouldCreateTemp(dag, nodeID) {
  const nodeType = dag.nodeTypes[nodeID];
  if (nodeType !== NodeType.OPERATION) return false;
  if (dag.baseTypes[nodeID] === BaseType.SAMPLER2D) return false;
  if (dag.opCodes[nodeID] === OpCode.Unary.SNAPSHOT) return true;
  const uses = dag.usedBy[nodeID] || [];
  return uses.length > 1;
}

// GLSL type names this backend may see for value conversions. Casts are
// recorded with the active backend's type names, so a shader built under
// WebGL uses these while one built under WebGPU would use WGSL spellings.
const GLSL_TYPE_TO_INFO = {
  float: ['float', 1],
  vec2: ['float', 2],
  vec3: ['float', 3],
  vec4: ['float', 4],
  int: ['int', 1],
  ivec2: ['int', 2],
  ivec3: ['int', 3],
  ivec4: ['int', 4],
  bool: ['bool', 1],
  bvec2: ['bool', 2],
  bvec3: ['bool', 3],
  bvec4: ['bool', 4]
};

const BINARY_OP_HELPERS = {
  [OpCode.Binary.ADD]: 'add',
  [OpCode.Binary.SUBTRACT]: 'subtract',
  [OpCode.Binary.MULTIPLY]: 'multiply',
  [OpCode.Binary.DIVIDE]: 'divide',
  [OpCode.Binary.MODULO]: 'modulo',
  [OpCode.Binary.EQUAL]: 'equal',
  [OpCode.Binary.NOT_EQUAL]: 'notEqual',
  [OpCode.Binary.GREATER_THAN]: 'greaterThan',
  [OpCode.Binary.GREATER_EQUAL]: 'greaterEqual',
  [OpCode.Binary.LESS_THAN]: 'lessThan',
  [OpCode.Binary.LESS_EQUAL]: 'lessEqual',
  [OpCode.Binary.LOGICAL_AND]: 'logicalAnd',
  [OpCode.Binary.LOGICAL_OR]: 'logicalOr'
};

const FIXED_BINARY_DIM_SUFFIX = {
  1: 'Scalar',
  2: '2',
  3: '3',
  4: '4'
};

const FIXED_VECTOR_BINARY_OPS = new Set([
  OpCode.Binary.ADD,
  OpCode.Binary.SUBTRACT,
  OpCode.Binary.MULTIPLY,
  OpCode.Binary.DIVIDE,
  OpCode.Binary.MODULO,
  OpCode.Binary.EQUAL,
  OpCode.Binary.NOT_EQUAL
]);

let fixedBinaryHelpersCache = null;

function fixedBinaryHelperName(
  opCode,
  leftDim,
  rightDim,
  leftBase,
  rightBase,
  base
) {
  if (leftDim !== rightDim || !Number.isInteger(leftDim)) return null;
  const suffix = FIXED_BINARY_DIM_SUFFIX[leftDim];
  if (!suffix) return null;
  if (leftDim > 1 && !FIXED_VECTOR_BINARY_OPS.has(opCode)) return null;
  if (
    leftBase !== BaseType.FLOAT &&
    leftBase !== BaseType.INT &&
    leftBase !== BaseType.BOOL
  ) {
    return null;
  }
  if (leftBase !== rightBase) return null;
  if (
    base !== BaseType.FLOAT &&
    base !== BaseType.INT &&
    base !== BaseType.BOOL
  ) {
    return null;
  }
  const baseName = BINARY_OP_HELPERS[opCode];
  if (!baseName) return null;
  if (
    opCode === OpCode.Binary.DIVIDE ||
    opCode === OpCode.Binary.MODULO
  ) {
    if (base !== BaseType.INT && base !== BaseType.FLOAT) return null;
    return `${baseName}${base === BaseType.INT ? 'Int' : 'Float'}${suffix}`;
  }
  return `${baseName}${suffix}`;
}

function createFixedBinaryHelpers() {
  const helpers = {};

  const dispatchSource = (both, rightScalar, leftScalar, bothScalar) =>
    `return function (a, b) {
      if (Array.isArray(a)) {
        if (Array.isArray(b)) return ${both};
        return ${rightScalar};
      }
      if (Array.isArray(b)) return ${leftScalar};
      return ${bothScalar};
    };`;

  const scalarSource = expression =>
    `return function (a, b) {
      const x = Array.isArray(a) ? a[0] : a;
      const y = Array.isArray(b) ? b[0] : b;
      return ${expression('x', 'y')};
    };`;

  const componentList = parts => `[${parts.join(', ')}]`;

  const addScalarHelper = (name, expression) => {
    helpers[name] = new Function(scalarSource(expression))();
  };

  const addVectorHelper = (name, dim, expression) => {
    const indices = Array.from({ length: dim }, (_, i) => i);
    helpers[name] = new Function(
      dispatchSource(
        componentList(
          indices.map(i => expression(`a[${i}]`, `b[${i}]`))
        ),
        componentList(indices.map(i => expression(`a[${i}]`, 'b'))),
        componentList(indices.map(i => expression('a', `b[${i}]`))),
        componentList(indices.map(() => expression('a', 'b')))
      )
    )();
  };

  const addArithmeticHelpers = (name, symbol) => {
    const expression = (a, b) => `${a} ${symbol} ${b}`;
    addScalarHelper(`${name}Scalar`, expression);
    for (let dim = 2; dim <= 4; dim++) {
      addVectorHelper(`${name}${dim}`, dim, expression);
    }
  };

  addArithmeticHelpers('add', '+');
  addArithmeticHelpers('subtract', '-');
  addArithmeticHelpers('multiply', '*');

  const addDivModHelpers = (name, expression) => {
    for (const baseName of ['Int', 'Float']) {
      const componentExpression = expression(baseName === 'Int');
      addScalarHelper(`${name}${baseName}Scalar`, componentExpression);
      for (let dim = 2; dim <= 4; dim++) {
        addVectorHelper(
          `${name}${baseName}${dim}`,
          dim,
          componentExpression
        );
      }
    }
  };

  addDivModHelpers('divide', isInt =>
    isInt
      ? (a, b) => `Math.trunc(${a} / ${b})`
      : (a, b) => `${a} / ${b}`
  );
  addDivModHelpers('modulo', isInt =>
    isInt
      ? (a, b) => `${a} % ${b}`
      : (a, b) => `${a} - ${b} * Math.floor(${a} / ${b})`
  );

  const addEqualityHelpers = (name, negate) => {
    addScalarHelper(`${name}Scalar`, (a, b) =>
      negate ? `${a} !== ${b}` : `${a} === ${b}`
    );
    const wrap = expression => (negate ? `!(${expression})` : expression);
    for (let dim = 2; dim <= 4; dim++) {
      const indices = Array.from({ length: dim }, (_, i) => i);
      const matches = (left, right) =>
        indices.map(i => `${left(i)} === ${right(i)}`).join(' && ');
      helpers[`${name}${dim}`] = new Function(
        dispatchSource(
          wrap(matches(i => `a[${i}]`, i => `b[${i}]`)),
          wrap(matches(i => `a[${i}]`, () => 'b')),
          wrap(matches(() => 'a', i => `b[${i}]`)),
          wrap('a === b')
        )
      )();
    }
  };

  addEqualityHelpers('equal', false);
  addEqualityHelpers('notEqual', true);

  for (const [name, symbol] of [
    ['greaterThan', '>'],
    ['greaterEqual', '>='],
    ['lessThan', '<'],
    ['lessEqual', '<='],
    ['logicalAnd', '&&'],
    ['logicalOr', '||']
  ]) {
    addScalarHelper(`${name}Scalar`, (a, b) => `${a} ${symbol} ${b}`);
  }

  return helpers;
}

function getFixedBinaryHelpers() {
  if (fixedBinaryHelpersCache === null) {
    fixedBinaryHelpersCache = createFixedBinaryHelpers();
  }
  return fixedBinaryHelpersCache;
}

const FIELD_READ_HELPERS = {
  number: 'readNumberField',
  array: 'readArrayField',
  vector: 'readVectorField',
  color: 'readColorField'
};

const FIELD_WRITE_HELPERS = {
  number: 'writeNumberField',
  array: 'writeArrayField',
  vector: 'writeVectorField',
  color: 'writeColorField'
};

function channelIndex(channel) {
  if ('xyzw'.includes(channel)) return 'xyzw'.indexOf(channel);
  if ('rgba'.includes(channel)) return 'rgba'.indexOf(channel);
  if ('stpq'.includes(channel)) return 'stpq'.indexOf(channel);
  FES.userError('type error', `Unknown swizzle channel "${channel}".`);
}

// Runtime helpers available to generated iteration functions as `H`.
export function createCpuHelpers(pInst) {
  const state = { index: [0, 0, 0], randomCalls: 0 };

  const asComponents = value => (Array.isArray(value) ? value : [value]);

  const convertScalar = (base, value) => {
    if (base === BaseType.INT) return Math.trunc(Number(value));
    if (base === BaseType.BOOL) return Boolean(value);
    return Number(value);
  };

  const vec = (base, dim, parts) => {
    const flat = [];
    for (const part of parts) {
      if (Array.isArray(part)) flat.push(...part);
      else flat.push(part);
    }
    const source = flat.length === 1 ? Array(dim).fill(flat[0]) : flat;
    return source.slice(0, dim).map(v => convertScalar(base, v));
  };

  const add = (left, right, dim) => {
    const leftIsVec = Array.isArray(left);
    const rightIsVec = Array.isArray(right);
    const outDim =
      dim ?? (leftIsVec ? left.length : rightIsVec ? right.length : 1);
    const out = Array(leftIsVec ? left.length : outDim);
    for (let i = 0; i < out.length; i++) {
      const a = leftIsVec ? left[i] : left;
      const b = rightIsVec ? right[i] : right;
      out[i] = a + b;
    }
    return outDim === 1 ? out[0] : out;
  };

  const subtract = (left, right, dim) => {
    const leftIsVec = Array.isArray(left);
    const rightIsVec = Array.isArray(right);
    const outDim =
      dim ?? (leftIsVec ? left.length : rightIsVec ? right.length : 1);
    const out = Array(leftIsVec ? left.length : outDim);
    for (let i = 0; i < out.length; i++) {
      const a = leftIsVec ? left[i] : left;
      const b = rightIsVec ? right[i] : right;
      out[i] = a - b;
    }
    return outDim === 1 ? out[0] : out;
  };

  const multiply = (left, right, dim) => {
    const leftIsVec = Array.isArray(left);
    const rightIsVec = Array.isArray(right);
    const outDim =
      dim ?? (leftIsVec ? left.length : rightIsVec ? right.length : 1);
    const out = Array(leftIsVec ? left.length : outDim);
    for (let i = 0; i < out.length; i++) {
      const a = leftIsVec ? left[i] : left;
      const b = rightIsVec ? right[i] : right;
      out[i] = a * b;
    }
    return outDim === 1 ? out[0] : out;
  };

  const divide = (left, right, base, dim) => {
    const leftIsVec = Array.isArray(left);
    const rightIsVec = Array.isArray(right);
    const outDim =
      dim ?? (leftIsVec ? left.length : rightIsVec ? right.length : 1);
    const out = Array(leftIsVec ? left.length : outDim);
    for (let i = 0; i < out.length; i++) {
      const a = leftIsVec ? left[i] : left;
      const b = rightIsVec ? right[i] : right;
      out[i] = base === BaseType.INT ? Math.trunc(a / b) : a / b;
    }
    return outDim === 1 ? out[0] : out;
  };

  const modulo = (left, right, base, dim) => {
    const leftIsVec = Array.isArray(left);
    const rightIsVec = Array.isArray(right);
    const outDim =
      dim ?? (leftIsVec ? left.length : rightIsVec ? right.length : 1);
    const out = Array(leftIsVec ? left.length : outDim);
    for (let i = 0; i < out.length; i++) {
      const a = leftIsVec ? left[i] : left;
      const b = rightIsVec ? right[i] : right;
      if (base === BaseType.INT) {
        out[i] = a % b;
      } else {
        out[i] = a - b * Math.floor(a / b);
      }
    }
    return outDim === 1 ? out[0] : out;
  };

  const equal = (left, right, dim) => {
    const leftIsVec = Array.isArray(left);
    const rightIsVec = Array.isArray(right);
    const outDim =
      dim ?? (leftIsVec ? left.length : rightIsVec ? right.length : 1);
    const length = leftIsVec ? left.length : outDim;
    for (let i = 0; i < length; i++) {
      const a = leftIsVec ? left[i] : left;
      const b = rightIsVec ? right[i] : right;
      if (a !== b) return false;
    }
    return true;
  };

  const notEqual = (left, right, dim) => !equal(left, right, dim);

  const greaterThan = (left, right, dim) => {
    const leftIsVec = Array.isArray(left);
    const rightIsVec = Array.isArray(right);
    const outDim =
      dim ?? (leftIsVec ? left.length : rightIsVec ? right.length : 1);
    const out = Array(leftIsVec ? left.length : outDim);
    for (let i = 0; i < out.length; i++) {
      const a = leftIsVec ? left[i] : left;
      const b = rightIsVec ? right[i] : right;
      out[i] = a > b;
    }
    return outDim === 1 ? out[0] : out;
  };

  const greaterEqual = (left, right, dim) => {
    const leftIsVec = Array.isArray(left);
    const rightIsVec = Array.isArray(right);
    const outDim =
      dim ?? (leftIsVec ? left.length : rightIsVec ? right.length : 1);
    const out = Array(leftIsVec ? left.length : outDim);
    for (let i = 0; i < out.length; i++) {
      const a = leftIsVec ? left[i] : left;
      const b = rightIsVec ? right[i] : right;
      out[i] = a >= b;
    }
    return outDim === 1 ? out[0] : out;
  };

  const lessThan = (left, right, dim) => {
    const leftIsVec = Array.isArray(left);
    const rightIsVec = Array.isArray(right);
    const outDim =
      dim ?? (leftIsVec ? left.length : rightIsVec ? right.length : 1);
    const out = Array(leftIsVec ? left.length : outDim);
    for (let i = 0; i < out.length; i++) {
      const a = leftIsVec ? left[i] : left;
      const b = rightIsVec ? right[i] : right;
      out[i] = a < b;
    }
    return outDim === 1 ? out[0] : out;
  };

  const lessEqual = (left, right, dim) => {
    const leftIsVec = Array.isArray(left);
    const rightIsVec = Array.isArray(right);
    const outDim =
      dim ?? (leftIsVec ? left.length : rightIsVec ? right.length : 1);
    const out = Array(leftIsVec ? left.length : outDim);
    for (let i = 0; i < out.length; i++) {
      const a = leftIsVec ? left[i] : left;
      const b = rightIsVec ? right[i] : right;
      out[i] = a <= b;
    }
    return outDim === 1 ? out[0] : out;
  };

  const logicalAnd = (left, right, dim) => {
    const leftIsVec = Array.isArray(left);
    const rightIsVec = Array.isArray(right);
    const outDim =
      dim ?? (leftIsVec ? left.length : rightIsVec ? right.length : 1);
    const out = Array(leftIsVec ? left.length : outDim);
    for (let i = 0; i < out.length; i++) {
      const a = leftIsVec ? left[i] : left;
      const b = rightIsVec ? right[i] : right;
      out[i] = a && b;
    }
    return outDim === 1 ? out[0] : out;
  };

  const logicalOr = (left, right, dim) => {
    const leftIsVec = Array.isArray(left);
    const rightIsVec = Array.isArray(right);
    const outDim =
      dim ?? (leftIsVec ? left.length : rightIsVec ? right.length : 1);
    const out = Array(leftIsVec ? left.length : outDim);
    for (let i = 0; i < out.length; i++) {
      const a = leftIsVec ? left[i] : left;
      const b = rightIsVec ? right[i] : right;
      out[i] = a || b;
    }
    return outDim === 1 ? out[0] : out;
  };

  const unop = (op, value) => {
    switch (op) {
      case OpCode.Unary.LOGICAL_NOT:
        return !value;
      case OpCode.Unary.NEGATE:
        return Array.isArray(value) ? value.map(v => -v) : -value;
      case OpCode.Unary.PLUS:
        return value;
      default:
        FES.userError(
          'type error',
          `Unsupported unary operation (${op}) in the CPU compute fallback.`
        );
    }
  };

  const swiz = (value, pattern) => {
    const parts = asComponents(value);
    const out = [...pattern].map(c => parts[channelIndex(c)]);
    return out.length === 1 ? out[0] : out;
  };

  const swizX = value => (Array.isArray(value) ? value[0] : value);
  const swizY = value => (Array.isArray(value) ? value[1] : undefined);
  const swizZ = value => (Array.isArray(value) ? value[2] : undefined);
  const swizW = value => (Array.isArray(value) ? value[3] : undefined);

  const swizSet = (value, pattern, update) => {
    const out = asComponents(value).slice();
    const updateParts = asComponents(update);
    [...pattern].forEach((c, i) => {
      out[channelIndex(c)] =
        updateParts.length === 1 ? updateParts[0] : updateParts[i];
    });
    return Array.isArray(value) ? out : out[0];
  };

  // Indices are assumed to be valid integers
  const checkIndex = (item, index) => {
    if (item === undefined && !pInst?.constructor?.disableFriendlyErrors) {
      FES.userError(
        'type error',
        `Storage index out of bounds (${index}) in the CPU compute fallback.`
      );
    }
  };

  const readArray = (buffer, index) => {
    const value = buffer.data[index];
    checkIndex(value, index);
    return value;
  };

  const writeArray = (buffer, index, value) => {
    checkIndex(buffer.data[index], index);
    buffer.data[index] = value;
  };

  // Read struct fields by schema kind; the backend chooses the helper at emit
  // time from the buffer schema.
  const readNumberField = (buffer, index, field) => {
    const item = buffer.data[index];
    checkIndex(item, index);
    return item[field.name];
  };

  const readVectorField = (buffer, index, field) => {
    const item = buffer.data[index];
    checkIndex(item, index);
    // Storage creation pads/truncates vectors to the schema dimension, so
    // values can be copied as-is without per-component length handling.
    return item[field.name].values.slice();
  };

  // Borrow the stored components for a direct use by an operation that reads
  // them immediately without mutating or retaining them.
  const readVectorFieldRef = (buffer, index, field) => {
    const item = buffer.data[index];
    checkIndex(item, index);
    return item[field.name].values;
  };

  const readColorField = (buffer, index, field) => {
    const item = buffer.data[index];
    checkIndex(item, index);
    return item[field.name]._getRGBA().slice();
  };

  const readArrayField = (buffer, index, field) => {
    const item = buffer.data[index];
    checkIndex(item, index);
    return item[field.name].slice();
  };

  // Write struct fields by schema kind; the backend chooses the helper at
  // emit time from the buffer schema.
  const writeNumberField = (buffer, index, field, value) => {
    const item = buffer.data[index];
    checkIndex(item, index);
    item[field.name] = Array.isArray(value) ? value[0] : value;
  };

  const writeVectorField = (buffer, index, field, value) => {
    const item = buffer.data[index];
    checkIndex(item, index);
    const current = item[field.name];
    const parts = asComponents(value);
    for (let i = 0; i < field.dim; i++) {
      current.values[i] = parts.length === 1 ? parts[0] : parts[i];
    }
  };

  const writeColorField = (buffer, index, field, value) => {
    const item = buffer.data[index];
    checkIndex(item, index);
    item[field.name] = makeColor(asComponents(value));
  };

  const writeArrayField = (buffer, index, field, value) => {
    const item = buffer.data[index];
    checkIndex(item, index);
    const parts = asComponents(value);
    item[field.name] = parts.slice(0, field.dim);
    while (item[field.name].length < field.dim) item[field.name].push(0);
  };

  const maxesForMode = () => {
    try {
      const states = pInst._renderer.states;
      return states.colorMaxes[states.colorMode];
    } catch {
      return [255, 255, 255, 255];
    }
  };

  const makeColor = parts => {
    const maxes = maxesForMode();
    return pInst.color(
      parts[0] * maxes[0],
      parts[1] * maxes[1],
      parts[2] * maxes[2],
      (parts[3] ?? 1) * maxes[3]
    );
  };

  const writeSwiz = (buffer, index, field, pattern, value) => {
    const item = buffer.data[index];
    checkIndex(item, index);
    if (field === null) {
      if (!Array.isArray(item)) {
        FES.userError(
          'type error',
          `Cannot assign to "${pattern}" on a scalar storage value in the CPU compute fallback.`
        );
      }
      buffer.data[index] = swizSet(item, pattern, value);
      return;
    }
    const current = item[field.name];
    if (current?.isVector) {
      const next = swizSet(current.values, pattern, value);
      for (let k = 0; k < field.dim; k++) {
        current.values[k] = next[k];
      }
      return;
    }
    if (current?.isColor) {
      item[field.name] = makeColor(swizSet(current._getRGBA(), pattern, value));
      return;
    }
    if (Array.isArray(current)) {
      const next = swizSet(current, pattern, value);
      while (next.length < field.dim) next.push(0);
      item[field.name] = next.slice(0, field.dim);
      return;
    }
    FES.userError(
      'type error',
      `Cannot assign to "${pattern}" on scalar field "${field.name}" in the CPU compute fallback.`
    );
  };

  const fract = value => value - Math.floor(value);

  const hash3 = (x, y, z) => {
    const px = fract(x * 0.1031);
    const py = fract(y * 0.103);
    const pz = fract(z * 0.0973);
    const d = px * (py + 33.33) + py * (px + 33.33) + pz * (pz + 33.33);
    return fract((px + py + 2 * d) * (pz + d));
  };

  const randomValue = seed => {
    const callIndex = state.randomCalls++;
    const s = fract(Number(seed) * 0.7548776662);
    const [ix, iy, iz] = state.index;
    return hash3(
      ix + s,
      iy + callIndex * 0.569840291,
      iz + s + callIndex * 0.6180339887
    );
  };

  const noiseValue = args => {
    const input = asComponents(args[0]);
    const octaves = args.length > 1 ? Math.trunc(Number(args[1])) : undefined;
    const falloff = args.length > 2 ? Number(args[2]) : undefined;
    let previousOctaves;
    let previousFalloff;
    try {
      previousOctaves = pInst._getNoiseOctaves();
      previousFalloff = pInst._getNoiseAmpFalloff();
      if (octaves !== undefined) {
        pInst.noiseDetail(octaves, falloff ?? previousFalloff);
      }
      return pInst.noise(...input);
    } finally {
      if (octaves !== undefined && previousOctaves !== undefined) {
        pInst.noiseDetail(previousOctaves, previousFalloff);
      }
    }
  };

  // Applies a GLSL genType builtin component-wise, broadcasting scalar
  // arguments to the widest vector one (e.g. `mod(vec2, float)`).
  const componentwise = (args, fn) => {
    const parts = args.map(asComponents);
    if (parts.every(part => part.length === 1)) {
      return fn(...parts.map(part => part[0]));
    }
    const length = Math.max(...parts.map(part => part.length));
    return Array.from({ length }, (_, i) =>
      fn(...parts.map(part => (part.length === 1 ? part[0] : part[i])))
    );
  };

  const callBuiltin = (name, args) => {
    switch (name) {
      case 'abs':
        return Array.isArray(args[0])
          ? args[0].map(Math.abs)
          : Math.abs(args[0]);
      case 'floor':
        return Array.isArray(args[0])
          ? args[0].map(Math.floor)
          : Math.floor(args[0]);
      case 'ceil':
        return Array.isArray(args[0])
          ? args[0].map(Math.ceil)
          : Math.ceil(args[0]);
      case 'fract':
        return Array.isArray(args[0])
          ? args[0].map(v => v - Math.floor(v))
          : args[0] - Math.floor(args[0]);
      case 'sign':
        return Array.isArray(args[0])
          ? args[0].map(Math.sign)
          : Math.sign(args[0]);
      case 'sqrt':
        return Array.isArray(args[0])
          ? args[0].map(Math.sqrt)
          : Math.sqrt(args[0]);
      case 'inversesqrt':
        return Array.isArray(args[0])
          ? args[0].map(v => 1 / Math.sqrt(v))
          : 1 / Math.sqrt(args[0]);
      case 'exp':
        return Array.isArray(args[0])
          ? args[0].map(Math.exp)
          : Math.exp(args[0]);
      case 'exp2':
        return Array.isArray(args[0]) ? args[0].map(v => 2 ** v) : 2 ** args[0];
      case 'log':
        return Array.isArray(args[0])
          ? args[0].map(Math.log)
          : Math.log(args[0]);
      case 'log2':
        return Array.isArray(args[0])
          ? args[0].map(Math.log2)
          : Math.log2(args[0]);
      case 'sin':
        return Array.isArray(args[0])
          ? args[0].map(Math.sin)
          : Math.sin(args[0]);
      case 'cos':
        return Array.isArray(args[0])
          ? args[0].map(Math.cos)
          : Math.cos(args[0]);
      case 'tan':
        return Array.isArray(args[0])
          ? args[0].map(Math.tan)
          : Math.tan(args[0]);
      case 'asin':
        return Array.isArray(args[0])
          ? args[0].map(Math.asin)
          : Math.asin(args[0]);
      case 'acos':
        return Array.isArray(args[0])
          ? args[0].map(Math.acos)
          : Math.acos(args[0]);
      case 'atan':
        return args.length === 2
          ? Math.atan2(args[0], args[1])
          : Math.atan(args[0]);
      case 'sinh':
        return Array.isArray(args[0])
          ? args[0].map(Math.sinh)
          : Math.sinh(args[0]);
      case 'cosh':
        return Array.isArray(args[0])
          ? args[0].map(Math.cosh)
          : Math.cosh(args[0]);
      case 'tanh':
        return Array.isArray(args[0])
          ? args[0].map(Math.tanh)
          : Math.tanh(args[0]);
      case 'asinh':
        return Array.isArray(args[0])
          ? args[0].map(Math.asinh)
          : Math.asinh(args[0]);
      case 'acosh':
        return Array.isArray(args[0])
          ? args[0].map(Math.acosh)
          : Math.acosh(args[0]);
      case 'atanh':
        return Array.isArray(args[0])
          ? args[0].map(Math.atanh)
          : Math.atanh(args[0]);
      case 'pow': {
        const [base, exponent] = args;
        if (Array.isArray(base) || Array.isArray(exponent)) {
          const bases = asComponents(base);
          const exponents = asComponents(exponent);
          const n = Math.max(bases.length, exponents.length);
          return Array.from({ length: n }, (_, i) =>
            Math.pow(
              bases.length === 1 ? bases[0] : bases[i],
              exponents.length === 1 ? exponents[0] : exponents[i]
            )
          );
        }
        return Math.pow(base, exponent);
      }
      case 'mod':
        return componentwise(args, (x, y) => x - y * Math.floor(x / y));
      case 'min':
      case 'max': {
        const op = name === 'min' ? Math.min : Math.max;
        return args.reduce((a, b) => {
          if (!Array.isArray(a) && !Array.isArray(b)) return op(a, b);
          const as = asComponents(a);
          const bs = asComponents(b);
          const n = Math.max(as.length, bs.length);
          return Array.from({ length: n }, (_, i) =>
            op(as.length === 1 ? as[0] : as[i], bs.length === 1 ? bs[0] : bs[i])
          );
        });
      }
      case 'clamp': {
        const [v, lo, hi] = args;
        const los = asComponents(lo);
        const his = asComponents(hi);
        if (!Array.isArray(v)) {
          return Math.min(Math.max(v, los[0]), his[0]);
        }
        return v.map((x, i) =>
          Math.min(
            Math.max(x, los.length === 1 ? los[0] : los[i]),
            his.length === 1 ? his[0] : his[i]
          )
        );
      }
      case 'mix': {
        const [x, y, a] = args;
        if (typeof a === 'boolean') return a ? y : x;
        const lerp = (u, v, t) => u * (1 - t) + v * t;
        if (Array.isArray(x) || Array.isArray(y) || Array.isArray(a)) {
          const xs = asComponents(x);
          const ys = asComponents(y);
          const as = asComponents(a);
          const n = Math.max(xs.length, ys.length);
          return Array.from({ length: n }, (_, i) =>
            lerp(
              xs.length === 1 ? xs[0] : xs[i],
              ys.length === 1 ? ys[0] : ys[i],
              as.length === 1 ? as[0] : as[i]
            )
          );
        }
        return lerp(x, y, a);
      }
      case 'step':
        return componentwise(args, (edge, x) => (x < edge ? 0 : 1));
      case 'smoothstep':
        return componentwise(args, (e0, e1, x) => {
          const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
          return t * t * (3 - 2 * t);
        });
      case 'length':
        return Math.hypot(...asComponents(args[0]));
      case 'distance':
        return Math.hypot(
          ...asComponents(args[0]).map((v, i) => v - asComponents(args[1])[i])
        );
      case 'dot':
        return asComponents(args[0]).reduce(
          (sum, v, i) => sum + v * asComponents(args[1])[i],
          0
        );
      case 'cross': {
        const [a, b] = args.map(asComponents);
        return [
          a[1] * b[2] - a[2] * b[1],
          a[2] * b[0] - a[0] * b[2],
          a[0] * b[1] - a[1] * b[0]
        ];
      }
      case 'normalize': {
        const v = asComponents(args[0]);
        const len = Math.hypot(...v) || 1;
        return v.map(x => x / len);
      }
      case 'reflect': {
        const i = asComponents(args[0]);
        const n = asComponents(args[1]);
        const d = i.reduce((s, v, k) => s + v * n[k], 0);
        return i.map((v, k) => v - 2 * d * n[k]);
      }
      case 'degrees':
        return Array.isArray(args[0])
          ? args[0].map(v => (v * 180) / Math.PI)
          : (args[0] * 180) / Math.PI;
      case 'radians':
        return Array.isArray(args[0])
          ? args[0].map(v => (v * Math.PI) / 180)
          : (args[0] * Math.PI) / 180;
      case 'random':
        return randomValue(args[0]);
      case 'noise':
        return noiseValue(args);
      case 'getTexture':
      case 'textureSampleLevel':
        return FES.userError(
          'type error',
          'Textures cannot be sampled in the CPU compute fallback. ' +
            'Use the WebGPU renderer for shaders that read textures.'
        );
      default:
        FES.userError(
          'type error',
          `Function "${name}" is not supported in the CPU compute fallback.`
        );
    }
  };

  const helpers = {
    state,
    vec,
    add,
    subtract,
    multiply,
    divide,
    modulo,
    equal,
    notEqual,
    greaterThan,
    greaterEqual,
    lessThan,
    lessEqual,
    logicalAnd,
    logicalOr,
    unop,
    swiz,
    swizX,
    swizY,
    swizZ,
    swizW,
    swizSet,
    readArray,
    writeArray,
    readNumberField,
    readVectorField,
    readVectorFieldRef,
    readColorField,
    readArrayField,
    writeNumberField,
    writeVectorField,
    writeColorField,
    writeArrayField,
    writeSwiz,
    call: callBuiltin
  };
  // Share generated fixed-dimension helpers via the prototype so building the
  // per-call helper object stays cheap.
  Object.setPrototypeOf(helpers, getFixedBinaryHelpers());
  return helpers;
}

function storageNamesOf(cpuIR) {
  const names = new Set();
  for (const { name, typeInfo } of cpuIR.uniforms) {
    if (typeInfo.baseType === 'storage') names.add(name);
  }
  return names;
}

function scalarNamesOf(cpuIR) {
  const names = new Set();
  for (const { name, typeInfo } of cpuIR.uniforms) {
    if (typeInfo.baseType !== 'storage' && typeInfo.baseType !== 'sampler2D') {
      names.add(name);
    }
  }
  return names;
}

function fieldsOf(cpuIR) {
  const fields = {};
  for (const { name, typeInfo } of cpuIR.uniforms) {
    if (typeInfo.schema) {
      fields[name] = typeInfo.schema.fields.map(f => ({
        name: f.name,
        dim: f.dim,
        kind: f.kind
      }));
    }
  }
  return fields;
}

function fieldInfo(g, bufferName, fieldName) {
  const field = (g.fields[bufferName] || []).find(f => f.name === fieldName);
  if (!field) {
    throw new Error(
      `Internal error: "${bufferName}" has no field "${fieldName}" in the CPU backend.`
    );
  }
  return field;
}

function fieldReference(g, bufferName, fieldName) {
  fieldInfo(g, bufferName, fieldName);
  return `__fields[${JSON.stringify(bufferName)}][${JSON.stringify(fieldName)}]`;
}

function emitExpression(g, dag, nodeID, borrowVector = false) {
  if (g.tempNames[nodeID] !== undefined) return g.tempNames[nodeID];
  const node = getNodeDataFromID(dag, nodeID);
  switch (node.nodeType) {
    case NodeType.LITERAL:
    case NodeType.CONSTANT:
      if (node.baseType === BaseType.BOOL) return node.value ? 'true' : 'false';
      return Number(node.value).toString();
    case NodeType.VARIABLE: {
      if (node.identifier === INDEX_PARAM) return '__idx';
      if (g.stores.has(node.identifier))
        return `__s[${JSON.stringify(node.identifier)}]`;
      if (g.scalars.has(node.identifier))
        return `__u[${JSON.stringify(node.identifier)}]`;
      if (
        node.identifier === 'instanceID' ||
        node.identifier === 'gl_InstanceID'
      ) {
        throw new Error(
          'Use `index` (not `instanceIndex`) inside `buildComputeShader`.'
        );
      }
      return `__v[${JSON.stringify(node.identifier)}]`;
    }
    case NodeType.OPERATION: {
      if (node.opCode === OpCode.Nary.CONSTRUCTOR) {
        if (
          node.baseType === BaseType.SAMPLER2D ||
          node.baseType === BaseType.SAMPLER
        ) {
          throw new Error(
            'Textures cannot be sampled in the CPU compute fallback. Use the WebGPU renderer for shaders that read textures.'
          );
        }
        if (
          node.baseType !== BaseType.FLOAT &&
          node.baseType !== BaseType.INT &&
          node.baseType !== BaseType.BOOL
        ) {
          throw new Error(
            `Cannot construct "${node.baseType}" in the CPU compute fallback.`
          );
        }
        const deps = (node.dependsOn || []).map(dep =>
          emitExpression(g, dag, dep, true)
        );
        return `H.vec(${JSON.stringify(node.baseType)}, ${node.dimension}, [${deps.join(', ')}])`;
      }
      if (node.opCode === OpCode.Nary.FUNCTION_CALL) {
        return emitFunctionCall(g, dag, node);
      }
      if (node.opCode === OpCode.Nary.TERNARY) {
        const [condID, trueID, falseID] = node.dependsOn;
        return `(${emitExpression(g, dag, condID)} ? ${emitExpression(g, dag, trueID)} : ${emitExpression(g, dag, falseID)})`;
      }
      if (node.opCode === OpCode.Binary.MEMBER_ACCESS) {
        const [parentID, memberID] = node.dependsOn;
        const member = getNodeDataFromID(dag, memberID);
        if (member.nodeType === NodeType.VARIABLE && member.identifier) {
          return `H.member(${emitExpression(g, dag, parentID)}, ${JSON.stringify(member.identifier)})`;
        }
        throw new Error(
          'Unsupported member access in the CPU compute fallback.'
        );
      }
      if (node.opCode === OpCode.Unary.SNAPSHOT) {
        return emitExpression(g, dag, node.dependsOn[0]);
      }
      if (node.opCode === OpCode.Unary.SWIZZLE) {
        const parent = emitExpression(g, dag, node.dependsOn[0], true);
        if (node.swizzle.length === 1) {
          const channel = channelIndex(node.swizzle);
          return `H.swiz${'XYZW'[channel]}(${parent})`;
        }
        return `H.swiz(${parent}, ${JSON.stringify(node.swizzle)})`;
      }
      if (node.opCode === OpCode.Binary.ARRAY_ACCESS) {
        return emitArrayRead(g, dag, node, borrowVector);
      }
      if (
        node.opCode === OpCode.Unary.LOGICAL_NOT ||
        node.opCode === OpCode.Unary.NEGATE ||
        node.opCode === OpCode.Unary.PLUS
      ) {
        return `H.unop(${node.opCode}, ${emitExpression(g, dag, node.dependsOn[0], node.opCode !== OpCode.Unary.PLUS)})`;
      }
      const binaryHelper = BINARY_OP_HELPERS[node.opCode];
      if (binaryHelper) {
        const [leftID, rightID] = node.dependsOn;
        const left = emitExpression(g, dag, leftID, true);
        const right = emitExpression(g, dag, rightID, true);
        const base =
          node.baseType === 'storage' ? BaseType.FLOAT : node.baseType;
        const fixedHelper = fixedBinaryHelperName(
          node.opCode,
          dag.dimensions[leftID],
          dag.dimensions[rightID],
          dag.baseTypes[leftID],
          dag.baseTypes[rightID],
          base
        );
        if (fixedHelper) {
          return `H.${fixedHelper}(${left}, ${right})`;
        }
        if (
          node.opCode === OpCode.Binary.DIVIDE ||
          node.opCode === OpCode.Binary.MODULO
        ) {
          return `H.${binaryHelper}(${left}, ${right}, ${JSON.stringify(base)}, ${node.dimension})`;
        }
        return `H.${binaryHelper}(${left}, ${right}, ${node.dimension})`;
      }
      if (typeof node.opCode === 'number') {
        FES.userError(
          'type error',
          `Unsupported binary operation (${node.opCode}) in the CPU compute fallback.`
        );
      }
      throw new Error(
        `Unsupported operation (${node.opCode}) in the CPU compute fallback.`
      );
    }
    case NodeType.PHI: {
      if (g.tempNames[nodeID] !== undefined) return g.tempNames[nodeID];
      const inputs = (node.dependsOn || []).filter(id => id !== null);
      if (inputs.length > 0) return emitExpression(g, dag, inputs[0]);
      throw new Error(
        'Cannot evaluate an empty phi node in the CPU compute fallback.'
      );
    }
    default:
      throw new Error(
        `Cannot evaluate node type "${node.nodeType}" in the CPU compute fallback.`
      );
  }
}

function bufferNameOf(dag, bufferID, g) {
  const buffer = getNodeDataFromID(dag, bufferID);
  if (
    buffer.nodeType !== NodeType.VARIABLE ||
    !g.stores.has(buffer.identifier)
  ) {
    throw new Error(
      'Storage access must use a buffer from `uniformStorage()` in the CPU compute fallback.'
    );
  }
  return buffer.identifier;
}

function emitArrayRead(g, dag, node, borrowVector = false) {
  const [bufferID, indexID] = node.dependsOn;
  const name = bufferNameOf(dag, bufferID, g);
  const index = emitExpression(g, dag, indexID);
  if (node.identifier) {
    const field = fieldInfo(g, name, node.identifier);
    const readField = FIELD_READ_HELPERS[field.kind];
    if (!readField) {
      throw new Error(
        `Unsupported storage field kind "${field.kind}" in the CPU compute fallback.`
      );
    }
    const helper =
      borrowVector && field.kind === 'vector'
        ? 'readVectorFieldRef'
        : readField;
    return `H.${helper}(__s[${JSON.stringify(name)}], ${index}, ${fieldReference(g, name, node.identifier)})`;
  }
  return `H.readArray(__s[${JSON.stringify(name)}], ${index})`;
}

function emitFunctionCall(g, dag, node) {
  const name = node.identifier;
  // `mix` with a scalar bool selector returns one of its inputs directly, so
  // keep borrowed vector reads from escaping through it.
  const borrowVector = name !== 'mix';
  const args = (node.dependsOn || []).map(dep =>
    emitExpression(g, dag, dep, borrowVector)
  );
  if (name === 'mod' && args.length === 2) {
    return `H.call("mod", [${args.join(', ')}])`;
  }
  if (name === 'atan' && args.length === 2) {
    return `H.call("atan", [${args.join(', ')}])`;
  }
  if (name.startsWith('_p5_push_')) {
    const listName = name.slice('_p5_push_'.length);
    return `H.pushList(__s[${JSON.stringify(listName)}], ${args[0]})`;
  }
  if (name.startsWith('_p5_length_')) {
    const listName = name.slice('_p5_length_'.length);
    return `H.lenList(__s[${JSON.stringify(listName)}])`;
  }
  if (name.startsWith('_p5_pop_')) {
    const listName = name.slice('_p5_pop_'.length);
    return `H.popList(__s[${JSON.stringify(listName)}])`;
  }
  const listBase = name.endsWith('Element')
    ? name.slice(0, -'Element'.length)
    : null;
  if (listBase && g.stores.has(listBase)) {
    const fields = g.fields[listBase] || [];
    return `H.makeStruct([${fields.map(f => JSON.stringify(f.name)).join(', ')}], [${args.join(', ')}])`;
  }
  if (GLSL_TYPE_TO_INFO[name]) {
    const [base, dim] = GLSL_TYPE_TO_INFO[name];
    return `H.vec(${JSON.stringify(base)}, ${dim}, [${args.join(', ')}])`;
  }
  return `H.call(${JSON.stringify(name)}, [${args.join(', ')}])`;
}

function emitDeclaration(g, dag, nodeID) {
  // NOTE: the name is recorded only after the expression is emitted, so the
  // expression can never resolve to its own temporary (`let t = t`).
  const code = emitExpression(g, dag, nodeID);
  const tmp = `${TEMP_PREFIX}${g.nextTempID++}`;
  g.tempNames[nodeID] = tmp;
  return `let ${tmp} = ${code};`;
}

function emitAssignStatement(g, dag, nodeID) {
  const node = getNodeDataFromID(dag, nodeID);
  const targetID = node.dependsOn[0];
  const sourceID = node.dependsOn[1];
  const source = emitExpression(g, dag, sourceID);
  const target = getNodeDataFromID(dag, targetID);
  if (target.nodeType === NodeType.VARIABLE) {
    return `__v[${JSON.stringify(target.identifier)}] = ${source};`;
  }
  if (target.nodeType === NodeType.PHI) {
    if (g.tempNames[targetID] === undefined) {
      throw new Error(
        'Internal error: phi target has no temporary in the CPU backend.'
      );
    }
    return `${g.tempNames[targetID]} = ${source};`;
  }
  if (
    target.nodeType === NodeType.OPERATION &&
    target.opCode === OpCode.Binary.ARRAY_ACCESS
  ) {
    const [bufferID, indexID] = target.dependsOn;
    const name = bufferNameOf(dag, bufferID, g);
    const index = emitExpression(g, dag, indexID);
    if (target.identifier) {
      const field = fieldInfo(g, name, target.identifier);
      const writeField = FIELD_WRITE_HELPERS[field.kind];
      if (!writeField) {
        throw new Error(
          `Unsupported storage field kind "${field.kind}" in the CPU compute fallback.`
        );
      }
      return `H.${writeField}(__s[${JSON.stringify(name)}], ${index}, ${fieldReference(g, name, target.identifier)}, ${source});`;
    }
    return `H.writeArray(__s[${JSON.stringify(name)}], ${index}, ${source});`;
  }
  if (
    target.nodeType === NodeType.OPERATION &&
    target.opCode === OpCode.Unary.SWIZZLE
  ) {
    return emitSwizzleAssign(g, dag, target, source);
  }
  throw new Error(
    `Cannot assign to node type "${target.nodeType}" in the CPU compute fallback.`
  );
}

function emitSwizzleAssign(g, dag, target, source) {
  const parentID = target.dependsOn[0];
  const parent = getNodeDataFromID(dag, parentID);
  const pattern = JSON.stringify(target.swizzle);
  if (parent.nodeType === NodeType.VARIABLE) {
    const name = JSON.stringify(parent.identifier);
    return `__v[${name}] = H.swizSet(__v[${name}], ${pattern}, ${source});`;
  }
  if (
    parent.nodeType === NodeType.OPERATION &&
    parent.opCode === OpCode.Binary.ARRAY_ACCESS
  ) {
    const [bufferID, indexID] = parent.dependsOn;
    const bufferName = bufferNameOf(dag, bufferID, g);
    const index = emitExpression(g, dag, indexID);
    const field = parent.identifier
      ? fieldReference(g, bufferName, parent.identifier)
      : 'null';
    return `H.writeSwiz(__s[${JSON.stringify(bufferName)}], ${index}, ${field}, ${pattern}, ${source});`;
  }
  throw new Error(
    'Cannot assign to a swizzle of a temporary value in the CPU compute fallback.'
  );
}

function emitStatement(g, dag, nodeID) {
  const node = getNodeDataFromID(dag, nodeID);
  const suffix = g.suppressSemicolon ? '' : ';';
  if (node.statementType === StatementType.BREAK) return `break${suffix}`;
  if (node.statementType === StatementType.EMPTY) return suffix;
  if (node.statementType === StatementType.DISCARD) {
    throw new Error('`discard` cannot be used inside a compute shader.');
  }
  if (node.statementType === StatementType.EARLY_RETURN) {
    if (node.dependsOn && node.dependsOn.length > 0) {
      return `return ${emitExpression(g, dag, node.dependsOn[0])}${suffix}`;
    }
    return `return${suffix}`;
  }
  if (node.statementType === StatementType.EXPRESSION) {
    return `${emitExpression(g, dag, node.dependsOn[0])}${suffix}`;
  }
  throw new Error(
    `Unsupported statement type "${node.statementType}" in the CPU compute fallback.`
  );
}

function emitBlockInstructions(g, cpuIR, blockID) {
  const { dag, cfg } = cpuIR;
  for (const nodeID of cfg.blockInstructions[blockID] || []) {
    const nodeType = dag.nodeTypes[nodeID];
    if (shouldCreateTemp(dag, nodeID)) {
      g.write(emitDeclaration(g, dag, nodeID));
    }
    if (nodeType === NodeType.STATEMENT) {
      g.write(emitStatement(g, dag, nodeID));
    }
    if (nodeType === NodeType.ASSIGNMENT) {
      g.write(emitAssignStatement(g, dag, nodeID));
    }
  }
}

function assignPhiNodeValues(g, cpuIR, blockID) {
  const { dag, cfg } = cpuIR;
  for (const successorID of cfg.outgoingEdges[blockID] || []) {
    for (const nodeID of cfg.blockInstructions[successorID] || []) {
      const node = getNodeDataFromID(dag, nodeID);
      if (node.nodeType !== NodeType.PHI) continue;
      const branchIndex = (node.phiBlocks || []).indexOf(blockID);
      if (branchIndex !== -1 && branchIndex < (node.dependsOn || []).length) {
        const sourceID = node.dependsOn[branchIndex];
        const tempName = g.tempNames[nodeID];
        if (tempName && sourceID !== null) {
          g.write(`${tempName} = ${emitExpression(g, dag, sourceID)};`);
        }
      }
    }
  }
}

function matchScopeEnd(sorted, from) {
  let depth = 0;
  for (let i = from; i < sorted.blocks.length; i++) {
    const type = sorted.types[i];
    if (type === BlockType.SCOPE_START) depth += 1;
    if (type === BlockType.SCOPE_END) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  throw new Error('Internal error: unterminated scope in the CPU backend.');
}

// Collect `if`/`else if`/`else` branches starting at `at`: each entry holds
// the condition block (or null for `else`) and the [start, end] range of its
// scoped body within the sorted block list.
function collectBranches(sorted, at) {
  const branches = [];
  let i = at;
  while (i < sorted.blocks.length) {
    const type = sorted.types[i];
    if (type !== BlockType.IF_COND && type !== BlockType.ELSE_COND) break;
    if (
      sorted.blocks[i + 1] === undefined ||
      sorted.types[i + 1] !== BlockType.SCOPE_START
    ) {
      throw new Error(
        'Internal error: expected a scope after a condition in the CPU backend.'
      );
    }
    const end = matchScopeEnd(sorted, i + 1);
    branches.push({ cond: i, start: i + 1, end });
    i = end + 1;
  }
  return branches;
}

function emitRange(g, cpuIR, sorted, at, end) {
  let i = at;
  while (i < end) {
    const blockID = sorted.blocks[i];
    const type = sorted.types[i];
    if (type === BlockType.IF_COND || type === BlockType.ELSE_COND) {
      const branches = collectBranches(sorted, i);
      // Emit `if`/`else if`/`else` exactly like the GLSL backend structures them.
      branches.forEach((branch, index) => {
        if (sorted.types[branch.cond] === BlockType.IF_COND) {
          const condID = cpuIR.cfg.blockConditions[sorted.blocks[branch.cond]];
          const prefix = index === 0 ? 'if' : '} else if';
          g.write(`${prefix} (${emitExpression(g, cpuIR.dag, condID)}) {`);
        } else {
          g.write('} else {');
        }
        g.indent += 1;
        emitRange(g, cpuIR, sorted, branch.start, branch.end + 1);
        g.indent -= 1;
      });
      g.write('}');
      i = branches[branches.length - 1].end + 1;
      continue;
    }
    if (type === BlockType.FOR) {
      i = emitFor(g, cpuIR, sorted, i);
      continue;
    }
    emitBlock(g, cpuIR, sorted, blockID);
    i += 1;
  }
  return i;
}

function emitBlock(g, cpuIR, sorted, blockID) {
  const { dag, cfg } = cpuIR;
  const type = cfg.blockTypes[blockID];
  if (type === BlockType.SCOPE_START) {
    g.write('{');
    g.indent += 1;
    return;
  }
  if (type === BlockType.SCOPE_END) {
    g.indent -= 1;
    g.write('}');
    return;
  }
  if (type === BlockType.BRANCH) {
    for (const nodeID of cfg.blockInstructions[blockID] || []) {
      const node = getNodeDataFromID(dag, nodeID);
      if (node.nodeType !== NodeType.PHI) continue;
      // Phi nodes need their own variables to avoid aliasing inputs.
      const tmp = `${TEMP_PREFIX}${g.nextTempID++}`;
      g.tempNames[nodeID] = tmp;
      g.write(`let ${tmp};`);
    }
  }
  emitBlockInstructions(g, cpuIR, blockID);
  if (type === BlockType.IF_BODY) {
    assignPhiNodeValues(g, cpuIR, blockID);
  }
}

function emitFor(g, cpuIR, sorted, at) {
  const { dag, cfg } = cpuIR;
  const blockID = sorted.blocks[at];
  const instructions = cfg.blockInstructions[blockID] || [];
  const parts = instructions.map(nodeID => {
    const node = getNodeDataFromID(dag, nodeID);
    if (
      node.nodeType === NodeType.STATEMENT &&
      node.statementType === StatementType.EMPTY
    ) {
      return '';
    }
    if (node.nodeType === NodeType.STATEMENT) {
      return emitExpression(g, dag, node.dependsOn[0]);
    }
    const target = getNodeDataFromID(dag, node.dependsOn[0]);
    const source = emitExpression(g, dag, node.dependsOn[1]);
    if (target.nodeType === NodeType.VARIABLE) {
      return `__v[${JSON.stringify(target.identifier)}] = ${source}`;
    }
    if (target.nodeType === NodeType.PHI) {
      if (g.tempNames[node.dependsOn[0]] === undefined) {
        throw new Error(
          'Internal error: phi target has no temporary in the CPU backend.'
        );
      }
      return `${g.tempNames[node.dependsOn[0]]} = ${source}`;
    }
    throw new Error(
      'Only variable assignments are supported in loop headers of the CPU compute fallback.'
    );
  });
  while (parts.length < 3) parts.push('');
  g.write(`for (${parts[0]}; ${parts[1]}; ${parts[2]}) {`);
  g.indent += 1;
  // The loop body is the scoped range right after the FOR block.
  if (sorted.types[at + 1] !== BlockType.SCOPE_START) {
    throw new Error(
      'Internal error: expected a scope after a loop in the CPU backend.'
    );
  }
  const end = matchScopeEnd(sorted, at + 1);
  emitRange(g, cpuIR, sorted, at + 1, end + 1);
  g.indent -= 1;
  g.write('}');
  return end + 1;
}

export function compileCpuComputeHook(cpuIR) {
  const computeHook = cpuIR.hooks.find(h => h.shaderContext === 'compute');
  if (!computeHook) {
    FES.userError(
      'type error',
      'compute() can only be called with a compute shader. ' +
        'Build one with `buildComputeShader()`.'
    );
  }

  const g = {
    indent: 1,
    codeLines: [],
    write(line) {
      this.codeLines.push('  '.repeat(this.indent) + line);
    },
    tempNames: {},
    nextTempID: 0,
    suppressSemicolon: false,
    stores: storageNamesOf(cpuIR),
    scalars: scalarNamesOf(cpuIR),
    fields: fieldsOf(cpuIR)
  };

  const sortedIDs = sortCFG(cpuIR.cfg.outgoingEdges, computeHook.entryBlockID);
  const sorted = {
    blocks: sortedIDs,
    types: sortedIDs.map(id => cpuIR.cfg.blockTypes[id])
  };
  emitRange(g, cpuIR, sorted, 0, sortedIDs.length);
  const { hookType } = computeHook;
  let returnType = null;
  if (hookType.returnType?.typeName?.trim() !== 'void') {
    returnType = hookType.returnType;
  }
  if (returnType) {
    g.write(`return ${emitExpression(g, cpuIR.dag, computeHook.rootNodeID)};`);
  }
  // Field descriptors are constants for this lowered shader. Capture one
  // shared object in the generated function instead of recreating literals on
  // every invocation.
  const fieldConstants = Object.fromEntries(
    Object.entries(g.fields).map(([bufferName, fields]) => [
      bufferName,
      Object.fromEntries(fields.map(field => [field.name, field]))
    ])
  );
  const factory = new Function(
    '__fields',
    `return function (__idx, __s, __u, __v, H) {\n${g.codeLines.join('\n')}\n};`
  )(fieldConstants);
  return factory;
}

function resolveStores(shader) {
  const stores = {};
  for (const [name, initializer] of Object.entries(
    shader.hooks.storageUniforms
  )) {
    const value = initializer instanceof Function ? initializer() : initializer;
    if (value === undefined || value === null) {
      FES.userError(
        'type error',
        `Storage "${name}" has no buffer bound for the CPU compute fallback. ` +
          'Pass a `createStorage()` buffer or a function returning one to `uniformStorage()`.'
      );
    }
    stores[name] = value;
  }
  // `setUniform()` overrides resolved initializers, mirroring the GPU path.
  for (const [name, uniform] of Object.entries(shader.uniforms || {})) {
    const data = uniform._cachedData;
    if (data?._isStorageBuffer || data?._isStorageList) {
      if (data?._isStorageBuffer || data?._isStorageList) {
        stores[name] = data;
      }
    }
  }
  return stores;
}

function toPlainValue(value, dimension) {
  if (value?.isVector) {
    const parts = [value.x, value.y, value.z ?? 0];
    return dimension ? parts.slice(0, dimension) : parts;
  }
  if (value?.isColor) return value._getRGBA();
  if (Array.isArray(value)) return value.map(v => toPlainValue(v));
  return value;
}

function resolveScalars(cpuIR) {
  const scalars = {};
  for (const { name, typeInfo, defaultValue } of cpuIR.uniforms) {
    if (typeInfo.baseType === 'storage') continue;
    if (typeInfo.baseType === 'sampler2D' || typeInfo.baseType === 'sampler') {
      FES.userError(
        'type error',
        'Textures cannot be sampled in the CPU compute fallback. ' +
          'Use the WebGPU renderer for shaders that read textures.'
      );
    }
    const value =
      defaultValue instanceof Function ? defaultValue() : defaultValue;
    scalars[name] = toPlainValue(value, typeInfo.dimension);
  }
  return scalars;
}

// Run a compute shader on the CPU: resolve buffers and uniforms once, then
// execute the compiled iteration function for every index.
export function runCpuCompute(shader, x, y = 1, z = 1) {
  const cpuIR = shader._cpuIR;
  if (!cpuIR) {
    FES.internalError('Missing recorded program for the CPU compute fallback.');
  }
  const dimensions = [x, y, z];
  if (
    !dimensions.every(
      dimension => Number.isInteger(dimension) && dimension >= 0
    )
  ) {
    FES.userError(
      'type error',
      `compute() counts must be non-negative integers. Got (${x}, ${y}, ${z}).`
    );
  }
  const total = x * y * z;

  if (!shader._cpuComputeFn) {
    shader._cpuComputeFn = compileCpuComputeHook(cpuIR);
  }
  const stores = resolveStores(shader);
  const scalars = resolveScalars(cpuIR);
  const pInst = shader._renderer._pInst;
  const helpers = createCpuHelpers(pInst);
  // Storage-list helpers need buffer access plus struct layouts.
  helpers.pushList = (list, value) => listPush(list, value, pInst);
  helpers.popList = list => listPop(list);
  helpers.lenList = list => listLength(list);
  helpers.makeStruct = (fields, args) =>
    Object.fromEntries(fields.map((f, i) => [f, args[i]]));
  helpers.member = (object, key) => {
    if (object !== null && typeof object === 'object' && key in object) {
      return object[key];
    }
    FES.internalError(
      `Cannot read property "${key}" in the CPU compute fallback.`
    );
  };
  for (let flat = 0; flat < total; flat++) {
    const index = [
      flat % x,
      Math.floor(flat / x) % Math.max(y, 1),
      Math.floor(flat / (x * Math.max(y, 1)))
    ];
    helpers.state.index = index;
    helpers.state.randomCalls = 0;
    shader._cpuComputeFn(index, stores, scalars, {}, helpers);
  }

  // Mark every bound store mutated so render-path data textures re-upload.
  for (const store of Object.values(stores)) {
    if (store !== null && typeof store === 'object') {
      store._cpuVersion = (store._cpuVersion | 0) + 1;
    }
  }
}

function listLength(list) {
  if (list === null || typeof list !== 'object' || !list._isStorageList) {
    FES.userError(
      'type error',
      '`length` can only be read on a `createStorageList()` list.'
    );
  }
  return list.items.length;
}

function listPush(list, value, pInst) {
  if (list === null || typeof list !== 'object' || !list._isStorageList) {
    FES.userError(
      'type error',
      '`push()` can only be used on a `createStorageList()` list.'
    );
  }
  list.push(convertPushedValue(list, value, pInst));
}

function listPop(list) {
  if (list === null || typeof list !== 'object' || !list._isStorageList) {
    FES.userError(
      'type error',
      '`pop()` can only be used on a `createStorageList()` list.'
    );
  }
  if (list.items.length === 0) {
    FES.userError('type error', '`pop()` called on an empty storage list.');
  }
  return list.items.pop();
}

function convertPushedValue(list, value, pInst) {
  if (!list._schema) {
    if (typeof value !== 'number') {
      FES.userError('type error', 'Float StorageList.push() expects a number');
    }
    return value;
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    FES.userError(
      'type error',
      'StorageList.push() expects a plain object matching the list schema.'
    );
  }
  const out = {};
  for (const field of list._schema.fields) {
    const fieldValue = value[field.name];
    if (fieldValue === undefined) {
      FES.userError(
        'type error',
        `StorageList.push() is missing field "${field.name}".`
      );
    }
    out[field.name] = convertFieldForStore(field, fieldValue, pInst);
  }
  return out;
}

function convertFieldForStore(field, value, pInst) {
  if (field.kind === 'vector') {
    if (value?.isVector) return value;
    const parts = Array.isArray(value) ? value : [value];
    return pInst.createVector(
      ...Array.from({ length: field.dim }, (_, i) => parts[i] ?? 0)
    );
  }
  if (field.kind === 'color') {
    if (value?.isColor) return value;
    return pInst.color(value[0], value[1], value[2], value[3]);
  }
  if (field.dim > 1) {
    return Array.isArray(value) ? value.slice(0, field.dim) : [value];
  }
  return Number(value);
}
