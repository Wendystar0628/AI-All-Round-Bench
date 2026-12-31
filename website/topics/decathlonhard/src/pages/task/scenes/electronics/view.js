// 膝关节驱动板：电池的直流从左下进来，过了驱动板变成依次错开的三相，流进右上方膝关节里的电机。两岸也这样变，左边平直，过了板子起伏成三层波形
import { html, pick, t, tv } from '../../../../core/index.js';
import { mark, stageBox } from '../../../../stage/view.js';
import { hard, limit, number, pin, sketch, title } from '../frame.js';
import { SLIM, WIDE } from './layout.js';
import still from './still.json' with { type: 'json' };

const say = (k) => t(`task.electronics.${k}`), place = (k) => mark(say(k), { id: `t-${k}`, x: WIDE.labels[k][0], y: WIDE.labels[k][1], px: SLIM.labels[k][0], py: SLIM.labels[k][1], side: 'none' });

export default ({ data, task, about, hard: hards, gap }) => html`<section class="scene scene-electronics" style="--H:${WIDE.h}">
  <div class="el-fig">
    <canvas class="wide el-back" aria-hidden="true"></canvas>
    ${stageBox({ frame: [WIDE.w, WIDE.h], still: still.wide, phone: { frame: [SLIM.w, SLIM.h], still: still.phone }, className: 'wide', label: say('alt'), inside: html`${['battery', 'motor', 'knee', 'phase'].map(place)}${mark(say('board'), { id: 'board', x: 566, y: 300, px: 60, py: 178, side: 'right' })}${mark(say('fet'), { id: 'fet', x: 764, y: 318, px: 214, py: 178, side: 'bottom' })}` })}
    <canvas class="wide el-front" aria-hidden="true"></canvas>
    <div class="el-rotor" tabindex="0" role="slider" aria-label="${say('rotor')}" aria-valuemin="0" aria-valuemax="360" aria-valuenow="60" style="--mx:${WIDE.motor.x - 20};--my:${WIDE.motor.y + 12};--mr:${WIDE.motor.k * 40};--nx:${SLIM.motor.x - 10};--ny:${SLIM.motor.y + 6};--nr:${SLIM.motor.k * 44}"></div>
    <img data-knee src="/src/pages/task/scenes/electronics/knee.webp" alt="" hidden><img data-battery src="/src/pages/task/scenes/electronics/battery.webp" alt="" hidden>
  </div>
  <header${pin(72, 34, 470, { cls: 's-head' })}>${number(data, task)}${title(task, tv('task.electronics.title'))}</header>
  <div${pin(72, 296, 440, { cls: 'say', d: 0.3 })}><p class="s-lead">${pick(task.line)}</p>${limit(task)}<p class="s-text">${about.join(gap)}</p></div>
  <div${pin(960, 612, 424, { cls: 'say2', d: 0.45 })}>
    ${hards.map(hard)}
    <div class="el-demo">
      <svg data-scope viewBox="0 0 424 176" role="img" aria-label="${say('scope')}"><path data-n="heat" class="heat"/><path class="axis" d="M0 158H424"/><path class="top" d="M0 34H424"/><text x="424" y="26" text-anchor="end">${say('limit')}</text><path data-n="wave" class="wave"/><path data-n="hot" class="hot"/><text data-n="heat-text" y="148">${say('heat')}</text><text data-n="spike-text"></text></svg>
      <div class="bar-play" style="--at:.42"><span>${say('slow')}</span><input type="range" min="0" max="100" value="42" data-speed aria-label="${say('speed')}"><span>${say('fast')}</span></div>
      <p class="el-key">${say('temp')}<i></i>${sketch()}</p>
    </div>
  </div>
  <p${pin(72, 1050, 620, { cls: 'el-tip', d: 1.6 })}>${say('tip')}</p>
</section>`;
