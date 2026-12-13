/*
Node manual test for loading images with WebGPU.

Run `npm run build` in the p5.js root, then run this file with node:

  node test/manual-test-examples/node/earth.mjs

Loads a map of the continents (a local file by default) and uses it only to
separate land from water. Everything else is done in a p5.strands shader.

Based on a #WCCChallenge submission for the theme "earth":
https://openprocessing.org/@davepagurek/2711764
*/

import p5 from "../../../dist/app.js";
import webgpu from "../../../dist/webgpu/index.js";

p5.registerAddon(webgpu);

const sketch = function (p) {
  let mapImg;
  let globeShader;
  let atmosphere;
  let globe;

  p.setup = async function () {
    await p.createCanvas(600, 600, p.WEBGPU);
    p.pixelDensity(1);

    atmosphere = p.createFramebuffer({ antialias: false });
    globe = p.createFramebuffer({ antialias: false });

    // Loads a local copy of the map. Paths are relative to the working
    // directory, so run this from the p5.js root.
    mapImg = await p.loadImage("test/manual-test-examples/node/assets/earth-map.png");

    // Uncomment this (and comment out the local file above) to test fetching
    // the image from the internet
    // mapImg = await p.loadImage(
    //   "https://upload.wikimedia.org/wikipedia/commons/b/bb/Blank_Map_of_The_World_Mercator_Projection_%28With_Borders_and_Antartica%29.png"
    // );

    globeShader = p.buildMaterialShader(() => {
      // The sketch was written when noise() was a single octave of simplex
      // noise ranging from -1 to 1, so it is set up the same way here
      p.noiseDetail(1);
      const noise1 = (v) => p.noise(0.5*v) * 2 - 1;
      const noise2 = (x, y) => p.noise(0.5*x, 0.5*y) * 2 - 1;
      const t = p.uniformFloat(() => p.millis() / 1000);
      const sign = (x) => p.smoothstep(0, 0.00001, x) * 2 - 1;

      p.objectInputs.begin();
      p.objectInputs.texCoord.y =
        p.pow(p.abs(p.objectInputs.texCoord.y - 0.5), 1.3) *
          sign(p.objectInputs.texCoord.y - 0.5) +
        0.5;
      p.objectInputs.end();

      p.pixelInputs.begin();
      const uv = p.pixelInputs.texCoord;
      const landType = p.clamp(
        p.abs(p.pixelInputs.color.r - p.pixelInputs.color.b),
        0,
        1
      );
      const theta = uv.y * Math.PI;
      const phi = p.fract(uv.x + t * 0.005) * 2 * Math.PI;
      const cloudCoord = [
        p.sin(theta) * p.cos(phi),
        p.sin(theta) * p.sin(phi),
        p.cos(theta),
      ];
      const clouds = p.pow(
        p.clamp(
          0.1 *
            noise2(
              noise1(cloudCoord.xz * 4) * 10,
              noise1(cloudCoord.zy * 4 + t * 0.05) * 10
            ) +
            noise2(
              noise1(cloudCoord.xz + 50 + t * 0.05) * 5,
              noise1(cloudCoord.zy + 50) * 5
            ),
          0,
          1
        ),
        0.8
      );
      const baseColor = p.mix(
        p.mix(
          p.color("#DCDBBC"),
          p.mix(
            p.mix(
              p.color("#4B8E56"),
              p.color("#90B482"),
              noise2(noise1(uv * 20) * 10, noise1(uv * 20 + 100) * 30)
            ),
            p.color("#FFFFFF"),
            p.smoothstep(
              0.1,
              0.2,
              p.abs(uv.y - 0.5) - noise1(uv * 100) * 0.1
            )
          ),
          p.smoothstep(0.015, 0.05, p.abs(uv.y - 0.5) + noise1(uv * 200) * 0.05)
        ),
        p.color("#4429F9"),
        landType
      );

      // City lights on land, but not on antarctica
      p.pixelInputs.emissiveMaterial =
        [1, 1, 0.8] *
        (1 - landType) *
        p.smoothstep(
          0.08,
          0.09,
          p.max(noise1(uv * 15), noise1(uv * 20)) * noise1(uv * 500)
        ) *
        (1 - p.smoothstep(0.75, 0.76, uv.y));

      p.pixelInputs.color = p.mix(baseColor, [1, 1, 1, 1], clouds);
      p.pixelInputs.specularMaterial *= 0.8 * landType * (1 - clouds) + 0.2;
      p.pixelInputs.shininess *= 0.5 * landType * (1 - clouds) + 0.5;
      p.pixelInputs.end();

      p.combineColors.begin();
      p.combineColors.set([
        p.combineColors.diffuse * p.combineColors.baseColor +
          p.combineColors.ambient * p.combineColors.ambientColor +
          p.combineColors.specular * p.combineColors.specularColor +
          // Only show lights when in shadow
          p.combineColors.emissive *
            (1 - p.smoothstep(0, 0.1, p.combineColors.diffuse)),
        p.combineColors.opacity,
      ]);
      p.combineColors.end();
    }, { p });
  };

  p.draw = function () {
    p.background(0);
    p.imageMode(p.CENTER);

    const globeSize = Math.min(p.width, p.height) * 0.35;

    // The atmospheric haze is just a solid blue sphere on a blurred layer
    // below the earth
    atmosphere.draw(() => {
      p.background(0);
      p.orbitControl();
      p.push();
      p.directionalLight(255, 255, 255, -1, 0.1, -1);
      p.directionalLight(255, 255, 255, -1, 0.1, -1);
      p.directionalLight(255, 255, 255, 1, -0.1, 1);
      p.fill("#4792ED");
      p.sphere(globeSize);
      p.pop();
      p.filter(p.BLUR, 25);
    });

    // The earth is just a sphere with a fun shader
    globe.draw(() => {
      p.clear();
      p.orbitControl();
      p.push();
      p.directionalLight(255, 255, 255, -1, 0.1, -1);
      p.rotateY(p.millis() * 0.0001 + p.PI / 2);
      p.shader(globeShader);
      p.texture(mapImg);
      p.shininess(30);
      p.specularMaterial(200);
      p.noStroke();
      p.sphere(globeSize, 60, 60);
      p.pop();
    });

    p.image(atmosphere, 0, 0);
    p.image(globe, 0, 0);
  };
};

new p5(sketch);
