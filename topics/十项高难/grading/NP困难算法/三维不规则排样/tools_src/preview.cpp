// preview.exe [placement_file] [--out DIR] [--z z1,z2,...] [--size PX]
// Renders a placement of the 3D irregular strip packing task to PNG images:
// four oblique views, front / side / top views, and horizontal sections.
#include "common.h"

#include <zlib.h>

// ======================================================================
// Image + PNG
// ======================================================================
struct RGB {
  uint8_t r, g, b;
};
struct Img {
  int w, h;
  std::vector<uint8_t> p;
  Img(int W, int H, RGB bg) : w(W), h(H), p((size_t)W * H * 3) {
    for (size_t i = 0; i < (size_t)W * H; ++i) { p[3 * i] = bg.r; p[3 * i + 1] = bg.g; p[3 * i + 2] = bg.b; }
  }
  void set(int x, int y, RGB c) {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    uint8_t* q = &p[3 * ((size_t)y * w + x)];
    q[0] = c.r; q[1] = c.g; q[2] = c.b;
  }
  void blend(int x, int y, RGB c, double a) {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    uint8_t* q = &p[3 * ((size_t)y * w + x)];
    q[0] = (uint8_t)(q[0] + (c.r - q[0]) * a);
    q[1] = (uint8_t)(q[1] + (c.g - q[1]) * a);
    q[2] = (uint8_t)(q[2] + (c.b - q[2]) * a);
  }
  void scale(int x, int y, double f) {
    uint8_t* q = &p[3 * ((size_t)y * w + x)];
    for (int k = 0; k < 3; ++k) q[k] = (uint8_t)(q[k] * f);
  }
};

