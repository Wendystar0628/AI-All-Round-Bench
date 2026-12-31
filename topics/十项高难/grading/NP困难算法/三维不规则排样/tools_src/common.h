// common.h -- code shared by verify.exe and preview.exe
// (3D irregular strip packing task).
// Plain C++17 + wide-char Win32 APIs so that paths with non-ASCII characters work.
#pragma once
#ifndef NOMINMAX
#define NOMINMAX
#endif
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>

#include <algorithm>
#include <cctype>
#include <cmath>
#include <cstdarg>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

// ======================================================================
// Vector math
// ======================================================================
struct V3 {
  double x = 0, y = 0, z = 0;
  V3() {}
  V3(double a, double b, double c) : x(a), y(b), z(c) {}
  V3 operator+(const V3& o) const { return {x + o.x, y + o.y, z + o.z}; }
  V3 operator-(const V3& o) const { return {x - o.x, y - o.y, z - o.z}; }
  V3 operator-() const { return {-x, -y, -z}; }
  V3 operator*(double s) const { return {x * s, y * s, z * s}; }
  V3& operator+=(const V3& o) { x += o.x; y += o.y; z += o.z; return *this; }
};
inline double dot(const V3& a, const V3& b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline V3 cross(const V3& a, const V3& b) {
  return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x};
}
inline double len(const V3& a) { return std::sqrt(dot(a, a)); }
inline V3 normalize(const V3& a) {
  double l = len(a);
  return l > 0 ? a * (1.0 / l) : a;
}

struct Mat3 {
  double m[3][3];
  V3 operator*(const V3& v) const {
    return {m[0][0] * v.x + m[0][1] * v.y + m[0][2] * v.z, m[1][0] * v.x + m[1][1] * v.y + m[1][2] * v.z,
            m[2][0] * v.x + m[2][1] * v.y + m[2][2] * v.z};
  }
};
// Rotation matrix of a unit quaternion [w, x, y, z].
inline Mat3 quatToMat(double w, double x, double y, double z) {
  Mat3 R;
  R.m[0][0] = 1 - 2 * (y * y + z * z); R.m[0][1] = 2 * (x * y - w * z);     R.m[0][2] = 2 * (x * z + w * y);
  R.m[1][0] = 2 * (x * y + w * z);     R.m[1][1] = 1 - 2 * (x * x + z * z); R.m[1][2] = 2 * (y * z - w * x);
  R.m[2][0] = 2 * (x * z - w * y);     R.m[2][1] = 2 * (y * z + w * x);     R.m[2][2] = 1 - 2 * (x * x + y * y);
  return R;
}

struct AABB {
  V3 lo{1e300, 1e300, 1e300}, hi{-1e300, -1e300, -1e300};
  void add(const V3& p) {
    lo.x = std::min(lo.x, p.x); lo.y = std::min(lo.y, p.y); lo.z = std::min(lo.z, p.z);
    hi.x = std::max(hi.x, p.x); hi.y = std::max(hi.y, p.y); hi.z = std::max(hi.z, p.z);
  }
  bool valid() const { return lo.x <= hi.x; }
  bool overlaps(const AABB& o) const {
    return lo.x <= o.hi.x && o.lo.x <= hi.x && lo.y <= o.hi.y && o.lo.y <= hi.y && lo.z <= o.hi.z && o.lo.z <= hi.z;
  }
};

// Plane {x : dot(n, x) = d}; for mesh faces n is the outward unit normal.
struct Plane {
  V3 n;
  double d = 0;
};

