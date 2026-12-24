// The little of WebGL 2 this page needs: programs, textures, and drawing one full rectangle.
const VERTEX = `#version 300 es
out vec2 vUv; void main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; vUv = p; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;      // one triangle that covers everything

export function connect(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const halfFloats = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'), aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  if (!halfFloats) return null;
  // newer screens can show a deeper red than the web's usual colours
  const wide = 'drawingBufferColorSpace' in gl && matchMedia('(color-gamut: p3)').matches; if (wide) gl.drawingBufferColorSpace = 'display-p3';
  gl.bindVertexArray(gl.createVertexArray());

  function program(fragment) {
    const p = gl.createProgram(), made = [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, `#version 300 es\nprecision highp float; precision highp int; precision highp sampler2D; out vec4 color;\n${fragment}`]].map(([type, source]) => {
      const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(p, s); return s;
    });
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(made.map((s) => gl.getShaderInfoLog(s)).join('\n') || gl.getProgramInfoLog(p));
    const at = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const u = gl.getActiveUniform(p, i); at[u.name] = { type: u.type, place: gl.getUniformLocation(p, u.name) }; }
    return { p, at };
  }
  function dress(texture, { mips, nearest, repeat, anisotropy }) {
    gl.bindTexture(gl.TEXTURE_2D, texture);
    const set = (k, v) => gl.texParameteri(gl.TEXTURE_2D, k, v), wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    set(gl.TEXTURE_WRAP_S, wrap); set(gl.TEXTURE_WRAP_T, wrap);
    set(gl.TEXTURE_MAG_FILTER, nearest ? gl.NEAREST : gl.LINEAR); set(gl.TEXTURE_MIN_FILTER, nearest ? gl.NEAREST : mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (anisotropy && aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(anisotropy, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    return texture;
  }
  async function picture(url, options = {}) {
    const image = new Image(); image.src = url; await image.decode();
    const texture = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
    return Object.assign(dress(texture, options), { size: image.naturalWidth });
  }
  function use({ p, at }, uniforms) {
    gl.useProgram(p); let unit = 0;
    for (const name in at) {
      const { type, place } = at[name], v = uniforms[name];
      if (type === gl.SAMPLER_2D) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v ?? null); gl.uniform1i(place, unit++); }
      else if (v === undefined) continue;
      else if (type === gl.FLOAT) gl.uniform1f(place, v);
      else if (type === gl.FLOAT_VEC2) gl.uniform2fv(place, v);
      else if (type === gl.FLOAT_VEC3) gl.uniform3fv(place, v);
      else gl.uniform4fv(place, v);
    }
    gl.activeTexture(gl.TEXTURE0);
  }
  // draws into a new square texture, once
  function draw(prog, size, uniforms, options = {}) {
    const texture = gl.createTexture(), levels = options.mips ? Math.log2(size) + 1 | 0 : 1, frame = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, texture); gl.texStorage2D(gl.TEXTURE_2D, levels, options.float ? gl.RGBA16F : gl.RGBA8, size, size);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.viewport(0, 0, size, size); use(prog, uniforms); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(frame);
    return Object.assign(dress(texture, options), { size });
  }
  function show(prog, uniforms) { gl.viewport(0, 0, canvas.width, canvas.height); use(prog, uniforms); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  const finish = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));      // waits until everything asked for is really drawn
  return { wide, finish, program, picture, draw, show, forget: (t) => gl.deleteTexture(t) };
}
