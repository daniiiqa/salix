// El sauce de la app, el mismo, corriendo aquí (salix.wasm), y la escena:
// plantarlo, apartar sus ramas, agitarlo y conocer a Bashi.

const $ = (q) => document.querySelector(q);
const lienzo = $("#sauce"), dice = $("#dice"), ayuda = $("#ayuda");
const calma = matchMedia("(prefers-reduced-motion: reduce)").matches;
const tactil = matchMedia("(pointer: coarse)").matches;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// ── lo que se ve ──

const VERTICES = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
const PIXELES = `#version 300 es
precision highp float;
uniform sampler2D celdas, aire, letras;
uniform vec2 celda, rejilla, pie;
uniform float alto, t, radio;
uniform vec3 semilla;
out vec4 sale;
const vec3 ORO = vec3(1.0, 0.76, 0.38);
float azar(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 p = vec2(gl_FragCoord.x, alto - gl_FragCoord.y);
  vec2 q = floor(p / celda);
  vec4 c = texelFetch(celdas, ivec2(q), 0);
  int n = int(c.a * 255.0 + 0.5);
  // crece desde donde se plantó, letra por letra
  vec2 v = (q + 0.5) * celda - pie;
  v.y *= v.y < 0.0 ? 0.85 : 1.7;
  float dentro = radio - length(v) - azar(q) * celda.y * 16.0;
  float ya = smoothstep(0.0, celda.y * 2.0, dentro);
  float nueva = (1.0 - smoothstep(0.0, celda.y * 16.0, dentro)) * ya;
  if (n > 32 && nueva > azar(q + floor(t * 11.0))) n = 33 + int(azar(q + floor(t * 11.0) + 7.0) * 93.0);
  c.rgb = mix(c.rgb, ORO, nueva * 0.75);
  float brillo = 0.0;
  vec2 s = floor(semilla.xy / celda);
  if (semilla.z > 0.0) {
    if (q == s) { n = 111; c.rgb = ORO * semilla.z; ya = 1.0; }
    vec2 d = (p - (s + 0.5) * celda) / celda.y;
    brillo = exp(-dot(d, d) / 26.0) * 0.3 * semilla.z;
  }
  float a = texelFetch(letras, ivec2(vec2(n % 16, n / 16) * celda + floor(p - q * celda)), 0).r;
  vec3 f = texture(aire, p / (celda * rejilla)).rgb * smoothstep(0.0, celda.y * 12.0, dentro) + ORO * brillo;
  vec3 k = mix(f, c.rgb, a * ya);
  sale = vec4(k + (azar(gl_FragCoord.xy) - 0.5) / 255.0 * step(0.003, max(k.r, max(k.g, k.b))), 1.0);
}`;

let w = 0, h = 0, estilo = 2, motor, gl, prog, tex;
let radio = 0, crece = null, semilla = [0, 0, 0], reloj = 0;
const uni = (n) => gl.getUniformLocation(prog, n);
const memoria = (n, largo) => new Uint8Array(motor.memory.buffer, motor.dato(n), largo);

