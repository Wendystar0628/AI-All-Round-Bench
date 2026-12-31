// 当前页是哪一页、哪种语言。Node 生成每一页之前、浏览器打开一页时各设一次，其余模块直接取用。

/** { page, lang, id, path, base }，page 是 home | leaderboard | tasks | task | models | about */
export let route = { page: 'home', lang: 'zh', id: '', path: '', base: '/' };
/** 'zh' | 'en' */
export let lang = 'zh';

let dict = { zh: {}, en: {} };

export function enter(next, words) {
  route = next;
  lang = next.lang;
  dict = words;
}
/** 界面文字表：words('zh').common.nav.home */
export const words = (l) => dict[l] ?? {};
