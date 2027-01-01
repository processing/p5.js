import { defineConfig, configDefaults } from 'vitest/config';
import glsl from 'vite-plugin-glsl';
import { playwright } from '@vitest/browser-playwright';
import path from 'node:path';
import { msw } from 'msw/vite'

const plugins = [
  glsl({
    minify: true
  }),
  msw()
];

const hardwareWebGPUArgs = [
  '--use-angle=vulkan',
  '--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan',
  '--use-vulkan=native',
  '--ignore-gpu-blocklist',
  '--disable-vulkan-surface'
];

export default defineConfig({
  test: {
    // Emit machine-readable results alongside the terminal output so
    // visual-report.js can tell a failed test apart from one that never ran.
    reporters: ['default', 'json'],
    outputFile: {
      json: './test/unit/visual/test-results.json'
    },
    projects: [
      {
        plugins,
        resolve: {
          alias: {
            '#platform': path.resolve(
              import.meta.dirname,
              './src/core/platform/browser.js'
            )
          }
        },
        bench: {
          name: 'bench',
          root: './',
          include: ['./test/bench/**/*.js']
        },
        test: {
          name: 'unit-tests',
          publicDir: './test',
          root: './',
          include: ['./test/unit/**/*.js'],
          exclude: [
            './test/unit/spec.js',
            './test/unit/assets/**/*',
            './test/unit/visual/visualTest.js',
            './test/unit/visual/cases/webgpu.js',
            './test/unit/webgpu/*.js',
            './test/types/**/*'
          ],
          testTimeout: 3000,
          globals: true,
          browser: {
            enabled: true,
            provider: playwright({
              launchOptions: {
                channel: 'chromium'
              }
            }),
            instances: [{ browser: 'chromium' }],
            screenshotFailures: false
          },
          fakeTimers: {
            toFake: [...(configDefaults.fakeTimers.toFake ?? []), 'performance']
          }
        }
      },
      {
        plugins,
        resolve: {
          alias: {
            '#platform': path.resolve(
              import.meta.dirname,
              './src/core/platform/browser.js'
            )
          }
        },
        bench: {
          name: 'bench',
          root: './',
          include: ['./test/bench/**/*.js']
        },
        test: {
          name: 'unit-tests-webgpu',
          root: './',
          include: [
            // './test/unit/**/*.js',
            './test/unit/visual/cases/webgpu.js',
            './test/unit/webgpu/*.js'
          ],
          exclude: [
            './test/unit/spec.js',
            './test/unit/assets/**/*',
            './test/unit/visual/visualTest.js',
            // './test/unit/visual/cases/webgpu.js',
            './test/types/**/*'
          ],
          testTimeout: 5000,
          globals: true,
          browser: {
            enabled: true,
            provider: playwright({
              launchOptions: process.env.CI
                ? {
                    channel: 'chromium',
                    args: [
                      '--no-sandbox',
                      '--headless=new',
                      '--enable-unsafe-webgpu',
                      ...(process.env.WEBGPU_HARDWARE
                        ? hardwareWebGPUArgs
                        : [
                            '--use-gl=angle',
                            '--use-angle=gl-egl',
                            '--use-cmd-decoder=passthrough'
                          ])
                    ]
                  }
                : { channel: 'chromium' }
            }),
            instances: [{ browser: 'chromium' }],
            screenshotFailures: false
          },
          fakeTimers: {
            toFake: [...(configDefaults.fakeTimers.toFake ?? []), 'performance']
          }
        }
      }
    ]
  }
});
