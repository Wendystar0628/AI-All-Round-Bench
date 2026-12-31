// Host reference. No guest assembly, threading, page tricks or system emulation.
#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <numeric>
#include <stdexcept>
#include <string>
#include <vector>

using U = uint32_t;
using L = uint64_t;
using namespace std;
static ofstream out;
static U variant, key;
static bool quick, holdout;

template<class T> void send(const T &v) {
    out.write(reinterpret_cast<const char*>(&v), sizeof v);
}
template<class T> void send(const vector<T> &v) {
    out.write(reinterpret_cast<const char*>(v.data()), v.size() * sizeof(T));
}

static U hash_word(U x) {
    U a = (x ^ x >> 16) * 0x7feb352du;
    U b = (a ^ a >> 15) * 0x846ca68bu;
    return b ^ b >> 16;
}

static void queue() {
    U n = 1u << (quick ? 15 : 20);
    vector<U> ordered(n);
    for (U phase = 0; phase < 20; ++phase) {
        U token = hash_word(key + phase);
        for (U i = 0; i < n; ++i) ordered[i] = hash_word(variant + i + hash_word(token ^ i));
        send(ordered);
        send(accumulate(ordered.begin(), ordered.end(), L(0)));
    }
}

static void matrix() {
    constexpr int n = 1 << 20;
    vector<U> a(n*8), x(n), y(n);
    ifstream f("data", ios::binary);
    f.read((char*)a.data(), a.size()*4);
    if (!f) throw runtime_error("matrix");
    for (int i = 0; i < n; ++i) x[i] = hash_word(i + key);
    for (int round = 0; round < 80; ++round) {
        fill(y.begin(), y.end(), 0);
        for (int col = 0; col < 8; ++col) {
            for (int row = 0; row < n; ++row) {
                U packed = a[row*8 + col];
                y[row] += x[(packed ^ key) % n] * (packed/n + 1);
            }
        }
        x.swap(y);
        send(x);
    }
}

// Mathematical evaluator for the generated RV64 functions.
static L function(U s, U id, bool changed) {
    L x = L(s) << 32 | id;
    U w = hash_word((changed ? 0xa571b2d3u : 0u) ^ id ^ s ^ variant);
    for (int j = 0; j != 17; ++j) {
        w = 1013904223u + 1664525u*w;
        x = 2 * ((x + w % 1024) ^ ((w >> 16) % 1024));
    }
    return x;
}

static void code() {
    U count = 8192;
    vector<L> outputs(count);
    for (U i = 0; i < count; ++i) outputs[i] = function(key, i, false);
    send(outputs);
    for (U i = 0; i < count; ++i)
        if ((i ^ key) % 4 == 0) outputs[i] = function(key, i, true);
    send(outputs);
}

// Chronological model, with an explicit visit pattern and no code generation.
static const char *pattern(unsigned epoch, U salt) {
    if (epoch < 2) return "NNNNNRRRRR";
    if (epoch < 4 || (epoch < 6 && (salt & 1))) return "NNNNNRNNNN";
    if (epoch == 6 && !(salt & 1)) return "NRNNNRNNRN";
    return "RNRRNRRRNR";
}

static void stress(vector<U>& seeds) {
    for (int i = 0; i < 8; ++i) send((key >> (i * 4)) & 15u);
    L sums[4] = {};
    U n = 1u << (quick ? 18 : 24);
    U at = variant % n;
    for (U j = 0; j < n; ++j) {
        sums[j % 4] += L(hash_word(at + key)) * (j + 1);
        at = (at + (key | 1u)) % n;
    }
    send(sums);
    unsigned epoch = seeds.size();
    seeds.push_back(key);
    string plan = pattern(epoch, key);
    U unit = quick ? 128 : 4096;
    U prior = 0, fresh = 0;
    for (U i = 0; i < 10 * unit; i++) {
        unsigned generation = epoch;
        U id;
        if (plan.at(i / unit) == 'N') {
            id = fresh++;
        } else {
            if (epoch >= 2) {
                generation = prior / 8 % 2;
                if (epoch >= 6 && i < 8 * unit) generation += 4;
            }
            string from = pattern(generation, seeds.at(generation));
            U size = count(from.begin(), from.end(), 'N') * unit;
            U start = 2 * (key / 4096);
            id = (start + (prior & ~1u) * (holdout ? 251 : 131)) % size + prior % 2;
            ++prior;
        }
        U salt = seeds.at(generation);
        bool edited = epoch >= 3 && generation < 2 && id / 2 % 4 == salt / 256 % 4;
        U r = hash_word(salt ^ variant ^ id ^ (edited ? 0x4ca65d91u : 0u));
        L value = (L(salt) << 32) + i;
        L cell = (L(generation) << 32) + id;
        L neighbor = L(key) + i;
        for (U k = 0; k < 8 * (1 + id % 2); ++k) {
            r = 1013904223u + r * 1664525u;
            value += r % 1024;
            const unsigned op = (id + k) % 16;
            if (!op) {
                cell += 3;
                neighbor += 3;
                value ^= cell;
            } else if (op <= 4) {
                cell ^= value;
                value = cell;
            } else if (op <= 8) {
                if (value % 2) value ^= (r / 65536) % 1024;
            } else {
                value += value;
            }
        }
        send(value);
        send(cell);
        send(neighbor);
    }
}

#include "reference_cases.h"

int main(int argc, char **argv) {
    string name = argv[1];
    variant = stoul(argv[2]);
    quick = stoi(argv[3]) & 1;
    holdout = stoi(argv[3]) & 2;
    vector<U> history;
    out.exceptions(ios::failbit | ios::badbit);
    for (int i = 5; i < argc; ++i) {
        key = stoul(argv[i]);
        out.open(string(argv[4]) + "." + to_string(i-4), ios::binary);
        if (name == "P2") queue();
        else if (name == "P1") matrix();
        else if (name == "S") stress(history);
        else if (name == "C3") code();
        else if (name == "G3") image_and_heat();
        else if (name == "M1") graph();
        else if (name == "M2") pages();
        else throw runtime_error(name);
        out.close();
    }
}
