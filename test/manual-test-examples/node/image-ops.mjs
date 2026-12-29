/*
Node manual test for resizing p5.Images, which uses native code on node.

Run `npm run build` in the p5.js root, then run this file with node, from the
p5.js root:

  node test/manual-test-examples/node/image-ops.mjs

Left to right, the images are the original, a shrunk copy, and an enlarged
copy. The image has a transparent rectangle and partly transparent areas, so it
is drawn on a colored background to check the blending. The background should
show through them in all three, without dark or light fringes around their
edges.

Copying between images (copy(), get() with a region, set() with an image),
mask(), blend(), filter() and saving aren't supported on node yet.
*/

import p5 from "../../../dist/app.js";
import webgpu from "../../../dist/webgpu/index.js";

p5.registerAddon(webgpu);

const sketch = function (p) {
  let original;
  let shrunk;
  let enlarged;

  p.setup = async function () {
    await p.createCanvas(900, 400, p.WEBGPU);
    const path = "test/manual-test-examples/node/assets/cat-with-hole.png";
    original = await p.loadImage(path);

    // Copying an image isn't supported yet, so each size is loaded again
    shrunk = await p.loadImage(path);
    shrunk.resize(100, 0);

    enlarged = await p.loadImage(path);
    enlarged.resize(300, 0);
  };

  p.draw = function () {
    p.background(60, 140, 220);
    p.imageMode(p.CENTER);
    p.image(original, -300, 0);
    p.image(shrunk, -100, 0);
    p.image(enlarged, 200, 0);
  };
};

new p5(sketch);
