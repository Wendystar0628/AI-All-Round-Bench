// Reversible high-lane differencing selected from input samples. The reference
// frame, when used, is immutable and is charged to every archive version.
Bytes reference;
Offset data_start() const { return sizeof(Header)+reference.size(); }
template<class T> static T get(const Byte *p) {
    T x;
    std::memcpy(&x,p,sizeof x);
    return x;
}
template<class T> void transform(Byte *p, uint32_t n, Offset offset, bool inverse) const {
    bool temporal = !reference.empty();
    unsigned shift = sizeof(T)*(temporal ? 4:2);
    T mask = ~T(0) >> shift;
    T prev=0, prev2=0;
    for (uint32_t i=0; i<n; i+=sizeof(T)) {
        T x = get<T>(p+i);
        T h = x >> shift;
        T pred = temporal ? (get<T>(reference.data()+offset%reference.size()+i) >> shift)
                          : (prev*2-prev2);
        T y;
        if (inverse) {
            T diff = (h>>1) ^ (T(0)-(h&1));
            y = (diff+pred)&mask;
        } else {
            T diff = (h-pred)&mask;
            y = ((diff<<1) ^ (T(0)-(diff>>(8*sizeof(T)-shift-1))))&mask;
        }
        prev2 = prev;
        prev = inverse ? y:h;
        T out = (y<<shift) | (x&((T(1)<<shift)-1));
        std::memcpy(p+i,&out,sizeof out);
    }
}
void filter(Byte *p, uint32_t n, Offset offset, bool inverse) const {
    if (header.chunk == block || header.chunk == 0) return;
    if (width(header.spec.type)==4) transform<uint32_t>(p,n,offset,inverse);
    else transform<uint64_t>(p,n,offset,inverse);
}
template<class T> void choose(const ar_budget &budget) {
    if (bytes < block || budget.stage != AR_C) return;
    Bytes first(block), second(block);
    require(ar_source_read(0,first.data(),block)==0);
    Offset frame = bytes/header.spec.shape[0];
    bool try_frame = frame%block==0 && frame<bytes && frame<=budget.memory_bytes/16;
    if (try_frame) require(ar_source_read(frame,second.data(),block)==0);
    uint32_t smooth=0, similar=0;
    for (unsigned i=sizeof(T);i<block;i+=sizeof(T)) {
        auto a=get<T>(first.data()+i), b=get<T>(first.data()+i-sizeof(T));
        smooth += ((a >> (2*sizeof(T)))-(b >> (2*sizeof(T)))+128) < 256;
        if (try_frame)
            similar += ((a >> (4*sizeof(T)))-(get<T>(second.data()+i)>>(4*sizeof(T)))+128)<256;
    }
    if (smooth > 9*(block/sizeof(T))/10) header.chunk = block+1;
    else if (similar > 9*(block/sizeof(T))/10) {
        header.chunk = block+2;
        reference.resize(frame);
        for (Offset i=0; i<frame; i+=window) {
            auto n = std::min<Offset>(window,frame-i);
            require(ar_source_read(i, reference.data()+i,n)==0);
            require(ar_store(sizeof(Header)+i, reference.data()+i,n)==0);
        }
        end = data_start();
    }
}
void load_reference() {
    if (header.chunk != block+2) return;
    reference.resize(bytes/header.spec.shape[0]);
    for (Offset i=0; i<reference.size(); i+=window)
        require(ar_load(sizeof(Header)+i, reference.data()+i, std::min<Offset>(window,reference.size()-i))==0);
}
