// import p5 from "../../dist/app.node.js";
import p5 from "../../lib/p5.node.esm.js";
import webgpu from "../../dist/webgpu/index.js";

p5.registerAddon(webgpu);

const sketch = function (p) {
  p.setup = async function () {
		await p.createCanvas(800, 600, p.WEBGPU);
	};

	p.draw = function() {
		p.background(200);
		p.stroke("black");
		p.fill("white");
		p.rect(0, 0, 100, 100);
		p.noStroke();
		p.fill("green");
		p.circle(0, 0, 50);
	};
};

new p5(sketch);
