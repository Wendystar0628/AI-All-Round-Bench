// Generates the pure-JSON resource /Demo/helicopter-24.scene
// Zero host code inside the scene resource; all geometry, textures, materials,
// terrain heightfield, obstacles, helipads, lights, cameras, and default 15s flight record are pure data.

export function createHelicopter24Scene() {
  return {
    format: 'nos-scene-v1',
    name: '24号紫黄直升机 · 高原起降场',
    sourceScenePath: '/Demo/helicopter-24.scene',
    duration: 15.0,
    fps: 30,
    environment: {
      skyTop: '#111f3f',
      skyMid: '#3a5473',
      skyHorizon: '#ee9f62',
      fogColor: '#d7a57c',
      fogNear: 56,
      fogFar: 225,
      ambientColor: '#8194bc',
      ambientIntensity: 0.72,
      hemiSky: '#a8cdf0',
      hemiGround: '#5d4a36',
      hemiIntensity: 0.72,
    },
    lights: [
      {
        id: 'sun',
        type: 'directional',
        color: '#ffe5b8',
        intensity: 2.65,
        pos: [52, 42, 34],
        castShadow: true,
        shadowExtent: 56,
      },
      {
        id: 'rim',
        type: 'directional',
        color: '#88b6ff',
        intensity: 0.68,
        pos: [-42, 24, -36],
        castShadow: false,
      },
    ],
    cameras: {
      cinematic: { pos: [9.5, 4.2, 8.2], target: [0, 1.5, 0], fov: 45 },
    },
    terrain: {
      size: 240,
      segments: 96,
      lowColor: '#476238',
      midColor: '#667948',
      highColor: '#807462',
      waves: [
        { amp: 1.5, fx: 0.042, fz: 0.032, phase: 0.4 },
        { amp: 0.85, fx: 0.082, fz: -0.058, phase: 1.1 },
        { amp: 2.8, fx: 0.021, fz: 0.017, phase: 2.0 },
      ],
      flatPads: [
        { x: 0, z: 0, radius: 10.5, blend: 9.0, y: 0.0 },
        { x: 38, z: -26, radius: 9.5, blend: 9.0, y: 2.2 },
        { x: -20, z: -14, radius: 11.0, blend: 8.0, y: 0.4 },
        { x: 10, z: -26, radius: 6.5, blend: 6.0, y: 0.4 },
      ],
    },
    helipads: [
      {
        id: 'helipad_1',
        name: '1 号主停机坪 (Alpha)',
        pos: [0, 0.05, 0],
        radius: 6.2,
        label: 'H',
        ringColor: '#FDB927',
        padColor: '#3f454f',
      },
      {
        id: 'helipad_2',
        name: '2 号高台停机坪 (Bravo)',
        pos: [38, 2.25, -26],
        radius: 5.8,
        label: 'H2',
        ringColor: '#38bdf8',
        padColor: '#3c434d',
      },
    ],
    obstacles: [
      {
        id: 'hangar_1',
        name: '航空机库 #24',
        kind: 'hangar',
        pos: [-20, 0.4, -14],
        rotY: 0.35,
        size: [12.5, 6.2, 10.0],
        wallColor: '#4c5564',
        roofColor: '#2c3442',
        accentColor: '#FDB927',
        collider: { pos: [-20, 3.5, -14], size: [12.5, 6.2, 10.0] },
      },
      {
        id: 'atc_tower',
        name: '空管指挥塔台',
        kind: 'tower',
        pos: [10, 0.4, -26],
        rotY: -0.4,
        size: [4.6, 13.5, 4.6],
        wallColor: '#cfd6e0',
        glassColor: '#173f5e',
        accentColor: '#552583',
        collider: { pos: [10, 7.1, -26], size: [4.8, 13.5, 4.8] },
      },
      {
        id: 'ridge_tower',
        name: '山脊导航铁塔',
        kind: 'mast',
        pos: [28, 1.8, 18],
        rotY: 0.0,
        size: [2.6, 15.0, 2.6],
        wallColor: '#b93829',
        accentColor: '#f1f5f9',
        collider: { pos: [28, 9.3, 18], size: [2.8, 15.0, 2.8] },
      },
      {
        id: 'fuel_depot',
        name: '航油储罐区',
        kind: 'depot',
        pos: [-16, 0.2, 15],
        rotY: 0.2,
        size: [7.5, 3.8, 4.2],
        wallColor: '#d4dce6',
        accentColor: '#FDB927',
        collider: { pos: [-16, 2.1, 15], size: [7.5, 3.8, 4.2] },
      },
    ],
    vegetation: {
      treeCount: 74,
      treeSeed: 2401,
      treeMinRadius: 23,
      treeMaxRadius: 88,
      grassCount: 640,
      grassSeed: 2402,
      mountainsCount: 28,
      mountainsRadius: 112,
    },
    // 24 号紫黄配色直升机：全部部件、放样流线机身、挤出尾翼、弯曲滑橇与曲面 #24 编号贴图均为纯数据描述
    parts: [
      {
        id: 'fuselage',
        name: '24号主机身',
        role: 'body',
        pickRadius: 1.7,
        pos: [0, 1.44, 0.12],
        subShapes: [
          // 流线放样紫金主舱体（超椭圆截面放样，机鼻修长、客舱饱满、后机身平滑收束至尾梁）
          {
            geom: {
              type: 'loft',
              radialSegments: 32,
              sections: [
                { z: -2.86, rx: 0.02, ry: 0.02, cy: -0.26, sq: 2.0 },
                { z: -2.62, rx: 0.44, ry: 0.34, cy: -0.24, sq: 2.1 },
                { z: -2.18, rx: 0.78, ry: 0.56, cy: -0.18, sq: 2.2 },
                { z: -1.52, rx: 0.96, ry: 0.78, cy: -0.06, sq: 2.3 },
                { z: -0.82, rx: 1.04, ry: 0.94, cy: 0.02, sq: 2.45 },
                { z: 0.15, rx: 1.04, ry: 0.96, cy: 0.02, sq: 2.45 },
                { z: 1.15, rx: 1.03, ry: 0.94, cy: 0.02, sq: 2.45 },
                { z: 1.72, rx: 0.86, ry: 0.80, cy: 0.10, sq: 2.25 },
                { z: 2.25, rx: 0.60, ry: 0.62, cy: 0.24, sq: 2.05 },
                { z: 2.52, rx: 0.02, ry: 0.02, cy: 0.30, sq: 2.0 },
              ],
            },
            material: { color: '#552583', roughness: 0.22, metalness: 0.38, clearcoat: 0.92, clearcoatRoughness: 0.11 },
          },
          // 机腹流线金色导流裙边
          {
            geom: {
              type: 'loft',
              radialSegments: 24,
              sections: [
                { z: -2.28, rx: 0.02, ry: 0.02, cy: -0.50, sq: 2.0 },
                { z: -1.85, rx: 0.58, ry: 0.22, cy: -0.58, sq: 2.6 },
                { z: -0.85, rx: 0.88, ry: 0.26, cy: -0.76, sq: 2.8 },
                { z: 0.95, rx: 0.88, ry: 0.26, cy: -0.76, sq: 2.8 },
                { z: 1.65, rx: 0.58, ry: 0.20, cy: -0.56, sq: 2.4 },
                { z: 1.95, rx: 0.02, ry: 0.02, cy: -0.32, sq: 2.0 },
              ],
            },
            material: { color: '#FDB927', roughness: 0.24, metalness: 0.45, clearcoat: 0.85, clearcoatRoughness: 0.14 },
          },
          // 机鼻金色前缘装饰环与下巴进气唇
          {
            geom: { type: 'torus', radius: 0.52, tube: 0.055 },
            pos: [0, -0.22, -2.42],
            scale: [1.0, 0.76, 1.0],
            material: { color: '#FDB927', roughness: 0.24, metalness: 0.52, clearcoat: 0.8 },
          },
          // 机身两侧金色贯穿腰线饰条
          {
            geom: { type: 'box', size: [2.09, 0.10, 2.75] },
            pos: [0, -0.46, 0.05],
            material: { color: '#FDB927', roughness: 0.24, metalness: 0.48, clearcoat: 0.82 },
          },
          // 前侧舱窗深色镀膜玻璃（贴合机身前段两侧）
          {
            geom: { type: 'box', size: [1.94, 0.42, 0.52] },
            pos: [0, 0.20, -0.76],
            material: { color: '#0e223a', roughness: 0.06, metalness: 0.78, clearcoat: 1.0, clearcoatRoughness: 0.05 },
          },
          // 机身左侧贴体曲面涂装标牌 — 数字 24（与超椭圆放样舱壁完全同形贴合）
          {
            geom: { type: 'curved_hull_decal', rx: 1.04, ry: 0.96, cy: 0.02, sq: 2.45, arc: 0.98, height: 1.88, offset: 0.022 },
            pos: [0, 0.0, 0.24],
            side: 'left',
            material: {
              color: '#ffffff',
              roughness: 0.22,
              metalness: 0.30,
              clearcoat: 0.85,
              clearcoatRoughness: 0.14,
              texture: { type: 'decal_number', text: '24', bg: '#552583', stripe: '#FDB927', textColor: '#FDB927', outline: '#1b0a30' },
            },
          },
          // 机身右侧贴体曲面涂装标牌 — 数字 24（与超椭圆放样舱壁完全同形贴合）
          {
            geom: { type: 'curved_hull_decal', rx: 1.04, ry: 0.96, cy: 0.02, sq: 2.45, arc: 0.98, height: 1.88, offset: 0.022 },
            pos: [0, 0.0, 0.24],
            side: 'right',
            material: {
              color: '#ffffff',
              roughness: 0.22,
              metalness: 0.30,
              clearcoat: 0.85,
              clearcoatRoughness: 0.14,
              texture: { type: 'decal_number', text: '24', bg: '#552583', stripe: '#FDB927', textColor: '#FDB927', outline: '#1b0a30' },
            },
          },
          // 机身底部防撞红闪灯
          {
            geom: { type: 'sphere', radius: 0.085 },
            pos: [0, -1.04, 0.45],
            material: { color: '#ff3b30', emissive: '#ff2d20', emissiveIntensity: 1.7, roughness: 0.2 },
          },
        ],
      },
      {
        id: 'cockpit',
        name: '全景座舱玻璃',
        role: 'body',
        pickRadius: 1.2,
        pos: [0, 1.66, -1.16],
        subShapes: [
          // 流线放样全景风挡玻璃罩
          {
            geom: {
              type: 'loft',
              radialSegments: 28,
              sections: [
                { z: -1.18, rx: 0.02, ry: 0.02, cy: -0.18, sq: 2.0 },
                { z: -0.92, rx: 0.62, ry: 0.36, cy: -0.10, sq: 2.2 },
                { z: -0.42, rx: 0.88, ry: 0.62, cy: 0.06, sq: 2.35 },
                { z: 0.28, rx: 0.95, ry: 0.70, cy: 0.12, sq: 2.4 },
                { z: 0.72, rx: 0.88, ry: 0.64, cy: 0.12, sq: 2.3 },
                { z: 0.95, rx: 0.02, ry: 0.02, cy: 0.10, sq: 2.0 },
              ],
            },
            material: {
              color: '#0c213a',
              roughness: 0.05,
              metalness: 0.76,
              clearcoat: 1.0,
              clearcoatRoughness: 0.04,
              opacity: 0.84,
              transparent: true,
            },
          },
          // 弯曲中框风挡支柱
          {
            geom: {
              type: 'tube_path',
              radius: 0.042,
              segments: 14,
              points: [
                [0, -0.14, -1.12],
                [0, 0.34, -0.78],
                [0, 0.72, -0.25],
                [0, 0.82, 0.38],
              ],
            },
            material: { color: '#24123b', roughness: 0.32, metalness: 0.58 },
          },
          // 左右风挡侧框支柱
          {
            geom: {
              type: 'tube_path',
              radius: 0.036,
              segments: 12,
              points: [
                [-0.78, -0.16, -0.72],
                [-0.86, 0.34, -0.35],
                [-0.80, 0.74, 0.28],
              ],
            },
            material: { color: '#24123b', roughness: 0.32, metalness: 0.58 },
          },
          {
            geom: {
              type: 'tube_path',
              radius: 0.036,
              segments: 12,
              points: [
                [0.78, -0.16, -0.72],
                [0.86, 0.34, -0.35],
                [0.80, 0.74, 0.28],
              ],
            },
            material: { color: '#24123b', roughness: 0.32, metalness: 0.58 },
          },
          // 内部航电仪表台微光
          {
            geom: { type: 'box', size: [0.98, 0.16, 0.34] },
            pos: [0, -0.18, -0.45],
            material: { color: '#0f172a', emissive: '#f59e0b', emissiveIntensity: 0.72, roughness: 0.35, metalness: 0.25 },
          },
          // 双排飞行员座椅头枕
          { geom: { type: 'box', size: [0.30, 0.42, 0.16] }, pos: [-0.28, -0.02, 0.12], material: { color: '#1e2433', roughness: 0.75 } },
          { geom: { type: 'box', size: [0.30, 0.42, 0.16] }, pos: [0.28, -0.02, 0.12], material: { color: '#1e2433', roughness: 0.75 } },
        ],
      },
      {
        id: 'engine_cowling',
        name: '双发涡轴引擎舱',
        role: 'body',
        pickRadius: 1.1,
        pos: [0, 2.40, 0.42],
        subShapes: [
          // 流线放样双发引擎整流罩
          {
            geom: {
              type: 'loft',
              radialSegments: 24,
              sections: [
                { z: -1.35, rx: 0.02, ry: 0.02, cy: -0.08, sq: 2.0 },
                { z: -1.12, rx: 0.54, ry: 0.26, cy: -0.02, sq: 2.4 },
                { z: -0.52, rx: 0.72, ry: 0.38, cy: 0.04, sq: 2.6 },
                { z: 0.62, rx: 0.70, ry: 0.36, cy: 0.04, sq: 2.6 },
                { z: 1.25, rx: 0.48, ry: 0.26, cy: 0.02, sq: 2.3 },
                { z: 1.52, rx: 0.02, ry: 0.02, cy: -0.04, sq: 2.0 },
              ],
            },
            material: { color: '#431a6b', roughness: 0.26, metalness: 0.44, clearcoat: 0.88, clearcoatRoughness: 0.13 },
          },
          // 顶部明金饰条
          {
            geom: { type: 'box', size: [1.38, 0.11, 1.98] },
            pos: [0, 0.22, 0.05],
            material: { color: '#FDB927', roughness: 0.24, metalness: 0.48, clearcoat: 0.82 },
          },
          // 双侧前涡轴进气口
          {
            geom: { type: 'cylinder', radiusTop: 0.17, radiusBottom: 0.19, height: 0.34 },
            pos: [-0.42, 0.04, -1.04],
            rot: [1.5708, 0, 0],
            material: { color: '#111827', roughness: 0.72, metalness: 0.4 },
          },
          {
            geom: { type: 'cylinder', radiusTop: 0.17, radiusBottom: 0.19, height: 0.34 },
            pos: [0.42, 0.04, -1.04],
            rot: [1.5708, 0, 0],
            material: { color: '#111827', roughness: 0.72, metalness: 0.4 },
          },
          // 左右钛合金尾喷排气管与隔热内衬
          {
            geom: { type: 'cylinder', radiusTop: 0.15, radiusBottom: 0.19, height: 0.72 },
            pos: [-0.42, 0.05, 1.32],
            rot: [1.46, 0, -0.24],
            material: { color: '#94a3b8', roughness: 0.30, metalness: 0.88 },
          },
          {
            geom: { type: 'cylinder', radiusTop: 0.11, radiusBottom: 0.11, height: 0.12 },
            pos: [-0.49, 0.09, 1.66],
            rot: [1.46, 0, -0.24],
            material: { color: '#18181b', roughness: 0.9, metalness: 0.2 },
          },
          {
            geom: { type: 'cylinder', radiusTop: 0.15, radiusBottom: 0.19, height: 0.72 },
            pos: [0.42, 0.05, 1.32],
            rot: [1.46, 0, 0.24],
            material: { color: '#94a3b8', roughness: 0.30, metalness: 0.88 },
          },
          {
            geom: { type: 'cylinder', radiusTop: 0.11, radiusBottom: 0.11, height: 0.12 },
            pos: [0.49, 0.09, 1.66],
            rot: [1.46, 0, 0.24],
            material: { color: '#18181b', roughness: 0.9, metalness: 0.2 },
          },
        ],
      },
      {
        id: 'main_rotor_hub',
        name: '主旋翼桨毂与倾斜盘',
        role: 'main_rotor',
        pickRadius: 0.9,
        pos: [0, 3.04, 0.02],
        subShapes: [
          // 钛合金主轴
          {
            geom: { type: 'cylinder', radiusTop: 0.13, radiusBottom: 0.17, height: 0.72 },
            pos: [0, -0.16, 0],
            material: { color: '#475569', roughness: 0.32, metalness: 0.85 },
          },
          // 周期变距倾斜盘环
          {
            geom: { type: 'cylinder', radiusTop: 0.34, radiusBottom: 0.34, height: 0.10 },
            pos: [0, -0.02, 0],
            material: { color: '#94a3b8', roughness: 0.28, metalness: 0.82 },
          },
          // 冠军金桨毂底座
          {
            geom: { type: 'cylinder', radiusTop: 0.44, radiusBottom: 0.48, height: 0.22 },
            pos: [0, 0.19, 0],
            material: { color: '#FDB927', roughness: 0.24, metalness: 0.56, clearcoat: 0.8 },
          },
          // 紫色流线整流帽
          {
            geom: { type: 'sphere', radius: 0.36 },
            pos: [0, 0.32, 0],
            scale: [1.0, 0.46, 1.0],
            material: { color: '#552583', roughness: 0.20, metalness: 0.42, clearcoat: 0.95 },
          },
        ],
      },
      {
        id: 'main_rotor_blades',
        name: '四叶碳纤维主旋翼桨叶',
        role: 'main_rotor',
        pickRadius: 2.25,
        pos: [0, 3.24, 0.02],
        rotorBlurRadius: 5.55,
        subShapes: [
          // 4 片修长翼型主桨叶（含根部夹头、碳纤主翼与高可见金色叶尖警示条）
          { geom: { type: 'box', size: [0.82, 0.09, 0.28] }, pos: [0.68, 0, 0], material: { color: '#475569', roughness: 0.32, metalness: 0.75 } },
          { geom: { type: 'box', size: [4.85, 0.055, 0.33] }, pos: [3.08, 0, 0], material: { color: '#1f1e2c', roughness: 0.30, metalness: 0.48, clearcoat: 0.55 } },
          { geom: { type: 'box', size: [0.72, 0.062, 0.34] }, pos: [5.24, 0, 0], material: { color: '#FDB927', roughness: 0.24, metalness: 0.35 } },

          { geom: { type: 'box', size: [0.82, 0.09, 0.28] }, pos: [-0.68, 0, 0], material: { color: '#475569', roughness: 0.32, metalness: 0.75 } },
          { geom: { type: 'box', size: [4.85, 0.055, 0.33] }, pos: [-3.08, 0, 0], material: { color: '#1f1e2c', roughness: 0.30, metalness: 0.48, clearcoat: 0.55 } },
          { geom: { type: 'box', size: [0.72, 0.062, 0.34] }, pos: [-5.24, 0, 0], material: { color: '#FDB927', roughness: 0.24, metalness: 0.35 } },

          { geom: { type: 'box', size: [0.28, 0.09, 0.82] }, pos: [0, 0, 0.68], material: { color: '#475569', roughness: 0.32, metalness: 0.75 } },
          { geom: { type: 'box', size: [0.33, 0.055, 4.85] }, pos: [0, 0, 3.08], material: { color: '#1f1e2c', roughness: 0.30, metalness: 0.48, clearcoat: 0.55 } },
          { geom: { type: 'box', size: [0.34, 0.062, 0.72] }, pos: [0, 0, 5.24], material: { color: '#FDB927', roughness: 0.24, metalness: 0.35 } },

          { geom: { type: 'box', size: [0.28, 0.09, 0.82] }, pos: [0, 0, -0.68], material: { color: '#475569', roughness: 0.32, metalness: 0.75 } },
          { geom: { type: 'box', size: [0.33, 0.055, 4.85] }, pos: [0, 0, -3.08], material: { color: '#1f1e2c', roughness: 0.30, metalness: 0.48, clearcoat: 0.55 } },
          { geom: { type: 'box', size: [0.34, 0.062, 0.72] }, pos: [0, 0, -5.24], material: { color: '#FDB927', roughness: 0.24, metalness: 0.35 } },
        ],
      },
      {
        id: 'tail_boom',
        name: '紫色锥形尾梁与平尾',
        role: 'body',
        pickRadius: 1.15,
        pos: [0, 1.84, 3.68],
        subShapes: [
          // 放样锥形尾梁（前粗后细，平滑衔接机身与垂尾）
          {
            geom: {
              type: 'loft',
              radialSegments: 22,
              sections: [
                { z: -1.95, rx: 0.58, ry: 0.62, cy: -0.06, sq: 2.1 },
                { z: -0.75, rx: 0.44, ry: 0.48, cy: -0.02, sq: 2.0 },
                { z: 0.75, rx: 0.32, ry: 0.36, cy: 0.04, sq: 2.0 },
                { z: 2.28, rx: 0.20, ry: 0.26, cy: 0.10, sq: 2.0 },
              ],
            },
            material: { color: '#552583', roughness: 0.24, metalness: 0.40, clearcoat: 0.90, clearcoatRoughness: 0.12 },
          },
          // 尾梁双金色识别环
          {
            geom: { type: 'cylinder', radiusTop: 0.36, radiusBottom: 0.39, height: 0.32 },
            pos: [0, 0.02, 0.32],
            rot: [1.54, 0, 0],
            material: { color: '#FDB927', roughness: 0.24, metalness: 0.48, clearcoat: 0.8 },
          },
          {
            geom: { type: 'cylinder', radiusTop: 0.30, radiusBottom: 0.33, height: 0.24 },
            pos: [0, 0.05, 0.96],
            rot: [1.54, 0, 0],
            material: { color: '#FDB927', roughness: 0.24, metalness: 0.48, clearcoat: 0.8 },
          },
          // 机背通信刀状天线
          {
            geom: { type: 'extrude_profile', depth: 0.04, bevel: 0.01, points: [[0, 0], [0.46, 0], [0.62, 0.44], [0.34, 0.44]] },
            pos: [0, 0.40, -0.68],
            rot: [0, 1.5708, 0],
            material: { color: '#e2e8f0', roughness: 0.35, metalness: 0.6 },
          },
          // 后掠梯形水平安定面
          {
            geom: {
              type: 'extrude_profile',
              depth: 0.07,
              bevel: 0.015,
              points: [[-1.18, -0.18], [1.18, -0.18], [1.02, 0.36], [-1.02, 0.36]],
            },
            pos: [0, 0.08, 1.26],
            rot: [1.5708, 0, 0],
            material: { color: '#461d6e', roughness: 0.26, metalness: 0.40, clearcoat: 0.85 },
          },
          // 水平安定面金色端板小翼
          {
            geom: { type: 'extrude_profile', depth: 0.06, bevel: 0.015, points: [[-0.28, -0.22], [0.30, -0.22], [0.38, 0.26], [-0.14, 0.26]] },
            pos: [-1.14, 0.10, 1.28],
            rot: [0, 1.5708, 0],
            material: { color: '#FDB927', roughness: 0.24, metalness: 0.45, clearcoat: 0.8 },
          },
          {
            geom: { type: 'extrude_profile', depth: 0.06, bevel: 0.015, points: [[-0.28, -0.22], [0.30, -0.22], [0.38, 0.26], [-0.14, 0.26]] },
            pos: [1.14, 0.10, 1.28],
            rot: [0, 1.5708, 0],
            material: { color: '#FDB927', roughness: 0.24, metalness: 0.45, clearcoat: 0.8 },
          },
        ],
      },
      {
        id: 'tail_fin',
        name: '后掠垂直尾翼与航行灯',
        role: 'body',
        pickRadius: 1.0,
        pos: [0, 2.38, 5.90],
        subShapes: [
          // 真实后掠翼型垂直尾翼（含下腹防护鳍）
          {
            geom: {
              type: 'extrude_profile',
              depth: 0.16,
              bevel: 0.03,
              points: [
                [-0.58, -0.82],
                [0.24, -0.82],
                [0.44, -0.35],
                [0.98, 1.15],
                [0.22, 1.18],
                [-0.36, -0.15],
              ],
            },
            rot: [0, -1.5708, 0],
            material: { color: '#552583', roughness: 0.22, metalness: 0.40, clearcoat: 0.92, clearcoatRoughness: 0.12 },
          },
          // 垂尾顶部金色闪电识别带
          {
            geom: {
              type: 'extrude_profile',
              depth: 0.19,
              bevel: 0.02,
              points: [
                [0.10, 0.62],
                [0.82, 0.62],
                [0.94, 0.95],
                [0.20, 0.95],
              ],
            },
            rot: [0, -1.5708, 0],
            material: { color: '#FDB927', roughness: 0.24, metalness: 0.48, clearcoat: 0.85 },
          },
          // 尾翼顶部红色频闪航行灯
          {
            geom: { type: 'sphere', radius: 0.12 },
            pos: [0, 1.24, 0.62],
            material: { color: '#ff3b30', emissive: '#ff2d20', emissiveIntensity: 2.0, roughness: 0.18, metalness: 0.1 },
          },
        ],
      },
      {
        id: 'tail_rotor',
        name: '四叶防扭尾桨',
        role: 'tail_rotor',
        pickRadius: 0.85,
        pos: [0.30, 2.28, 6.08],
        subShapes: [
          {
            geom: { type: 'cylinder', radiusTop: 0.14, radiusBottom: 0.16, height: 0.28 },
            rot: [0, 0, 1.5708],
            material: { color: '#FDB927', roughness: 0.26, metalness: 0.62 },
          },
          {
            geom: { type: 'box', size: [0.045, 1.62, 0.15] },
            pos: [0.09, 0, 0],
            material: { color: '#1f1e2c', roughness: 0.34, metalness: 0.46 },
          },
          {
            geom: { type: 'box', size: [0.048, 0.15, 1.62] },
            pos: [0.09, 0, 0],
            material: { color: '#FDB927', roughness: 0.28, metalness: 0.44 },
          },
        ],
      },
      {
        id: 'skids_left',
        name: '左弓形起落架滑橇',
        role: 'body',
        pickRadius: 0.85,
        pos: [-1.18, 0.36, -0.05],
        subShapes: [
          // 弯曲上翘前端的金属滑橇管
          {
            geom: {
              type: 'tube_path',
              radius: 0.075,
              segments: 26,
              points: [
                [0, 0.08, -2.28],
                [0, -0.20, -1.92],
                [0, -0.28, -1.35],
                [0, -0.28, 1.45],
                [0, -0.22, 1.98],
              ],
            },
            material: { color: '#334155', roughness: 0.34, metalness: 0.82 },
          },
          // 前后弯曲弓形横梁支腿
          {
            geom: {
              type: 'tube_path',
              radius: 0.058,
              segments: 12,
              points: [
                [0, -0.26, -0.98],
                [0.22, 0.22, -0.98],
                [0.64, 0.56, -0.98],
              ],
            },
            material: { color: '#475569', roughness: 0.36, metalness: 0.78 },
          },
          {
            geom: {
              type: 'tube_path',
              radius: 0.058,
              segments: 12,
              points: [
                [0, -0.26, 0.92],
                [0.22, 0.22, 0.92],
                [0.64, 0.56, 0.92],
              ],
            },
            material: { color: '#475569', roughness: 0.36, metalness: 0.78 },
          },
          // 金色防滑登机踏板
          { geom: { type: 'box', size: [0.22, 0.04, 1.15] }, pos: [-0.04, -0.21, -0.08], material: { color: '#FDB927', roughness: 0.38, metalness: 0.52 } },
        ],
      },
      {
        id: 'skids_right',
        name: '右弓形起落架滑橇',
        role: 'body',
        pickRadius: 0.85,
        pos: [1.18, 0.36, -0.05],
        subShapes: [
          {
            geom: {
              type: 'tube_path',
              radius: 0.075,
              segments: 26,
              points: [
                [0, 0.08, -2.28],
                [0, -0.20, -1.92],
                [0, -0.28, -1.35],
                [0, -0.28, 1.45],
                [0, -0.22, 1.98],
              ],
            },
            material: { color: '#334155', roughness: 0.34, metalness: 0.82 },
          },
          {
            geom: {
              type: 'tube_path',
              radius: 0.058,
              segments: 12,
              points: [
                [0, -0.26, -0.98],
                [-0.22, 0.22, -0.98],
                [-0.64, 0.56, -0.98],
              ],
            },
            material: { color: '#475569', roughness: 0.36, metalness: 0.78 },
          },
          {
            geom: {
              type: 'tube_path',
              radius: 0.058,
              segments: 12,
              points: [
                [0, -0.26, 0.92],
                [-0.22, 0.22, 0.92],
                [-0.64, 0.56, 0.92],
              ],
            },
            material: { color: '#475569', roughness: 0.36, metalness: 0.78 },
          },
          { geom: { type: 'box', size: [0.22, 0.04, 1.15] }, pos: [0.04, -0.21, -0.08], material: { color: '#FDB927', roughness: 0.38, metalness: 0.52 } },
        ],
      },
      {
        id: 'nose_sensor',
        name: '机头光电球与探照灯',
        role: 'body',
        pickRadius: 0.65,
        pos: [0, 0.88, -2.38],
        subShapes: [
          { geom: { type: 'cylinder', radiusTop: 0.14, radiusBottom: 0.16, height: 0.22 }, pos: [0, 0.20, 0.08], material: { color: '#1e293b', roughness: 0.35, metalness: 0.7 } },
          { geom: { type: 'sphere', radius: 0.23 }, material: { color: '#111827', roughness: 0.24, metalness: 0.75 } },
          { geom: { type: 'sphere', radius: 0.11 }, pos: [0, -0.02, -0.19], material: { color: '#fef3c7', emissive: '#fde68a', emissiveIntensity: 1.75, roughness: 0.08, metalness: 0.1 } },
        ],
      },
    ],
    // 统一飞行物理参数（由 /apps/player_scene.nos 读取；默认演出、实时排演与保存回放共享 100% 同一套非线性不稳定动力学！）
    flightModel: {
      gravity: 9.81,
      maxThrust: 19.2,
      instability: 7.5,
      dampPR: 0.12,
      ctrlTorque: 18.0,
      trimPitch: 0.24,
      trimRoll: -0.20,
      drag: 0.34,
      initialState: {
        pos: [0, 0.0, 0],
        rot: [0, -0.65, 0],
        vel: [0, 0, 0],
        rotorRpm: 0.32,
        tailRpm: 0.32,
      },
    },
    // 默认 15 秒演出记录：由与排演完全相同的六自由度不稳定动力学预先录制的真实闭环控制时序
    // 0.0~1.3s 地面旋翼加速下洗 -> 1.3~3.1s 平稳离地爬升 -> 3.1~7.3s 谷地盘旋展示双侧 24 号涂装
    // -> 7.3~9.05s 尾桨故障征兆(浓烟火花抖动) -> 9.05~11.35s 失控自旋俯冲 -> ~11.35s 开阔草坡撞击高潮 -> 11.4~15.0s 碎片贴地停稳与持续烟火余波
    defaultRecord: generateDefaultPerformanceRecord(),
  };
}

