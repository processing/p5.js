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
  VERTEX_PROPERTY_VARYING_PREFIX,
  HOOK_PARAM_PREFIX,
  formatFloatLiteral
} from '../strands/ir_types';
import { getNodeDataFromID, extractNodeTypeInfo } from '../strands/ir_dag';
import * as FES from '../strands/strands_FES';
import * as build from '../strands/ir_builders';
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

        // Fragment hooks can't read attributes, so they read a varying that
        // the vertex shader fills in from the attribute
        if (
          generationContext.shaderContext &&
          generationContext.strandsContext?.vertexProperties?.has(
            node.identifier
          )
        ) {
          const vertexProperty =
            generationContext.strandsContext.vertexProperties.get(
              node.identifier
            );
          if (generationContext.shaderContext === 'fragment') {
            vertexProperty.usedInFragment = true;
            return `${VERTEX_PROPERTY_VARYING_PREFIX}${node.identifier}`;
          }
          vertexProperty.usedInVertex = true;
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

  generateVertexPropertyDeclaration(name, typeInfo) {
    return `IN ${typeInfo.fnName} ${name};`;
  },

  generateVertexPropertyVarying(name, typeInfo) {
    return {
      declaration: `${typeInfo.fnName} ${VERTEX_PROPERTY_VARYING_PREFIX}${name}`,
      source: name
    };
  }
};
