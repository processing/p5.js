import * as build from './ir_builders';
import {
  OperatorTable,
  BlockType,
  DataType,
  BaseType,
  structType,
  isStructType,
  StatementType,
  NodeType,
  OpCode,
  HOOK_PARAM_PREFIX
  // isNativeType
} from './ir_types';
import { strandsBuiltinFunctions } from './strands_builtins';
import { StrandsConditional } from './strands_conditionals';
import { StrandsFor } from './strands_for';
import { buildTernary } from './strands_ternary';
import * as CFG from './ir_cfg';
import * as DAG from './ir_dag';
import * as FES from './strands_FES'
import { getNodeDataFromID } from './ir_dag'
import { StrandsNode, createStrandsNode } from './strands_node'
import { installTransformAPI } from './strands_transform'
import {
  getOrCreateInternalShaderName,
  isReservedStrandsName,
  STRANDS_INTERNAL_NAME_PREFIX
} from './strands_names';
import { Color } from '../color/p5.Color';
import {
  RGB,
  RGBP3,
  HSB,
  HSL,
  HWB,
  LAB,
  LCH,
  OKLAB,
  OKLCH
} from '../color/color_constants';

// The color modes strands can convert in the shader. Inside strands they're
// numbers, so they also work in expressions like colorMode(cond ? RGB : HSB)
const STRANDS_COLOR_MODES = [RGB, HSB, HSL];

const BUILTIN_GLOBAL_SPECS = {
  width: { typeInfo: DataType.float1, get: p => p.width },
  height: { typeInfo: DataType.float1, get: p => p.height },
  mouseX: { typeInfo: DataType.float1, get: p => p.mouseX },
  mouseY: { typeInfo: DataType.float1, get: p => p.mouseY },
  pmouseX: { typeInfo: DataType.float1, get: p => p.pmouseX },
  pmouseY: { typeInfo: DataType.float1, get: p => p.pmouseY },
  winMouseX: { typeInfo: DataType.float1, get: p => p.winMouseX },
  winMouseY: { typeInfo: DataType.float1, get: p => p.winMouseY },
  pwinMouseX: { typeInfo: DataType.float1, get: p => p.pwinMouseX },
  pwinMouseY: { typeInfo: DataType.float1, get: p => p.pwinMouseY },
  frameCount: { typeInfo: DataType.float1, get: p => p.frameCount },
  deltaTime: { typeInfo: DataType.float1, get: p => p.deltaTime },
  displayWidth: { typeInfo: DataType.float1, get: p => p.displayWidth },
  displayHeight: { typeInfo: DataType.float1, get: p => p.displayHeight },
  windowWidth: { typeInfo: DataType.float1, get: p => p.windowWidth },
  windowHeight: { typeInfo: DataType.float1, get: p => p.windowHeight },
  mouseIsPressed: { typeInfo: DataType.bool1, get: p => p.mouseIsPressed }
};

function _getBuiltinGlobalsCache(strandsContext) {
  if (
    !strandsContext._builtinGlobals ||
    strandsContext._builtinGlobals.dag !== strandsContext.dag
  ) {
    strandsContext._builtinGlobals = {
      dag: strandsContext.dag,
      nodes: new Map(),
      uniformsAdded: new Set()
    };
  }
  // return the cache
  return strandsContext._builtinGlobals;
}

function getOrCreateUniformNode(
  strandsContext,
  uniformName,
  typeInfo,
  defaultValueFn
) {
  const cache = _getBuiltinGlobalsCache(strandsContext);

  const cached = cache.nodes.get(uniformName);
  if (cached) return cached;

  if (!cache.uniformsAdded.has(uniformName)) {
    cache.uniformsAdded.add(uniformName);
    strandsContext.uniforms.push({
      name: uniformName,
      typeInfo,
      defaultValue: defaultValueFn
    });
  }

  const { id, dimension } = build.variableNode(
    strandsContext,
    typeInfo,
    uniformName
  );
  const node = createStrandsNode(id, dimension, strandsContext);
  cache.nodes.set(uniformName, node);
  return node;
}

function getBuiltinGlobalNode(strandsContext, name) {
  const spec = BUILTIN_GLOBAL_SPECS[name];
  if (!spec) return null;

  const uniformName = `_p5_global_${name}`;
  const instance =
    strandsContext.renderer?._pInst || strandsContext.p5?.instance;

  const node = getOrCreateUniformNode(
    strandsContext,
    uniformName,
    spec.typeInfo,
    () => {
      return instance ? spec.get(instance) : undefined;
    }
  );

  node._originalBuiltinName = name;
  return node;
}

function installBuiltinGlobalAccessors(strandsContext) {
  if (strandsContext._builtinGlobalsAccessorsInstalled) return;

  const getRuntimeP5Instance = () =>
    strandsContext.renderer?._pInst || strandsContext.p5?.instance;

  for (const name of Object.keys(BUILTIN_GLOBAL_SPECS)) {
    const spec = BUILTIN_GLOBAL_SPECS[name];
    const backingKey = `_strands_${name}`;

    // Define on window for global mode only
    const inst = getRuntimeP5Instance();
    if (inst?._isGlobal) {
      Object.defineProperty(window, name, {
        get: () => {
          if (strandsContext.active) {
            return getBuiltinGlobalNode(strandsContext, name);
          }
          const inst = getRuntimeP5Instance();
          return spec.get(inst);
        },
        configurable: true
      });
    }

    // Capture original descriptor (held in closure for the getter to delegate to)
    const originalProtoDesc = Object.getOwnPropertyDescriptor(
      strandsContext.p5.prototype,
      name
    );

    // Define on p5.prototype for instance mode
    Object.defineProperty(strandsContext.p5.prototype, name, {
      get: function () {
        if (strandsContext.active) {
          return getBuiltinGlobalNode(strandsContext, name);
        }
        // If our setter stored a value on this instance, return it
        if (Object.prototype.hasOwnProperty.call(this, backingKey)) {
          return this[backingKey];
        }
        // Delegate to original getter (e.g. width -> this._renderer?.width)
        if (originalProtoDesc?.get) {
          return originalProtoDesc.get.call(this);
        }
        // Fall back to original value for data properties (like mouseX)
        return originalProtoDesc?.value;
      },
      set: function (val) {
        this[backingKey] = val;
      },
      configurable: true
    });

    // Define on p5.Graphics.prototype for graphics mode
    const GraphicsProto = strandsContext.p5?.Graphics?.prototype;
    if (GraphicsProto) {
      const originalDesc = Object.getOwnPropertyDescriptor(GraphicsProto, name);

      Object.defineProperty(GraphicsProto, name, {
        get: function () {
          if (strandsContext.active) {
            return getBuiltinGlobalNode(strandsContext, name);
          }
          // Delegate to original getter if it exists (class-level getters like width, deltaTime)
          if (originalDesc?.get) {
            return originalDesc.get.call(this);
          }
          return this[backingKey];
        },
        set: function (val) {
          if (originalDesc?.set) {
            originalDesc.set.call(this, val);
          } else {
            this[backingKey] = val;
          }
        },
        configurable: true
      });
    }
  }
  strandsContext._builtinGlobalsAccessorsInstalled = true;
}

function installColorModeConstants(strandsContext, fn) {
  for (const [name, mode] of Object.entries({ RGB, HSB, HSL })) {
    augmentFnTemporary(
      fn,
      strandsContext,
      name,
      STRANDS_COLOR_MODES.indexOf(mode)
    );
  }
}

function installInstanceIndexAccessor(strandsContext) {
  if (strandsContext._instanceIndexAccessorInstalled) return;

  const getRuntimeP5Instance = () =>
    strandsContext.renderer?._pInst || strandsContext.p5?.instance;

  const instanceIndexGetter = function () {
    if (strandsContext.active) {
      const node = build.variableNode(
        strandsContext,
        { baseType: BaseType.INT, dimension: 1 },
        strandsContext.backend.instanceIdReference()
      );
      return createStrandsNode(node.id, node.dimension, strandsContext);
    }
    return undefined;
  };

  const inst = getRuntimeP5Instance();
  if (inst?._isGlobal) {
    Object.defineProperty(window, 'instanceIndex', {
      get: instanceIndexGetter,
      configurable: true
    });
  }

  Object.defineProperty(strandsContext.p5.prototype, 'instanceIndex', {
    get: instanceIndexGetter,
    configurable: true
  });

  const GraphicsProto = strandsContext.p5?.Graphics?.prototype;
  if (GraphicsProto) {
    Object.defineProperty(GraphicsProto, 'instanceIndex', {
      get: instanceIndexGetter,
      configurable: true
    });
  }

  strandsContext._instanceIndexAccessorInstalled = true;
}

//////////////////////////////////////////////
// Prototype mirroring helpers
//////////////////////////////////////////////

/*
 * Permanently augment both p5.prototype (fn) and p5.Graphics.prototype
 * with a strands function. Overwrites unconditionally - strands wrappers
 * are the correct dual mode implementation.
 */
function augmentFn(fn, p5, name, value) {
  fn[name] = value;
  const GraphicsProto = p5?.Graphics?.prototype;
  if (GraphicsProto) {
    GraphicsProto[name] = value;
  }
}

// Install a temporary hook on the global, sketch and graphics APIs.
function augmentFnTemporary(fn, strandsContext, name, value) {
  installTemporaryProperty(strandsContext, window, name, value);
  installTemporaryProperty(strandsContext, fn, name, value);
  const GraphicsProto = strandsContext.p5?.Graphics?.prototype;
  if (GraphicsProto) {
    installTemporaryProperty(strandsContext, GraphicsProto, name, value);
  }
}

// Save the own descriptor and replace the property without invoking setters.
// Reject properties that cannot be redefined or assigned.
export function installTemporaryProperty(strandsContext, target, name, value) {
  const descriptor = Object.getOwnPropertyDescriptor(target, name);
  const assignable = descriptor && 'value' in descriptor && descriptor.writable;
  if (descriptor && !descriptor.configurable && !assignable) {
    throw new TypeError(
      `p5.strands can't temporarily replace "${String(name)}": the existing property can't be changed.`
    );
  }
  strandsContext.tempProps.push({ target, name, descriptor });
  if (!descriptor || descriptor.configurable) {
    Object.defineProperty(target, name, {
      value,
      writable: true,
      enumerable: descriptor ? descriptor.enumerable : true,
      configurable: true
    });
  } else {
    target[name] = value;
  }
}

