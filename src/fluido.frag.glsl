#version 300 es
/*
Port de ui/src/liquid.wgsl de lopezlav/spotseek a WebGL2 (GLSL ES 3.00).

Guia para aprender:
- Ruido: hash11/hash21 producen valores seudoaleatorios deterministas; noise
  interpola los de una cuadricula para que los cambios espaciales sean suaves.
- fbm: suma cuatro capas de ruido, cada vez mas pequenas y menos intensas.
  Estas variaciones deforman el agua y hacen irregular la transicion del texto.
- SDF: un campo de distancias vale cero en el borde, negativo dentro y positivo
  fuera. word lee el canal rojo de cada textura (0.5 es el borde), y convierte
  texeles a pixeles. Mezclar distancias permite que las palabras se derritan.
  sd_round_box y las distancias a circulos construyen la barra y sus gotas.
- smin: el minimo suave une esos campos redondeando la union; asi las gotas
  se funden con la piscina de metal, sin una costura dura.
- Glitch: glitch_shift desplaza franjas horizontales y agrega una ondulacion;
  fs_headline superpone copias rojas y azules desplazadas para crear los bordes.
- Metal: bar_d anima la piscina y las gotas; fs_bar estima normales por
  diferencias de distancias y chrome simula reflejos, brillo y un contorno.
- Salida: el color tiene alfa premultiplicado. view.w decide si hace falta
  convertir el color sRGB a lineal antes de componerlo.

Uniforms equivalentes a la struct U original (consultar como "u.rect", etc.):
  u.rect  = (x, y, ancho, alto) del efecto en pixeles del framebuffer.
  u.view  = (ancho, alto, pixeles por punto, salida sRGB: 1; lineal: 0).
  u.a_fit = (x, y, ancho, alto) de la palabra A en pixeles locales al efecto;
            en modo barra, x indica el numero de pares que envian archivos.
  u.b_fit = caja de la palabra B, con las mismas unidades que a_fit.
  u.p0    = modo 0: (tiempo en segundos, morph 0..1, bamboleo, glitch);
            modo 1: (tiempo, llenado 0..1, fase de gotas, actividad 0..1).
  u.p1    = modo 0: (pixeles/texel A, pixeles/texel B, modo=0, reservado);
            modo 1: (salpicadura, flujo/ondas, modo=1, cierre suavizado 0..1).
            El original selecciona barra si p1.z > 0.5.
  u.ink   = color de tinta sRGB (r, g, b, a); el original solo usa rgb.
  tex_a, tex_b = sampler2D con el SDF en rojo de cada palabra (SPREAD=32).

Coordenadas: rect y las cajas conservan el origen superior izquierdo de WGSL.
main invierte gl_FragCoord.y usando view.y (tamano completo del framebuffer).
Las texturas se consultan con las UV originales, sin invertirlas: subir sus
filas con la misma orientacion que el SDF de origen y usar filtrado LINEAR,
CLAMP_TO_EDGE y nivel 0. Dibujar el rectangulo del efecto con el vertex shader
anfitrion; descartar fuera del rectangulo tambien permite usar pantalla completa.
Para componer la salida premultiplicada: blendFunc(ONE, ONE_MINUS_SRC_ALPHA).
*/
precision highp float;
precision highp int;

struct U {
    vec4 rect;
    vec4 view;
    vec4 a_fit;
    vec4 b_fit;
    vec4 p0;
    vec4 p1;
    vec4 ink;
};
uniform U u;
uniform sampler2D tex_a;
uniform sampler2D tex_b;
out vec4 frag_color;

const float SPREAD = 32.0;
const float PI = 3.14159265;

// ------------------------------------------------------------------ noise

float hash11(float n) {
    return fract(sin(n * 127.1) * 43758.5453);
}

float hash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 s = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, s.x), mix(c, d, s.x), s.y);
}

float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    vec2 q = p;
    for (int i = 0; i < 4; i++) {
        v += a * noise(q);
        q = q * 2.03 + vec2(1.7, 9.2);
        a *= 0.5;
    }
    return v;
}

