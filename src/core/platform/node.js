/**
 * Node adapter, used in place of `platform.js` by the p5.node build.
 */

// There is no document to wait for
export const waitForDocumentReady = () => Promise.resolve();
