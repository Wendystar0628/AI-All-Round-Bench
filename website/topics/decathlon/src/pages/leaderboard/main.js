// 排行总榜 /leaderboard/ (docs/leaderboard.md). The boards live in mount.js (the 不限时榜 mounts the same ones);
// here the page reads the unlimited line too, for the 不限时 switch at the head of the toolbar.
import { boot } from '../../shell/index.js';
import { t, loadUnlimited } from '../../core/index.js';
import { mountLeaderboard, mountNoData } from './mount.js';

boot(async ({ data }) => {
  if (!data) return mountNoData(t('leaderboard.empty.noData'));
  mountLeaderboard({ data, unl: await loadUnlimited() });
});
