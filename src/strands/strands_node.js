import {
  swizzleTrap,
  swizzleWriteLanes,
  swizzleWriteNode,
  primitiveConstructorNode,
  variableNode,
  snapshotNode,
  arrayAccessNode,
  arrayAssignmentNode,
  createStructArrayElementProxy
} from './ir_builders';
import { BaseType, NodeType } from './ir_types';
import { getNodeDataFromID, createNodeData, getOrCreateNode } from './ir_dag';
import { recordInBasicBlock, blockDominates } from './ir_cfg';
import { dimensionMismatchError, userError } from './strands_FES';
export class StrandsNode {
  constructor(id, dimension, strandsContext) {
    this.id = id;
    this.strandsContext = strandsContext;
    this.dimension = dimension;
    this.structProperties = null;
    // Schema for struct storage buffers (set by uniformStorage when buffer has a struct layout).
    // When set, buf.get(idx) returns a field proxy instead of a scalar StrandsNode.
    this._schema = null;

    // For varying variables, the value that reads currently share.
    this._current = null;
    this.isStrandsNode = true;

    // Store original identifier for varying variables
    const dag = this.strandsContext.dag;
    const nodeData = getNodeDataFromID(dag, this.id);
    if (nodeData && nodeData.identifier) {
      this._originalIdentifier = nodeData.identifier;
    }
    if (nodeData) {
      this._originalBaseType = nodeData.baseType;
      this._originalDimension = nodeData.dimension;
    }
  }
  withStructProperties(properties) {
    this.structProperties = properties;
    return this;
  }
  copy() {
    return createStrandsNode(this.id, this.dimension, this.strandsContext);
  }
  typeInfo() {
    return {
      baseType: this._originalBaseType || BaseType.FLOAT,
      dimension: this.dimension
    };
  }
  bridge(value) {
    const { dag } = this.strandsContext;
    const orig = getNodeDataFromID(dag, this.id);
    const baseType = orig?.baseType ?? BaseType.FLOAT;

    let newValueID;
    let newValueDimension;
    if (value?.isStrandsNode) {
      newValueID = value.id;
      newValueDimension = value.dimension;
    } else {
      const newVal = primitiveConstructorNode(
        this.strandsContext,
        { baseType, dimension: this.dimension },
        value
      );
      newValueID = newVal.id;
      newValueDimension = newVal.dimension;
    }

    // For varying variables, we need both assignment generation AND a way to reference by identifier
    if (this._originalIdentifier) {
      const valueDim = value?.isStrandsNode
        ? value.dimension
        : Array.isArray(value)
          ? value.length
          : 1;
      if (valueDim !== this._originalDimension && valueDim !== 1) {
        dimensionMismatchError(
          this._originalDimension,
          valueDim,
          this._originalIdentifier
        );
      }
      this._storeVarying(newValueID);

      // Reassignment detaches earlier reads.
      this._current = null;

      // Simply update this node to be a variable node with the identifier
      // This ensures it always generates the variable name in expressions
      const variableNodeData = createNodeData({
        nodeType: NodeType.VARIABLE,
        baseType: this._originalBaseType,
        dimension: this._originalDimension,
        identifier: this._originalIdentifier
      });
      const variableID = getOrCreateNode(dag, variableNodeData);

      this.id = variableID; // Point to the variable node for expression generation

      return value?.isStrandsNode
        ? value
        : createStrandsNode(newValueID, newValueDimension, this.strandsContext);
    } else {
      this.id = newValueID; // For non-varying variables, just update to new value
    }

    return this;
  }
  bridgeSwizzle(swizzlePattern, value) {
    if (!this._originalIdentifier) {
      const { dag } = this.strandsContext;
      const orig = getNodeDataFromID(dag, this.id);
      const baseType = orig?.baseType ?? BaseType.FLOAT;
      const newVal = value?.isStrandsNode
        ? value
        : primitiveConstructorNode(
          this.strandsContext,
          { baseType, dimension: this.dimension },
          value
        );

      // For non-varying variables, just update to the new value.
      this.id = newVal.id;
      return this;
    }

    const name = `${this._originalIdentifier}.${swizzlePattern}`;
    const lanes = swizzleWriteLanes(swizzlePattern, this._originalDimension);
    if (!lanes) {
      userError(
        'type error',
        `Can't assign to \`${name}\`. A swizzle assignment has to use ` +
          'components from just one of xyzw, rgba or stpq, use each ' +
          'component at most once, and only use components that this ' +
          `${this._originalDimension}-component value has.`
      );
    }

    const ctx = this.strandsContext;
    const base = this.getValue();
    const { id: newID } = swizzleWriteNode(ctx, base, lanes, value, name);
    this._storeVarying(newID);

    if (base === this._current?.proxy && this._currentIsAtThisLevel()) {
      // Mutate the shared value so earlier reads see the write.
      base.id = newID;
      this._current.block = ctx.cfg.currentBlock;
    } else if (this._readsAreValues()) {
      // Mutating a value read outside this branch would leak into paths that
      // skip it.
      this._setCurrentValue(newID);
    } else {
      this._current = null;
    }

    return value;
  }
  getValue() {
    if (this._originalIdentifier) {
      if (!this._readsAreValues()) {
        const { id, dimension } = this._varyingReference();
        return createStrandsNode(id, dimension, this.strandsContext);
      }
      if (this._restoreCurrent()) {
        return this._current.proxy;
      }

      const { id: varyingID } = this._varyingReference();
      const { id } = snapshotNode(this.strandsContext, varyingID);
      return this._setCurrentValue(id, this._current);
    }

    return this;
  }

