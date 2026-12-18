'use strict';
/* 生成酒馆舞台的测试用插画（纯代码绘制，随 _qa 保存，不进入发布包）。
   用法：node _qa/make-stage-fixtures.js */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const OUT = path.join(__dirname, 'fixtures');
fs.mkdirSync(OUT, { recursive: true });

/* ----------------------------- 基础绘图 ----------------------------- */
function canvas(w, h) {
  return { w, h, data: new Uint8Array(w * h * 4) };
}
function setPx(c, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= c.w || y >= c.h) return;
  const i = (y * c.w + x) * 4;
  const sa = (a === undefined ? 255 : a) / 255;
  const da = c.data[i + 3] / 255;
  const outA = sa + da * (1 - sa);
  if (outA <= 0) return;
  c.data[i] = Math.round((r * sa + c.data[i] * da * (1 - sa)) / outA);
  c.data[i + 1] = Math.round((g * sa + c.data[i + 1] * da * (1 - sa)) / outA);
  c.data[i + 2] = Math.round((b * sa + c.data[i + 2] * da * (1 - sa)) / outA);
  c.data[i + 3] = Math.round(outA * 255);
}
function blend(c, x, y, r, g, b, a) { setPx(c, x, y, r, g, b, a); }

function fillRect(c, x0, y0, w, h, r, g, b, a) {
  for (let y = Math.max(0, y0); y < Math.min(c.h, y0 + h); y++) {
    for (let x = Math.max(0, x0); x < Math.min(c.w, x0 + w); x++) setPx(c, x, y, r, g, b, a);
  }
}
function gradV(c, top, bottom, alphaTop, alphaBottom) {
  for (let y = 0; y < c.h; y++) {
    const t = y / (c.h - 1);
    const r = top[0] + (bottom[0] - top[0]) * t;
    const g = top[1] + (bottom[1] - top[1]) * t;
    const b = top[2] + (bottom[2] - top[2]) * t;
    const a = (alphaTop === undefined ? 255 : alphaTop) + ((alphaBottom === undefined ? 255 : alphaBottom) - (alphaTop === undefined ? 255 : alphaTop)) * t;
    for (let x = 0; x < c.w; x++) setPx(c, x, y, r, g, b, a);
  }
}
function circle(c, cx, cy, rad, r, g, b, a) {
  const r2 = rad * rad;
  for (let y = Math.max(0, Math.floor(cy - rad)); y <= Math.min(c.h - 1, Math.ceil(cy + rad)); y++) {
    for (let x = Math.max(0, Math.floor(cx - rad)); x <= Math.min(c.w - 1, Math.ceil(cx + rad)); x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      if (dx * dx + dy * dy <= r2) setPx(c, x, y, r, g, b, a);
    }
  }
}
function softGlow(c, cx, cy, rad, r, g, b, strength) {
  const R = rad;
  for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(c.h - 1, Math.ceil(cy + R)); y++) {
    for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(c.w - 1, Math.ceil(cx + R)); x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d >= R) continue;
      const t = 1 - d / R;
      blend(c, x, y, r, g, b, Math.round(strength * t * t * 255));
    }
  }
}
function polygon(c, pts, r, g, b, a) {
  let minY = Infinity, maxY = -Infinity;
  for (const p of pts) { if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1]; }
  for (let y = Math.max(0, Math.ceil(minY)); y <= Math.min(c.h - 1, Math.floor(maxY)); y++) {
    const xs = [];
    for (let i = 0; i < pts.length; i++) {
      const a1 = pts[i], b1 = pts[(i + 1) % pts.length];
      if ((a1[1] <= y && b1[1] > y) || (b1[1] <= y && a1[1] > y)) {
        const t = (y - a1[1]) / (b1[1] - a1[1]);
        xs.push(a1[0] + t * (b1[0] - a1[0]));
      }
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let x = Math.max(0, Math.ceil(xs[k])); x <= Math.min(c.w - 1, Math.floor(xs[k + 1])); x++) setPx(c, x, y, r, g, b, a);
    }
  }
}
function line(c, x0, y0, x1, y1, r, g, b, a, width) {
  const w = width || 1;
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
    const rr = Math.max(0, (w - 1) / 2);
    for (let yy = Math.floor(y - rr); yy <= Math.ceil(y + rr); yy++) {
      for (let xx = Math.floor(x - rr); xx <= Math.ceil(x + rr); xx++) {
        if ((xx - x) * (xx - x) + (yy - y) * (yy - y) <= rr * rr + 0.5) setPx(c, xx, yy, r, g, b, a);
      }
    }
  }
}
function rng(seed) {
  let s = seed >>> 0;
  return function () {
    s |= 0; s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ----------------------------- PNG 编码 ----------------------------- */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4); crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}
