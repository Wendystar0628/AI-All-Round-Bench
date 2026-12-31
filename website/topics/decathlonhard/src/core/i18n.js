// 界面文字在 src/i18n/<语言>/<文件>.json，common 全站共用，其余一页一份。缺英文时先显示中文。
//
//   t('common.nav.home')                    '首页'
//   t('home.models', { n: 3 })              '{n} 个型号' 里的占位换成值
//   英文按数量变形：{ "one": "{n} model", "other": "{n} models" }，取 vars.n
//   tv('about.list')                        原样取出数组或对象
//   pick({ zh, en })                        数据里的双语字段
import { lang, words } from './env.js';

const dig = (l, key) => key.split('.').reduce((o, k) => o?.[k], words(l));
const plural = { zh: new Intl.PluralRules('zh-CN'), en: new Intl.PluralRules('en') };

function form(v, l, n) {
  if (typeof v === 'string') return v;
  return typeof v?.other === 'string' ? (v[plural[l].select(Number(n))] ?? v.other) : undefined;
}

export function t(key, vars = {}) {
  const v = form(dig(lang, key), lang, vars.n) ?? form(dig('zh', key), 'zh', vars.n) ?? key;
  return v.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m));
}

export const tv = (key) => dig(lang, key) ?? dig('zh', key);

export const pick = (o) => (o == null ? '' : typeof o === 'string' ? o : o[lang] || o.zh || '');