function preparaGl() {
  gl = lienzo.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "low-power" });
  if (!gl) throw new Error("sin WebGL 2");
  prog = gl.createProgram();
  for (const [tipo, texto] of [[gl.VERTEX_SHADER, VERTICES], [gl.FRAGMENT_SHADER, PIXELES]]) {
    const s = gl.createShader(tipo);
    gl.shaderSource(s, texto);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(prog, s);
  }
  gl.linkProgram(prog);
  gl.useProgram(prog);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  tex = [0, 1, 2].map(() => gl.createTexture());
}
function textura(n, interno, formato, suave, ancho, alto, datos) {
  gl.activeTexture(gl.TEXTURE0 + n);
  gl.bindTexture(gl.TEXTURE_2D, tex[n]);
  const f = suave ? gl.LINEAR : gl.NEAREST;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, interno, ancho, alto, 0, formato, gl.UNSIGNED_BYTE, datos);
}
/** Un sauce nuevo, del tamaño de la pantalla */
function arma() {
  const c = lienzo.getBoundingClientRect();
  const k = Math.min(devicePixelRatio || 1, 1080 / c.width);
  w = lienzo.width = Math.round(c.width * k);
  h = lienzo.height = Math.round(c.height * k);
  motor.nuevo(w, h, estilo, -60 * new Date().getTimezoneOffset());
  gl.viewport(0, 0, w, h);
  const [cols, filas, cw, ch] = [0, 1, 2, 3].map((i) => motor.dato(i));
  textura(2, gl.R8, gl.RED, false, 16 * cw, 16 * ch, memoria(6, 256 * cw * ch));
  ["celdas", "aire", "letras"].forEach((n, i) => gl.uniform1i(uni(n), i));
  gl.uniform2f(uni("celda"), cw, ch);
  gl.uniform2f(uni("rejilla"), cols, filas);
  gl.uniform1f(uni("alto"), h);
  gl.uniform2f(uni("pie"), motor.pie(0), motor.pie(1));
}
const TODO = () => Math.hypot(w, h) * 1.5;
/** Que salga letra por letra, en `s` segundos */
function brota(s) {
  crece = { de: reloj, dura: calma ? 0.4 : s };
  radio = 0;
}

let antes = 0, cuesta = 4, salto = false;
function cuadro(ahora) {
  requestAnimationFrame(cuadro);
  // si al teléfono le pesa, a la mitad de los cuadros
  salto = !salto && cuesta > 10;
  if (salto) return;
  const dt = Math.min(0.1, (ahora - antes) / 1000);
  antes = ahora;
  reloj += dt;
  if (crece) {
    const f = Math.min(1, (reloj - crece.de) / crece.dura);
    radio = TODO() * f ** 1.6;
    if (f === 1) crece = null;
  }
  const ini = performance.now();
  if (radio > 0) motor.cuadro(dt);
  else motor.cuadro(0);
  if (escena.cada) escena.cada(dt);
  const [cols, filas] = [motor.dato(0), motor.dato(1)];
  textura(0, gl.RGBA8, gl.RGBA, false, cols, filas, memoria(4, cols * filas * 4));
  textura(1, gl.RGBA8, gl.RGBA, true, cols, filas, memoria(5, cols * filas * 4));
  gl.uniform1f(uni("t"), reloj % 600);
  gl.uniform1f(uni("radio"), radio);
  gl.uniform3f(uni("semilla"), ...semilla);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  cuesta += (performance.now() - ini - cuesta) * 0.05;
}

// ── el dedo y los sensores ──

const donde = (e) => {
  const c = lienzo.getBoundingClientRect();
  return [((e.clientX - c.left) / c.width) * w, ((e.clientY - c.top) / c.height) * h];
};
let ultimo = null, camino = 0, vaiven = 0, lado = 0;
lienzo.addEventListener("pointerdown", (e) => {
  if (!motor) return;
  ultimo = donde(e);
  if (radio > 0) motor.toca(...ultimo);
  escena.toco?.(...ultimo);
});
addEventListener("pointerup", (e) => { if (e.pointerType !== "mouse") ultimo = null; });
lienzo.addEventListener("pointermove", (e) => {
  if (!motor || !radio) return;
  const p = donde(e);
  if (ultimo) {
    const [dx, dy] = [p[0] - ultimo[0], p[1] - ultimo[1]];
    motor.dedo(...p, dx, dy);
    camino += Math.hypot(dx, dy) / w;
    // de un lado a otro, rápido y sin soltar: también es agitarlo
    if (e.buttons && Math.abs(dx) > w * 0.012 && Math.sign(dx) !== lado) {
      lado = Math.sign(dx);
      vaiven += 1;
    }
  }
  ultimo = p;
});
let agitado = 0, sensor = false;
addEventListener("devicemotion", (e) => {
  const a = e.acceleration, g = e.accelerationIncludingGravity;
  if (!motor || !radio) return;
  if (g?.x != null) motor.suelo(-g.x / 9.81 + (a?.x ?? 0) / 9.81, g.y / 9.81 - (a?.y ?? 0) / 9.81);
  if (a?.x != null) {
    sensor = true;
    motor.acelera(a.x, -a.y);
    if (Math.hypot(a.x, a.y) > 8) agitado += 1;
  }
});