static void putU32(std::string& s, uint32_t v) {
  s += (char)(v >> 24); s += (char)(v >> 16); s += (char)(v >> 8); s += (char)v;
}
static void pngChunk(std::string& out, const char* type, const std::string& data) {
  putU32(out, (uint32_t)data.size());
  std::string td = std::string(type, 4) + data;
  out += td;
  putU32(out, (uint32_t)crc32(0, (const Bytef*)td.data(), (uInt)td.size()));
}
static bool writePng(const std::wstring& path, const Img& im) {
  std::string raw;
  raw.reserve((size_t)(im.w * 3 + 1) * im.h);
  for (int y = 0; y < im.h; ++y) {
    raw += '\0';
    raw.append((const char*)&im.p[(size_t)y * im.w * 3], (size_t)im.w * 3);
  }
  uLongf cl = compressBound((uLong)raw.size());
  std::string comp(cl, '\0');
  if (compress2((Bytef*)&comp[0], &cl, (const Bytef*)raw.data(), (uLong)raw.size(), 6) != Z_OK) return false;
  comp.resize(cl);
  static const char sig[8] = {(char)0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'};
  std::string png(sig, 8), ihdr;
  putU32(ihdr, im.w);
  putU32(ihdr, im.h);
  ihdr += (char)8; ihdr += (char)2; ihdr += '\0'; ihdr += '\0'; ihdr += '\0';
  pngChunk(png, "IHDR", ihdr);
  pngChunk(png, "IDAT", comp);
  pngChunk(png, "IEND", "");
  return writeFile(path, png);
}

// ======================================================================
// 5x7 bitmap font (upper case; lower case is drawn as upper case)
// ======================================================================
struct Glyph {
  char c;
  const char* rows;  // 7 rows x 5 columns, '#' = ink
};
static const Glyph kFont[] = {
  {'A', ".###.#...##...#######...##...##...#"}, {'B', "####.#...##...#####.#...##...#####."},
  {'C', ".###.#...##....#....#....#...#.###."}, {'D', "####.#...##...##...##...##...#####."},
  {'E', "######....#....####.#....#....#####"}, {'F', "######....#....####.#....#....#...."},
  {'G', ".###.#...##....#.####...##...#.####"}, {'H', "#...##...##...#######...##...##...#"},
  {'I', ".###...#....#....#....#....#...###."}, {'J', "..###...#....#....#....#.#..#..##.."},
  {'K', "#...##..#.#.#..##...#.#..#..#.#...#"}, {'L', "#....#....#....#....#....#....#####"},
  {'M', "#...###.###.#.##.#.##...##...##...#"}, {'N', "#...##...###..##.#.##..###...##...#"},
  {'O', ".###.#...##...##...##...##...#.###."}, {'P', "####.#...##...#####.#....#....#...."},
  {'Q', ".###.#...##...##...##.#.##..#..##.#"}, {'R', "####.#...##...#####.#.#..#..#.#...#"},
  {'S', ".#####....#.....###.....#....#####."}, {'T', "#####..#....#....#....#....#....#.."},
  {'U', "#...##...##...##...##...##...#.###."}, {'V', "#...##...##...##...##...#.#.#...#.."},
  {'W', "#...##...##...##.#.##.#.##.#..#.#.."}, {'X', "#...##...#.#.#...#...#.#.#...##...#"},
  {'Y', "#...##...#.#.#...#....#....#....#.."}, {'Z', "#####....#...#...#...#...#....#####"},
  {'0', ".###.#...##..###.#.###..##...#.###."}, {'1', "..#...##....#....#....#....#...###."},
  {'2', ".###.#...#....#...#...#...#...#####"}, {'3', "#####...#...#.....#.....##...#.###."},
  {'4', "...#...##..#.#.#..#.#####...#....#."}, {'5', "######....####.....#....##...#.###."},
  {'6', "..##..#...#....####.#...##...#.###."}, {'7', "#####....#...#...#...#....#....#..."},
  {'8', ".###.#...##...#.###.#...##...#.###."}, {'9', ".###.#...##...#.####....#...#..##.."},
  {'.', "..........................##...##.."}, {',', "....................##....#...#...."},
  {':', ".....##...##.........##...##......."}, {'%', "##...##..#...#...#...#...#..##...##"},
  {'=', "..........#####.....#####.........."}, {'-', "...............#####..............."},
  {'+', ".......#....#..#####..#....#......."}, {'/', ".........#...#...#...#...#........."},
  {'(', "...#...#...#....#....#.....#.....#."}, {')', ".#.....#.....#....#....#...#...#..."},
  {'*', ".......#..#.#.#.###.#.#.#..#......."}, {'<', "...#...#...#...#.....#.....#.....#."},
  {'>', ".#.....#.....#.....#...#...#...#..."}, {'_', "..............................#####"},
  {'[', ".###..#....#....#....#....#....###."}, {']', ".###....#....#....#....#....#..###."},
  {'#', ".#.#..#.#.#####.#.#.#####.#.#..#.#."}, {'!', "..#....#....#....#....#.........#.."},
  {'?', ".###.#...#....#...#...#.........#.."}, {'\'', "..#....#...#......................."},
  {' ', "..................................."},
};
static const char* glyphRows(char c) {
  if (c >= 'a' && c <= 'z') c = (char)(c - 'a' + 'A');
  for (auto& g : kFont)
    if (g.c == c) return g.rows;
  return glyphRows('?');
}
static int textWidth(const std::string& s, int sc) { return (int)s.size() * 6 * sc; }
static void drawText(Img& im, int x, int y, const std::string& s, int sc, RGB col) {
  for (int pass = 0; pass < 2; ++pass) {  // pass 0: dark shadow, pass 1: text
    RGB c = pass ? col : RGB{0, 0, 0};
    int off = pass ? 0 : std::max(1, sc / 2);
    for (size_t i = 0; i < s.size(); ++i) {
      const char* r = glyphRows(s[i]);
      for (int gy = 0; gy < 7; ++gy)
        for (int gx = 0; gx < 5; ++gx)
          if (r[gy * 5 + gx] == '#')
            for (int a = 0; a < sc; ++a)
              for (int b = 0; b < sc; ++b)
                im.set(x + off + ((int)i * 6 + gx) * sc + b, y + off + gy * sc + a, c);
    }
  }
}

// ======================================================================
// Colours
// ======================================================================
static RGB hsv(double h, double s, double v) {
  h = h - std::floor(h);
  double hh = h * 6;
  int i = (int)hh;
  double f = hh - i, p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  double r, g, b;
  switch (i % 6) {
    case 0: r = v; g = t; b = p; break;
    case 1: r = q; g = v; b = p; break;
    case 2: r = p; g = v; b = t; break;
    case 3: r = p; g = q; b = v; break;
    case 4: r = t; g = p; b = v; break;
    default: r = v; g = p; b = q; break;
  }
  return {(uint8_t)(r * 255 + 0.5), (uint8_t)(g * 255 + 0.5), (uint8_t)(b * 255 + 0.5)};
}
static RGB partColor(long long id) {
  uint64_t x = (uint64_t)id * 0x9E3779B97F4A7C15ull + 0x632BE59BD9B4E019ull;
  x ^= x >> 31; x *= 0xBF58476D1CE4E5B9ull; x ^= x >> 27; x *= 0x94D049BB133111EBull; x ^= x >> 31;
  double h = 0.07 + 0.86 * ((x & 0xffff) / 65536.0);  // keep clear of pure red (= overlap in sections)
  double s = 0.40 + 0.30 * (((x >> 16) & 0xff) / 255.0);
  double v = 0.78 + 0.20 * (((x >> 24) & 0xff) / 255.0);
  return hsv(h, s, v);
}
static const RGB kBg{26, 28, 34}, kSecEmpty{52, 54, 60}, kSecOutside{20, 21, 25}, kRed{235, 30, 30},
    kFrame{205, 208, 218}, kCur{255, 170, 50}, kText{235, 237, 245};

// ======================================================================
// Scene
// ======================================================================
struct Obj {
  long long id;
  int entry;
  RGB col;
  std::vector<V3> w;    // world triangles
  std::vector<int> fid; // face (plane) id per triangle, for crease lines
};

static std::string fnum(double x, int dec) { return fmt("%.*f", dec, x); }

struct Cam {
  V3 r, u, f;
  double s = 1, ox = 0, oy = 0;
  void sp(const V3& p, double& x, double& y, double& z) const {
    x = ox + dot(p, r) * s;
    y = oy - dot(p, u) * s;
    z = dot(p, f);
  }
};

static void drawLine3(Img& im, const Cam& c, const std::vector<float>& zb, double bias, const V3& a, const V3& b,
                      RGB col, int thick) {
  double x0, y0, z0, x1, y1, z1;
  c.sp(a, x0, y0, z0);
  c.sp(b, x1, y1, z1);
  int n = (int)std::ceil(std::max(std::fabs(x1 - x0), std::fabs(y1 - y0)) * 2) + 1;
  int lx = INT32_MIN, ly = INT32_MIN;
  for (int k = 0; k <= n; ++k) {
    double t = (double)k / n;
    int px = (int)std::floor(x0 + (x1 - x0) * t), py = (int)std::floor(y0 + (y1 - y0) * t);
    if (px == lx && py == ly) continue;
    lx = px; ly = py;
    double z = z0 + (z1 - z0) * t;
    for (int dy = 0; dy < thick; ++dy)
      for (int dx = 0; dx < thick; ++dx) {
        int X = px + dx - thick / 2, Y = py + dy - thick / 2;
        if (X < 0 || Y < 0 || X >= im.w || Y >= im.h) continue;
        bool vis = z <= zb[(size_t)Y * im.w + X] + bias;
        im.blend(X, Y, col, vis ? 1.0 : 0.28);
      }
  }
}

struct ViewDef {
  std::string file, title;
  V3 f, up;
  bool markers;  // draw height marker labels
};

static Img renderView(const std::vector<Obj>& objs, const Instance& I, double H, const ViewDef& vd, int size) {
  const int sc = std::max(1, size / 512);
  Img im(size, size, kBg);
  Cam c;
  c.f = normalize(vd.f);
  c.r = normalize(cross(c.f, vd.up));
  c.u = cross(c.r, c.f);
  const double Hbox = H;
  // fit: chamber box plus everything placed (clamped to a generous region around the chamber)
  AABB fitBox;
  fitBox.add({0, 0, 0});
  fitBox.add({I.W, I.D, Hbox});
  double ext = std::max(std::max(I.W, I.D), Hbox) * 0.5;
  AABB lim;
  lim.add({-ext, -ext, -ext});
  lim.add({I.W + ext, I.D + ext, Hbox + ext});
  for (auto& o : objs)
    for (auto& p : o.w)
      fitBox.add({std::min(std::max(p.x, lim.lo.x), lim.hi.x), std::min(std::max(p.y, lim.lo.y), lim.hi.y),
                  std::min(std::max(p.z, lim.lo.z), lim.hi.z)});
  double r0 = 1e300, r1 = -1e300, u0 = 1e300, u1 = -1e300;
  for (int i = 0; i < 8; ++i) {
    V3 p((i & 1) ? fitBox.hi.x : fitBox.lo.x, (i & 2) ? fitBox.hi.y : fitBox.lo.y, (i & 4) ? fitBox.hi.z : fitBox.lo.z);
    r0 = std::min(r0, dot(p, c.r)); r1 = std::max(r1, dot(p, c.r));
    u0 = std::min(u0, dot(p, c.u)); u1 = std::max(u1, dot(p, c.u));
  }
  const int top = 30 * sc, margin = 14 * sc, bottom = 16 * sc;
  double availW = size - 2 * margin - (vd.markers ? 70 * sc : 0), availH = size - top - bottom - margin;
  c.s = std::min(availW / std::max(r1 - r0, 1e-9), availH / std::max(u1 - u0, 1e-9));
  c.ox = margin + (availW - (r1 - r0) * c.s) / 2 - r0 * c.s;
  c.oy = top + (availH - (u1 - u0) * c.s) / 2 + u1 * c.s;

  const size_t NP = (size_t)size * size;
  std::vector<float> zb(NP, 1e30f);
  std::vector<int> idb(NP, -1), fb(NP, -1);
  V3 light = normalize(-c.f + c.u * 0.8 - c.r * 0.45);
  for (size_t oi = 0; oi < objs.size(); ++oi) {
    const Obj& o = objs[oi];
    for (size_t t = 0; t < o.w.size() / 3; ++t) {
      const V3 &A = o.w[3 * t], &B = o.w[3 * t + 1], &C = o.w[3 * t + 2];
      V3 n = cross(B - A, C - A);
      double nl = len(n);
      if (!(nl > 0)) continue;
      n = n * (1.0 / nl);
      if (dot(n, c.f) >= 0) continue;  // back face
      double lam = std::max(0.0, dot(n, light));
      double sh = 0.40 + 0.60 * lam;
      RGB col{(uint8_t)std::min(255.0, o.col.r * sh), (uint8_t)std::min(255.0, o.col.g * sh),
              (uint8_t)std::min(255.0, o.col.b * sh)};
      double x[3], y[3], z[3];
      c.sp(A, x[0], y[0], z[0]);
      c.sp(B, x[1], y[1], z[1]);
      c.sp(C, x[2], y[2], z[2]);
      double area = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0]);
      if (std::fabs(area) < 1e-12) continue;
      int xa = std::max(0, (int)std::floor(std::min({x[0], x[1], x[2]})));
      int xb = std::min(size - 1, (int)std::ceil(std::max({x[0], x[1], x[2]})));
      int ya = std::max(0, (int)std::floor(std::min({y[0], y[1], y[2]})));
      int yb = std::min(size - 1, (int)std::ceil(std::max({y[0], y[1], y[2]})));
      for (int py = ya; py <= yb; ++py)
        for (int px = xa; px <= xb; ++px) {
          double cx = px + 0.5, cy = py + 0.5;
          double w0 = ((x[2] - x[1]) * (cy - y[1]) - (y[2] - y[1]) * (cx - x[1])) / area;
          double w1 = ((x[0] - x[2]) * (cy - y[2]) - (y[0] - y[2]) * (cx - x[2])) / area;
          double w2 = 1 - w0 - w1;
          if (w0 < -1e-9 || w1 < -1e-9 || w2 < -1e-9) continue;
          float zz = (float)(w0 * z[0] + w1 * z[1] + w2 * z[2]);
          size_t k = (size_t)py * size + px;
          if (zz < zb[k]) {
            zb[k] = zz;
            idb[k] = (int)oi;
            fb[k] = o.fid[t];
            im.set(px, py, col);
          }
        }
    }
  }
  // dark lines between parts and along creases
  std::vector<char> edge(NP, 0);
  for (int y = 0; y < size; ++y)
    for (int x = 0; x < size; ++x) {
      size_t k = (size_t)y * size + x;
      auto diff = [&](size_t j) { return idb[j] != idb[k] || fb[j] != fb[k]; };
      bool e = (x + 1 < size && diff(k + 1)) || (y + 1 < size && diff(k + size));
      if (e) {
        if (idb[k] >= 0) edge[k] = 1;
        if (x + 1 < size && idb[k + 1] >= 0 && diff(k + 1)) edge[k + 1] = 1;
        if (y + 1 < size && idb[k + size] >= 0 && diff(k + size)) edge[k + size] = 1;
      }
    }
  for (size_t k = 0; k < NP; ++k)
    if (edge[k]) im.scale((int)(k % size), (int)(k / size), 0.45);

  // chamber frame and height markers
  double bias = (std::max(std::max(I.W, I.D), Hbox)) * 0.002;
  const int th = std::max(1, sc);
  auto rect = [&](double z, RGB col) {
    V3 q[4] = {{0, 0, z}, {I.W, 0, z}, {I.W, I.D, z}, {0, I.D, z}};
    for (int k = 0; k < 4; ++k) drawLine3(im, c, zb, bias, q[k], q[(k + 1) % 4], col, th);
  };
  rect(0, kFrame);
  V3 base[4] = {{0, 0, 0}, {I.W, 0, 0}, {I.W, I.D, 0}, {0, I.D, 0}};
  for (auto& b : base) drawLine3(im, c, zb, bias, b, b + V3(0, 0, Hbox), kFrame, th);
  if (H > 0) rect(H, kCur);
  if (vd.markers && H > 0) {
    double bx = -1e300, by = 0, xx, yy, zz;
    for (auto& b : base) {
      c.sp(b + V3(0, 0, H), xx, yy, zz);
      if (xx > bx) { bx = xx; by = yy; }
    }
    std::string label = "H " + fnum(H, 3);
    int tx = std::min((int)bx + 6 * sc, size - textWidth(label, sc) - 2);
    drawText(im, tx, (int)by - 4 * sc, label, sc, kCur);
  }
  drawText(im, margin, 8 * sc, vd.title, sc, kText);
  drawText(im, margin, size - 12 * sc,
           fmt("%d PARTS PLACED   HEIGHT %.3f MM", (int)objs.size(), H), sc, kText);
  return im;
}

