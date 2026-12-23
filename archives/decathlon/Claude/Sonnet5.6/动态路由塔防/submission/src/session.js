// One battle on screen: owns the simulation, HUD and input, and steps them.
import { Game, STEP } from './sim/game.js';
import { MAPS } from './sim/maps.js';
import { Hud } from './ui/hud.js';
import { Controller } from './ui/controller.js';

export class Session {
  constructor(app, mapId, { mode = 'play', interactive = true, seed } = {}) {
    this.app = app;
    this.view = app.view;
    this.mapId = mapId;
    this.mode = mode;
    const map = MAPS[mapId];
    this.view.setMap(map);
    this.game = new Game(map, { mode, seed });
    this.speed = 1;
    this.paused = false;
    this.menuOpen = false;
    this.acc = 0;
    this.endTimer = null;
    this.hud = new Hud(app.ui, this, app.portraits);
    this.controller = new Controller(this, app.canvas, this.hud, { interactive });
    this.fit(true);
  }

  /** Leave room for the HUD panels around the board. */
  fit(snap = false) {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    this.view.fit({ left: 18.8 * rem, right: 15 * rem, top: 4.6 * rem, bottom: 10.4 * rem }, snap);
  }

  destroy() {
    this.controller.destroy();
    this.hud.destroy();
  }

  setSpeed(k) { this.speed = k; if (this.paused) this.paused = false; this.app.audio.ui('tick'); }
  togglePause() { this.paused = !this.paused; this.app.audio.ui('tick'); }

  callWave() { this.act(() => this.game.callWave()); }

  /** Run a player action and reflect its events immediately, even while paused. */
  act(fn) {
    const result = fn();
    this.flush();
    return result;
  }

  flush() {
    const events = this.game.drainEvents();
    if (!events.length) return;
    this.view.handle(events, this.game);
    this.hud.handle(events);
    this.app.audio.handle(events, this.game, this.view);
    for (const ev of events) if (ev.type === 'over') this.endTimer = 2.4;
  }

  /** Advance the battle by exactly `steps` fixed steps and refresh the view. */
  advance(steps, ambient) {
    for (let i = 0; i < steps; i++) {
      this.game.step(STEP);
      this.flush();
    }
    this.present(steps * STEP, ambient);
  }

  present(battleDt, ambient) {
    this.view.rig.update(ambient);
    this.view.update(this.game, battleDt, ambient);
    this.hud.update(ambient);
    this.controller.update(ambient);
  }

  tick(realDt) {
    let steps = 0;
    if (!this.paused && !this.menuOpen && !this.game.over) {
      this.acc += realDt * this.speed;
      steps = Math.floor(this.acc / STEP);
      if (steps > 30) { steps = 30; this.acc = 0; } else this.acc -= steps * STEP;
    }
    const halted = this.paused || this.menuOpen;
    // after the verdict the scene keeps playing its last effects
    const battleDt = this.game.over && !halted ? realDt : null;
    for (let i = 0; i < steps; i++) {
      this.game.step(STEP);
      this.flush();
    }
    this.present(battleDt ?? steps * STEP, realDt);
    if (this.endTimer != null) {
      this.endTimer -= realDt;
      if (this.endTimer <= 0) {
        this.endTimer = null;
        this.app.showResult(this);
      }
    }
  }
}
