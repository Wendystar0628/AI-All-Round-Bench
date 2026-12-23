// Procedural sound (placeholder wiring; synthesis follows).
export class SoundSystem {
  constructor() {
    this.enabled = false;
  }
  setEnabled(on) {
    this.enabled = on;
  }
  unlockIfEnabled() {}
  handle() {}
}
