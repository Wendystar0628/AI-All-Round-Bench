#include "engine.hpp"
#include <chrono>
#include <cstdint>
#include <cstring>
#pragma GCC optimize("O3")
#pragma GCC target("avx2")
// ---- tunables -------------------------------------------------------------
static double TL_MS=40, TL1_MS=800;
// policy: H,em,co,dp,msn,mse,mg,psi,phi,wn,we,wd,fl1,fl2,hn,wh
// 20 search on, 21 rollout len, 22 growth weight cap
static double PRM[64]={0,0,0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0,0,0, 1,40,40,16,0.3,0.01,0,1000,1,0.2,0,1,1,2,0};
// 20 search on, 21 rollout len, 22 growth weight cap, 23 opponent models, 24 abort margin, 25 policy bias, 26 worst-case weight, 27 random variants, 28 follow own params, 29 jitter, 30 -, 31 reuse last plan, 32 focus rounds, 33 focus gain mult, 34 mission edit prob
// ---- fast state -----------------------------------------------------------
typedef int16_t V __attribute__((vector_size(32)));
typedef char VB __attribute__((vector_size(32)));
enum{L=32,R=32,T=20,NW=2,TP=12};
struct alignas(32) W{ union{V v[NW];int16_t a[L];}; };
static int N; static W GR; static int DI[24][24]; static int8_t NBR[24][24],NBD[24][24];
struct alignas(32) FS{ W v,o1,o2; W arr[R][2]; int t,turn,last; uint8_t cnt[R]; }; // last: absolute turn index of the latest arrival
struct Ord{int8_t f,t;int16_t x;};
struct OL{int n;Ord o[96];void add(int f,int t,int x){if(n<96&&x>0)o[n++]={(int8_t)f,(int8_t)t,(int16_t)x};}};
struct alignas(32) TL{ W need[2][T+1]; W own[2][T+1]; W av[2],def[2],lost[2],fin[2]; W c[T+1]; int len; };
static inline V vmax(V a,V b){return a>b?a:b;} static inline V vmin(V a,V b){return a<b?a:b;}
static void timeline(const FS&s,TL&L_){
 V one=V{}+1;const int TT=std::min((int)T,std::max((int)TP,s.last-s.turn+1));L_.len=TT;
 for(int r=0;r<NW;++r){
  V v=s.v.v[r],o1=s.o1.v[r],o2=s.o2.v[r],g=GR.v[r];
  V h1=o1,h2=o2,a1=v&o1,a2=v&o2,l1=V{},l2=V{},d1=V{},d2=V{};
  L_.own[0][0].v[r]=o1;L_.own[1][0].v[r]=o2;L_.need[0][0].v[r]=V{};L_.need[1][0].v[r]=V{};
  for(int t=1;t<=TT;++t){
   int k=(s.t+t)&(R-1);
   v+=g&(o1|o2);
   if(!s.cnt[k]){V a=v&o1,b=v&o2,c=v&~(o1|o2);L_.need[0][t].v[r]=b+c-a+one;L_.need[1][t].v[r]=a+c-b+one;L_.c[t].v[r]=c;L_.own[0][t].v[r]=o1;L_.own[1][t].v[r]=o2;continue;}
   V a=(v&o1)+s.arr[k][0].v[r],b=(v&o2)+s.arr[k][1].v[r],c=v&~(o1|o2);
   V bc=vmax(b,c),ac=vmax(a,c);
   L_.need[0][t].v[r]=bc-a+one;L_.need[1][t].v[r]=ac-b+one;L_.c[t].v[r]=c;
   V mx=vmax(a,bc),mid=vmax(vmin(b,c),vmin(a,bc));
   V tie=mx==mid;V n1=tie?o1:(V)(a==mx),n2=tie?o2:(V)((b==mx)&~(a==mx));
   V s1=a-b;
   a1=h1?vmin(a1,s1):a1;a2=h2?vmin(a2,-s1):a2;
   V x1=h1&~n1,x2=h2&~n2;V tt=V{}+(int16_t)t;
   l1=x1?tt:l1;l2=x2?tt:l2;d1=x1?(b-a+one):d1;d2=x2?(a-b+one):d2;
   h1&=n1;h2&=n2;
   v=mx-mid;o1=n1;o2=n2;
   L_.own[0][t].v[r]=o1;L_.own[1][t].v[r]=o2;
  }
  V z=V{};
  L_.av[0].v[r]=vmax(a1,z);L_.av[1].v[r]=vmax(a2,z);L_.lost[0].v[r]=l1;L_.lost[1].v[r]=l2;L_.def[0].v[r]=d1;L_.def[1].v[r]=d2;L_.fin[0].v[r]=o1;L_.fin[1].v[r]=o2;
 }
}
static inline void apply(FS&s,const OL&o,int side){for(int i=0;i<o.n;++i){const Ord&q=o.o[i];s.v.a[q.f]-=q.x;s.last=std::max(s.last,s.turn+DI[q.f][q.t]-1);int k=(s.t+DI[q.f][q.t])&(R-1);s.arr[k][side].a[q.t]+=q.x;s.cnt[k]=1;}}
static inline void advance(FS&s){
 s.t=(s.t+1)&(R-1);++s.turn;W*ar=s.arr[s.t];
 for(int r=0;r<NW;++r){
  V v=s.v.v[r],o1=s.o1.v[r],o2=s.o2.v[r];v+=GR.v[r]&(o1|o2);if(!s.cnt[s.t]){s.v.v[r]=v;continue;}
  V a=(v&o1)+ar[0].v[r],b=(v&o2)+ar[1].v[r],c=v&~(o1|o2);
  V bc=vmax(b,c),mx=vmax(a,bc),mid=vmax(vmin(b,c),vmin(a,bc));V tie=mx==mid;
  s.o1.v[r]=tie?o1:(V)(a==mx);s.o2.v[r]=tie?o2:(V)((b==mx)&~(a==mx));s.v.v[r]=mx-mid;ar[0].v[r]=ar[1].v[r]=V{};
 }
 s.cnt[s.t]=0;}
