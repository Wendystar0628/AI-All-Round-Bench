#include "array.h"
#include <blosc2.h>
#include <algorithm>
#include <cstring>
#include <functional>
#include <memory>
#include <queue>
#include <utility>
#include <vector>

#ifndef AR_BLOCK_BYTES
#define AR_BLOCK_BYTES 65536
#endif
#ifndef AR_CODEC
#define AR_CODEC BLOSC_ZSTD
#endif
#ifndef AR_LEVEL
#define AR_LEVEL 3
#endif
#ifndef AR_FILTER
#define AR_FILTER BLOSC_SHUFFLE
#endif
#ifndef AR_THREADS
#define AR_THREADS 1
#endif

namespace {
using Byte = uint8_t;
using Bytes = std::vector<Byte>;
using Offset = uint64_t;
constexpr uint32_t block = AR_BLOCK_BYTES;
constexpr uint32_t window = 1 << 20;
static_assert(window % block == 0 && block >= 8192 && block <= window);

void require(bool ok) {
    if (!ok) throw 1;
}

template<class F> int request(F work) {
    try { work(); return 0; }
    catch (...) { return -1; }
}

uint32_t width(uint32_t type) {
    constexpr uint32_t sizes[] = {0, 1, 1, 2, 2, 4, 4, 8, 8, 2, 2, 4, 8};
    require(type >= AR_U8 && type <= AR_F64);
    return sizes[type];
}

Offset length(const ar_spec &s) {
    require(2 <= s.rank && s.rank <= AR_AXES);
    Offset n = width(s.type);
    for (unsigned i = 0; i < s.rank; ++i) {
        require(s.shape[i] && s.shape[i] <= (1u << 24));
        n *= s.shape[i];
        require(n <= (16ull << 30));
    }
    return n;
}

// x86-64 little endian. A zero chunk size denotes a flat, uncompressed array.
// Otherwise the payload is followed by one directory entry per logical block.
// A growing block can keep its first extent and move only its overflow.
constexpr uint32_t magic = 0x31525241;
struct Header {
    uint32_t tag, chunk;
    ar_spec spec;
};
struct Entry {
    Offset offset, extra;
    uint32_t first, size;
};
static_assert(sizeof(Header) == 64 && sizeof(Entry) == 24);

void directory(bool writing, Offset offset, std::vector<Entry> &index) {
    auto data = reinterpret_cast<Byte *>(index.data());
    Offset bytes = index.size() * sizeof(Entry);
    while (bytes) {
        uint32_t n = std::min<Offset>(bytes, AR_MAX_TRANSFER);
        require((writing ? ar_store(offset, data, n) : ar_load(offset, data, n)) == 0);
        data += n;
        offset += n;
        bytes -= n;
    }
}

// One cursor per box. Coalesce all contiguous inner axes. A run can be
// consumed in smaller pieces at block boundaries without enumerating points.
struct Cursor {
    const ar_box &box;
    int axis;
    Offset pos = 0, consumed = 0, stride[AR_AXES], coord[AR_AXES];
    Offset run, left;

    Cursor(const ar_spec &s, const ar_box &b) : box(b), axis(s.rank - 1) {
        Offset step = width(s.type);
        for (int i = axis; i >= 0; --i) {
            coord[i] = b.lo[i];
            pos += b.lo[i] * step;
            stride[i] = step;
            step *= s.shape[i];
        }
        while (axis && !b.lo[axis] && b.hi[axis] == s.shape[axis]) --axis;
        run = left = stride[axis] * (b.hi[axis] - b.lo[axis]);
    }

    uint32_t part() const { return std::min<Offset>(left, block - pos % block); }

    bool advance(uint32_t n) {
        consumed += n;
        pos += n;
        left -= n;
        if (left) return true;
        pos -= run;
        for (int i = axis - 1; i >= 0; --i) {
            pos += stride[i];
            if (++coord[i] < box.hi[i]) {
                left = run;
                return true;
            }
            coord[i] = box.lo[i];
            pos -= stride[i] * (box.hi[i] - box.lo[i]);
        }
        return false;
    }
};

struct Archive {
    Header header;
    Offset bytes, end = sizeof(Header);
    std::vector<Entry> index;
    Bytes raw, packed;
    blosc2_context *encoder = nullptr, *decoder = nullptr;

    explicit Archive(Header h)
        : header(h), bytes(length(h.spec)), raw(block), packed(block + BLOSC2_MAX_OVERHEAD) {
        require(h.tag == magic && (!h.chunk || h.chunk == block));
        if (h.chunk) index.resize((bytes + block - 1) / block);
        blosc2_init();
    }
    ~Archive() {
        if (encoder) blosc2_free_ctx(encoder);
        if (decoder) blosc2_free_ctx(decoder);
        blosc2_destroy();
    }
    uint32_t block_size(uint32_t id) const {
        return std::min<Offset>(block, bytes - Offset(id) * block);
    }
    Offset directory_size() const { return sizeof(Entry) * index.size(); }

