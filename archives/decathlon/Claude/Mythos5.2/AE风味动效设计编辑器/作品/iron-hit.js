import {
  envelopeTimes, noiseEdges, noiseNormalizers, noiseLevels,
  ringTimes, tuningTimes, ringModes
} from "./forge-timbre.js";

export const ironImpactOffset = 0.317;
export const ironRate = 48000;
const tau = Math.PI * 2;

// Each envelope has one cursor, moving forward as the strike unfolds.
function envelope(times, values) {
  let segment = 0;
  return time => {
    while (segment + 1 < times.length && time >= times[segment + 1]) segment++;
    if (time <= times[0] || segment === times.length - 1) return values[segment];
    const u = (time - times[segment]) / (times[segment + 1] - times[segment]);
    return values[segment] + u * (values[segment + 1] - values[segment]);
  };
}

function whiteNoise(seed) {
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return ((seed >>> 0) / 2147483648 - 1) * Math.sqrt(3);
  };
}

function section(hz, highpass) {
  const omega = tau * hz / ironRate, cos = Math.cos(omega);
  const alpha = Math.sin(omega) / Math.sqrt(2), den = 1 + alpha;
  const b = (highpass ? 1 + cos : 1 - cos) / (2 * den);
  const b1 = (highpass ? -2 : 2) * b, a1 = -2 * cos / den, a2 = (1 - alpha) / den;
  let z1 = 0, z2 = 0;
  return input => {
    const out = b * input + z1;
    z1 = b1 * input - a1 * out + z2;
    z2 = b * input - a2 * out;
    return out;
  };
}

function noiseBand(low, high, seed) {
  const noise = whiteNoise(seed);
  const hpA = section(low, true), hpB = section(low, true);
  const lpA = section(high, false), lpB = section(high, false);
  return () => lpB(lpA(hpB(hpA(noise()))));
}

function limit(x) {
  return Math.abs(x) < .65 ? x : Math.sign(x) * (.65 + .33 * Math.tanh((Math.abs(x) - .65) / .33));
}

let cached;
export function ironSamples() {
  if (cached) return cached;
  const count = Math.round(.8892 * ironRate);
  const left = new Float32Array(count), right = new Float32Array(count);
  const width = envelope([0,180,220,270,320,380,500,700,890], [.022,.025,.12,.23,.305,.46,.55,.49,.45]);
  const balance = envelope([0,185,245,310,370,500,890], [0,0,.097,.018,-.012,.02,0]);
  const bands = noiseEdges.slice(0,-1).map((low,i) => ({
    mid: noiseBand(low, noiseEdges[i+1], 0x4cd7abf + i * 37541),
    side: noiseBand(low, noiseEdges[i+1], 0x68adfc5 + i * 86297),
    level: envelope(envelopeTimes, noiseLevels.map(row => row[i])),
    gain: noiseNormalizers[i]
  }));
  const modes = ringModes.map(([tuning,levels],i) => ({
    pitch: envelope(tuningTimes,tuning), gain: envelope(ringTimes,levels),
    phase: (i * .381966 % 1) * tau, side: i % 2 ? -1 : 1
  }));
  const bodyPitch = envelope([0,210,242,280,315,360,450,520,610,720,890],
    [290,290,190,255,211,170,230,301,271,205,190]);
  let bodyPhase = 0;
  for (let i = 0; i < count; i++) {
    const t = i / ironRate, ms = t * 1000, w = width(ms), pan = balance(ms);
    let mid = 0, side = 0;
    bodyPhase += tau * bodyPitch(ms) / ironRate;
    bands.forEach((band,index) => {
      let g = band.level(ms);
      if (index === 1) {
        mid += Math.sin(bodyPhase) * g * .77;
        g *= .84;
      }
      mid += band.mid() * g * band.gain;
      side += band.side() * g * band.gain;
    });
    for (const mode of modes) {
      mode.phase += tau * mode.pitch(ms) / ironRate;
      const g = mode.gain(ms);
      mid += g * Math.sin(mode.phase);
      side += mode.side * g * Math.cos(mode.phase);
    }
    const impact = t - ironImpactOffset;
    if (impact >= 0 && impact < .014) {
      const attack = (1 - Math.exp(-impact / .00018)) * Math.exp(-impact / .0032);
      mid += attack * (.22 * Math.sin(tau * 4470 * impact) + .13 * Math.sin(tau * 6520 * impact));
    }
    const scale = 1 / Math.sqrt(1 + w*w);
    left[i] = Math.round(limit((mid + w*side) * scale * (1-pan)) * 32767) / 32768;
    right[i] = Math.round(limit((mid - w*side) * scale * (1+pan)) * 32767) / 32768;
  }
  cached = [left,right];
  return cached;
}

export function makeForgeStrike(context) {
  const channels = ironSamples();
  const buffer = context.createBuffer(2, channels[0].length, ironRate);
  channels.forEach((pcm,index) => buffer.copyToChannel(pcm,index));
  return buffer;
}