struct PP{float H,em,co,dp,msn,mse,mg,psi,phi,wn,we,wd,fl1,fl2,hn,wh,wm,ov,tr,rs;};
static W DM[24][TP+3],GW[24][TP+3]; static V TD[TP+3][NW][24],TG[TP+3][NW][24];
struct alignas(32) POT{ W p[2][TP+3]; W g[2][TP+3]; W k1,k2; bool ok=false; }; // g: growth part, cached while ownership is unchanged
static W DV[24],DV2[24]; // DV: distance*16, DV2: distance^2*32 (self: large)
#pragma GCC push_options
static inline V mulh(V a,V b){return (V)__builtin_ia32_pmulhrsw256(a,b);} // a*b/32768
static inline uint32_t mmask(V a){return (uint32_t)__builtin_ia32_pmovmskb256((VB)a);}
static inline V q14(float x){return V{}+(int16_t)std::max(-32767.f,std::min(32767.f,x*16384.f));} // use as mulh(2*a,q14(x)) = a*x
static inline void addsrc(W*p,int i,int x){V xv=V{}+(int16_t)x;for(int t=1;t<=TP+2;++t)for(int r=0;r<NW;++r)p[t].v[r]+=(DM[i][t].v[r]&xv)+GW[i][t].v[r];}
static inline void subsrc(W*p,int i,int x){V xv=V{}+(int16_t)x;for(int t=1;t<=TP+2;++t)for(int r=0;r<NW;++r)p[t].v[r]-=(DM[i][t].v[r]&xv);}
static inline void potentials(const FS&s,POT&P){
 int id[2][26],n[2]={0,0};V xv[2][26];
 for(int i=0;i<N;++i){int k=s.o1.a[i]?0:s.o2.a[i]?1:2;if(k<2){xv[k][n[k]]=V{}+s.v.a[i];id[k][n[k]++]=i;}}
 bool same=P.ok;if(same){V x=(P.k1.v[0]^s.o1.v[0])|(P.k1.v[1]^s.o1.v[1])|(P.k2.v[0]^s.o2.v[0])|(P.k2.v[1]^s.o2.v[1]);same=mmask(x)==0;}
 if(!same){P.ok=true;P.k1=s.o1;P.k2=s.o2;for(int k=0;k<2;++k){P.p[k][0]=W{};memset(P.g[k],0,sizeof P.g[k]);
   for(int q=0;q<n[k];++q){const W*g=GW[id[k][q]];for(int t=1;t<=TP+2;++t)for(int r=0;r<NW;++r)P.g[k][t].v[r]+=g[t].v[r];}}}
 for(int k=0;k<2;++k){int m=n[k];if(m&1){id[k][m]=0;xv[k][m]=V{};}
  const V*x=xv[k];const int*u=id[k];
  for(int t=1;t<=TP+2;++t)for(int r=0;r<NW;++r){const V*d=TD[t][r];V a=P.g[k][t].v[r],b=V{};
   for(int q=0;q<m;q+=2){a+=d[u[q]]&x[q];b+=d[u[q+1]]&x[q+1];}P.p[k][t].v[r]=a+b;}}}