function encodePNG(c) {
  const raw = Buffer.alloc((c.w * 4 + 1) * c.h);
  for (let y = 0; y < c.h; y++) {
    raw[y * (c.w * 4 + 1)] = 0;
    Buffer.from(c.data.buffer, c.data.byteOffset + y * c.w * 4, c.w * 4).copy(raw, y * (c.w * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(c.w, 0); ihdr.writeUInt32BE(c.h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}
function save(name, c) {
  const buf = encodePNG(c);
  fs.writeFileSync(path.join(OUT, name), buf);
  console.log(name, c.w + 'x' + c.h, buf.length + ' bytes');
}

/* ----------------------------- 夜空小岛（背景） ----------------------------- */
function starField(c, count, seed, maxY) {
  const r = rng(seed);
  for (let i = 0; i < count; i++) {
    const x = Math.floor(r() * c.w);
    const y = Math.floor(r() * (maxY || c.h));
    const size = r() < 0.82 ? 1 : 2;
    const a = 60 + Math.floor(r() * 150);
    fillRect(c, x, y, size, size, 244, 232, 196, a);
  }
}
function sea(c, horizon, top, bottom) {
  for (let y = horizon; y < c.h; y++) {
    const t = (y - horizon) / (c.h - horizon);
    const r = top[0] + (bottom[0] - top[0]) * t;
    const g = top[1] + (bottom[1] - top[1]) * t;
    const b = top[2] + (bottom[2] - top[2]) * t;
    for (let x = 0; x < c.w; x++) setPx(c, x, y, r, g, b, 255);
  }
}
function makeBackground() {
  const c = canvas(1600, 900);
  gradV(c, [6, 20, 28], [24, 58, 56], 255, 255);
  starField(c, 360, 11, 560);
  // 月亮与光晕
  softGlow(c, 1220, 210, 300, 236, 214, 160, 0.10);
  softGlow(c, 1220, 210, 150, 240, 222, 176, 0.20);
  circle(c, 1220, 210, 72, 240, 228, 194, 255);
  circle(c, 1192, 188, 61, 6, 20, 28, 70);
  // 远山
  polygon(c, [[0, 590], [160, 545], [330, 575], [520, 500], [700, 560], [900, 512], [1120, 560], [1330, 505], [1600, 570], [1600, 900], [0, 900]], 9, 32, 36, 255);
  // 前方的岛与灯塔
  polygon(c, [[0, 640], [260, 610], [470, 630], [700, 604], [980, 626], [1240, 598], [1600, 630], [1600, 900], [0, 900]], 7, 26, 31, 255);
  // 灯塔
  polygon(c, [[1112, 626], [1108, 452], [1142, 452], [1138, 626]], 18, 38, 40, 255);
  polygon(c, [[1100, 460], [1125, 428], [1150, 460]], 20, 42, 44, 255);
  fillRect(c, 1114, 470, 22, 24, 248, 214, 140, 220);
  softGlow(c, 1125, 480, 80, 250, 210, 140, 0.35);
  line(c, 1125, 480, 1500, 420, 250, 220, 150, 34, 26);
  line(c, 1125, 480, 750, 420, 250, 220, 150, 24, 22);
  // 海面
  sea(c, 700, [12, 40, 46], [6, 20, 26]);
  const r = rng(77);
  for (let i = 0; i < 90; i++) {
    const y = 705 + Math.floor(r() * 190);
    const x = Math.floor(r() * 1600);
    const len = 10 + Math.floor(r() * 90);
    fillRect(c, x, y, len, 1, 200, 210, 196, 14 + Math.floor(r() * 30));
  }
  for (let i = 0; i < 14; i++) {
    const y = 712 + i * 13;
    const w = 46 - i * 2;
    fillRect(c, 1220 - w, y, w * 2, 2, 244, 226, 178, 70 - i * 3);
  }
  // 近景码头与灯
  polygon(c, [[0, 830], [360, 810], [420, 900], [0, 900]], 4, 17, 21, 255);
  polygon(c, [[1180, 900], [1280, 846], [1600, 828], [1600, 900]], 4, 17, 21, 255);
  fillRect(c, 300, 780, 6, 86, 5, 20, 22, 255);
  fillRect(c, 280, 768, 46, 18, 16, 26, 24, 255);
  softGlow(c, 303, 790, 120, 240, 190, 110, 0.22);
  circle(c, 303, 778, 7, 252, 210, 130, 255);
  starField(c, 26, 5, 420);
  save('stage-bg.png', c);
}

/* ----------------------------- 夜潮灯塔（CG） ----------------------------- */
function makeCG() {
  const c = canvas(1600, 900);
  gradV(c, [8, 16, 30], [34, 56, 62], 255, 255);
  // 云层
  const r = rng(23);
  for (let i = 0; i < 24; i++) {
    const x = Math.floor(r() * 1700) - 50, y = Math.floor(r() * 360) + 20;
    const rx = 120 + Math.floor(r() * 200), ry = 24 + Math.floor(r() * 46);
    softGlow(c, x, y, rx, 46, 64, 76, 0.10);
    circle(c, x, y, ry, 20, 32, 44, 40);
  }
  starField(c, 140, 3, 460);
  // 落月
  softGlow(c, 320, 430, 420, 240, 214, 160, 0.14);
  circle(c, 320, 430, 120, 242, 228, 190, 255);
  circle(c, 280, 395, 100, 10, 22, 32, 60);
  // 海
  sea(c, 560, [16, 38, 48], [5, 14, 20]);
  // 峭壁
  polygon(c, [[0, 660], [160, 600], [340, 640], [520, 590], [640, 660], [600, 900], [0, 900]], 10, 16, 22, 255);
  // 废墟塔
  const tower = [[650, 900], [664, 520], [700, 500], [704, 440], [742, 440], [748, 506], [790, 530], [804, 900]];
  polygon(c, tower, 22, 28, 34, 255);
  polygon(c, [[700, 500], [724, 430], [748, 506]], 28, 32, 38, 255);
  fillRect(c, 706, 470, 34, 40, 20, 26, 32, 255);
  fillRect(c, 712, 478, 22, 28, 250, 214, 138, 230);
  softGlow(c, 722, 492, 200, 250, 206, 128, 0.35);
  line(c, 722, 492, 1600, 360, 250, 214, 138, 46, 34);
  line(c, 722, 492, 0, 520, 250, 214, 138, 26, 26);
  // 海浪
  for (let i = 0; i < 26; i++) {
    const y = 640 + i * 9;
    const x = Math.floor(r() * 1500);
    const len = 60 + Math.floor(r() * 160);
    fillRect(c, x, y, len, 2, 190, 206, 198, 18 + Math.floor(r() * 26));
  }
  // 前景礁石与船
  polygon(c, [[0, 900], [0, 800], [180, 830], [330, 900]], 6, 12, 18, 255);
  polygon(c, [[1060, 900], [1140, 840], [1290, 852], [1380, 820], [1600, 872], [1600, 900]], 6, 12, 18, 255);
  polygon(c, [[880, 760], [1010, 760], [990, 790], [900, 790]], 30, 28, 24, 255);
  line(c, 944, 760, 944, 668, 14, 20, 24, 255, 4);
  polygon(c, [[944, 676], [1000, 744], [944, 744]], 48, 44, 34, 255);
  softGlow(c, 720, 760, 120, 250, 200, 120, 0.14);
  save('stage-cg.png', c);
}

/* ----------------------------- 立绘 ----------------------------- */
function heroPortrait() {
  const c = canvas(600, 900);
  // 披风主体
  polygon(c, [[302, 290], [390, 318], [470, 470], [510, 900], [92, 900], [128, 520], [208, 326]], 22, 47, 48, 255);
  polygon(c, [[302, 290], [390, 318], [430, 400], [400, 440], [340, 350], [300, 340]], 30, 62, 60, 255);
  polygon(c, [[208, 326], [140, 470], [110, 700], [170, 600], [230, 420]], 16, 36, 38, 255);
  // 里面的衣服
  polygon(c, [[260, 400], [344, 400], [360, 900], [246, 900]], 34, 40, 44, 255);
  polygon(c, [[250, 610], [356, 610], [362, 650], [244, 650]], 172, 138, 76, 255); // 腰带
  circle(c, 300, 630, 12, 238, 214, 158, 255);
  // 披风边缘暖光
  line(c, 210, 330, 130, 520, 236, 202, 138, 150, 5);
  line(c, 130, 520, 96, 900, 236, 202, 138, 80, 4);
  line(c, 390, 318, 470, 470, 236, 202, 138, 120, 4);
  // 头与兜帽
  polygon(c, [[300, 110], [378, 150], [398, 246], [360, 300], [300, 316], [240, 300], [202, 246], [222, 150]], 18, 39, 42, 255);
  circle(c, 300, 222, 58, 232, 200, 164, 255);
  polygon(c, [[248, 176], [300, 128], [352, 176], [340, 200], [300, 168], [260, 200]], 18, 39, 42, 255);
  polygon(c, [[252, 210], [262, 160], [278, 196], [292, 150], [306, 196], [322, 160], [338, 214], [342, 290], [258, 290]], 160, 116, 72, 255); // 长发
  polygon(c, [[272, 250], [284, 248], [282, 258], [270, 258]], 40, 34, 30, 255);
  polygon(c, [[314, 250], [326, 248], [330, 258], [318, 258]], 40, 34, 30, 255);
  // 围巾
  polygon(c, [[238, 306], [362, 306], [374, 356], [300, 380], [226, 356]], 150, 56, 46, 255);
  line(c, 282, 330, 268, 500, 122, 40, 34, 255, 18);
  // 剑
  line(c, 470, 400, 520, 860, 210, 220, 222, 255, 16);
  line(c, 466, 400, 518, 860, 244, 236, 214, 140, 4);
  polygon(c, [[430, 392], [508, 372], [514, 400], [436, 420]], 150, 126, 80, 255);
  circle(c, 474, 394, 14, 236, 208, 146, 255);
  softGlow(c, 300, 220, 170, 250, 224, 168, 0.10);
  save('stage-hero.png', c);
}
function innkeeperPortrait() {
  const c = canvas(600, 900);
  // 圆润身体
  polygon(c, [[300, 300], [400, 320], [452, 440], [462, 900], [138, 900], [148, 440], [200, 320]], 68, 46, 34, 255);
  polygon(c, [[222, 380], [378, 380], [370, 620], [230, 620]], 224, 208, 176, 255); // 围裙
  polygon(c, [[222, 380], [250, 340], [350, 340], [378, 380]], 236, 222, 192, 255);
  line(c, 222, 380, 230, 620, 240, 226, 198, 255, 5);
  line(c, 378, 380, 370, 620, 240, 226, 198, 255, 5);
  // 头
  circle(c, 300, 230, 74, 224, 182, 138, 255);
  polygon(c, [[226, 196], [252, 148], [300, 134], [348, 150], [374, 196], [360, 176], [300, 160], [240, 176]], 150, 134, 112, 255); // 帽子
  polygon(c, [[236, 232], [244, 294], [264, 296], [258, 246], [270, 300], [288, 300], [282, 244], [300, 322], [318, 244], [326, 300], [344, 300], [352, 238], [360, 296], [376, 296], [366, 226], [300, 250]], 236, 230, 212, 255); // 胡须
  // 眼睛
  circle(c, 278, 226, 5, 36, 30, 26, 255);
  circle(c, 322, 226, 5, 36, 30, 26, 255);
  circle(c, 300, 252, 13, 196, 128, 98, 255); // 鼻子
  // 手和灯
  circle(c, 446, 560, 34, 224, 182, 138, 255);
  polygon(c, [[430, 600], [462, 600], [478, 690], [414, 690]], 34, 38, 34, 255);
  fillRect(c, 438, 620, 16, 42, 250, 214, 130, 255);
  softGlow(c, 446, 652, 130, 250, 200, 110, 0.28);
  // 提灯柄
  line(c, 446, 600, 446, 618, 200, 190, 160, 255, 5);
  line(c, 446, 618, 438, 628, 200, 190, 160, 255, 4);
  // 围巾
  polygon(c, [[224, 300], [376, 300], [386, 344], [300, 360], [214, 344]], 96, 62, 44, 255);
  save('stage-npc.png', c);
}

makeBackground();
makeCG();
heroPortrait();
innkeeperPortrait();
