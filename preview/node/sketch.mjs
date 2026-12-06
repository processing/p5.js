// import p5 from "../../dist/app.node.js";
import p5 from "../../lib/p5.node.esm.js";
import webgpu from "../../dist/webgpu/index.js";

p5.registerAddon(webgpu);

const sketch = function (p) {
  let galaxy
  let layer
  let font
  let txt

  p.setup = async function() {
    await p.createCanvas(600, 600, p.WEBGPU);
    font = await p.loadFont('https://fonts.gstatic.com/s/inter/v20/UcCO3FwrK3iLTeHuS_nVMrMxCp50SjIw2boKoduKmMEVuFuYMZhrib2Bg-4.ttf')

    txt = p.createFramebuffer({ width: 100, height: 20, density: 1 })
    txt.draw(() => {
      p.textFont(font)
      p.textSize(20)
      p.textAlign(p.CENTER, p.CENTER)
      p.text('p5 2.4', 0, 0)
    })

    layer = p.createFramebuffer()

    galaxy = p.buildColorShader(() => {
      p.worldInputs.begin()
      let t = p.transform3D()
      let arms = 5
      let currentArm = p.instanceIndex % arms
      t = p.rotateZ(
        t,
        p.map(currentArm, 0, arms, 0, p.TWO_PI) +
          p.instanceIndex * 0.0001 +
          p.millis() * -0.001
      )
      t = p.translate(t, p.instanceIndex * 0.3, 0, 0)
      let randomScale = p.map(p.instanceIndex, 0, 10000, 100, 0)
      t = p.translate(
        t,
        p.map(p.noise(p.instanceIndex, 0), 0, 1, -1, 1) * randomScale,
        p.map(p.noise(p.instanceIndex, 100), 0, 1, -1, 1) * randomScale,
        p.map(p.noise(p.instanceIndex, 200), 0, 1, -1, 1) * randomScale,
      )
      p.worldInputs.position = p.transformPoint(t, p.worldInputs.position)
      p.worldInputs.end()
    }, { p })
  }

  p.draw = function() {
    p.background(0)

    layer.begin()
    p.clear()
    p.noStroke()
    p.fill(140, 140, 255)
    // p.orbitControl()
    p.camera(0, 1000, 1000, 0, 0, 0)

    p.shader(galaxy)

    // translate(-200, 0)
    // rotateY(millis() * 0.001)
    p.instances(10000).sphere(5, 3, 3)
    layer.end()

    p.push()
    p.imageMode(p.CENTER)
    p.image(layer, 0, 0)
    p.filter(p.BLUR, 5)
    p.blendMode(p.ADD)
    p.image(layer, 0, 0)
    p.pop()
  }
};

new p5(sketch);