struct Plan{PP p;int f;float m;}; // policy parameters plus an optional focus target
static void policy(const FS&s,const TL&tl,const POT&pt,int me,const Plan&PL,OL&out){
 const PP&P=PL.p;const int F=PL.f;
 const int op=1-me;const W&mo=me?s.o2:s.o1,&eo=me?s.o1:s.o2;
 const W*E=pt.p[op],*M=pt.p[me];const W&lost=tl.lost[me];const V z=V{},one=V{}+1;
 uint32_t own=0;for(int r=0;r<NW;++r)own|=0;
 int sid[24],ns=0;for(int i=0;i<N;++i)if(mo.a[i])sid[ns++]=i;
 (void)own;if(!ns)return;
 const float rem=200-s.turn+1,Hz=std::min(P.H,rem);
 // surplus that can leave each node while it still resists a concentrated attack
 W av;{const V ps=q14(P.psi),ph=q14(P.phi);const int tr=std::min((int)TP,(int)P.tr);
  for(int r=0;r<NW;++r){V a=tl.av[me].v[r];
   for(int t=1;t<=tr;++t){V ex=mulh(E[t].v[r]*2,ps)-mulh(M[t-1].v[r]*2,ph);a=vmin(a,one-tl.need[me][t].v[r]-vmax(ex,z));}
   av.v[r]=vmax(a,z)&mo.v[r]&(lost.v[r]==z);}}
 // S[t][j]: surplus that can reach j by offset t
 W S[TP+3];for(int t=1;t<=TP+2;++t)for(int r=0;r<NW;++r)S[t].v[r]=M[t].v[r];
 for(int q=0;q<ns;++q){int i=sid[q];if(lost.a[i]){V xv=V{}+s.v.a[i];for(int t=1;t<=TP+2;++t)for(int r=0;r<NW;++r)S[t].v[r]-=(DM[i][t].v[r]&xv)+GW[i][t].v[r];}
  else{int x=s.v.a[i]-av.a[i];if(x)subsrc(S,i,x);}}
 // required force per target and arrival offset
 W nf[TP+1],tgt;const V mg=V{}+(int16_t)P.mg,we=q14(P.we),wm=q14(P.wm),wn=q14(P.wn),hn=q14(P.hn);
 for(int r=0;r<NW;++r){tgt.v[r]=~mo.v[r]&~tl.fin[me].v[r];if(r*16>=N)tgt.v[r]=z;}
 for(int i=N;i<L;++i)tgt.a[i]=0;
 for(int D=1;D<=TP;++D)for(int r=0;r<NW;++r){V nd=tl.need[me][D].v[r],en=tl.own[op][D-1].v[r];
  V qe=mulh(E[D-1].v[r]*2,we)-mulh(M[D-1].v[r]*2,wm);
  V qn=mulh((E[D+2].v[r]-mulh(M[D+1].v[r]*2,hn))*2,wn);
  V x=nd+mg+vmax(en?qe:qn,z);nf[D].v[r]=nd>z?x:(V{}+(int16_t)32000);}
 uint32_t lostm=0;for(int q=0;q<ns;++q)if(lost.a[sid[q]])lostm|=1u<<sid[q];
 const int minGrowthDelay=0;(void)minGrowthDelay;
 for(int it=0;it<6;++it){
  float best=0;int bj=-1,bD=0,bneed=0;bool ben=false;
  W fD;for(int r=0;r<NW;++r){V fd=z;for(int D=TP;D>=1;--D){V ok=S[D].v[r]>=nf[D].v[r];fd=ok?(V{}+(int16_t)D):fd;}fD.v[r]=fd&tgt.v[r];}
  uint64_t mk=0;for(int r=0;r<NW;++r)mk|=(uint64_t)mmask(fD.v[r]>z)<<(32*r);mk&=0x5555555555555555ull;
  while(mk){int j=__builtin_ctzll(mk)>>1;mk&=mk-1;int D=fD.a[j];int n=nf[D].a[j];bool en=tl.own[op][D-1].a[j];
   float gain=en?GR.a[j]*(Hz-D)*P.em:GR.a[j]*(Hz-D)-tl.c[D].a[j];float sc=gain/(n+P.co+P.dp*D);if(j==F)sc*=PL.m;
   if(sc>best&&sc>(en?P.mse:P.msn)){best=sc;bj=j;bD=D;bneed=n;ben=en;}}
  for(uint32_t lm=lostm;lm;lm&=lm-1){int j=__builtin_ctz(lm);int lt=lost.a[j];int D=std::min(lt,(int)TP);
   if(D==lt){int n=tl.def[me].a[j]+(int)P.mg;if(S[D].a[j]>=n){float sc=P.wd*GR.a[j]*(Hz-D)*P.em/(n+P.co);if(sc>best&&sc>P.mse){best=sc;bj=j;bD=D;bneed=n;ben=false;}continue;}}
   for(D=lt+1;D<=TP;++D)if(S[D].a[j]>=nf[D].a[j]){int n=nf[D].a[j];bool en=tl.own[op][D-1].a[j];float gain=en?GR.a[j]*(Hz-D)*P.em:GR.a[j]*(Hz-D)-tl.c[D].a[j];float sc=gain/(n+P.co+P.dp*D);
     if(sc>best&&sc>(en?P.mse:P.msn)){best=sc;bj=j;bD=D;bneed=n;ben=en;}break;}}
  if(bj<0)break;
  tgt.a[bj]=0;lostm&=~(1u<<bj);int left=bneed;
  for(int k=0;k<N-1&&left>0;++k){int i=NBR[bj][k],d=NBD[bj][k];if(d>bD)break;if(!mo.a[i]||lost.a[i])continue;
   if(d==bD){int x=std::min((int)av.a[i],left);if(x>0){if(ben)x+=(int)(P.ov*(av.a[i]-x));out.add(i,bj,x);av.a[i]-=x;left-=x;subsrc(S,i,x);}}
   else{int w=(bD-d)*GR.a[i];int x=std::min(av.a[i]+w,left);if(x>0){left-=x;int y=std::min((int)av.a[i],x);if(y>0){av.a[i]-=y;subsrc(S,i,y);}}}
  }
 }
 // surplus flows towards the front
 W fr;for(int r=0;r<NW;++r)fr.v[r]=V{}+(int16_t)1600;bool any=false;
 for(int i=0;i<N;++i)if(eo.a[i]){any=true;for(int r=0;r<NW;++r)fr.v[r]=vmin(fr.v[r],DV[i].v[r]);}
 if(!any)return;
 if(F>=0&&!mo.a[F])fr=DV[F];
 W base,okm;{const V f1=q14(P.fl1),wh=q14(std::max(-1.99f,std::min(1.99f,P.wh*.8f)));
  for(int r=0;r<NW;++r){V q=M[4].v[r]+s.v.v[r]-E[4].v[r];q=vmax(vmin(q,V{}+(int16_t)4000),V{}-(int16_t)4000);base.v[r]=mulh(fr.v[r]*2,f1)+mulh(q*4,wh);okm.v[r]=mo.v[r]&(lost.v[r]==z);}}
 const V f2=q14(std::min(P.fl2,1.9f));
 for(int q=0;q<ns;++q){int i=sid[q];if(av.a[i]<=0)continue;V fi=V{}+fr.a[i];W sc;V mn=V{}+(int16_t)32000;
  for(int r=0;r<NW;++r){V d=DV[i].v[r];V ok=okm.v[r]&(d<fi)&(fr.v[r]<fi);sc.v[r]=ok?(V)(base.v[r]+d+mulh(DV2[i].v[r],f2)):(V{}+(int16_t)32000);mn=vmin(mn,sc.v[r]);}
  int16_t m=32000;for(int k=0;k<16;++k)m=std::min(m,mn[k]);if(m==32000)continue;
  uint64_t e=(uint64_t)mmask(sc.v[0]==(V{}+m))|(uint64_t)mmask(sc.v[1]==(V{}+m))<<32;out.add(i,__builtin_ctzll(e)>>1,av.a[i]);av.a[i]=0;}
}
#pragma GCC pop_options
//PSET_BEGIN
enum{NPS=16};
static const float PSET[NPS][20]={
{66.22f,2.402f,2.728f,4.348f,0.8752f,0.06388f,0.174f,0.02226f,0.4553f,0.9088f,1.364f,3.359f,1.933f,0.04154f,0.01905f,0.04589f,0.2746f,0.9304f,9.405f,0},
{93.99f,3.249f,2.497f,4.754f,1.359f,0.05061f,0.3966f,0.07645f,0.157f,0.8307f,1.246f,2.611f,1.754f,0.01387f,0.03736f,0.07651f,0.3469f,0.8552f,2.236f,0},
{73.38f,2.324f,2.362f,4.066f,0.9671f,0.1019f,0.4777f,0.06794f,0.3378f,0.8983f,1.294f,2.818f,1.95f,0.04996f,0.1156f,0.05576f,0.3414f,0.9637f,10.18f,0},
{102.8f,2.39f,4.475f,4.626f,1.843f,0.2914f,0.6858f,0.06378f,0.6072f,0.9963f,1.065f,2.645f,2.054f,0.04435f,0.2f,0.1191f,0.3689f,0.875f,6.795f,0},
{52.51f,1.714f,2.558f,3.883f,0.6801f,0.2877f,0,0.08917f,0.587f,1.28f,0.8731f,1.491f,1.789f,0.04466f,0.182f,0.2182f,0.2948f,0.9802f,9.441f,0},
{86.47f,2.591f,6.859f,2.09f,1.473f,0.07132f,0.7767f,0.05053f,1.35f,1.541f,1.37f,2.395f,2.598f,0.008598f,0.1435f,0.05391f,0.2916f,0.7701f,7.056f,0},
{47.79f,1.253f,3.5f,2.882f,0.4296f,0.306f,0.01135f,0.09171f,0.5892f,1.411f,0.6675f,1.63f,1.503f,0.02527f,0.1465f,0.3035f,0.09398f,0.9492f,11.83f,0},
{101.5f,2.16f,4.455f,1.255f,1.91f,0.3306f,0.0004873f,0.07609f,0.4145f,1.449f,1.465f,2.387f,1.698f,0.02049f,0.09626f,0.1659f,0.2448f,0.9294f,11.39f,0},
{42.83f,1.768f,1.918f,2.289f,0.4139f,0.3227f,0.1919f,0.177f,0.7405f,0.9633f,0.3219f,1.543f,0.9409f,0.02923f,0.4379f,0.03797f,0.103f,0.6081f,11.27f,0},
{64.3f,3.508f,8.688f,3.891f,0.5169f,0.1025f,0,0.02369f,0.9243f,1.64f,0.936f,1.946f,2.553f,0.06583f,0.1267f,-0.2269f,0.04603f,0.681f,10.95f,0},
{83.21f,2.174f,6.769f,3.74f,1.276f,0.3545f,0.08597f,0.3178f,1.104f,2.594f,0.4156f,1.392f,2.098f,0.03616f,0.5461f,0.1319f,0.1555f,0.9085f,9.991f,0},
{80,2,4,1,0.7f,0.7f,1,0.3f,0.7f,1,0.7f,1,1,0.02f,1,0,0,0,12,0},
{61.36f,1.922f,3.829f,0.9328f,0.8406f,0.0309f,0.3757f,0.09988f,0.9745f,1.194f,0.6246f,1.586f,1.012f,0.004139f,0.132f,0.1342f,0.2055f,0.931f,10.96f,0},
{80,2,4,1,0.7f,0.7f,1,0,0,0,0.7f,1,1,0.02f,1,0,0,0,12,0},
{50,2,4,1,0.7f,0.7f,1,0.2f,1,1,0.7f,1,1,0.02f,1,0,0,0,12,0},
{89.94f,3.579f,4.494f,3.597f,0.8058f,0.4018f,0,0,0.9702f,2.226f,0.4647f,2.248f,2.266f,0.05817f,0,0,0,0,12,0}};
//PSET_END
static void init(const State&s){N=s.nodes.size();GR=W{};for(int i=0;i<N;++i)GR.a[i]=s.nodes[i].growth;
 for(int i=0;i<N;++i){std::vector<std::pair<int,int>>q;for(int j=0;j<N;++j){DI[i][j]=s.dist[i][j];if(j!=i)q.push_back({s.dist[i][j],j});}std::sort(q.begin(),q.end());for(int k=0;k<N-1;++k)NBR[i][k]=q[k].second,NBD[i][k]=q[k].first;}
 for(int i=0;i<N;++i)for(int j=0;j<L;++j){int d=j<N&&j!=i?DI[i][j]:90;DV[i].a[j]=d*16;DV2[i].a[j]=d>30?32000:d*d*32;}
 memset(DM,0,sizeof DM);memset(GW,0,sizeof GW);for(int i=0;i<N;++i)for(int t=1;t<=TP+2;++t)for(int j=0;j<N;++j)if(j!=i&&DI[i][j]<=t){DM[i][t].a[j]=-1;GW[i][t].a[j]=GR.a[i]*(t-DI[i][j]);}
 for(int i=0;i<24;++i)for(int t=0;t<=TP+2;++t)for(int r=0;r<NW;++r)TD[t][r][i]=DM[i][t].v[r],TG[t][r][i]=GW[i][t].v[r];}