// Horizontal section at height z. Returns the image; fill / overlap fractions of the chamber floor.
static Img renderSection(const std::vector<Obj>& objs, const Instance& I, double H, double z, int idx, int size,
                         double& fill, double& over) {
  const int sc = std::max(1, size / 512);
  Img im(size, size, kSecOutside);
  const int top = 30 * sc, margin = 14 * sc, bottom = 16 * sc;
  // The odd scale factor and sub-pixel offsets keep part boundaries at round coordinates
  // from passing exactly through pixel centres (where float noise would paint them red or empty).
  double s = std::min((size - 2.0 * margin) / I.W, (size - top - bottom - margin) / I.D) * 0.999317;
  double ox = (size - I.W * s) / 2 + 0.2718, oy = top + ((size - top - bottom - margin) - I.D * s) / 2 + I.D * s + 0.1414;
  auto X = [&](double x) { return ox + x * s; };
  auto Y = [&](double y) { return oy - y * s; };
  const size_t NP = (size_t)size * size;
  std::vector<uint8_t> cnt(NP, 0);
  std::vector<int> own(NP, -1);
  struct Seg { double x0, y0, x1, y1; };
  std::vector<Seg> segs;
  std::vector<double> xs;
  for (size_t oi = 0; oi < objs.size(); ++oi) {
    const Obj& o = objs[oi];
    segs.clear();
    for (size_t t = 0; t < o.w.size(); t += 3) {
      const V3* P = &o.w[t];
      bool up[3] = {P[0].z >= z, P[1].z >= z, P[2].z >= z};  // vertices exactly at z count as above
      if (up[0] == up[1] && up[1] == up[2]) continue;
      double px[2], py[2];
      int n = 0;
      for (int k = 0; k < 3 && n < 2; ++k) {
        const V3 &a = P[k], &b = P[(k + 1) % 3];
        if (up[k] == up[(k + 1) % 3]) continue;
        double tt = (z - a.z) / (b.z - a.z);
        px[n] = X(a.x + (b.x - a.x) * tt);
        py[n] = Y(a.y + (b.y - a.y) * tt);
        ++n;
      }
      if (n == 2) segs.push_back({px[0], py[0], px[1], py[1]});
    }
    if (segs.empty()) continue;
    double ymin = 1e300, ymax = -1e300;
    for (auto& g : segs) { ymin = std::min({ymin, g.y0, g.y1}); ymax = std::max({ymax, g.y0, g.y1}); }
    int ra = std::max(0, (int)std::floor(ymin)), rb = std::min(size - 1, (int)std::ceil(ymax));
    for (int py = ra; py <= rb; ++py) {
      double yc = py + 0.5;
      xs.clear();
      for (auto& g : segs)
        if ((g.y0 <= yc && yc < g.y1) || (g.y1 <= yc && yc < g.y0))
          xs.push_back(g.x0 + (g.x1 - g.x0) * (yc - g.y0) / (g.y1 - g.y0));
      std::sort(xs.begin(), xs.end());
      for (size_t k = 0; k + 1 < xs.size(); k += 2) {  // even-odd fill
        int a = std::max(0, (int)std::ceil(xs[k] - 0.5)), b = std::min(size - 1, (int)std::ceil(xs[k + 1] - 0.5) - 1);
        for (int px = a; px <= b; ++px) {
          size_t j = (size_t)py * size + px;
          if (cnt[j] < 255) ++cnt[j];
          own[j] = (int)oi;
        }
      }
    }
  }
  size_t inC = 0, filled = 0, dbl = 0;
  for (int py = 0; py < size; ++py)
    for (int px = 0; px < size; ++px) {
      size_t j = (size_t)py * size + px;
      double wx = (px + 0.5 - ox) / s, wy = (oy - (py + 0.5)) / s;
      bool inside = wx >= 0 && wx <= I.W && wy >= 0 && wy <= I.D;
      if (inside) { ++inC; filled += cnt[j] >= 1; dbl += cnt[j] >= 2; }
      if (cnt[j] >= 2) im.set(px, py, kRed);
      else if (cnt[j] == 1) im.set(px, py, objs[own[j]].col);
      else if (inside) im.set(px, py, kSecEmpty);
    }
  // thin dark lines between different parts
  for (int py = 0; py + 1 < size; ++py)
    for (int px = 0; px + 1 < size; ++px) {
      size_t j = (size_t)py * size + px;
      if (cnt[j] != 1) continue;
      if ((cnt[j + 1] == 1 && own[j + 1] != own[j]) || (cnt[j + size] == 1 && own[j + size] != own[j]) ||
          cnt[j + 1] == 0 || cnt[j + size] == 0)
        im.scale(px, py, 0.5);
    }
  fill = inC ? (double)filled / inC : 0;
  over = inC ? (double)dbl / inC : 0;
  // chamber border
  int x0 = (int)std::floor(X(0)) - 1, x1 = (int)std::ceil(X(I.W)), y0 = (int)std::floor(Y(I.D)) - 1,
      y1 = (int)std::ceil(Y(0));
  for (int t = 0; t < sc; ++t) {
    for (int x = x0 - t; x <= x1 + t; ++x) { im.set(x, y0 - t, kFrame); im.set(x, y1 + t, kFrame); }
    for (int y = y0 - t; y <= y1 + t; ++y) { im.set(x0 - t, y, kFrame); im.set(x1 + t, y, kFrame); }
  }
  drawText(im, margin, 8 * sc,
           fmt("SECTION %d   Z = %.3f MM   FILL %.2f%%   OVERLAP %.2f%%", idx, z, 100 * fill, 100 * over), sc,
           kText);
  drawText(im, margin, size - 12 * sc,
           fmt("TOP VIEW OF THE CUT (X RIGHT, Y UP)   HEIGHT %.3f MM   RED = 2+ PARTS", H), sc, kText);
  return im;
}