  // Reads outside hooks, and in for loop headers, which run on every
  // iteration, refer to the variable itself.
  _readsAreValues() {
    const ctx = this.strandsContext;
    return !!ctx.activeHook && ctx.loopPhase !== 'header';
  }
  _varyingReference() {
    return variableNode(
      this.strandsContext,
      {
        baseType: this._originalBaseType,
        dimension: this._originalDimension
      },
      this._originalIdentifier
    );
  }
  _storeVarying(valueID) {
    const { dag, cfg } = this.strandsContext;
    const { id: targetVarID } = this._varyingReference();
    const assignmentID = getOrCreateNode(
      dag,
      createNodeData({
        nodeType: NodeType.ASSIGNMENT,
        dependsOn: [targetVarID, valueID],
        phiBlocks: []
      })
    );
    recordInBasicBlock(cfg, cfg.currentBlock, assignmentID);

    // Older values no longer match the varying.
    if (this._current) this._current.previous = null;
  }
  _setCurrentValue(id, previous = null) {
    const ctx = this.strandsContext;
    const current = {
      proxy: null,
      hook: ctx.activeHook,
      block: ctx.cfg.currentBlock,
      conditionalDepth: ctx.conditionalDepth,
      loop: ctx.activeLoop,
      previous
    };
    current.proxy = createStrandsNode(id, this._originalDimension, ctx, newID => {
      if (!this._restoreCurrent() || this._current !== current) {
        // No longer current, so the write stays local to this value.
        current.detached = true;
        return;
      }
      this._storeVarying(newID);
      current.block = ctx.cfg.currentBlock;
      current.conditionalDepth = ctx.conditionalDepth;
    });
    this._current = current;
    return current.proxy;
  }

  // Values from another loop aren't shared, because a later iteration may
  // start after the varying has changed.
  _currentIsVisible(current = this._current) {
    const ctx = this.strandsContext;
    return (
      !!current &&
      !current.detached &&
      current.hook === ctx.activeHook &&
      current.loop === ctx.activeLoop &&
      blockDominates(ctx.cfg, current.block, ctx.cfg.currentBlock)
    );
  }

  // Falls back to the newest visible earlier value, e.g. the one from before a
  // loop that only reads the varying.
  _restoreCurrent() {
    let current = this._current;
    while (current && !this._currentIsVisible(current)) {
      current = current.previous;
    }
    if (current) this._current = current;
    return !!current;
  }
  _currentIsAtThisLevel() {
    const ctx = this.strandsContext;
    return (
      this._currentIsVisible() &&
      this._current.conditionalDepth === ctx.conditionalDepth
    );
  }

  get(index) {
    const nodeData = getNodeDataFromID(this.strandsContext.dag, this.id);

    // Validate baseType is 'storage'
    // For struct storage buffers, return a proxy with per-field getters/setters
    if (nodeData.baseType === 'storage' && this._schema) {
      return createStructArrayElementProxy(
        this.strandsContext,
        this,
        index,
        this._schema
      );
    }

    // Create array access node for storage and non-storage (vector) access
    const { id, dimension } = arrayAccessNode(
      this.strandsContext,
      this,
      index,
      'read'
    );
    return createStrandsNode(id, dimension, this.strandsContext);
  }

  set(index, value) {
    // Validate baseType is 'storage' and has _originalIdentifier
    const nodeData = getNodeDataFromID(this.strandsContext.dag, this.id);
    if (nodeData.baseType !== 'storage') {
      throw new Error('set() can only be used on storage buffers');
    }
    if (!this._originalIdentifier) {
      throw new Error(
        'set() can only be used on storage buffers with an identifier'
      );
    }

    // If value is a plain object (struct literal), expand to per-field assignments
    // e.g. buf[idx] = { position: pos, velocity: vel }
    // becomes buf[idx].position = pos; buf[idx].velocity = vel;
    if (
      value !== null &&
      typeof value === 'object' &&
      !value.isStrandsNode &&
      this._schema
    ) {
      const proxy = createStructArrayElementProxy(
        this.strandsContext,
        this,
        index,
        this._schema
      );
      for (const [fieldName, fieldValue] of Object.entries(value)) {
        proxy[fieldName] = fieldValue;
      }
      return this;
    }

    // Create array assignment node: buffer.set(index, value) -> buffer[index] = value
    // This creates an ASSIGNMENT node and records it in the CFG basic block
    // CFG preserves sequential order, preventing reordering of assignments
    arrayAssignmentNode(this.strandsContext, this, index, value);

    // Return this for chaining
    return this;
  }
}
export function createStrandsNode(id, dimension, strandsContext, onRebind) {
  return new Proxy(
    new StrandsNode(id, dimension, strandsContext),
    swizzleTrap(id, dimension, strandsContext, onRebind)
  );
}