static FS conv(const State&s){FS f;memset(&f,0,sizeof f);f.turn=s.turn;for(int i=0;i<N;++i){f.v.a[i]=s.nodes[i].troops;f.o1.a[i]=s.nodes[i].owner==1?-1:0;f.o2.a[i]=s.nodes[i].owner==2?-1:0;}
 for(auto&q:s.fleets)f.last=std::max(f.last,f.turn+q.turns_left-1);for(auto&q:s.fleets)f.cnt[q.turns_left&(R-1)]=1;for(auto&q:s.fleets)f.arr[q.turns_left&(R-1)][q.owner-1].a[q.to]+=q.troops;return f;}
static float evalEnd(const FS&s){ // side 0 view, in about [-1.5,1.5]
 TL tl;timeline(s,tl);int q0=0,q1=0,g0=0,g1=0;int n1=0,n2=0;
 for(int i=0;i<N;++i){if(s.o1.a[i])q0+=s.v.a[i];else if(s.o2.a[i])q1+=s.v.a[i];if(tl.fin[0].a[i])g0+=GR.a[i],++n1;else if(tl.fin[1].a[i])g1+=GR.a[i],++n2;}
 for(int k=0;k<R;++k)for(int i=0;i<N;++i)q0+=s.arr[k][0].a[i],q1+=s.arr[k][1].a[i];
 int rem=200-s.turn+1;float w=std::min((float)rem,(float)PRM[22]);float a=q0+g0*w,b=q1+g1*w;
 float sc=(a-b)/(a+b+20);
 if(!n2)sc+=.4f;if(!n1)sc-=.4f;return sc;}
