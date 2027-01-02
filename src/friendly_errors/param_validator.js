/**
 * @for p5
 */
import 'zod/compile';
import * as constants from '../core/constants.js';
import * as z from 'zod/mini';
import dataDoc from '../../docs/parameterData.json';
import { FES } from './fes.js';
import {
  errorStackParser,
  processStack,
  getFriendlyStack
} from './stacktrace.js';
import { strandsBuiltinFunctions } from '../strands/strands_builtins.js';
import { BaseType, DataType } from '../strands/ir_types.js';

z.config(z.locales.en());
let documentationData = dataDoc;

function validateParams(p5, fn, lifecycles) {
  // Cache for Zod schemas
  let schemaRegistry = new Map();
  let strandsSchemaRegistry = new Map();

  // Mapping names of p5 types to their constructor functions.
  // p5Constructors:
  //   - Color: f()
  //   - Graphics: f()
  //   - Vector: f()
  // and so on.
  // const p5Constructors = {};
  // NOTE: This is a tempt fix for unit test but is not correct
  // Attaced constructors are `undefined`
  const p5Constructors = Object.keys(p5).reduce((acc, val) => {
    if (
      val.match(/^[A-Z]/) && // Starts with a capital
      !val.match(/^[A-Z][A-Z0-9]*$/) && // Is not an all caps constant
      p5[val] instanceof Function // Is a function
    ) {
      acc[val] = p5[val];
    }
    return acc;
  }, {});

  function loadP5Constructors() {
    // Make a list of all p5 classes to be used for argument validation
    // This must be done only when everything has loaded otherwise we get
    // an empty array
    for (let key of Object.keys(p5)) {
      // Get a list of all constructors in p5. They are functions whose names
      // start with a capital letter
      if (typeof p5[key] === 'function' && key[0] !== key[0].toLowerCase()) {
        p5Constructors[key] = p5[key];
      }
    }
  }

  // `constantsMap` maps constants to their values, e.g.
  // {
  //   ADD: 'lighter',
  //   ALT: 18,
  //   ARROW: 'default',
  //   AUTO: 'auto',
  //   ...
  // }
  const constantsMap = {};
  for (const [key, value] of Object.entries(constants)) {
    constantsMap[key] = value;
  }

  // Start initializing `schemaMap` with primitive types. `schemaMap` will
  // eventually contain both primitive types and web API objects.
  const schemaMap = {
    Any: z.any(),
    Array: z.array(z.any()),
    Boolean: z.boolean(),
    Function: z.function(),
    Integer: z.number().check(z.int()),
    Number: z.union([z.number(), z.literal(Infinity), z.literal(-Infinity)]),
    Object: z.object({}),
    String: z.string()
  };

  const webAPIObjects = [
    'AudioNode',
    'HTMLCanvasElement',
    'HTMLElement',
    'KeyboardEvent',
    'MouseEvent',
    'RegExp',
    'TouchEvent',
    'UIEvent',
    'WheelEvent'
  ];

  function generateWebAPISchemas(apiObjects) {
    return apiObjects.reduce((acc, obj) => {
      acc[obj] = z.custom(data => data instanceof globalThis[obj], {
        message: `Expected a ${obj}`
      });
      return acc;
    }, {});
  }

  const webAPISchemas = generateWebAPISchemas(webAPIObjects);
  // Add web API schemas to the schema map.
  Object.assign(schemaMap, webAPISchemas);

  // For mapping 0-indexed parameters to their ordinal representation, e.g.
  // "first" for 0, "second" for 1, "third" for 2, etc.
  const ordinals = [
    'first',
    'second',
    'third',
    'fourth',
    'fifth',
    'sixth',
    'seventh',
    'eighth',
    'ninth',
    'tenth'
  ];

  function extractFuncNameAndClass(func) {
    const ichDot = func.lastIndexOf('.');
    const funcName = func.slice(ichDot + 1);
    const funcClass = func.slice(0, ichDot !== -1 ? ichDot : 0) || 'p5';
    return { funcName, funcClass };
  }

  function validBracketNesting(type) {
    let level = 0;
    for (let i = 0; i < type.length; i++) {
      if (type[i] === '[') {
        level++;
      } else if (type[i] === ']') {
        level--;
        if (level < 0) return false;
      }
    }
    return level === 0;
  }

  /**
   * Builds Zod parameter schemas for functions running inside an active
   * `p5.strands` shader context, mapping GLSL overloads and dual-mode APIs
   * rather than falling back to JS-only parameter documentation.
   */
  const isComputeSafeStrandsType = info =>
    info.baseType !== BaseType.MAT &&
    info.baseType !== BaseType.SAMPLER2D &&
    info.baseType !== BaseType.SAMPLER &&
    info.baseType !== 'storage';

  const makeStrandsNodeSchema = (predicate, label = 'StrandsNode') =>
    z.custom(
      val =>
        Boolean(
          val &&
            val.isStrandsNode &&
            (!predicate ||
              typeof val.typeInfo !== 'function' ||
              predicate(val.typeInfo()))
        ),
      { message: `Input not instance of ${label}` }
    );

  const strandsValueNodeSchema = makeStrandsNodeSchema(isComputeSafeStrandsType);
  const strandsScalarNodeSchema = makeStrandsNodeSchema(
    info =>
      isComputeSafeStrandsType(info) &&
      (info.dimension === 1 || info.dimension === null)
  );
  const strandsVec3NodeSchema = makeStrandsNodeSchema(
    info =>
      isComputeSafeStrandsType(info) &&
      (info.dimension === 3 || info.dimension === null)
  );
  const strandsMatNodeSchema = dim =>
    makeStrandsNodeSchema(
      info =>
        info.baseType === BaseType.MAT &&
        (dim == null || info.dimension === dim || info.dimension === null)
    );
  const strandsTransformMatNodeSchema = makeStrandsNodeSchema(
    info =>
      info.baseType === BaseType.MAT &&
      (info.dimension === 3 || info.dimension === 4 || info.dimension === null)
  );
  const strandsSamplerNodeSchema = makeStrandsNodeSchema(
    info => info.baseType === BaseType.SAMPLER2D
  );
  const strandsStorageBufferSchema = z.custom(
    val => Boolean(val && (val._isStorageBuffer || val._isStorageList)),
    { message: 'Input not instance of StorageBuffer' }
  );
  const strandsFunctionSchema = z.custom(val => val instanceof Function, {
    message: 'Input not instance of Function'
  });

  const strandsScalarNumberSchema = z.union([
    schemaMap.Number,
    strandsScalarNodeSchema
  ]);
  const strandsIntScalarSchema = z.union([
    schemaMap.Integer,
    strandsScalarNodeSchema
  ]);
  const strandsBoolScalarSchema = z.union([
    schemaMap.Boolean,
    strandsScalarNodeSchema
  ]);

  const makeVectorArraySchema = (
    minLen,
    maxLen,
    elementSchema = strandsScalarNumberSchema
  ) =>
    z.custom(
      val =>
        Array.isArray(val) &&
        val.length >= minLen &&
        val.length <= maxLen &&
        val.every(item => z.validate(elementSchema, item)),
      { message: 'Input not instance of array' }
    );

  const strandsVecArray1to4 = makeVectorArraySchema(1, 4);
  const strandsNumberSchema = z.union([
    schemaMap.Number,
    strandsValueNodeSchema,
    strandsVecArray1to4
  ]);
  const strandsIntSchema = z.union([
    schemaMap.Integer,
    strandsValueNodeSchema,
    makeVectorArraySchema(1, 4, strandsIntScalarSchema)
  ]);
  const strandsBoolSchema = z.union([
    schemaMap.Boolean,
    strandsValueNodeSchema,
    makeVectorArraySchema(1, 4, strandsBoolScalarSchema)
  ]);
  const strandsVecOrArraySchema = z.union([
    strandsValueNodeSchema,
    strandsVecArray1to4
  ]);

  const buildOverloadSchema = tuples =>
    tuples.length === 1 ? tuples[0] : z.union(tuples);

  const expandOptionalTuples = (required, optional = []) => {
    const tuples = [];
    for (let i = 0; i <= optional.length; i++) {
      tuples.push(
        z.tuple([
          ...required,
          ...optional.slice(0, i).map(schema => z.optional(schema))
        ])
      );
    }
    return tuples;
  };

  const strandsTypeToZod = paramType => {
    if (paramType.baseType === BaseType.MAT) {
      return strandsMatNodeSchema(paramType.dimension);
    }
    if (paramType.baseType === BaseType.BOOL) {
      return strandsBoolSchema;
    }
    if (paramType.baseType === BaseType.INT) {
      return paramType.dimension === 1
        ? strandsIntScalarSchema
        : strandsIntSchema;
    }
    if (paramType.dimension === 1) {
      return strandsScalarNumberSchema;
    }
    if (paramType.dimension === 3) {
      return z.union([strandsVec3NodeSchema, makeVectorArraySchema(3, 3)]);
    }
    return strandsNumberSchema;
  };

  /**
   * This is a helper function that generates Zod schemas for a function based on
   * the parameter data from `docs/parameterData.json`.
   *
   * Example parameter data for function `background`:
   * "background": {
   *    "overloads": [
   *      ["p5.Color"],
   *      ["String", "Number?"],
   *      ["Number", "Number?"],
   *      ["Number", "Number", "Number", "Number?"],
   *      ["Number[]"],
   *      ["p5.Image", "Number?"]
   *    ]
   *  }
   * Where each array in `overloads` represents a set of valid overloaded
   * parameters, and `?` is a shorthand for `Optional`.
   *
   * @method generateZodSchemasForFunc
   * @private
   * @param {String} func - Name of the function. Expect global functions like `sin` and class methods like `p5.Vector.add`
   * @param {Boolean} [allowStrandsNodes=false] - Whether primitive numeric/boolean types also accept StrandsNode values.
   * @returns {z.ZodSchema} Zod schema
   */
  const generateZodSchemasForFunc = function (func, allowStrandsNodes = false) {
    const { funcName, funcClass } = extractFuncNameAndClass(func);
    let funcInfo = documentationData[funcClass][funcName];

    if (!funcInfo) return;

    let overloads = [];
    if (funcInfo.hasOwnProperty('overloads')) {
      overloads = funcInfo.overloads;
    }

    // Returns a schema for a single type, i.e. z.boolean() for `boolean`.
    const generateTypeSchema = baseType => {
      if (!baseType) return z.any();

      let typeSchema;

      // Check for constants. Note that because we're ultimately interested in the value of
      // the constant, mapping constants to their values via `constantsMap` is
      // necessary.
      if (baseType in constantsMap) {
        typeSchema = z.literal(constantsMap[baseType]);
      }
      // Some more constants are attached directly to p5.prototype, e.g. by addons:
      else if (baseType.match(/^[A-Z][A-Z0-9]*$/) && baseType in fn) {
        typeSchema = z.literal(fn[baseType]);
      }
      // Function types
      else if (baseType.startsWith('function')) {
        typeSchema = z.function();
      }
      // All p5 objects start with `p5` in the documentation, i.e. `p5.Camera`.
      else if (/^p5\.[a-zA-Z0-9]+$/.exec(baseType) || baseType === 'p5') {
        const className = baseType.substring(baseType.indexOf('.') + 1);
        typeSchema = z.instanceof(p5Constructors[className]);
      }
      // For primitive types and web API objects.
      else if (schemaMap[baseType]) {
        typeSchema = schemaMap[baseType];
        if (
          allowStrandsNodes &&
          ['Number', 'Integer', 'Boolean'].includes(baseType)
        ) {
          typeSchema = z.union([typeSchema, strandsValueNodeSchema]);
        }
      }
      // Tuple types
      else if (
        baseType.startsWith('[') &&
        baseType.endsWith(']') &&
        validBracketNesting(baseType.slice(1, -1))
      ) {
        typeSchema = z.tuple(
          baseType
            .slice(1, -1)
            .split(/, */g)
            .map(entry => generateTypeSchema(entry))
        );
      }
      // JavaScript classes, e.g. Request
      else if (baseType.match(/^[A-Z]/) && baseType in window) {
        typeSchema = z.instanceof(window[baseType]);
      }
      // Generate a schema for a single parameter that can be of multiple
      // types / constants, i.e. `String|Number|Array`.
      //
      // Here, z.union() is used over z.enum() (which seems more intuitive) for
      // constants for the following reasons:
      // 1) z.enum() only allows a fixed set of allowable string values. However,
      // our constants sometimes have numeric or non-primitive values.
      // 2) In some cases, the type can be constants or strings, making z.enum()
      // insufficient for the use case.
      else if (
        baseType.includes('|') &&
        baseType.split('|').every(t => validBracketNesting(t))
      ) {
        const types = baseType.split('|');
        typeSchema = z.union(
          types.map(t => generateTypeSchema(t)).filter(s => s !== undefined)
        );
      } else if (baseType.endsWith('[]')) {
        typeSchema = z.array(generateTypeSchema(baseType.slice(0, -2)));
      } else {
        throw new Error(
          `Unsupported type '${baseType}' in parameter validation. Please report this issue.`
        );
      }

      return typeSchema;
    };

    // Generate a schema for a single parameter. In the case where a parameter can
    // be of multiple types, `generateTypeSchema` is called for each type.
    const generateParamSchema = param => {
      const isOptional = param?.endsWith('?');
      param = param?.replace(/\?$/, '');

      const isRest = param?.startsWith('...') && param?.endsWith('[]');
      param = param?.replace(/^\.\.\.(.+)\[\]$/, '$1');

      let schema = generateTypeSchema(param);
      // Fallback to z.custom() because function types are no longer
      // returns a Zod schema.
      if (schema.def.type === 'function') {
        schema = z.custom(val => val instanceof Function);
      }

      if (isOptional) {
        schema = z.optional(schema);
      }
      return { schema, rest: isRest };
    };

    // Note that in Zod, `optional()` only checks for undefined, not the absence
    // of value.
    //
    // Let's say we have a function with 3 parameters, and the last one is
    // optional, i.e. func(a, b, c?). If we only have a z.tuple() for the
    // parameters, where the third schema is optional, then we will only be able
    // to validate func(10, 10, undefined), but not func(10, 10), which is
    // a completely valid call.
    //
    // Therefore, on top of using `optional()`, we also have to generate parameter
    // combinations that are valid for all numbers of parameters.
    const generateOverloadCombinations = params => {
      // No optional parameters, return the original parameter list right away.
      if (!params.some(p => p?.endsWith('?'))) {
        return [params];
      }

      const requiredParamsCount = params.filter(
        p => p === null || !p.endsWith('?')
      ).length;
      const result = [];

      for (let i = requiredParamsCount; i <= params.length; i++) {
        result.push(params.slice(0, i));
      }

      return result;
    };

    // Generate schemas for each function overload and merge them
    const overloadSchemas = overloads.flatMap(overload => {
      const combinations = generateOverloadCombinations(overload);

      return combinations.map(combo => {
        const params = combo
          .map(p => generateParamSchema(p))
          .filter(s => s.schema !== undefined);

        let rest;
        if (params.at(-1)?.rest) {
          rest = params.pop();
        }

        let combined = z.tuple(
          params.map(s => s.schema),
          rest?.schema
        );
        // if (rest) {
        //   combined = combined.rest(rest.schema);
        // }
        return combined;
      });
    });

    return overloadSchemas.length === 1
      ? overloadSchemas[0]
      : z.union(overloadSchemas);
  };

  let strandsSpecialSchemas = null;
  const getStrandsSpecialSchemas = () => {
    if (strandsSpecialSchemas) return strandsSpecialSchemas;

    const map = new Map();

    for (const [fnName, overloads] of Object.entries(strandsBuiltinFunctions)) {
      map.set(
        fnName,
        buildOverloadSchema(
          overloads.map(o => z.tuple(o.params.map(strandsTypeToZod)))
        )
      );
    }

    const mixSchema = map.get('mix');
    map.set('lerp', mixSchema);
    map.set(
      'map',
      buildOverloadSchema(
        expandOptionalTuples(
          [
            strandsNumberSchema,
            strandsNumberSchema,
            strandsNumberSchema,
            strandsNumberSchema,
            strandsNumberSchema
          ],
          [strandsBoolScalarSchema]
        )
      )
    );
    map.set(
      'constrain',
      z.tuple([strandsNumberSchema, strandsNumberSchema, strandsNumberSchema])
    );
    map.set(
      'norm',
      z.tuple([strandsNumberSchema, strandsNumberSchema, strandsNumberSchema])
    );
    map.set('sq', z.tuple([strandsNumberSchema]));
    map.set(
      'lerpColor',
      z.tuple([
        strandsVecOrArraySchema,
        strandsVecOrArraySchema,
        z.union([schemaMap.Number, schemaMap.Boolean, strandsValueNodeSchema])
      ])
    );
    map.set('color', generateZodSchemasForFunc('color', false));

    const colorComponentSchema = z.tuple([strandsVecOrArraySchema]);
    for (const fnName of [
      'red',
      'green',
      'blue',
      'alpha',
      'hue',
      'saturation',
      'brightness',
      'lightness'
    ]) {
      map.set(fnName, colorComponentSchema);
    }

    const textureCoordSchema = z.union([
      makeStrandsNodeSchema(
        info =>
          isComputeSafeStrandsType(info) &&
          (info.dimension === 2 || info.dimension === null)
      ),
      makeVectorArraySchema(2, 2)
    ]);
    const textureSchema = z.tuple([strandsSamplerNodeSchema, textureCoordSchema]);
    map.set('getTexture', textureSchema);
    map.set('texture', textureSchema);

    const distScalar4 = z.tuple(Array(4).fill(strandsNumberSchema));
    const distScalar6 = z.tuple(Array(6).fill(strandsNumberSchema));
    map.set(
      'dist',
      buildOverloadSchema([
        z.tuple([strandsVecOrArraySchema, strandsVecOrArraySchema]),
        distScalar4,
        distScalar6
      ])
    );

    const noiseVecOrArray = z.union([
      makeStrandsNodeSchema(
        info =>
          isComputeSafeStrandsType(info) &&
          (info.dimension === null ||
            (info.dimension >= 1 && info.dimension <= 3))
      ),
      makeVectorArraySchema(1, 3)
    ]);
    map.set(
      'noise',
      buildOverloadSchema([
        ...expandOptionalTuples(
          [strandsScalarNumberSchema],
          [strandsScalarNumberSchema, strandsScalarNumberSchema]
        ),
        z.tuple([noiseVecOrArray])
      ])
    );

    const vecScalarElementSchema = z.union([
      schemaMap.Number,
      schemaMap.Boolean,
      strandsScalarNodeSchema
    ]);
    const scalarCtorSchema = z.tuple([vecScalarElementSchema]);
    const vecNodeForDim = dim =>
      makeStrandsNodeSchema(
        info =>
          isComputeSafeStrandsType(info) &&
          (info.dimension === dim || info.dimension === null)
      );

    // Build exact dimension-sum compositions for vec2/vec3/vec4 constructors
    // so e.g. vec3(1, 2) or vec3(vec3Node, 1) fail while scalar broadcasts
    // (vec3(1)) and mixed vectors (vec3(vec2Node, 1)) stay valid.
    const buildVectorCompositions = dim => {
      const slotCache = new Map();
      const getSlot = slotDim => {
        if (slotCache.has(slotDim)) return slotCache.get(slotDim);
        let slot;
        if (slotDim === 1) {
          slot = vecScalarElementSchema;
        } else if (slotDim === dim) {
          slot = z.union([
            vecScalarElementSchema,
            vecNodeForDim(dim),
            makeVectorArraySchema(dim, dim, vecScalarElementSchema)
          ]);
        } else {
          slot = z.union([
            vecNodeForDim(slotDim),
            makeVectorArraySchema(slotDim, slotDim, vecScalarElementSchema)
          ]);
        }
        slotCache.set(slotDim, slot);
        return slot;
      };

      const tuples = [];
      const build = (remaining, current) => {
        if (remaining === 0) {
          tuples.push(z.tuple(current.map(getSlot)));
          return;
        }
        for (let part = remaining; part >= 1; part--) {
          build(remaining - part, [...current, part]);
        }
      };
      build(dim, []);
      return buildOverloadSchema(tuples);
    };

    const addMatrixSchema = (name, dim) => {
      const matSingleArg = z.union([
        schemaMap.Number,
        makeStrandsNodeSchema(
          info =>
            info.baseType === BaseType.MAT ||
            (isComputeSafeStrandsType(info) &&
              (info.dimension === 1 || info.dimension === null))
        )
      ]);
      const matColumnVec = z.union([
        makeStrandsNodeSchema(
          info =>
            isComputeSafeStrandsType(info) &&
            (info.dimension === dim || info.dimension === null)
        ),
        makeVectorArraySchema(dim, dim)
      ]);
      map.set(
        name,
        buildOverloadSchema([
          z.tuple([]),
          z.tuple([matSingleArg]),
          z.tuple(Array(dim).fill(matColumnVec)),
          z.tuple(Array(dim * dim).fill(strandsScalarNumberSchema))
        ])
      );
    };

    for (const type of Object.values(DataType)) {
      if (
        type.baseType === BaseType.DEFER ||
        type.baseType === BaseType.ASSIGN_ON_USE ||
        type.baseType === BaseType.SAMPLER
      ) {
        continue;
      }

      const fnName = type.fnName;
      if (type.baseType === BaseType.MAT) {
        addMatrixSchema(fnName, type.dimension);
      } else if (type.dimension === 1 && type.baseType !== BaseType.SAMPLER2D) {
        map.set(fnName, scalarCtorSchema);
      } else if (type.dimension > 1) {
        map.set(fnName, buildVectorCompositions(type.dimension));
      } else if (type.baseType === BaseType.SAMPLER2D) {
        map.set(fnName, z.tuple([strandsSamplerNodeSchema]));
      }

      const typeAliases = [];
      let pascalTypeName;
      if (/^[ib]vec/.test(fnName)) {
        pascalTypeName =
          fnName.slice(0, 2).toUpperCase() + fnName.slice(2).toLowerCase();
        typeAliases.push(pascalTypeName.replace('Vec', 'Vector'));
      } else {
        pascalTypeName = fnName.charAt(0).toUpperCase() + fnName.slice(1);
        if (pascalTypeName === 'Sampler2D') {
          typeAliases.push('Texture');
        } else if (/^vec/.test(fnName)) {
          typeAliases.push(pascalTypeName.replace('Vec', 'Vector'));
        } else if (/^mat\dx\d$/.test(fnName)) {
          typeAliases.push(pascalTypeName.slice(0, 4));
        }
      }

      const uniformSchema = buildOverloadSchema(
        expandOptionalTuples([schemaMap.String], [schemaMap.Any])
      );
      const sharedSchema = z.tuple([schemaMap.String]);
      for (const suffix of [pascalTypeName, ...typeAliases]) {
        map.set(`uniform${suffix}`, uniformSchema);
        map.set(`shared${suffix}`, sharedSchema);
        map.set(`varying${suffix}`, sharedSchema);
      }
    }

    for (const [alias, dim] of [
      ['mat2', 2],
      ['transform2D', 3],
      ['mat3', 3],
      ['transform3D', 4],
      ['mat4', 4]
    ]) {
      addMatrixSchema(alias, dim);
    }

    const matNode = strandsTransformMatNodeSchema;
    const mat4Node = strandsMatNodeSchema(4);
    map.set(
      'translate',
      buildOverloadSchema([
        ...expandOptionalTuples(
          [matNode, strandsScalarNumberSchema],
          [strandsScalarNumberSchema, strandsScalarNumberSchema]
        ),
        ...expandOptionalTuples(
          [strandsScalarNumberSchema, strandsScalarNumberSchema],
          [strandsScalarNumberSchema]
        ),
        ...(p5Constructors.Vector
          ? [z.tuple([z.instanceof(p5Constructors.Vector)])]
          : [])
      ])
    );
    map.set(
      'scale',
      buildOverloadSchema([
        ...expandOptionalTuples(
          [matNode, strandsScalarNumberSchema],
          [strandsScalarNumberSchema, strandsScalarNumberSchema]
        ),
        ...expandOptionalTuples(
          [
            z.union([
              strandsScalarNumberSchema,
              z.array(strandsScalarNumberSchema),
              ...(p5Constructors.Vector
                ? [z.instanceof(p5Constructors.Vector)]
                : [])
            ])
          ],
          [strandsScalarNumberSchema, strandsScalarNumberSchema]
        )
      ])
    );
    map.set(
      'rotate',
      buildOverloadSchema([
        z.tuple([matNode, strandsScalarNumberSchema]),
        ...expandOptionalTuples(
          [strandsScalarNumberSchema],
          [
            z.union([
              z.array(strandsScalarNumberSchema),
              ...(p5Constructors.Vector
                ? [z.instanceof(p5Constructors.Vector)]
                : [])
            ])
          ]
        )
      ])
    );
    for (const fnName of ['shearX', 'shearY']) {
      map.set(
        fnName,
        buildOverloadSchema([
          z.tuple([matNode, strandsScalarNumberSchema]),
          z.tuple([strandsScalarNumberSchema])
        ])
      );
    }
    for (const fnName of ['rotateX', 'rotateY', 'rotateZ']) {
      map.set(
        fnName,
        buildOverloadSchema([
          z.tuple([mat4Node, strandsScalarNumberSchema]),
          z.tuple([strandsScalarNumberSchema])
        ])
      );
    }
    map.set(
      'rotateAxisAngle',
      z.tuple([
        mat4Node,
        z.union([strandsVec3NodeSchema, makeVectorArraySchema(3, 3)]),
        strandsScalarNumberSchema
      ])
    );
    const pointOrNormalSchema = z.union([
      makeStrandsNodeSchema(
        info =>
          isComputeSafeStrandsType(info) &&
          (info.dimension === 2 ||
            info.dimension === 3 ||
            info.dimension === null)
      ),
      makeVectorArraySchema(2, 3)
    ]);
    const transformArgSchema = z.tuple([matNode, pointOrNormalSchema]);
    map.set('transformPoint', transformArgSchema);
    map.set('transformNormal', transformArgSchema);

    map.set(
      'uniformStorage',
      buildOverloadSchema([
        ...expandOptionalTuples(
          [schemaMap.String],
          [
            z.union([
              strandsStorageBufferSchema,
              strandsFunctionSchema,
              schemaMap.Object
            ])
          ]
        ),
        z.tuple([strandsStorageBufferSchema])
      ])
    );

    map.set('discard', z.tuple([]));
    map.set(
      'break',
      buildOverloadSchema(expandOptionalTuples([], [schemaMap.Object]))
    );
    map.set('strandsIf', z.tuple([strandsBoolSchema, strandsFunctionSchema]));
    map.set(
      'strandsFor',
      buildOverloadSchema(
        expandOptionalTuples(
          [
            strandsFunctionSchema,
            strandsFunctionSchema,
            strandsFunctionSchema,
            strandsFunctionSchema
          ],
          [schemaMap.Object]
        )
      )
    );
    map.set(
      'strandsTernary',
      z.tuple([strandsBoolSchema, schemaMap.Any, schemaMap.Any])
    );
    map.set(
      'strandsEarlyReturn',
      buildOverloadSchema(expandOptionalTuples([], [schemaMap.Any]))
    );

    strandsSpecialSchemas = map;
    return strandsSpecialSchemas;
  };

  const generateStrandsSchemasForFunc = function (func) {
    const { funcName, funcClass } = extractFuncNameAndClass(func);
    if (funcClass === 'p5') {
      const strandsSchema = getStrandsSpecialSchemas().get(funcName);
      if (strandsSchema) return strandsSchema;
    }
    return generateZodSchemasForFunc(func, true);
  };

  /**
   * Finds the closest schema to the input arguments.
   *
   * This is a helper function that identifies the closest schema to the input
   * arguments, in the case of an initial validation error. We will then use the
   * closest schema to generate a friendly error message.
   *
   * @private
   * @param {z.ZodSchema} schema - Zod schema.
   * @param {Array} args - User input arguments.
   * @returns {z.ZodSchema} Closest schema matching the input arguments.
   */
  const findClosestSchema = function (schema, args) {
    if (!(schema instanceof z.ZodMiniUnion)) {
      return schema;
    }

    // Helper function that scores how close the input arguments are to a schema.
    // Lower score means closer match.
    const scoreSchema = schema => {
      let score = Infinity;
      if (!(schema instanceof z.ZodMiniTuple)) {
        console.warn('Schema below is not a tuple: ');
        printZodSchema(schema);
        return score;
      }

      const numArgs = args.length;
      const schemaItems = schema.def.items;
      const numSchemaItems = schemaItems.length;
      const numRequiredSchemaItems = schemaItems.filter(
        item => !z.validate(item, undefined)
      ).length;

      if (numArgs >= numRequiredSchemaItems && numArgs <= numSchemaItems) {
        score = 0;
      }
      // Here, give more weight to mismatch in number of arguments.
      //
      // For example, color() can either take [Number, Number?] or
      // [Number, Number, Number, Number?] as list of parameters.
      // If the user passed in 3 arguments, [10, undefined, undefined], it's
      // more than likely that they intended to pass in 3 arguments, but the
      // last two arguments are invalid.
      //
      // If there's no bias towards matching the number of arguments, the error
      // message will show that we're expecting at most 2 arguments, but more
      // are received.
      else {
        score =
          Math.abs(
            numArgs < numRequiredSchemaItems
              ? numRequiredSchemaItems - numArgs
              : numArgs - numSchemaItems
          ) * 4;
      }

      for (let i = 0; i < Math.min(schemaItems.length, args.length); i++) {
        const paramSchema = schemaItems[i];
        const arg = args[i];

        if (!z.validate(paramSchema, arg)) score++;
      }

      return score;
    };

    // Default to the first schema, so that we are guaranteed to return a result.
    let closestSchema = schema.def.options[0];
    // We want to return the schema with the lowest score.
    let bestScore = Infinity;

    const schemaUnion = schema.def.options;
    schemaUnion.forEach(schema => {
      const score = scoreSchema(schema);
      if (score < bestScore) {
        closestSchema = schema;
        bestScore = score;
      }
    });

    return closestSchema;
  };

  /**
   * Prints a friendly error message after parameter validation, if validation
   * has failed.
   *
   * @method _friendlyParamError
   * @private
   * @param {z.ZodError} zodErrorObj - The Zod error object containing validation errors.
   * @param {String} func - Name of the function. Expect global functions like `sin` and class methods like `p5.Vector.add`
   * @returns {String} The friendly error message.
   */
  const friendlyParamError = function (zodErrorObj, func, args) {
    let message = '';

    let isVersionError = false;
    // The `zodErrorObj` might contain multiple errors of equal importance
    // (after scoring the schema closeness in `findClosestSchema`). Here, we
    // always print the first error so that user can work through the errors
    // one by one.
    let currentError = zodErrorObj.issues[0];

    // Helper function to build a type mismatch message.
    const buildTypeMismatchMessage = (
      actualType,
      expectedTypeStr,
      position
    ) => {
      const positionStr = position
        ? FES.log`at the ${ordinals[position]} parameter`
        : '';
      const actualTypeStr = actualType
        ? FES.log`, but received ${actualType}`
        : '';
      return FES.log`Expected ${expectedTypeStr} ${positionStr}${actualTypeStr}`;
    };

    // Union errors occur when a parameter can be of multiple types but is not
    // of any of them. In this case, aggregate all possible types and print
    // a friendly error message that indicates what the expected types are at
    // which position (position is not 0-indexed, for accessibility reasons).

    const processUnionError = error => {
      const expectedTypes = new Set();
      let actualType,
        message = '';

      const collectIssue = issue => {
        if (!issue) return;
        if (!actualType) {
          actualType = issue.message;
        }

        if (issue.code === 'invalid_type') {
          actualType = issue.message.split(', received ')[1];
          expectedTypes.add(issue.expected);
        }
        // The case for constants. Since we don't want to print out the actual
        // constant values in the error message, the error message will
        // direct users to the documentation.
        else if (issue.code === 'invalid_value') {
          if (
            Array.isArray(issue.values) &&
            issue.values.every(v => v === Infinity || v === -Infinity)
          ) {
            expectedTypes.add('number');
          } else {
            expectedTypes.add(
              'constant (please refer to documentation for allowed values)'
            );
            actualType = args[error.path[0]];
          }
        } else if (issue.code === 'custom') {
          const match = issue.message.match(/Input not instance of (\w+)/);
          if (match) expectedTypes.add(match[1]);
          if (actualType === issue.message) actualType = undefined;
        } else if (issue.code === 'invalid_union') {
          issue.errors.forEach(nestedErr => {
            nestedErr.forEach(nestedIssue => collectIssue(nestedIssue));
          });
        }
      };

      error.errors.forEach(err => {
        err.forEach(issue => collectIssue(issue));
      });

      if (expectedTypes.size > 0) {
        if (error.path?.length > 0 && args[error.path[0]] instanceof Promise) {
          message = FES.log`Did you mean to put \`await\` before a loading function? An unexpected Promise was found. `;
        }

        // Unions made solely of custom schemas (e.g. StrandsNode | array) clear
        // actualType without running invalid_type, so derive it from args.
        if (actualType === undefined && error.path?.length > 0) {
          const val = error.path.reduce(
            (acc, key) => (acc != null ? acc[key] : undefined),
            args
          );
          if (val === null) actualType = 'null';
          else if (val === undefined) actualType = 'undefined';
          else if (Array.isArray(val)) actualType = 'array';
          else if (typeof val === 'number' && Number.isNaN(val)) {
            actualType = 'NaN';
          } else {
            actualType = typeof val;
          }
        }

        const expectedTypesStr = Array.from(expectedTypes).join(' or ');
        const position = error.path.join('.');

        message = FES.log`${message}${buildTypeMismatchMessage(
          actualType,
          expectedTypesStr,
          position
        )} in ${func + '()'}.`;
      }

      return message;
    };

    // Generates a link to the documentation based on the given function name.
    const generateDocumentationLink = func => {
      const { funcName, funcClass } = extractFuncNameAndClass(func);
      const p5BaseUrl = 'https://p5js.org/reference';
      const url = `${p5BaseUrl}/${funcClass}/${funcName}`;

      return url;
    };

    switch (currentError.code) {
      case 'invalid_union': {
        message = processUnionError(currentError);
        break;
      }
      case 'too_small': {
        const minArgs = currentError.minimum;
        const documentationLink = generateDocumentationLink(func);
        const referenceLink = FES.log`For more information, see ${documentationLink}.`;
        message = FES.log`Expected at least ${minArgs} argument, but received fewer in ${func}(). ${referenceLink}`;
        break;
      }
      case 'invalid_type': {
        const position = FES.premade.ordinals[currentError.path.join('.')];
        const expectedType = FES.premade.types[currentError.expected];
        // NOTE: need type info
        message = FES.log`Expected ${expectedType} at the ${position} parameter in ${func + '()'}.`;
        break;
      }
      case 'too_big': {
        const maxArgs = currentError.maximum;
        const documentationLink = generateDocumentationLink(func);
        const referenceLink = FES.log`For more information, see ${documentationLink}.`;
        message = FES.log`Expected at most ${maxArgs} arguments, but received more in ${func}(). ${referenceLink}`;
        break;
      }
      case 'custom': {
        const position = FES.premade.ordinals[currentError.path.join('.')];
        const match = currentError.message.match(/Input not instance of (\w+)/);
        if (match) {
          message = FES.log`Expected ${match[1]} at the ${position} parameter in ${func + '()'}.`;
          break;
        }
        // Unrecognized custom errors fall through to the default logging below.
        // falls through
      }
      default: {
        console.log('Zod error object', currentError);
      }
    }

    if (isVersionError) {
      FES.log`${message}`();
    } else {
      const [, stacktrace] = processStack(
        null,
        errorStackParser.parse(Error()).slice(3)
      );
      const locationStr = getFriendlyStack(stacktrace, true);
      FES.log`${locationStr ? locationStr + ' ' : ''}${message}`();
    }
    return message;
  };

  /**
   * Runs parameter validation by matching the input parameters to Zod schemas
   * generated from the parameter data from `docs/parameterData.json`.
   *
   * @private
   * @param {String} func - Name of the function.
   * @param {Array} args - User input arguments.
   * @returns {Object} The validation result.
   * @returns {Boolean} result.success - Whether the validation was successful.
   * @returns {any} [result.data] - The parsed data if validation was successful.
   * @returns {String} [result.error] - The validation error message if validation has failed.
   */
  const validate = function (func, args) {
    if (p5.disableFriendlyErrors) {
      return; // skip FES
    }

    if (!Array.isArray(args)) {
      args = Array.from(args);
    }

    // An edge case: even when all arguments are optional and therefore,
    // theoretically allowed to stay undefined and valid, it is likely that the
    // user intended to call the function with non-undefined arguments. Skip
    // regular workflow and return a friendly error message right away.
    if (
      Array.isArray(args) &&
      args.length > 0 &&
      args.every(arg => arg === undefined)
    ) {
      const undefinedErrorMessage = `All arguments for ${func}() are undefined. There is likely an error in the code.`;

      return {
        success: false,
        error: undefinedErrorMessage
      };
    }

    let activeRegistry = p5._isStrandsContextActive
      ? strandsSchemaRegistry
      : schemaRegistry;
    let funcSchemas = activeRegistry.get(func);

    if (!funcSchemas) {
      funcSchemas = p5._isStrandsContextActive
        ? generateStrandsSchemasForFunc(func)
        : generateZodSchemasForFunc(func);
      if (!funcSchemas) return;
      activeRegistry.set(func, funcSchemas);
    }

    if (z.validate(funcSchemas, args)) {
      return {
        success: true
      };
    } else {
      const closestSchema = findClosestSchema(funcSchemas, args);
      const zodError = closestSchema.safeParse(args).error;
      const errorMessage = friendlyParamError(zodError, func, args);

      return {
        success: false,
        error: errorMessage
      };
    }
  };

  fn._validate = validate; // TEMP: For unit tests

  // Suppress FES param checking for the duration of a callback.
  // Use this to wrap internal p5 calls that happen after an await.
  // NOTE: shares the same _isUserCall flag logic as the decorator below.
  fn._internal = function (callback) {
    const wasInternalCall = this._isUserCall;
    this._isUserCall = true;
    try {
      return callback();
    } finally {
      this._isUserCall = wasInternalCall;
    }
  };

  // Skip FES validation for nested (internal) calls.
  // NOTE: shares the same _isUserCall flag logic as _internal() above.
  p5.registerDecorator(
    ({ path }) => {
      return path.startsWith('p5.prototype');
    },
    function (target, { kind, name }) {
      if (kind === 'method') {
        return function (...args) {
          if (p5.disableFriendlyErrors) {
            return target.apply(this, args);
          }
          const wasInternalCall = this._isUserCall;
          this._isUserCall = true;
          try {
            if (
              !wasInternalCall &&
              !p5.disableFriendlyErrors &&
              !p5.disableParameterValidator
            ) {
              validate(name, args);
            }
            return target.apply(this, args);
          } finally {
            this._isUserCall = wasInternalCall;
          }
        };
      }
    }
  );

  p5.extendParameterValidation = data => {
    documentationData = mergeDeep(documentationData, data);
  };

  lifecycles.presetup = function () {
    loadP5Constructors();
  };
}

function isObject(item) {
  return item && typeof item === 'object' && !Array.isArray(item);
}

// Deep merge implementation: https://stackoverflow.com/questions/27936772/how-to-deep-merge-instead-of-shallow-merge
function mergeDeep(target, ...sources) {
  if (!sources.length) return target;
  const source = sources.shift();

  if (isObject(target) && isObject(source)) {
    for (const key in source) {
      if (isObject(source[key])) {
        if (!target[key]) Object.assign(target, { [key]: {} });
        mergeDeep(target[key], source[key]);
      } else {
        Object.assign(target, { [key]: source[key] });
      }
    }
  }

  return mergeDeep(target, ...sources);
}

export default validateParams;

if (typeof p5 !== 'undefined') {
  p5.registerAddon(validateParams);
}
