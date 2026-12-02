/**
 * Browser adapter. Everything p5 needs from its host environment should go
 * through this module, so that non-browser builds can swap in
 * alternate implementations instead.
 */

// make a promise that resolves when the document is ready
export const waitForDocumentReady = () => {
  if (typeof document !== 'undefined') {
    return new Promise((resolve, reject) => {
      // if the page is ready, initialize p5 immediately
      if (document.readyState === 'complete') {
        resolve();
        // if the page is still loading, add an event listener
        // and initialize p5 as soon as it finishes loading
      } else {
        window.addEventListener('load', resolve, false);
      }
    });
  }
};

export const handleUncaughtErrors = callback => {
  const handler = e => {
    let error;
    if (e instanceof ErrorEvent) {
      error = e.error;
    } else if (e instanceof PromiseRejectionEvent) {
      error = e.reason;
      if (!(error instanceof Error)) return;
    }
    if (error) callback(error);
  };
  window.addEventListener('error', handler, false);
  window.addEventListener('unhandledrejection', handler, false);
};

export const getUserScript = () => {
  // TODO: think of a more robust way to get the user's code. Refer to
  // https://github.com/processing/p5.js/pull/7293.
  const scripts = document.querySelectorAll('script');
  return scripts[scripts.length - 1];
};

export const isCanvasElement = data => data instanceof HTMLCanvasElement;
