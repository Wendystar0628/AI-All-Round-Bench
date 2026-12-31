// Offline builder. Little-endian x86_64, OpenSSL >= 3.3 (the WSL runtime supplies libcrypto.so.3).
#include <algorithm>
#include <array>
#include <bit>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <stdexcept>
#include <string>
#include <vector>

// Only the OpenSSL runtime is needed on the judge host.
extern "C" {
struct evp_md_ctx_st;
struct evp_md_st;
struct engine_st;
evp_md_ctx_st *EVP_MD_CTX_new(void);
void EVP_MD_CTX_free(evp_md_ctx_st *);
const evp_md_st *EVP_shake256(void);
int EVP_DigestInit_ex(evp_md_ctx_st *, const evp_md_st *, engine_st *);
int EVP_DigestUpdate(evp_md_ctx_st *, const void *, size_t);
int EVP_DigestSqueeze(evp_md_ctx_st *, unsigned char *, size_t);
}

namespace {
using std::vector;
using std::string;
using Word = uint64_t;
using Shape = vector<size_t>;
static_assert(std::endian::native == std::endian::little && sizeof(size_t) == 8);

void check(bool ok) {
    if (!ok) throw std::runtime_error("generator input, XOF or I/O failure");
}

string prefix;
class Stream {
    evp_md_ctx_st *ctx = EVP_MD_CTX_new();
    // Integral number of SHAKE256 rate blocks.
    std::array<Word, 17 * 256> words;
    size_t pos = words.size();
public:
    explicit Stream(string purpose) {
        string tag = prefix + purpose + "/0";
        check(ctx && EVP_DigestInit_ex(ctx, EVP_shake256(), nullptr) == 1 &&
              EVP_DigestUpdate(ctx, tag.data(), tag.size()) == 1);
    }
    Stream(const Stream &) = delete;
    ~Stream() { EVP_MD_CTX_free(ctx); }
    Word next() {
        if (pos == words.size()) {
            check(EVP_DigestSqueeze(ctx, reinterpret_cast<unsigned char *>(words.data()),
                                    sizeof(words)) == 1);
            pos = 0;
        }
        return words[pos++];
    }
    Word below(Word m) {
        const Word bound = 0 - ((0 - m) % m);
        Word x;
        do x = next(); while (bound && x >= bound);
        return x % m;
    }
};

template<class T> void write(const vector<T> &buf) {
    check(std::fwrite(buf.data(), sizeof(T), buf.size(), stdout) == buf.size());
}

void volume(const Shape &shape, const char *path) {
    // University of North Carolina CThead, first 64 slices, U16LE.
    vector<uint16_t> ct(64 * 256 * 256);
    auto f = std::fopen(path, "rb");
    check(f && std::fread(ct.data(), 2, ct.size(), f) == ct.size() && !std::fclose(f));
    const size_t z = shape[0]/2, y = shape[1]/2, x = shape[2]/2;
    check(z <= 64 && y <= 256 && x <= 256);
    vector<uint16_t> out(8*z*y*x);
    Stream shift("ct-shift"), noise("ct-low");
    for (int k = 0; k < 8; k++) {
        const size_t dz = k ? shift.below(z) : 0, dy = k ? shift.below(y) : 0,
                     dx = k ? shift.below(x) : 0;
        const unsigned mask = (2u << k) - 1;
        for (size_t a=0; a<z; a++) for (size_t b=0; b<y; b++) for (size_t c=0; c<x; c++) {
            auto src = (((a+dz)%z)*256 + (b+dy)%y)*256 + (c+dx)%x;
            auto dst = (((k>>2)*z+a)*2*y+((k>>1)&1)*y+b)*2*x+(k&1)*x+c;
            out[dst] = k ? (ct[src] & ~mask) | (noise.next() & mask) : ct[src];
        }
    }
    write(out);
}

void diffusion(const Shape &shape, size_t frame) {
    vector<uint32_t> prev(frame), now(frame), out(frame);
    Stream base("v-base"), step("v-step"), low("v-low");
    for (size_t t=0; t<shape[0]; t++) {
        if (t == 0) {
            for (auto &v : now) v = base.next() & 0xffffff;
        } else {
            size_t axis = 1 + (t-1) % (shape.size()-1);
            size_t stride = 1;
            for (size_t i=axis+1; i<shape.size(); i++) stride *= shape[i];
            size_t span = stride * shape[axis];
            for (size_t start=0; start<frame; start+=span) {
                for (size_t i=0; i<span; i++) {
                    auto p = start + (i < stride ? i+span-stride : i-stride);
                    auto q = start + (i+stride < span ? i+stride : i+stride-span);
                    int mean = (prev[p]+prev[q]+2*prev[start+i]) >> 2;
                    now[start+i] = std::clamp(mean + int(step.below(15)) - 7, 0, 0xffffff);
                }
            }
        }
        for (size_t i=0; i<frame; i++) out[i] = (now[i]<<8) | (low.next()&255);
        write(out);
        now.swap(prev);
    }
}

template<class T> void field(char family, size_t frame, size_t count, size_t run) {
    const size_t block = 65536 / sizeof(T);
    constexpr unsigned half = sizeof(T)*4, quarter = sizeof(T)*2;
    constexpr Word halfmask = (Word(1)<<half)-1, lowmask = (Word(1)<<quarter)-1;
    Stream p("p"), d("d"), tbase("t-base"), tlow("t-low"), n("n"), order("mix");
    Stream slope("slope"), drift("drift"), exception("exception");
    check(!run || ((family == 'T' || family == 'D' || family == 'M') && run > 2 && 256 % run == 0));
    vector<T> buf, base;
    if (family == 'T' || family == 'M') {
        base.resize(frame);
        for (auto &v : base) v = tbase.next() & halfmask;
    }
    check(count % (block*4) == 0);
    string kinds;
    const bool mixed = family == 'M' && run;
    check(!mixed || frame % (block*4) == 0);
    for (size_t off=0; off<count;) {
        // Mixed C: 4 x 32 KiB, then two groups of 4 x 16 KiB, aligned across frames.
        const auto span = mixed ? (off % (4*block) < 2*block ? block/2 : block/4) : block;
        buf.resize(span);
        const auto part = off / span % 4;
        if (part == 0 && family == 'M') {
            kinds = "PDTN";
            for (int i=3; i>0; --i) std::swap(kinds[i], kinds[order.below(i+1)]);
        }
        switch (family == 'M' ? kinds[part] : family) {
        case 'P':
            std::fill(buf.begin(), buf.end(), 0);
            for (size_t i=0; i<span; i+=64) {
                auto pos = i + p.below(64);
                buf[pos] = p.below(Word(T(-1))) + 1;
            }
            break;
        case 'D':
            for (size_t i=0; i<span; i+=256) {
                Word a = d.next() & ((Word(1)<<(3*quarter))-1), c = d.below(7)-3;
                Word delta = 0;
                size_t at = 256;
                for (size_t k=0; k<256; k++, a+=c) {
                    if (run && k%run == 0) {
                        if (k) c += slope.below(5)-2;
                        at = k + 2 + exception.below(run-2);
                        delta = exception.below(2) ? 1 : Word(-1);
                    }
                    buf[i+k] = ((a + (k == at ? delta : 0))<<quarter) | (d.next() & lowmask);
                }
            }
            break;
        case 'T': {
            size_t j = off % frame, tm = off / frame;
            constexpr size_t group = 4096 / sizeof(T);
            Word shift = 0, delta = 0;
            size_t at = span;
            for (size_t i=0; i<span; ++i) {
                if (family == 'T' && run && tm) {
                    if (i%group == 0) shift = drift.below(7)-3;
                    if (i%run == 0) {
                        at = i + exception.below(run);
                        delta = exception.below(2) ? 1 : Word(-1);
                    }
                }
                Word high = Word(base[j])+tm/4+shift+(i == at ? delta : 0);
                buf[i] = (high<<half) | (tlow.next() & halfmask);
                if (++j == frame) { j=0; ++tm; }
            }
            break;
        }
        case 'N':
            for (auto &v : buf) v = T(n.next());
            break;
        default: check(false);
        }
        write(buf);
        off += span;
    }
}
} // namespace

int main(int argc, char **argv) {
    try {
        check(argc >= 8);
        prefix.resize(32);
        check(std::fread(prefix.data(), 1, 32, stdin) == 32);
        prefix += argv[1];
        char family = argv[2][0];
        auto width = std::stoi(argv[3]);
        Shape shape;
        size_t count = 1;
        size_t run = std::stoull(argv[5]);
        for (int i=6; i<argc; ++i) {
            shape.push_back(std::stoull(argv[i]));
            count *= shape.back();
        }
        size_t frame = count / shape[0];
        if (family == 'A') volume(shape, argv[4]);
        else if (family == 'V') diffusion(shape, frame);
        else if (width == 1) field<uint8_t>(family, frame, count, run);
        else if (width == 2) field<uint16_t>(family, frame, count, run);
        else if (width == 4) field<uint32_t>(family, frame, count, run);
        else if (width == 8) field<uint64_t>(family, frame, count, run);
        else check(false);
        check(!std::fflush(stdout));
        return 0;
    } catch (const std::exception &e) {
        std::fprintf(stderr, "%s\n", e.what());
        return 1;
    }
}
