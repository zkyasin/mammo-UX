import { Frame } from '../dicom/decode';
import { ImageInfo, Voi } from '../dicom/image';
import { Box } from '../dataset';
import { Transform } from '../reading/layout';

/** One image to draw in a cell of the canvas. Boxes and transforms are in CSS pixels. */
export interface Layer {
  readonly texture: ImageTexture;
  readonly info: ImageInfo;
  readonly cell: Box;
  /** From the stored pixels of the frame to the screen. */
  readonly transform: Transform;
  readonly voi: Voi;
  /** Draw only inside this circle, in CSS pixels: the loupe. */
  readonly circle?: { readonly x: number; readonly y: number; readonly r: number };
}

export interface ImageTexture {
  readonly texture: WebGLTexture;
  readonly width: number;
  readonly height: number;
}

const VOI_FUNCTIONS = { LINEAR: 0, LINEAR_EXACT: 1, SIGMOID: 2 };

const VERTEX = `#version 300 es
void main() {
  // One triangle that covers the clip space; the scissor box limits it to the cell.
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

/**
 * The DICOM grayscale pipeline of PS3.3 C.11 on the GPU: modality rescale, then the VOI function,
 * then MONOCHROME1 inversion. Stored values stay 16-bit integers until the last step. When the
 * image is shown smaller than its pixels, each screen pixel averages up to 4 x 4 stored values.
 * A texture smaller than the image, such as a preview, stretches over it.
 */
const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;

uniform usampler2D image;
uniform vec4 screenToImage;  // image = screen * xy + zw, in device pixels
uniform vec2 imageSize;      // in stored pixels
uniform float canvasHeight;
uniform vec2 rescale;        // slope, intercept
uniform vec2 window;         // center, width
uniform int voiFunction;
uniform bool inverted;
uniform vec3 circle;         // center and radius in device pixels; no mask when the radius is 0
out vec4 color;

float voi(float x) {
  float c = window.x, w = window.y;
  if (voiFunction == 2) return 1.0 / (1.0 + exp(-4.0 * (x - c) / w));
  if (voiFunction == 1) return clamp((x - c) / w + 0.5, 0.0, 1.0);
  return clamp((x - (c - 0.5)) / (w - 1.0) + 0.5, 0.0, 1.0);
}

void main() {
  vec2 screen = vec2(gl_FragCoord.x, canvasHeight - gl_FragCoord.y);
  if (circle.z > 0.0 && distance(screen, circle.xy) > circle.z) discard;
  vec2 p = screen * screenToImage.xy + screenToImage.zw;
  if (any(lessThan(p, vec2(0.0))) || any(greaterThanEqual(p, imageSize))) discard;
  ivec2 size = textureSize(image, 0);
  vec2 texels = vec2(size) / imageSize;
  p *= texels;

  vec2 footprint = abs(screenToImage.xy) * texels;
  int n = int(clamp(ceil(max(footprint.x, footprint.y)), 1.0, 4.0));
  float sum = 0.0;
  for (int i = 0; i < n; i++) {
    for (int j = 0; j < n; j++) {
      vec2 q = p + ((vec2(i, j) + 0.5) / float(n) - 0.5) * footprint;
      sum += float(texelFetch(image, clamp(ivec2(q), ivec2(0), size - 1), 0).r);
    }
  }
  float gray = voi(sum / float(n * n) * rescale.x + rescale.y);
  color = vec4(vec3(inverted ? 1.0 - gray : gray), 1.0);
}`;

export class Renderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly uniforms: Record<string, WebGLUniformLocation | null>;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    this.program = link(gl, VERTEX, FRAGMENT);
    this.uniforms = Object.fromEntries(
      [
        'image',
        'screenToImage',
        'imageSize',
        'canvasHeight',
        'rescale',
        'window',
        'voiFunction',
        'inverted',
        'circle',
      ].map((name) => [name, gl.getUniformLocation(this.program, name)]),
    );
    gl.bindVertexArray(gl.createVertexArray());
  }

  upload({ width, height, pixels }: Frame): ImageTexture {
    const gl = this.gl;
    const max = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    if (width > max || height > max) throw new Error(`Frame larger than ${max} pixels`);
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R16UI, width, height);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 2);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      width,
      height,
      gl.RED_INTEGER,
      gl.UNSIGNED_SHORT,
      pixels,
    );
    return { texture, width, height };
  }

  /** Show other pixels of the same size in a texture. */
  update({ texture, width, height }: ImageTexture, pixels: Uint16Array): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 2);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      width,
      height,
      gl.RED_INTEGER,
      gl.UNSIGNED_SHORT,
      pixels,
    );
  }

  release({ texture }: ImageTexture): void {
    this.gl.deleteTexture(texture);
  }

  /** Size the canvas to its box in device pixels and draw the layers. */
  draw(layers: readonly Layer[], width: number, height: number, dpr: number): void {
    const gl = this.gl;
    const [w, h] = [Math.round(width * dpr), Math.round(height * dpr)];
    // Resizing clears the canvas and reallocates it: only when the size changes.
    if (this.canvas.width !== w || this.canvas.height !== h)
      [this.canvas.width, this.canvas.height] = [w, h];
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 1); // --field
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(this.program);
    gl.enable(gl.SCISSOR_TEST);
    gl.uniform1i(this.uniforms['image'], 0);
    gl.uniform1f(this.uniforms['canvasHeight'], this.canvas.height);
    for (const { texture, info, cell, transform: t, voi, circle } of layers) {
      gl.scissor(
        Math.round(cell.x * dpr),
        Math.round(this.canvas.height - (cell.y + cell.height) * dpr),
        Math.round(cell.width * dpr),
        Math.round(cell.height * dpr),
      );
      gl.uniform4f(
        this.uniforms['screenToImage'],
        1 / (t.sx * dpr),
        1 / (t.sy * dpr),
        -t.tx / t.sx,
        -t.ty / t.sy,
      );
      gl.uniform2f(this.uniforms['imageSize'], info.columns, info.rows);
      gl.uniform2f(this.uniforms['rescale'], info.rescale.slope, info.rescale.intercept);
      gl.uniform2f(this.uniforms['window'], voi.center, voi.width);
      gl.uniform1i(this.uniforms['voiFunction'], VOI_FUNCTIONS[voi.fn]);
      gl.uniform1i(this.uniforms['inverted'], info.inverted ? 1 : 0);
      gl.uniform3f(
        this.uniforms['circle'],
        (circle?.x ?? 0) * dpr,
        (circle?.y ?? 0) * dpr,
        (circle?.r ?? 0) * dpr,
      );
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture.texture);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }
}

function link(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader compilation failed');
    }
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? 'Program link failed');
  }
  return program;
}