    void start_encoder(const ar_budget &budget) {
        if (encoder || !header.chunk) return;
        auto options = BLOSC2_CPARAMS_DEFAULTS;
        options.compcode = AR_CODEC;
        options.clevel = AR_LEVEL;
        options.typesize = width(header.spec.type);
        options.filters[BLOSC2_MAX_FILTERS - 1] = AR_FILTER;
        options.nthreads = budget.memory_bytes <= (48u << 20)
            ? 1 : std::min<uint32_t>(budget.cpus, AR_THREADS);
        encoder = blosc2_create_cctx(options);
        require(encoder);
    }

    // Equal stored and raw lengths identify a verbatim block.
    uint32_t compress(const Byte *src, uint32_t n) {
        int stored = blosc2_compress_ctx(encoder, src, n, packed.data(), packed.size());
        require(stored >= 0);
        if (stored && unsigned(stored) < n) return stored;
        std::memcpy(packed.data(), src, n);
        return n;
    }

    void read_block(uint32_t id) {
        uint32_t n = block_size(id);
        if (!header.chunk) {
            require(ar_load(sizeof(Header) + Offset(id) * block, raw.data(), n) == 0);
            return;
        }
        auto e = index[id];
        require(e.first && e.first <= e.size && e.size <= n);
        Byte *dst = (e.size == n) ? raw.data() : packed.data();
        require(ar_load(e.offset, dst, e.first) == 0);
        if (e.first < e.size)
            require(ar_load(e.extra, dst + e.first, e.size - e.first) == 0);
        if (e.size != n) {
            if (!decoder) decoder = blosc2_create_dctx(BLOSC2_DPARAMS_DEFAULTS);
            require(decoder && blosc2_decompress_ctx(decoder, packed.data(), e.size,
                                                     raw.data(), n) == int(n));
        }
    }

    // Compact in physical order. A live extent can only move toward the
    // front, so a single block of scratch space suffices even after growth.
    void compact() {
        std::vector<uint32_t> order;
        order.reserve(2 * index.size());
        for (uint32_t i = 0; i < index.size(); ++i) {
            order.push_back(2 * i);
            if (index[i].size > index[i].first) order.push_back(2 * i + 1);
        }
        auto location = [&](uint32_t key) -> Offset & {
            auto &e = index[key / 2];
            return key % 2 ? e.extra : e.offset;
        };
        std::sort(order.begin(), order.end(), [&](uint32_t a, uint32_t b) {
            return location(a) < location(b);
        });
        end = sizeof(Header);
        for (auto key : order) {
            auto &e = index[key / 2];
            uint32_t n = key % 2 ? e.size - e.first : e.first;
            auto &src = location(key);
            if (end != src) {
                require(ar_load(src, raw.data(), n) == 0);
                require(ar_store(end, raw.data(), n) == 0);
                src = end;
            }
            end += n;
        }
    }

    void write_block(uint32_t id, const ar_budget &budget) {
        uint32_t n = block_size(id);
        if (!header.chunk) {
            require(ar_store(sizeof(Header) + Offset(id) * block, raw.data(), n) == 0);
            return;
        }
        auto &e = index[id];
        uint32_t size = compress(raw.data(), n);
        uint32_t first = std::min(e.first, size);
        if (size > e.size) {
            uint32_t extra = size - first;
            if (end + extra > budget.work_bytes) compact();
            require(end + extra <= budget.work_bytes);
            e.extra = end;
            end += extra;
        }
        require(ar_store(e.offset, packed.data(), first) == 0);
        if (size > first)
            require(ar_store(e.extra, packed.data() + first, size - first) == 0);
        e.first = first;
        e.size = size;
    }

    void publish(const ar_budget &budget) {
        if (header.chunk && end + directory_size() > budget.saved_bytes) compact();
        require(end + directory_size() <= budget.saved_bytes);
        directory(true, end, index);
        require(ar_store(0, &header, sizeof header) == 0);
        require(ar_resize(end + directory_size()) == 0);
    }
};
} // namespace

