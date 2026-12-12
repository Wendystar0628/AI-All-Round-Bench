const pages=new Map()
let count=0
function address(url){return /^https?:\/\//i.test(url)?url:url.includes('.')?'https://'+url:'https://www.bing.com/search?q='+encodeURIComponent(url)}
export function openWeb(el,id,focus){
 el.innerHTML='<div class="tabs bar"></div><div class="bar nav"><button data-testid="browser-back">←</button><button data-testid="browser-forward">→</button><button data-testid="browser-reload">↻</button><input class="grow" data-testid="browser-address" placeholder="搜索或输入网址"><button data-testid="browser-go">前往</button></div><div class="pages grow"></div><div class="status"></div>'
 let [tabs,nav,body,status]=el.children,[back,fwd,reload,input,go]=nav.children
 let list=[],cur
 function refresh(){
  tabs.replaceChildren()
  for(let t of list){
   let b=document.createElement('button');b.dataset.testid='browser-tab';b.dataset.tabId=t.tabId
   b.textContent=t.title||t.url;b.className=t===cur?'sel':'';b.onclick=()=>{cur=t;refresh()}
   let x=document.createElement('button');x.dataset.testid='browser-close-tab';x.dataset.tabId=t.tabId;x.textContent='×'
   x.onclick=()=>{list.splice(list.indexOf(t),1);t.view.remove();if(t===cur)cur=list.at(-1);if(!cur)add();else refresh()}
   tabs.append(b,x);t.view.style.display=t===cur?'flex':'none'
  }
  let plus=document.createElement('button');plus.dataset.testid='browser-new-tab';plus.textContent='＋';plus.onclick=()=>add();tabs.append(plus)
  if(document.activeElement!==input)input.value=cur.url
  reload.textContent=cur.loadState==='loading'?'×':'↻'
  status.textContent=cur.err|| (cur.loadState==='loading'?'正在连接…':'')
  for(let x of el.querySelectorAll('[data-testid]')){x.dataset.windowId=id;x.dataset.systemId='outer';x.ariaLabel=x.dataset.testid}
 }
 function add(url='https://www.bilibili.com/'){
  let view=document.createElement('webview')
  view.partition='persist:surf';view.src=url
  let t={tabId:String(++count),windowId:id,view,url,loadState:'loading'}
  list.push(t);cur=t;view.addEventListener('focus',focus);body.append(view)
  for(let evt of ['did-navigate','did-navigate-in-page','page-title-updated','did-start-loading','did-stop-loading','did-fail-load','dom-ready'])view.addEventListener(evt,e=>{
   if(!view.isConnected)return
   if(evt==='did-start-loading'){t.loadState='loading';t.err=''}
   if(evt==='did-stop-loading'&&!t.err)t.loadState='loaded'
   if(evt==='did-fail-load'&&e.isMainFrame&&e.errorCode!==-3){t.loadState='failed';t.err='加载失败 · '+e.errorDescription+'　点击刷新重试'}
   if(e.url&&e.isMainFrame!==false)t.url=e.url
   if(e.title)t.title=e.title
   refresh()
  })
  refresh()
 }
 back.onclick=()=>cur.view.goBack();fwd.onclick=()=>cur.view.goForward()
 reload.onclick=()=>cur.loadState==='loading'?cur.view.stop():cur.view.reload()
 go.onclick=()=>{let url=address(input.value.trim());if(/^https?:\/\//i.test(url)){input.blur();cur.url=url;cur.view.loadURL(url).catch(e=>{if(e.code!=='ERR_ABORTED'){cur.err='加载失败 · 点击刷新重试';cur.loadState='failed';refresh()}})}}
 input.onkeydown=e=>{if(e.key==='Enter')go.onclick()}
 pages.set(id,{el,list,add});add()
}
window.onNewPage(url=>{for(let p of pages.values())if(p.el.isConnected)p.add(url)})
export function browsers(){let out=[];for(let [id,p] of pages){if(!p.el.isConnected)pages.delete(id);else out.push(...p.list.map(({view,...x})=>x))}return out}
