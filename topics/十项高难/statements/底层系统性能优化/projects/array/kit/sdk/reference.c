/* Host only. Inputs and ranges have been validated by array_host.py.
 * Return the number of equal bytes before the first difference. */
#include "array.h"
#include <string.h>

static size_t matched(const uint8_t *a, const uint8_t *b, size_t n) {
    if (!memcmp(a, b, n)) return n;
    size_t i = 0;
    while (i < n && a[i] == b[i]) ++i;
    return i;
}

uint64_t reference_box(uint8_t *source, const uint8_t *data, uint32_t width,
                       const ar_spec *spec, const ar_box *box, int patch) {
    uint64_t offset = 0, stride[AR_AXES], step = width;
    for (unsigned i = spec->rank; i-- > 0;) {
        offset += step * box->lo[i];
        stride[i] = step;
        step *= spec->shape[i];
    }
    unsigned axis = spec->rank - 1;
    while (axis && box->lo[axis] == 0 && box->hi[axis] == spec->shape[axis]) --axis;
    size_t span = stride[axis] * (box->hi[axis] - box->lo[axis]);
    uint64_t pos[AR_AXES], done = 0;
    memcpy(pos, box->lo, sizeof(pos));
    for (;;) {
        if (patch) {
            memcpy(source + offset, data + done, span);
        } else {
            size_t n = matched(source + offset, data + done, span);
            if (n != span) return done + n;
        }
        done += span;
        unsigned i = axis;
        for (;;) {
            if (!i) return done;
            --i;
            offset += stride[i];
            if (++pos[i] < box->hi[i]) break;
            offset -= (box->hi[i] - box->lo[i]) * stride[i];
            pos[i] = box->lo[i];
        }
    }
}

uint64_t reference_points(const uint8_t *source, const uint8_t *data, uint32_t width,
                          const uint64_t *indices, uint32_t count) {
    for (uint32_t i = 0; i < count; ++i) {
        size_t n = matched(source + width * indices[i], data + width * i, width);
        if (n != width) return width * i + n;
    }
    return width * count;
}
