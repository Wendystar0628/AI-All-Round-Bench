// Included inside the released Archive. Ordinary block cache and bounded redo log.
// The on-disk prefix is the original archive followed by zero or more batches.
// A marked tag identifies a final u64 footer holding the original prefix length.
struct Patch { ar_box box; Offset n; };
struct Span { uint32_t dst, pos, count; };
std::vector<std::vector<Span>> edits;
Bytes log_data, cache;
std::vector<uint32_t> tags;
Offset prefix_bytes = 0;
bool ready = false;

void open_cache(const ar_budget &budget) {
    if (ready) return;
    ready = true;
    auto blocks = (bytes + block - 1)/block;
    Offset capacity = budget.memory_bytes > (80ull << 20)
        ? budget.memory_bytes - (80ull << 20) : budget.memory_bytes/4;
    if (bytes > capacity) capacity = std::min<Offset>(capacity, 16ull << 20);
    auto entries = std::min<Offset>(blocks, capacity/block);
    tags.assign(entries, UINT32_MAX);
    cache.resize(entries*block);
    if (!log_data.empty()) {
        edits.resize(blocks);
        Offset pos = 0;
        while (pos < log_data.size()) {
            Patch p;
            require(pos + sizeof(p) <= log_data.size());
            std::memcpy(&p, log_data.data()+pos, sizeof(p));
            pos += sizeof(p);
            require(p.n <= log_data.size()-pos);
            Cursor c(header.spec, p.box);
            do {
                auto n = c.part();
                require(c.consumed + n <= p.n);
                edits.at(c.pos/block).push_back({uint32_t(c.pos%block), uint32_t(pos+c.consumed), n});
                if (!c.advance(n)) break;
            } while (true);
            pos += p.n;
        }
    }
}

void read_block(uint32_t id) {
    auto slot = id % tags.size();
    auto ptr = cache.data() + slot*block;
    if (tags[slot] != id) {
        load_original(id);
        if (!edits.empty()) for (auto item : edits[id])
            std::memcpy(raw.data()+item.dst, log_data.data()+item.pos, item.count);
        std::memcpy(ptr, raw.data(), block_size(id));
        tags[slot] = id;
    } else {
        std::memcpy(raw.data(), ptr, block_size(id));
    }
}

void reset_cache() {
    ready = false;
    edits.clear();
    tags.clear();
}

void load_log(Offset &size) {
    if (header.tag == magic) return;
    require(header.tag == magic+1 && size >= sizeof(Header)+sizeof(Offset));
    require(ar_load(size-sizeof(Offset), &prefix_bytes, sizeof(Offset)) == 0);
    require(prefix_bytes >= sizeof(Header) && prefix_bytes < size-sizeof(Offset));
    log_data.resize(size - prefix_bytes - sizeof(Offset));
    for (Offset i=0; i<log_data.size(); i+=window)
        require(ar_load(prefix_bytes+i, log_data.data()+i,
                        std::min<Offset>(window, log_data.size()-i)) == 0);
    size = prefix_bytes;
    header.tag = magic;
}

bool append(const ar_budget &budget, uint32_t count, const ar_patch *patches) {
    Offset n = count*sizeof(Patch);
    for (uint32_t i=0; i<count; ++i) n += patches[i].bytes;
    prefix_bytes = end + directory_size();
    Offset len = log_data.size()+n;
    if (!AR_LOG || !header.chunk || budget.memory_bytes < (96ull << 20) ||
        len > budget.memory_bytes/16 || prefix_bytes + len + sizeof(Offset) > budget.saved_bytes)
        return false;
    auto start = log_data.size();
    log_data.resize(len);
    auto pos = start;
    for (uint32_t i=0; i<count; ++i) {
        Patch p{patches[i].box, patches[i].bytes};
        std::memcpy(log_data.data()+pos, &p, sizeof(p));
        pos += sizeof(p);
        std::memcpy(log_data.data()+pos, patches[i].data, p.n);
        pos += p.n;
    }
    for (Offset i=start; i<len; i+=window)
        require(ar_store(prefix_bytes+i, log_data.data()+i, std::min<Offset>(window, len-i)) == 0);
    require(ar_store(prefix_bytes+len, &prefix_bytes, sizeof(Offset)) == 0);
    uint32_t tag = magic+1;
    require(ar_store(0, &tag, sizeof(tag)) == 0);
    reset_cache();
    return true;
}

void drain(const ar_budget &budget) {
    // Rewrite the blocks touched by older patches before switching to in-place writes.
    for (uint32_t i=0; i<edits.size(); ++i) if (!edits[i].empty()) {
        read_block(i);
        write_block(i, budget);
    }
    log_data.clear();
    edits.clear();
}

bool rewrite_raw(uint32_t count, const ar_patch *patches) {
    if (header.chunk || bytes > cache.size()) return false;
    for (uint32_t i=0; i<tags.size(); ++i) if (tags[i]!=i) read_block(i);
    for (uint32_t i=0; i<count; ++i) {
        Cursor c(header.spec, patches[i].box);
        do {
            auto n = c.part();
            std::memcpy(cache.data()+c.pos, patches[i].data+c.consumed,n);
            if (!c.advance(n)) break;
        } while (true);
    }
    for (Offset i=0; i<bytes; i+=AR_MAX_TRANSFER)
        require(ar_store(sizeof(Header)+i, cache.data()+i,
                         std::min<Offset>(AR_MAX_TRANSFER, bytes-i)) == 0);
    return true;
}