function r4(v) {
  return Math.round(v * 10000) / 10000;
}

function generateDefaultPerformanceRecord() {
  // 与 /apps/player_scene.nos 中 step_physics 100% 同一套方程与参数！
  const dt = 1.0 / 30.0;
  const gravity = 9.81;
  const maxThrust = 19.2;
  const instab = 7.5;
  const dampPR = 0.12;
  const ctrlTorque = 18.0;
  const trimPitch = 0.24;
  const trimRoll = -0.20;
  const drag = 0.34;

  const waves = [
    { amp: 1.5, fx: 0.042, fz: 0.032, phase: 0.4 },
    { amp: 0.85, fx: 0.082, fz: -0.058, phase: 1.1 },
    { amp: 2.8, fx: 0.021, fz: 0.017, phase: 2.0 },
  ];
  const flatPads = [
    { x: 0, z: 0, radius: 10.5, blend: 9.0, y: 0.0 },
    { x: 38, z: -26, radius: 9.5, blend: 9.0, y: 2.2 },
    { x: -20, z: -14, radius: 11.0, blend: 8.0, y: 0.4 },
    { x: 10, z: -26, radius: 6.5, blend: 6.0, y: 0.4 },
  ];

  function terrainY(x, z) {
    let h = 0;
    for (const w of waves) h += w.amp * Math.sin(x * w.fx + w.phase) * Math.cos(z * w.fz - w.phase * 0.5);
    for (const pad of flatPads) {
      const d = Math.hypot(x - pad.x, z - pad.z);
      if (d <= pad.radius) h = pad.y;
      else if (d < pad.radius + pad.blend) {
        const u = (d - pad.radius) / pad.blend;
        const sm = u * u * (3 - 2 * u);
        h = pad.y * (1 - sm) + h * sm;
      }
    }
    return h;
  }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function wrapAng(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  // 仿真初始态与 flightModel.initialState 完全一致
  let pos = [0, 0, 0];
  let vel = [0, 0, 0];
  let rot = [0, -0.65, 0];
  let angVel = [0, 0, 0];
  let rotorRpm = 0.32;
  let tailRpm = 0.32;
  let altInt = 0;
  let crashed = false;
  const controlTrack = [];
  const faultStartT = 7.55;

  for (let step = 0; step < 450; step++) {
    const t = step * dt;
    let tx = 0, ty = 0, tz = 0, desYaw = -0.65, rTarget = 1.0;

    if (t < 1.25) {
      // 停机坪旋翼加速，下洗草浪与尘土渐起
      tx = 0; ty = 0.0; tz = 0; desYaw = -0.65;
      rTarget = 0.32 + (t / 1.25) * 0.68;
    } else if (t < 3.0) {
      // 平稳离地与优雅爬升
      const u = (t - 1.25) / 1.75;
      tx = u * 4.2; ty = 0.6 + u * 7.2; tz = -u * 3.6; desYaw = -0.65 + u * 0.42;
    } else if (t < 5.5) {
      // 越过起降场前飞并展示机身左侧/右侧 24 号涂装
      const u = (t - 3.0) / 2.5;
      tx = 4.2 + u * 16.5; ty = 7.8 + Math.sin(u * Math.PI) * 3.2; tz = -3.6 - u * 11.4; desYaw = -0.23 + u * 1.15;
    } else if (t < 7.55) {
      // 宽弧度盘旋转回阳光开阔谷地
      const u = (t - 5.5) / 2.05;
      tx = 20.7 - u * 5.8; ty = 9.5 + u * 3.0; tz = -15.0 + u * 14.2; desYaw = 0.92 + u * 1.12;
    } else if (t < 9.25) {
      // 尾桨故障征兆期（1.7s）：黑烟、火花与偏航抖动中勉力维持高度
      const u = (t - 7.55) / 1.7;
      tx = 14.9 - u * 2.4; ty = 12.6 + u * 0.4; tz = -0.8 + u * 4.6; desYaw = 2.04;
    } else {
      tx = 12.5; ty = 0.0; tz = 3.8; desYaw = 2.04;
    }

    let collective = 0.15, pitchCmd = 0, rollCmd = 0, yawCmd = 0.35;

    if (t < 1.25) {
      collective = 0.18 + (t / 1.25) * 0.28;
      pitchCmd = clamp((-rot[0]) * 6.0 - angVel[0] * 1.35, -1, 1);
      rollCmd = clamp((-rot[2]) * 6.0 - angVel[2] * 1.35, -1, 1);
      yawCmd = 0.35;
    } else if (t < 9.25) {
      const altErr = ty - pos[1];
      altInt = clamp(altInt + altErr * dt, -3.0, 3.0);
      const vyDes = clamp(altErr * 1.45 + altInt * 0.25, -4.0, 5.5);
      collective = clamp(0.511 + (vyDes - vel[1]) * 0.24, 0.12, 1.38);

      const dx = tx - pos[0];
      const dz = tz - pos[2];
      const dist = Math.hypot(dx, dz);
      const maxSpd = dist > 6 ? 8.0 : clamp(dist * 1.1, 0, 6.2);
      const vxDes = dist > 0.2 ? (dx / dist) * maxSpd : 0;
      const vzDes = dist > 0.2 ? (dz / dist) * maxSpd : 0;

      const cy = Math.cos(rot[1]);
      const sy = Math.sin(rot[1]);
      const vErrX = vxDes - vel[0];
      const vErrZ = vzDes - vel[2];
      const fwdErr = -sy * vErrX - cy * vErrZ;
      const rightErr = cy * vErrX - sy * vErrZ;

      const pitchDes = clamp(-fwdErr * 0.052, -0.28, 0.28);
      const rollDes = clamp(-rightErr * 0.052, -0.28, 0.28);

      pitchCmd = clamp((pitchDes - rot[0]) * 6.0 - angVel[0] * 1.35, -1, 1);
      rollCmd = clamp((rollDes - rot[2]) * 6.0 - angVel[2] * 1.35, -1, 1);
      const yawErr = wrapAng(desYaw - rot[1]);
      yawCmd = clamp(0.35 + yawErr * 2.4 - angVel[1] * 1.25, -1, 1);
    } else if (!crashed) {
      // 9.25s 后尾桨彻底失效：旋翼扭矩与姿态失控驱动连贯自旋俯冲，在 ~11.35s 撞击开阔草坡
      const u = clamp((t - 9.25) / 2.1, 0, 1);
      collective = 0.62 - u * 0.30;
      // 轻度挣扎配平使自旋俯冲清晰持续 ~2.1 秒而非瞬间翻滚
      pitchCmd = clamp((-0.26 - rot[0]) * 1.2 - angVel[0] * 0.38, -0.5, 0.5);
      rollCmd = clamp((0.32 * Math.sin(t * 2.4) - rot[2]) * 1.1 - angVel[2] * 0.35, -0.5, 0.5);
      yawCmd = 0.0;
      rTarget = 0.80;
    } else {
      collective = 0; pitchCmd = 0; rollCmd = 0; yawCmd = 0; rTarget = 0;
    }

    const qCol = r4(collective);
    const qPit = r4(pitchCmd);
    const qRol = r4(rollCmd);
    const qYaw = r4(yawCmd);
    const qRt = r4(rTarget);

    controlTrack.push({
      t: r4(t),
      collective: qCol,
      pitch: qPit,
      roll: qRol,
      yaw: qYaw,
      rotorTarget: qRt,
    });

    // 与 /apps/player_scene.nos step_physics 完全一致的步进积分（使用量化后的控制量确保 0 漂移）
    if (!crashed) {
      let tailAuth = 1.0, engineScale = 1.0, faultShudder = 0.0, faultSevere = false;
      let rtUse = qRt;
      const tNext = t + dt;
      if (tNext >= faultStartT) {
        const fAge = tNext - faultStartT;
        if (fAge < 1.70) {
          tailAuth = 1.0 - 0.36 * (fAge / 1.70);
          faultShudder = Math.sin(tNext * 28.0) * 0.48 * (fAge / 1.70);
        } else {
          faultSevere = true;
          tailAuth = 0.0;
          rtUse = 0.78;
          engineScale = 0.68;
        }
      }
      rotorRpm += (rtUse - rotorRpm) * clamp(dt * 2.2, 0, 1);
      const tailTgt = faultSevere ? 0.0 : rotorRpm;
      tailRpm += (tailTgt - tailRpm) * clamp(dt * 4.5, 0, 1);

      const mainTorque = -2.45 * rotorRpm * (0.45 + 0.55 * qCol);
      const tailTorque = 6.95 * tailAuth * qYaw * tailRpm;
      const yawAcc = mainTorque + tailTorque - angVel[1] * 0.85 + faultShudder * 2.4;
      let pitchAcc = qPit * ctrlTorque * rotorRpm + instab * rot[0] + trimPitch - angVel[0] * dampPR + faultShudder * 0.9;
      let rollAcc = qRol * ctrlTorque * rotorRpm + instab * rot[2] + trimRoll - angVel[2] * dampPR;
      if (faultSevere) {
        pitchAcc += -1.05;
        rollAcc += 0.85 * Math.sin(tNext * 3.1);
      }

      const gy0 = terrainY(pos[0], pos[2]);
      const onGround = pos[1] <= gy0 + 0.06;
      if (onGround && qCol * maxThrust * rotorRpm * engineScale <= gravity * 0.95) {
        angVel[0] *= 0.6; angVel[1] *= 0.7; angVel[2] *= 0.6;
        rot[0] *= 0.85; rot[2] *= 0.85;
      } else {
        angVel[0] += pitchAcc * dt; angVel[1] += yawAcc * dt; angVel[2] += rollAcc * dt;
        rot[0] = clamp(rot[0] + angVel[0] * dt, -1.45, 1.45);
        rot[1] = rot[1] + angVel[1] * dt;
        rot[2] = clamp(rot[2] + angVel[2] * dt, -1.45, 1.45);
      }

      const thrust = qCol * maxThrust * rotorRpm * rotorRpm * engineScale;
      const cp = Math.cos(rot[0]), sp = Math.sin(rot[0]);
      const cr = Math.cos(rot[2]), sr = Math.sin(rot[2]);
      const cy = Math.cos(rot[1]), sy = Math.sin(rot[1]);
      const lx = -sr, ly = cp * cr, lz = sp * cr;
      const wx = lx * cy + lz * sy, wy = ly, wz = -lx * sy + lz * cy;

      vel[0] += (thrust * wx - vel[0] * drag) * dt;
      vel[1] += (thrust * wy - gravity - vel[1] * drag * 0.6) * dt;
      vel[2] += (thrust * wz - vel[2] * drag) * dt;
      pos[0] = clamp(pos[0] + vel[0] * dt, -105, 105);
      pos[1] += vel[1] * dt;
      pos[2] = clamp(pos[2] + vel[2] * dt, -105, 105);

      const gy = terrainY(pos[0], pos[2]);
      if (pos[1] <= gy) {
        const vImpact = -vel[1];
        const hSpd = Math.hypot(vel[0], vel[2]);
        const tilt = Math.hypot(rot[0], rot[2]);
        pos[1] = gy;
        if (vImpact > 4.2 || tilt > 0.58 || (hSpd > 7.5 && vImpact > 2.0) || faultSevere) {
          crashed = true;
        } else {
          vel[1] = 0; vel[0] *= Math.max(0, 1 - 5 * dt); vel[2] *= Math.max(0, 1 - 5 * dt);
        }
      }
    }
  }

  return {
    events: [
      { t: faultStartT, type: 'fault', fault: 'tail_rotor' },
    ],
    controlTrack,
  };
}