// ── el disfraz ──

/**
 * Le mandaron una imagen: va cargando, y no se puede abrir. Luego se le
 * cae una letra, otra… cada vez que toca, más. Unas forman su nombre antes de
 * caer. Queda la «o».
 */
async function disfraz() {
  const caja = $("#error");
  // (la imagen va cargando, se aclara un poco… y no)
  await espera(5200);
  $("#foto").hidden = true;
  $("#fallo").hidden = false;
  const letras = [];
  const parte = (nodo) => {
    for (const n of [...nodo.childNodes]) {
      if (n.nodeType !== 3) { parte(n); continue; }
      const f = document.createDocumentFragment();
      for (const p of n.textContent.split(/(\s+)/)) {
        if (!p.trim()) { f.append(p ? " " : ""); continue; }
        const palabra = document.createElement("span");
        palabra.className = "palabra";
        for (const c of p) {
          const l = document.createElement("span");
          l.className = "letra";
          l.textContent = c;
          palabra.append(l);
          letras.push(l);
        }
        f.append(palabra);
      }
      n.replaceWith(f);
    }
  };
  parte($("#fallo"));
  const semillita = caja.querySelector("i .letra");
  semillita.classList.add("semilla");
  // las que van a formar su nombre, sacadas del mismo mensaje
  const firma = [];
  for (const c of "dany<3") firma.push(letras.find((l) => l.textContent === c && l.closest(/[<3]/.test(c) ? ".dato" : "p:not(.codigo)") && !firma.includes(l)));
  const piso = innerHeight;
  const hojas = letras.filter((l) => l !== semillita && !firma.includes(l)).map((l) => {
    const c = l.getBoundingClientRect();
    return { l, x0: c.left + c.width / 2, y0: c.top + c.height / 2, x: 0, y: 0, v: 0, g: 0, fase: Math.random() * 6.3, lado: Math.random() * 2 - 1, cae: Infinity, fondo: piso - c.bottom + 2 - Math.random() ** 2 * 26 };
  });
  const c = semillita.getBoundingClientRect();
  const aqui = [c.left + c.width / 2, c.top + c.height * 0.56];
  const cajas = firma.map((l) => l.getBoundingClientRect());
  const hueco = 6; // entre el nombre y el corazón
  let izq = (innerWidth - hueco - cajas.reduce((s, b) => s + b.width, 0)) / 2;
  const nombre = firma.map((l, i) => {
    const b = cajas[i], ancho = b.width;
    izq += ancho + (i === 4 ? hueco : 0);
    // (dónde está, y cuánto le falta para llegar a su lugar en el nombre)
    return { l, dx: izq - ancho / 2 - (b.left + b.width / 2), dy: innerHeight * 0.46 - (b.top + b.height / 2), fase: i * 1.7, cy: 0, v: 0, fondo: piso - innerHeight * 0.46 - b.height / 2 + 2 - Math.random() ** 2 * 20 };
  });
  /** Se juntan a media caída, brillan poquito, y siguen cayendo */
  const firmar = (s, dt) => nombre.forEach((n, i) => {
    const f = Math.min(1, Math.max(0, (s - 0.4 - i * 0.09) / 2.5)), q = f * f * (3 - 2 * f), suelta = 1 - q;
    n.l.classList.toggle("firma", s > 3.3 && s < 4.5);
    // (ya en el piso, ahí se queda)
    if (n.cy >= n.fondo) return;
    const cae = s - 4.4 - i * 0.16;
    if (cae > 0) {
      n.v = Math.min(n.v + 420 * dt, 260);
      n.cy = Math.min(n.fondo, n.cy + n.v * dt);
    }
    const mece = Math.sin(s * 2.3 + n.fase), libre = Math.min(1, Math.max(0, cae));
    const x = n.dx * q + mece * 34 * (suelta * Math.min(1, f * 6) + libre * 0.8);
    const y = n.dy * q + Math.sin(f * Math.PI) * 70 + n.cy;
    n.l.style.transform = `translate(${x}px, ${y}px) rotate(${Math.cos(s * 2.3 + n.fase) * 32 * (suelta * Math.min(1, f * 6) + libre)}deg)`;
  });
  let t = 0, previo = 0, toco = Infinity, toques = 0;
  // unas pocas se sueltan solas, para que dé curiosidad
  const sueltas = [...hojas].sort(() => Math.random() - 0.5);
  [4.5, 7.5, 9.5, 11, 12.2, 13.2, 14, 14.6].forEach((s, i) => { sueltas[i].cae = s; });
  const todas = (x, y) => {
    if (toco < Infinity) return;
    toques += 1;
    if (toques < 3 && t < 16) {
      // las primeras veces solo se sueltan las que están cerca
      const cerca = hojas.filter((h) => h.cae > t).sort((a, b) => Math.hypot(a.x0 - x, a.y0 - y) - Math.hypot(b.x0 - x, b.y0 - y));
      cerca.slice(0, toques * 7).forEach((h, i) => { h.cae = Math.min(h.cae, t + i * 0.13); });
      return;
    }
    toco = t;
    for (const h of hojas) h.cae = Math.min(h.cae, t + Math.hypot(h.x0 - x, h.y0 - y) / 190 + Math.random() * 1.6);
    caja.classList.add("noche");
    $("meta[name=theme-color]").content = "#000";
  };
  caja.addEventListener("pointerdown", (e) => todas(e.clientX, e.clientY));
  return new Promise((fin) => {
    const paso = (ahora) => {
      const dt = previo ? Math.min(0.05, (ahora - previo) / 1000) : 0;
      previo = ahora;
      t += dt;
      if (t > 16) todas(innerWidth / 2, innerHeight * 0.3);
      for (const h of hojas) {
        if (t < h.cae || h.y >= h.fondo) continue;
        // como una hoja: baja despacio, meciéndose
        h.v = Math.min(h.v + 420 * dt, 215 + 60 * h.lado);
        h.y = Math.min(h.fondo, h.y + h.v * dt * (0.75 + 0.25 * Math.sin(t * 3.4 + h.fase)));
        h.x += (Math.cos(t * 2.3 + h.fase) * 44 + h.lado * 14) * dt;
        h.g += (Math.sin(t * 2.3 + h.fase) * 95 + h.lado * 45) * dt;
        h.l.style.transform = `translate(${h.x}px, ${h.y}px) rotate(${h.g}deg)`;
      }
      if (toco < Infinity) firmar(t - toco, dt);
      // la «o» se va a donde espera la semilla
      const f = Math.min(1, Math.max(0, (t - toco - 5.6) / 3.2)), s = f * f * (3 - 2 * f);
      if (f > 0) {
        const r = lienzo.getBoundingClientRect();
        const alla = [r.left + r.width / 2, r.top + r.height * 0.42];
        semillita.style.transform = `translate(${(alla[0] - aqui[0]) * s}px, ${(alla[1] - aqui[1]) * s}px) scale(${1 - 0.6 * s})`;
      }
      if (f < 1) return requestAnimationFrame(paso);
      fin();
    };
    requestAnimationFrame(paso);
  });
}
/** Se quita el disfraz, ya con la semilla encendida debajo. Las letras se quedan en el piso. */
function destapa() {
  document.title = "Un sauce para ti";
  $("link[rel=icon]").href = "icono.png";
  $("meta[name=theme-color]").content = "#000";
  const caja = $("#error");
  caja.style.pointerEvents = "none";
  if (visto) return caja.remove();
  caja.querySelector(".semilla").animate({ opacity: [1, 0] }, { duration: 1400, fill: "forwards" });
}
/** Las letras del piso se van cuando crece el sauce */
function barre() {
  const caja = $("#error");
  if (caja) caja.animate({ opacity: [1, 0] }, { duration: 2600, fill: "forwards" }).onfinish = () => caja.remove();
}