// Group the triangles of a mesh (3 vertices per triangle) into planes.
// triPl[t] = plane index of triangle t, or -1 for a degenerate (zero-area) triangle.
// The returned plane of a cluster is the area-weighted average of its triangles.
inline std::vector<Plane> clusterPlanes(const std::vector<V3>& tri, double nTol, double dTol, std::vector<int>& triPl) {
  size_t T = tri.size() / 3;
  triPl.assign(T, -1);
  std::vector<Plane> rep;
  std::vector<V3> accN, accC;
  std::vector<double> accA;
  for (size_t t = 0; t < T; ++t) {
    const V3 &a = tri[3 * t], &b = tri[3 * t + 1], &c = tri[3 * t + 2];
    V3 cr = cross(b - a, c - a);
    double A = len(cr);
    if (!(A > 1e-12)) continue;
    V3 n = cr * (1.0 / A);
    V3 cen = (a + b + c) * (1.0 / 3.0);
    double d = dot(n, cen);
    int k = -1;
    for (size_t j = 0; j < rep.size(); ++j)
      if (len(n - rep[j].n) < nTol && std::fabs(d - rep[j].d) < dTol) { k = (int)j; break; }
    if (k < 0) {
      k = (int)rep.size();
      rep.push_back({n, d});
      accN.push_back({}); accC.push_back({}); accA.push_back(0);
    }
    triPl[t] = k;
    accN[k] += cr;
    accC[k] += cen * A;
    accA[k] += A;
  }
  std::vector<Plane> out(rep.size());
  for (size_t k = 0; k < rep.size(); ++k) {
    V3 n = normalize(accN[k]);
    V3 c = accC[k] * (1.0 / accA[k]);
    out[k] = {n, dot(n, c)};
  }
  return out;
}

// ======================================================================
// Strings, paths, files (UTF-8 internally, UTF-16 at the Win32 boundary)
// ======================================================================
inline std::wstring u8ToW(const std::string& s) {
  if (s.empty()) return std::wstring();
  int n = MultiByteToWideChar(CP_UTF8, 0, s.data(), (int)s.size(), nullptr, 0);
  std::wstring w(n, L'\0');
  MultiByteToWideChar(CP_UTF8, 0, s.data(), (int)s.size(), &w[0], n);
  return w;
}
inline std::string wToU8(const std::wstring& w) {
  if (w.empty()) return std::string();
  int n = WideCharToMultiByte(CP_UTF8, 0, w.data(), (int)w.size(), nullptr, 0, nullptr, nullptr);
  std::string s(n, '\0');
  WideCharToMultiByte(CP_UTF8, 0, w.data(), (int)w.size(), &s[0], n, nullptr, nullptr);
  return s;
}
// For printing paths: the console's code page, or the ANSI code page when there is no console.
inline std::string disp(const std::wstring& w) {
  if (w.empty()) return std::string();
  UINT cp = GetConsoleOutputCP();
  if (!cp) cp = GetACP();
  int n = WideCharToMultiByte(cp, 0, w.data(), (int)w.size(), nullptr, 0, nullptr, nullptr);
  std::string s(n, '\0');
  WideCharToMultiByte(cp, 0, w.data(), (int)w.size(), &s[0], n, nullptr, nullptr);
  return s;
}
inline bool readFile(const std::wstring& path, std::string& out) {
  FILE* f = _wfopen(path.c_str(), L"rb");
  if (!f) return false;
  out.clear();
  char buf[1 << 16];
  size_t k;
  while ((k = fread(buf, 1, sizeof buf, f)) > 0) out.append(buf, k);
  fclose(f);
  return true;
}
inline bool writeFile(const std::wstring& path, const std::string& data) {
  FILE* f = _wfopen(path.c_str(), L"wb");
  if (!f) return false;
  bool ok = fwrite(data.data(), 1, data.size(), f) == data.size();
  ok = (fclose(f) == 0) && ok;
  return ok;
}
inline std::wstring parentDir(std::wstring p) {
  while (!p.empty() && (p.back() == L'\\' || p.back() == L'/')) p.pop_back();
  size_t k = p.find_last_of(L"\\/");
  return k == std::wstring::npos ? std::wstring(L".") : p.substr(0, k);
}
inline std::wstring exeDir() {
  std::vector<wchar_t> buf(32768);
  DWORD n = GetModuleFileNameW(nullptr, buf.data(), (DWORD)buf.size());
  return parentDir(std::wstring(buf.data(), n));
}
inline std::wstring joinPath(const std::wstring& a, const std::wstring& b) {
  std::wstring r = a;
  if (!r.empty() && r.back() != L'\\' && r.back() != L'/') r += L'\\';
  for (wchar_t c : b) r += (c == L'/' ? L'\\' : c);
  return r;
}
inline bool isDir(const std::wstring& p) {
  DWORD a = GetFileAttributesW(p.c_str());
  return a != INVALID_FILE_ATTRIBUTES && (a & FILE_ATTRIBUTE_DIRECTORY);
}
inline bool makeDirs(const std::wstring& path) {
  for (size_t i = 1; i < path.size(); ++i) {
    if (path[i] != L'\\' && path[i] != L'/') continue;
    std::wstring sub = path.substr(0, i);
    if (sub.empty() || sub.back() == L':' || sub.back() == L'\\' || sub.back() == L'/') continue;
    CreateDirectoryW(sub.c_str(), nullptr);
  }
  CreateDirectoryW(path.c_str(), nullptr);
  return isDir(path);
}

