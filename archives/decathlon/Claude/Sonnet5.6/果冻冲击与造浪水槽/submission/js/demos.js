// The four built-in performances. Each one fixes its parameters, the moments in
// simulated time at which things happen, a playback-rate curve (slow motion) and
// a camera path, both expressed in demo (video) time.

const pose = (target, yaw, pitch, dist, fov = 0.6) => ({ target, yaw, pitch, dist, fov });

export const DEMOS = {
  'jelly-center': {
    title: '正中单击',
    scene: 'jelly',
    duration: 7.6,
    params: { softness: 1, toughness: 1, ball: 'steel', mass: 3, height: 0.5, target: 0 },
    // playback speed (simulated seconds per video second) at video times
    rate: [[0, 0.52], [0.3, 0.5], [0.45, 0.1], [2.1, 0.1], [2.6, 0.36], [3.6, 0.42], [4.3, 0.85], [6.6, 0.85], [7.6, 0.3]],
    camera: [
      [0.0, pose([0.0, 0.22, 0.0], 0.32, 0.27, 1.2)],
      [0.55, pose([0.0, 0.12, 0.0], 0.2, 0.33, 0.82)],
      [2.0, pose([0.0, 0.1, 0.0], -0.02, 0.3, 0.72)],
      [2.9, pose([0.0, 0.19, 0.0], -0.12, 0.3, 0.98)],
      [4.4, pose([0.02, 0.11, 0.03], -0.22, 0.42, 1.04)],
      [7.6, pose([0.1, 0.06, 0.08], -0.3, 0.52, 1.2)],
    ],
    events: [
      [0.0, (s) => { const b = s.drop('steel', 0, 0, 0.34, 3.4, [0, -1.1, 0]); b.wx = 2; b.wz = -1.4; }],
    ],
  },

  'jelly-multi': {
    title: '连击',
    scene: 'jelly',
    duration: 9.8,
    params: { softness: 1, toughness: 1, ball: 'steel', mass: 3, height: 0.5, target: 0 },
    rate: [[0, 0.5], [0.9, 0.45], [1.4, 0.3], [2.1, 0.3], [2.6, 0.1], [5.0, 0.11], [5.8, 0.4], [7.2, 0.72], [8.8, 0.6], [9.8, 0.2]],
    camera: [
      [0.0, pose([0.0, 0.2, 0.0], -0.34, 0.33, 1.18)],
      [1.2, pose([0.0, 0.13, 0.0], -0.22, 0.37, 0.96)],
      [2.5, pose([0.0, 0.12, 0.0], -0.06, 0.4, 0.88)],
      [4.2, pose([0.0, 0.07, 0.0], 0.1, 0.62, 0.84)],
      [6.4, pose([0.0, 0.06, 0.0], 0.4, 0.62, 1.0)],
      [9.8, pose([0.0, 0.05, 0.02], 0.68, 0.64, 1.12)],
    ],
    events: [
      [0.0, (s) => s.drop('brass', -0.025, 0.012, 0.2, 1.8, [0.02, -1.2, 0])],
      [0.33, (s) => s.drop('steel', 0.035, -0.01, 0.36, 3.0, [-0.05, -1.0, 0])],
      [0.62, (s) => s.drop('iron', -0.004, 0.006, 0.6, 8.0, [0, -2.0, 0])],
    ],
  },

  'jelly-offset': {
    title: '偏击',
    scene: 'jelly',
    duration: 7.8,
    params: { softness: 1.0, toughness: 1.3, ball: 'stone', mass: 4.0, height: 0.45, target: 2 },
    rate: [[0, 0.3], [0.5, 0.26], [1.0, 0.24], [2.2, 0.34], [3.0, 0.7], [6.4, 0.85], [7.8, 0.3]],
    camera: [
      [0.0, pose([0.34, 0.17, 0.0], 0.04, 0.26, 1.2)],
      [0.9, pose([0.34, 0.11, 0.02], 0.1, 0.3, 1.0)],
      [2.0, pose([0.16, 0.09, 0.08], 0.14, 0.4, 1.08)],
      [3.6, pose([-0.02, 0.07, 0.1], 0.1, 0.48, 1.3)],
      [7.8, pose([-0.06, 0.05, 0.1], -0.02, 0.56, 1.45)],
    ],
    events: [
      // a brass ball waits on the table as something to run into
      [0.0, (s) => s.world.addBall({ type: 'brass', position: [0.19, 0.042, 0.2] })],
      [0.0, (s) => s.world.addBall({ type: 'stone', position: [0.6, 0.26, 0.06], velocity: [-2.0, -0.4, -0.05], mass: 4.0 })],
    ],
  },

  'tank-full': {
    title: '风浪',
    scene: 'tank',
    duration: 19.8,
    params: {},
    rate: [[0, 0.55], [0.9, 0.55], [2.2, 1.0], [4.5, 1.1], [9.0, 1.0], [9.8, 0.42], [12.2, 0.45], [13.0, 1.05], [19.0, 1.1], [19.8, 0.6]],
    camera: [
      [0.0, pose([0.02, 0.2, 0.0], 0.26, 0.3, 2.85)],
      [1.6, pose([-0.12, 0.2, 0.0], 0.14, 0.22, 2.35)],
      [3.6, pose([-0.24, 0.16, 0.0], 0.02, 0.12, 1.95)],
      [5.6, pose([-0.16, 0.19, 0.0], -0.16, 0.14, 2.1)],
      [8.0, pose([0.05, 0.2, 0.0], -0.2, 0.24, 2.7)],
      [10.0, pose([0.45, 0.27, 0.0], -0.42, 0.17, 1.85)],
      [12.4, pose([0.62, 0.29, 0.0], -0.62, 0.22, 1.85)],
      [14.8, pose([0.04, 0.2, 0.0], -0.12, 0.3, 2.75)],
      [19.8, pose([0.0, 0.17, 0.0], 0.14, 0.24, 2.55)],
    ],
    // groups drop into calm water, then the drive steps up until the crests
    // break, and stops so the tank can settle
    events: [
      [0.05, (s) => s.release()],
      [3.0, (s) => { s.setParams({ amp: 0.34 }); s.setWave(true); }],
      [5.4, (s) => s.setParams({ amp: 0.62 })],
      [7.6, (s) => s.setParams({ amp: 1.0 })],
      [12.4, (s) => s.setWave(false)],
    ],
  },
};

export const RUN_IDS = ['jelly-center', 'jelly-multi', 'jelly-offset', 'tank-full'];
