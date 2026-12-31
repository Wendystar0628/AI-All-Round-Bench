static void image_and_heat() {
    constexpr U side = 256, count = side*side;
    vector<double> x(count), y(count);
    constexpr int frame = 640*360*3/2;
    vector<unsigned char> src(frame), last(frame), current(frame);
    for (int pass = 0; pass < 16; ++pass, key += 0x9e3779b9u) {
    for (U i = 0; i < count; ++i) x[i] = double(hash_word(i ^ key)) / 4294967296.0;
    for (int pass = 0; pass != 24; ++pass) {
        for (U i = 0; i < count; ++i) {
            U row = i - i % side;
            double vertical = x[(i + side) % count] + x[(count + i - side) % count];
            double horizontal = x[row + (i+1) % side] + x[row + (i+side-1) % side];
            y[i] = (horizontal + vertical) / 8 + x[i] / 2;
        }
        x.swap(y);
    }
    send(x);
    ifstream f("data", ios::binary);
    int h[4][4] = {{1,1,1,1}, {1,-1,1,-1}, {1,1,-1,-1}, {1,-1,-1,1}};
    for (int t = 0; t < 32; t++) {
        f.read((char*)src.data(), frame);
        if (!f) throw runtime_error("video");
        int off = 0;
        for (int c = 0; c < 3; c++) {
            int width = c ? 320 : 640, height = c ? 180 : 360;
            int shift = ((key >> (t%24)) % 32) / 2 * 2;
            for (int r = 0; r < height; r += 2) for (int col = 0; col < width; col += 2) {
                int from[4], to[4], coeff[4]{};
                for (int j = 0; j < 4; ++j) {
                    int start = off + (r + j/2)*width;
                    from[j] = start + (col + shift) % width + j%2;
                    to[j] = start + col + j%2;
                    for (int k = 0; k < 4; k++)
                        coeff[k] += h[k][j] * (int(src[to[j]]) - int(last[from[j]]));
                }
                for (int j = 0; j < 4; ++j) {
                    int value = last[from[j]];
                    for (int k = 0; k < 4; k++) value += h[j][k] * (coeff[k] / 8) * 2;
                    current[to[j]] = clamp(value, 0, 255);
                }
            }
            off += width*height;
        }
        send(current);
        last.swap(current);
    }
    }
}

static void graph() {
    constexpr int n = 1 << 22;
    vector<U> labels(n), offsets(n + 1), edges(n * 8);
    iota(labels.begin(), labels.end(), 0);
    U state = variant;
    auto rng = [&]() { return hash_word(state += 0x9e3779b9u); };
    for (int i = n; i > 1; i--) swap(labels[i-1], labels[rng() % i]);
    for (int i = 0; i < n; i++) {
        offsets[i] = i*8;
        U base = labels[i]*8;
        edges[base] = labels[(i+1) % n];
        for (int j = 1; j < 8; ++j) {
            U neighbor = j < 5 ? i + (rng() % 2048) - 1024 : rng();
            edges[base+j] = labels[neighbor % n];
        }
    }
    offsets[n] = n*8;
    ofstream g("data", ios::binary);
    g.write((char*)offsets.data(), offsets.size()*4);
    g.write((char*)edges.data(), edges.size()*4);
    g.close();
    if (!g) throw runtime_error("graph write");
    U start = key;
    for (int search = 0; search != 2; ++search) {
    vector<U> distance(n, UINT32_MAX), active, next, levels;
    for (U s = 0; s < 16; ++s) {
        U idx = (start + s * (variant | 1u)) % n;
        active.push_back(idx);
        distance[idx] = 0;
    }
    while (!active.empty()) {
        levels.push_back(active.size());
        for (U u: active) {
            for (int k = 7; k >= 0; --k) {
                U v = edges[u * 8 + k];
                if (distance[v] > levels.size()) {
                    distance[v] = levels.size();
                    next.push_back(v);
                }
            }
        }
        active.swap(next);
        next.clear();
    }
    if (accumulate(levels.begin(), levels.end(), 0u) != n) throw runtime_error("coverage");
    send(distance);
    send(U(levels.size()-1));
    send(levels);
    if (search == 0) {
        vector<U> weights(n/16);
        for (U rank = 0; rank < n/16; rank++) {
            U v = (key + (variant | 1u) * rank) % n;
            U weight = 8 * distance[v];
            for (U at = v * 8; at < (v + 1)*8; ++at)
                weight += distance[edges[at]];
            weights[rank] = weight;
        }
        for (U pass = 0; pass < 4; ++pass) {
            U idx = pass;
            L total = 0;
            for (U i = 1; i <= weights.size(); ++i) {
                total += L(i) * weights[idx];
                idx = (idx + 2*pass + 1) % weights.size();
            }
            send(total);
            start ^= hash_word(total + pass);
        }
    }
    }
}

static void pages() {
    constexpr U n = 384 * 256;
    for (U pass = 0; pass < 2; pass++) {
    L step = ((variant + pass * 19u) % (n/6))*6 + 1;
    U salt = pass ? key ^ 0xa571b2d3u : key;
    vector<bool> visited(n);
    for (U i = 0; i < n; ++i) {
        U pos = (salt + i * step) % n;
        if (visited[pos]) throw runtime_error("page repeated");
        visited[pos] = true;
        L value = L(hash_word(salt ^ pos)) << 32 | hash_word(salt + i);
        send(value);
        if (!(i % 32)) {
            send(U(11 + 2*256 + (i/32 % 2) * 65536));
            send(U(11 + 2*256));
            send(value ^ (L(255) << 56));
            send(value);
            send(value);
        }
    }
    }
}