// ── la escena ──

/** Las palabras salen como el árbol: letras al azar que se van acomodando */
let turno = 0;
async function di(texto) {
  const yo = ++turno;
  dice.setAttribute("aria-label", texto);
  if (!calma) {
    for (let i = 0; i <= 14 && yo === turno; i++) {
      dice.textContent = [...texto].map((c, j) => (c === " " || c === "\n" || j / texto.length < i / 14 ? c : "/\\|{}()*o:;~="[(Math.random() * 14) | 0] ?? ".")).join("");
      await espera(45);
    }
  }
  if (yo === turno) dice.textContent = texto;
}
let escena = {};
/** Espera a que `listo()` sea cierto; si tarda, sale un botón para no quedarse atorado */
function hasta(listo, texto, tarde = 12) {
  return new Promise((fin) => {
    const de = reloj;
    const ya = () => { escena = {}; ayuda.hidden = true; fin(); };
    ayuda.onclick = ya;
    ayuda.textContent = texto;
    escena.cada = () => {
      if (listo()) ya();
      else if (reloj - de > tarde) ayuda.hidden = false;
    };
  });
}

let fuera = false;
async function historia() {
  const sigue = () => { if (fuera) throw "saltó"; };
  document.body.dataset.escena = "semilla";
  radio = 0;
  crece = null;
  // la semilla cuelga del aire, y se mece
  let cae = null;
  const pie = [motor.pie(0), motor.pie(1)];
  const nace = reloj;
  setTimeout(() => { if (!cae) di("Esto es para ti.\nToca para plantarlo."); }, 2200);
  await new Promise((fin) => {
    escena = {
      toco: () => { cae ??= [reloj, semilla[0], semilla[1]]; di(""); },
      cada: () => {
        if (!cae) {
          semilla = [w / 2 + Math.sin((reloj - nace) * 1.1) * w * 0.05, h * 0.42 + Math.sin((reloj - nace) * 1.7) * h * 0.008, (0.8 + 0.2 * Math.sin(reloj * 2.4)) * Math.min(1, (reloj - nace) / 1.2)];
          return;
        }
        const f = Math.min(1, (reloj - cae[0]) / 1.5);
        semilla = [cae[1] + (pie[0] - cae[1]) * f + Math.sin(f * 9) * w * 0.05 * (1 - f), cae[2] + (pie[1] - cae[2]) * f * f, 1];
        if (f === 1) fin();
      },
    };
    lienzo.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") escena.toco?.(); };
  });
  escena = {};
  sigue();
  navigator.vibrate?.(25);
  await espera(500);
  document.body.dataset.escena = "crece";
  barre();
  brota(7);
  semilla = [0, 0, 0];
  await espera(calma ? 800 : 6200);
  sigue();

  camino = 0;
  di("Pasa el dedo por las ramas.".replace("dedo", tactil ? "dedo" : "mouse"));
  await hasta(() => camino > 2.4, "seguir");
  sigue();
  di("");
  await espera(1200);
  sigue();

  agitado = vaiven = 0;
  const conSensor = tactil && sensor;
  di(conSensor ? "Ahora agita el teléfono." : "Ahora agítalo: arrastra rápido\nde un lado a otro.");
  await hasta(() => (conSensor && agitado > 9) || vaiven > 5, "agitarlo por mí", 9);
  sigue();
  if (agitado <= 9) motor.sacude();
  di("");
  await espera(3200);
  sigue();

  di("Viene alguien que conoces.");
  motor.bashi();
  escena = { cada: () => motor.bashi() };
  while (!motor.dato(8) && !fuera) await espera(100);
  sigue();
  const antes = motor.dato(7);
  di("Acaríciala.");
  const listo = hasta(() => motor.dato(7) > antes, "seguir", 14);
  const mira = escena.cada;
  escena.cada = () => { motor.bashi(); mira(); };
  // (es chiquita: basta con tocar cerca)
  escena.toco = (x, y) => {
    const b = [motor.sitio(0), motor.sitio(1)];
    if (Math.hypot(x - b[0], y - b[1]) < w * 0.17) motor.toca(...b);
  };
  await listo;
  sigue();
  if (motor.dato(7) > antes) navigator.vibrate?.([18, 90, 18]);
  di("");
  await espera(2600);
  sigue();
  termina();
}

