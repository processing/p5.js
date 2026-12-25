// Shaders that can batch their draws read their per-draw model data out of a
// shared array, indexed by instance, instead of from a uniform buffer. The
// struct is declared by each shader, since what it holds differs.
export const modelBinding = `@group(1) @binding(0) var<storage, read> models: array<ModelUniforms>;
var<private> model: ModelUniforms;`;

// Batched draws read their own model out of the array by instance. Draws that
// can't be batched, like user instancing with many instances, bind just one
// model but still get instance indices up to the instance count, so those
// clamp to the only element.
export const loadModel = `model = models[min(instanceIndex, arrayLength(&models) - 1u)];`;

export const instanceIndexParam = `@builtin(instance_index) instanceIndex: u32`;
