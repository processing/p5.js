// import p5 from "../../dist/app.node.js";
import p5 from "../../lib/p5.node.esm.js";
import webgpu from "../../lib/p5.webgpu.node.esm.js";

p5.registerAddon(webgpu);

const sketch = function (p) {
  let galaxy
  let layer
  let font
  let txt
  let bgStars
  let txtStars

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

    bgStars = p.buildColorShader(() => {
      p.worldInputs.begin()
      let t = p.transform3D()
      t = p.rotateZ(t, p.millis() * -0.0001)
      let loc = p.normalize([
        p.map(p.noise(p.instanceIndex, 0), 0, 1, -1, 1),
        p.map(p.noise(p.instanceIndex, 100), 0, 1, -1, 1),
        p.map(p.noise(p.instanceIndex, 200), 0, 1, -1, 1)
      ]) * 2000
      t = p.translate(
        t,
        loc.x,
        loc.y,
        loc.z
      )
      t = p.scale(t, p.map(p.noise(p.instanceIndex, 300), 0, 1, 1, 10))
      p.worldInputs.position = p.transformPoint(t, p.worldInputs.position)
      p.worldInputs.end()
    }, { p })

    txtStars = p.buildColorShader(() => {
      let positions = p.uniformTexture(() => txt)

      p.worldInputs.begin()
      let coord = [
        p.instanceIndex % 100,
        p.floor(p.instanceIndex / 100)
      ] / [100, 20]
      let a = p.getTexture(positions, coord).a
      if (a < 0.5) {
        p.worldInputs.position = [0, 0, 0]
      } else {
        coord.y = 1 - coord.y
        p.worldInputs.position.xzy += [(coord - 0.5) * [1000, 200], 0] + [
          p.map(p.noise(p.instanceIndex, 0), 0, 1, -1, 1),
          p.map(p.noise(p.instanceIndex, 100), 0, 1, -1, 1),
          p.map(p.noise(p.instanceIndex, 200), 0, 1, -1, 1),
        ] * 4
        p.worldInputs.position.z += 400
      }
      p.worldInputs.end()
    }, { p, txt })
  }

  p.draw = function() {
    p.background(0)

    layer.begin()
    p.clear()
    p.noStroke()
    p.fill(140, 140, 255)
    p.orbitControl()
    // p.camera(0, 1000, 1000, 0, 0, 0)

    p.shader(galaxy)

    // translate(-200, 0)
    // rotateY(millis() * 0.001)
    p.instances(10000).sphere(5, 3, 3)

    p.shader(bgStars)
    p.instances(1000).sphere(2, 3, 3)

    p.shader(txtStars)
    p.instances(txt.width * txt.height).sphere(3, 3, 3)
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
