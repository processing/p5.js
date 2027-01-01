import p5 from '../../../src/app.js';
import rendererWebGPU from '../../../src/webgpu/p5.RendererWebGPU';
import { vi } from 'vitest';

p5.registerAddon(rendererWebGPU);
p5.disableWebGLFallback = true;

suite('WebGPU p5.RendererWebGPU', function () {
  let myp5;
  let prevPixelRatio;

  beforeAll(async function () {
    prevPixelRatio = window.devicePixelRatio;
    window.devicePixelRatio = 1;
    myp5 = await new Promise((res) => {
      new p5(function (p) {
        p.setup = function () {
          res(p);
        };
      });
    })
  });

  beforeEach(async function () {
    await myp5.createCanvas(50, 50, myp5.WEBGPU);
  });

  afterEach(function () {
    myp5.remove();
  });

  afterAll(function () {
    window.devicePixelRatio = prevPixelRatio;
  });

  suite('Draw batching', function () {
    // A vertex shader that reads the model array and also uses the instance
    // index for its own purposes
    const customVert = `
struct VertexInput {
  @location(0) aPosition: vec3<f32>,
  @location(1) aNormal: vec3<f32>,
  @location(2) aTexCoord: vec2<f32>,
  @location(3) aVertexColor: vec4<f32>,
};
struct VertexOutput {
  @builtin(position) Position: vec4<f32>,
  @location(0) vColor: vec4<f32>,
};
struct MaterialUniforms { uUseVertexColor: u32, }
struct ModelUniforms {
  uModelViewMatrix: mat4x4<f32>,
  uNormalMatrix: mat3x3<f32>,
  uMaterialColor: vec4<f32>,
}
struct CameraUniforms {
  uProjectionMatrix: mat4x4<f32>,
  uCameraNormalMatrix: mat3x3<f32>,
}
@group(0) @binding(0) var<uniform> material: MaterialUniforms;
@group(1) @binding(0) var<storage, read> models: array<ModelUniforms>;
@group(2) @binding(0) var<uniform> camera: CameraUniforms;
@vertex
fn main(input: VertexInput, @builtin(instance_index) i: u32) -> VertexOutput {
  let model = models[min(i, arrayLength(&models) - 1u)];
  var output: VertexOutput;
  output.Position = camera.uProjectionMatrix * model.uModelViewMatrix * vec4<f32>(input.aPosition, 1.0);
  output.vColor = model.uMaterialColor;
  return output;
}`;
    const customFrag = `
struct FragmentInput { @location(0) vColor: vec4<f32>, };
@fragment
fn main(input: FragmentInput) -> @location(0) vec4<f32> {
  return vec4<f32>(input.vColor.rgb * input.vColor.a, input.vColor.a);
}`;

    const drawCircles = (count, drawShape = () => 'circle') => {
      myp5.noStroke();
      for (let i = 0; i < count; i++) {
        myp5.fill(i * 20, 0, 0);
        myp5[drawShape(i)](-20 + i * 3, 0, 10);
      }
    };

    test('merges consecutive draws of the same geometry into one draw', async function () {
      const renderer = myp5._renderer;
      const spy = vi.spyOn(renderer, '_encodeDraw');
      drawCircles(8);
      renderer.flushDraw();
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.mock.calls[0][4]).to.equal(8);
    });

    test('does not merge draws that alternate between geometries', async function () {
      const renderer = myp5._renderer;
      const spy = vi.spyOn(renderer, '_encodeDraw');
      drawCircles(8, i => (i % 2 ? 'square' : 'circle'));
      renderer.flushDraw();
      expect(spy).toHaveBeenCalledTimes(8);
    });

    test('draws in a batch each use their own color', async function () {
      myp5.pixelDensity(1);
      myp5.background(0);
      myp5.noStroke();
      myp5.fill(255, 0, 0);
      myp5.square(-25, -25, 25);
      myp5.fill(0, 255, 0);
      myp5.square(0, -25, 25);
      myp5.fill(0, 0, 255);
      myp5.square(-25, 0, 25);
      const [r1, g1] = await myp5.get(10, 10);
      const [, g2] = await myp5.get(35, 10);
      const [, , b3] = await myp5.get(10, 35);
      expect(r1).to.be.greaterThan(200);
      expect(g1).to.equal(0);
      expect(g2).to.be.greaterThan(200);
      expect(b3).to.be.greaterThan(200);
    });

    test('the built-in color shader can be batched', async function () {
      const shader = myp5.baseColorShader();
      myp5.shader(shader);
      myp5.noStroke();
      myp5.plane(10, 10);
      expect(shader._batchable).to.equal(true);
    });

    test('normalMaterial colors a surface by its normal', async function () {
      myp5.pixelDensity(1);
      myp5.background(0);
      myp5.noStroke();
      myp5.normalMaterial();
      myp5.plane(40, 40);
      // A plane facing the camera has a view space normal of (0, 0, 1)
      const [r, g, b, a] = await myp5.get(25, 25);
      expect(r).to.be.closeTo(0, 2);
      expect(g).to.be.closeTo(0, 2);
      expect(b).to.be.closeTo(255, 2);
      expect(a).to.equal(255);
    });

    test('the normal shader can be batched', async function () {
      const renderer = myp5._renderer;
      const spy = vi.spyOn(renderer, '_encodeDraw');
      myp5.noStroke();
      myp5.normalMaterial();
      for (let i = 0; i < 5; i++) myp5.circle(-20 + i * 5, 0, 10);
      renderer.flushDraw();
      expect(renderer._getNormalShader()._batchable).to.equal(true);
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.mock.calls[0][4]).to.equal(5);
    });

    test('lit draws are merged and the material shader can be batched', async function () {
      const renderer = myp5._renderer;
      const spy = vi.spyOn(renderer, '_encodeDraw');
      myp5.noStroke();
      myp5.lights();
      for (let i = 0; i < 6; i++) {
        myp5.fill(i * 40, 100, 0);
        myp5.circle(-20 + i * 5, 0, 10);
      }
      renderer.flushDraw();
      expect(renderer._getLightShader()._batchable).to.equal(true);
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.mock.calls[0][4]).to.equal(6);
    });

    test('the material shader with texture maps can be batched', async function () {
      const shader = myp5._renderer._getLightShader(true);
      shader.init();
      expect(shader._batchable).to.equal(true);
    });

    test('changing a texture between draws stops them merging', async function () {
      const renderer = myp5._renderer;
      const a = myp5.createFramebuffer({ width: 4, height: 4 });
      const b = myp5.createFramebuffer({ width: 4, height: 4 });
      const spy = vi.spyOn(renderer, '_encodeDraw');
      myp5.noStroke();
      for (const tex of [a, a, b, b, a]) {
        myp5.texture(tex);
        myp5.circle(0, 0, 10);
      }
      renderer.flushDraw();
      // Runs of the same texture can merge, but a change in between can't
      expect(spy).toHaveBeenCalledTimes(3);
      expect(spy.mock.calls.map(c => c[4])).to.deep.equal([2, 2, 1]);
    });

    test('fills and strokes of the same geometry are merged into one draw', async function () {
      const renderer = myp5._renderer;
      const spy = vi.spyOn(renderer, '_encodeDraw');
      myp5.fill(0, 255, 0);
      myp5.stroke(255, 0, 0);
      for (let i = 0; i < 5; i++) myp5.circle(-20 + i * 5, 0, 10);
      renderer.flushDraw();
      // This used to be one draw each when alternating
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.mock.calls[0][4]).to.equal(5);
    });

    test('combined fill and stroke data is rebuilt after the stroke is regenerated', async function () {
      const renderer = myp5._renderer;
      myp5.circle(0, 0, 10);
      const geom = renderer.geometryBufferCache.getGeometryByID('ellipse|25|');
      expect(geom.dirtyFlags.jointLineVertices).to.equal(false);

      geom._edgesToVertices(renderer);
      // The old stroke path clears lineVertices when it uploads, that
      // shouldn't stop the combined data from rebuilding
      renderer.useJointFillStroke = false;
      myp5.circle(0, 0, 10);
      expect(geom.dirtyFlags.lineVertices).to.equal(false);
      expect(geom.dirtyFlags.jointLineVertices).to.equal(true);

      renderer.useJointFillStroke = true;
      const spy = vi.spyOn(renderer, '_buildJointData');
      myp5.circle(0, 0, 10);
      expect(spy).toHaveBeenCalledTimes(1);
      expect(geom.dirtyFlags.jointLineVertices).to.equal(false);
    });

    test('combined fill and stroke data is rebuilt after freeGeometry', async function () {
      // No stroke, so there are no edges for model() to regenerate when it's
      // redrawn, which would rebuild the data on its own
      const geom = myp5.buildGeometry(() => {
        myp5.noStroke();
        myp5.triangle(0, 0, 10, 0, 5, 10);
      });
      myp5.model(geom);
      const before = Array.from(geom.jointPositions);

      geom.vertices[0].x += 20;
      myp5.freeGeometry(geom);
      myp5.model(geom);
      expect(Array.from(geom.jointPositions)).not.to.deep.equal(before);
    });

    test('very large geometry is not combined into one fill and stroke draw', async function () {
      const renderer = myp5._renderer;
      const spy = vi.spyOn(renderer, '_drawJoint');
      myp5.circle(0, 0, 10);
      expect(spy).toHaveBeenCalledTimes(1);
      spy.mockClear();
      // This many triangles is gpu bound, not draw call bound
      myp5.sphere(10, 60, 60);
      expect(spy).not.toHaveBeenCalled();
    });

    test('strokes of the same geometry are merged and the stroke shader can be batched', async function () {
      const renderer = myp5._renderer;
      // Still used for custom stroke shaders, so test it on its own
      renderer.useJointFillStroke = false;
      const spy = vi.spyOn(renderer, '_encodeDraw');
      myp5.noFill();
      myp5.stroke(255, 0, 0);
      for (let i = 0; i < 5; i++) myp5.circle(-20 + i * 5, 0, 10);
      renderer.flushDraw();
      expect(renderer._getLineShader()._batchable).to.equal(true);
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.mock.calls[0][4]).to.equal(5);
    });

    test('the font shader can be batched', async function () {
      const shader = myp5._renderer._getFontShader();
      shader.init();
      expect(shader._batchable).to.equal(true);
    });

    test('a shader with hooks that do not use the instance index is still batched', async function () {
      const shader = myp5.baseColorShader().modify(
        () => {
          myp5.getWorldInputs(inputs => {
            inputs.position.x += 0;
            return inputs;
          });
        },
        { myp5 }
      );
      myp5.shader(shader);
      myp5.noStroke();
      myp5.plane(10, 10);
      expect(shader._batchable).to.equal(true);
    });

    test('a shader with hooks that use the instance index is not batched', async function () {
      const shader = myp5.baseColorShader().modify(
        () => {
          myp5.getWorldInputs(inputs => {
            inputs.position.x += myp5.instanceIndex * 0;
            return inputs;
          });
        },
        { myp5 }
      );
      myp5.shader(shader);
      myp5.noStroke();
      myp5.plane(10, 10);
      expect(shader._batchable).to.equal(false);
    });

    test('a custom shader that declares the model array is not batched', async function () {
      const renderer = myp5._renderer;
      const shader = myp5.createShader(customVert, customFrag);
      myp5.shader(shader);
      const spy = vi.spyOn(renderer, '_encodeDraw');
      drawCircles(4);
      renderer.flushDraw();
      expect(shader._batchable).to.equal(false);
      expect(spy).toHaveBeenCalledTimes(4);
    });

    test('draws with user instancing bind a single model', async function () {
      const renderer = myp5._renderer;
      const spy = vi.spyOn(renderer, '_encodeDraw');
      myp5.noStroke();
      myp5.fill(255, 0, 0);
      myp5.model(myp5.buildGeometry(() => myp5.circle(0, 0, 10)), 5);
      renderer.flushDraw();
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.mock.calls[0][4]).to.equal(5);
    });
  });

  suite('Buffer Pooling', function () {
    const getGeometryBuffers = (renderer, geometry) => {
      const buffers = new Set();
      const cacheEntry = renderer.geometryBufferCache.getCached(geometry);

      if (cacheEntry) {
        if (cacheEntry.indexBuffer) buffers.add(cacheEntry.indexBuffer);
        for (const def of [
          ...renderer.buffers.stroke,
          ...renderer.buffers.fill,
          ...renderer.buffers.user
        ]) {
          if (cacheEntry[def.dst]) buffers.add(cacheEntry[def.dst]);
        }
      }

      for (const groups of [
        geometry._vertexBufferPools,
        geometry._vertexBuffersInUse,
        geometry._vertexBuffersToReturn
      ]) {
        for (const records of Object.values(groups || {})) {
          for (const info of records) {
            if (info.buffer) buffers.add(info.buffer);
          }
        }
      }

      return buffers;
    };

    const spyOnBufferDestruction = buffers => {
      return [...buffers].map(buffer => {
        const originalDestroy = buffer.destroy.bind(buffer);
        return vi.spyOn(buffer, 'destroy').mockImplementation(() => {
          originalDestroy();
        });
      });
    };

    test('retired geometry buffers destroy after freeing across frames',
      async function () {
        const renderer = myp5._renderer;
        const geom = myp5.buildGeometry(() => {
          myp5.triangle(0, 0, 10, 0, 5, 10);
        });
        const previousDraw = myp5.draw;
        let destroySpies = [];
        let drawCount = 0;

        try {
          myp5.noLoop();
          myp5.draw = () => {
            drawCount++;
            myp5.model(geom);
          };
          await myp5.redraw(3);
          expect(drawCount).toBe(3);

          const oldBuffers = getGeometryBuffers(renderer, geom);
          expect(oldBuffers.size).toBeGreaterThan(0);
          destroySpies = spyOnBufferDestruction(oldBuffers);

          myp5.freeGeometry(geom);

          expect(drawCount).toBe(3);
          for (const destroySpy of destroySpies) {
            expect(destroySpy).toHaveBeenCalledTimes(1);
          }
        } finally {
          for (const destroySpy of destroySpies) {
            destroySpy.mockRestore();
          }
          myp5.draw = previousDraw;
          myp5.noLoop();
        }
      }
    );

    test('freeGeometry submits pending draws before destroying retired buffers',
      async function () {
        const renderer = myp5._renderer;
        const geom = myp5.buildGeometry(() => {
          myp5.triangle(0, 0, 10, 0, 5, 10);
        });
        let submitSpy;
        let destroySpies = [];

        try {
          myp5.model(geom);

          const oldBuffers = getGeometryBuffers(renderer, geom);
          expect(oldBuffers.size).toBeGreaterThan(0);

          destroySpies = spyOnBufferDestruction(oldBuffers);

          submitSpy = vi.spyOn(renderer.queue, 'submit');

          myp5.freeGeometry(geom);

          expect(submitSpy).toHaveBeenCalled();
          for (const destroySpy of destroySpies) {
            expect(destroySpy).toHaveBeenCalledTimes(1);
            expect(submitSpy.mock.invocationCallOrder[0]).toBeLessThan(
              destroySpy.mock.invocationCallOrder[0]
            );
          }
        } finally {
          submitSpy?.mockRestore();
          for (const destroySpy of destroySpies) {
            destroySpy.mockRestore();
          }
        }
      }
    );

    test('free and redraw uses fresh buffers while old buffers await queue completion',
      async function () {
        const renderer = myp5._renderer;
        const geom = myp5.buildGeometry(() => {
          myp5.triangle(0, 0, 10, 0, 5, 10);
        });
        let destroySpies = [];

        try {
          myp5.model(geom);
          await renderer.finishDraw();

          const oldBuffers = getGeometryBuffers(renderer, geom);
          expect(oldBuffers.size).toBeGreaterThan(0);

          destroySpies = spyOnBufferDestruction(oldBuffers);

          myp5.freeGeometry(geom);
          myp5.model(geom);

          const newBuffers = getGeometryBuffers(renderer, geom);
          expect(newBuffers.size).toBeGreaterThan(0);
          for (const oldBuffer of oldBuffers) {
            expect(newBuffers).not.toContain(oldBuffer);
          }
          for (const destroySpy of destroySpies) {
            expect(destroySpy).toHaveBeenCalledTimes(1);
          }

          await renderer.finishDraw();
        } finally {
          for (const destroySpy of destroySpies) {
            destroySpy.mockRestore();
          }
        }
      }
    );

    // Combined fill/stroke draws use different buffer names
    const positionBufferName = () =>
      myp5._renderer.useJointFillStroke ? 'jointPositionBuffer' : 'vertexBuffer';

    for (const useJoint of [true, false]) {
    test(`drawing geometry twice reuses vertex buffers (combined fill and stroke: ${useJoint})`, async function () {
      myp5._renderer.useJointFillStroke = useJoint;
      const bufferName = positionBufferName();
      // Create a simple geometry
      const geom = myp5.buildGeometry(() => {
        myp5.triangle(0, 0, 10, 0, 5, 10);
      });

      // Draw the geometry once
      myp5.background(255);
      myp5.model(geom);

      // Check the vertex buffer pool size for position attribute
      const poolForVertexBuffer = geom._vertexBufferPools?.[bufferName];
      expect(poolForVertexBuffer).to.exist;
      const initialPoolSize = poolForVertexBuffer.length;
      const initialInUseSize =
        geom._vertexBuffersInUse?.[bufferName]?.length || 0;

      // Draw the geometry again
      myp5.background(255);
      myp5.model(geom);

      // Verify the pool hasn't grown - buffers should be reused
      const finalPoolSize = poolForVertexBuffer.length;
      const finalInUseSize =
        geom._vertexBuffersInUse?.[bufferName]?.length || 0;

      // Pool size should stay the same or be smaller (buffers moved from pool to in-use)
      // The total number of buffers (pool + in-use) should remain constant
      expect(initialPoolSize + initialInUseSize).to.equal(
        finalPoolSize + finalInUseSize
      );
    });
    }

    test('freeGeometry releases and recreates multipart buffer pools', async function () {
      const renderer = myp5._renderer;

      const texA = myp5.createGraphics(10, 10);
      const texB = myp5.createGraphics(10, 10);

      const geom = myp5.buildGeometry(() => {
        myp5.stroke(255);

        myp5.texture(texA);
        myp5.box(10);

        myp5.texture(texB);
        myp5.box(10);
      });

      expect(geom.parts.length).toBeGreaterThan(1);

      const getBuffers = part =>
        [
          part._vertexBufferPools,
          part._vertexBuffersInUse,
          part._vertexBuffersToReturn
        ].flatMap(groups =>
          Object.values(groups || {}).flatMap(records =>
            records.map(info => info.buffer)
          )
        );

      myp5.background(255);
      myp5.model(geom);

      const cache = renderer.geometryBufferCache;
      const ids = geom.parts.map(part => part.gid);

      for (const id of ids) {
        expect(cache.isCached(id)).toBe(true);
      }

      const previousBuffers = geom.parts.map(part => {
        expect(part.lineVertices.length).toBeGreaterThan(0);
        const buffers = getBuffers(part);
        expect(buffers.length).toBeGreaterThan(0);
        return buffers;
      });

      myp5.freeGeometry(geom);

      for (const id of ids) {
        expect(cache.isCached(id)).toBe(false);
      }

      for (const part of geom.parts) {
        expect(part._vertexBufferPools).toBeUndefined();
        expect(part._vertexBuffersInUse).toBeUndefined();
        expect(part._vertexBuffersToReturn).toBeUndefined();
        expect(renderer._geometriesWithPools).not.toContain(part);
      }

      myp5.background(255);
      myp5.model(geom);

      for (const id of ids) {
        expect(cache.isCached(id)).toBe(true);
      }

      geom.parts.forEach((part, index) => {
        const newBuffers = getBuffers(part);
        expect(newBuffers.length).toBeGreaterThan(0);
        expect(renderer._geometriesWithPools).toContain(part);

        for (const buffer of newBuffers) {
          expect(previousBuffers[index]).not.toContain(buffer);
        }
      });
    });

    test('freeGeometry destroys multipart part buffers exactly once',
      async function () {
        const renderer = myp5._renderer;
        const texA = myp5.createGraphics(10, 10);
        const texB = myp5.createGraphics(10, 10);
        const geom = myp5.buildGeometry(() => {
          myp5.texture(texA);
          myp5.box(10);
          myp5.texture(texB);
          myp5.box(10);
        });
        let destroySpies = [];

        try {
          myp5.model(geom);
          await renderer.finishDraw();

          const oldBuffers = new Set();
          for (const part of geom.parts) {
            for (const buffer of getGeometryBuffers(renderer, part)) {
              oldBuffers.add(buffer);
            }
          }
          expect(oldBuffers.size).toBeGreaterThan(0);

          destroySpies = spyOnBufferDestruction(oldBuffers);

          myp5.freeGeometry(geom);

          for (const destroySpy of destroySpies) {
            expect(destroySpy).toHaveBeenCalledTimes(1);
          }
        } finally {
          for (const destroySpy of destroySpies) {
            destroySpy.mockRestore();
          }
        }
      }
    );

    test('freeGeometry causes new buffer allocation on next draw', async function () {
      const geom = myp5.buildGeometry(() => {
        myp5.triangle(0, 0, 10, 0, 5, 10);
      });

      // First draw
      myp5.background(255);
      myp5.model(geom);

      const getBuffers = geometry => [
        geometry._vertexBufferPools,
        geometry._vertexBuffersInUse,
        geometry._vertexBuffersToReturn
      ].flatMap(groups =>
        Object.values(groups || {}).flatMap(records =>
          records.map(info => info.buffer)
        )
      );

      const oldBuffers = getBuffers(geom);
      expect(oldBuffers.length).to.be.greaterThan(0);

      // Free the geometry and its buffer pools.
      myp5.freeGeometry(geom);

      expect(geom._vertexBufferPools).to.be.undefined;
      expect(geom._vertexBuffersInUse).to.be.undefined;
      expect(geom._vertexBuffersToReturn).to.be.undefined;
      expect(myp5._renderer._geometriesWithPools).not.toContain(geom);

      // Drawing again should allocate fresh GPU buffers.
      myp5.background(255);
      myp5.model(geom);

      const newBuffers = getBuffers(geom);
      expect(newBuffers.length).to.be.greaterThan(0);

      for (const buffer of newBuffers) {
        expect(oldBuffers).not.toContain(buffer);
      }

      expect(myp5._renderer._geometriesWithPools).toContain(geom);
    });

    for (const useJoint of [true, false]) {
    test(`immediate mode geometry reuses buffers across frames (combined fill and stroke: ${useJoint})`, async function () {
      myp5._renderer.useJointFillStroke = useJoint;
      const bufferName = positionBufferName();
      // Function to draw the same shape using immediate mode
      const drawSameShape = () => {
        myp5.background(255);
        myp5.beginShape();
        myp5.vertex(0, 0);
        myp5.vertex(10, 0);
        myp5.vertex(5, 10);
        myp5.endShape();
      };

      // Draw the shape for the first frame
      drawSameShape();
      await myp5._renderer.finishDraw();

      // Get the immediate mode geometry (shapeBuilder geometry)
      const immediateGeom = myp5._renderer.shapeBuilder.geometry;
      const poolForVertexBuffer =
        immediateGeom._vertexBufferPools?.[bufferName];
      expect(poolForVertexBuffer).to.exist;

      const initialTotalBuffers =
        poolForVertexBuffer.length +
        (immediateGeom._vertexBuffersInUse?.[bufferName]?.length || 0);

      // Draw the same shape for several more frames
      for (let frame = 0; frame < 5; frame++) {
        drawSameShape();
        await myp5._renderer.finishDraw();

        // Check that total buffer count hasn't increased
        const currentTotalBuffers =
          poolForVertexBuffer.length +
          (immediateGeom._vertexBuffersInUse?.[bufferName]?.length || 0);

        expect(currentTotalBuffers).to.equal(
          initialTotalBuffers,
          `Buffer count should stay constant across frames (frame ${frame})`
        );
      }
    });
    }
  });

  suite('noSmooth()', function () {
    test('disables antialiasing on the main canvas framebuffer', async function () {
      await myp5.noSmooth();
      expect(myp5._renderer.mainFramebuffer.antialias).to.equal(false);
    });
  });

  suite('uploadTextureFromSource() with video', function () {
    let copySpy;

    const makeVideo = readyState => {
      const video = document.createElement('video');
      Object.defineProperties(video, {
        readyState: { value: readyState },
        videoWidth: { value: 640 },
        videoHeight: { value: 480 }
      });
      return video;
    };

    beforeEach(function () {
      copySpy = vi
        .spyOn(myp5._renderer.queue, 'copyExternalImageToTexture')
        .mockImplementation(() => {});
    });

    afterEach(function () {
      copySpy.mockRestore();
    });

    test('skips videos that have no decoded frame yet', function () {
      const handle = { gpuTexture: {} };
      myp5._renderer.uploadTextureFromSource(handle, makeVideo(1));
      expect(copySpy).not.toHaveBeenCalled();
      expect(myp5._renderer.supportsVideoUpload()).to.equal(true);
    });

    test('copies using the real video size', function () {
      const handle = { gpuTexture: {} };
      const video = makeVideo(4);
      myp5._renderer.uploadTextureFromSource(handle, video);
      expect(copySpy).toHaveBeenCalledWith(
        { source: video },
        { texture: handle.gpuTexture },
        [640, 480]
      );
    });

    test('stops uploading video directly if the browser rejects it', function () {
      const handle = { gpuTexture: {} };
      copySpy.mockImplementation(() => {
        throw new TypeError('source could not be converted');
      });
      myp5._renderer.uploadTextureFromSource(handle, makeVideo(4));
      expect(myp5._renderer.supportsVideoUpload()).to.equal(false);
    });

    test('rethrows errors that are not about the source type', function () {
      const handle = { gpuTexture: {} };
      copySpy.mockImplementation(() => {
        throw new Error('device lost');
      });
      expect(() => {
        myp5._renderer.uploadTextureFromSource(handle, makeVideo(4));
      }).toThrow('device lost');
      expect(myp5._renderer.supportsVideoUpload()).to.equal(true);
    });
  });

  suite('texture recreation', function () {
    afterEach(function () {
      vi.restoreAllMocks();
    });

    test('getTexture returns a new texture after the source is resized', function () {
      const img = myp5.createImage(10, 10);
      const before = myp5._renderer.getTexture(img);
      img.resize(20, 20);
      const after = myp5._renderer.getTexture(img);
      expect(after).not.to.equal(before);
      expect(after.textureHandle.gpuTexture.width).to.equal(20);
      expect(after.textureHandle.gpuTexture.height).to.equal(20);
    });

    test('getTexture reuses the texture when the source is unchanged', function () {
      const img = myp5.createImage(10, 10);
      const before = myp5._renderer.getTexture(img);
      expect(myp5._renderer.getTexture(img)).to.equal(before);
    });

    test('does not recreate textures for sources with no size yet', function () {
      const video = myp5.createVideo('');
      const tex = myp5._renderer.getTexture(video);
      expect(myp5._renderer.textureNeedsRecreating(tex)).to.equal(false);
      expect(tex.textureHandle.gpuTexture.width).to.equal(1);
      expect(tex.textureHandle.gpuTexture.height).to.equal(1);
    });

    test('_updateTexture swaps in the new texture and dirties the bind group', function () {
      const img = myp5.createImage(10, 10);
      const tex = myp5._renderer.getTexture(img);
      const uniform = { group: 0, binding: 2, texture: tex };
      const shader = { buffersDirty: new Set() };
      img.resize(20, 20);
      myp5._renderer._updateTexture(uniform, tex, shader);
      expect(uniform.texture).not.to.equal(tex);
      expect(uniform.texture.textureHandle.gpuTexture.width).to.equal(20);
      expect(shader.buffersDirty.has(2)).to.equal(true);
    });

    test('placeholder upload for an unloaded source is a full pixel', function () {
      const writeSpy = vi.spyOn(myp5._renderer.queue, 'writeTexture');
      myp5._renderer.getTexture(myp5.createVideo(''));
      expect(writeSpy).toHaveBeenCalled();
      expect(writeSpy.mock.calls[0][1].byteLength).to.equal(4);
    });
  });

  suite('Stability', function () {
    test('pixelDensity() after setAttributes() should not crash', async function () {
      // This test simulates the issue where a synchronous call (pixelDensity)
      // happens before an asynchronous initialization (setAttributes -> _resetContext)
      // is complete.
      await new Promise((resolve, reject) => {
        try {
          myp5 = new p5(p => {
            p.setup = async function () {
              try {
                await p.createCanvas(100, 100, p.WEBGPU);

                await p.setAttributes({ antialias: true });

                expect(() => {
                  p.pixelDensity(1);
                }).not.toThrow();

                resolve();
              } catch (err) {
                reject(err);
              }
            };
          });
        } catch (err) {
          reject(err);
        }
      });

      // Verify stability after the async reset
      expect(myp5._renderer).to.exist;
    });
  });

  suite('StorageBuffer.read()', function () {
    test('reads back float array data', async function () {
      const input = new Float32Array([1, 2, 3, 4]);
      const buf = myp5.createStorage(input);

      const result = await buf.read();

      expect(result).to.be.instanceOf(Float32Array);
      expect(result.length).to.equal(input.length);
      for (let i = 0; i < input.length; i++) {
        expect(result[i]).to.be.closeTo(input[i], 0.001);
      }
    });

    test('reads back struct array data', async function () {
      const input = [
        { x: 1.0, y: 2.0 },
        { x: 3.0, y: 4.0 }
      ];
      const buf = myp5.createStorage(input);

      const result = await buf.read();

      expect(result).to.be.an('array');
      expect(result.length).to.equal(input.length);
      for (let i = 0; i < input.length; i++) {
        expect(result[i].x).to.be.closeTo(input[i].x, 0.001);
        expect(result[i].y).to.be.closeTo(input[i].y, 0.001);
      }
    });

    test('read after update returns new data', async function () {
      const buf = myp5.createStorage(new Float32Array([10, 20, 30]));
      const updated = new Float32Array([100, 200, 300]);
      buf.update(updated);

      const result = await buf.read();

      for (let i = 0; i < updated.length; i++) {
        expect(result[i]).to.be.closeTo(updated[i], 0.001);
      }
    });

    test('reads back struct with vector fields as p5.Vector', async function () {
      const input = [
        { position: myp5.createVector(1, 2), speed: 5.0 },
        { position: myp5.createVector(3, 4), speed: 10.0 }
      ];
      const buf = myp5.createStorage(input);

      const result = await buf.read();

      expect(result).to.be.an('array');
      expect(result.length).to.equal(2);
      // Vector fields come back as p5.Vector
      expect(result[0].position.isVector).to.be.true;
      expect(result[0].position.x).to.be.closeTo(1, 0.001);
      expect(result[0].position.y).to.be.closeTo(2, 0.001);
      expect(result[0].speed).to.be.closeTo(5.0, 0.001);
      expect(result[1].position.isVector).to.be.true;
      expect(result[1].position.x).to.be.closeTo(3, 0.001);
      expect(result[1].position.y).to.be.closeTo(4, 0.001);
      expect(result[1].speed).to.be.closeTo(10.0, 0.001);
    });

    test('reads back data modified by a compute shader', async function () {
      const input = new Float32Array([1, 2, 3, 4]);
      const buf = myp5.createStorage(input);

      const computeShader = myp5.buildComputeShader(
        () => {
          const d = myp5.uniformStorage();
          const idx = myp5.index.x;
          d[idx] = d[idx] * 2;
        },
        { myp5 }
      );

      computeShader.setUniform('d', buf);
      myp5.compute(computeShader, 4);

      const result = await buf.read();

      expect(result).to.be.instanceOf(Float32Array);
      for (let i = 0; i < input.length; i++) {
        expect(result[i]).to.be.closeTo(input[i] * 2, 0.001);
      }
    });
  });

  suite('Compute dispatch', function () {
    test('auto-spreading dispatches each index exactly once', async function () {
      // 2500 > 1024 triggers 2D spreading (ceil(sqrt(2500))=50; so 50x50.)
      // Each workgroup dimension is rounded up to the nearest multiple of 8,
      // so extra threads are launched beyond px=50. The physicalId stride must
      // use the actual dispatch width (56), not px (50), or threads wrap and
      // collide, causing some indices to be written twice and others never.
      const N = 2500;
      const buf = myp5.createStorage(new Float32Array(N));

      const shader = myp5.buildComputeShader(
        () => {
          const d = myp5.uniformStorage();
          d[myp5.index.x] = myp5.index.x;
        },
        { myp5 }
      );

      shader.setUniform('d', buf);
      myp5.compute(shader, N);

      const result = await buf.read();

      expect(result).to.be.instanceOf(Float32Array);
      for (let i = 0; i < N; i++) {
        expect(result[i]).to.be.closeTo(i, 0.001,
          `index ${i} was not written exactly once`);
      }
    });
  });

  suite('StorageBuffer.set()', function () {
    test('updates a single float value at the given index', async function () {
      const buf = myp5.createStorage(new Float32Array([1, 2, 3, 4]));
      buf.set(2, 9.5);

      const result = await buf.read();

      expect(result[0]).to.be.closeTo(1, 0.001);
      expect(result[1]).to.be.closeTo(2, 0.001);
      expect(result[2]).to.be.closeTo(9.5, 0.001); // only this changed
      expect(result[3]).to.be.closeTo(4, 0.001);
    });

    test('updates a single struct element without touching neighbours', async function () {
      const input = [
        { x: 1.0, y: 2.0 },
        { x: 3.0, y: 4.0 },
        { x: 5.0, y: 6.0 }
      ];
      const buf = myp5.createStorage(input);

      // Replace only the middle element
      buf.set(1, { x: 99.0, y: 88.0 });

      const result = await buf.read();

      expect(result.length).to.be.at.least(3);
      // Element 0 unchanged
      expect(result[0].x).to.be.closeTo(1.0, 0.001);
      expect(result[0].y).to.be.closeTo(2.0, 0.001);
      // Element 1 updated
      expect(result[1].x).to.be.closeTo(99.0, 0.001);
      expect(result[1].y).to.be.closeTo(88.0, 0.001);
      // Element 2 unchanged
      expect(result[2].x).to.be.closeTo(5.0, 0.001);
      expect(result[2].y).to.be.closeTo(6.0, 0.001);
    });

    test('set() then read() reflects the new value immediately', async function () {
      const buf = myp5.createStorage(new Float32Array([0, 0, 0]));
      buf.set(0, 42);

      const result = await buf.read();
      expect(result[0]).to.be.closeTo(42, 0.001);
    });

    test('throws on out-of-bounds index for float buffer', function () {
      const buf = myp5.createStorage(new Float32Array([1, 2, 3]));
      expect(() => buf.set(10, 5.0)).to.throw();
    });

    test('throws on out-of-bounds index for struct buffer', function () {
      const buf = myp5.createStorage([{ x: 1.0 }, { x: 2.0 }]);
      expect(() => buf.set(99, { x: 3.0 })).to.throw();
    });

    test('throws when passing a non-number to a float buffer', function () {
      const buf = myp5.createStorage(new Float32Array([1, 2, 3]));
      expect(() => buf.set(0, { x: 1 })).to.throw();
    });

    test('throws when passing a non-object to a struct buffer', function () {
      const buf = myp5.createStorage([{ x: 1.0 }, { x: 2.0 }]);
      expect(() => buf.set(0, 42)).to.throw();
    });
  });

  suite('StorageList', function () {
    test('reads back float values pushed by a compute shader', async function () {
      const src = myp5.createStorage(new Float32Array([10, 20, 30]));
      const list = myp5.createStorageList(10);

      const shader = myp5.buildComputeShader(
        () => {
          const s = myp5.uniformStorage('s', src);
          const l = myp5.uniformStorage('l', list);
          l.push(s[myp5.index.x]);
        },
        { myp5, src, list }
      );
      myp5.compute(shader, 3);

      const result = await list.read();

      expect(result).to.be.instanceOf(Float32Array);
      expect(result.length).to.equal(3);
      const values = new Set(Array.from(result).map(v => Math.round(v)));
      expect(values.has(10)).to.be.true;
      expect(values.has(20)).to.be.true;
      expect(values.has(30)).to.be.true;
    });

    test('reads back struct values pushed by a compute shader', async function () {
      const list = myp5.createStorageList(10, { x: 0.0 });

      const shader = myp5.buildComputeShader(
        () => {
          const l = myp5.uniformStorage('l', list);
          l.push({ x: 7.0 });
        },
        { myp5, list }
      );
      myp5.compute(shader, 4);

      const result = await list.read();

      expect(result).to.be.an('array');
      expect(result.length).to.equal(4);
      result.forEach(e => expect(e.x).to.be.closeTo(7.0, 0.001));
    });

    test('clear() resets the list length to zero', async function () {
      const list = myp5.createStorageList(10);

      const shader = myp5.buildComputeShader(
        () => {
          const l = myp5.uniformStorage('l', list);
          l.push(1.0);
        },
        { myp5, list }
      );
      myp5.compute(shader, 5);
      list.clear();

      const result = await list.read();

      expect(result.length).to.equal(0);
    });

    test('push beyond maxCapacity is silently clamped', async function () {
      const list = myp5.createStorageList(3);

      const shader = myp5.buildComputeShader(
        () => {
          const l = myp5.uniformStorage('l', list);
          l.push(1.0);
        },
        { myp5, list }
      );
      myp5.compute(shader, 10);

      const result = await list.read();

      expect(result.length).to.equal(3);
    });

    test('raw GPU counter at _lengthOffset is clamped to maxCapacity after overflow', async function () {
      // read() masks this bug by clamping with Math.min; we test the raw counter
      // that copyBufferToBuffer copies into the indirect draw's instanceCount slot.
      const MAX = 3;
      const list = myp5.createStorageList(MAX);

      const shader = myp5.buildComputeShader(
        () => {
          const l = myp5.uniformStorage('l', list);
          l.push(1.0);
        },
        { myp5, list }
      );
      myp5.compute(shader, 20);
      myp5._renderer.flushDraw();

      const device = myp5._renderer.device;
      const stagingBuffer = device.createBuffer({
        size: 4,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
      });
      const encoder = device.createCommandEncoder();
      encoder.copyBufferToBuffer(
        list.buffer,
        list._lengthOffset,
        stagingBuffer,
        0,
        4
      );
      device.queue.submit([encoder.finish()]);
      await stagingBuffer.mapAsync(GPUMapMode.READ);
      const rawCounter = new Int32Array(stagingBuffer.getMappedRange())[0];
      stagingBuffer.unmap();
      stagingBuffer.destroy();

      expect(rawCounter).to.equal(MAX);
    });

    test('pushing an integer-typed value (index.x) into a float list works', async function () {
      const list = myp5.createStorageList(5);

      const shader = myp5.buildComputeShader(
        () => {
          const l = myp5.uniformStorage('l', list);
          l.push(myp5.index.x);
        },
        { myp5, list }
      );
      myp5.compute(shader, 3);

      const result = await list.read();

      expect(result.length).to.equal(3);
      const values = new Set(Array.from(result).map(v => Math.round(v)));
      expect(values.has(0)).to.be.true;
      expect(values.has(1)).to.be.true;
      expect(values.has(2)).to.be.true;
    });

    test('pop() returns a pushed value and decrements the counter', async function () {
      const list = myp5.createStorageList(5);
      const out = myp5.createStorage(new Float32Array([0]));

      const shader = myp5.buildComputeShader(
        () => {
          const l = myp5.uniformStorage('l', list);
          const o = myp5.uniformStorage('o', out);
          l.push(42.0);
          o[0] = l.pop();
        },
        { myp5, list, out }
      );
      myp5.compute(shader, 1);

      const result = await out.read();
      expect(result[0]).to.be.closeTo(42.0, 0.001);

      const listResult = await list.read();
      expect(listResult.length).to.equal(0);
    });

    test('raw GPU counter stays at 0 after popping from an empty list', async function () {
      const list = myp5.createStorageList(5);

      const shader = myp5.buildComputeShader(
        () => {
          const l = myp5.uniformStorage('l', list);
          l.pop();
        },
        { myp5, list }
      );
      myp5.compute(shader, 1);
      myp5._renderer.flushDraw();

      const device = myp5._renderer.device;
      const stagingBuffer = device.createBuffer({
        size: 4,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
      });
      const encoder = device.createCommandEncoder();
      encoder.copyBufferToBuffer(list.buffer, list._lengthOffset, stagingBuffer, 0, 4);
      device.queue.submit([encoder.finish()]);
      await stagingBuffer.mapAsync(GPUMapMode.READ);
      const rawCounter = new Int32Array(stagingBuffer.getMappedRange())[0];
      stagingBuffer.unmap();
      stagingBuffer.destroy();

      expect(rawCounter).to.equal(0);
    });
  });

  suite('StorageList.push() (CPU)', function () {
    test('push a float and read it back', async function () {
      const list = myp5.createStorageList(5);
      list.push(42.0);

      const result = await list.read();

      expect(result).to.be.instanceOf(Float32Array);
      expect(result.length).to.equal(1);
      expect(result[0]).to.be.closeTo(42.0, 0.001);
    });

    test('push multiple floats and read them all back in order', async function () {
      const list = myp5.createStorageList(5);
      list.push(1.0);
      list.push(2.0);
      list.push(3.0);

      const result = await list.read();

      expect(result.length).to.equal(3);
      expect(result[0]).to.be.closeTo(1.0, 0.001);
      expect(result[1]).to.be.closeTo(2.0, 0.001);
      expect(result[2]).to.be.closeTo(3.0, 0.001);
    });

    test('push a struct and read it back', async function () {
      const list = myp5.createStorageList(5, { x: 0.0, y: 0.0 });
      list.push({ x: 3.0, y: 7.0 });

      const result = await list.read();

      expect(result).to.be.an('array');
      expect(result.length).to.equal(1);
      expect(result[0].x).to.be.closeTo(3.0, 0.001);
      expect(result[0].y).to.be.closeTo(7.0, 0.001);
    });

    test('push multiple structs and read them back in order', async function () {
      const list = myp5.createStorageList(5, { x: 0.0, y: 0.0 });
      list.push({ x: 1.0, y: 2.0 });
      list.push({ x: 3.0, y: 4.0 });

      const result = await list.read();

      expect(result.length).to.equal(2);
      expect(result[0].x).to.be.closeTo(1.0, 0.001);
      expect(result[0].y).to.be.closeTo(2.0, 0.001);
      expect(result[1].x).to.be.closeTo(3.0, 0.001);
      expect(result[1].y).to.be.closeTo(4.0, 0.001);
    });

    test('throws when exceeding maxCapacity', function () {
      const list = myp5.createStorageList(2);
      list.push(1.0);
      list.push(2.0);
      expect(() => list.push(3.0)).to.throw();
    });

    test('throws when pushing a non-number to a float list', function () {
      const list = myp5.createStorageList(5);
      expect(() => list.push({ x: 1.0 })).to.throw();
    });

    test('clear() after CPU push resets length to zero', async function () {
      const list = myp5.createStorageList(5);
      list.push(1.0);
      list.push(2.0);
      list.clear();

      const result = await list.read();

      expect(result.length).to.equal(0);
    });

    test('CPU push is visible to a subsequent compute shader', async function () {
      const list = myp5.createStorageList(10);
      list.push(5.0);
      list.push(10.0);

      // Double every element already in the list
      const shader = myp5.buildComputeShader(
        () => {
          const l = myp5.uniformStorage('l', list);
          l.push(3.0);
        },
        { myp5, list }
      );
      myp5.compute(shader, 1);

      const result = await list.read();

      expect(result.length).to.equal(3);
      const values = new Set(Array.from(result).map(v => Math.round(v)));
      expect(values.has(5)).to.be.true;
      expect(values.has(10)).to.be.true;
      expect(values.has(3)).to.be.true;
    });
  });

  suite('StorageList.update()', function () {
    test('update() with fewer elements reduces the readable length', async function () {
      const list = myp5.createStorageList(5);
      list.push(1.0);
      list.push(2.0);
      list.push(3.0);

      list.update(new Float32Array([10.0]));

      const result = await list.read();
      expect(result.length).to.equal(1);
      expect(result[0]).to.be.closeTo(10.0, 0.001);
    });

    test('update() replaces struct contents and updates the count', async function () {
      const list = myp5.createStorageList(5, { x: 0.0 });
      list.push({ x: 1.0 });
      list.push({ x: 2.0 });
      list.push({ x: 3.0 });

      list.update([{ x: 99.0 }]);

      const result = await list.read();
      expect(result.length).to.equal(1);
      expect(result[0].x).to.be.closeTo(99.0, 0.001);
    });

    test('raw GPU counter matches the new element count after update()', async function () {
      const list = myp5.createStorageList(5);
      list.push(1.0);
      list.push(2.0);
      list.push(3.0);

      list.update(new Float32Array([10.0, 20.0]));
      myp5._renderer.flushDraw();

      const device = myp5._renderer.device;
      const stagingBuffer = device.createBuffer({
        size: 4,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
      });
      const encoder = device.createCommandEncoder();
      encoder.copyBufferToBuffer(list.buffer, list._lengthOffset, stagingBuffer, 0, 4);
      device.queue.submit([encoder.finish()]);
      await stagingBuffer.mapAsync(GPUMapMode.READ);
      const rawCounter = new Int32Array(stagingBuffer.getMappedRange())[0];
      stagingBuffer.unmap();
      stagingBuffer.destroy();

      expect(rawCounter).to.equal(2);
    });
  });

  suite('Storage element type check', function () {
    let spy;

    // Only count the element type warning, not other friendly errors
    const typeWarnings = () =>
      spy.mock.calls.filter(([msg]) => String(msg).includes('is declared as'));

    const atomicShader = () =>
      myp5.buildComputeShader({
        computeDeclarations: `
          @group(0) @binding(1) var<storage, read_write> counts: array<atomic<u32>>;
        `,
        'void iteration': `(index: vec3<i32>) {
          atomicAdd(&counts[index.x], 5u);
        }`
      });

    beforeEach(function () {
      spy = vi.spyOn(p5, '_friendlyError').mockImplementation(() => {});
    });

    afterEach(function () {
      spy.mockRestore();
    });

    test('parses the element type out of array<atomic<u32>>', function () {
      const buf = myp5.createStorage(new Uint32Array([10, 20, 30, 40]));
      const shader = atomicShader();
      shader.setUniform('counts', buf);
      myp5.compute(shader, 4);

      const parsed = shader._storageBuffersByName.counts;
      expect(parsed.elementType).to.equal('atomic<u32>');
      expect(parsed.expectedArrayType).to.equal(Uint32Array);
    });

    test('warns once when a Float32Array is bound to array<atomic<u32>>', function () {
      const buf = myp5.createStorage(new Float32Array([1, 2, 3, 4]));
      const shader = atomicShader();
      shader.setUniform('counts', buf);
      myp5.compute(shader, 4);
      myp5.compute(shader, 4);

      const warnings = typeWarnings();
      expect(warnings).to.have.length(1);
      expect(warnings[0][0]).to.contain('array<atomic<u32>>');
      expect(warnings[0][0]).not.to.contain('array<array<');
      expect(warnings[0][0]).to.contain('Uint32Array');
    });

    test('does not warn when a Uint32Array is bound to array<atomic<u32>>', async function () {
      const buf = myp5.createStorage(new Uint32Array([10, 20, 30, 40]));
      const shader = atomicShader();
      shader.setUniform('counts', buf);
      myp5.compute(shader, 4);

      const result = await buf.read();
      expect(typeWarnings()).to.have.length(0);
      expect(Array.from(result)).to.deep.equal([15, 25, 35, 45]);
    });

    test('does not warn for a p5.strands float buffer', function () {
      const buf = myp5.createStorage(new Float32Array([1, 2, 3, 4]));
      const shader = myp5.buildComputeShader(
        () => {
          const d = myp5.uniformStorage();
          d[myp5.index.x] = d[myp5.index.x] * 2;
        },
        { myp5 }
      );
      shader.setUniform('d', buf);
      myp5.compute(shader, 4);

      expect(shader._storageBuffersByName.d.elementType).to.equal('f32');
      expect(typeWarnings()).to.have.length(0);
    });

    test('does not throw or warn for a StorageList drawn with instances()', async function () {
      myp5.pixelDensity(1);
      const list = myp5.createStorageList(5);
      list.push(0.0);
      const shader = myp5.buildMaterialShader(
        () => {
          const l = myp5.uniformStorage('l', list);
          myp5.worldInputs.begin();
          myp5.worldInputs.position.x += l[myp5.instanceIndex];
          myp5.worldInputs.end();
        },
        { myp5, list }
      );

      myp5.background(0);
      myp5.noStroke();
      myp5.fill(255);
      myp5.shader(shader);
      myp5.instances(list).rect(-10, -10, 20, 20);

      const pixel = await myp5.get(25, 25);
      expect(pixel[0]).to.equal(255);
      expect(typeWarnings()).to.have.length(0);
    });

    test('does not warn for a StorageList in a compute shader', function () {
      const list = myp5.createStorageList(10);
      const shader = myp5.buildComputeShader(
        () => {
          const l = myp5.uniformStorage('l', list);
          l.push(1.0);
        },
        { myp5, list }
      );
      myp5.compute(shader, 4);

      expect(typeWarnings()).to.have.length(0);
    });
  });

  suite('p5.strands', function () {
    test('a uniform whose name matches a hook parameter name does not break', async function () {
      myp5.pixelDensity(1);

      // 'color' is the WGSL parameter name of the getFinalColor hook's first argument.
      // Creating a uniform with the same name used to cause a WGSL name clash.
      const myShader = myp5.baseColorShader().modify(
        () => {
          const color = myp5.uniformFloat('color', 0.5);
          myp5.finalColor.begin();
          myp5.finalColor.set([color, color, color, 1]);
          myp5.finalColor.end();
        },
        { myp5 }
      );

      myp5.background(0);
      myp5.noStroke();
      myp5.shader(myShader);
      myp5.plane(myp5.width, myp5.height);

      const pixel = await myp5.get(5, 5);
      expect(pixel[0]).to.be.closeTo(128, 1);
      expect(pixel[0]).to.equal(pixel[1]);
      expect(pixel[1]).to.equal(pixel[2]);
      expect(pixel[3]).to.equal(255);
    });
  });

  suite('rendererType', function () {
    test('reports WEBGPU after a WebGPU canvas is created', function () {
      expect(myp5.rendererType).to.equal(myp5.WEBGPU);
      expect(myp5._renderer.rendererType).to.equal(myp5.WEBGPU);
    });

    test('reports WEBGPU synchronously before context init resolves', function () {
      const initStub = vi
        .spyOn(p5.RendererWebGPU.prototype, '_initContext')
        .mockImplementation(() => new Promise(() => {}));
      myp5.rendererType = myp5.P2D;
      let renderer = null;
      try {
        renderer = new p5.RendererWebGPU(myp5, 50, 50, false);
        expect(renderer.rendererType).to.equal(myp5.WEBGPU);
        expect(myp5.rendererType).to.equal(myp5.WEBGPU);
      } finally {
        initStub.mockRestore();
        if (renderer) {
          renderer.canvas.remove();
        }
        myp5.rendererType = myp5.WEBGPU;
      }
    });
  });

  suite('_initContext error detection', function () {
    function bareRenderer() {
      const renderer = Object.create(p5.RendererWebGPU.prototype);
      renderer._pInst = myp5;
      renderer.canvas = document.createElement('canvas');
      return renderer;
    }

    function stubGpu(impl) {
      const descriptor = Object.getOwnPropertyDescriptor(navigator, 'gpu');
      Object.defineProperty(navigator, 'gpu', {
        value: impl,
        configurable: true
      });
      return () => {
        if (descriptor) {
          Object.defineProperty(navigator, 'gpu', descriptor);
        } else {
          delete navigator.gpu;
        }
      };
    }

    function newSketch() {
      return new Promise((res) => {
        new p5((p) => {
          p.setup = () => res(p);
        });
      });
    }

    // The adapter and device are fetched once per sketch in the presetup hook
    // and cached, so stubbing navigator.gpu only takes effect for sketches
    // created while it is stubbed. Afterwards, create one more sketch to
    // restore the real adapter and device for the remaining tests.
    async function withGpu(impl, fn) {
      const restore = stubGpu(impl);
      let sketch;
      try {
        sketch = await newSketch();
        await fn();
      } finally {
        restore();
        sketch?.remove();
        (await newSketch()).remove();
      }
    }

    test('passes the default adapter options to requestAdapter', async function () {
      const spy = vi.spyOn(navigator.gpu, 'requestAdapter');
      let sketch;
      try {
        sketch = await newSketch();
        expect(spy).toHaveBeenCalledWith(
          expect.objectContaining({
            forceFallbackAdapter: false,
            powerPreference: 'high-performance'
          })
        );
      } finally {
        spy.mockRestore();
        sketch?.remove();
      }
    });

    test('throws a friendly error when WebGPU is not supported', async function () {
      await withGpu(undefined, () => {
        expect(() => bareRenderer()._initContext()).toThrow(
          /not supported by this browser/
        );
      });
    });

    test('throws when no adapter is found', async function () {
      await withGpu({ requestAdapter: vi.fn().mockResolvedValue(null) }, () => {
        expect(() => bareRenderer()._initContext()).toThrow(
          /No compatible GPU/
        );
      });
    });

    test('throws when no device can be created', async function () {
      await withGpu(
        {
          requestAdapter: vi.fn().mockResolvedValue({
            requestDevice: vi.fn().mockResolvedValue(null)
          })
        },
        () => {
          expect(() => bareRenderer()._initContext()).toThrow(
            /device could not be created/
          );
        }
      );
    });

    test('throws when the canvas context cannot be created', async function () {
      await withGpu(
        {
          requestAdapter: vi.fn().mockResolvedValue({
            requestDevice: vi.fn().mockResolvedValue({})
          })
        },
        () => {
          const renderer = bareRenderer();
          const getContextSpy = vi
            .spyOn(renderer.canvas, 'getContext')
            .mockReturnValue(null);
          try {
            expect(() => renderer._initContext()).toThrow(
              /drawing context could not be created/
            );
          } finally {
            getContextSpy.mockRestore();
          }
        }
      );
    });
  });

  suite('p5.Graphics', function() {
    test('WebGPU works with no main canvas', async function() {
      let img = await new Promise((res) => {
        new p5((p) => {
          let g;
          p.setup = async function() {
            p.noCanvas();
            g = await p.createGraphics(50, 50, p.WEBGPU);
            g.pixelDensity(1);
            g.background('red');
            g.fill('blue');
            g.noStroke();
            g.circle(0, 0, 40);
            let snapshot = await g.get();
            res(snapshot);
            p.remove();
          }
        })
      });
      expect([ ...img.pixels.slice(0, 4) ]).toEqual([255, 0, 0, 255]);
      let middle = 4 * (50 * 25 + 25)
      expect([ ...img.pixels.slice(middle, middle + 4) ]).toEqual([0, 0, 255, 255]);
    });

    suite('with no main canvas', function() {
      function inNoCanvasSketch(body) {
        return new Promise((res, rej) => {
          new p5((p) => {
            p.setup = async function() {
              p.noCanvas();
              try {
                res(await body(p));
              } catch (e) {
                rej(e);
              } finally {
                p.remove();
              }
            };
          });
        });
      }

      const pixel = (img, x, y, w = 50) => [
        ...img.pixels.slice(4 * (w * y + x), 4 * (w * y + x) + 4)
      ];

      test('graphics share one headless renderer', async function() {
        const { same, notMain } = await inNoCanvasSketch(async (p) => {
          const g1 = p.createGraphics(50, 50, p.WEBGPU);
          const g2 = p.createGraphics(50, 50, p.WEBGPU);
          return {
            same: g1.renderer === g2.renderer,
            notMain: g1.renderer !== p._renderer
          };
        });
        expect(same).toBe(true);
        expect(notMain).toBe(true);
      });

      test('graphics keep independent state and contents', async function() {
        const { img1, img2 } = await inNoCanvasSketch(async (p) => {
          const g1 = p.createGraphics(50, 50, p.WEBGPU);
          const g2 = p.createGraphics(50, 50, p.WEBGPU);
          g1.pixelDensity(1);
          g2.pixelDensity(1);
          g1.background('red');
          g2.background('lime');
          g1.fill('blue');
          g2.fill('yellow');
          g1.noStroke();
          g1.circle(0, 0, 40);
          g2.noStroke();
          g2.circle(0, 0, 40);
          return { img1: await g1.get(), img2: await g2.get() };
        });
        expect(pixel(img1, 0, 0)).toEqual([255, 0, 0, 255]);
        expect(pixel(img1, 25, 25)).toEqual([0, 0, 255, 255]);
        expect(pixel(img2, 0, 0)).toEqual([0, 255, 0, 255]);
        expect(pixel(img2, 25, 25)).toEqual([255, 255, 0, 255]);
      });

      test('colorMode does not leak between graphics', async function() {
        const { img1, img2 } = await inNoCanvasSketch(async (p) => {
          const g1 = p.createGraphics(50, 50, p.WEBGPU);
          const g2 = p.createGraphics(50, 50, p.WEBGPU);
          g1.pixelDensity(1);
          g2.pixelDensity(1);
          g1.colorMode(p.HSB, 360, 100, 100);
          g1.background(0, 100, 100);
          g2.background(255, 0, 0);
          return { img1: await g1.get(), img2: await g2.get() };
        });
        expect(pixel(img1, 25, 25)).toEqual([255, 0, 0, 255]);
        expect(pixel(img2, 25, 25)).toEqual([255, 0, 0, 255]);
      });

      test('one graphics can draw another', async function() {
        const img = await inNoCanvasSketch(async (p) => {
          const g1 = p.createGraphics(50, 50, p.WEBGPU);
          const g2 = p.createGraphics(50, 50, p.WEBGPU);
          g1.pixelDensity(1);
          g2.pixelDensity(1);
          g1.background('red');
          g2.background('blue');
          g2.image(g1, -25, -25, 25, 25);
          return await g2.get();
        });
        expect(pixel(img, 5, 5)).toEqual([255, 0, 0, 255]);
        expect(pixel(img, 45, 45)).toEqual([0, 0, 255, 255]);
      });

      test('removing one graphics leaves the others working', async function() {
        const img = await inNoCanvasSketch(async (p) => {
          const g1 = p.createGraphics(50, 50, p.WEBGPU);
          const g2 = p.createGraphics(50, 50, p.WEBGPU);
          g2.pixelDensity(1);
          g1.remove();
          g2.background('red');
          return await g2.get();
        });
        expect(pixel(img, 25, 25)).toEqual([255, 0, 0, 255]);
      });

      test('the renderer goes away with its last graphics and comes back', async function() {
        const { first, second } = await inNoCanvasSketch(async (p) => {
          const g1 = p.createGraphics(50, 50, p.WEBGPU);
          const first = g1.renderer;
          g1.remove();
          const g2 = p.createGraphics(50, 50, p.WEBGPU);
          g2.pixelDensity(1);
          g2.background('red');
          const img = await g2.get();
          return { first, second: { renderer: g2.renderer, img } };
        });
        expect(second.renderer).not.toBe(first);
        expect(pixel(second.img, 25, 25)).toEqual([255, 0, 0, 255]);
      });

      test('removing the sketch removes its graphics', async function() {
        let g;
        await inNoCanvasSketch(async (p) => {
          g = p.createGraphics(50, 50, p.WEBGPU);
        });
        // inNoCanvasSketch calls p.remove(); lifecycle hooks run asynchronously
        await new Promise((res) => setTimeout(res, 50));
        expect(g._removed).toBe(true);
      });

      test('finishes the host renderer frame after each draw', async function() {
        const finishes = await new Promise((res) => {
          new p5((p) => {
            let spy;
            let frames = 0;
            p.setup = function() {
              p.noCanvas();
              const g = p.createGraphics(50, 50, p.WEBGPU);
              spy = vi.spyOn(g.renderer, 'finishDraw');
            };
            p.draw = function() {
              if (++frames === 3) {
                p.noLoop();
                setTimeout(() => {
                  res(spy.mock.calls.length);
                  p.remove();
                }, 100);
              }
            };
          });
        });
        expect(finishes).toBeGreaterThanOrEqual(2);
      });
    });
  });
});
