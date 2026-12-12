const {app,BrowserWindow,ipcMain}=require('electron'),path=require('path'),fs=require('fs')
const arg=(k,d)=>{
 const i=process.argv.indexOf('--'+k)
 return app.commandLine.getSwitchValue(k)||(i>=0?process.argv[i+1]:null)||d
}
app.setPath('userData',path.resolve(arg('data-dir',path.join(app.getPath('appData'),'LanIsles'))))
app.commandLine.appendSwitch('force-device-scale-factor','1')
const stateFile=path.join(app.getPath('userData'),'desktop.json')
ipcMain.on('state',(e,data)=>{
 if(e.sender!==win?.webContents)return
 try{
  if(data===undefined)e.returnValue=fs.existsSync(stateFile)?fs.readFileSync(stateFile,'utf8'):'{}'
  else{fs.writeFileSync(stateFile+'.tmp',data,'utf8');fs.renameSync(stateFile+'.tmp',stateFile);e.returnValue=true}
 }catch{e.returnValue=data===undefined?'{}':false}
})
for(let s of ['disable-background-timer-throttling','disable-renderer-backgrounding','disable-backgrounding-occluded-windows','mute-audio'])app.commandLine.appendSwitch(s)
app.commandLine.appendSwitch('disable-features','CalculateNativeWinOcclusion,WebContentsOcclusion')
let win
app.whenReady().then(()=>{
 win=new BrowserWindow({width:+arg('width',1600),height:+arg('height',960),useContentSize:true,autoHideMenuBar:true,backgroundColor:'#1e4159',webPreferences:{nodeIntegration:false,contextIsolation:true,webviewTag:true,backgroundThrottling:false,sandbox:true,preload:path.join(__dirname,'preload.cjs')}})
 win.removeMenu()
 let wc=win.webContents
 // Windows 完全遮挡时，主动请求极小的合成帧，防止指针移动等待 compositor ack。
 let busy=false
 let refresh=setInterval(async()=>{
   if(wc.isDestroyed()){clearInterval(refresh);return}
   if(busy)return
   busy=true
   try{await wc.capturePage({x:0,y:0,width:1,height:1},{stayHidden:true,stayAwake:true})}catch{}
   finally{busy=false}
 },48)
 wc.on('will-navigate',e=>e.preventDefault())
 wc.setWindowOpenHandler(()=>({action:'deny'}))
 wc.on('will-attach-webview',(e,p,params)=>{delete p.preload;Object.assign(p,{nodeIntegration:false,contextIsolation:true,sandbox:true,backgroundThrottling:false,webSecurity:true})
 if(!/^https?:\/\//i.test(params.src))e.preventDefault()})
 wc.on('did-attach-webview',(_,g)=>{
 g.setAudioMuted(true);g.setBackgroundThrottling(false)
 g.session.setPermissionRequestHandler((a,b,cb)=>cb(false))
 g.on('will-navigate',(e,url)=>{if(!/^https?:/i.test(url))e.preventDefault()})
 g.setWindowOpenHandler(({url})=>{if(/^https?:/i.test(url))wc.send('newPage',url);return {action:'deny'}})
 })
 win.loadFile('index.html')
})
app.on('window-all-closed',()=>app.quit())
