// import p5 from "../../dist/app.node.js";
// import p5 from "../../lib/p5.node.esm.js";
import webgpu from "../../dist/webgpu/index.js";

p5.registerAddon(webgpu);

const sketch = function (p) {
  p.setup = function () {
    p.createCanvas(800, 600, p.WEBGPU);
  };
};

new p5(sketch);