// ======================================================================
// Minimal lenient JSON parser (accepts NaN/Infinity, trailing commas, a BOM)
// ======================================================================
struct JVal {
  enum Type { NUL, BOOL, NUM, STR, ARR, OBJ };
  Type type = NUL;
  bool b = false;
  double num = 0;
  std::string str;
  std::vector<JVal> arr;
  std::vector<std::pair<std::string, JVal>> obj;
  const JVal* get(const char* k) const {
    if (type != OBJ) return nullptr;
    for (auto& kv : obj)
      if (kv.first == k) return &kv.second;
    return nullptr;
  }
};

class JParser {
 public:
  explicit JParser(const std::string& s) : s_(s) {}
  bool parse(JVal& out, std::string& err) {
    if (s_.size() >= 3 && (uint8_t)s_[0] == 0xEF && (uint8_t)s_[1] == 0xBB && (uint8_t)s_[2] == 0xBF) p_ = 3;
    ws();
    bool ok = value(out, 0);
    if (ok) {
      ws();
      if (p_ < s_.size()) ok = fail("unexpected text after the JSON value");
    }
    if (!ok) {
      int line = 1, col = 1;
      for (size_t i = 0; i < p_ && i < s_.size(); ++i) {
        if (s_[i] == '\n') { ++line; col = 1; } else ++col;
      }
      err = err_ + " (line " + std::to_string(line) + ", column " + std::to_string(col) + ")";
    }
    return ok;
  }