vec3 to_linear(vec3 c) {
    vec3 lo = c / 12.92;
    vec3 hi = pow((c + 0.055) / 1.055, vec3(2.4));
    return mix(hi, lo, lessThanEqual(c, vec3(0.04045)));
}

// Colours are authored in sRGB. A linear-blended frame wants linear values.
vec4 out_color(vec3 c, float a) {
    vec3 rgb = c;
    if (u.view.w < 0.5) {
        rgb = to_linear(c);
    }
    return vec4(rgb * a, a);
}

// ------------------------------------------------------------------ headline

// Distance to word A or B at slot pixel `p`, in pixels (> 0 outside).
float word(int which, vec2 p) {
    vec4 fit = u.a_fit;
    float k = u.p1.x;
    if (which == 1) {
        fit = u.b_fit;
        k = u.p1.y;
    }
    vec2 uv = (p - fit.xy) / fit.zw;
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) {
        return SPREAD * k;
    }
    float v = 0.0;
    if (which == 0) {
        v = textureLod(tex_a, uv, 0.0).r;
    } else {
        v = textureLod(tex_b, uv, 0.0).r;
    }
    return (0.5 - v) * 2.0 * SPREAD * k;
}

// The liquid offset at point `q` (points), in points.
vec2 flow(vec2 q, float t, float wob) {
    vec2 a = vec2(
        sin(q.y * 0.045 + t * 2.1) * 5.0 + (fbm(q * 0.011 + vec2(t * 0.22, 0.0)) - 0.5) * 26.0,
        sin(q.x * 0.028 + t * 1.6) * 4.0 + (fbm(q * 0.011 + vec2(3.1, t * 0.27)) - 0.5) * 18.0
    );
    return a * wob;
}

float glitch_shift(vec2 q, float t, float g) {
    if (g <= 0.001) {
        return 0.0;
    }
    float tick = floor(t * 13.0);
    float band = floor(q.y / 7.0);
    float r = hash21(vec2(band, tick));
    float dx = 0.0;
    if (r > 1.0 - 0.28 * g) {
        dx = (hash21(vec2(band * 3.7, tick + 5.0)) - 0.5) * 70.0 * g;
    }
    // The wavy smear of a bad tape.
    float wave = sin(q.y * 0.42 + t * 17.0) * sin(q.y * 0.07 - t * 3.0);
    dx += wave * 3.5 * g;
    return dx;
}

float headline_d(vec2 q, float s, float t, float morph, float wob, float g, float shift) {
    // Per-pixel progress of the morph: noisy, so the word melts in blobs, not as a fade.
    float n = fbm(q * 0.0075 + vec2(11.0, 4.0));
    float mm = smoothstep(0.0, 1.0, clamp(morph * 1.5 - n * 0.5, 0.0, 1.0));
    float melt = sin(PI * mm);
    // While it melts, the ink drips: sample from above, so ink runs down.
    vec2 drip = vec2(0.0, -melt * (fbm(vec2(q.x * 0.035, 2.0)) * 46.0 + 6.0));
    vec2 jitter = vec2(shift + glitch_shift(q, t, g), 0.0);
    vec2 base = q + flow(q, t, max(wob, melt * 0.8)) + drip + jitter;
    float d = 0.0;
    if (mm <= 0.0) {
        d = word(0, base * s);
    } else if (mm >= 1.0) {
        d = word(1, base * s);
    } else {
        d = mix(word(0, base * s), word(1, base * s), mm);
    }
    // Swell while melting, so the blobs of both words touch and merge like a liquid.
    d -= melt * 7.0 * s;
    // A slow breathing of the stroke while the liquid moves.
    d -= wob * sin(q.x * 0.05 + q.y * 0.03 + t * 3.0) * 1.2 * s;
    return d;
}

