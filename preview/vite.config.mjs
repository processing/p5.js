import { defineConfig } from 'vite';
import glsl from 'vite-plugin-glsl';

export default defineConfig({
  root: './',
  appType: 'mpa',
  plugins: [
    glsl({
      minify: true
    })
  ]
});