 private:
  const std::string& s_;
  size_t p_ = 0;
  std::string err_;
  bool fail(const char* m) { if (err_.empty()) err_ = m; return false; }
  void ws() {
    while (p_ < s_.size() && (s_[p_] == ' ' || s_[p_] == '\t' || s_[p_] == '\n' || s_[p_] == '\r')) ++p_;
  }
  bool lit(const char* w) {
    size_t n = strlen(w);
    if (s_.compare(p_, n, w) == 0) { p_ += n; return true; }
    return false;
  }
  static void putUtf8(std::string& o, uint32_t cp) {
    if (cp < 0x80) o += (char)cp;
    else if (cp < 0x800) { o += (char)(0xC0 | (cp >> 6)); o += (char)(0x80 | (cp & 0x3F)); }
    else if (cp < 0x10000) { o += (char)(0xE0 | (cp >> 12)); o += (char)(0x80 | ((cp >> 6) & 0x3F)); o += (char)(0x80 | (cp & 0x3F)); }
    else { o += (char)(0xF0 | (cp >> 18)); o += (char)(0x80 | ((cp >> 12) & 0x3F)); o += (char)(0x80 | ((cp >> 6) & 0x3F)); o += (char)(0x80 | (cp & 0x3F)); }
  }
  bool hex4(uint32_t& v) {
    if (p_ + 4 > s_.size()) return false;
    v = 0;
    for (int i = 0; i < 4; ++i) {
      char c = s_[p_++];
      v <<= 4;
      if (c >= '0' && c <= '9') v |= c - '0';
      else if (c >= 'a' && c <= 'f') v |= c - 'a' + 10;
      else if (c >= 'A' && c <= 'F') v |= c - 'A' + 10;
      else return false;
    }
    return true;
  }
  bool string(std::string& o) {
    ++p_;  // opening quote
    while (true) {
      if (p_ >= s_.size()) return fail("unterminated string");
      char c = s_[p_++];
      if (c == '"') return true;
      if (c != '\\') { o += c; continue; }
      if (p_ >= s_.size()) return fail("unterminated string");
      char e = s_[p_++];
      switch (e) {
        case '"': o += '"'; break;
        case '\\': o += '\\'; break;
        case '/': o += '/'; break;
        case 'b': o += '\b'; break;
        case 'f': o += '\f'; break;
        case 'n': o += '\n'; break;
        case 'r': o += '\r'; break;
        case 't': o += '\t'; break;
        case 'u': {
          uint32_t cp;
          if (!hex4(cp)) return fail("bad \\u escape");
          if (cp >= 0xD800 && cp < 0xDC00 && p_ + 6 <= s_.size() && s_[p_] == '\\' && s_[p_ + 1] == 'u') {
            p_ += 2;
            uint32_t lo;
            if (!hex4(lo)) return fail("bad \\u escape");
            cp = 0x10000 + ((cp - 0xD800) << 10) + (lo - 0xDC00);
          }
          putUtf8(o, cp);
          break;
        }
        default: return fail("bad escape in string");
      }
    }
  }
  bool value(JVal& v, int depth) {
    if (depth > 256) return fail("nesting too deep");
    ws();
    if (p_ >= s_.size()) return fail("unexpected end of input");
    char c = s_[p_];
    if (c == '{') {
      v.type = JVal::OBJ;
      ++p_;
      while (true) {
        ws();
        if (p_ < s_.size() && s_[p_] == '}') { ++p_; return true; }
        if (p_ >= s_.size() || s_[p_] != '"') return fail("expected a string key");
        std::string k;
        if (!string(k)) return false;
        ws();
        if (p_ >= s_.size() || s_[p_] != ':') return fail("expected ':'");
        ++p_;
        v.obj.emplace_back(std::move(k), JVal());
        if (!value(v.obj.back().second, depth + 1)) return false;
        ws();
        if (p_ < s_.size() && s_[p_] == ',') { ++p_; continue; }
        if (p_ < s_.size() && s_[p_] == '}') { ++p_; return true; }
        return fail("expected ',' or '}'");
      }
    }
    if (c == '[') {
      v.type = JVal::ARR;
      ++p_;
      while (true) {
        ws();
        if (p_ < s_.size() && s_[p_] == ']') { ++p_; return true; }
        v.arr.emplace_back();
        if (!value(v.arr.back(), depth + 1)) return false;
        ws();
        if (p_ < s_.size() && s_[p_] == ',') { ++p_; continue; }
        if (p_ < s_.size() && s_[p_] == ']') { ++p_; return true; }
        return fail("expected ',' or ']'");
      }
    }
    if (c == '"') { v.type = JVal::STR; return string(v.str); }
    if (lit("true")) { v.type = JVal::BOOL; v.b = true; return true; }
    if (lit("false")) { v.type = JVal::BOOL; v.b = false; return true; }
    if (lit("null")) { v.type = JVal::NUL; return true; }
    const char* st = s_.c_str() + p_;
    char* en = nullptr;
    double d = strtod(st, &en);  // also accepts NaN / Infinity / -Infinity
    if (en == st) return fail("invalid value");
    p_ += (size_t)(en - st);
    v.type = JVal::NUM;
    v.num = d;
    return true;
  }
};

inline bool parseJsonFile(const std::wstring& path, JVal& out, std::string& err) {
  std::string txt;
  if (!readFile(path, txt)) { err = "cannot read file"; return false; }
  JParser P(txt);
  return P.parse(out, err);
}
// Number from a JSON number or a numeric string.
inline bool jnum(const JVal* v, double& out) {
  if (!v) return false;
  if (v->type == JVal::NUM) { out = v->num; return true; }
  if (v->type == JVal::STR) {
    const char* s = v->str.c_str();
    char* e = nullptr;
    double d = strtod(s, &e);
    if (e == s) return false;
    while (*e == ' ') ++e;
    if (*e) return false;
    out = d;
    return true;
  }
  return false;
}

// ======================================================================
// Instance: chamber.json, parts_meta.json, parts/*.stl
// ======================================================================
struct Mesh {
  std::vector<V3> t;  // 3 vertices per triangle, CCW seen from outside
  double vol = 0;     // divergence-theorem volume
};