// Restore newest first, attempting every entry. Return errors so cleanup
// does not replace an error from the build.
export function restoreTemporaryProperties(strandsContext) {
  const entries = strandsContext.tempProps;
  strandsContext.tempProps = [];
  const errors = [];
  for (let i = entries.length - 1; i >= 0; i--) {
    const { target, name, descriptor } = entries[i];
    try {
      if (!descriptor) {
        delete target[name];
      } else if (descriptor.configurable) {
        Object.defineProperty(target, name, descriptor);
      } else {
        target[name] = descriptor.value;
      }
    } catch (e) {
      errors.push(e);
    }
  }
  return errors;
}

/**
 * Validates a shader variable name to ensure it does not use reserved prefixes.
 *
 * @private
 * @param {Object} strandsContext The strands context object to use for name map lookup.
 * @param {string} name The shader variable name to validate.
 * @param {string} apiName The name of the API function calling this validation. Used for FES error message generation.
 * @return {void} Throws an error if the name is invalid, otherwise returns silently
 */
function validateShaderName(strandsContext, name, apiName) {
  if (typeof name !== 'string') return;
  if (strandsContext.shaderNameMap?.internalToExternal?.[name]) return;
  if (isReservedStrandsName(name)) {
    FES.userError(
      'parameter validation error',
      `${apiName}("${name}") uses the reserved internal p5.strands prefix "${STRANDS_INTERNAL_NAME_PREFIX}". ` +
        'or the reserved "gl_" prefix. Please choose a different explicit shader name.'
    );
  }
}

/**
 * Resolves a shader variable name to its internal representation with validation.
 *
 * If the internal name does not exist yet, it will be created and stored
 * in the shaderNameMap for future reference.
 *
 * @private
 * @param {Object} strandsContext The strands context object to use for name map lookup.
 * @param {string} name The shader variable name to resolve.
 * @param {string} apiName The name of the API function calling this resolution. Used for FES error message generation.
 * @return {string} The internal shader variable name.
 */
function resolveShaderName(strandsContext, name, apiName) {
  if (typeof name !== 'string') return name;
  if (strandsContext.shaderNameMap?.internalToExternal?.[name]) {
    return name;
  }

  validateShaderName(strandsContext, name, apiName);
  return getOrCreateInternalShaderName(
    strandsContext.shaderNameMap,
    strandsContext.shaderNameState,
    name
  );
}