function termina() {
  barre();
  fuera = true;
  turno++;
  escena = {};
  semilla = [0, 0, 0];
  ayuda.hidden = true;
  document.body.dataset.escena = "final";
  $("#final").hidden = false;
  try { localStorage.setItem("sauce", "plantado"); } catch { /* sin memoria: empieza de cero */ }
}

$("#otra").onclick = () => {
  scrollTo(0, 0);
  $("#final").hidden = true;
  if (estilo !== 2) escoge(2);
  fuera = false;
  historia().catch(tropiezo);
};
function escoge(p) {
  estilo = p;
  for (const b of $("#estilos").children) b.setAttribute("aria-pressed", String(+b.dataset.p === p));
  arma();
  brota(2.6);
}
$("#estilos").onclick = (e) => {
  const p = +e.target.dataset?.p;
  if (!p || !motor) return;
  escoge(p);
  scrollTo({ top: 0, behavior: calma ? "auto" : "smooth" });
};
const tropiezo = (e) => { if (e !== "saltó") throw e; };

// en qué lo abrió
const ua = navigator.userAgent;
if (/iPhone|iPad|iPod/.test(ua)) $("#nota").textContent = "En iPhone no se puede; tiene que ser en un Android.";
else if (!/Android/.test(ua)) $("#nota").textContent = "Ábrelo desde tu teléfono, para que se quede ahí.";