struct Instance {
  std::wstring nestDir;  // the nesting\ folder (default: parent of the exe's folder)
  double W = 0, D = 0, tol = 0.001, totalVolMeta = 0;
  int partCountMeta = 0;
  std::vector<long long> ids;  // part id per part index
  std::vector<Mesh> mesh;      // per part index; empty when loaded without meshes
  std::unordered_map<long long, int> idx;  // id -> part index
  double totalVol = 0;                     // sum of mesh volumes
  int N() const { return (int)ids.size(); }
};

inline bool parseAsciiStl(const std::string& s, Mesh& m) {
  m.t.clear();
  const char* p = s.c_str();
  const char* end = p + s.size();
  while (p < end) {
    const char* k = strstr(p, "vertex");
    if (!k) break;
    bool boundary = (k == s.c_str()) || isspace((unsigned char)k[-1]);
    p = k + 6;
    if (!boundary || !isspace((unsigned char)*p)) continue;
    char* e;
    double x = strtod(p, &e); if (e == p) return false; p = e;
    double y = strtod(p, &e); if (e == p) return false; p = e;
    double z = strtod(p, &e); if (e == p) return false; p = e;
    m.t.push_back({x, y, z});
  }
  if (m.t.empty() || m.t.size() % 3) return false;
  double v6 = 0;
  for (size_t i = 0; i < m.t.size(); i += 3) v6 += dot(m.t[i], cross(m.t[i + 1], m.t[i + 2]));
  m.vol = v6 / 6.0;
  return true;
}

// meshes = false: only chamber.json and parts_meta.json are read (no STL files).
inline bool loadInstance(Instance& I, std::string& err, bool meshes = true) {
  if (I.nestDir.empty()) I.nestDir = parentDir(exeDir());
  std::string where = " (looked in " + disp(I.nestDir) + ")";
  JVal ch, meta;
  std::string e;
  if (!parseJsonFile(joinPath(I.nestDir, L"chamber.json"), ch, e)) { err = "chamber.json: " + e + where; return false; }
  if (!parseJsonFile(joinPath(I.nestDir, L"parts_meta.json"), meta, e)) { err = "parts_meta.json: " + e + where; return false; }
  double v;
  if (!jnum(ch.get("width_mm"), I.W) || !jnum(ch.get("depth_mm"), I.D)) {
    err = "chamber.json: width_mm and depth_mm are required";
    return false;
  }
  if (jnum(ch.get("tolerance_mm"), v)) I.tol = v;
  if (jnum(ch.get("total_volume_mm3"), v)) I.totalVolMeta = v;
  if (jnum(ch.get("part_count"), v)) I.partCountMeta = (int)v;
  const JVal* parts = meta.get("parts");
  if (!parts && meta.type == JVal::ARR) parts = &meta;
  if (!parts || parts->type != JVal::ARR || parts->arr.empty()) { err = "parts_meta.json: no parts list"; return false; }
  for (size_t i = 0; i < parts->arr.size(); ++i) {
    const JVal& p = parts->arr[i];
    double idd;
    if (!jnum(p.get("id"), idd)) { err = "parts_meta.json: part without id"; return false; }
    long long id = (long long)std::llround(idd);
    if (meshes) {
      std::string file;
      const JVal* f = p.get("file");
      if (f && f->type == JVal::STR) file = f->str;
      else { char b[64]; snprintf(b, sizeof b, "parts/part_%03lld.stl", id); file = b; }
      std::string txt;
      Mesh m;
      if (!readFile(joinPath(I.nestDir, u8ToW(file)), txt)) { err = "cannot read part file " + file + where; return false; }
      if (!parseAsciiStl(txt, m)) { err = "part file " + file + " is not a readable ASCII STL"; return false; }
      I.totalVol += m.vol;
      I.mesh.push_back(std::move(m));
    }
    if (I.idx.count(id)) { err = "parts_meta.json: duplicate part id " + std::to_string(id); return false; }
    I.idx[id] = (int)I.ids.size();
    I.ids.push_back(id);
  }
  return true;
}

