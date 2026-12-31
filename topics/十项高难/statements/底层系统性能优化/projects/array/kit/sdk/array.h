#ifndef ARRAY_TASK_H
#define ARRAY_TASK_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

enum ar_type {
    AR_U8 = 1, AR_I8, AR_U16, AR_I16, AR_U32, AR_I32, AR_U64, AR_I64,
    AR_F16, AR_BF16, AR_F32, AR_F64
};
enum ar_stage { AR_C = 1, AR_R, AR_L, AR_U, AR_M };
enum {
    AR_AXES = 6,
    AR_MAX_POINTS = 65536,
    AR_MAX_PATCHES = 256,
    AR_MAX_TRANSFER = 8 * 1024 * 1024
};

typedef struct {
    uint32_t rank, type;
    uint64_t shape[AR_AXES];
} ar_spec;

typedef struct {
    uint32_t stage, cpus;
    uint64_t memory_bytes, saved_bytes, work_bytes, encode_ns;
} ar_budget;

typedef struct {
    uint64_t lo[AR_AXES], hi[AR_AXES];
} ar_box;

typedef struct {
    ar_box box;
    const uint8_t *data;
    uint64_t bytes;
} ar_patch;

/* Implement these six functions. Return zero on success. */
int ar_encode(const ar_spec *spec, const ar_budget *budget);
int ar_open(ar_spec *spec_out, void **state_out);
int ar_read(void *state, const ar_budget *budget, const ar_box *box);
int ar_gather(void *state, const ar_budget *budget, uint32_t count,
              const uint64_t *flat_indices);
int ar_commit(void *state, const ar_budget *budget, uint32_t count,
              const ar_patch *patches);
int ar_close(void *state);

/* Provided by the driver. Offsets and lengths are in bytes. */
int ar_source_read(uint64_t offset, void *dst, uint32_t bytes);
int ar_size(uint64_t *bytes_out);
int ar_load(uint64_t offset, void *dst, uint32_t bytes);
int ar_store(uint64_t offset, const void *src, uint32_t bytes);
int ar_resize(uint64_t bytes);
int ar_emit(const void *src, uint32_t bytes);

#ifdef __cplusplus
}
#endif
#endif
