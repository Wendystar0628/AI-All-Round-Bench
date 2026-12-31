/* Small freestanding helpers the compiler can emit for struct/array operations. */
void *memset(void *dst, int value, unsigned long n) {
    unsigned char *p=dst;
    while (n--) *p++=value;
    return dst;
}

void *memcpy(void *dst, const void *src, unsigned long n) {
    unsigned char *p=dst;
    const unsigned char *q=src;
    while (n--) *p++=*q++;
    return dst;
}

int memcmp(const void *a, const void *b, unsigned long n) {
    const unsigned char *p=a, *q=b;
    for (unsigned long i=0; i<n; i++)
        if (p[i]!=q[i]) return p[i]-q[i];
    return 0;
}
