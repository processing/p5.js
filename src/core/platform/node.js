/**
 * Node adapter, used in place of `platform.js` by the p5.node build.
 */

// There is no document to wait for
export const waitForDocumentReady = () => Promise.resolve();

export const handleUncaughtErrors = callback => {
  // Node rethrows unhandled promise rejections as uncaught exceptions, so they
  // are caught here too
  process.on('uncaughtExceptionMonitor', error => {
    if (error instanceof Error) callback(error);
  });
};

// TODO: maybe read process.argv[1]?
export const getUserScript = () => undefined;

// This prop is added in the wgpu code so we can identify it here
export const isCanvasElement = data => data?.isP5WGPUCanvas === true;
