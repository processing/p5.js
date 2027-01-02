import noiseGLSL from './shaders/functions/noise3DGLSL.glsl';
import randomGLSL from './shaders/functions/randomGLSL.glsl';
import randomVertGLSL from './shaders/functions/randomVertGLSL.glsl';
import {
  NodeType,
  OpCodeToSymbol,
  BlockType,
  OpCode,
  NodeTypeToName,
  isStructType,
  BaseType,
  StatementType,
  DataType,
  INSTANCE_ID_VARYING_NAME,
  HOOK_PARAM_PREFIX,
  formatFloatLiteral
} from '../strands/ir_types';
import { getNodeDataFromID, extractNodeTypeInfo } from '../strands/ir_dag';
import * as FES from '../strands/strands_FES';
import * as build from '../strands/ir_builders';
import { CPU_STORAGE_TEX_WIDTH } from './cpuStorageTexture';
function shouldCreateTemp(dag, nodeID) {
  const nodeType = dag.nodeTypes[nodeID];
  if (nodeType !== NodeType.OPERATION) return false;
  if (dag.baseTypes[nodeID] === BaseType.SAMPLER2D) return false;
  // A snapshot must be read where it is recorded, even if used only once.
  if (dag.opCodes[nodeID] === OpCode.Unary.SNAPSHOT) return true;
  const uses = dag.usedBy[nodeID] || [];
  return uses.length > 1;
}
const TypeNames = {
  float1: 'float',
  float2: 'vec2',
  float3: 'vec3',
  float4: 'vec4',
  int1: 'int',
  int2: 'ivec2',
  int3: 'ivec3',
  int4: 'ivec4',
  bool1: 'bool',
  bool2: 'bvec2',
  bool3: 'bvec3',
  bool4: 'bvec4',
  mat2: 'mat2x2',
  mat3: 'mat3x3',
  mat4: 'mat4x4'
};
const cfgHandlers = {
  [BlockType.DEFAULT]: (blockID, strandsContext, generationContext) => {
    const { dag, cfg } = strandsContext;
    const instructions = cfg.blockInstructions[blockID] || [];
    for (const nodeID of instructions) {
      const nodeType = dag.nodeTypes[nodeID];
      if (shouldCreateTemp(dag, nodeID)) {
        const declaration = glslBackend.generateDeclaration(
          generationContext,
          dag,
          nodeID
        );
        generationContext.write(declaration);
      }
      if (nodeType === NodeType.STATEMENT) {
        glslBackend.generateStatement(generationContext, dag, nodeID);
      }
      if (nodeType === NodeType.ASSIGNMENT) {
        glslBackend.generateAssignment(generationContext, dag, nodeID);
        generationContext.visitedNodes.add(nodeID);
      }
    }
  },
  [BlockType.BRANCH](blockID, strandsContext, generationContext) {
    const { dag, cfg } = strandsContext;
    // Find all phi nodes in this branch block and declare them
    const blockInstructions = cfg.blockInstructions[blockID] || [];
    for (const nodeID of blockInstructions) {
      const node = getNodeDataFromID(dag, nodeID);
      if (node.nodeType === NodeType.PHI) {
        // Phi nodes need their own variables to avoid aliasing inputs.
        const tmp = `T${generationContext.nextTempID++}`;
        generationContext.tempNames[nodeID] = tmp;
        const T = extractNodeTypeInfo(dag, nodeID);
        const typeName = glslBackend.getTypeName(T.baseType, T.dimension);
        generationContext.write(`${typeName} ${tmp};`);
      }
    }
    this[BlockType.DEFAULT](blockID, strandsContext, generationContext);
  },
  [BlockType.IF_COND](blockID, strandsContext, generationContext) {
    const { dag, cfg } = strandsContext;
    const conditionID = cfg.blockConditions[blockID];
    const condExpr = glslBackend.generateExpression(
      generationContext,
      dag,
      conditionID
    );
    generationContext.write(`if (${condExpr})`);
    this[BlockType.DEFAULT](blockID, strandsContext, generationContext);
  },
  [BlockType.ELSE_COND](blockID, strandsContext, generationContext) {
    generationContext.write(`else`);
    this[BlockType.DEFAULT](blockID, strandsContext, generationContext);
  },
  [BlockType.IF_BODY](blockID, strandsContext, generationContext) {
    this[BlockType.DEFAULT](blockID, strandsContext, generationContext);
    this.assignPhiNodeValues(blockID, strandsContext, generationContext);
  },
  [BlockType.SCOPE_START](blockID, strandsContext, generationContext) {
    generationContext.write(`{`);
    generationContext.indent++;
  },
  [BlockType.SCOPE_END](blockID, strandsContext, generationContext) {
    generationContext.indent--;
    generationContext.write(`}`);
  },
  [BlockType.MERGE](blockID, strandsContext, generationContext) {
    this[BlockType.DEFAULT](blockID, strandsContext, generationContext);
  },
  [BlockType.FUNCTION](blockID, strandsContext, generationContext) {
    this[BlockType.DEFAULT](blockID, strandsContext, generationContext);
  },
  [BlockType.FOR](blockID, strandsContext, generationContext) {
    const { dag, cfg } = strandsContext;
    const instructions = cfg.blockInstructions[blockID] || [];

    generationContext.write(`for (`);

    // Set flag to suppress semicolon on the last statement
    const originalSuppressSemicolon = generationContext.suppressSemicolon;

    for (let i = 0; i < instructions.length; i++) {
      const nodeID = instructions[i];
      const node = getNodeDataFromID(dag, nodeID);
      const isLast = i === instructions.length - 1;

      // Suppress semicolon on the last statement
      generationContext.suppressSemicolon = isLast;

      if (shouldCreateTemp(dag, nodeID)) {
        const declaration = glslBackend.generateDeclaration(
          generationContext,
          dag,
          nodeID
        );
        generationContext.write(declaration);
      }
      if (node.nodeType === NodeType.STATEMENT) {
        glslBackend.generateStatement(generationContext, dag, nodeID);
      }
      if (node.nodeType === NodeType.ASSIGNMENT) {
        glslBackend.generateAssignment(generationContext, dag, nodeID);
        generationContext.visitedNodes.add(nodeID);
      }
    }

    // Restore original flag
    generationContext.suppressSemicolon = originalSuppressSemicolon;

    generationContext.write(`)`);
  },
  assignPhiNodeValues(blockID, strandsContext, generationContext) {
    const { dag, cfg } = strandsContext;
    // Find all phi nodes that this block feeds into
    const successors = cfg.outgoingEdges[blockID] || [];
    for (const successorBlockID of successors) {
      const instructions = cfg.blockInstructions[successorBlockID] || [];
      for (const nodeID of instructions) {
        const node = getNodeDataFromID(dag, nodeID);
        if (node.nodeType === NodeType.PHI) {
          // Find which input of this phi node corresponds to our block
          const branchIndex = node.phiBlocks?.indexOf(blockID);
          if (branchIndex !== -1 && branchIndex < node.dependsOn.length) {
            const sourceNodeID = node.dependsOn[branchIndex];
            const tempName = generationContext.tempNames[nodeID];
            if (tempName && sourceNodeID !== null) {
              const sourceExpr = glslBackend.generateExpression(
                generationContext,
                dag,
                sourceNodeID
              );
              generationContext.write(`${tempName} = ${sourceExpr};`);
            }
          }
        }
      }
    }
  }
};
export const glslBackend = {
  hookEntry(hookType) {
    const firstLine = `(${hookType.parameters
      .flatMap(param => {
        return `${param.qualifiers?.length ? param.qualifiers.join(' ') : ''}${param.type.typeName} ${HOOK_PARAM_PREFIX}${param.name}`;
      })
      .join(', ')}) {`;
    return firstLine;
  },
  getNoiseShaderSnippet() {
    return noiseGLSL;
  },
  getRandomFragmentShaderSnippet() {
    return randomGLSL;
  },
  getRandomVertexShaderSnippet() {
    return randomVertGLSL;
  },

  getTypeName(baseType, dimension) {
    const primitiveTypeName = TypeNames[baseType + dimension];
    if (!primitiveTypeName) {
      return baseType;
    }
    return primitiveTypeName;
  },
  generateHookUniformKey(name, typeInfo) {
    return `${this.getTypeName(typeInfo.baseType, typeInfo.dimension)} ${name}`;
  },
  generateVaryingVariable(varName, typeInfo) {
    return `${typeInfo.fnName} ${varName}`;
  },
  generateLocalDeclaration(varName, typeInfo) {
    const typeName = typeInfo.fnName;
    return `${typeName} ${varName};`;
  },
  generateStatement(generationContext, dag, nodeID) {
    const node = getNodeDataFromID(dag, nodeID);
    // Generate the expression followed by semicolon (unless suppressed)
    const semicolon = generationContext.suppressSemicolon ? '' : ';';
    if (node.statementType === StatementType.DISCARD) {
      generationContext.write(`discard${semicolon}`);
    } else if (node.statementType === StatementType.BREAK) {
      generationContext.write(`break${semicolon}`);
    } else if (node.statementType === StatementType.EXPRESSION) {
      const exprNodeID = node.dependsOn[0];
      const expr = this.generateExpression(generationContext, dag, exprNodeID);
      generationContext.write(`${expr}${semicolon}`);
    } else if (node.statementType === StatementType.EMPTY) {
      generationContext.write(semicolon);
    } else if (node.statementType === StatementType.EARLY_RETURN) {
      const exprNodeID = node.dependsOn[0];
      const expr = this.generateExpression(generationContext, dag, exprNodeID);
      generationContext.write(`return ${expr}${semicolon}`);
    }
  },
  generateAssignment(generationContext, dag, nodeID) {
    const node = getNodeDataFromID(dag, nodeID);
    // dependsOn[0] = targetNodeID, dependsOn[1] = sourceNodeID
    const targetNodeID = node.dependsOn[0];
    const sourceNodeID = node.dependsOn[1];

    // Generate the target expression (could be variable or swizzle)
    const targetExpr = this.generateExpression(
      generationContext,
      dag,
      targetNodeID
    );
    const sourceExpr = this.generateExpression(
      generationContext,
      dag,
      sourceNodeID
    );
    const semicolon = generationContext.suppressSemicolon ? '' : ';';

    // Generate assignment if we have both target and source
    if (targetExpr && sourceExpr && targetExpr !== sourceExpr) {
      generationContext.write(`${targetExpr} = ${sourceExpr}${semicolon}`);
    }
  },
  generateDeclaration(generationContext, dag, nodeID) {
    const expr = this.generateExpression(generationContext, dag, nodeID);
    const tmp = `T${generationContext.nextTempID++}`;
    generationContext.tempNames[nodeID] = tmp;
    const T = extractNodeTypeInfo(dag, nodeID);
    const typeName = this.getTypeName(T.baseType, T.dimension);
    return `${typeName} ${tmp} = ${expr};`;
  },
  generateReturnStatement(
    strandsContext,
    generationContext,
    rootNodeID,
    returnType
  ) {
    if (!returnType) {
      generationContext.write('return;');
      return;
    }
    const dag = strandsContext.dag;
    const rootNode = getNodeDataFromID(dag, rootNodeID);
    if (isStructType(returnType) && rootNode.identifier) {
      const structTypeInfo = returnType;
      for (let i = 0; i < structTypeInfo.properties.length; i++) {
        const prop = structTypeInfo.properties[i];
        const val = this.generateExpression(
          generationContext,
          dag,
          rootNode.dependsOn[i]
        );
        if (prop.name !== val) {
          generationContext.write(
            `${rootNode.identifier}.${prop.name} = ${val};`
          );
        }
      }
    }
    generationContext.write(
      `return ${this.generateExpression(generationContext, dag, rootNodeID)};`
    );
  },
  generateExpression(generationContext, dag, nodeID) {
    const node = getNodeDataFromID(dag, nodeID);
    if (generationContext.tempNames?.[nodeID]) {
      return generationContext.tempNames[nodeID];
    }
    switch (node.nodeType) {
      case NodeType.LITERAL:
        if (node.baseType === BaseType.FLOAT) {
          return formatFloatLiteral(node.value);
        } else {
          return node.value;
        }
      case NodeType.VARIABLE:
        // Track shared variable usage context
        if (
          generationContext.shaderContext &&
          generationContext.strandsContext?.sharedVariables?.has(
            node.identifier
          )
        ) {
          const sharedVar =
            generationContext.strandsContext.sharedVariables.get(
              node.identifier
            );
          if (generationContext.shaderContext === 'vertex') {
            sharedVar.usedInVertex = true;
          } else if (generationContext.shaderContext === 'fragment') {
            sharedVar.usedInFragment = true;
          }
        }

        // Detect instanceID usage in fragment context and rewrite to varying name
        if (
          node.identifier === this.instanceIdReference() &&
          generationContext.shaderContext === 'fragment'
        ) {
          generationContext.strandsContext._instanceIDUsedInFragment = true;
          return INSTANCE_ID_VARYING_NAME;
        }

        return node.identifier;
      case NodeType.OPERATION: {
        const useParantheses = node.usedBy.length > 0;
        if (node.opCode === OpCode.Nary.CONSTRUCTOR) {
          // TODO: differentiate casts and constructors for more efficient codegen.
          // if (node.dependsOn.length === 1 && node.dimension === 1) {
          //   return this.generateExpression(generationContext, dag, node.dependsOn[0]);
          // }
          if (node.baseType === BaseType.SAMPLER2D) {
            return this.generateExpression(
              generationContext,
              dag,
              node.dependsOn[0]
            );
          }
          const T = this.getTypeName(node.baseType, node.dimension);
          const deps = node.dependsOn.map(dep =>
            this.generateExpression(generationContext, dag, dep)
          );
          return `${T}(${deps.join(', ')})`;
        }
        if (node.opCode === OpCode.Nary.FUNCTION_CALL) {
          const storageListCall = this.generateStorageListCall(
            generationContext,
            node
          );
          if (storageListCall !== null) return storageListCall;
          const functionArgs = node.dependsOn.map(arg =>
            this.generateExpression(generationContext, dag, arg)
          );
          return `${node.identifier}(${functionArgs.join(', ')})`;
        }
        if (node.opCode === OpCode.Nary.TERNARY) {
          const [condID, trueID, falseID] = node.dependsOn;
          const cond = this.generateExpression(generationContext, dag, condID);
          const trueExpr = this.generateExpression(
            generationContext,
            dag,
            trueID
          );
          const falseExpr = this.generateExpression(
            generationContext,
            dag,
            falseID
          );
          return `(${cond} ? ${trueExpr} : ${falseExpr})`;
        }
        if (node.opCode === OpCode.Binary.MEMBER_ACCESS) {
          const [lID, rID] = node.dependsOn;
          const lName = this.generateExpression(generationContext, dag, lID);
          const rName = this.generateExpression(generationContext, dag, rID);
          return `${lName}.${rName}`;
        }
        if (node.opCode === OpCode.Unary.SNAPSHOT) {
          return this.generateExpression(
            generationContext,
            dag,
            node.dependsOn[0]
          );
        }
        if (node.opCode === OpCode.Unary.SWIZZLE) {
          const parentID = node.dependsOn[0];
          const parentExpr = this.generateExpression(
            generationContext,
            dag,
            parentID
          );
          return `${parentExpr}.${node.swizzle}`;
        }
        if (node.opCode === OpCode.Binary.ARRAY_ACCESS) {
          const storageRead = this.generateStorageRead(
            generationContext,
            dag,
            node
          );
          if (storageRead !== null) return storageRead;
          const [bufferID, indexID] = node.dependsOn;
          const bufferExpr = this.generateExpression(
            generationContext,
            dag,
            bufferID
          );
          const indexExpr = this.generateExpression(
            generationContext,
            dag,
            indexID
          );
          return `${bufferExpr}[${indexExpr}]`;
        }
        if (node.dependsOn.length === 2) {
          const [lID, rID] = node.dependsOn;
          const left = this.generateExpression(generationContext, dag, lID);
          const right = this.generateExpression(generationContext, dag, rID);

          // Special case for modulo: use mod() function for floats in GLSL
          if (node.opCode === OpCode.Binary.MODULO) {
            const leftNode = getNodeDataFromID(dag, lID);
            const rightNode = getNodeDataFromID(dag, rID);
            // If either operand is float, use mod() function
            if (
              leftNode.baseType === BaseType.FLOAT ||
              rightNode.baseType === BaseType.FLOAT
            ) {
              return `mod(${left}, ${right})`;
            }
            // For integers, use % operator
            return `(${left} % ${right})`;
          }

          const opSym = OpCodeToSymbol[node.opCode];
          if (useParantheses) {
            return `(${left} ${opSym} ${right})`;
          } else {
            return `${left} ${opSym} ${right}`;
          }
        }
        if (
          node.opCode === OpCode.Unary.LOGICAL_NOT ||
          node.opCode === OpCode.Unary.NEGATE ||
          node.opCode === OpCode.Unary.PLUS
        ) {
          const [i] = node.dependsOn;
          const val = this.generateExpression(generationContext, dag, i);
          const sym = OpCodeToSymbol[node.opCode];
          return `${sym}${val}`;
        }
        return FES.internalError(
          `Operation with opCode ${node.opCode} is not supported in expressions`
        );
      }
      case NodeType.PHI:
        // Phi nodes represent conditional merging of values
        // If this phi node has an identifier (like varying variables), use that
        if (node.identifier) {
          return node.identifier;
        }
        // Otherwise, they should have been declared as temporary variables
        // and assigned in the appropriate branches
        if (generationContext.tempNames?.[nodeID]) {
          return generationContext.tempNames[nodeID];
        } else {
          // If no temp was created, this phi node only has one input
          // so we can just use that directly
          const validInputs = node.dependsOn.filter(id => id !== null);
          if (validInputs.length > 0) {
            return this.generateExpression(
              generationContext,
              dag,
              validInputs[0]
            );
          } else {
            throw new Error(`No valid inputs for node`);
          }
        }
      case NodeType.ASSIGNMENT:
        return FES.internalError(
          `ASSIGNMENT nodes should not be used as expressions`
        );
      default:
        return FES.internalError(
          `${NodeTypeToName[node.nodeType]} code generation not implemented yet`
        );
    }
  },
  generateBlock(blockID, strandsContext, generationContext) {
    const type = strandsContext.cfg.blockTypes[blockID];
    const handler = cfgHandlers[type] || cfgHandlers[BlockType.DEFAULT];
    handler.call(cfgHandlers, blockID, strandsContext, generationContext);
  },

  createGetTextureCall(strandsContext, args) {
    // In GLSL, getTexture is straightforward - just pass through the args
    // First argument should be a texture (sampler2D), second should be coordinates
    const { id, dimension } = build.functionCallNode(
      strandsContext,
      'getTexture',
      args,
      {
        overloads: [
          {
            params: [DataType.sampler2D, DataType.float2],
            returnType: DataType.float4
          }
        ]
      }
    );
    return { id, dimension };
  },

  // Looks up the storage uniform behind an array access, if any.
  storageInfoOf(generationContext, dag, bufferID) {
    const buffer = getNodeDataFromID(dag, bufferID);
    if (buffer.nodeType !== NodeType.VARIABLE || !buffer.identifier) {
      return null;
    }
    const uniform = generationContext.strandsContext?.uniforms?.find(
      ({ name }) => name === buffer.identifier
    );
    if (!uniform || uniform.typeInfo.baseType !== 'storage') return null;
    return { name: buffer.identifier, typeInfo: uniform.typeInfo };
  },

  // Emits a data-texture fetch for a storage read in a render shader, or
  // null when this access is not such a read (compute shaders keep the
  // legacy output: their GLSL is never compiled on the CPU fallback path).
  // Layout matches `cpuStorageTexture.js`: fixed texture width, one texel
  // per scalar, texel-aligned fields, dynamic stride for rebinding.
  generateStorageRead(generationContext, dag, node) {
    if (generationContext.shaderContext === 'compute') return null;
    const [bufferID, indexID] = node.dependsOn;
    const info = this.storageInfoOf(generationContext, dag, bufferID);
    if (!info) return null;
    const index = `int(${this.generateExpression(generationContext, dag, indexID)})`;
    const at = texel =>
      `texelFetch(${info.name}, ivec2((${texel}) % ${CPU_STORAGE_TEX_WIDTH}, (${texel}) / ${CPU_STORAGE_TEX_WIDTH}), 0)`;
    const wrapScalar = fetch => {
      if (info.typeInfo.arrayType === 'int') return `int(${fetch}.r)`;
      if (info.typeInfo.arrayType === 'uint') return `uint(${fetch}.r)`;
      return `${fetch}.r`;
    };
    if (!node.identifier) {
      return wrapScalar(at(`(${index})`));
    }
    const field = info.typeInfo.schema?.fields.find(
      f => f.name === node.identifier
    );
    if (!field) {
      return FES.internalError(
        `Unknown storage field "${node.identifier}" in the CPU compute fallback.`
      );
    }
    let offset = 0;
    for (const candidate of info.typeInfo.schema.fields) {
      if (candidate.name === field.name) break;
      offset += Math.max(1, Math.ceil(candidate.dim / 4));
    }
    const base = `((${index}) * ${info.name}_stride + ${offset})`;
    const channels = 'rgba';
    if (field.dim === 1) {
      return wrapScalar(at(base));
    }
    if (field.dim <= 4) {
      return `${at(base)}.${channels.slice(0, field.dim)}`;
    }
    const parts = [];
    for (let k = 0; k < field.dim; k++) {
      parts.push(`${at(`(${base} + ${(k / 4) | 0})`)}.${channels[k % 4]}`);
    }
    return `${this.getTypeName(BaseType.FLOAT, field.dim)}(${parts.join(', ')})`;
  },

  // List length reads become a uniform in render shaders; appending from a
  // render shader makes no sense and fails with a clear message instead.
  generateStorageListCall(generationContext, node) {
    if (generationContext.shaderContext === 'compute') return null;
    if (node.identifier.startsWith('_p5_length_')) {
      const listName = node.identifier.slice('_p5_length_'.length);
      return `(${listName}_count)`;
    }
    if (
      node.identifier.startsWith('_p5_push_') ||
      node.identifier.startsWith('_p5_pop_')
    ) {
      return FES.userError(
        'unsupported feature',
        'Storage lists can only be appended to from compute shaders, not from ' +
          'material or filter shaders.'
      );
    }
    return null;
  },

  instanceIdReference() {
    return 'gl_InstanceID';
  },

  generateInstanceIDVarying() {
    return {
      name: INSTANCE_ID_VARYING_NAME,
      declaration: `int ${INSTANCE_ID_VARYING_NAME}`,
      source: 'gl_InstanceID',
      interpolation: 'flat'
    };
  },

  // Declares CPU storage buffers as data textures for render shaders, so
  // `uniformStorage()` reads work on WebGL. Each buffer becomes a sampler
  // plus `stride`  uniforms describing the packed layout (see `cpuStorageTexture.js`).
  addStorageBufferBindingsToDeclarations(strandsContext) {
    if (!strandsContext.renderer || !strandsContext.baseShader) return;

    for (const { name, typeInfo } of strandsContext.uniforms) {
      if (typeInfo.baseType === 'storage') {
        if (typeInfo.isStorageList) {
          const declaration =
            `uniform sampler2D ${name};\n` +
            `uniform int ${name}_stride;` +
            `\nuniform int ${name}_count;`;
          strandsContext.vertexDeclarations.add(declaration);
          strandsContext.fragmentDeclarations.add(declaration);
        } else {
          const declaration =
            `uniform sampler2D ${name};\n` + `uniform int ${name}_stride;`;
          strandsContext.vertexDeclarations.add(declaration);
          strandsContext.fragmentDeclarations.add(declaration);
        }
      }
    }
  }
};