vec4 fs_headline(vec2 p) {
    float s = u.view.z;
    float t = u.p0.x;
    float morph = u.p0.y;
    float wob = u.p0.z;
    float g = u.p0.w;
    vec2 q = p / s;
    float d0 = headline_d(q, s, t, morph, wob, g, 0.0);
    float c0 = clamp(0.5 - d0, 0.0, 1.0);
    vec3 ink = u.ink.rgb;
    if (g <= 0.001) {
        return out_color(ink, c0);
    }
    // Red and blue copies pulled apart: the glitch's fringes.
    float off = 3.0 + 7.0 * g * (0.5 + 0.5 * sin(t * 9.0));
    float c1 = clamp(0.5 - headline_d(q, s, t, morph, wob, g, off), 0.0, 1.0) * g;
    float c2 = clamp(0.5 - headline_d(q, s, t, morph, wob, g, -off), 0.0, 1.0) * g;
    vec3 red = vec3(0.91, 0.2, 0.12);
    vec3 blue = vec3(0.1, 0.25, 0.82);
    vec3 rgb = red * c1;
    float a = c1;
    rgb = blue * c2 + rgb * (1.0 - c2);
    a = c2 + a * (1.0 - c2);
    rgb = ink * c0 + rgb * (1.0 - c0);
    a = c0 + a * (1.0 - c0);
    vec3 lin = rgb;
    if (u.view.w < 0.5) {
        // rgb is premultiplied here; convert the straight colour.
        vec3 st = rgb / max(a, 1e-4);
        lin = to_linear(st) * a;
    }
    return vec4(lin, a);
}

// ------------------------------------------------------------------ progress bar

float smin(float a, float b, float k) {
    float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
    return mix(b, a, h) - k * h * (1.0 - h);
}