const visto = document.documentElement.classList.contains("visto");
const tapado = visto ? null : disfraz();
try {
  preparaGl();
  const pide = fetch("salix.wasm");
  const quien = { pagina: { ahora: () => Date.now() / 1000 } };
  const m = await WebAssembly.instantiateStreaming(pide, quien);
  motor = m.instance.exports;
  arma();
  // las palabras usan la letra del árbol, que ya viene adentro
  const f = new FontFace("sauce", memoria(10, motor.dato(11)).slice());
  await f.load().then((x) => document.fonts.add(x), () => {});
  let quieto;
  let ancho = innerWidth, altura = innerHeight;
  addEventListener("resize", () => {
    clearTimeout(quieto);
    quieto = setTimeout(() => {
      // (la barra del navegador que se esconde no cuenta)
      if (innerWidth === ancho && Math.abs(innerHeight - altura) < 160) return;
      [ancho, altura] = [innerWidth, innerHeight];
      arma();
    }, 250);
  });
  requestAnimationFrame((t) => { antes = t; cuadro(t); });
  if (visto) { destapa(); brota(3); termina(); } else {
    await tapado;
    destapa();
    historia().catch(tropiezo);
  }
} catch (e) {
  // sin el sauce en vivo: su retrato, y directo a la descarga
  console.error(e);
  document.body.classList.add("quieto");
  await tapado;
  destapa();
  termina();
}
