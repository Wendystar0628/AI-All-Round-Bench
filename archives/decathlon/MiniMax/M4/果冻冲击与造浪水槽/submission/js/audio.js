/* 音效（占位，稍后实现） */
(function (root) {
  'use strict';
  const Sfx = {
    enabled: true, ctx: null,
    unlock() {}, setEnabled(v) { this.enabled = v; }, setScene() {}, play() {}, setWave() {},
  };
  root.Sfx = Sfx;
})(typeof window !== 'undefined' ? window : globalThis);
