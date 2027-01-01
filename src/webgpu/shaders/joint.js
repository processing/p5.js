import { modelBinding, loadModel, instanceIndexParam } from './model';
import {
  cameraUniforms,
  strokeGeometry,
  distSquared,
  strokeFragmentInputs,
  loadStrokeFragmentInputs,
  strokeDiscard
} from './line';

// Draws a shape's fill and stroke in one go. The stroke math is shared with
// line.js, this one just doesn't have hooks.
const uniforms = `
// Group 0: Stroke Properties
struct StrokeUniforms {
  uSimpleLines: f32,
  uStrokeCap: u32,
  uStrokeJoin: u32,
}

// Group 1: Model Transform
struct ModelUniforms {
  uModelViewMatrix: mat4x4<f32>,
  uMaterialColor: vec4<f32>,
  uStrokeColor: vec4<f32>,
  uStrokeWeight: f32,
}

${cameraUniforms}
`;

export const jointVertexShader = `
struct JointVertexInput {
  @location(0) aPosition: vec3<f32>,
  @location(1) aKind: f32,
  @location(2) aSide: f32,
  @location(3) aTangentIn: vec3<f32>,
  @location(4) aTangentOut: vec3<f32>,
  @location(5) aVertexColor: vec4<f32>,
};

struct JointVertexOutput {
  @builtin(position) Position: vec4<f32>,
  @location(0) vColor: vec4<f32>,
  @location(1) vTangent: vec2<f32>,
  @location(2) vCenter: vec2<f32>,
  @location(3) vPosition: vec2<f32>,
  @location(4) vMaxDist: f32,
  @location(5) vCap: f32,
  @location(6) vJoin: f32,
  @location(7) vStrokeWeight: f32,
  @location(8) @interpolate(flat) vKind: f32,
};

${uniforms}
@group(0) @binding(0) var<uniform> stroke: StrokeUniforms;
${modelBinding}
@group(2) @binding(0) var<uniform> camera: CameraUniforms;

${strokeGeometry}

@vertex
fn main(input: JointVertexInput, ${instanceIndexParam}) -> JointVertexOutput {
  ${loadModel}
  var output: JointVertexOutput;

  if (input.aKind < 0.5) {
    let viewPos = model.uModelViewMatrix * vec4<f32>(input.aPosition, 1.);
    output.Position = camera.uProjectionMatrix * viewPos;
    output.vColor = select(model.uMaterialColor, input.aVertexColor, input.aVertexColor.x >= 0.);
    output.vKind = 0.;
    return output;
  }
  output.vKind = 1.;

  let geometry = strokeGeometry(
    (model.uModelViewMatrix * vec4<f32>(input.aPosition, 1.)).xyz,
    (model.uModelViewMatrix * vec4<f32>(input.aTangentIn, 0.)).xyz,
    (model.uModelViewMatrix * vec4<f32>(input.aTangentOut, 0.)).xyz,
    input.aTangentIn,
    input.aTangentOut,
    input.aSide,
    model.uStrokeWeight
  );
  output.vStrokeWeight = model.uStrokeWeight;
  output.vCap = geometry.cap;
  output.vJoin = geometry.join;
  output.vTangent = geometry.tangent;
  output.vMaxDist = geometry.maxDist;
  output.vCenter = geometry.center;
  output.vPosition = geometry.linePosition;
  output.vColor = select(model.uStrokeColor, input.aVertexColor, input.aVertexColor.x >= 0.);
  output.Position = geometry.position;
  return output;
}`;

export const jointFragmentShader = `
struct JointFragmentInput {
  @location(0) vColor: vec4<f32>,
  @location(1) vTangent: vec2<f32>,
  @location(2) vCenter: vec2<f32>,
  @location(3) vPosition: vec2<f32>,
  @location(4) vMaxDist: f32,
  @location(5) vCap: f32,
  @location(6) vJoin: f32,
  @location(7) vStrokeWeight: f32,
  @location(8) @interpolate(flat) vKind: f32,
}

${uniforms}
@group(0) @binding(0) var<uniform> stroke: StrokeUniforms;
@group(2) @binding(0) var<uniform> camera: CameraUniforms;

${distSquared}
${strokeFragmentInputs}
@fragment
fn main(input: JointFragmentInput) -> @location(0) vec4<f32> {
  if (input.vKind < 0.5) {
    return vec4<f32>(input.vColor.rgb * input.vColor.a, input.vColor.a);
  }

${loadStrokeFragmentInputs}${strokeDiscard()}
  return vec4<f32>(input.vColor.rgb * input.vColor.a, input.vColor.a);
}
`;