extern "C" int wmain(int argc, wchar_t** argv) {
  std::wstring placementPath = L"answer\\solution.json", outDir = L"scratch\\preview";
  std::vector<double> zs;
  int size = 1024;
  for (int i = 1; i < argc; ++i) {
    std::wstring a = argv[i];
    auto need = [&]() -> bool {
      if (i + 1 < argc) return true;
      fprintf(stderr, "input error: %s needs a value\n", disp(a).c_str());
      return false;
    };
    if (a == L"--out") { if (!need()) return 2; outDir = argv[++i]; }
    else if (a == L"--size") {
      if (!need()) return 2;
      size = _wtoi(argv[++i]);
      if (size < 128 || size > 8192) { fprintf(stderr, "input error: --size must be 128..8192\n"); return 2; }
    } else if (a == L"--z") {
      if (!need()) return 2;
      std::string list = wToU8(argv[++i]);
      size_t p = 0;
      while (p <= list.size()) {
        size_t q = list.find(',', p);
        if (q == std::string::npos) q = list.size();
        std::string tok = list.substr(p, q - p);
        if (!tok.empty()) {
          char* e;
          double v = strtod(tok.c_str(), &e);
          if (e == tok.c_str() || !std::isfinite(v)) { fprintf(stderr, "input error: bad --z value '%s'\n", tok.c_str()); return 2; }
          zs.push_back(v);
        }
        p = q + 1;
      }
    } else if (a == L"--help" || a == L"-h" || a == L"/?") {
      printf("usage: preview.exe [placement_file] [--out DIR] [--z z1,z2,...] [--size PX]\n"
             "  placement_file defaults to answer\\solution.json, DIR to scratch\\preview (relative to the current folder)\n");
      return 0;
    } else if (a.size() > 1 && a[0] == L'-' && a[1] == L'-') {
      fprintf(stderr, "input error: unknown option %s\n", disp(a).c_str());
      return 2;
    } else placementPath = a;
  }

  Instance I;
  std::string err;
  if (!loadInstance(I, err)) { fprintf(stderr, "input error: %s\n", err.c_str()); return 2; }
  std::vector<Entry> E;
  if (!loadPlacement(placementPath, I, E, err)) {
    fprintf(stderr, "input error: placement file %s: %s\n", disp(placementPath).c_str(), err.c_str());
    return 2;
  }

  // per-part crease ids (coplanar triangles share an id)
  std::vector<std::vector<int>> fids(I.N());
  std::vector<char> placed(I.N(), 0);
  std::vector<Obj> objs;
  std::vector<int> skipped;
  double H = 0;
  for (auto& e : E) {
    if (!e.usable) { skipped.push_back(e.pos); continue; }
    if (fids[e.part].empty()) clusterPlanes(I.mesh[e.part].t, 1e-6, 1e-5, fids[e.part]);
    Obj o;
    o.id = e.id;
    o.entry = e.pos;
    o.col = partColor(e.id);
    o.fid = fids[e.part];
    for (auto& v : I.mesh[e.part].t) {
      o.w.push_back(e.R * v + e.T);
      H = std::max(H, o.w.back().z);
    }
    placed[e.part] = 1;
    objs.push_back(std::move(o));
  }
  int missing = 0;
  for (int p = 0; p < I.N(); ++p) missing += !placed[p];
  printf("preview: %d of %d parts drawn, height %.6f mm\n", (int)objs.size(), I.N(), H);
  if (!skipped.empty()) {
    printf("note: skipped %d unusable entries (bad entry, unknown id or bad quaternion):", (int)skipped.size());
    for (size_t k = 0; k < skipped.size() && k < 20; ++k) printf(" %d", skipped[k]);
    printf("%s\n", skipped.size() > 20 ? " ..." : "");
  }
  if (missing) printf("note: %d parts are not drawn (missing or unusable); run verify.exe for details\n", missing);

  if (!makeDirs(outDir)) { fprintf(stderr, "input error: cannot create folder %s\n", disp(outDir).c_str()); return 2; }
  std::vector<std::wstring> written;
  auto save = [&](const Img& im, const std::string& name) {
    std::wstring p = joinPath(outDir, u8ToW(name));
    if (!writePng(p, im)) { fprintf(stderr, "error: cannot write %s\n", disp(p).c_str()); return false; }
    written.push_back(p);
    return true;
  };

  // ---- views
  std::vector<ViewDef> views;
  const double el = 32.0 * 3.14159265358979 / 180.0;
  struct Corner { double x, y; const char* tag; const char* name; };
  Corner corners[4] = {{0, 0, "x0_y0", "X=0 Y=0"}, {I.W, 0, "xW_y0", "X=W Y=0"}, {I.W, I.D, "xW_yD", "X=W Y=D"},
                       {0, I.D, "x0_yD", "X=0 Y=D"}};
  for (auto& k : corners) {
    V3 h = normalize(V3(k.x - I.W / 2, k.y - I.D / 2, 0));
    V3 toCam = h * std::cos(el) + V3(0, 0, std::sin(el));
    views.push_back({std::string("view_oblique_") + k.tag + ".png", std::string("OBLIQUE VIEW FROM CORNER ") + k.name,
                     -toCam, V3(0, 0, 1), true});
  }
  views.push_back({"view_front.png", "FRONT VIEW (FROM -Y, X RIGHT)", V3(0, 1, 0), V3(0, 0, 1), true});
  views.push_back({"view_side.png", "SIDE VIEW (FROM +X, Y RIGHT)", V3(-1, 0, 0), V3(0, 0, 1), true});
  views.push_back({"view_top.png", "TOP VIEW (FROM +Z, X RIGHT, Y UP)", V3(0, 0, -1), V3(0, 1, 0), false});
  for (auto& v : views)
    if (!save(renderView(objs, I, H, v, size), v.file)) return 2;

  // ---- sections
  bool userZ = !zs.empty();
  if (!userZ && H > 0)
    for (int k = 1; k <= 8; ++k) zs.push_back(H * (k - 0.5) / 8.0);
  if (zs.empty()) printf("note: nothing placed, no sections drawn\n");
  for (size_t k = 0; k < zs.size(); ++k) {
    double z = zs[k];
    // A cut exactly through a horizontal face shows tolerance-level noise; move such cuts up by 0.01 mm.
    for (int tries = 0; tries < 20; ++tries) {
      bool onFace = false;
      for (auto& o : objs) {
        for (size_t t = 0; t < o.w.size() && !onFace; t += 3)
          onFace = std::fabs(o.w[t].z - z) < 2e-3 && std::fabs(o.w[t + 1].z - z) < 2e-3 && std::fabs(o.w[t + 2].z - z) < 2e-3;
        if (onFace) break;
      }
      if (!onFace) break;
      z += 0.01;
    }
    if (z != zs[k]) printf("note: z = %.4f lies on a horizontal face; cut at %.4f instead\n", zs[k], z);
    double fill, over;
    Img im = renderSection(objs, I, H, z, (int)k + 1, size, fill, over);
    std::string name = fmt("section_%d_z%.3f.png", (int)k + 1, z);
    if (!save(im, name)) return 2;
    printf("section %d: z = %.3f mm, fill %.2f%%, overlap %.2f%%\n", (int)k + 1, z, 100 * fill, 100 * over);
  }
  printf("written:\n");
  for (auto& w : written) printf("  %s\n", disp(w).c_str());
  return 0;
}