float sd_round_box(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + vec2(r);
    return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

// Liquid metal field in points (> 0 outside).
float bar_d(vec2 q) {
    float s = u.view.z;
    vec2 size = u.rect.zw / s;
    float t = u.p0.x;
    float fill = u.p0.y;
    float phase = u.p0.z;
    float on = u.p0.w;
    float splash = u.p1.x;
    float done = clamp(u.p1.w, 0.0, 1.0);
    float pad = 5.0;
    float r = (size.y - pad * 2.0) * 0.5;
    float cy = size.y * 0.5;
    vec2 src = vec2(size.x - pad - r, cy);
    float frente_normal = mix(r * 1.2, src.x - r * 1.4, clamp(fill, 0.0, 1.0));
    float front = mix(frente_normal, size.x - pad - r, done);

    // Al cerrar, las ondas se apagan para que el extremo lleno quede redondeado y estable.
    float slosh = (sin(q.y * 0.23 + t * 6.0) * 2.2 + sin(q.y * 0.61 - t * 9.0) * 1.1) * (0.5 + on * 0.5 + splash * 4.0) * (1.0 - done);
    float left = pad;
    // La caja necesita el borde exterior: al cerrar, front marca el centro de la tapa derecha.
    float borde_frontal = front + r * done;
    float cx = (left + borde_frontal) * 0.5;
    float hw = max((borde_frontal - left) * 0.5, 0.5);
    float d = sd_round_box(vec2(q.x + slosh * smoothstep(left, front, q.x) - cx, q.y - cy), vec2(hw, r * 0.92), r * 0.92);

    if (on > 0.01) {
        // One blob per peer that sends a file, in a row from the right end. Each breathes on
        // its own beat; the newest is the biggest.
        float peers = max(u.a_fit.x, 1.0);
        float pulse = 0.72 + 0.08 * sin(t * 5.3) + 0.05 * sin(t * 11.0);
        d = smin(d, length(q - src) - r * pulse * on, r * 0.8);
        for (int p = 1; p < 4; p++) {
            float pf = float(p);
            float grow = clamp(peers - pf, 0.0, 1.0);
            if (grow > 0.001) {
                vec2 c = vec2(src.x - pf * r * 1.55, cy + sin(t * 2.1 + pf * 2.3) * r * 0.18);
                float pp = 0.5 + 0.06 * sin(t * (4.1 + pf) + pf);
                d = smin(d, length(q - c) - r * pp * grow * on, r * 0.6);
            }
        }
        // Drops on their way from the peers to the pool.
        int np = int(round(peers));
        for (int k = 0; k < 9; k++) {
            float kf = float(k);
            int peer_k = k % max(np, 1);
            float sx = src.x - float(peer_k) * r * 1.55;
            float ph = fract(phase + kf / 9.0 + hash11(kf) * 0.05);
            float e = ph * ph;
            float x = mix(sx, front, e);
            float y = cy + sin(ph * PI * 3.0 + kf * 1.7) * r * 0.32;
            float rr = r * (0.26 + 0.2 * hash11(kf + 3.0)) * (1.0 - 0.35 * ph) * on;
            d = smin(d, length(q - vec2(x, y)) - rr, r * 0.55);
        }
    }
    return d;
}

vec3 chrome(vec3 n, vec2 q, float t) {
    // A studio environment: bright sky, a dark horizon band, a grey floor.
    float v = n.y * 0.85 + n.x * 0.3;
    vec3 c = mix(vec3(0.07, 0.07, 0.09), vec3(0.97, 0.97, 1.0), smoothstep(-0.22, 0.12, -v));
    c = mix(c, vec3(0.42, 0.44, 0.5), smoothstep(0.35, 0.75, v));
    c = mix(c, vec3(0.12, 0.12, 0.15), (1.0 - smoothstep(0.0, 0.05, abs(v + 0.42))) * 0.55);
    // A thin film of colour in the bright parts, as on hot metal.
    float film = 0.5 + 0.5 * sin(n.x * 5.0 + n.y * 3.0 + t * 0.6);
    vec3 tint = mix(vec3(1.0, 0.86, 0.9), vec3(0.84, 0.92, 1.0), film);
    c *= mix(vec3(1.0), tint, 0.35);
    vec3 l = normalize(vec3(-0.45, -0.7, 1.0));
    float spec = pow(max(dot(n, l), 0.0), 70.0);
    return c + vec3(spec * 0.9);
}

vec4 fs_bar(vec2 p) {
    float s = u.view.z;
    float t = u.p0.x;
    vec2 q = p / s;
    float d = bar_d(q);
    float a = clamp(0.5 - d * s, 0.0, 1.0);
    if (a <= 0.0) {
        return vec4(0.0);
    }
    vec2 size = u.rect.zw / s;
    float r = (size.y - 10.0) * 0.5;
    float e = 0.6;
    float gx = bar_d(q + vec2(e, 0.0)) - bar_d(q - vec2(e, 0.0));
    float gy = bar_d(q + vec2(0.0, e)) - bar_d(q - vec2(0.0, e));
    float depth = clamp(-d / (r * 0.85), 0.0, 1.0);
    float rim = 1.0 - depth;
    float h = sqrt(max(1.0 - rim * rim, 0.0));
    vec2 g2 = vec2(gx, gy);
    if (length(g2) > 1e-5) {
        g2 = normalize(g2);
    }
    // Ripples on the surface while the metal flows.
    float flowk = u.p1.y;
    vec2 rip = vec2(sin(q.x * 0.35 - t * 5.0 + sin(q.y * 0.4 + t)), cos(q.y * 0.5 + q.x * 0.08 + t * 3.0)) * 0.18 * flowk;
    vec3 n = normalize(vec3(g2 * rim * 1.9 + rip, max(h, 0.08)));
    vec3 c = chrome(n, q, t);
    // An ink outline, for the poster look.
    float line = (1.0 - smoothstep(0.6, 1.6, -d * s));
    c = mix(c, u.ink.rgb, line * 0.9);
    return out_color(c, a);
}


void main() {
    vec2 p = vec2(gl_FragCoord.x, u.view.y - gl_FragCoord.y) - u.rect.xy;
    if (any(lessThan(p, vec2(0.0))) || any(greaterThanEqual(p, u.rect.zw))) {
        discard;
    }
    if (u.p1.z > 0.5) {
        frag_color = fs_bar(p);
    } else {
        frag_color = fs_headline(p);
    }
}
