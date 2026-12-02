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