//////////////////////////////////////////////
// User nodes
//////////////////////////////////////////////
export function initGlobalStrandsAPI(p5, fn, strandsContext) {
  // We augment the strands node with operations programatically
  // this means methods like .add, .sub, etc can be chained
  for (const { name, arity, opCode } of OperatorTable) {
    if (arity === 'binary') {
      StrandsNode.prototype[name] = function (...right) {
        const { id, dimension } = build.binaryOpNode(
          strandsContext,
          this,
          right,
          opCode
        );
        return createStrandsNode(id, dimension, strandsContext);
      };
    }
    if (arity === 'unary') {
      p5[name] = function (nodeOrValue) {
        const { id, dimension } = build.unaryOpNode(
          strandsContext,
          nodeOrValue,
          opCode
        );
        return createStrandsNode(id, dimension, strandsContext);
      };
    }
  }

  // `a ** b` is transpiled to `a.pow(b)`. Build a pow() function call rather
  // than a binary operator, since GLSL and WGSL have no ** operator.
  StrandsNode.prototype.pow = function (exponent) {
    const { id, dimension } = build.functionCallNode(
      strandsContext,
      'pow',
      [this, exponent]
    );
    return createStrandsNode(id, dimension, strandsContext);
  };
  //////////////////////////////////////////////
  // Unique Functions
  //////////////////////////////////////////////
  augmentFn(fn, p5, 'discard', function () {
    build.statementNode(strandsContext, StatementType.DISCARD);
  });
  // Early exits would skip helper-state writes at the end of the loop.
  // The generated loop-exit break bypasses this check.
  function rejectLoopExitWithHelpers(statement) {
    if (
      strandsContext.loopPhase === 'body' &&
      strandsContext.stateScope?.records.length > 0
    ) {
      FES.userError(
        'scope error',
        `${statement} can't be used inside a for loop body while registered Strands helpers exist in this hook.`
      );
    }
  }
  augmentFn(fn, p5, 'break', function (carriedValues = {}) {
    rejectLoopExitWithHelpers('break');
    strandsContext.activeLoop?.commitCarriedValues(carriedValues);
    build.statementNode(strandsContext, StatementType.BREAK);
  });
  p5.break = fn.break;
  augmentFn(fn, p5, 'instanceID', function () {
    const node = build.variableNode(
      strandsContext,
      { baseType: BaseType.INT, dimension: 1 },
      strandsContext.backend.instanceIdReference()
    );
    return createStrandsNode(node.id, node.dimension, strandsContext);
  });
  // Internal methods use p5 static methods; user-facing methods use fn.
  // Some methods need to be used by both.
  p5.strandsIf = function (conditionNode, ifBody) {
    return new StrandsConditional(strandsContext, conditionNode, ifBody);
  };
  augmentFn(fn, p5, 'strandsIf', p5.strandsIf);
  p5.strandsFor = function (
    initialCb,
    conditionCb,
    updateCb,
    bodyCb,
    initialVars
  ) {
    return new StrandsFor(
      strandsContext,
      initialCb,
      conditionCb,
      updateCb,
      bodyCb,
      initialVars
    ).build();
  };
  augmentFn(fn, p5, 'strandsFor', p5.strandsFor);
  p5.strandsTernary = function (condition, ifTrue, ifFalse) {
    return buildTernary(strandsContext, condition, ifTrue, ifFalse);
  };
  augmentFn(fn, p5, 'strandsTernary', p5.strandsTernary);
  // Both sides are built; allow helper reads here, but reject updates.
  p5.strandsOperand = function (operator, operand) {
    const previousOperand = strandsContext.expressionOperand;
    strandsContext.expressionOperand = operator;
    try {
      return operand();
    } finally {
      strandsContext.expressionOperand = previousOperand;
    }
  };
  function rejectInExpressionOperand(subject) {
    const operator = strandsContext.expressionOperand;
    if (operator) {
      const where =
        operator === '?:'
          ? 'a branch of a ?: expression'
          : `an operand of ${operator}`;
      FES.userError(
        'scope error',
        `${subject} can't be used inside ${where}. Use it in its own statement before the expression.`
      );
    }
  }
  p5.strandsEarlyReturn = function (value) {
    const { dag, cfg } = strandsContext;

    // Ensure we're inside a hook
    if (!strandsContext.activeHook) {
      throw new Error(
        'strandsEarlyReturn can only be used inside a hook callback'
      );
    }
    rejectLoopExitWithHelpers('An early return');

    // Convert value to a StrandsNode if it isn't already
    const valueNode = value?.isStrandsNode ? value : p5.strandsNode(value);

    // Create a new CFG block for the early return
    const earlyReturnBlockID = CFG.createBasicBlock(cfg, BlockType.DEFAULT);
    CFG.addEdge(cfg, cfg.currentBlock, earlyReturnBlockID);
    CFG.pushBlock(cfg, earlyReturnBlockID);

    // Create the early return statement node
    const nodeData = DAG.createNodeData({
      nodeType: NodeType.STATEMENT,
      statementType: StatementType.EARLY_RETURN,
      dependsOn: value !== undefined ? [valueNode.id] : []
    });
    const earlyReturnID = DAG.getOrCreateNode(dag, nodeData);
    CFG.recordInBasicBlock(cfg, cfg.currentBlock, earlyReturnID);

    // Add the value to the hook's earlyReturns array for later type checking
    strandsContext.activeHook.earlyReturns.push({ earlyReturnID, valueNode });

    CFG.popBlock(cfg);

    return valueNode;
  };
  augmentFn(fn, p5, 'strandsEarlyReturn', p5.strandsEarlyReturn);
  p5.strandsNode = function (...args) {
    if (args.length === 1 && args[0] instanceof StrandsNode) {
      return args[0];
    }
    if (args.length > 4) {
      FES.userError(
        'type error',
        "It looks like you've tried to construct a p5.strands node implicitly, with more than 4 components. This is currently not supported."
      );
    }
    // Filter out undefined/null values
    const flatArgs = args.flat();
    const definedArgs = flatArgs.filter(a => a !== undefined && a !== null);

    // If all args are undefined, this is likely a `let myVar` at the
    // start of an if statement and it will be assigned within the branches.
    // For that, we use an assign-on-use node, meaning we'll take the type of the
    // values assigned to it.
    if (definedArgs.length === 0) {
      const { id, dimension } = build.primitiveConstructorNode(
        strandsContext,
        { baseType: BaseType.ASSIGN_ON_USE, dimension: null },
        [0]
      );
      return createStrandsNode(id, dimension, strandsContext);
    }

    const { id, dimension } = build.primitiveConstructorNode(
      strandsContext,
      { baseType: BaseType.FLOAT, dimension: null },
      definedArgs
    );
    return createStrandsNode(id, dimension, strandsContext); //new StrandsNode(id, dimension, strandsContext);
  };
  // Addon API; see "Helper state for addons" in contributor_docs/p5.strands.md.
  p5.registerStrandsState = function (name, spec) {
    if (typeof name !== 'string') {
      FES.userError(
        'type error',
        'registerStrandsState expects a string name.'
      );
    }

    const isRecord = value =>
      value !== null && typeof value === 'object' && !Array.isArray(value);

    if (!isRecord(spec) || typeof spec.init !== 'function') {
      FES.userError(
        'type error',
        'registerStrandsState expects an object with an init function.'
      );
    }

    for (const group of ['update', 'read']) {
      const methods = spec[group];
      if (!isRecord(methods)) {
        FES.userError(
          'type error',
          `registerStrandsState expects ${group} to be an object of functions.`
        );
      }
      for (const [method, callback] of Object.entries(methods)) {
        if (typeof callback !== 'function') {
          FES.userError(
            'type error',
            `registerStrandsState ${group}.${method} must be a function.`
          );
        }
      }
    }

    for (const method of Object.keys(spec.update)) {
      if (Object.prototype.hasOwnProperty.call(spec.read, method)) {
        FES.userError(
          'type error',
          `registerStrandsState cannot use "${method}" in both update and read.`
        );
      }
    }
    for (const group of ['update', 'read']) {
      if (Object.prototype.hasOwnProperty.call(spec[group], '_installGlobal')) {
        FES.userError(
          'type error',
          'registerStrandsState reserves "_installGlobal" for every helper, so it cannot be a method name.'
        );
      }
      // An installed push/pop would hide, and could recurse into, the stack.
      for (const method of ['push', 'pop']) {
        if (Object.prototype.hasOwnProperty.call(spec[group], method)) {
          FES.userError(
            'type error',
            `registerStrandsState reserves "${method}" for saving and restoring helper state, so it cannot be a method name.`
          );
        }
      }
      // The transpiler rewrites .set() calls inside if/for as hook setters.
      if (Object.prototype.hasOwnProperty.call(spec[group], 'set')) {
        FES.userError(
          'type error',
          'registerStrandsState reserves "set" because p5.strands treats .set() inside if and for as a hook setter, so it cannot be a method name.'
        );
      }
    }

    // Types that branch and loop variables can hold in both backends.
    const isStateType = (baseType, dimension) =>
      [BaseType.FLOAT, BaseType.INT, BaseType.BOOL].includes(baseType)
        ? [1, 2, 3, 4].includes(dimension)
        : baseType === BaseType.MAT && [2, 3, 4].includes(dimension);

    // Read fields once so getters cannot change values after validation.
    // Updates must match the existing slot names, types and dimensions.
    function readState(state, slots) {
      const groups = isRecord(state)
        ? { scoped: state.scoped, global: state.global }
        : null;
      if (!groups || !isRecord(groups.scoped) || !isRecord(groups.global)) {
        FES.userError(
          'type error',
          `${name} state must have scoped and global objects of fields.`
        );
      }

      const fields = ['scoped', 'global'].flatMap(group =>
        Object.entries(groups[group]).map(([field, value]) => ({
          group,
          field,
          value
        }))
      );
      if (fields.length === 0) {
        FES.userError(
          'type error',
          `${name} state needs at least one scoped or global field.`
        );
      }

      return fields.map(({ group, field, value }) => {
        if (
          !(value instanceof StrandsNode) ||
          value.strandsContext !== strandsContext
        ) {
          FES.userError(
            'type error',
            `${name}.${group}.${field} must be a Strands node from this context.`
          );
        }

        // Use the graph's type, which has no float fallback for other nodes.
        const { baseType, dimension } = DAG.extractNodeTypeInfo(
          strandsContext.dag,
          value.id
        );
        if (!isStateType(baseType, dimension)) {
          FES.userError(
            'type error',
            `${name}.${group}.${field} must be a float, int or bool scalar or vector, or a mat2, mat3 or mat4.`
          );
        }
        const expected = slots?.find(
          slot => slot.group === group && slot.name === field
        );
        if (
          slots && (
            !expected ||
            fields.length !== slots.length ||
            baseType !== expected.baseType ||
            dimension !== expected.dimension
          )
        ) {
          FES.userError(
            'type error',
            `${name} updates must return the same fields as init, with the same types and sizes.`
          );
        }

        return { group, name: field, baseType, dimension, valueId: value.id };
      });
    }

    const initialize = spec.init;
    const updateMethods = Object.entries(spec.update);
    const readMethods = Object.entries(spec.read);
    return function (...args) {
      const scope = strandsContext.stateScope;
      if (!strandsContext.active || !scope) {
        FES.userError(
          'scope error',
          `${name} must be created inside an active Strands hook.`
        );
      }
      if (strandsContext.conditionalDepth > 0) {
        FES.userError(
          'scope error',
          `${name} must be created before an if/else, not inside one of its branches.`
        );
      }
      if (strandsContext.loopPhase) {
        FES.userError(
          'scope error',
          `${name} must be created before a for loop, not inside it.`
        );
      }
      rejectInExpressionOperand(name);

      const sketch = this;
      const initialized = initialize.call(sketch, ...args);
      if (!isRecord(initialized)) {
        FES.userError(
          'type error',
          `${name} init must return an object containing config and state.`
        );
      }

      // Each slot is one field's bookkeeping key and current DAG id.
      const record = {
        scope,
        config: initialized.config,
        slots: readState(initialized.state)
      };
      const helper = Object.create(null);

      function assertScope() {
        if (
          !strandsContext.active ||
          record.scope !== strandsContext.stateScope
        ) {
          FES.userError(
            'scope error',
            `${name} helper must be used in the hook invocation that created it.`
          );
        }
        if (strandsContext.loopPhase === 'header') {
          FES.userError(
            'scope error',
            `${name} helper can only be used in a for loop's body, not its initializer, condition or update.`
          );
        }
      }

      function callbackState() {
        // Null-prototype groups, so a field named __proto__ is an own field.
        const state = {
          scoped: Object.create(null),
          global: Object.create(null)
        };
        for (const slot of record.slots) {
          state[slot.group][slot.name] = createStrandsNode(
            slot.valueId,
            slot.dimension,
            strandsContext
          );
        }
        return state;
      }

      for (const [method, callback] of updateMethods) {
        helper[method] = function (...methodArgs) {
          assertScope();
          rejectInExpressionOperand(`${name} helper`);
          const nextState = callback.call(
            sketch,
            callbackState(),
            record.config,
            ...methodArgs
          );
          const nextSlots = readState(nextState, record.slots);
          for (const slot of record.slots) {
            slot.valueId = nextSlots.find(
              next => next.group === slot.group && next.name === slot.name
            ).valueId;
          }
          return helper;
        };
      }

      for (const [method, callback] of readMethods) {
        helper[method] = function (...methodArgs) {
          assertScope();
          return callback.call(
            sketch,
            callbackState(),
            record.config,
            ...methodArgs
          );
        };
      }

      // Expose helper methods for this build; the install journal restores them.
      helper._installGlobal = function () {
        assertScope();
        if (strandsContext.conditionalDepth > 0 || strandsContext.loopPhase) {
          FES.userError(
            'scope error',
            `${name} helper's methods must be installed before an if/else or for loop, not inside one.`
          );
        }
        rejectInExpressionOperand(`${name} helper`);
        for (const [method] of [...updateMethods, ...readMethods]) {
          augmentFnTemporary(fn, strandsContext, method, helper[method]);
        }
        return helper;
      };

      scope.records.push(record);
      return helper;
    };
  };

  // During a build, push()/pop() save and restore helpers' scoped fields
  // per hook instead of drawing state, leaving global fields alone.
  // Branches and loop bodies must balance their own pushes and pops.
  function stateStackScope(operation) {
    const scope = strandsContext.stateScope;
    if (!strandsContext.active || !scope) {
      FES.userError(
        'scope error',
        `${operation}() must be called inside an active Strands hook.`
      );
    }
    if (strandsContext.loopPhase === 'header') {
      FES.userError(
        'scope error',
        `${operation}() can only be used in a for loop's body, not its initializer, condition or update.`
      );
    }
    rejectInExpressionOperand(`${operation}()`);
    return scope;
  }
  const originalPush = fn.push;
  augmentFn(fn, p5, 'push', function (...args) {
    if (!strandsContext.active) {
      return originalPush.apply(this, args);
    }
    const scope = stateStackScope('push');
    const frame = new Map();
    for (const record of scope.records) {
      for (const slot of record.slots) {
        if (slot.group === 'scoped') {
          frame.set(slot, slot.valueId);
        }
      }
    }
    scope.stack.push(frame);
  });
  const originalPop = fn.pop;
  augmentFn(fn, p5, 'pop', function (...args) {
    if (!strandsContext.active) {
      return originalPop.apply(this, args);
    }
    const scope = stateStackScope('pop');
    if (scope.stack.length === 0) {
      FES.userError(
        'scope error',
        'pop() has no matching push().'
      );
    }
    if (scope.stack.length <= scope.stackFloor) {
      FES.userError(
        'scope error',
        "pop() can't pop a push() made outside the current if/else branch or for loop body."
      );
    }
    for (const [slot, valueId] of scope.stack.pop()) {
      slot.valueId = valueId;
    }
  });

  //////////////////////////////////////////////
  // Builtins, uniforms, variable constructors
  //////////////////////////////////////////////
  for (const [functionName, overrides] of Object.entries(
    strandsBuiltinFunctions
  )) {
    const isp5Function = overrides[0].isp5Function;
    if (isp5Function) {
      const originalFn = fn[functionName];
      augmentFn(fn, p5, functionName, function (...args) {
        if (strandsContext.active) {
          const { id, dimension } = build.functionCallNode(
            strandsContext,
            functionName,
            args
          );
          return createStrandsNode(id, dimension, strandsContext);
        } else {
          return originalFn.apply(this, args);
        }
      });
    } else {
      augmentFn(fn, p5, functionName, function (...args) {
        if (strandsContext.active) {
          const { id, dimension } = build.functionCallNode(
            strandsContext,
            functionName,
            args
          );
          return createStrandsNode(id, dimension, strandsContext);
        } else {
          p5.FES
            .log`It looks like you've called ${functionName} outside of a shader's modify() function.`();
        }
      });
    }
  }

  // Alias lerp to GLSL mix in strands context
  const originalLerp = fn.lerp;
  augmentFn(fn, p5, 'lerp', function (...args) {
    if (strandsContext.active) {
      return this.mix(...args);
    } else {
      return originalLerp.apply(this, args);
    }
  });

  const originalMap = fn.map;
  augmentFn(fn, p5, 'map', function (...args) {
    if (!strandsContext.active) {
      return originalMap.apply(this, args);
    }
    const [n, start1, stop1, start2, stop2, withinBounds] = args;
    const nNode = p5.strandsNode(n);
    const start1Node = p5.strandsNode(start1);
    const stop1Node = p5.strandsNode(stop1);
    const t = nNode.sub(start1Node).div(stop1Node.sub(start1Node));
    const result = this.mix(start2, stop2, t);
    if (withinBounds) {
      return this.clamp(
        result,
        this.min(start2, stop2),
        this.max(start2, stop2)
      );
    }
    return result;
  });

  const originalConstrain = fn.constrain;
  augmentFn(fn, p5, 'constrain', function (n, low, high) {
    if (!strandsContext.active) {
      return originalConstrain.apply(this, arguments);
    }
    // Match CPU constrain(): Math.max(Math.min(n, high), low)
    return this.max(this.min(n, high), low);
  });

  const originalDist = fn.dist;
  augmentFn(fn, p5, 'dist', function (...args) {
    if (!strandsContext.active) {
      return originalDist.apply(this, args);
    }
    // Vector support (matches GLSL distance(a, b))
    if (args.length === 2) {
      return this.distance(args[0], args[1]);
    }
    // 2D support
    if (args.length === 4) {
      return this.distance(
        this.vec2(args[0], args[1]),
        this.vec2(args[2], args[3])
      );
    }
    // 3D support
    if (args.length === 6) {
      return this.distance(
        this.vec3(args[0], args[1], args[2]),
        this.vec3(args[3], args[4], args[5])
      );
    }
    p5.FES
      .log`It looks like you've called dist() with ${args.length} arguments. In strands, dist() expects 2 (vectors), 4 (2D), or 6 (3D) arguments.`();
  });

  const originalMag = fn.mag;
  augmentFn(fn, p5, 'mag', function (x, y) {
    if (!strandsContext.active) {
      return originalMag.apply(this, arguments);
    }
    return this.length(this.vec2(x, y));
  });

  const originalNorm = fn.norm;
  augmentFn(fn, p5, 'norm', function (n, start, stop) {
    if (!strandsContext.active) {
      return originalNorm.apply(this, arguments);
    }
    return this.map(n, start, stop, 0, 1);
  });

  const originalSq = fn.sq;
  augmentFn(fn, p5, 'sq', function (n) {
    if (!strandsContext.active) {
      return originalSq.apply(this, arguments);
    }
    const nNode = p5.strandsNode(n);
    return nNode.mult(nNode);
  });

  // Like noiseDetail(), colorMode() in strands only applies to this shader
  const getStrandsColorMode = instance => ({
    mode: strandsContext._colorMode ?? instance._renderer.states.colorMode,
    maxes: strandsContext._colorMaxes ?? instance._renderer.states.colorMaxes
  });

  const originalColorMode = fn.colorMode;
  augmentFn(fn, p5, 'colorMode', function (mode, max1, max2, max3, maxA) {
    if (!strandsContext.active) {
      return originalColorMode.apply(this, arguments);
    }
    if (typeof mode === 'number') {
      mode = STRANDS_COLOR_MODES[mode];
    }
    if (
      mode?.isStrandsNode ||
      [RGB, RGBP3, HSB, HSL, HWB, LAB, LCH, OKLAB, OKLCH].includes(mode)
    ) {
      if ([max1, max2, max3, maxA].some(max => max?.isStrandsNode)) {
        FES.userError(
          'type error',
          'colorMode() in p5.strands needs plain numbers for its ranges, not shader values.'
        );
      }
      // Same as core colorMode(), but saved on the strands context. A mode
      // picked in the shader could be any of them, so it sets each one's ranges
      const colorMaxes = getStrandsColorMode(this).maxes.clone();
      for (const m of mode?.isStrandsNode ? STRANDS_COLOR_MODES : [mode]) {
        const maxes = colorMaxes[m];
        if (arguments.length === 2) {
          maxes[0] = max1;
          maxes[1] = max1;
          maxes[2] = max1;
          maxes[3] = max1;
        } else if (arguments.length === 4) {
          maxes[0] = max1;
          maxes[1] = max2;
          maxes[2] = max3;
        } else if (arguments.length === 5) {
          maxes[0] = max1;
          maxes[1] = max2;
          maxes[2] = max3;
          maxes[3] = maxA;
        }
      }
      strandsContext._colorMode = mode;
      strandsContext._colorMaxes = colorMaxes;
    }
    const current = getStrandsColorMode(this).mode;
    return STRANDS_COLOR_MODES.includes(current)
      ? STRANDS_COLOR_MODES.indexOf(current)
      : current;
  });

  // For a mode picked in the shader, whether it's the given mode
  const isColorMode = (mode, target) =>
    mode.equalTo(STRANDS_COLOR_MODES.indexOf(target));

  // Hue to RGB at full saturation and brightness, based on:
  // http://lolengine.net/blog/2013/07/27/rgb-to-hsv-in-glsl
  // Uses fract() to wrap the hue, since mod() differs on WebGPU
  const _hue2rgb = (instance, h) => {
    const K = instance.vec3(1, 2 / 3, 1 / 3);
    const p = instance.abs(
      instance.fract(instance.vec3(h, h, h).add(K)).mult(6).sub(3)
    );
    return instance.clamp(p.sub(1), 0, 1);
  };

  // HSB to RGB conversion based on:
  // https://en.wikipedia.org/wiki/HSL_and_HSV#HSV_to_RGB
  const _hsb2rgb = (instance, h, s, b) =>
    instance.mix(instance.vec3(1, 1, 1), _hue2rgb(instance, h), s).mult(b);

  // HSL to RGB conversion based on:
  // https://en.wikipedia.org/wiki/HSL_and_HSV#HSL_to_RGB
  const _hsl2rgb = (instance, h, s, l) => {
    const chroma = p5.strandsNode(1).sub(instance.abs(l.mult(2).sub(1))).mult(s);
    return _hue2rgb(instance, h).sub(0.5).mult(chroma).add(l);
  };

  // Converts shader values to a vec4, reading them in the strands colorMode
  const _colorFromShaderValues = (instance, channels) => {
    const { mode, maxes } = getStrandsColorMode(instance);
    if (!mode?.isStrandsNode && !STRANDS_COLOR_MODES.includes(mode)) {
      FES.userError(
        'unsupported color mode',
        `color() with shader values works in RGB, HSB and HSL color modes for now, not ${mode}. Numbers and color strings still work in every color mode.`
      );
    }
    if (channels.some(value => value?.isStrandsNode && value.dimension > 1)) {
      FES.userError(
        'type error',
        'color() takes a vec3 or vec4 color, or one value for each channel.'
      );
    }
    if (channels.length > 4) {
      FES.userError(
        'parameter validation error',
        `color() with shader values expects 1 to 4 values, but ${channels.length} were provided.`
      );
    }
    // From the colorMode range to 0-1
    const scale = (value, max) => p5.strandsNode(value).div(max);
    const clamp01 = node => instance.clamp(node, 0, 1);

    const toRGBA = targetMode => {
      const ranges = maxes[targetMode];
      let rgb;
      let alpha = p5.strandsNode(1);
      if (channels.length <= 2) {
        // Grayscale uses the third channel's range, like p5.Color does
        const gray = clamp01(scale(channels[0], ranges[2]));
        rgb = instance.vec3(gray, gray, gray);
        if (channels.length === 2) {
          alpha = scale(channels[1], ranges[3]);
        }
      } else {
        const [c1, c2, c3] = [0, 1, 2].map(i => scale(channels[i], ranges[i]));
        if (targetMode === HSB) {
          rgb = _hsb2rgb(instance, c1, clamp01(c2), clamp01(c3));
        } else if (targetMode === HSL) {
          rgb = _hsl2rgb(instance, c1, clamp01(c2), clamp01(c3));
        } else {
          rgb = instance.vec3(c1, c2, c3);
        }
        if (channels.length === 4) {
          alpha = scale(channels[3], ranges[3]);
        }
      }
      return instance.vec4(clamp01(rgb), clamp01(alpha));
    };

    if (mode?.isStrandsNode) {
      // The mode is picked when the shader runs, so convert for each one
      return buildTernary(
        strandsContext,
        isColorMode(mode, HSB),
        toRGBA(HSB),
        buildTernary(
          strandsContext,
          isColorMode(mode, HSL),
          toRGBA(HSL),
          toRGBA(RGB)
        )
      );
    }
    return toRGBA(mode);
  };

  const originalColor = fn.color;
  augmentFn(fn, p5, 'color', function (...args) {
    if (!strandsContext.active) {
      return originalColor.apply(this, args);
    }
    // A vector is already an RGBA color, like a p5.Color passed to color()
    const [arg] = args;
    if (args.length === 1 && arg?.isStrandsNode && arg.dimension >= 3) {
      return arg.dimension === 4 ? arg : this.vec4(arg, 1);
    }
    const values = Array.isArray(arg) ? arg : args;
    const { mode, maxes } = getStrandsColorMode(this);
    // Shader values, and numbers in a mode picked in the shader, can't go
    // through the CPU parser below
    if (
      values.some(value => value?.isStrandsNode) ||
      (mode?.isStrandsNode && typeof values[0] === 'number')
    ) {
      return _colorFromShaderValues(this, values);
    }
    // Reuse p5's parser - handles hex strings, rgb(), CSS named colors, numerics
    const c = args[0] instanceof Color
      ? args[0]
      : new Color(values, mode, maxes[mode], { clamp: true });
    // _getRGBA() returns [r, g, b, a] normalized to 0-1
    const rgba = c._getRGBA();
    const { id, dimension } = build.primitiveConstructorNode(
      strandsContext,
      { baseType: BaseType.FLOAT, dimension: null },
      rgba
    );
    return createStrandsNode(id, dimension, strandsContext);
  });
  // Keep array arguments as channels instead of converting them to vectors
  fn.color.argTypes = [{ type: 'Array', subtype: 'any' }];
  const originalLerpColor = fn.lerpColor;
  augmentFn(fn, p5, 'lerpColor', function (...args) {
    if (!strandsContext.active) {
      return originalLerpColor.apply(this, args);
    }
    // In strands, colors are vec4s - lerpColor maps directly to GLSL mix()
    return this.mix(...args);
  });
  // Component accessors: extract scalar channels from a vec4 color
  const originalRed = fn.red;
  augmentFn(fn, p5, 'red', function (...args) {
    if (!strandsContext.active) {
      return originalRed.apply(this, args);
    }
    return p5.strandsNode(args[0]).x;
  });

  const originalGreen = fn.green;
  augmentFn(fn, p5, 'green', function (...args) {
    if (!strandsContext.active) {
      return originalGreen.apply(this, args);
    }
    return p5.strandsNode(args[0]).y;
  });

  const originalBlue = fn.blue;
  augmentFn(fn, p5, 'blue', function (...args) {
    if (!strandsContext.active) {
      return originalBlue.apply(this, args);
    }
    return p5.strandsNode(args[0]).z;
  });

  const originalAlpha = fn.alpha;
  augmentFn(fn, p5, 'alpha', function (...args) {
    if (!strandsContext.active) {
      return originalAlpha.apply(this, args);
    }
    return p5.strandsNode(args[0]).w;
  });

  // RGB to HSB conversion based on:
  // https://en.wikipedia.org/wiki/HSL_and_HSV#From_RGB
  // Using mix/step to avoid branching, via the compact form from:
  // http://lolengine.net/blog/2013/07/27/rgb-to-hsv-in-glsl
  const _rgb2hsb = (instance, colorNode) => {
    const r = colorNode.x;
    const g = colorNode.y;
    const b = colorNode.z;
    const K = instance.vec4(0, -1 / 3, 2 / 3, -1);
    const p = instance.mix(
      instance.vec4(b, g, K.w, K.z),
      instance.vec4(g, b, K.x, K.y),
      instance.step(b, g)
    );
    const q = instance.mix(
      instance.vec4(p.x, p.y, p.w, r),
      instance.vec4(r, p.y, p.z, p.x),
      instance.step(p.x, r)
    );
    const d = q.x.sub(instance.min(q.w, q.y));
    const e = p5.strandsNode(1e-10);
    const h = instance.abs(q.z.add(q.w.sub(q.y).div(d.mult(6).add(e))));
    const s = d.div(q.x.add(e));
    return instance.vec3(h, s, q.x);
  };

  const _rgb2hsl = (instance, colorNode) => {
    const r = colorNode.x;
    const g = colorNode.y;
    const b = colorNode.z;
    const maxC = instance.max(r, instance.max(g, b));
    const minC = instance.min(r, instance.min(g, b));
    const l = maxC.add(minC).div(2);
    const d = maxC.sub(minC);
    const e = p5.strandsNode(1e-10);
    const s = instance.mix(
      p5.strandsNode(0),
      d.div(p5.strandsNode(1).sub(instance.abs(l.mult(2).sub(1)))),
      instance.step(e, d)
    );
    const h_rg = instance.mod(g.sub(b).div(d.add(e)), p5.strandsNode(6)).div(6);
    const h_gb = b.sub(r).div(d.add(e)).add(2).div(6);
    const h_br = r.sub(g).div(d.add(e)).add(4).div(6);
    const isR = instance
      .step(maxC.sub(e), r)
      .mult(instance.step(r.sub(e), maxC));
    const isG = instance
      .step(maxC.sub(e), g)
      .mult(instance.step(g.sub(e), maxC));
    const h = instance.mix(instance.mix(h_br, h_gb, isG), h_rg, isR);
    return instance.vec3(h, s, l);
  };
  const originalHue = fn.hue;
  augmentFn(fn, p5, 'hue', function (...args) {
    if (!strandsContext.active) return originalHue.apply(this, args);
    const colorNode = p5.strandsNode(args[0]);
    return _rgb2hsl(this, this.vec3(colorNode.x, colorNode.y, colorNode.z)).x;
  });

  const originalSaturation = fn.saturation;
  augmentFn(fn, p5, 'saturation', function (...args) {
    if (!strandsContext.active) return originalSaturation.apply(this, args);
    const colorNode = p5.strandsNode(args[0]);
    const rgb = this.vec3(colorNode.x, colorNode.y, colorNode.z);
    // HSB saturation in HSB mode so it pairs with brightness(), else HSL
    const { mode } = getStrandsColorMode(this);
    if (mode?.isStrandsNode) {
      return buildTernary(
        strandsContext,
        isColorMode(mode, HSB),
        _rgb2hsb(this, rgb).y,
        _rgb2hsl(this, rgb).y
      );
    }
    if (mode === HSB) {
      return _rgb2hsb(this, rgb).y;
    }
    return _rgb2hsl(this, rgb).y;
  });

  const originalBrightness = fn.brightness;
  augmentFn(fn, p5, 'brightness', function (...args) {
    if (!strandsContext.active) return originalBrightness.apply(this, args);
    const colorNode = p5.strandsNode(args[0]);
    return _rgb2hsb(this, this.vec3(colorNode.x, colorNode.y, colorNode.z)).z;
  });

  const originalLightness = fn.lightness;
  augmentFn(fn, p5, 'lightness', function (...args) {
    if (!strandsContext.active) return originalLightness.apply(this, args);
    const colorNode = p5.strandsNode(args[0]);
    return _rgb2hsl(this, this.vec3(colorNode.x, colorNode.y, colorNode.z)).z;
  });

  augmentFn(fn, p5, 'getTexture', function (...rawArgs) {
    if (strandsContext.active) {
      const { id, dimension } = strandsContext.backend.createGetTextureCall(
        strandsContext,
        rawArgs
      );
      return createStrandsNode(id, dimension, strandsContext);
    } else {
      p5.FES
        .log`It looks like you've called getTexture outside of a shader's modify() function.`();
    }
  });

  // Add texture function as alias for getTexture with p5 fallback
  const originalTexture = fn.texture;
  augmentFn(fn, p5, 'texture', function (...args) {
    if (strandsContext.active) {
      return this.getTexture(...args);
    } else {
      return originalTexture.apply(this, args);
    }
  });

  // Add noise function with backend-agnostic implementation
  const originalNoise = fn.noise;
  const originalNoiseDetail = fn.noiseDetail;
  const originalRandom = fn.random;
  const originalRandomGaussian = fn.randomGaussian;
  const originalRandomSeed = fn.randomSeed;
  const originalMillis = fn.millis;

  augmentFn(fn, p5, 'noiseDetail', function (lod, falloff = 0.5) {
    if (!strandsContext.active) {
      return originalNoiseDetail.apply(this, arguments);
    }

    strandsContext._noiseOctaves = lod;
    strandsContext._noiseAmpFalloff = falloff;
  });

  augmentFn(fn, p5, 'noise', function (...args) {
    if (!strandsContext.active) {
      return originalNoise.apply(this, args); // fallback to regular p5.js noise
    }
    // Get noise shader snippet from the current renderer
    const noiseSnippet = strandsContext.backend.getNoiseShaderSnippet();
    strandsContext.vertexDeclarations.add(noiseSnippet);
    strandsContext.fragmentDeclarations.add(noiseSnippet);
    strandsContext.computeDeclarations.add(noiseSnippet);

    // Make each input into a strands node so that we can check their dimensions
    const strandsArgs = args.flat().map(arg => p5.strandsNode(arg));
    let nodeArgs;
    if (strandsArgs.length === 3) {
      nodeArgs = [fn.vec3(strandsArgs[0], strandsArgs[1], strandsArgs[2])];
    } else if (strandsArgs.length === 2) {
      nodeArgs = [fn.vec3(strandsArgs[0], strandsArgs[1], 0)];
    } else if (strandsArgs.length === 1 && strandsArgs[0].dimension <= 3) {
      if (strandsArgs[0].dimension === 3) {
        nodeArgs = strandsArgs;
      } else if (strandsArgs[0].dimension === 2) {
        nodeArgs = [fn.vec3(strandsArgs[0], 0)];
      } else {
        nodeArgs = [fn.vec3(strandsArgs[0], 0, 0)];
      }
    } else {
      p5.FES
        .log`It looks like you've called noise() with ${args.length} arguments. It only supports 1D to 3D input.`();
    }

    // noiseDetail() settings are stored per sketch, so read them from the
    // sketch (or p5.Graphics) this shader is being built for.
    const noiseInstance =
      strandsContext.renderer?._pInst || strandsContext.p5?.instance || fn;
    const octaves =
      strandsContext._noiseOctaves !== null
        ? strandsContext._noiseOctaves
        : fn._getNoiseOctaves.call(noiseInstance);
    const falloff =
      strandsContext._noiseAmpFalloff !== null
        ? strandsContext._noiseAmpFalloff
        : fn._getNoiseAmpFalloff.call(noiseInstance);

    nodeArgs.push(octaves);
    nodeArgs.push(falloff);

    const { id, dimension } = build.functionCallNode(
      strandsContext,
      'noise',
      nodeArgs,
      {
        overloads: [
          {
            params: [DataType.float3, DataType.int1, DataType.float1],
            returnType: DataType.float1
          }
        ]
      }
    );
    return createStrandsNode(id, dimension, strandsContext);
  });
  const originalPaletteLerp = fn.paletteLerp;
  augmentFn(fn, p5, 'paletteLerp', function(stopsNode, tNode) {
    if (!strandsContext.active) {
      return originalPaletteLerp.apply(this, arguments);
    }

    if (!Array.isArray(stopsNode)) {
      throw new Error(
        'paletteLerp() first argument must be an array literal: [[color(...), pos], ...]'
      );
    }
    const n = stopsNode.length;
    if (n < 2 || n > 8) {
      throw new Error(`paletteLerp() requires 2–8 color stops, got ${n}.`);
    }
    for (let i = 0; i < n; i++) {
      if (!Array.isArray(stopsNode[i]) || stopsNode[i].length !== 2) {
        throw new Error(
          `paletteLerp() stop ${i} must be a 2-element array: [color(...), position]`
        );
      }
    }

    // Wrap raw values into StrandsNodes
    const colors = stopsNode.map(([c]) => p5.strandsNode(c));
    const positions = stopsNode.map(([, p]) => p5.strandsNode(p));
    const t = p5.strandsNode(tNode);

    // Helper: mix(a, b, clamp((t - pa) / (pb - pa), 0, 1))
    function segmentLerp(ca, cb, pa, pb) {
      const zero = p5.strandsNode(0.0);
      const one  = p5.strandsNode(1.0);
      const num  = t.sub(pa);
      const den  = pb.sub(pa);
      // mix and clamp are builtin functions, not methods on strands nodes
      const localT = fn.clamp(num.div(den), zero, one);
      return buildTernary(
        strandsContext,
        pa.equalTo(pb),   // guard: pa == pb → return midpoint
        fn.mix(ca, cb, p5.strandsNode(0.5)),
        fn.mix(ca, cb, localT)
      );
    }

    // Build nested ternary chain from right to left:
    // t >= p[last] ? c[last] : (t < p[n-1] ? seg(n-2,n-1) : (...))
    let result = colors[n - 1];
    for (let i = n - 2; i >= 0; i--) {
      const seg = segmentLerp(colors[i], colors[i + 1], positions[i], positions[i + 1]);
      result = buildTernary(strandsContext, t.lessThan(positions[i + 1]), seg, result);
    }
    // Clamp edges
    result = buildTernary(strandsContext, t.greaterEqual(positions[n - 1]), colors[n - 1], result);
    result = buildTernary(strandsContext, t.lessEqual(positions[0]), colors[0], result);

    return result;
  });
  // Tell the transpiler that argument 0 is a raw array (the stops) whose
  // elements are themselves raw arrays (the [color, position] pairs) —
  // both levels left untouched rather than converted to vectors. The
  // bare 'any' terminal means pair contents aren't constrained any
  // further; see strands_transpiler.js's ArrayExpression visitor for how
  // this nesting is walked.
  fn.paletteLerp.argTypes = [
    {
      type: 'Array', // stops
      subtype: {
        type: 'Array', // color + position tuples
        subtype: 'any'
      }
    },
    { type: 'Number' }
  ];

  augmentFn(fn, p5, 'randomSeed', function (seed) {
    if (!strandsContext.active) {
      return originalRandomSeed.apply(this, arguments);
    }
    strandsContext._randomSeed = seed;
  });

  augmentFn(fn, p5, 'random', function (...args) {
    if (!strandsContext.active) {
      return originalRandom.apply(this, args);
    }

    const randomVertSnippet =
      strandsContext.backend.getRandomVertexShaderSnippet();
    const randomFragSnippet =
      strandsContext.backend.getRandomFragmentShaderSnippet();

    strandsContext.vertexDeclarations.add(randomVertSnippet);
    strandsContext.fragmentDeclarations.add(randomFragSnippet);

    if (strandsContext.backend.getRandomComputeShaderSnippet) {
      const randomComputeSnippet =
        strandsContext.backend.getRandomComputeShaderSnippet();
      strandsContext.computeDeclarations.add(randomComputeSnippet);
    }

    let seedNode;
    if (
      strandsContext._randomSeed !== null &&
      strandsContext._randomSeed.isStrandsNode
    ) {
      seedNode = strandsContext._randomSeed;
    } else {
      const userSeed = strandsContext._randomSeed;
      seedNode = getOrCreateUniformNode(
        strandsContext,
        '_p5_randomSeed',
        DataType.float1,
        userSeed !== null ? () => userSeed : () => performance.now()
      );
    }

    // The shader-side random() owns a private per-invocation counter, so a
    // single AST node still produces distinct values across runtime loop
    // iterations. We just pass the seed.
    const nodeArgs = [seedNode];
    const randomOverloads = [
      {
        params: [DataType.float1],
        returnType: DataType.float1
      }
    ];

    if (args.length === 0) {
      const { id, dimension } = build.functionCallNode(
        strandsContext,
        'random',
        nodeArgs,
        {
          overloads: randomOverloads
        }
      );
      return createStrandsNode(id, dimension, strandsContext);
    } else if (args.length === 1) {
      // random(max) → [0, max)
      const rawNode = build.functionCallNode(
        strandsContext,
        'random',
        nodeArgs,
        {
          overloads: randomOverloads
        }
      );
      const rawStrandsNode = createStrandsNode(
        rawNode.id,
        rawNode.dimension,
        strandsContext
      );
      return rawStrandsNode.mult(p5.strandsNode(args[0]));
    } else if (args.length === 2) {
      // random(min, max) → [min, max)
      const rawNode = build.functionCallNode(
        strandsContext,
        'random',
        nodeArgs,
        {
          overloads: randomOverloads
        }
      );
      const rawStrandsNode = createStrandsNode(
        rawNode.id,
        rawNode.dimension,
        strandsContext
      );
      const minNode = p5.strandsNode(args[0]);
      const maxNode = p5.strandsNode(args[1]);
      // min + raw * (max - min)
      return rawStrandsNode.mult(maxNode.sub(minNode)).add(minNode);
    } else {
      p5.FES
        .log`It looks like you've called random() with ${args.length} arguments. In strands, random() supports 0, 1, or 2 numeric arguments.`();
    }
  });

  augmentFn(fn, p5, 'randomGaussian', function (...args) {
    if (!strandsContext.active) {
      return originalRandomGaussian.apply(this, args);
    }
    const mean = args.length >= 1 ? args[0] : 0;
    const stdDev = args.length >= 2 ? args[1] : 1;

    const u1 = this.max(this.random(), 1e-6);
    const u2 = this.random();
    const z = this.sqrt(this.log(u1).mult(-2)).mult(
      this.cos(u2.mult(2 * Math.PI))
    );

    return z.mult(stdDev).add(mean);
  });

  augmentFn(fn, p5, 'millis', function (...args) {
    if (!strandsContext.active) {
      return originalMillis.apply(this, args);
    }
    const instance =
      strandsContext.renderer?._pInst || strandsContext.p5?.instance;
    return getOrCreateUniformNode(
      strandsContext,
      '_p5_global_millis',
      DataType.float1,
      () => {
        return instance ? instance.millis() : undefined;
      }
    );
  });

  // Next is type constructors and uniform functions.
  // For some of them, we have aliases so that you can write either a more human-readable
  // variant or also one more directly translated from GLSL, or to be more compatible with
  // APIs we documented at the release of 2.x and have to continue supporting.
  for (const type in DataType) {
    if (
      type === BaseType.DEFER ||
      type === BaseType.ASSIGN_ON_USE ||
      type === 'sampler'
    ) {
      continue;
    }
    const typeInfo = DataType[type];
    const typeAliases = [];
    let pascalTypeName;
    if (/^[ib]vec/.test(typeInfo.fnName)) {
      pascalTypeName =
        typeInfo.fnName.slice(0, 2).toUpperCase() +
        typeInfo.fnName.slice(2).toLowerCase();
      typeAliases.push(pascalTypeName.replace('Vec', 'Vector'));
    } else {
      pascalTypeName =
        typeInfo.fnName.charAt(0).toUpperCase() + typeInfo.fnName.slice(1);
      if (pascalTypeName === 'Sampler2D') {
        typeAliases.push('Texture');
      } else if (/^vec/.test(typeInfo.fnName)) {
        typeAliases.push(pascalTypeName.replace('Vec', 'Vector'));
      } else if (/^mat\dx\d$/.test(typeInfo.fnName)) {
        // mat3x3 -> Mat3, so uniformMat3() works alongside uniformMat3x3()
        typeAliases.push(pascalTypeName.slice(0, 4));
      }
    }
    augmentFn(
      fn,
      p5,
      `uniform${pascalTypeName}`,
      function (name, defaultValue) {
        const shaderName = resolveShaderName(
          strandsContext,
          name,
          `uniform${pascalTypeName}`
        );
        const { id, dimension } = build.variableNode(
          strandsContext,
          typeInfo,
          shaderName
        );
        strandsContext.uniforms.push({
          name: shaderName,
          typeInfo,
          defaultValue
        });
        return createStrandsNode(id, dimension, strandsContext);
      }
    );
    // Shared variables with smart context detection
    augmentFn(fn, p5, `shared${pascalTypeName}`, function (name) {
      const shaderName = resolveShaderName(
        strandsContext,
        name,
        `shared${pascalTypeName}`
      );
      const { id, dimension } = build.variableNode(
        strandsContext,
        typeInfo,
        shaderName
      );

      // Track this shared variable for smart declaration generation
      strandsContext.sharedVariables.set(shaderName, {
        typeInfo,
        usedInVertex: false,
        usedInFragment: false
      });

      return createStrandsNode(id, dimension, strandsContext);
    });

    // Alias varying* as shared* for backward compatibility
    augmentFn(
      fn,
      p5,
      `varying${pascalTypeName}`,
      fn[`shared${pascalTypeName}`]
    );

    for (const typeAlias of typeAliases) {
      // For compatibility, also alias uniformVec2 as uniformVector2, what we initially
      // documented these as
      augmentFn(fn, p5, `uniform${typeAlias}`, fn[`uniform${pascalTypeName}`]);
      augmentFn(fn, p5, `varying${typeAlias}`, fn[`varying${pascalTypeName}`]);
      augmentFn(fn, p5, `shared${typeAlias}`, fn[`shared${pascalTypeName}`]);
    }
    const originalp5Fn = fn[typeInfo.fnName];
    augmentFn(fn, p5, typeInfo.fnName, function (...args) {
      if (strandsContext.active) {
        if (
          args.length === 1 &&
          args[0].dimension &&
          args[0].dimension === typeInfo.dimension
        ) {
          const { id, dimension } = build.functionCallNode(
            strandsContext,
            strandsContext.backend.getTypeName(
              typeInfo.baseType,
              typeInfo.dimension
            ),
            args,
            {
              overloads: [
                {
                  params: [args[0].typeInfo()],
                  returnType: typeInfo
                }
              ]
            }
          );
          return createStrandsNode(id, dimension, strandsContext);
        } else {
          // For vector types with a single argument, repeat it for each component
          if (
            typeInfo.dimension > 1 &&
            args.length === 1 &&
            !Array.isArray(args[0]) &&
            !(args[0] instanceof StrandsNode && args[0].dimension > 1) &&
            (typeInfo.baseType === BaseType.FLOAT ||
              typeInfo.baseType === BaseType.INT ||
              typeInfo.baseType === BaseType.BOOL)
          ) {
            args = Array(typeInfo.dimension).fill(args[0]);
          }
          const { id, dimension } = build.primitiveConstructorNode(
            strandsContext,
            typeInfo,
            args
          );
          return createStrandsNode(id, dimension, strandsContext);
        }
      } else if (originalp5Fn) {
        return originalp5Fn.apply(this, args);
      } else {
        p5.FES
          .log`It looks like you've called ${typeInfo.fnName} outside of a shader's modify() function.`();
      }
    });
  }

  // Matrix constructors and transform helpers live in strands_transform.js so
  // that each one sits next to its own reference documentation.
  installTransformAPI(p5, fn, strandsContext, augmentFn);

  // Adds push() and length getter to the node proxy returned by uniformStorage()
  // when the underlying value is a StorageList.
  //
  // push() generates a call to the _p5_push_<name> WGSL helper function that
  // atomically appends an element. length generates a call to _p5_length_<name>
  // which wraps atomicLoad so users can read the current count in shaders.
  function _installStorageListMethods(node, listName, schema, ctx) {
    const { dag, cfg } = ctx;

    node.push = function (element) {
      let argID;

      if (schema) {
        // Build a struct constructor call: <listName>Element(field0, field1, ...)
        const structTypeName = `${listName}Element`;
        const fieldIDs = schema.fields.map(field => {
          const val =
            element && typeof element === 'object' && !element.isStrandsNode
              ? element[field.name]
              : element;
          if (val?.isStrandsNode) return val.id;
          const { id: primID } = build.primitiveConstructorNode(
            ctx,
            { baseType: field.baseType, dimension: field.dim },
            val
          );
          return primID;
        });
        const structCallData = DAG.createNodeData({
          nodeType: NodeType.OPERATION,
          opCode: OpCode.Nary.FUNCTION_CALL,
          identifier: structTypeName,
          dependsOn: fieldIDs,
          baseType: BaseType.FLOAT,
          dimension: 1
        });
        argID = DAG.getOrCreateNode(dag, structCallData);
      } else {
        // Float list
        const val = element;
        if (val?.isStrandsNode) {
          const nodeData = getNodeDataFromID(dag, val.id);
          if (nodeData.baseType !== BaseType.FLOAT) {
            // Non-float node (e.g. index.x is i32): cast via the backend's type name so the cast is platform-independent
            argID = build.castToFloat(ctx, val).id;
          } else {
            argID = val.id;
          }
        } else {
          const { id: primID } = build.primitiveConstructorNode(
            ctx,
            { baseType: BaseType.FLOAT, dimension: 1 },
            val
          );
          argID = primID;
        }
      }

      const callData = DAG.createNodeData({
        nodeType: NodeType.OPERATION,
        opCode: OpCode.Nary.FUNCTION_CALL,
        identifier: `_p5_push_${listName}`,
        dependsOn: [argID],
        baseType: BaseType.FLOAT,
        dimension: 1
      });
      const callID = DAG.getOrCreateNode(dag, callData);

      const stmtData = DAG.createNodeData({
        nodeType: NodeType.STATEMENT,
        statementType: StatementType.EXPRESSION,
        dependsOn: [callID],
        phiBlocks: []
      });
      CFG.recordInBasicBlock(cfg, cfg.currentBlock, DAG.getOrCreateNode(dag, stmtData));
    };

    node.pop = function () {
      const callData = DAG.createNodeData({
        nodeType: NodeType.OPERATION,
        opCode: OpCode.Nary.FUNCTION_CALL,
        identifier: `_p5_pop_${listName}`,
        dependsOn: [],
        baseType: BaseType.FLOAT,
        dimension: 1
      });
      const callID = DAG.getOrCreateNode(dag, callData);
      CFG.recordInBasicBlock(cfg, cfg.currentBlock, callID);
      return createStrandsNode(callID, 1, ctx);
    };

    Object.defineProperty(node, 'length', {
      get() {
        const callData = DAG.createNodeData({
          nodeType: NodeType.OPERATION,
          opCode: OpCode.Nary.FUNCTION_CALL,
          identifier: `_p5_length_${listName}`,
          dependsOn: [],
          baseType: BaseType.INT,
          dimension: 1
        });
        const callID = DAG.getOrCreateNode(dag, callData);
        CFG.recordInBasicBlock(cfg, cfg.currentBlock, callID);
        return createStrandsNode(callID, 1, ctx);
      },
      configurable: true
    });
  }

  // Storage buffer uniform function for compute shaders
  fn.uniformStorage = function (name, bufferOrSchema) {
    const shaderName = resolveShaderName(
      strandsContext,
      name,
      'uniformStorage'
    );
    let schema = null;
    let defaultValue = null;
    let isStorageList = false;
    let maxCapacity = 0;

    // If it's a function, evaluate it immediately to infer schema,
    // then store the function so it gets called each frame.
    let value = bufferOrSchema;
    if (typeof bufferOrSchema === 'function') {
      value = bufferOrSchema();
      if (value?._schema) {
        defaultValue = bufferOrSchema;
      }
    }

    if (value?._isStorageList) {
      isStorageList = true;
      maxCapacity = value.maxCapacity;
      schema = value._schema;
      if (defaultValue === null) defaultValue = value;
    } else if (value?._schema) {
      schema = value._schema;
      if (defaultValue === null) defaultValue = value;
    } else if (value && typeof value === 'object' && !value._isStorageBuffer) {
      // Plain object schema template -- only used to infer struct layout, not as a default value
      schema = strandsContext.renderer?._inferStructSchema(value) ?? null;
    } else if (value?._isStorageBuffer) {
      defaultValue = bufferOrSchema;
    }

    const { id, dimension } = build.variableNode(
      strandsContext,
      { baseType: 'storage', dimension: 1 },
      shaderName
    );
    strandsContext.uniforms.push({
      name: shaderName,
      typeInfo: { baseType: 'storage', dimension: 1, schema, isStorageList, maxCapacity },
      defaultValue
    });

    // Create StrandsNode with _originalIdentifier set (like varying variables)
    // This enables proper assignment node creation and ordering preservation
    const node = createStrandsNode(id, dimension, strandsContext);
    node._originalIdentifier = shaderName;
    node._originalBaseType = 'storage';
    node._originalDimension = 1;
    node._schema = schema;

    if (isStorageList) {
      _installStorageListMethods(node, shaderName, schema, strandsContext);
    }

    return node;
  };
}
//////////////////////////////////////////////
// Per-Hook functions
//////////////////////////////////////////////
function createHookArguments(strandsContext, parameters) {
  const args = [];
  const dag = strandsContext.dag;
  for (const param of parameters) {
    if (isStructType(param.type)) {
      const structTypeInfo = structType(param);
      const { id, dimension } = build.structInstanceNode(
        strandsContext,
        structTypeInfo,
        `${HOOK_PARAM_PREFIX}${param.name}`,
        []
      );
      const structNode = createStrandsNode(
        id,
        dimension,
        strandsContext
      ).withStructProperties(structTypeInfo.properties.map(prop => prop.name));
      for (let i = 0; i < structTypeInfo.properties.length; i++) {
        const propertyType = structTypeInfo.properties[i];
        Object.defineProperty(structNode, propertyType.name, {
          get() {
            const propNode = getNodeDataFromID(
              dag,
              dag.dependsOn[structNode.id][i]
            );
            const onRebind = newFieldID => {
              const oldDeps = dag.dependsOn[structNode.id];
              const newDeps = oldDeps.slice();
              newDeps[i] = newFieldID;
              const rebuilt = build.structInstanceNode(
                strandsContext,
                structTypeInfo,
                `${HOOK_PARAM_PREFIX}${param.name}`,
                newDeps
              );
              structNode.id = rebuilt.id;
            };
            // TODO: implement member access operations
            // const { id, components } = createMemberAccessNode(strandsContext, structNode, componentNodes[i], componentTypeInfo.dataType);
            // const memberAccessNode = new StrandsNode(id, components);
            // return memberAccessNode;
            return createStrandsNode(
              propNode.id,
              propNode.dimension,
              strandsContext,
              onRebind
            );
          },
          set(val) {
            const valDim = val?.isStrandsNode
              ? val.dimension
              : Array.isArray(val)
                ? val.length
                : 1;
            if (valDim !== propertyType.dataType.dimension && valDim !== 1) {
              FES.dimensionMismatchError(
                propertyType.dataType.dimension,
                valDim,
                `${param.name}.${propertyType.name}`
              );
            }

            const oldDependsOn = dag.dependsOn[structNode.id];
            const newDependsOn = [...oldDependsOn];
            let newValueID;
            if (val?.isStrandsNode) {
              newValueID = val.id;
            } else {
              let newVal = build.primitiveConstructorNode(
                strandsContext,
                propertyType.dataType,
                val
              );
              newValueID = newVal.id;
            }
            newDependsOn[i] = newValueID;
            const newStructInfo = build.structInstanceNode(
              strandsContext,
              structTypeInfo,
              `${HOOK_PARAM_PREFIX}${param.name}`,
              newDependsOn
            );
            structNode.id = newStructInfo.id;
          }
        });
      }
      args.push(structNode);
    } else /*if(isNativeType(paramType.typeName))*/ {
      // Skip sampler parameters - they don't need strands nodes
      if (param.type.typeName === 'sampler') {
        continue;
      }
      if (!param.type.dataType) {
        throw new Error(
          `Missing dataType for parameter ${param.name} of type ${param.type.typeName}`
        );
      }
      const typeInfo = param.type.dataType;
      const { id, dimension } = build.variableNode(
        strandsContext,
        typeInfo,
        `${HOOK_PARAM_PREFIX}${param.name}`
      );
      const arg = createStrandsNode(id, dimension, strandsContext);
      args.push(arg);
    }
  }
  return args;
}
function enforceReturnTypeMatch(
  strandsContext,
  expectedType,
  returned,
  hookName
) {
  if (!returned?.isStrandsNode) {
    // try {
    const result = build.primitiveConstructorNode(
      strandsContext,
      expectedType,
      returned
    );
    return result.id;
    // } catch (e) {
    // FES.userError('type error',
    // `There was a type mismatch for a value returned from ${hookName}.\n` +
    // `The value in question was supposed to be:\n` +
    // `${expectedType.baseType + expectedType.dimension}\n` +
    // `But you returned:\n` +
    // `${returned}`
    // );
    // }
  }
  const dag = strandsContext.dag;
  let returnedNodeID = returned.id;
  const receivedType = {
    baseType: dag.baseTypes[returnedNodeID],
    dimension: dag.dimensions[returnedNodeID]
  };
  if (receivedType.dimension !== expectedType.dimension) {
    if (receivedType.dimension !== 1) {
      const receivedTypeDisplay =
        receivedType.baseType +
        (receivedType.dimension > 1 ? receivedType.dimension : '');
      const expectedTypeDisplay =
        expectedType.baseType + expectedType.dimension;
      FES.userError(
        'type error',
        `You have returned a ${receivedTypeDisplay} in ${hookName} when a ${expectedTypeDisplay} was expected!\n\n` +
          `Make sure your hook returns the correct type.`
      );
    } else {
      const result = build.primitiveConstructorNode(
        strandsContext,
        expectedType,
        returned
      );
      returnedNodeID = result.id;
    }
  } else if (receivedType.baseType !== expectedType.baseType) {
    const result = build.primitiveConstructorNode(
      strandsContext,
      expectedType,
      returned
    );
    returnedNodeID = result.id;
  }
  return returnedNodeID;
}
export function createShaderHooksFunctions(strandsContext, fn, shader) {
  installBuiltinGlobalAccessors(strandsContext);
  // shader.hooks.vertex/fragment/compute mix callable hook entries with stage
  // metadata such as `declarations` carried over from earlier modify() calls.
  const isHookEntry = ([name]) => name !== 'declarations';
  installInstanceIndexAccessor(strandsContext);
  installColorModeConstants(strandsContext, fn);

  // Add shader context to hooks before spreading
  const vertexHooksWithContext = Object.fromEntries(
    Object.entries(shader.hooks.vertex)
      .filter(isHookEntry)
      .map(([name, hook]) => [name, { ...hook, shaderContext: 'vertex' }])
  );
  const fragmentHooksWithContext = Object.fromEntries(
    Object.entries(shader.hooks.fragment)
      .filter(isHookEntry)
      .map(([name, hook]) => [name, { ...hook, shaderContext: 'fragment' }])
  );
  const computeHooksWithContext = Object.fromEntries(
    Object.entries(shader.hooks.compute)
      .filter(isHookEntry)
      .map(([name, hook]) => [name, { ...hook, shaderContext: 'compute' }])
  );

  const availableHooks = {
    ...vertexHooksWithContext,
    ...fragmentHooksWithContext,
    ...computeHooksWithContext
  };
  const hookTypes = Object.keys(availableHooks).map(name =>
    shader.hookTypes(name)
  );

  const { cfg, dag } = strandsContext;
  for (const hookType of hookTypes) {
    const hook = function (hookUserCallback) {
      const args = setupHook();
      try {
        hook._result = hookUserCallback(...args) ?? hook._result;
      } catch (e) {
        abandonHook(e);
        throw e;
      }
      finishHook();
    };

    // In the flat strands API, result-returning hooks use set().
    hook.set = function (result) {
      if (!hook._active) {
        FES.userError(
          'scope error',
          `It looks like you're trying to call ${hook._publicName}.set() outside of its begin()/end() block.`
        );
      }
      hook._result = result;
    };
    hook._active = false;

    const numStructArgs = hookType.parameters.filter(
      param => param.type && param.type.properties
    ).length;
    let argIdx = -1;
    if (numStructArgs === 1) {
      argIdx = hookType.parameters.findIndex(
        param => param.type && param.type.properties
      );
    }
    if (argIdx >= 0) {
      const structParam = hookType.parameters[argIdx];
      if (structParam.type.properties) {
        const nameMatch = /^get([A-Z0-9]\w*)$/.exec(hookType.name);
        const displayName = nameMatch
          ? nameMatch[1][0].toLowerCase() + nameMatch[1].slice(1)
          : hookType.name;
        for (const prop of structParam.type.properties) {
          const key = prop.name;
          Object.defineProperty(hook, key, {
            get() {
              if (!this._active) {
                FES.userError(
                  'scope error',
                  `It looks like you're trying to access "${displayName}.${key}" outside of its begin()/end() block.\n\n` +
                    `Properties of ${displayName} are only available between ` +
                    `${displayName}.begin() and ${displayName}.end().\n\n` +
                    `To share data between hooks, use sharedVec3() or sharedFloat() ` +
                    `to pass values between them.`
                );
              }
              return this._args[this._argIdx][key];
            },
            set(val) {
              if (!this._active) {
                FES.userError(
                  'scope error',
                  `It looks like you're trying to set "${displayName}.${key}" outside of its begin()/end() block.`
                );
              }
              this._args[this._argIdx][key] = val;
            },
            enumerable: true
          });
        }
      }
    }

    let entryBlockID;
    function setupHook() {
      try {
        strandsContext.activeHook = hook;
        strandsContext.stateScope = { records: [], stack: [], stackFloor: 0 };
        entryBlockID = CFG.createBasicBlock(cfg, BlockType.FUNCTION);
        CFG.addEdge(cfg, cfg.currentBlock, entryBlockID);
        CFG.pushBlock(cfg, entryBlockID);
        const args = createHookArguments(strandsContext, hookType.parameters);
        hook._active = true;
        hook._args = args;
        hook._argIdx = argIdx;
        hook._properties = [];
        for (let i = 0; i < args.length; i++) {
          if (i === argIdx) {
            for (const key of args[argIdx].structProperties || []) {
              hook._properties.push(key);
            }
            if (
              hookType.returnType?.typeName ===
              hookType.parameters[argIdx].type.typeName
            ) {
              hook.set(args[argIdx]);
            }
          } else {
            hook._properties.push(hookType.parameters[i].name);
            hook[hookType.parameters[i].name] = args[i];
          }
        }
        return args;
      } catch (e) {
        abandonHook(e);
        throw e;
      }
    }

    function abandonHook(thrown) {
      hook._active = false;
      strandsContext.activeHook = undefined;
      strandsContext.stateScope = null;
      if (strandsContext.failedHook === null) {
        strandsContext.failedHook = { hookName: hookType.name, thrown };
      }
    }

    function finishHook() {
      const unmatchedPush = strandsContext.stateScope?.stack.length > 0;
      hook._active = false;
      const userReturned = hook._result;
      strandsContext.activeHook = undefined;
      strandsContext.stateScope = null;

      const expectedReturnType = hookType.returnType;
      const expectsReturnValue =
        isStructType(expectedReturnType) ||
        (expectedReturnType.dataType &&
          expectedReturnType.typeName?.trim() !== 'void');

      let rootNodeID = null;
      const handleRetVal = retNode => {
        if (isStructType(expectedReturnType)) {
          const expectedStructType = structType(expectedReturnType);
          if (retNode?.isStrandsNode) {
            const returnedNode = getNodeDataFromID(
              strandsContext.dag,
              retNode.id
            );
            if (returnedNode.baseType !== expectedStructType.typeName) {
              const receivedTypeName = returnedNode.baseType || 'undefined';
              const receivedDim = dag.dimensions[retNode.id];
              const receivedTypeDisplay =
                receivedDim > 1
                  ? `${receivedTypeName}${receivedDim}`
                  : receivedTypeName;

              const expectedProps = expectedStructType.properties
                .map(p => p.name)
                .join(', ');
              FES.userError(
                'type error',
                `You have returned a ${receivedTypeDisplay} from ${hookType.name} when a ${expectedStructType.typeName} was expected.\n\n` +
                  `The ${expectedStructType.typeName} struct has these properties: { ${expectedProps} }\n\n` +
                  `Instead of returning a different type, you should modify and return the ${expectedStructType.typeName} struct that was passed to your hook.\n\n` +
                  `For example:\n` +
                  `${hookType.name}((inputs) => {\n` +
                  `  // Modify properties of inputs\n` +
                  `  inputs.someProperty = ...;\n` +
                  `  return inputs; // Return the modified struct\n` +
                  `})`
              );
            }
            const newDeps = returnedNode.dependsOn.slice();
            for (let i = 0; i < expectedStructType.properties.length; i++) {
              const expectedType = expectedStructType.properties[i].dataType;
              const receivedNode = createStrandsNode(
                returnedNode.dependsOn[i],
                dag.dependsOn[retNode.id],
                strandsContext
              );
              newDeps[i] = enforceReturnTypeMatch(
                strandsContext,
                expectedType,
                receivedNode,
                hookType.name
              );
            }
            dag.dependsOn[retNode.id] = newDeps;
            return retNode.id;
          } else {
            const expectedProperties = expectedStructType.properties;
            const newStructDependencies = [];
            for (let i = 0; i < expectedProperties.length; i++) {
              const expectedProp = expectedProperties[i];
              const propName = expectedProp.name;
              const receivedValue = retNode[propName];
              if (receivedValue === undefined) {
                const expectedProps = expectedReturnType.properties
                  .map(p => p.name)
                  .join(', ');
                const receivedProps = Object.keys(retNode).join(', ');
                FES.userError(
                  'type error',
                  `You've returned an incomplete ${expectedStructType.typeName} struct from ${hookType.name}.\n\n` +
                    `Expected properties: { ${expectedProps} }\n` +
                    `Received properties: { ${receivedProps} }\n\n` +
                    `All properties are required! Make sure to include all properties in the returned struct.`
                );
              }
              const expectedTypeInfo = expectedProp.dataType;
              const returnedPropID = enforceReturnTypeMatch(
                strandsContext,
                expectedTypeInfo,
                receivedValue,
                hookType.name
              );
              newStructDependencies.push(returnedPropID);
            }
            const newStruct = build.structConstructorNode(
              strandsContext,
              expectedStructType,
              newStructDependencies
            );
            return newStruct.id;
          }
        } else if (
          !expectedReturnType.dataType ||
          expectedReturnType.typeName?.trim() === 'void'
        ) {
          return null;
        } else /*if(isNativeType(expectedReturnType.typeName))*/ {
          const expectedTypeInfo = expectedReturnType.dataType;
          return enforceReturnTypeMatch(
            strandsContext,
            expectedTypeInfo,
            retNode,
            hookType.name
          );
        }
      };
      try {
        if (unmatchedPush) {
          FES.userError(
            'scope error',
            'push() needs a matching pop() before the hook ends.'
          );
        }
        if (
          expectsReturnValue &&
          userReturned === undefined &&
          hook.earlyReturns.length === 0
        ) {
          FES.userError(
            'scope error',
            `${hook._publicName} requires a value. Make sure to call ` +
              `${hook._publicName}.set(value) before ${hook._publicName}.end().`
          );
        }
        for (const { valueNode, earlyReturnID } of hook.earlyReturns) {
          const id = handleRetVal(valueNode);
          if (id !== null) {
            dag.dependsOn[earlyReturnID] = [id];
          } else {
            dag.dependsOn[earlyReturnID] = [];
          }
        }
        rootNodeID = userReturned ? handleRetVal(userReturned) : undefined;
        const fullHookName = `${hookType.returnType.typeName} ${hookType.name}`;
        const hookInfo = availableHooks[fullHookName];
        strandsContext.hooks.push({
          hookType,
          entryBlockID,
          rootNodeID,
          shaderContext: hookInfo?.shaderContext // 'vertex', 'fragment', or 'compute'
        });
        CFG.popBlock(cfg);
      } catch (e) {
        abandonHook(e);
        throw e;
      }
    }
    hook.begin = setupHook;
    hook.end = finishHook;

    const aliases = [hookType.name];
    if (strandsContext.baseShader?.hooks?.hookAliases?.[hookType.name]) {
      aliases.push(
        ...strandsContext.baseShader.hooks.hookAliases[hookType.name]
      );
    }

    // If the hook has a name like getPixelInputs, create an alias without
    // the get* prefix, like pixelInputs
    const nameMatch = /^get([A-Z0-9]\w*)$/.exec(hookType.name);
    if (nameMatch) {
      const unprefixedName =
        nameMatch[1][0].toLowerCase() + nameMatch[1].slice(1);
      if (!fn[unprefixedName]) {
        aliases.push(unprefixedName);
      }
    }

    for (const name of aliases) {
      augmentFnTemporary(fn, strandsContext, name, hook);
    }
    // Name used in error messages: an explicit alias like filterColor if
    // there is one, otherwise the unprefixed alias like finalColor
    hook._publicName = aliases[1] ?? hookType.name;
    hook.earlyReturns = [];
  }
}
