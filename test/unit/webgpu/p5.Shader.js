import p5 from '../../../src/app.js';
import rendererWebGPU from '../../../src/webgpu/p5.RendererWebGPU';

p5.registerAddon(rendererWebGPU);
p5.disableWebGLFallback = true;

suite('WebGPU p5.Shader', function () {
  var myp5;

  beforeAll(function () {
    window.IS_MINIFIED = true;
    myp5 = new p5(function (p) {
      p.setup = function () {
        p.createCanvas(100, 100, 'webgpu');
        p.pointLight(250, 250, 250, 100, 100, 0);
        p.ambientMaterial(250);
      };
    });
  });

  afterAll(function () {
    myp5.remove();
  });

  suite('p5.strands', () => {
    test('builtin global accessors remain usable across modify calls and after failures', async () => {
      await myp5.createCanvas(5, 5, myp5.WEBGPU);

      myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs(inputs => {
            inputs.color = [myp5.mouseX / myp5.width, 0, 0, 1];
            return inputs;
          });
        },
        { myp5 }
      );

      expect(() => {
        myp5.baseMaterialShader().modify(
          () => {
            throw new Error('intentional failure');
          },
          { myp5 }
        );
      }).toThrowError('intentional failure');

      myp5.baseMaterialShader().modify(
        () => {
          myp5.getPixelInputs(inputs => {
            // global accessors are still usable
            // meaning _builtinGlobalsAccessorsInstalled is not accidentally reset
            const mxInHook = myp5.mouseX;
            const wInHook = myp5.width;
            // inside modify hooks, global accessors return strands nodes
            assert.isTrue(mxInHook.isStrandsNode);
            assert.isTrue(wInHook.isStrandsNode);
            inputs.color = [1, 0, 0, 1];
            return inputs;
          });
        },
        { myp5 }
      );

      // after modify finishes, global accessors go back to ordinary p5 values
      assert.isNumber(myp5.mouseX);
      assert.isNumber(myp5.width);
    });

    test('does not break when arrays are in uniform callbacks', async () => {
      await myp5.createCanvas(5, 5, myp5.WEBGPU);
      const myShader = myp5.baseMaterialShader().modify(
        () => {
          const size = myp5.uniformVector2(() => [myp5.width, myp5.height]);
          myp5.getPixelInputs(inputs => {
            inputs.color = [size / 1000, 0, 1];
            return inputs;
          });
        },
        { myp5 }
      );
      expect(() => {
        myp5.shader(myShader);
        myp5.plane(myp5.width, myp5.height);
      }).not.toThrowError();
    });

    test('does not leak shared variable metadata into later shaders', async () => {
      await myp5.createCanvas(50, 50, myp5.WEBGPU);

      const firstShader = myp5.baseMaterialShader().modify(
        () => {
          let __worldPos = myp5.varyingVec3();
          myp5.getWorldInputs(inputs => {
            __worldPos = inputs.position.xyz;
            return inputs;
          });
          myp5.getFinalColor(() => [myp5.abs(__worldPos / 25), 1]);
        },
        { myp5 }
      );

      const secondShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getFinalColor(() => [1, 0, 0, 1]);
        },
        { myp5 }
      );

      assert.deepEqual(firstShader.hooks.varyingVariables, [
        `${firstShader.hooks.shaderNameMap.externalToInternal.__worldPos}: vec3<f32>`
      ]);
      assert.deepEqual(secondShader.hooks.varyingVariables, []);
      assert.notInclude(secondShader.vertSrc(), '__worldPos');
      assert.notInclude(secondShader.fragSrc(), '__worldPos');
    });

    test('renames only problematic inferred uniform names', async () => {
      await myp5.createCanvas(50, 50, myp5.WEBGPU);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          // Names containing two underscores are treated as problematic because of GLSL
          // naming constraints, so p5.strands remaps them through a shared naming layer.
          // WGSL itself would allow this name, but we still test the behavior in WebGPU
          // because the remapping logic is shared across transpiler, strands API, codegen,
          // and runtime shader handling.
          const __val = myp5.uniformFloat(() => 0.8);
          const brightness = myp5.uniformFloat(() => 0.2);
          myp5.getPixelInputs(inputs => {
            inputs.color = [__val, brightness, brightness, 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      assert.strictEqual(
        testShader.hooks.shaderNameMap.externalToInternal.__val,
        '_p5_strands_0'
      );
      assert.strictEqual(
        testShader.hooks.shaderNameMap.internalToExternal._p5_strands_0,
        '__val'
      );
      assert.strictEqual(
        testShader.hooks.shaderNameMap.externalToInternal.brightness,
        undefined
      );

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      const pixelColor = await myp5.get(25, 25);
      assert.approximately(pixelColor[0], 204, 5); // Red channel should be ~204 (0.8 * 255)
      assert.approximately(pixelColor[1], 51, 5); // Green channel should be ~51 (0.2 * 255)
      assert.approximately(pixelColor[2], 51, 5); // Blue channel should be ~51 (0.2 * 255)
    });

    test('handles implicit uniform names containing two underscores', async () => {
      await myp5.createCanvas(50, 50, myp5.WEBGPU);
      myp5.pixelDensity(1);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          // using implicit uniform name with two underscores, which should be remapped
          const __val = myp5.uniformFloat();
          myp5.getPixelInputs(inputs => {
            inputs.color = [__val, __val, __val, 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      // setting the uniform using the original name
      testShader.setUniform('__val', 0.6);

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      const pixelColor = await myp5.get(25, 25);
      assert.approximately(pixelColor[0], 153, 5); // Red channel should be ~153 (0.6 * 255)
      assert.approximately(pixelColor[1], 153, 5); // Green channel should be ~153 (0.6 * 255)
      assert.approximately(pixelColor[2], 153, 5); // Blue channel should be ~153 (0.6 * 255)
    });

    test('handles explicit uniform names containing two underscores', async () => {
      await myp5.createCanvas(50, 50, myp5.WEBGPU);
      myp5.pixelDensity(1);
      const testShader = myp5.baseMaterialShader().modify(
        () => {
          // using explicit uniform name with two underscores, which should be remapped
          const val = myp5.uniformFloat('__val');
          myp5.getPixelInputs(inputs => {
            inputs.color = [val, val, val, 1.0];
            return inputs;
          });
        },
        { myp5 }
      );

      // setting the uniform using the original name
      testShader.setUniform('__val', 0.6);

      myp5.noStroke();
      myp5.shader(testShader);
      myp5.plane(myp5.width, myp5.height);

      const pixelColor = await myp5.get(25, 25);
      assert.approximately(pixelColor[0], 153, 5); // Red channel should be ~153 (0.6 * 255)
      assert.approximately(pixelColor[1], 153, 5); // Green channel should be ~153 (0.6 * 255)
      assert.approximately(pixelColor[2], 153, 5); // Blue channel should be ~153 (0.6 * 255)
    });

    test('continues inferred uniform suffixes across chained modify calls', async () => {
      await myp5.createCanvas(50, 50, myp5.WEBGPU);
      const shader1 = myp5.baseMaterialShader().modify(
        () => {
          const __first = myp5.uniformFloat(() => 0.2);
          myp5.getPixelInputs(inputs => {
            inputs.color.r = __first;
            return inputs;
          });
        },
        { myp5 }
      );

      const shader2 = shader1.modify(
        () => {
          const __second = myp5.uniformFloat(() => 0.8);
          myp5.getWorldInputs(inputs => {
            inputs.position.y += __second * 0.0;
            return inputs;
          });
        },
        { myp5 }
      );

      assert.strictEqual(
        shader2.hooks.shaderNameMap.externalToInternal.__first,
        '_p5_strands_0'
      );
      assert.strictEqual(
        shader2.hooks.shaderNameMap.externalToInternal.__second,
        '_p5_strands_1'
      );
      assert.strictEqual(shader2.hooks.shaderNameState.nextSuffix, 2);
    });

    test('does not leak shared/varying state into later modify calls', async () => {
      await myp5.createCanvas(50, 50, myp5.WEBGPU);

      const firstShader = myp5.baseMaterialShader().modify(
        () => {
          let __worldPos = myp5.varyingVec3();
          myp5.getWorldInputs(inputs => {
            __worldPos = inputs.position.xyz;
            return inputs;
          });
          myp5.getFinalColor(() => {
            return [myp5.abs(__worldPos / 25), 1];
          });
        },
        { myp5 }
      );

      assert.deepEqual(firstShader.hooks.varyingVariables, [
        `${firstShader.hooks.shaderNameMap.externalToInternal.__worldPos}: vec3<f32>`
      ]);

      const secondShader = myp5.baseFilterShader().modify(
        () => {
          myp5.filterColor.begin();
          myp5.filterColor.set([1, 0, 0, 1]);
          myp5.filterColor.end();
        },
        { myp5 }
      );

      assert.deepEqual(secondShader.hooks.varyingVariables, []);
    });

    suite('registered state', () => {
      function stateTestAddon(p5, fn) {
        fn.testLight = p5.registerStrandsState('testLight', {
          init(base) {
            return {
              config: {},
              state: { scoped: {}, global: { color: p5.strandsNode(base) } }
            };
          },
          update: {
            mixTo(state, config, target, amount) {
              return {
                scoped: {},
                global: { color: this.mix(state.global.color, target, amount) }
              };
            }
          },
          read: { get: state => state.global.color }
        });
        fn.testMeter = p5.registerStrandsState('testMeter', {
          init(gain) {
            return {
              config: {},
              state: {
                scoped: { gain: p5.strandsNode(gain) },
                global: { total: p5.strandsNode(0) }
              }
            };
          },
          update: {
            setGain(state, config, gain) {
              return { scoped: { gain: p5.strandsNode(gain) }, global: state.global };
            },
            add(state, config, amount) {
              return {
                scoped: state.scoped,
                global: { total: state.global.total.add(state.scoped.gain.mult(amount)) }
              };
            }
          },
          read: { total: state => state.global.total }
        });
        fn.testMatrix = p5.registerStrandsState('testMatrix', {
          init(scale) {
            return {
              config: {},
              state: {
                scoped: { transform: this.mat2(scale) },
                global: { applied: this.mat2(1) }
              }
            };
          },
          update: {
            scale(state, config, amount) {
              return {
                scoped: { transform: state.scoped.transform.mult(this.mat2(amount)) },
                global: state.global
              };
            },
            commit(state) {
              return {
                scoped: state.scoped,
                global: { applied: state.global.applied.mult(state.scoped.transform) }
              };
            },
            toMat3(state) {
              return { scoped: { transform: this.mat3(state.scoped.transform) }, global: state.global };
            }
          },
          read: {
            transformed: (state, config, v) => state.scoped.transform.mult(p5.strandsNode(v)),
            applied: (state, config, v) => state.global.applied.mult(p5.strandsNode(v))
          }
        });
        fn.testFlag = p5.registerStrandsState('testFlag', {
          init(value) {
            return { config: {}, state: { scoped: {}, global: { on: value } } };
          },
          update: { put: (state, config, on) => ({ scoped: {}, global: { on } }) },
          read: { on: state => state.global.on }
        });
        fn.testValue = p5.registerStrandsState('testValue', {
          init(value) {
            return { config: {}, state: { scoped: {}, global: { value } } };
          },
          update: { put: (state, config, value) => ({ scoped: {}, global: { value } }) },
          read: { value: state => state.global.value }
        });
      }
      const addedNames = ['testLight', 'testMeter', 'testMatrix', 'testFlag', 'testValue'];
      let savedDescriptors;
      let registeredAddons;
      beforeAll(() => {
        savedDescriptors = addedNames.map(name => ({
          name,
          descriptor: Object.getOwnPropertyDescriptor(p5.prototype, name)
        }));
        registeredAddons = p5._registeredAddons;
        p5.registerAddon(stateTestAddon);
      });
      afterAll(() => {
        for (const { name, descriptor } of savedDescriptors) {
          if (descriptor) Object.defineProperty(p5.prototype, name, descriptor);
          else delete p5.prototype[name];
        }
        registeredAddons.delete(stateTestAddon);
      });

      // Without a WebGPU adapter p5 falls back to WebGL, which would make
      // these tests pass without testing WGSL.
      const createWebGPUCanvas = async () => {
        await myp5.createCanvas(100, 50, myp5.WEBGPU);
        assert.instanceOf(myp5._renderer, p5.RendererWebGPU);
        assert.instanceOf(myp5._renderer.device, GPUDevice);
      };
      const render = async (callback, scope = {}, options = {}) => {
        await createWebGPUCanvas();
        const testShader = myp5.baseMaterialShader().modify(callback, { myp5, ...scope }, options);
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        const samples = [];
        for (const x of [25, 75]) {
          samples.push([...(await myp5.get(x, 25))].slice(0, 3));
        }
        return samples;
      };
      const assertRGB = (actual, expected) => {
        for (let i = 0; i < 3; i++) {
          assert.approximately(actual[i], expected[i], 5);
        }
      };

      test('updates in branches are merged per pixel', async () => {
        const [left, right] = await render(() => {
          myp5.getPixelInputs(inputs => {
            const light = myp5.testLight([0, 0, 1]);
            const alias = light;
            if (inputs.texCoord.x > 0.5) {
              alias.mixTo([1, 0, 0], 0.5);
            } else {
              light.mixTo([0, 1, 0], 0.5);
            }
            inputs.color = [light.get(), 1];
            return inputs;
          });
        });
        assertRGB(left, [0, 128, 128]);
        assertRGB(right, [128, 0, 128]);
      });

      test('a value read before an if keeps its value after a branch updates the helper', async () => {
        const [left, right] = await render(() => {
          myp5.getPixelInputs(inputs => {
            const level = myp5.testLight(myp5.float(0.2) + inputs.texCoord.x * 0.2);
            const saved = level.get();
            if (inputs.texCoord.x > 0.5) {
              // unchanged on this side
            } else {
              level.mixTo(1.0, 0.5);
            }
            inputs.color = [saved, level.get(), 0, 1];
            return inputs;
          });
        });
        assertRGB(left, [64, 159, 0]);
        assertRGB(right, [89, 89, 0]);
      });

      test('updates are carried through loops, including loops that run zero times', async () => {
        const [left, right] = await render(() => {
          myp5.getPixelInputs(inputs => {
            const level = myp5.testLight(myp5.float(0));
            const count = inputs.texCoord.x > 0.5 ? 3 : 0;
            for (let i = 0; i < count; i++) {
              level.mixTo(1.0, 0.5);
            }
            const value = level.get();
            inputs.color = [value, value, 0, 1];
            return inputs;
          });
        });
        assertRGB(left, [0, 0, 0]);
        assertRGB(right, [223, 223, 0]);
      });

      test('a loop reads helper and variable values from the start of the iteration', async () => {
        const [left] = await render(() => {
          myp5.getPixelInputs(inputs => {
            let a = 0.2;
            const h = myp5.testValue(myp5.float(0.8));
            for (let i = 0; i < 2; i++) {
              const old = a;
              a = h.value() * 0.5;
              h.put(old + 0.25);
            }
            inputs.color = [a, h.value(), 0, 1];
            return inputs;
          });
        });
        // (0.2, 0.8) -> (0.4, 0.45) -> (0.225, 0.65)
        assertRGB(left, [57, 166, 0]);
      });

      test('pop() restores scoped fields and keeps global ones', async () => {
        const [left] = await render(() => {
          myp5.getPixelInputs(inputs => {
            const meter = myp5.testMeter(0.5);
            myp5.push();
            meter.setGain(1).add(0.2);
            myp5.pop();
            meter.add(0.4);
            const total = meter.total();
            inputs.color = [total, total, total, 1];
            return inputs;
          });
        });
        assertRGB(left, [102, 102, 102]);
      });

      test('matrix fields can be initialized, updated and read', async () => {
        const [left] = await render(() => {
          myp5.getPixelInputs(inputs => {
            const frame = myp5.testMatrix(1);
            frame.scale(0.5).commit().scale(0.5);
            const scoped = frame.transformed([1, 1]);
            const applied = frame.applied([1, 1]);
            inputs.color = [scoped.x, applied.y, 0, 1];
            return inputs;
          });
        });
        assertRGB(left, [64, 128, 0]);
      });

      test('matrix fields are merged across branches', async () => {
        const [left, right] = await render(() => {
          myp5.getPixelInputs(inputs => {
            const frame = myp5.testMatrix(1);
            if (inputs.texCoord.x > 0.5) {
              frame.scale(0.5);
            } else {
              frame.scale(0.25).commit();
            }
            const scoped = frame.transformed([1, 1]);
            const applied = frame.applied([1, 1]);
            inputs.color = [scoped.x, applied.x, 0, 1];
            return inputs;
          });
        });
        assertRGB(left, [64, 64, 0]);
        assertRGB(right, [128, 255, 0]);
      });

      test('matrix fields are carried through loops, including loops that run zero times', async () => {
        const [left, right] = await render(() => {
          myp5.getPixelInputs(inputs => {
            const frame = myp5.testMatrix(1);
            const count = inputs.texCoord.x > 0.5 ? 2 : 0;
            for (let i = 0; i < count; i++) {
              frame.scale(0.5).commit();
            }
            const scoped = frame.transformed([1, 1]);
            const applied = frame.applied([1, 1]);
            inputs.color = [scoped.x, applied.x, 0, 1];
            return inputs;
          });
        });
        assertRGB(left, [255, 255, 0]);
        assertRGB(right, [64, 32, 0]);
      });

      test('push() and pop() restore matrix fields and keep global ones', async () => {
        const [left, right] = await render(() => {
          myp5.getPixelInputs(inputs => {
            const frame = myp5.testMatrix(1);
            if (inputs.texCoord.x > 0.5) {
              myp5.push();
              frame.scale(0.5).commit();
              myp5.pop();
            }
            for (let i = 0; i < 2; i++) {
              myp5.push();
              frame.scale(0.5).commit();
              myp5.pop();
            }
            frame.commit();
            const scoped = frame.transformed([1, 1]);
            const applied = frame.applied([1, 1]);
            inputs.color = [scoped.x, applied.x, 0, 1];
            return inputs;
          });
        });
        assertRGB(left, [255, 64, 0]);
        assertRGB(right, [255, 32, 0]);
      });

      test('matrix updates must keep their size', async () => {
        await createWebGPUCanvas();
        expect(() =>
          myp5.baseMaterialShader().modify(() => {
            myp5.getPixelInputs(inputs => {
              myp5.testMatrix(1).toMat3();
              return inputs;
            });
          }, { myp5 })
        ).toThrowError(
          'testMatrix updates must return the same fields as init, with the same types and sizes.'
        );
      });

      test('bool fields are merged across branches and loops', async () => {
        const [left, right] = await render(() => {
          myp5.getPixelInputs(inputs => {
            const branch = myp5.testFlag(inputs.texCoord.x > 2);
            const loop = myp5.testFlag(inputs.texCoord.x > 2);
            if (inputs.texCoord.x > 0.5) {
              branch.put(inputs.texCoord.x > 0);
            }
            for (let i = 0; i < 2; i++) {
              loop.put(inputs.texCoord.x < 0.5);
            }
            inputs.color = [branch.on() ? 1 : 0, loop.on() ? 1 : 0, 0, 1];
            return inputs;
          });
        });
        assertRGB(left, [0, 255, 0]);
        assertRGB(right, [255, 0, 0]);
      });

      test('a caught hook failure fails the build with the original value, and the next build works', async () => {
        const thrown = { reason: 'hook failed' };
        await createWebGPUCanvas();
        let error = null;
        try {
          myp5.baseMaterialShader().modify(() => {
            try {
              myp5.getPixelInputs(inputs => {
                myp5.testMeter(0.5);
                myp5.push();
                fail();
                return inputs;
              });
            } catch {
              // ignored by the sketch
            }
          }, { myp5, fail: () => { throw thrown; } });
        } catch (e) {
          error = e;
        }
        assert.strictEqual(error, thrown);
        const [left] = await render(() => {
          myp5.getPixelInputs(inputs => {
            inputs.color = [myp5.testLight([0, 0, 1]).get(), 1];
            return inputs;
          });
        });
        assertRGB(left, [0, 0, 255]);
      });
      test('options.globalInstance installs a shared instance for the callback', async () => {
        const [left] = await render(() => {
          for (let i = 0; i < 3; i++) {
            myp5.mixTo([1, 1, 0], 0.5);
          }
          myp5.getFinalColor.set([myp5.get(), 1]);
        }, {}, { hook: 'getFinalColor', globalInstance() { return this.testLight([0, 0, 0]); } });
        assertRGB(left, [223, 223, 0]);
        assert.notProperty(window, 'mixTo');
      });

      test('a compute shader can use a shared instance', async () => {
        await createWebGPUCanvas();
        const data = myp5.createStorage(new Float32Array([0, 0, 0, 0]));
        const computeShader = myp5.baseComputeShader().modify(() => {
          const buf = myp5.uniformStorage();
          for (let i = 0; i < 3; i++) {
            myp5.add(1.5);
          }
          buf[myp5.index.x] = myp5.total();
        }, { myp5 }, { hook: 'iteration', globalInstance() { return this.testMeter(1); } });
        computeShader.setUniform('buf', data);
        myp5.compute(computeShader, 4);
        const result = await data.read();
        for (let i = 0; i < 4; i++) {
          expect(result[i]).to.be.closeTo(4.5, 0.001);
        }
        assert.notProperty(p5.prototype, 'add');
      });

    });

    suite('if statement conditionals', () => {
      test('handle simple if statement with true condition', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const condition = myp5.uniformFloat(() => 1.0); // true condition
            myp5.getPixelInputs(inputs => {
              let color = myp5.float(0.5); // initial gray
              if (condition > 0.5) {
                color = myp5.float(1.0); // set to white in if branch
              }
              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        // Check that the center pixel is white (condition was true)
        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 255, 5); // Red channel should be 255 (white)
        assert.approximately(pixelColor[1], 255, 5); // Green channel should be 255
        assert.approximately(pixelColor[2], 255, 5); // Blue channel should be 255
      });

      test('handle simple if statement with simpler assignment', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const condition = myp5.uniformFloat(() => 1.0); // true condition
            myp5.getPixelInputs(inputs => {
              let color = 1; // initial gray
              if (condition > 0.5) {
                color = 1; // set to white in if branch
              }
              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        // Check that the center pixel is white (condition was true)
        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 255, 5); // Red channel should be 255 (white)
        assert.approximately(pixelColor[1], 255, 5); // Green channel should be 255
        assert.approximately(pixelColor[2], 255, 5); // Blue channel should be 255
      });

      test('handle simple if statement with false condition', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const condition = myp5.uniformFloat(() => 0.0); // false condition
            myp5.getPixelInputs(inputs => {
              let color = myp5.float(0.5); // initial gray
              if (condition > 0.5) {
                color = myp5.float(1.0); // set to white in if branch
              }
              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        // Check that the center pixel is gray (condition was false, original value kept)
        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 127, 5); // Red channel should be ~127 (gray)
        assert.approximately(pixelColor[1], 127, 5); // Green channel should be ~127
        assert.approximately(pixelColor[2], 127, 5); // Blue channel should be ~127
      });

      test('handle if-else statement', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const condition = myp5.uniformFloat(() => 0.0); // false condition
            myp5.getPixelInputs(inputs => {
              let color = myp5.float(0.5); // initial gray
              if (condition > 0.5) {
                color = myp5.float(1.0); // white for true
              } else {
                color = myp5.float(0.0); // black for false
              }
              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        // Check that the center pixel is black (else branch executed)
        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 0, 5); // Red channel should be ~0 (black)
        assert.approximately(pixelColor[1], 0, 5); // Green channel should be ~0
        assert.approximately(pixelColor[2], 0, 5); // Blue channel should be ~0
      });

      test('handle multiple variable assignments in if statement', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const condition = myp5.uniformFloat(() => 1.0); // true condition
            myp5.getPixelInputs(inputs => {
              let red = myp5.float(0.0);
              let green = myp5.float(0.0);
              let blue = myp5.float(0.0);
              if (condition > 0.5) {
                red = myp5.float(1.0);
                green = myp5.float(0.5);
                blue = myp5.float(0.0);
              }
              inputs.color = [red, green, blue, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        // Check that the center pixel has the expected color (red=1.0, green=0.5, blue=0.0)
        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 255, 5); // Red channel should be 255
        assert.approximately(pixelColor[1], 127, 5); // Green channel should be ~127
        assert.approximately(pixelColor[2], 0, 5); // Blue channel should be ~0
      });

      test('handle modifications after if statement', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const condition = myp5.uniformFloat(() => 1.0); // true condition
            myp5.getPixelInputs(inputs => {
              let color = myp5.float(0.0); // start with black
              if (condition > 0.5) {
                color = myp5.float(1.0); // set to white in if branch
              } else {
                color = myp5.float(0.5); // set to gray in else branch
              }
              // Modify the color after the if statement
              color = color * 0.5; // Should result in 0.5 * 1.0 = 0.5 (gray)
              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        // Check that the center pixel is gray (white * 0.5 = gray)
        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 127, 5); // Red channel should be ~127 (gray)
        assert.approximately(pixelColor[1], 127, 5); // Green channel should be ~127
        assert.approximately(pixelColor[2], 127, 5); // Blue channel should be ~127
      });

      test('handle modifications after if statement in both branches', async () => {
        await myp5.createCanvas(100, 50, myp5.WEBGPU);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              const uv = inputs.texCoord;
              const condition = uv.x > 0.5; // left half false, right half true
              let color = myp5.float(0.0);
              if (condition) {
                color = myp5.float(1.0); // white on right side
              } else {
                color = myp5.float(0.8); // light gray on left side
              }
              // Multiply by 0.5 after the if statement
              color = color * 0.5;
              // Right side: 1.0 * 0.5 = 0.5 (medium gray)
              // Left side: 0.8 * 0.5 = 0.4 (darker gray)
              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        // Check left side (false condition)
        const leftPixel = await myp5.get(25, 25);
        const rightPixel = await myp5.get(75, 25);
        assert.approximately(leftPixel[0], 102, 5); // 0.4 * 255 ≈ 102
        // Check right side (true condition)
        assert.approximately(rightPixel[0], 127, 5); // 0.5 * 255 ≈ 127
      });

      test('preserves a value saved before an if-else when only the else branch updates it', async () => {
        await myp5.createCanvas(100, 50, myp5.WEBGPU);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let color = myp5.float(0.2) + inputs.texCoord.x * 0.2;
              const saved = color;
              if (inputs.texCoord.x > 0.5) {
                // Keep color unchanged.
              } else {
                color = color + 0.3;
              }
              inputs.color = [saved, color, 0, 1];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        const leftPixel = await myp5.get(25, 25);
        const rightPixel = await myp5.get(75, 25);
        assert.approximately(leftPixel[0], 64, 5);
        assert.approximately(leftPixel[1], 140, 5);
        assert.approximately(rightPixel[0], 89, 5);
        assert.approximately(rightPixel[1], 89, 5);
      });

      test('handle if-else-if chains', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const value = myp5.uniformFloat(() => 0.5); // middle value
            myp5.getPixelInputs(inputs => {
              let color = myp5.float(0.0);
              if (value > 0.8) {
                color = myp5.float(1.0); // white for high values
              } else if (value > 0.3) {
                color = myp5.float(0.5); // gray for medium values
              } else {
                color = myp5.float(0.0); // black for low values
              }
              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        // Check that the center pixel is gray (medium condition was true)
        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 127, 5); // Red channel should be ~127 (gray)
        assert.approximately(pixelColor[1], 127, 5); // Green channel should be ~127
        assert.approximately(pixelColor[2], 127, 5); // Blue channel should be ~127
      });

      test('handle if-else-if chains in the else branch', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const value = myp5.uniformFloat(() => 0.2); // middle value
            myp5.getPixelInputs(inputs => {
              let color = myp5.float(0.0);
              if (value > 0.8) {
                color = myp5.float(1.0); // white for high values
              } else if (value > 0.3) {
                color = myp5.float(0.5); // gray for medium values
              } else {
                color = myp5.float(0.0); // black for low values
              }
              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        // Check that the center pixel is black (else condition was true)
        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 0, 5);
        assert.approximately(pixelColor[1], 0, 5);
        assert.approximately(pixelColor[2], 0, 5);
      });

      test('handle conditional assignment in if-else-if chains', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const val = myp5.uniformFloat(() => Math.PI * 8);
            myp5.getPixelInputs(inputs => {
              let shininess = 0;
              let color = 0;
              if (val > 5) {
                const elevation = myp5.sin(val);
                if (elevation > 0.4) {
                  shininess = 0;
                } else if (elevation > 0.25) {
                  shininess = 30;
                } else {
                  color = 1;
                  shininess = 100;
                }
              } else {
                shininess += 25;
              }
              inputs.shininess = shininess;
              inputs.color = [color, color, color, 1];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        // Check that the center pixel is 255 (hit nested else statement)
        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 255, 5);
        assert.approximately(pixelColor[1], 255, 5);
        assert.approximately(pixelColor[2], 255, 5);
      });

      test('handle nested if statements', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const outerCondition = myp5.uniformFloat(() => 1.0); // true
            const innerCondition = myp5.uniformFloat(() => 1.0); // true
            myp5.getPixelInputs(inputs => {
              let color = myp5.float(0.0);
              if (outerCondition > 0.5) {
                if (innerCondition > 0.5) {
                  color = myp5.float(1.0); // white for both conditions true
                } else {
                  color = myp5.float(0.5); // gray for outer true, inner false
                }
              } else {
                color = myp5.float(0.0); // black for outer false
              }
              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        // Check that the center pixel is white (both conditions were true)
        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 255, 5); // Red channel should be 255 (white)
        assert.approximately(pixelColor[1], 255, 5); // Green channel should be 255
        assert.approximately(pixelColor[2], 255, 5); // Blue channel should be 255
      });

      // Keep one direct API test for completeness
      test('handle direct StrandsIf API usage', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const conditionValue = myp5.uniformFloat(() => 1.0); // true condition
            myp5.getPixelInputs(inputs => {
              let color = myp5.float(0.5); // initial gray
              const assignments = myp5
                .strandsIf(conditionValue.greaterThan(0), () => {
                  let tmp = color.copy();
                  tmp = myp5.float(1.0); // set to white in if branch
                  return { color: tmp };
                })
                .Else(() => {
                  return { color: color }; // keep original in else branch
                });
              color = assignments.color;
              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        // Check that the center pixel is white (condition was true)
        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 255, 5); // Red channel should be 255 (white)
        assert.approximately(pixelColor[1], 255, 5); // Green channel should be 255
        assert.approximately(pixelColor[2], 255, 5); // Blue channel should be 255
      });

      test('handle direct StrandsIf ElseIf API usage', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const value = myp5.uniformFloat(() => 0.5); // middle value
            myp5.getPixelInputs(inputs => {
              let color = myp5.float(0.0); // initial black
              const assignments = myp5
                .strandsIf(value.greaterThan(0.8), () => {
                  let tmp = color.copy();
                  tmp = myp5.float(1.0); // white for high values
                  return { color: tmp };
                })
                .ElseIf(value.greaterThan(0.3), () => {
                  let tmp = color.copy();
                  tmp = myp5.float(0.5); // gray for medium values
                  return { color: tmp };
                })
                .Else(() => {
                  let tmp = color.copy();
                  tmp = myp5.float(0.0); // black for low values
                  return { color: tmp };
                });
              color = assignments.color;
              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        // Check that the center pixel is gray (medium condition was true)
        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 127, 5); // Red channel should be ~127 (gray)
        assert.approximately(pixelColor[1], 127, 5); // Green channel should be ~127
        assert.approximately(pixelColor[2], 127, 5); // Blue channel should be ~127
      });

      test('using boolean intermediate variables', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);

        const testShader = myp5.baseFilterShader().modify(
          () => {
            // The constant comparisons below are the subject of this test: they
            // exercise how p5.strands transpiles boolean intermediate variables.
            /* oxlint-disable no-constant-binary-expression */
            myp5.getColor((inputs, canvasContent) => {
              let value = 1;
              let condition = 1 > 2;

              if (value < 0.5) {
                condition = 0.5 < 2;
              }

              if (condition) {
                return [1, 0, 0, 1];
              }

              return [0.4, 0, 0, 1];
            });
            /* oxlint-enable no-constant-binary-expression */
          },
          { myp5 }
        );

        myp5.background(255, 255, 255);
        myp5.filter(testShader);

        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 0.4 * 255, 5);
        assert.approximately(pixelColor[1], 0, 5);
        assert.approximately(pixelColor[2], 0, 5);
      });

      test('using boolean intermediate variables in functions', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);

        const testShader = myp5.baseFilterShader().modify(
          () => {
            // The constant comparisons below are the subject of this test: they
            // exercise how p5.strands transpiles boolean intermediate variables.
            /* oxlint-disable no-constant-binary-expression */
            const conditionMet = () => {
              let condition = 1 > 2;
              let value = 1;
              if (value < 0.5) {
                condition = 0.5 < 2;
              }
              return !condition;
            };
            /* oxlint-enable no-constant-binary-expression */
            myp5.getColor((inputs, canvasContent) => {
              if (conditionMet()) {
                return [1, 0, 0, 1];
              }

              return [0.4, 0, 0, 1];
            });
          },
          { myp5 }
        );

        myp5.background(255, 255, 255);
        myp5.filter(testShader);

        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 255, 5);
        assert.approximately(pixelColor[1], 0, 5);
        assert.approximately(pixelColor[2], 0, 5);
      });

      test('using boolean intermediate variables in functions with early returns', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);

        const testShader = myp5.baseFilterShader().modify(
          () => {
            const conditionMet = () => {
              let value = 1;
              if (value < 0.5) {
                return true;
              }
              return false;
            };
            myp5.getColor((inputs, canvasContent) => {
              if (conditionMet()) {
                return [1, 0, 0, 1];
              }

              return [0.4, 0, 0, 1];
            });
          },
          { myp5 }
        );

        myp5.background(255, 255, 255);
        myp5.filter(testShader);

        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 102, 5);
        assert.approximately(pixelColor[1], 0, 5);
        assert.approximately(pixelColor[2], 0, 5);
      });
    });

    suite('ternary expressions', () => {
      test('ternary changes color based on left/right side of canvas', async () => {
        await myp5.createCanvas(50, 25, myp5.WEBGPU);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              inputs.color =
                inputs.texCoord.x > 0.5 ? [1, 0, 0, 1] : [0, 0, 1, 1];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const leftPixel = await myp5.get(12, 12);
        assert.approximately(leftPixel[0], 0, 5);
        assert.approximately(leftPixel[1], 0, 5);
        assert.approximately(leftPixel[2], 255, 5);

        const rightPixel = await myp5.get(37, 12);
        assert.approximately(rightPixel[0], 255, 5);
        assert.approximately(rightPixel[1], 0, 5);
        assert.approximately(rightPixel[2], 0, 5);
      });

      test('ternary with scalar values', async () => {
        await myp5.createCanvas(50, 25, myp5.WEBGPU);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              const brightness = inputs.texCoord.x > 0.5 ? 1.0 : 0.0;
              inputs.color = [brightness, brightness, brightness, 1];
              return inputs;
            });
          },
          { myp5 }
        );
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const leftPixel = await myp5.get(12, 12);
        assert.approximately(leftPixel[0], 0, 5);
        assert.approximately(leftPixel[1], 0, 5);
        assert.approximately(leftPixel[2], 0, 5);

        const rightPixel = await myp5.get(37, 12);
        assert.approximately(rightPixel[0], 255, 5);
        assert.approximately(rightPixel[1], 255, 5);
        assert.approximately(rightPixel[2], 255, 5);
      });
    });

    suite('for loop statements', () => {
      test('handle simple for loop with known iteration count', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let color = myp5.float(0.0);

              for (let i = 0; i < 3; i++) {
                color = color + 0.1;
              }

              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // Should loop 3 times: 0.0 + 0.1 + 0.1 + 0.1 = 0.3
        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 77, 5); // 0.3 * 255 ≈ 77
        assert.approximately(pixelColor[1], 77, 5);
        assert.approximately(pixelColor[2], 77, 5);
      });

      test('handle swizzle assignments in loops', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let color = [0, 0, 0, 1];

              for (let i = 0; i < 3; i++) {
                color.rgb += 0.1;
              }

              inputs.color = color;
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // Should loop 3 times: 0.0 + 0.1 + 0.1 + 0.1 = 0.3
        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 77, 5); // 0.3 * 255 ≈ 77
        assert.approximately(pixelColor[1], 77, 5);
        assert.approximately(pixelColor[2], 77, 5);
      });

      test('handle for loop with variable as loop bound', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            const maxIterations = myp5.uniformInt(() => 2);

            myp5.getPixelInputs(inputs => {
              let result = myp5.float(0.0);

              for (let i = 0; i < maxIterations; i++) {
                result = result + 0.25;
              }

              inputs.color = [result, result, result, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // Should loop 2 times: 0.0 + 0.25 + 0.25 = 0.5
        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 127, 5); // 0.5 * 255 ≈ 127
        assert.approximately(pixelColor[1], 127, 5);
        assert.approximately(pixelColor[2], 127, 5);
      });

      test('handle for loop modifying multiple variables', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let red = myp5.float(0.0);
              let green = myp5.float(0.0);

              for (let i = 0; i < 4; i++) {
                red = red + 0.125; // 4 * 0.125 = 0.5
                green = green + 0.25; // 4 * 0.25 = 1.0
              }

              inputs.color = [red, green, 0.0, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 127, 5); // 0.5 * 255 ≈ 127
        assert.approximately(pixelColor[1], 255, 5); // 1.0 * 255 = 255
        assert.approximately(pixelColor[2], 0, 5); // 0.0 * 255 = 0
      });

      test('handle for loop with conditional inside', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let sum = myp5.float(0.0);

              for (let i = 0; i < 5; i++) {
                if (i % 2 === 0) {
                  sum = sum + 0.1; // Add on even iterations: 0, 2, 4
                }
              }

              inputs.color = [sum, sum, sum, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // Should add 0.1 three times (iterations 0, 2, 4): 3 * 0.1 = 0.3
        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 77, 5); // 0.3 * 255 ≈ 77
        assert.approximately(pixelColor[1], 77, 5);
        assert.approximately(pixelColor[2], 77, 5);
      });

      test('handle nested for loops', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let total = myp5.float(0.0);

              for (let i = 0; i < 2; i++) {
                for (let j = 0; j < 3; j++) {
                  total = total + 0.05; // 2 * 3 = 6 iterations
                }
              }

              inputs.color = [total, total, total, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // Should run 6 times: 6 * 0.05 = 0.3
        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 77, 5); // 0.3 * 255 ≈ 77
        assert.approximately(pixelColor[1], 77, 5);
        assert.approximately(pixelColor[2], 77, 5);
      });

      test('handle complex nested for loops with multiple phi assignments', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let outerSum = myp5.float(0.0);
              let globalCounter = myp5.float(0.0);

              // Outer for loop modifying multiple variables
              for (let i = 0; i < 2; i++) {
                let innerSum = myp5.float(0.0);
                let localCounter = myp5.float(0.0);

                // Inner for loop also modifying multiple variables
                for (let j = 0; j < 2; j++) {
                  innerSum = innerSum + 0.1;
                  localCounter = localCounter + 1.0;
                  globalCounter = globalCounter + 0.5; // This modifies outer scope
                }

                // Complex state modification between loops involving all variables
                innerSum = innerSum * localCounter; // 0.2 * 2.0 = 0.4
                outerSum = outerSum + innerSum; // Add to outer sum
                globalCounter = globalCounter * 0.5; // Modify global again
              }

              // Final result should be: 2 iterations * 0.4 = 0.8 for outerSum
              // globalCounter: ((0 + 2*0.5)*0.5 + 2*0.5)*0.5 = ((1)*0.5 + 1)*0.5 = 1.5*0.5 = 0.75
              inputs.color = [outerSum, globalCounter, 0.0, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 204, 5); // 0.8 * 255 ≈ 204
        assert.approximately(pixelColor[1], 191, 5); // 0.75 * 255 ≈ 191
        assert.approximately(pixelColor[2], 0, 5);
      });

      test('handle nested for loops with state modification between loops', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let total = myp5.float(0.0);

              // Outer for loop
              for (let i = 0; i < 2; i++) {
                let innerSum = myp5.float(0.0);

                // Inner for loop
                for (let j = 0; j < 3; j++) {
                  innerSum = innerSum + 0.1; // 3 * 0.1 = 0.3 per outer iteration
                }

                // State modification between inner and outer loop
                innerSum = innerSum * 0.5; // Multiply by 0.5: 0.3 * 0.5 = 0.15
                total = total + innerSum; // Add to total: 2 * 0.15 = 0.3
              }

              inputs.color = [total, total, total, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // Should be: 2 iterations * (3 * 0.1 * 0.5) = 2 * 0.15 = 0.3
        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 77, 5); // 0.3 * 255 ≈ 77
        assert.approximately(pixelColor[1], 77, 5);
        assert.approximately(pixelColor[2], 77, 5);
      });

      test('handle for loop using loop variable in calculations', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let sum = myp5.float(0.0);

              for (let i = 1; i <= 3; i++) {
                sum = sum + i * 0.1; // 1*0.1 + 2*0.1 + 3*0.1 = 0.6
              }

              inputs.color = [sum, sum, sum, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // Should be: 0.1 + 0.2 + 0.3 = 0.6
        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 153, 5); // 0.6 * 255 ≈ 153
        assert.approximately(pixelColor[1], 153, 5);
        assert.approximately(pixelColor[2], 153, 5);
      });

      // Keep one direct API test for completeness
      test('handle direct StrandsFor API usage', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let accumulator = myp5.float(0.0);

              const loopResult = myp5.strandsFor(
                () => 0,
                loopVar => loopVar < 4,
                loopVar => loopVar + 1,
                (loopVar, vars) => {
                  let newValue = vars.accumulator.copy();
                  newValue = newValue + 0.125;
                  return { accumulator: newValue };
                },
                { accumulator: accumulator.copy() }
              );

              accumulator = loopResult.accumulator;
              inputs.color = [accumulator, accumulator, accumulator, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // Should loop 4 times: 4 * 0.125 = 0.5
        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 127, 5); // 0.5 * 255 ≈ 127
        assert.approximately(pixelColor[1], 127, 5);
        assert.approximately(pixelColor[2], 127, 5);
      });

      test('handle for loop with break statement', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let color = 0;
              let maxIterations = 5;

              for (let i = 0; i < 100; i++) {
                if (i >= maxIterations) {
                  break;
                }
                color = color + 0.1;
              }

              inputs.color = [color, color, color, 1.0];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // Should break after 5 iterations: 5 * 0.1 = 0.5
        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 127, 5); // 0.5 * 255 ≈ 127
      });

      test('keep a value updated before break in a for loop', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let c = 0;
              for (let i = 0; i < 4; i++) {
                c += 0.25;
                if (i >= 1) break;
              }
              inputs.color = [c, 0, 0, 1];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 127, 5);
      });

      test('keep a value assigned in the branch that breaks', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let c = 0;
              for (let i = 0; i < 4; i++) {
                if (i >= 1) {
                  c = 0.5;
                  break;
                }
              }
              inputs.color = [c, 0, 0, 1];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 127, 5);
      });

      test('keep an outer value updated in the branch where an inner loop breaks', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getPixelInputs(inputs => {
              let c = 0;
              let d = 0;
              for (let j = 0; j < 2; j++) {
                for (let i = 0; i < 4; i++) {
                  c += 0.125;
                  if (i >= 1) {
                    d += 0.375;
                    break;
                  }
                }
              }
              inputs.color = [c, d, 0, 1];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 127, 5);
        assert.approximately(pixelColor[1], 191, 5);
      });

      // Each iteration reads the values it started with.
      suite('values carried between iterations', () => {
        const renderRG = async callback => {
          await myp5.createCanvas(50, 50, myp5.WEBGPU);
          // Without a WebGPU adapter p5 falls back to WebGL.
          assert.instanceOf(myp5._renderer, p5.RendererWebGPU);
          const testShader = myp5.baseMaterialShader().modify(callback, { myp5 });
          myp5.noStroke();
          myp5.shader(testShader);
          myp5.plane(myp5.width, myp5.height);
          return [...(await myp5.get(25, 25))].slice(0, 2);
        };
        const assertRG = (actual, expected) => {
          assert.approximately(actual[0], expected[0], 5);
          assert.approximately(actual[1], expected[1], 5);
        };

        test('swap two values', async () => {
          const rg = await renderRG(() => {
            myp5.getPixelInputs(inputs => {
              let a = 0.25;
              let b = 0.75;
              for (let i = 0; i < 1; i++) {
                const t = a;
                a = b;
                b = t;
              }
              inputs.color = [a, b, 0, 1];
              return inputs;
            });
          });
          // a = 0.75, b = 0.25
          assertRG(rg, [191, 64]);
        });

        test('compute a recurrence from the previous values', async () => {
          const rg = await renderRG(() => {
            myp5.getPixelInputs(inputs => {
              let a = 0;
              let b = 0.0625;
              for (let i = 0; i < 5; i++) {
                const t = a + b;
                a = b;
                b = t;
              }
              inputs.color = [a, b, 0, 1];
              return inputs;
            });
          });
          // Fibonacci in sixteenths: a = 5/16, b = 8/16
          assertRG(rg, [80, 128]);
        });

        test('give the same result whichever order the values are assigned in', async () => {
          const aFirst = await renderRG(() => {
            myp5.getPixelInputs(inputs => {
              let a = 0.2;
              let b = 0.6;
              for (let i = 0; i < 2; i++) {
                const nextA = b * 0.5;
                const nextB = a + 0.25;
                a = nextA;
                b = nextB;
              }
              inputs.color = [a, b, 0, 1];
              return inputs;
            });
          });
          const bFirst = await renderRG(() => {
            myp5.getPixelInputs(inputs => {
              let a = 0.2;
              let b = 0.6;
              for (let i = 0; i < 2; i++) {
                const nextB = a + 0.25;
                const nextA = b * 0.5;
                b = nextB;
                a = nextA;
              }
              inputs.color = [a, b, 0, 1];
              return inputs;
            });
          });
          // (0.2, 0.6) -> (0.3, 0.45) -> (0.225, 0.55)
          assertRG(aFirst, [57, 140]);
          assertRG(bFirst, [57, 140]);
        });

        test('keep swapped values when breaking after the swap', async () => {
          const rg = await renderRG(() => {
            myp5.getPixelInputs(inputs => {
              let a = 0.2;
              let b = 0.6;
              for (let i = 0; i < 10; i++) {
                const t = a;
                a = b;
                b = t;
                if (i >= 2) break;
              }
              inputs.color = [a, b, 0, 1];
              return inputs;
            });
          });
          // Three swaps: a = 0.6, b = 0.2
          assertRG(rg, [153, 51]);
        });

        test('read outer values from the start of the outer iteration around an inner loop', async () => {
          const rg = await renderRG(() => {
            myp5.getPixelInputs(inputs => {
              let a = 0.1;
              let b = 0.3;
              for (let i = 0; i < 2; i++) {
                for (let j = 0; j < 3; j++) {
                  const t = a;
                  a = b;
                  b = t + 0.05;
                }
                const u = a;
                a = b + 0.1;
                b = u;
              }
              inputs.color = [a, b, 0, 1];
              return inputs;
            });
          });
          // i = 0: inner gives (0.35, 0.2), then (0.3, 0.35)
          // i = 1: inner gives (0.4, 0.4), then (0.5, 0.4)
          assertRG(rg, [128, 102]);
        });

        test('take the type of a variable that is first assigned in the loop', async () => {
          const rg = await renderRG(() => {
            myp5.getPixelInputs(inputs => {
              let a = 0.1;
              let last;
              for (let i = 0; i < 3; i++) {
                last = a;
                a = a + 0.1;
              }
              const doubled = last * 2;
              inputs.color = [doubled, a, 0, 1];
              return inputs;
            });
          });
          // last = 0.3, a = 0.4
          assertRG(rg, [153, 102]);
        });
      });
    });

    suite('passing data between shaders', () => {
      test('handle passing a value from a vertex hook to a fragment hook', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        myp5.pixelDensity(1);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            let worldPos = myp5.varyingVec3();
            myp5.getWorldInputs(inputs => {
              worldPos = inputs.position.xyz;
              return inputs;
            });
            myp5.getFinalColor(c => {
              return [myp5.abs(worldPos / 25), 1];
            });
          },
          { myp5 }
        );

        myp5.background(0, 0, 255); // Make the background blue to tell it apart
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // The middle should have position 0,0 which translates to black
        await myp5.loadPixels();
        const midColor = myp5.pixels.slice(
          (25 * myp5.width + 25) * 4,
          (25 * myp5.width + 25) * 4 + 4
        );
        assert.approximately(midColor[0], 0, 5);
        assert.approximately(midColor[1], 0, 5);
        assert.approximately(midColor[2], 0, 5);

        // The corner should have position 1,1 which translates to yellow
        const cornerColor = myp5.pixels.slice(
          (0 * myp5.width + 0) * 4,
          (0 * myp5.width + 0) * 4 + 4
        );
        assert.approximately(cornerColor[0], 255, 5);
        assert.approximately(cornerColor[1], 255, 5);
        assert.approximately(cornerColor[2], 0, 5);
      });

      test('handle passing a value from a vertex hook to a fragment hook with swizzle assignment', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        myp5.pixelDensity(1);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            let worldPos = myp5.varyingVec3();
            myp5.getWorldInputs(inputs => {
              worldPos.xyz = inputs.position.xyz;
              return inputs;
            });
            myp5.getFinalColor(c => {
              return [myp5.abs(worldPos / 25), 1];
            });
          },
          { myp5 }
        );

        myp5.background(0, 0, 255); // Make the background blue to tell it apart
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        await myp5.loadPixels();
        // The middle should have position 0,0 which translates to black
        const midColor = await myp5.pixels.slice(
          (25 * myp5.width + 25) * 4,
          (25 * myp5.width + 25) * 4 + 4
        );
        assert.approximately(midColor[0], 0, 5);
        assert.approximately(midColor[1], 0, 5);
        assert.approximately(midColor[2], 0, 5);

        // The corner should have position 1,1 which translates to yellow
        const cornerColor = await myp5.pixels.slice(
          (0 * myp5.width + 0) * 4,
          (0 * myp5.width + 0) * 4 + 4
        );
        assert.approximately(cornerColor[0], 255, 5);
        assert.approximately(cornerColor[1], 255, 5);
        assert.approximately(cornerColor[2], 0, 5);
      });

      test('handles inferred varying names containing two underscores', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        myp5.pixelDensity(1);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            // using implicit varying name with two underscores, which should be remapped
            let __worldPos = myp5.varyingVec3();
            myp5.getWorldInputs(inputs => {
              __worldPos = inputs.position.xyz;
              return inputs;
            });
            myp5.getFinalColor(() => {
              return [myp5.abs(__worldPos / 25), 1];
            });
          },
          { myp5 }
        );

        myp5.background(0, 0, 255);
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const midColor = await myp5.get(25, 25);
        assert.approximately(midColor[0], 0, 5); // Red channel should be ~0
        assert.approximately(midColor[1], 0, 5); // Green channel should be ~0
        assert.approximately(midColor[2], 0, 5); // Blue channel should be ~0

        const cornerColor = await myp5.get(0, 0);
        assert.approximately(cornerColor[0], 255, 5); // Red channel should be ~255
        assert.approximately(cornerColor[1], 255, 5); // Green channel should be ~255
        assert.approximately(cornerColor[2], 0, 5); // Blue channel should be ~0
      });

      test('handles explicit varying names containing two underscores', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        myp5.pixelDensity(1);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            // using explicit varying name with two underscores, which should be remapped
            let worldPos = myp5.varyingVec3('__worldPos');
            myp5.getWorldInputs(inputs => {
              worldPos = inputs.position.xyz;
              return inputs;
            });
            myp5.getFinalColor(() => {
              return [myp5.abs(worldPos / 25), 1];
            });
          },
          { myp5 }
        );

        myp5.background(0, 0, 255);
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const midColor = await myp5.get(25, 25);
        assert.approximately(midColor[0], 0, 5); // Red channel should be ~0
        assert.approximately(midColor[1], 0, 5); // Green channel should be ~0
        assert.approximately(midColor[2], 0, 5); // Blue channel should be ~0

        const cornerColor = await myp5.get(0, 0);
        assert.approximately(cornerColor[0], 255, 5); // Red channel should be ~255
        assert.approximately(cornerColor[1], 255, 5); // Green channel should be ~255
        assert.approximately(cornerColor[2], 0, 5); // Blue channel should be ~0
      });

      test('handle passing a value from a vertex hook to a fragment hook as part of hook output', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        myp5.pixelDensity(1);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            let worldPos = myp5.varyingVec3();
            myp5.getWorldInputs(inputs => {
              worldPos = inputs.position.xyz;
              inputs.position.xyz = worldPos + [25, 25, 0];
              return inputs;
            });
            myp5.getFinalColor(c => {
              return [myp5.abs(worldPos / 25), 1];
            });
          },
          { myp5 }
        );

        myp5.background(0, 0, 255); // Make the background blue to tell it apart
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        await myp5.loadPixels();
        // The middle (shifted +25,25) should have position 0,0 which translates to black
        const midColor = myp5.pixels.slice(
          (49 * myp5.width + 49) * 4,
          (49 * myp5.width + 49) * 4 + 4
        );
        assert.approximately(midColor[0], 0, 5);
        assert.approximately(midColor[1], 0, 5);
        assert.approximately(midColor[2], 0, 5);

        // The corner (shifted +25,25) should have position 1,1 which translates to yellow
        const cornerColor = myp5.pixels.slice(
          (25 * myp5.width + 25) * 4,
          (25 * myp5.width + 25) * 4 + 4
        );
        assert.approximately(cornerColor[0], 255, 5);
        assert.approximately(cornerColor[1], 255, 5);
        assert.approximately(cornerColor[2], 0, 5);
      });

      test('handle passing a value between fragment hooks only', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        myp5.pixelDensity(1);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            let processedNormal = myp5.sharedVec3();
            myp5.getPixelInputs(inputs => {
              processedNormal = myp5.normalize(inputs.normal);
              return inputs;
            });
            myp5.getFinalColor(c => {
              // Use the processed normal to create a color - should be [0, 0, 1] for plane facing camera
              return [myp5.abs(processedNormal), 1];
            });
          },
          { myp5 }
        );

        myp5.background(255, 0, 0); // Red background to distinguish from result
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // Normal of plane facing camera should be [0, 0, 1], so color should be [0, 0, 255]
        const centerColor = await myp5.get(25, 25);
        assert.approximately(centerColor[0], 0, 5); // Red component
        assert.approximately(centerColor[1], 0, 5); // Green component
        assert.approximately(centerColor[2], 255, 5); // Blue component
      });

      test('handle passing a value between fragment hooks only while having a vertex hook', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        myp5.pixelDensity(1);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            let processedNormal = myp5.sharedVec3();
            myp5.objectInputs.begin();
            myp5.objectInputs.position += [0, 0, 0];
            myp5.objectInputs.end();

            myp5.pixelInputs.begin();
            processedNormal = myp5.normalize(myp5.pixelInputs.normal);
            myp5.pixelInputs.end();

            myp5.finalColor.begin();
            // Use the processed normal to create a color - should be [0, 0, 1] for plane facing camera
            myp5.finalColor.set([myp5.abs(processedNormal), 1]);
            myp5.finalColor.end();
          },
          { myp5 }
        );

        myp5.background(255, 0, 0); // Red background to distinguish from result
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        // Normal of plane facing camera should be [0, 0, 1], so color should be [0, 0, 255]
        const centerColor = await myp5.get(25, 25);
        assert.approximately(centerColor[0], 0, 5); // Red component
        assert.approximately(centerColor[1], 0, 5); // Green component
        assert.approximately(centerColor[2], 255, 5); // Blue component
      });

      test('handles inferred shared names containing two underscores', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        myp5.pixelDensity(1);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            let __processedNormal = myp5.sharedVec3();
            myp5.getPixelInputs(inputs => {
              __processedNormal = myp5.normalize(inputs.normal);
              return inputs;
            });
            myp5.getFinalColor(() => {
              return [myp5.abs(__processedNormal), 1];
            });
          },
          { myp5 }
        );

        myp5.background(255, 0, 0);
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const centerColor = await myp5.get(25, 25);
        assert.approximately(centerColor[0], 0, 5);
        assert.approximately(centerColor[1], 0, 5);
        assert.approximately(centerColor[2], 255, 5);
      });

      test('handles explicit shared names containing two underscores', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        myp5.pixelDensity(1);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            let processedNormal = myp5.sharedVec3('__processedNormal');
            myp5.getPixelInputs(inputs => {
              processedNormal = myp5.normalize(inputs.normal);
              return inputs;
            });
            myp5.getFinalColor(() => {
              return [myp5.abs(processedNormal), 1];
            });
          },
          { myp5 }
        );

        myp5.background(255, 0, 0);
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        const centerColor = await myp5.get(25, 25);
        assert.approximately(centerColor[0], 0, 5);
        assert.approximately(centerColor[1], 0, 5);
        assert.approximately(centerColor[2], 255, 5);
      });

      test('handle passing a value from a vertex hook to a fragment hook using shared*', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        myp5.pixelDensity(1);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            let worldPos = myp5.sharedVec3();
            myp5.getWorldInputs(inputs => {
              worldPos = inputs.position.xyz;
              return inputs;
            });
            myp5.getFinalColor(c => {
              return [myp5.abs(worldPos / 25), 1];
            });
          },
          { myp5 }
        );

        myp5.background(0, 0, 255); // Make the background blue to tell it apart
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);

        await myp5.loadPixels();
        // The middle should have position 0,0 which translates to black
        const midColor = myp5.pixels.slice(
          (25 * myp5.width + 25) * 4,
          (25 * myp5.width + 25) * 4 + 4
        );
        assert.approximately(midColor[0], 0, 5);
        assert.approximately(midColor[1], 0, 5);
        assert.approximately(midColor[2], 0, 5);

        // The corner should have position 1,1 which translates to yellow
        const cornerColor = myp5.pixels.slice(
          (0 * myp5.width + 0) * 4,
          (0 * myp5.width + 0) * 4 + 4
        );
        assert.approximately(cornerColor[0], 255, 5);
        assert.approximately(cornerColor[1], 255, 5);
        assert.approximately(cornerColor[2], 0, 5);
      });
    });

    suite('reading and writing shared variables (#9412)', () => {
      const renderRGB = async callback => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        assert.instanceOf(myp5._renderer, p5.RendererWebGPU);
        const testShader = myp5.baseMaterialShader().modify(callback, { myp5 });
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        return [...(await myp5.get(25, 25))].slice(0, 3);
      };
      const assertRGB = (actual, expected, message) => {
        assert.approximately(actual[0], expected[0], 5, message);
        assert.approximately(actual[1], expected[1], 5, message);
        assert.approximately(actual[2], expected[2], 5, message);
      };

      suite('scalars', () => {
        test('keep values read before =, += and ++', async () => {
          const rgb = await renderRGB(() => {
            let v = myp5.sharedFloat();
            myp5.getPixelInputs(inputs => {
              v = 0.25;
              const a = v;
              v = 0.5;
              const b = v;
              v += 0.25;
              v++;
              inputs.color = [a, b, v - 1, 1];
              return inputs;
            });
          });
          assertRGB(rgb, [64, 128, 191]);
        });
      });

      suite('vectors', () => {
        test('share component writes with aliases', async () => {
          const rgb = await renderRGB(() => {
            let v = myp5.sharedVec3();
            myp5.getPixelInputs(inputs => {
              v = [0.25, 0.5, 0.75];
              const old = v;
              const alias = old;
              v.x = 0.9;
              inputs.color = [old.x, alias.x, old.z, 1];
              return inputs;
            });
          });
          assertRGB(rgb, [230, 230, 191]);
        });

        test('copy on component writes inside for', async () => {
          const rgb = await renderRGB(() => {
            let v = myp5.sharedVec3();
            myp5.getPixelInputs(inputs => {
              v = [0.25, 0.5, 0.75];
              const old = v;
              for (let i = 0; i < 2; i++) {
                v.x += 0.25;
              }
              inputs.color = [old.x, v.x, 0, 1];
              return inputs;
            });
          });
          assertRGB(rgb, [64, 191, 0]);
        });

        test('copy on component writes through an alias made inside an if', async () => {
          const rgb = await renderRGB(() => {
            let v = myp5.sharedVec3();
            let w = myp5.sharedVec3();
            const one = myp5.uniformFloat(() => 1);
            myp5.getPixelInputs(inputs => {
              v = [0.25, 0.5, 0.75];
              w = [0.25, 0.5, 0.75];
              const oldV = v;
              const oldW = w;
              if (one > 0.5) {
                const a = v;
                a.x = 0.9;
              }
              if (one < 0.5) {
                const b = w;
                b.x = 0.9;
              }
              inputs.color = [v.x, oldV.x, w.x + oldW.x, 1];
              return inputs;
            });
          });
          assertRGB(rgb, [230, 64, 128]);
        });

        test('keep aliases through a for that only reads', async () => {
          const rgb = await renderRGB(() => {
            let v = myp5.sharedVec3();
            let w = myp5.sharedVec3();
            myp5.getPixelInputs(inputs => {
              v = [0.25, 0.5, 0.75];
              w = [0.25, 0.5, 0.75];
              const oldV = v;
              const oldW = w;
              let r = 0;
              for (let i = 0; i < 2; i++) {
                r = (v.y + w.y) * 0.5;
              }
              v.x = 0.9;
              oldW.x = 0.9;
              inputs.color = [oldV.x, w.x, r, 1];
              return inputs;
            });
          });
          assertRGB(rgb, [230, 230, 128]);
        });
      });

      suite('swizzle assignment', () => {
        test('writes stpq components', async () => {
          const rgb = await renderRGB(() => {
            let v = myp5.sharedVec3();
            myp5.getPixelInputs(inputs => {
              v = [0.25, 0.5, 0.75];
              v.st = [0.9, 0.1];
              inputs.color = [v, 1];
              return inputs;
            });
          });
          assertRGB(rgb, [230, 26, 191]);
        });

        test('writes a component of an int vector', async () => {
          const rgb = await renderRGB(() => {
            let v = myp5.sharedIVec3();
            myp5.getPixelInputs(inputs => {
              v = myp5.ivec3(1, 2, 3);
              v.x = 5;
              inputs.color = [
                myp5.float(v.x) * 0.1,
                myp5.float(v.y) * 0.1,
                myp5.float(v.z) * 0.1,
                1
              ];
              return inputs;
            });
          });
          assertRGB(rgb, [128, 51, 77]);
        });

        test('rejects mixed component sets', async () => {
          await myp5.createCanvas(50, 50, myp5.WEBGPU);
          assert.instanceOf(myp5._renderer, p5.RendererWebGPU);
          const callback = () => {
            let v = myp5.sharedVec3();
            myp5.getPixelInputs(inputs => {
              v.xg = [0.5, 0.5];
              return inputs;
            });
          };
          assert.throws(
            () => myp5.baseMaterialShader().modify(callback, { myp5 }),
            "Can't assign to `v.xg`"
          );
        });
      });

      suite('between hooks', () => {
        test('keep a vertex value saved before a reassignment', async () => {
          const rgb = await renderRGB(() => {
            let saved = myp5.varyingVec3();
            let current = myp5.varyingVec3();
            myp5.getWorldInputs(inputs => {
              current = [0.25, 0.5, 0.75];
              const old = current;
              current = [0.9, 0.9, 0.9];
              saved = old;
              return inputs;
            });
            myp5.getFinalColor(color => [saved.x, saved.y, current.z, 1]);
          });
          assertRGB(rgb, [64, 128, 230]);
        });

        test('unused reads do not create varyings', async () => {
          await myp5.createCanvas(50, 50, myp5.WEBGPU);
          assert.instanceOf(myp5._renderer, p5.RendererWebGPU);
          const testShader = myp5.baseMaterialShader().modify(
            () => {
              let count = myp5.sharedInt();
              myp5.getWorldInputs(inputs => {
                count = 1;
                return inputs;
              });
              myp5.getFinalColor(color => {
                /* oxlint-disable-next-line no-unused-vars */
                const unused = count;
                return [0.25, 0.5, 0.75, 1];
              });
            },
            { myp5 }
          );
          assert.deepEqual(testShader.hooks.varyingVariables, []);
          myp5.noStroke();
          myp5.shader(testShader);
          myp5.plane(myp5.width, myp5.height);
          assertRGB([...(await myp5.get(25, 25))], [64, 128, 191]);
        });
      });
    });

    suite.todo('filter shader hooks', () => {
      test('handle getColor hook with non-struct return type', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);

        const testShader = myp5.baseFilterShader().modify(
          () => {
            myp5.getColor((inputs, canvasContent) => {
              // Simple test - just return a constant color
              return [1.0, 0.5, 0.0, 1.0]; // Orange color
            });
          },
          { myp5 }
        );

        // Create a simple scene to filter
        myp5.background(0, 0, 255); // Blue background

        // Apply the filter
        myp5.filter(testShader);

        // Check that the filter was applied (should be orange)
        const pixelColor = await myp5.get(25, 25);
        assert.approximately(pixelColor[0], 255, 5); // Red channel should be 255
        assert.approximately(pixelColor[1], 127, 5); // Green channel should be ~127
        assert.approximately(pixelColor[2], 0, 5); // Blue channel should be 0
      });

      test('simple vector multiplication in filter shader', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);

        // Compiling the shader without throwing is what this test checks.
        myp5.baseFilterShader().modify(
          () => {
            myp5.getColor((inputs, canvasContent) => {
              // Test simple scalar * vector operation
              const scalar = 0.5;
              const vector = [1, 2];
              const result = scalar * vector;
              return [result.x, result.y, 0, 1];
            });
          },
          { myp5 }
        );
      });

      test('handle complex filter shader with for loop and vector operations', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);

        const testShader = myp5.baseFilterShader().modify(
          () => {
            const r = myp5.uniformFloat(() => 3); // Small value for testing
            myp5.getColor((inputs, canvasContent) => {
              let sum = [0, 0, 0, 0];
              let samples = 1;

              for (let i = 0; i < r; i++) {
                samples++;
                sum += myp5.texture(
                  canvasContent,
                  inputs.texCoord +
                    (i / r) *
                      [
                        myp5.sin((4 * myp5.PI * i) / r),
                        myp5.cos((4 * myp5.PI * i) / r)
                      ]
                );
              }

              return sum / samples;
            });
          },
          { myp5 }
        );

        // Create a simple scene to filter
        myp5.background(255, 0, 0); // Red background

        // Apply the filter
        myp5.filter(testShader);

        // The result should be some variation of the red background
        const pixelColor = await myp5.get(25, 25);
        // Just verify it ran without crashing - exact color will depend on sampling
        assert.isNumber(pixelColor[0]);
        assert.isNumber(pixelColor[1]);
        assert.isNumber(pixelColor[2]);
      });
    });

    suite('noise()', () => {
      test('noiseDetail state does not leak across modify calls', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);

        const firstShader = myp5.baseFilterShader().modify(
          () => {
            myp5.noiseDetail(7, 0.2);
            myp5.getColor(() => {
              return [myp5.noise(10), 0, 0, 1];
            });
          },
          { myp5 }
        );

        const secondShader = myp5.baseFilterShader().modify(
          () => {
            myp5.getColor(() => {
              return [myp5.noise(10), 0, 0, 1];
            });
          },
          { myp5 }
        );

        const explicitDefaultShader = myp5.baseFilterShader().modify(
          () => {
            myp5.noiseDetail(4, 0.5);
            myp5.getColor(() => {
              return [myp5.noise(10), 0, 0, 1];
            });
          },
          { myp5 }
        );

        const firstHook = firstShader.hooks.fragment['vec4<f32> getColor'];
        const secondHook = secondShader.hooks.fragment['vec4<f32> getColor'];
        const defaultHook =
          explicitDefaultShader.hooks.fragment['vec4<f32> getColor'];

        assert.notStrictEqual(firstHook, secondHook);
        assert.strictEqual(secondHook, defaultHook);
      });

      for (let i = 1; i <= 3; i++) {
        test(`works with ${i}D vectors`, async () => {
          await expect(
            (async () => {
              await myp5.createCanvas(50, 50, myp5.WEBGPU);
              const input = new Array(i).fill(10);
              const testShader = myp5.baseFilterShader().modify(
                () => {
                  myp5.getColor(() => {
                    return [myp5.noise(input), 0, 0, 1];
                  });
                },
                { myp5, input }
              );
              myp5.shader(testShader);
              myp5.plane(10, 10);
            })()
          ).resolves.not.toThrowError();
        });

        test(`works with ${i}D positional arguments`, async () => {
          await expect(
            (async () => {
              await myp5.createCanvas(50, 50, myp5.WEBGPU);
              const input = new Array(i).fill(10);
              const testShader = myp5.baseFilterShader().modify(
                () => {
                  myp5.getColor(() => {
                    return [myp5.noise(...input), 0, 0, 1];
                  });
                },
                { myp5, input }
              );
              myp5.shader(testShader);
              myp5.plane(10, 10);
            })()
          ).resolves.not.toThrowError();
        });
      }

      for (const i of [0, 4]) {
        test(`Does not work in ${i}D`, async () => {
          await expect(
            (async () => {
              await myp5.createCanvas(50, 50, myp5.WEBGPU);
              const input = new Array(i).fill(10);
              const testShader = myp5.baseFilterShader().modify(
                () => {
                  myp5.getColor(() => {
                    return [myp5.noise(input), 0, 0, 1];
                  });
                },
                { myp5, input }
              );
              myp5.shader(testShader);
              myp5.plane(10, 10);
            })()
          ).rejects.toThrowError();
        });

        test(`Does not work in ${i}D with positional arguments`, async () => {
          await expect(
            (async () => {
              await myp5.createCanvas(50, 50, myp5.WEBGPU);
              const input = new Array(i).fill(10);
              const testShader = myp5.baseFilterShader().modify(
                () => {
                  myp5.getColor(() => {
                    return [myp5.noise(...input), 0, 0, 1];
                  });
                },
                { myp5, input }
              );
              myp5.shader(testShader);
              myp5.plane(10, 10);
            })()
          ).rejects.toThrowError();
        });
      }
    });

    test('randomSeed state does not leak across modify calls', async () => {
      await myp5.createCanvas(50, 50, myp5.WEBGPU);

      const firstShader = myp5.baseFilterShader().modify(
        () => {
          myp5.randomSeed(12);
          myp5.getColor(() => [myp5.random(), 0, 0, 1]);
        },
        { myp5 }
      );

      const secondShader = myp5.baseFilterShader().modify(
        () => {
          myp5.getColor(() => [myp5.random(), 0, 0, 1]);
        },
        { myp5 }
      );

      assert.strictEqual(
        firstShader.hooks.uniforms['_p5_randomSeed: f32'](),
        12
      );
      assert.notStrictEqual(
        secondShader.hooks.uniforms['_p5_randomSeed: f32'](),
        12
      );
    });

    test('instanceID varying does not leak across modify calls', async () => {
      await myp5.createCanvas(50, 50, myp5.WEBGPU);

      const firstShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getFinalColor(() => {
            const id = myp5.instanceID();
            return [id / 10, 0, 0, 1];
          });
        },
        { myp5 }
      );

      const secondShader = myp5.baseMaterialShader().modify(
        () => {
          myp5.getFinalColor(() => [1, 0, 0, 1]);
        },
        { myp5 }
      );

      assert.isDefined(firstShader.hooks.instanceIDVarying);
      assert.isNull(secondShader.hooks.instanceIDVarying);
    });

    suite('compute shaders', () => {
      test('handle early return in void compute hook', async () => {
        await myp5.createCanvas(5, 5, myp5.WEBGPU);

        // This test verifies that buildComputeShader and p5.compute
        // correctly handle void hooks with early returns without crashing
        // the strands compiler or hitting type errors.
        expect(() => {
          const computeShader = myp5.buildComputeShader(
            () => {
              const id = myp5.index.x;
              if (id > 10) {
                return; // Early return in void hook
              }
            },
            { myp5 }
          );

          myp5.compute(computeShader, 1);
        }).not.toThrow();
      });

      test('early return in void compute hook stops execution', async () => {
        await myp5.createCanvas(5, 5, myp5.WEBGPU);
        const data = myp5.createStorage([0]);

        const computeShader = myp5.buildComputeShader(
          () => {
            const buf = myp5.uniformStorage();
            const id = myp5.index.x;
            if (id === 0) {
              buf[0] = 1.0;
              return;
              // The statement after the early return is the subject of this
              // test: p5.strands must not emit it.
              /* oxlint-disable-next-line no-unreachable */
              buf[0] = 2.0; // Should not execute
            }
          },
          { myp5 }
        );

        computeShader.setUniform('buf', data);

        expect(() => {
          myp5.compute(computeShader, 1);
        }).not.toThrow();
      });

      test('handles inferred storage uniform names containing two underscores', async () => {
        await myp5.createCanvas(5, 5, myp5.WEBGPU);
        const input = new Float32Array([1, 2, 3, 4]);
        const buf = myp5.createStorage(input);

        const computeShader = myp5.buildComputeShader(
          () => {
            // using implicit uniform storage name with two underscores, which should be remapped
            const __data = myp5.uniformStorage();
            const idx = myp5.index.x;
            __data[idx] = __data[idx] * 2;
          },
          { myp5 }
        );

        // setting the uniform using the original name
        computeShader.setUniform('__data', buf);
        myp5.compute(computeShader, 4);

        const result = await buf.read();
        for (let i = 0; i < input.length; i++) {
          expect(result[i]).to.be.closeTo(input[i] * 2, 0.001);
        }
      });

      test('handles explicit storage uniform names containing two underscores', async () => {
        await myp5.createCanvas(5, 5, myp5.WEBGPU);
        const input = new Float32Array([1, 2, 3, 4]);
        const buf = myp5.createStorage(input);

        const computeShader = myp5.buildComputeShader(
          () => {
            // using explicit uniform storage name with two underscores, which should be remapped
            const data = myp5.uniformStorage('__data');
            const idx = myp5.index.x;
            data[idx] = data[idx] * 2;
          },
          { myp5 }
        );

        // setting the uniform using the original name
        computeShader.setUniform('__data', buf);
        myp5.compute(computeShader, 4);

        const result = await buf.read();
        for (let i = 0; i < input.length; i++) {
          expect(result[i]).to.be.closeTo(input[i] * 2, 0.001);
        }
      });
    });

    suite('array indexing on non-storage vectors (#8756)', () => {
      test('indexing into array returned from helper function does not throw', async () => {
        await myp5.createCanvas(5, 5, myp5.WEBGPU);
        const storage = myp5.createStorage(new Float32Array(4));

        const computeShader = myp5.buildComputeShader(
          () => {
            const data = myp5.uniformStorage();
            function getArray() {
              return [1, 2];
            }
            const arr = getArray();
            data[myp5.index.x] = arr[0] + arr[1] + myp5.index.x;
          },
          { myp5 }
        );

        computeShader.setUniform('data', storage);

        expect(() => {
          myp5.compute(computeShader, 4);
        }).not.toThrow();
      });

      test('inline literal indexing [1, 2][0] works end-to-end', async () => {
        await myp5.createCanvas(5, 5, myp5.WEBGPU);
        const storage = myp5.createStorage(new Float32Array(4));

        const computeShader = myp5.buildComputeShader(
          () => {
            const data = myp5.uniformStorage();
            data[myp5.index.x] = [1, 2][0];
          },
          { myp5 }
        );

        computeShader.setUniform('data', storage);

        expect(() => {
          myp5.compute(computeShader, 4);
        }).not.toThrow();
      });

      test('array literal with 1 element throws descriptive error', async () => {
        await myp5.createCanvas(5, 5, myp5.WEBGPU);

        expect(() => {
          myp5.buildComputeShader(
            () => {
              const data = myp5.uniformStorage();
              const arr = [1];
              data[myp5.index.x] = arr[0];
            },
            { myp5 }
          );
        }).toThrow('and must have 2-4 elements (got 1)');
      });

      test('array literal with 5 elements throws descriptive error', async () => {
        await myp5.createCanvas(5, 5, myp5.WEBGPU);

        expect(() => {
          myp5.buildComputeShader(
            () => {
              const data = myp5.uniformStorage();
              const arr = [1, 2, 3, 4, 5];
              data[myp5.index.x] = arr[0];
            },
            { myp5 }
          );
        }).toThrow('and must have 2-4 elements (got 5)');
      });

      test('valid array lengths 2, 3, 4 do not throw', async () => {
        await myp5.createCanvas(5, 5, myp5.WEBGPU);
        const storage = myp5.createStorage(new Float32Array(4));

        expect(() => {
          const s2 = myp5.buildComputeShader(
            () => {
              const data = myp5.uniformStorage();
              const arr = [1, 2];
              data[myp5.index.x] = arr[0];
            },
            { myp5 }
          );
          s2.setUniform('data', storage);
          myp5.compute(s2, 4);

          const s3 = myp5.buildComputeShader(
            () => {
              const data = myp5.uniformStorage();
              const arr = [1, 2, 3];
              data[myp5.index.x] = arr[0];
            },
            { myp5 }
          );
          s3.setUniform('data', storage);
          myp5.compute(s3, 4);

          const s4 = myp5.buildComputeShader(
            () => {
              const data = myp5.uniformStorage();
              const arr = [1, 2, 3, 4];
              data[myp5.index.x] = arr[0];
            },
            { myp5 }
          );
          s4.setUniform('data', storage);
          myp5.compute(s4, 4);
        }).not.toThrow();
      });

      test('allows scalar broadcast when assigning a scalar to a sharedVec3 (bridge)', async () => {
        await myp5.createCanvas(5, 5, myp5.WEBGPU);

        expect(() => {
          myp5.baseMaterialShader().modify(
            () => {
              // The shared variable is consumed by the p5.strands transpiler, not by JS.
              /* oxlint-disable-next-line no-unused-vars */
              let worldPosX = myp5.sharedVec3();
              myp5.getWorldInputs(inputs => {
                worldPosX = inputs.position.x; // scalar → vec3, valid broadcast
                return inputs;
              });
            },
            { myp5 }
          );
        }).not.toThrow();
      });

      test('reports a friendly error when assigning a vec2 to a sharedVec3 (bridge)', async () => {
        await myp5.createCanvas(5, 5, myp5.WEBGPU);

        expect(() => {
          myp5.baseMaterialShader().modify(
            () => {
              // The shared variable is consumed by the p5.strands transpiler, not by JS.
              /* oxlint-disable-next-line no-unused-vars */
              let myVec = myp5.sharedVec3();
              myp5.getWorldInputs(inputs => {
                myVec = inputs.position.xy; // vec2 → vec3 mismatch
                return inputs;
              });
            },
            { myp5 }
          );
        }).toThrow(/dimension mismatch/);
      });

      test('reports a friendly error on dimension mismatch via swizzle write (bridgeSwizzle)', async () => {
        await myp5.createCanvas(5, 5, myp5.WEBGPU);

        expect(() => {
          myp5.baseMaterialShader().modify(
            () => {
              let myVec = myp5.sharedVec3();
              myp5.getWorldInputs(inputs => {
                myVec.xy = inputs.position; // vec3 → 2-component swizzle mismatch
                return inputs;
              });
            },
            { myp5 }
          );
        }).toThrow(/dimension mismatch/);
      });

      test('does not error when shared variable assignment dimensions match', async () => {
        await myp5.createCanvas(5, 5, myp5.WEBGPU);

        expect(() => {
          myp5.baseMaterialShader().modify(
            () => {
              // The shared variable is consumed by the p5.strands transpiler, not by JS.
              /* oxlint-disable-next-line no-unused-vars */
              let myVec = myp5.sharedVec3();
              myp5.getWorldInputs(inputs => {
                myVec = inputs.position; // vec3 → vec3, OK
                return inputs;
              });
            },
            { myp5 }
          );
        }).not.toThrow();
      });
    });

    suite('exponentiation operator', () => {
      test('** gives the same result as pow()', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        myp5.pixelDensity(1);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getFinalColor(() => {
              let v = 0.5;
              return [v ** 2, 0, 0, 1];
            });
          },
          { myp5 }
        );
        myp5.background(0);
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        await myp5.loadPixels();
        const i = (25 * myp5.width + 25) * 4;
        assert.approximately(myp5.pixels[i], 64, 5); // 0.5 ** 2 = 0.25 -> ~64
      });

      test('**= works', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        myp5.pixelDensity(1);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.getFinalColor(() => {
              let v = 0.5;
              v **= 2;
              return [v, 0, 0, 1];
            });
          },
          { myp5 }
        );
        myp5.background(0);
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.plane(myp5.width, myp5.height);
        await myp5.loadPixels();
        const i = (25 * myp5.width + 25) * 4;
        assert.approximately(myp5.pixels[i], 64, 5);
      });

      test('unsupported operators throw a clear error', async () => {
        await myp5.createCanvas(5, 5, myp5.WEBGPU);
        expect(() => {
          myp5.baseMaterialShader().modify(
            () => {
              myp5.getFinalColor(() => {
                let v = 1;
                return [v & 1, 0, 0, 1];
              });
            },
            { myp5 }
          );
        }).toThrow(/unsupported operator/);
      });
    });

    suite('matrix uniforms (#8992)', () => {
      test('short aliases declare the same uniforms as the NxN names', async () => {
        await myp5.createCanvas(5, 5, myp5.WEBGPU);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            myp5.uniformMat2('uShort2');
            myp5.uniformMat3('uShort3');
            myp5.uniformMat4('uShort4');
            myp5.uniformMat3x3('uLong3');
          },
          { myp5 }
        );

        const src = testShader.vertSrc();
        assert.include(src, 'uShort2: mat2x2<f32>');
        assert.include(src, 'uShort3: mat3x3<f32>');
        assert.include(src, 'uShort4: mat4x4<f32>');
        assert.include(src, 'uLong3: mat3x3<f32>');
      });
    });

    suite('float literals (#8884)', () => {
      test('keep full precision instead of rounding to 4 decimals', async () => {
        await myp5.createCanvas(5, 5, myp5.WEBGPU);
        const testShader = myp5.baseFilterShader().modify(
          () => {
            myp5.getColor(() => {
              return [0.00001, 0.123456, 1, 1];
            });
          },
          { myp5 }
        );
        myp5.filter(testShader);

        const src = testShader.fragSrc();
        assert.include(src, '0.00001');
        assert.include(src, '0.123456');
        assert.notInclude(src, '0.1235');
      });
    });

    suite('vertex properties (#9462)', () => {
      const square = [
        [-25, -25], [25, -25], [25, 25],
        [-25, -25], [25, 25], [-25, 25]
      ];
      const pixelAt = (x, y) =>
        myp5.pixels.slice((y * myp5.width + x) * 4, (y * myp5.width + x) * 4 + 4);

      test('reads a vertexProperty() value in a fragment hook', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        myp5.pixelDensity(1);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            let glow = myp5.vertexPropertyFloat();
            myp5.getFinalColor(() => [glow, 0, 0, 1]);
          },
          { myp5 }
        );

        myp5.background(0, 0, 255);
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.beginShape(myp5.TRIANGLES);
        for (const [x, y] of square) {
          myp5.vertexProperty('glow', 1);
          myp5.vertex(x, y, 0);
        }
        myp5.endShape();

        await myp5.loadPixels();
        const midColor = pixelAt(25, 25);

        assert.approximately(midColor[0], 255, 5);
        assert.approximately(midColor[2], 0, 5);
      });

      test('keeps per-shape values when shapes are drawn one after another', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        myp5.pixelDensity(1);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            let glow = myp5.vertexPropertyFloat();
            myp5.getFinalColor(() => [glow, 0, 0, 1]);
          },
          { myp5 }
        );

        myp5.background(0, 0, 255);
        myp5.noStroke();
        myp5.shader(testShader);
        // Left half glows, right half doesn't
        for (const [offsetX, glow] of [[-12.5, 1], [12.5, 0]]) {
          myp5.beginShape(myp5.TRIANGLES);
          for (const [x, y] of square) {
            myp5.vertexProperty('glow', glow);
            myp5.vertex(offsetX + x / 2, y, 0);
          }
          myp5.endShape();
        }

        await myp5.loadPixels();
        assert.approximately(pixelAt(12, 25)[0], 255, 5);
        // Drawn with glow 0 gives black; the background would be blue
        assert.approximately(pixelAt(37, 25)[0], 0, 5);
        assert.approximately(pixelAt(37, 25)[2], 0, 5);
      });

      test('only adds a varying when a fragment hook reads the property', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);

        const vertexOnly = myp5.baseMaterialShader().modify(
          () => {
            let offset = myp5.vertexPropertyFloat();
            myp5.getWorldInputs(inputs => {
              inputs.position.x = inputs.position.x + offset;
              return inputs;
            });
          },
          { myp5 }
        );

        assert.isNull(vertexOnly.hooks.vertexProperties[0].varying);
        assert.include(vertexOnly.vertSrc(), 'offset: f32');
      });

      test('reads 0 for shapes that do not set the property', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        myp5.pixelDensity(1);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            let glow = myp5.vertexPropertyVec4();
            // Four numbers default to 0, 0, 0, 1, so show the last one as green
            myp5.getFinalColor(() => [glow.r, glow.a, glow.b, 1]);
          },
          { myp5 }
        );

        myp5.background(0, 0, 255);
        // A stroke uses its own vertex data, which must not end up in glow
        myp5.stroke(255, 0, 255);
        myp5.shader(testShader);
        const drawPlane = x => {
          myp5.push();
          myp5.translate(x, 0);
          myp5.plane(16, 50);
          myp5.pop();
        };
        // Without the property, both before and after a shape that has it
        drawPlane(-17);
        myp5.beginShape(myp5.TRIANGLES);
        for (const [x, y] of square) {
          myp5.vertexProperty('glow', [1, 1, 0, 0]);
          myp5.vertex(x * 0.32, y, 0);
        }
        myp5.endShape();
        drawPlane(17);

        await myp5.loadPixels();
        // Check to the left of each shape's center to avoid its stroke lines
        assert.deepEqual([...pixelAt(4, 25)], [0, 255, 0, 255]);
        assert.deepEqual([...pixelAt(21, 25)], [255, 0, 0, 255]);
        assert.deepEqual([...pixelAt(38, 25)], [0, 255, 0, 255]);
      });

      test('vertices keep the last value set in the same shape', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        myp5.pixelDensity(1);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            let glow = myp5.vertexPropertyFloat();
            myp5.getFinalColor(() => [glow, 0, 0, 1]);
          },
          { myp5 }
        );

        myp5.background(0, 0, 255);
        myp5.noStroke();
        myp5.shader(testShader);
        myp5.beginShape(myp5.TRIANGLES);
        // Only set once, before the first vertex
        myp5.vertexProperty('glow', 1);
        for (const [x, y] of square) {
          myp5.vertex(x, y, 0);
        }
        myp5.endShape();

        await myp5.loadPixels();
        assert.deepEqual([...pixelAt(25, 25)], [255, 0, 0, 255]);
      });

      test('shaders without vertex properties skip the size lookup', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        const renderer = myp5._renderer;
        const lookup = vi.spyOn(renderer, '_getVertexPropertySize');

        myp5.plane(10, 10);
        myp5.sphere(10);

        expect(lookup).not.toHaveBeenCalled();
      });

      test('reuses the same sizes array for the same sizes', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        const testShader = myp5.baseMaterialShader().modify(
          () => {
            let tintColor = myp5.vertexPropertyVec4();
            myp5.getFinalColor(() => tintColor);
          },
          { myp5 }
        );
        myp5.shader(testShader);
        myp5.plane(10, 10);

        const renderer = myp5._renderer;
        const withSize = size => ({
          userVertexProperties: { tintColor: { getDataSize: () => size } }
        });
        const three = renderer._getVertexPropertySizes(testShader, withSize(3));
        const four = renderer._getVertexPropertySizes(testShader, withSize(4));

        assert.deepEqual(three, [3]);
        assert.deepEqual(four, [4]);
        assert.strictEqual(
          renderer._getVertexPropertySizes(testShader, withSize(3)),
          three
        );
      });

      test('keeps working through a chained modify()', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        myp5.pixelDensity(1);

        const first = myp5.baseMaterialShader().modify(
          () => {
            let glow = myp5.vertexPropertyFloat();
            myp5.getFinalColor(() => [glow, 0, 0, 1]);
          },
          { myp5 }
        );
        const second = first.modify(
          () => {
            myp5.getWorldInputs(inputs => inputs);
          },
          { myp5 }
        );

        myp5.background(0, 0, 255);
        myp5.noStroke();
        myp5.shader(second);
        myp5.beginShape(myp5.TRIANGLES);
        for (const [x, y] of square) {
          myp5.vertexProperty('glow', 1);
          myp5.vertex(x, y, 0);
        }
        myp5.endShape();

        await myp5.loadPixels();
        const midColor = pixelAt(25, 25);
        assert.approximately(midColor[0], 255, 5);
        assert.approximately(midColor[2], 0, 5);
      });

      test('shapes can set a different number of values for the same property', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        myp5.pixelDensity(1);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            let tintColor = myp5.vertexPropertyVec4();
            myp5.getFinalColor(() => tintColor);
          },
          { myp5 }
        );

        myp5.background(0, 0, 255);
        myp5.noStroke();
        myp5.shader(testShader);
        for (const [offsetX, value] of [
          [-12.5, [0, 1, 0, 1]],
          [12.5, [1, 0, 0]]
        ]) {
          myp5.beginShape(myp5.TRIANGLES);
          for (const [x, y] of square) {
            myp5.vertexProperty('tintColor', value);
            myp5.vertex(offsetX + x / 2, y, 0);
          }
          myp5.endShape();
        }

        await myp5.loadPixels();
        assert.deepEqual([...pixelAt(12, 25)], [0, 255, 0, 255]);
        assert.deepEqual([...pixelAt(37, 25)], [255, 0, 0, 255]);
      });

      test('a property named color does not replace the fill color', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        myp5.pixelDensity(1);

        const testShader = myp5.baseMaterialShader().modify(
          () => {
            let color = myp5.vertexPropertyVec4();
            myp5.getFinalColor(c => [c.r, c.g, color.b, 1]);
          },
          { myp5 }
        );

        myp5.background(0);
        myp5.noStroke();
        myp5.fill(255, 128, 0);
        myp5.shader(testShader);
        myp5.beginShape(myp5.TRIANGLES);
        for (const [x, y] of square) {
          myp5.vertexProperty('color', [0, 0, 1, 1]);
          myp5.vertex(x, y, 0);
        }
        myp5.endShape();

        await myp5.loadPixels();
        // Red and green from fill(), blue from the property
        const midColor = pixelAt(25, 25);
        assert.approximately(midColor[0], 255, 5);
        assert.approximately(midColor[1], 128, 5);
        assert.approximately(midColor[2], 255, 5);
      });
    });

    suite('stroke shader tangent transforms', () => {
      test('no-op getWorldInputs preserves uModelMatrix on tangents', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        myp5.pixelDensity(1);

        const testShader = myp5.baseStrokeShader().modify(
          () => {
            myp5.getWorldInputs(inputs => inputs);
          },
          { myp5 }
        );

        myp5.background(0);
        myp5.push();
        myp5.camera(
          200,
          0,
          myp5.height / 2 / Math.tan(myp5.PI / 6),
          200,
          0,
          0,
          0,
          1,
          0
        );
        myp5.translate(200, 0, 0);
        myp5.rotateZ(myp5.PI / 2);
        myp5.strokeShader(testShader);
        myp5.stroke(255);
        myp5.strokeWeight(12);
        myp5.line(-15, 0, 15, 0);
        myp5.pop();

        await myp5.loadPixels();
        const i = (25 * myp5.width + 29) * 4;
        assert.approximately(myp5.pixels[i], 255, 5);
        assert.approximately(myp5.pixels[i + 1], 255, 5);
        assert.approximately(myp5.pixels[i + 2], 255, 5);
      });

      test('preserves getObjectInputs and getWorldInputs tangent edits', async () => {
        await myp5.createCanvas(50, 50, myp5.WEBGPU);
        myp5.pixelDensity(1);

        const testShader = myp5.baseStrokeShader().modify(
          () => {
            myp5.getObjectInputs(inputs => {
              inputs.tangentIn = [
                -inputs.tangentIn.y,
                inputs.tangentIn.x,
                inputs.tangentIn.z
              ];
              inputs.tangentOut = [
                -inputs.tangentOut.y,
                inputs.tangentOut.x,
                inputs.tangentOut.z
              ];
              return inputs;
            });
            myp5.getWorldInputs(inputs => inputs);
          },
          { myp5 }
        );

        myp5.background(0);
        myp5.strokeShader(testShader);
        myp5.stroke(255);
        myp5.strokeWeight(12);
        myp5.line(-15, 0, 15, 0);

        await myp5.loadPixels();
        const i = (29 * myp5.width + 25) * 4;
        assert.approximately(myp5.pixels[i], 0, 5);
        assert.approximately(myp5.pixels[i + 1], 0, 5);
        assert.approximately(myp5.pixels[i + 2], 0, 5);

        const worldOnlyShader = myp5.baseStrokeShader().modify(
          () => {
            myp5.getWorldInputs(inputs => {
              inputs.tangentIn = [
                -inputs.tangentIn.y,
                inputs.tangentIn.x,
                inputs.tangentIn.z
              ];
              inputs.tangentOut = [
                -inputs.tangentOut.y,
                inputs.tangentOut.x,
                inputs.tangentOut.z
              ];
              return inputs;
            });
          },
          { myp5 }
        );

        myp5.background(0);
        myp5.strokeShader(worldOnlyShader);
        myp5.line(-15, 0, 15, 0);

        await myp5.loadPixels();
        const j = (29 * myp5.width + 25) * 4;
        assert.approximately(myp5.pixels[j], 0, 5);
        assert.approximately(myp5.pixels[j + 1], 0, 5);
        assert.approximately(myp5.pixels[j + 2], 0, 5);
      });
    });
  });
});
