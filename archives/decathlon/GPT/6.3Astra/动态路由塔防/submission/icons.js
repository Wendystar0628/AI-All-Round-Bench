const paths={
logo:'M2 4l10-3 10 3-2 12-8 7-8-7z M6 7l6 3 6-3M7 12l5 3 5-3M12 10v10',
book:'M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15M5 8l4 1m6 0 4-1',
sound:'M3 9v6h4l5 4V5L7 9zM16 8q4 4 0 8m3-11q7 7 0 14',
mute:'M3 9v6h4l5 4V5L7 9zM16 9l6 6m0-6-6 6',
settings:'M3 6h18M3 12h18M3 18h18M8 4v4m8 2v4m-7 2v4',
play:'M7 4l12 8-12 8z',right:'M3 12h17m-6-6 6 6-6 6',close:'M5 5l14 14M19 5 5 19',
pause:'M7 5v14m9-14v14',speed:'M3 5l7 7-7 7m10-14 7 7-7 7',menu:'M3 6h18M3 12h18M3 18h18',
eye:'M1 12q11-16 22 0-11 16-22 0M16 12a4 4 0 1 0-8 0 4 4 0 0 0 8 0',
home:'M4 11l8-8 8 8v10h-6v-7h-4v7H4z',
cam:'M3 9V4h5M16 4h5v5M3 15v5h5m8 0h5v-5M7 12h10m-5-5v10',
cpu:'M4 4h16v16H4zM9 9h6v6H9zM8 1v3m8-3v3M8 20v3m8-3v3M1 8h3m-3 8h3m16-8h3m-3 8h3',
intel:'M12 1l9 11-9 11-9-11zM3 12h18M12 6v12',
shield:'M3 5l9-3 9 3-2 11-7 6-7-6zM8 11l3 3 5-6',
0:'M2 6h20v14H2zM2 11h20M2 15.5h20M8 6v5m8-5v5m-4 0v4.5m-5 0V20m10-4.5V20',
1:'M3 8l9-5 9 5v9l-9 5-9-5zM3 8l9 5 9-5m-9 5v9M8 6l8 5',
2:'M3 21V4h6v17H3zm12 0V4h6v17h-6zM9 8h6M9 12h6M9 16h6',
3:'M3 21l6-10 12-8-8 13zM3 4v5M.5 6.5h5m12 12h5M20 16v5',
4:'M3 9V4h6m6 0h6v5M3 15v5h6m6 0h6v-5M2 12h20M9 9l3-2 3 2m-6 6 3 2 3-2',
5:'M8.5 3h7v5.5H21v7h-5.5V21h-7v-5.5H3v-7h5.5z',
6:'M12 2l9 5v10l-9 5-9-5V7zM8 8l8 8m0-8-8 8',
7:'M4 4l8 5 8-5M4 10l8 5 8-5M4 16l8 5 8-5',
8:'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v6l4 2',
wave:'M1 12h5l4-9 4 18 4-9h5',check:'M4 12l5 5L20 6',
demo:'M2 4h20v16H2zM10 9l5 3-5 3z',up:'M4 12l8-8 8 8m-16 7 8-8 8 8',
bug:'M6 8h12v6a6 6 0 1 1-12 0zM8 8a4 4 0 0 1 8 0M3 4l3 6M1 13h5m-3 7 3-4m15-12-3 6m5 3h-5m3 7-3-4M12 12v7',
grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'}
export const icon=(k,s=21)=>`<svg style="width:${s}rem;height:${s}rem" viewBox="0 0 24 24" fill="${k=='play'?'currentColor':'none'}" stroke="currentColor" stroke-width="${k=='pause'?4:1.8}" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[k]}"/></svg>`
export function thumb(i){
let s='<svg viewBox="0 0 120 80" style="width:120rem;height:80rem" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round">'
s+='<path d="M3 53l53 24 59-27-53-24z" fill="currentColor" fill-opacity=".09"/><path opacity=".55" d="M3 57l53 24 59-27M28 64l57-27M15 58l57-27M88 60L37 38M99 55L48 33"/>'
function tower(x,y,w,h){s+=`<g transform="translate(${x} ${y})"><path fill="#0c203c" d="M0 0l${w} -${w/2}v-${h}l-${w} -${w/2} -${w} ${w/2}v${h}z"/><path fill="currentColor" fill-opacity=".34" d="M0 0v-${h}l${w} -${w/2}v${h}z"/><path d="M0 -${h}l-${w} -${w/2}"/>`
for(let a=4;a<h;a+=5)s+=`<path opacity=".75" d="M-3 -${a}l-${w-5} -${(w-5)*.5}"/>`
s+='</g>'}
if(!i){tower(35,55,13,24);tower(58,54,17,41);tower(85,57,12,29);tower(55,69,13,13)}
if(i==1){tower(34,56,14,32);tower(85,55,14,32);s+='<path d="M33 19Q58 -7 85 19M46 31h26M46 36h26M46 41h26" stroke-dasharray="3 2"/>';tower(60,69,11,15)}
if(i==2){tower(40,49,8,34);tower(59,41,8,34);tower(79,53,14,24);tower(51,67,19,15);s+='<path d="M44 33v-9l22 11v9M83 20v-9l12 6v22"/>'}
return s+'</svg>'}