static long long NROLL;static double NTURN;
static float rollout(const FS&s0,const OL&mine,const OL&opp,const Plan&PA,const Plan&PB,int len){
 FS s=s0;apply(s,mine,0);apply(s,opp,1);advance(s);++NROLL;TL tl;POT pt;
 int end=std::min(200,s0.turn+len-1);
 while(s.turn<=end){timeline(s,tl);potentials(s,pt);OL a,b;a.n=b.n=0;policy(s,tl,pt,0,PA,a);policy(s,tl,pt,1,PB,b);apply(s,a,0);apply(s,b,1);advance(s);}
 return evalEnd(s);}
static uint64_t RS=88172645463325252ull;static inline uint32_t rnd(){RS^=RS<<13;RS^=RS>>7;RS^=RS<<17;return (uint32_t)(RS>>32);}
static uint64_t hashOL(const OL&o){uint64_t h=1469598103934665603ull;uint64_t acc=0;for(int i=0;i<o.n;++i){uint64_t x=(uint64_t)(uint8_t)o.o[i].f<<32|(uint64_t)(uint8_t)o.o[i].t<<24|(uint16_t)o.o[i].x;x*=0x9E3779B97F4A7C15ull;x^=x>>29;x*=0xBF58476D1CE4E5B9ull;acc+=x^(x>>32);}return h^acc;}
static double NCAND,NTURNS;static int WIN[8];
std::vector<Order> decide(const State&st){
 auto t0=std::chrono::steady_clock::now();
 static Plan last;static bool haveLast;
 if(st.turn==1){RS=88172645463325252ull;NROLL=0;haveLast=false;}
 init(st);FS s=conv(st);TL tl;timeline(s,tl);POT pt;potentials(s,pt);
 const int K=std::min((int)PRM[23],(int)NPS);static Plan ps[NPS];for(int k=0;k<NPS;++k){memcpy(&ps[k].p,PSET[k],sizeof(PP));ps[k].f=-1;ps[k].m=1;}
 OL me,op[NPS];me.n=0;policy(s,tl,pt,0,ps[0],me);
 if(PRM[20]>0){
  double lim=(st.turn==1?TL1_MS:TL_MS);int len=(int)PRM[21];
  auto el=[&]{return std::chrono::duration<double,std::milli>(std::chrono::steady_clock::now()-t0).count();};
  for(int k=0;k<K;++k){op[k].n=0;policy(s,tl,pt,1,ps[k],op[k]);}
  uint64_t seen[2048];int ns=0;
  float bk[NPS];float bs=-1e9;Plan bp=ps[0];bool tle=false;int bw=0;
  const float ab=(float)PRM[24];const bool own=PRM[28]>0;
  auto eval=[&](const OL&c,const Plan&fol,uint32_t tag,int w){
   uint64_t h=hashOL(c)^(own?(uint64_t)tag*0x9E3779B97F4A7C15ull:0);
   for(int i=0;i<ns;++i)if(seen[i]==h)return false;if(ns<2048)seen[ns++]=h;
   float v[NPS],sum=0,bsum=0;for(int k=0;k<K;++k){v[k]=rollout(s,c,op[k],own?fol:ps[0],ps[k],len);sum+=v[k];if(bs>-1e8){bsum+=bk[k];if(k+1<K&&sum<bsum-ab/(1+k*.5f)*(k+1))return false;}
     if((k&3)==3&&el()>lim){tle=true;if(k+1<K&&bs>-1e8)return false;}}
   float sc=sum/K;if(sc>bs){bs=sc;me=c;bp=fol;bw=w;memcpy(bk,v,sizeof bk);return true;}return false;};
  auto evalPlan=[&](const Plan&q,uint32_t tag,int w){OL c;c.n=0;policy(s,tl,pt,0,q,c);return eval(c,q,tag,w);};
  {OL b=me;eval(b,ps[0],0,0);} bs+=(float)PRM[25];
  if(haveLast&&PRM[31]>0)evalPlan(last,999,1);
  for(int k=1;k<NPS&&!tle;++k)evalPlan(ps[k],k,2);
  if(!tle){OL z;z.n=0;eval(z,ps[0],1000,3);}
  // focus plans: concentrate on one target
  if(PRM[32]>0)for(int r=0;r<(int)PRM[32]&&!tle;++r){
   int fo[24],n=0;for(int j=0;j<N;++j)if(!s.o1.a[j]&&!tl.fin[0].a[j])fo[n++]=j;
   W dm;for(int j=0;j<N;++j){dm.a[j]=99;for(int i=0;i<N;++i)if(s.o1.a[i]&&i!=j)dm.a[j]=std::min<int>(dm.a[j],DI[i][j]);}
   std::sort(fo,fo+n,[&](int a,int b){return dm.a[a]!=dm.a[b]?dm.a[a]<dm.a[b]:a<b;});
   Plan b0=bp;for(int i=0;i<n&&!tle;++i){Plan q=r==0?b0:ps[rnd()%NPS];q.f=fo[i];q.m=(float)PRM[33];evalPlan(q,2000+r*32+fo[i],4);}}
  for(int it=0;it<(int)PRM[27]&&!tle&&el()<lim;++it){
   if(PRM[34]>0&&(rnd()&255)<PRM[34]*256){ // mission level edit: drop one target group, or graft one from another plan
     OL c=me;if((rnd()&1)&&c.n){int t=c.o[rnd()%c.n].t;int w=0;for(int i=0;i<c.n;++i)if(c.o[i].t!=t)c.o[w++]=c.o[i];c.n=w;}
     else{OL d;d.n=0;policy(s,tl,pt,0,ps[rnd()%NPS],d);if(!d.n)continue;int t=d.o[rnd()%d.n].t;int us[24]={};
       int w=0;for(int i=0;i<c.n;++i)if(c.o[i].t!=t)c.o[w++]=c.o[i];c.n=w;for(int i=0;i<d.n;++i)if(d.o[i].t==t)us[d.o[i].f]+=d.o[i].x;
       w=0;int left[24];for(int i=0;i<N;++i)left[i]=s.v.a[i]-us[i];for(int i=0;i<c.n;++i){Ord q=c.o[i];int x=std::min<int>(q.x,left[q.f]);if(x>0){q.x=x;left[q.f]-=x;c.o[w++]=q;}}c.n=w;for(int i=0;i<d.n;++i)if(d.o[i].t==t)c.o[c.n++]=d.o[i];}
     eval(c,bp,0,5);continue;}
   Plan q=ps[0];float*f=(float*)&q.p;const float*a=(const float*)&ps[rnd()%NPS].p,*b=(const float*)&ps[rnd()%NPS].p;uint32_t m=rnd();
   for(int i=0;i<(int)(sizeof(PP)/4);++i){f[i]=(m>>i&1)?a[i]:b[i];float g=((rnd()&1023)+(rnd()&1023))/1023.f-1;f[i]*=1+(float)PRM[29]*g;}
   evalPlan(q,rnd(),6);
  }
  last=bp;haveLast=true;NCAND+=ns;NTURNS+=1;++WIN[bw];
 }
#ifdef DBG
 if(st.turn%20==0)fprintf(stderr,"turn %d roll/turn %.0f cand/turn %.1f win base %d last %d pool %d none %d focus %d edit %d var %d\n",st.turn,NROLL/NTURNS,NCAND/NTURNS,WIN[0],WIN[1],WIN[2],WIN[3],WIN[4],WIN[5],WIN[6]);
#endif
 std::vector<Order>r;for(int i=0;i<me.n;++i)r.push_back({me.o[i].f,me.o[i].t,me.o[i].x});return r;
}
