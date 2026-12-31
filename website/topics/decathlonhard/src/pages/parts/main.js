import { boot } from '../../shell/boot.js';
import { createScatter, wireParts } from '../../charts/index.js';
import { wireToc } from '../../reading/toc.js';
import { getBasis, onBasis } from '../../ui/index.js';

boot(({ data, root }) => {
  if (!data.order.length) return;
  const withItems = data.tasks.filter((x) => x.items?.length);
  root.querySelectorAll('.pt').forEach((el, i) => wireParts(el, data, withItems[i]));
  const s = createScatter(root.querySelector('#scatter'), data, { basis: getBasis() });
  wireToc(root);
  onBasis((b) => s.update({ basis: b }));
});