int ar_encode(const ar_spec *spec, const ar_budget *budget) {
    return request([&] {
        Archive a({magic, block, *spec});
        a.start_encoder(*budget);
        Bytes input(window);
        for (uint32_t i = 0; i < a.index.size(); ++i) {
            Offset pos = Offset(i) * block;
            if (!(pos % window)) {
                auto n = std::min<Offset>(window, a.bytes - pos);
                require(ar_source_read(pos, input.data(), n) == 0);
            }
            uint32_t size = a.compress(input.data() + pos % window, a.block_size(i));
            require(a.end + size <= budget->work_bytes);
            require(ar_store(a.end, a.packed.data(), size) == 0);
            a.index[i] = {a.end, 0, size, size};
            a.end += size;
        }
        if (a.end + a.directory_size() >= sizeof(Header) + a.bytes) {
            require(sizeof(Header) + a.bytes <= budget->saved_bytes);
            if (a.end != sizeof(Header) + a.bytes) {
                for (Offset pos = 0; pos < a.bytes; pos += window) {
                    auto n = std::min<Offset>(window, a.bytes - pos);
                    require(ar_source_read(pos, input.data(), n) == 0);
                    require(ar_store(sizeof(Header) + pos, input.data(), n) == 0);
                }
            }
            a.header.chunk = 0;
            a.index.clear();
            a.end = sizeof(Header) + a.bytes;
        }
        a.publish(*budget);
    });
}

int ar_open(ar_spec *spec_out, void **state_out) {
    return request([&] {
        Header h;
        Offset size;
        require(ar_size(&size) == 0 && ar_load(0, &h, sizeof h) == 0);
        auto a = std::make_unique<Archive>(h);
        require(size >= sizeof h + a->directory_size());
        a->end = size - a->directory_size();
        directory(false, a->end, a->index);
        *spec_out = h.spec;
        *state_out = a.release();
    });
}

int ar_read(void *state, const ar_budget *, const ar_box *box) {
    return request([&] {
        auto &a = *static_cast<Archive *>(state);
        Cursor cursor(a.header.spec, *box);
        uint32_t current = UINT32_MAX, used = 0;
        std::unique_ptr<Byte[]> output(new Byte[window]);
        do {
            uint32_t id = cursor.pos / block;
            if (id != current) {
                a.read_block(id);
                current = id;
            }
            uint32_t n = std::min(cursor.part(), window - used);
            std::memcpy(output.get() + used, a.raw.data() + cursor.pos % block, n);
            used += n;
            if (used == window) {
                require(ar_emit(output.get(), used) == 0);
                used = 0;
            }
            if (!cursor.advance(n)) break;
        } while (true);
        if (used) require(ar_emit(output.get(), used) == 0);
    });
}

int ar_gather(void *state, const ar_budget *, uint32_t count, const uint64_t *indices) {
    return request([&] {
        auto &a = *static_cast<Archive *>(state);
        uint32_t w = width(a.header.spec.type);
        Bytes result(w * count);
        std::vector<uint32_t> order(count);
        for (uint32_t i = 0; i < count; ++i) order[i] = i;
        std::sort(order.begin(), order.end(), [&](uint32_t x, uint32_t y) {
            return indices[x] < indices[y];
        });
        uint32_t current = UINT32_MAX;
        for (auto i : order) {
            Offset pos = indices[i] * w;
            uint32_t id = pos / block;
            if (id != current) {
                a.read_block(id);
                current = id;
            }
            std::memcpy(result.data() + w * i, a.raw.data() + pos % block, w);
        }
        require(ar_emit(result.data(), result.size()) == 0);
    });
}

int ar_commit(void *state, const ar_budget *budget, uint32_t count, const ar_patch *patches) {
    return request([&] {
        auto &a = *static_cast<Archive *>(state);
        a.start_encoder(*budget);
        // Merge the cursors by (block, patch number). Process overlapping
        // patches in submission order and recompress each touched block once.
        using Item = std::pair<uint32_t, uint32_t>;
        std::priority_queue<Item, std::vector<Item>, std::greater<Item>> queue;
        std::vector<Cursor> cursors;
        cursors.reserve(count);
        for (uint32_t p = 0; p < count; ++p) {
            cursors.emplace_back(a.header.spec, patches[p].box);
            queue.emplace(cursors.back().pos / block, p);
        }
        while (!queue.empty()) {
            auto id = queue.top().first;
            a.read_block(id);
            do {
                auto p = queue.top().second;
                queue.pop();
                auto &c = cursors[p];
                while (true) {
                    uint32_t n = c.part();
                    std::memcpy(a.raw.data() + c.pos % block, patches[p].data + c.consumed, n);
                    if (!c.advance(n)) break;
                    if (c.pos / block != id) {
                        queue.emplace(c.pos / block, p);
                        break;
                    }
                }
            } while (!queue.empty() && queue.top().first == id);
            a.write_block(id, *budget);
        }
        a.publish(*budget);
    });
}

int ar_close(void *state) {
    delete static_cast<Archive *>(state);
    return 0;
}
