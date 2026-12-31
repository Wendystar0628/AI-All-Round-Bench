// 机器人运动控制。一座赛场，三个项目并排建在里面，镜头在它们之间平移。文字写在场边的围挡上。坐标按 1440 × 950 排
import { html, lang, pick, t, tv } from '../../../../core/index.js';
import { mark, stageBox } from '../../../../stage/view.js';
import { hard, limit, number, pin, sketch, title } from '../frame.js';
import { boards, stadium } from './stadium.js';
import still from './still.json' with { type: 'json' };

const H = 950;
export default ({ data, task, about, hard: two, gap }) => html`<section class="scene scene-robot" style="--H:${H}">
  <div class="wide rb-field">
    ${stadium(H)}
    ${stageBox({
      frame: [1440, H], still: still.wide, phone: { frame: [390, 400], still: still.phone }, className: 'wide', label: t('task.robot.alt'),
      inside: html`${mark(t('task.robot.com'), { id: 'com', x: 700, y: 420, px: 180, py: 200, side: 'none' })}${mark(t('task.robot.arc'), { id: 'arc', x: 1010, y: 292, px: 268, py: 58, side: 'bottom' })}`,
    })}
  </div>
  ${boards(H)}
  <header ${pin(72, 34, 640, { cls: 'rb-head' })}>${number(data, task)}${title(task, tv('task.robot.title'))}<div class="rb-under"><p class="s-name">${pick(task.title)}</p>${limit(task)}</div></header>
  <p ${pin(lang === 'en' ? 690 : 716, 48, lang === 'en' ? 470 : 424, { cls: 's-text rb-say', d: 0.35 })}>${about.join(gap)}</p>
  <div ${pin(1192, 0, 180, { cls: 'rb-flags3' })} role="group" aria-label="${t('task.robot.pick')}">${task.items.map((x, i) => html`<button type="button" class="rb-banner" data-event="${x.key}" aria-pressed="${String(i === 0)}"><span>${pick(x.name)}</span></button>`)}</div>
  <div ${pin(72, 792, 404, { cls: 'rb-a', d: 0.55 })}>${hard(two[0])}</div>
  <div ${pin(972, 792, 396, { cls: 'rb-b', d: 0.7 })}>${hard(two[1])}</div>
  <div ${pin(526, 722, 388, { cls: 'rb-box' })}>
    <p class="rb-state">${sketch()}<b data-state aria-live="polite">${t('task.robot.ready')}</b></p>
    <label class="rb-speed"><span>${t('task.robot.speed')}</span><input type="range" min="0" max="100" value="60" data-speed><output><b data-value>4.5</b>${t('task.robot.unit')}</output></label>
    <div class="rb-acts"><span class="rb-lab">${t('task.robot.shape')}</span><div class="rb-shape" role="group" aria-label="${t('task.robot.shape')}">${tv('task.robot.shapes').map(([v, x]) => html`<button type="button" data-shape="${v}" aria-pressed="false">${x}</button>`)}</div><button type="button" class="btn is-main is-small" data-go>${t('task.robot.go')}</button></div>
  </div>
</section>`;
