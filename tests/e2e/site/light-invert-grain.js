// A picture without two alike pixels in a row, close to rgb(60, 90, 140).
function grain(context, left, top, width, height, [red, green, blue] = [60, 90, 140]) {
  const image = context.createImageData(width, height);
  let seed = 11;
  const next = () => { seed = (seed * 16807) % 2147483647; return seed % 13 - 6; };
  for (let i = 0; i < image.data.length; i += 4) image.data.set([red + next(), green + next(), blue + next(), 255], i);
  context.putImageData(image, left, top);
}
// The usual loop of a game: drawn anew on every frame, and not kept after it.
// With a limit it stops, like a map that rests once it is loaded.
function scene(canvas, limit = Infinity) {
  const gl = canvas.getContext("webgl", { alpha: false }), program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, "attribute vec2 a; void main() { gl_Position = vec4(a, 0, 1); }"],
    [gl.FRAGMENT_SHADER, "precision highp float; uniform float t; void main() { vec3 n = fract(sin(vec3(dot(gl_FragCoord.xy, vec2(12.9, 78.2)), dot(gl_FragCoord.xy, vec2(39.3, 11.1)), dot(gl_FragCoord.xy, vec2(73.1, 52.2))) + t) * 437.5) - .5; gl_FragColor = vec4(vec3(60., 90., 140.) / 255. + n * .05, 1); }"]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  let frame = 0;
  (function draw() { if (frame >= limit) return; if (limit < Infinity) setTimeout(() => requestAnimationFrame(draw), 180);  gl.viewport(0, 0, canvas.width, canvas.height); gl.uniform1f(gl.getUniformLocation(program, "t"), ++frame % 7); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); if (limit === Infinity) requestAnimationFrame(draw); })();
}
if (typeof document === "undefined") onmessage = ({ data }) => grain(data.getContext("2d"), 0, 0, data.width, data.height);
