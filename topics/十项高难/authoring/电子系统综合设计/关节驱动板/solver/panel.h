/* Real KLU only. Each ngspice process runs a single circuit at a time.
 * Keep KLU's symbolic structure, pivot search, and order of column updates.
 * Store a second view of long L columns for contiguous SIMD subtraction.
 * The row permutation only indexes scratch space. It never selects a pivot. */
#include <string.h>

#ifndef COMPLEX
typedef struct {
    int start, length, outliers;
    double *values;
} Panel;

static Panel *panels;
static double *storage, *scratch;
static int *layout;
static int dimension;
static size_t capacity, used;

static void __attribute__((destructor)) release_panels(void)
{
    free(layout);
    free(panels);
    free(storage);
    free(scratch);
}

static int prepare_panels(int n)
{
    if (dimension != n) {
        release_panels();
        dimension = 0;
        layout = malloc((size_t)n * sizeof(int));
        panels = malloc((size_t)n * sizeof(Panel));
        capacity = (size_t)n * 64;
        storage = aligned_alloc(64, capacity * sizeof(double));
        scratch = aligned_alloc(64, ((size_t)n + 7) / 8 * 64);
        if (!panels || !layout || !storage || !scratch) return 0;
        for (int i = 0; i < n; ++i) layout[i] = i;
        dimension = n;
    }
    used = 0;
    memset(scratch, 0, ((size_t)n + 7) / 8 * 64);
    return 1;
}

#ifdef KJ_PIVOT
#define KJ_ROW(i) layout[i]
#else
#define KJ_ROW(i) (i)
#endif

/* Keep the dense end of a column in cache-line units, with isolated
 * entries before it in a short list. Sparse columns use KLU's own arrays.
 * The bounds affect only the representation. Every entry participates. */
static inline void pack_column(int col, const int *index, const double *values, int count)
{
    Panel *panel = panels + col;
    panel->length = 0;
    if (count < 20) return;
    int lo = dimension, hi = 0;
    for (int i = 0; i < count; ++i) {
        int r = KJ_ROW(index[i]);
        lo = MIN(lo, r);
        hi = MAX(hi, r);
    }
    lo = MAX(lo, hi - count * 5 / 4) & ~7;
    int length = ((hi + 8) & ~7) - lo;
    enum { limit = 24 };
    if (used + length + 2 * limit > capacity) return;
    double *a = storage + used;
    memset(a, 0, length * sizeof(double));
    int extra = 0;
    for (int i = 0; i < count; ++i) {
        int r = KJ_ROW(index[i]);
        if (r >= lo) {
            a[r - lo] = values[i];
        } else {
            if (extra == limit) return;
            a[length + 2 * extra] = r;
            a[length + 2 * extra + 1] = values[i];
            ++extra;
        }
    }
    *panel = (Panel){lo, length, extra, a};
    used += length + ((2 * extra + 7) & ~7);
}

static inline void subtract_column(const Panel *p, double *restrict x, double t)
{
    const double *a = __builtin_assume_aligned(p->values, 64);
    double *out = __builtin_assume_aligned(x + p->start, 64);
    for (int i = 0; i < p->length; i += 8)
        for (int j = 0; j < 8; ++j)
            out[i+j] -= t * a[i+j];
    for (int i = p->length; i < p->length + 2 * p->outliers; i += 2)
        x[(int)a[i]] -= t * a[i+1];
}
#else
#define KJ_ROW(i) (i)
#endif