// ======================================================================
// Placement file
// ======================================================================
struct Entry {
  int pos = 0;              // index in the placements array
  bool idOk = false;
  long long id = -1;
  int part = -1;            // part index, -1 if the id is not in the instance
  std::string bad;          // reason for bad_entry ("" = none)
  bool badQuat = false;     // q not finite or |norm - 1| > 1e-3
  double qnorm = 0;
  double q[4] = {1, 0, 0, 0}, t[3] = {0, 0, 0};
  bool usable = false;      // known part, parsed, quaternion OK
  Mat3 R{};
  V3 T;
};

// Reads the placement file; returns false only for an unreadable file or broken JSON.
inline bool loadPlacement(const std::wstring& path, const Instance& I, std::vector<Entry>& out, std::string& err) {
  JVal root;
  std::string e;
  if (!parseJsonFile(path, root, e)) { err = e; return false; }
  const JVal* arr = nullptr;
  if (root.type == JVal::ARR) arr = &root;
  else if (root.type == JVal::OBJ) {
    arr = root.get("placements");
    if (!arr || arr->type != JVal::ARR) {
      arr = nullptr;
      int n = 0;
      for (auto& kv : root.obj)
        if (kv.second.type == JVal::ARR) { arr = &kv.second; ++n; }
      if (n != 1) arr = nullptr;
    }
  }
  if (!arr) { err = "no \"placements\" array found"; return false; }
  out.clear();
  for (size_t i = 0; i < arr->arr.size(); ++i) {
    const JVal& p = arr->arr[i];
    Entry en;
    en.pos = (int)i;
    if (p.type != JVal::OBJ) { en.bad = "entry is not an object"; out.push_back(en); continue; }
    double idd;
    if (!jnum(p.get("id"), idd) || !std::isfinite(idd) || std::fabs(idd - std::round(idd)) > 1e-9) {
      en.bad = "id missing or not an integer";
      out.push_back(en);
      continue;
    }
    en.idOk = true;
    en.id = (long long)std::llround(idd);
    auto it = I.idx.find(en.id);
    if (it == I.idx.end()) { out.push_back(en); continue; }  // unknown_id
    en.part = it->second;
    const JVal* q = p.get("q");
    const JVal* t = p.get("t");
    bool qok = q && q->type == JVal::ARR && q->arr.size() == 4;
    for (int k = 0; qok && k < 4; ++k) qok = jnum(&q->arr[k], en.q[k]);
    bool tok = t && t->type == JVal::ARR && t->arr.size() == 3;
    for (int k = 0; tok && k < 3; ++k) tok = jnum(&t->arr[k], en.t[k]);
    if (!qok) { en.bad = "q is not an array of 4 numbers"; out.push_back(en); continue; }
    if (!tok) { en.bad = "t is not an array of 3 numbers"; out.push_back(en); continue; }
    if (!std::isfinite(en.t[0]) || !std::isfinite(en.t[1]) || !std::isfinite(en.t[2])) {
      en.bad = "t is not finite";
      out.push_back(en);
      continue;
    }
    double n2 = 0;
    bool fin = true;
    for (int k = 0; k < 4; ++k) { fin = fin && std::isfinite(en.q[k]); n2 += en.q[k] * en.q[k]; }
    en.qnorm = std::sqrt(n2);
    if (!fin || !std::isfinite(en.qnorm) || std::fabs(en.qnorm - 1.0) > 1e-3) {
      en.badQuat = true;
      out.push_back(en);
      continue;
    }
    double s = 1.0 / en.qnorm;
    en.R = quatToMat(en.q[0] * s, en.q[1] * s, en.q[2] * s, en.q[3] * s);
    en.T = {en.t[0], en.t[1], en.t[2]};
    en.usable = true;
    out.push_back(en);
  }
  return true;
}

inline std::string fmt(const char* f, ...) __attribute__((format(printf, 1, 2)));
inline std::string fmt(const char* f, ...) {
  char buf[1024];
  va_list ap;
  va_start(ap, f);
  vsnprintf(buf, sizeof buf, f, ap);
  va_end(ap);
  return buf;
}
