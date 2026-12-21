#include "engine.hpp"
#include <algorithm>
#include <array>
#include <cmath>
#include <vector>

#ifndef P2_ITERS
#define P2_ITERS 20
#endif
#ifndef P2_SUPPORT_EARLY
#define P2_SUPPORT_EARLY 30
#endif
#ifndef P2_SUPPORT_LATE
#define P2_SUPPORT_LATE 0
#endif
#ifndef P2_MODE_EARLY
#define P2_MODE_EARLY 4
#endif
#ifndef P2_MODE_LATE
#define P2_MODE_LATE 2
#endif
#ifndef P2_VALUE_BASE
#define P2_VALUE_BASE 60.0
#endif
#ifndef P2_VALUE_GROWTH
#define P2_VALUE_GROWTH 10.0
#endif
#ifndef P2_VALUE_CENTRAL
#define P2_VALUE_CENTRAL 4.0
#endif
#ifndef P2_VALUE_TIME
#define P2_VALUE_TIME 1.2
#endif
#ifndef P2_VALUE_TROOPS
#define P2_VALUE_TROOPS 0.15
#endif
#ifndef P2_ENEMY_BONUS
#define P2_ENEMY_BONUS 50.0
#endif
#ifndef P2_COST
#define P2_COST 0.25
#endif
#ifndef P2_DIST_COST
#define P2_DIST_COST 0.5
#endif
#ifndef P2_DENOM
#define P2_DENOM 3.0
#endif
#ifndef P2_FLANK
#define P2_FLANK 10.0
#endif
#ifndef P2_SAFE
#define P2_SAFE 1.0
#endif
#ifndef P2_MARGIN
#define P2_MARGIN 0.0
#endif
#ifndef P2_MARGIN_CAP
#define P2_MARGIN_CAP 60
#endif
#ifndef P2_FORCE_ATTACK
#define P2_FORCE_ATTACK 1
#endif
#ifndef P2_HOME_BONUS
#define P2_HOME_BONUS 0.0
#endif
#ifndef P2_DYNAMIC
#define P2_DYNAMIC 0
#endif
#ifndef P2_LEFTOVER
#define P2_LEFTOVER 1
#endif
#ifndef P2_FORCE_RATIO
#define P2_FORCE_RATIO 75
#endif
#ifndef P2_OPEN_WEIGHT
#define P2_OPEN_WEIGHT 0.0
#endif
#ifndef P2_DEFEND
#define P2_DEFEND 0
#endif

namespace {
constexpr int MAXN=24,MAXH=32,MAXP=512;
struct Cell{int owner=0,troops=0;};
struct Sum3{
    int v[3]={0,0,0};bool p[3]={false,false,false};
    void add(int o,int x){if(o>=0&&o<=2&&x>0){v[o]+=x;p[o]=true;}}
};
struct Piece{int from,to,troops,d;};
struct Sim{
    const State&s;int n,H,R;
    Cell base[MAXN][MAXH+1];
    Sum3 arr[MAXN][MAXH+1];
    int dd[MAXN][MAXN];
    double central[MAXN];
    Sim(const State&st):s(st),n((int)st.nodes.size()),H(std::min(MAXH,std::max(1,st.max_turns-st.turn+1))),R(st.max_turns-st.turn+1){
        for(int i=0;i<n;++i){
            central[i]=0;
            for(int j=0;j<n;++j){dd[i][j]=s.dist[i][j];if(i!=j)central[i]+=double(s.nodes[j].growth)/(dd[i][j]+2.0);}
        }
        for(auto&f:s.fleets)if(f.turns_left>=1&&f.turns_left<=H)arr[f.to][f.turns_left].add(f.owner,f.troops);
        for(int i=0;i<n;++i)runNode(i,nullptr,0,base[i]);
    }
    static void resolve(Cell&c,const Sum3&a){
        int sum[3]={0,0,0};bool part[3]={false,false,false};sum[c.owner]=c.troops;part[c.owner]=true;
        for(int o=0;o<3;++o)if(a.p[o]){sum[o]+=a.v[o];part[o]=true;}
        int b=-1,q=-1;for(int o=0;o<3;++o)if(part[o]){if(b<0||sum[o]>sum[b]){q=b;b=o;}else if(q<0||sum[o]>sum[q])q=o;}
        if(q>=0&&sum[b]==sum[q])c.troops=0;else{c.owner=b;c.troops=sum[b]-(q>=0?sum[q]:0);}
    }
    void runNode(int i,const Piece*plan,int pc,Cell*out)const{
        int dep=0;Sum3 extra[MAXH+1];
        for(int q=0;q<pc;++q){if(plan[q].from==i)dep+=plan[q].troops;if(plan[q].to==i&&plan[q].d<=H)extra[plan[q].d].add(1,plan[q].troops);}
        Cell c{s.nodes[i].owner,std::max(0,s.nodes[i].troops-dep)};out[0]=c;
        for(int k=1;k<=H;++k){if(c.owner)c.troops+=s.nodes[i].growth;Sum3 a=arr[i][k];for(int o=0;o<3;++o)if(extra[k].p[o]){a.v[o]+=extra[k].v[o];a.p[o]=true;}if(a.p[0]||a.p[1]||a.p[2])resolve(c,a);out[k]=c;}
    }
    void runAll(const Piece*plan,int pc,Cell (*tl)[MAXH+1])const{
        for(int i=0;i<n;++i)runNode(i,plan,pc,tl[i]);
    }
    int needAt(int to,int d,const Piece*plan,int pc,const Cell (*tl)[MAXH+1])const{
        if(d<1||d>H)return 0;
        Cell c=tl[to][d-1];if(c.owner)c.troops+=s.nodes[to].growth;Sum3 a=arr[to][d];
        for(int q=0;q<pc;++q)if(plan[q].to==to&&plan[q].d==d)a.add(1,plan[q].troops);
        int sum[3]={0,0,0};bool part[3]={false,false,false};sum[c.owner]=c.troops;part[c.owner]=true;
        for(int o=0;o<3;++o)if(a.p[o]){sum[o]+=a.v[o];part[o]=true;}
        int other=-1;for(int o=0;o<3;++o)if(o!=1&&part[o])other=std::max(other,sum[o]);
        return other<0?0:std::max(0,other-sum[1]+1);
    }
};
struct Pot{
    int mp[MAXN][MAXH+1],ep[MAXN][MAXH+1];
};
void potentials(const Sim&m,const Cell (*tl)[MAXH+1],Pot&p){
    int n=m.n,H=m.H;int mo[MAXN][MAXH+1],me[MAXN][MAXH+1];
    for(int i=0;i<n;++i){
        int a=0,b=0;
        for(int t=0;t<=H;++t){if(tl[i][t].owner==1)a=std::max(a,tl[i][t].troops);else if(tl[i][t].owner==2)b=std::max(b,tl[i][t].troops);mo[i][t]=a;me[i][t]=b;}
    }
    for(int i=0;i<n;++i)for(int t=0;t<=H;++t){
        int a=0,b=0;
        for(int j=0;j<n;++j)if(j!=i&&m.dd[i][j]<=t){int k=t-m.dd[i][j];b+=me[j][k];if(m.dd[i][j]<t)a+=mo[j][k];}
        p.mp[i][t]=a;p.ep[i][t]=b;
    }
}
}

std::vector<Order> decide(const State&s){
    if(s.nodes.empty())return {};Sim m(s);int n=m.n,H=m.H;
    int ownCnt=0;for(auto&x:s.nodes)ownCnt+=x.owner==1;if(!ownCnt)return {};
    double hx=s.nodes[0].x,hy=s.nodes[0].y,vx=s.nodes[1].x-hx,vy=s.nodes[1].y-hy;double hl=std::sqrt(vx*vx+vy*vy);if(hl<1e-9){vx=1;vy=0;hl=1;}
    double flk[MAXN],prog[MAXN];int den[MAXN];
    for(int i=0;i<n;++i){flk[i]=std::abs((s.nodes[i].x-hx)*vy-(s.nodes[i].y-hy)*vx)/hl;prog[i]=((s.nodes[i].x-hx)*vx+(s.nodes[i].y-hy)*vy)/(hl*hl);den[i]=1000;for(int j=0;j<n;++j)if(s.nodes[j].owner==2)den[i]=std::min(den[i],m.dd[i][j]);}
    Pot basePot;potentials(m,m.base,basePot);
    int support=(m.R<=50?P2_SUPPORT_LATE:P2_SUPPORT_EARLY);
#if P2_DYNAMIC
    long long ot=0,et=0;for(auto&p:s.nodes){if(p.owner==1)ot+=p.troops;else if(p.owner==2)et+=p.troops;}for(auto&f:s.fleets){if(f.owner==1)ot+=f.troops;else if(f.owner==2)et+=f.troops;}
    if(m.R<=50)support=(ot>=et?0:60);
#endif
    int mode=(m.R<=50?P2_MODE_LATE:P2_MODE_EARLY);
    int avail[MAXN];int cur[MAXN];
    for(int i=0;i<n;++i){
        cur[i]=(s.nodes[i].owner==1?s.nodes[i].troops:0);avail[i]=0;if(!cur[i])continue;
        int cap=cur[i];
        for(int k=1;k<H;++k)if(m.base[i][k].owner==1)cap=std::min(cap,m.base[i][k].troops);
        for(int k=1;k<=H;++k)if(m.arr[i][k].p[2])cap=std::min(cap,m.base[i][k].troops-1);
        for(int k=1;k<=std::min(H,6);++k){int req=basePot.ep[i][k]+basePot.mp[i][k]*support/100;if(req>0)cap=std::min(cap,m.base[i][k].troops-req);}
        avail[i]=std::max(0,std::min(cur[i],cap));
    }
    Piece plan[MAXP];int pc=0;
    Cell tl[MAXN][MAXH+1];m.runAll(nullptr,0,tl);Pot pot;potentials(m,tl,pot);
#if P2_DEFEND
    for(int pass=0;pass<3&&pc<MAXP-MAXN*4;++pass){
        if(P2_DEFEND==2&&m.R>50)break;
        bool acted=false;
        for(int i=0;i<n;++i)if(s.nodes[i].owner==1){
            for(int k=1;k<=H&&pc<MAXP-MAXN*4;++k)if(m.arr[i][k].p[2]){
                Cell c=tl[i][k-1];int own=c.owner==1?c.troops+(c.owner?m.s.nodes[i].growth:0):0;
                for(int q=0;q<pc;++q)if(plan[q].to==i&&plan[q].d==k)own+=plan[q].troops;
                int deficit=m.arr[i][k].v[2]-own+1;if(deficit<=0)continue;
                int src[MAXN],ns=0;for(int j=0;j<n;++j)if(j!=i&&s.nodes[j].owner==1&&avail[j]>0&&m.dd[j][i]<=k)src[ns++]=j;
                std::sort(src,src+ns,[&](int a,int b){return m.dd[a][i]!=m.dd[b][i]?m.dd[a][i]<m.dd[b][i]:avail[a]>avail[b];});
                for(int q=0;q<ns&&deficit>0;++q){int j=src[q];int x=std::min(avail[j],deficit);if(x>0){plan[pc++]={j,i,x,m.dd[j][i]};avail[j]-=x;deficit-=x;acted=true;}}
                if(acted){m.runAll(plan,pc,tl);potentials(m,tl,pot);}
            }
        }
        if(!acted)break;
    }
#endif
    for(int iter=0;iter<P2_ITERS&&pc<MAXP-MAXN*4;++iter){
        double bestScore=-1e100;int bestTo=-1,bestD=0,bestAddCount=0;Piece bestAdd[MAXN*4];
        for(int to=0;to<n;++to)if(s.nodes[to].owner!=1){
            int ds[MAXN],nd=0;
            for(int i=0;i<n;++i)if(s.nodes[i].owner==1&&avail[i]>0&&i!=to&&m.dd[i][to]<=H)ds[nd++]=m.dd[i][to];
            std::sort(ds,ds+nd);nd=std::unique(ds,ds+nd)-ds;
            for(int di=0;di<nd;++di){
                int d=ds[di];int temp[MAXN];for(int i=0;i<n;++i)temp[i]=avail[i];
                Piece add[MAXN*4];int ac=0;bool ok=true;
                for(int pass=0;pass<3;++pass){
                    int need=m.needAt(to,d,plan,pc,tl);
                    // needAt above used the old timeline. Recompute the target timeline with tentative pieces.
                    if(ac){
                        Piece combined[MAXP];for(int q=0;q<pc;++q)combined[q]=plan[q];for(int q=0;q<ac;++q)combined[pc+q]=add[q];
                        Cell tmp[MAXN][MAXH+1];m.runAll(combined,pc+ac,tmp);need=m.needAt(to,d,combined,pc+ac,tmp);
                    }
                    if(need<=0)break;
                    int src[MAXN],ns=0;
                    for(int i=0;i<n;++i)if(s.nodes[i].owner==1&&temp[i]>0&&i!=to&&m.dd[i][to]<=d)src[ns++]=i;
                    std::sort(src,src+ns,[&](int a,int b){return m.dd[a][to]!=m.dd[b][to]?m.dd[a][to]<m.dd[b][to]:temp[a]>temp[b];});
                    int left=need;
                    for(int k=0;k<ns&&left>0;++k){int i=src[k];int x=std::min(temp[i],left);if(x>0){add[ac++]={i,to,x,m.dd[i][to]};temp[i]-=x;left-=x;}}
                    if(left>0){ok=false;break;}
                }
                if(!ok||ac==0)continue;
                int ep=0,op=0;
                for(int i=0;i<n;++i){if(s.nodes[i].owner==2)ep=std::max(ep,s.nodes[i].troops+s.nodes[i].growth*m.dd[i][to]);else if(s.nodes[i].owner==1)op=std::max(op,s.nodes[i].troops+s.nodes[i].growth*m.dd[i][to]);}
                int margin=std::min((int)P2_MARGIN_CAP,std::max(0,(int)((ep-op)*P2_MARGIN)));
                if(margin>0){
                    int src[MAXN],ns=0;for(int i=0;i<n;++i)if(s.nodes[i].owner==1&&temp[i]>0&&i!=to&&m.dd[i][to]<=d)src[ns++]=i;
                    std::sort(src,src+ns,[&](int a,int b){return m.dd[a][to]!=m.dd[b][to]?m.dd[a][to]<m.dd[b][to]:temp[a]>temp[b];});
                    for(int k=0;k<ns&&margin>0;++k){int i=src[k];int x=std::min(temp[i],margin);if(x>0){add[ac++]={i,to,x,m.dd[i][to]};temp[i]-=x;margin-=x;}}
                }
                Piece combined[MAXP];for(int q=0;q<pc;++q)combined[q]=plan[q];for(int q=0;q<ac;++q)combined[pc+q]=add[q];
                Cell ntl[MAXN][MAXH+1];m.runAll(combined,pc+ac,ntl);
                int capture=0;for(int k=1;k<=H;++k)if(ntl[to][k].owner==1){capture=k;break;}
                if(!capture)continue;
                int sent=0,mind=H;for(int q=0;q<ac;++q){sent+=add[q].troops;mind=std::min(mind,add[q].d);}
                int newOwner=ntl[to][H].owner,oldOwner=s.nodes[to].owner;
                int check=std::min(H,capture+mode);bool held=ntl[to][check].owner==1;
                double val=0;
                if(held){
                    int horizon=(newOwner==1?H:check)-capture+1;
                    val=P2_VALUE_BASE+P2_VALUE_GROWTH*s.nodes[to].growth+P2_VALUE_CENTRAL*m.central[to]+P2_FLANK*flk[to]+P2_SAFE*den[to];
                    val+=P2_VALUE_TIME*s.nodes[to].growth*horizon;
                    val+=P2_VALUE_TROOPS*std::max(0,ntl[to][check].troops);
                    if(oldOwner==2)val+=P2_ENEMY_BONUS+P2_VALUE_TIME*s.nodes[to].growth*horizon;
                    if(to==1)val+=P2_HOME_BONUS;
                    if(oldOwner==0){int d0=m.dd[0][to];double os=0.245*s.nodes[to].growth+0.182*m.central[to]-0.035*s.nodes[to].troops-0.091*d0-0.044*den[to]+0.104*flk[to]-1.262*prog[to]+2.584/(d0+1.0)+0.019*(den[to]-d0+20);val+=P2_OPEN_WEIGHT*os;}
                }else{
                    int stable=check;val=8.0+0.35*s.nodes[to].growth*std::max(0,stable-capture);
                    if(oldOwner==2)val-=15.0;
                }
                val-=P2_COST*sent+P2_DIST_COST*mind;
                double sc=val/(mind+P2_DENOM);
                if(sc>bestScore){bestScore=sc;bestTo=to;bestD=d;bestAddCount=ac;for(int q=0;q<ac;++q)bestAdd[q]=add[q];}
            }
        }
        if(bestTo<0)break;
        for(int q=0;q<bestAddCount&&pc<MAXP;++q){plan[pc++]=bestAdd[q];avail[bestAdd[q].from]-=bestAdd[q].troops;cur[bestAdd[q].from]-=bestAdd[q].troops;}
        m.runAll(plan,pc,tl);potentials(m,tl,pot);
    }
#if P2_FORCE_ATTACK
    int totalAvail=0;for(int i=0;i<n;++i)totalAvail+=avail[i];
    if(totalAvail>0){
        int ft=-1,fd=0,fn=0;double fs=-1e100;
        for(int to=0;to<n;++to)if(s.nodes[to].owner==2){
            int bd=0,bn=0;
            for(int i=0;i<n;++i)if(s.nodes[i].owner==1&&avail[i]>0&&i!=to){int d=m.dd[i][to];if(d>H)continue;int need=m.needAt(to,d,plan,pc,tl);if(need>0&&(bn==0||need<bn)){bn=need;bd=d;}}
            if(bn<=0||bn>totalAvail*P2_FORCE_RATIO/100)continue;
            double sc=80.0+18.0*s.nodes[to].growth-0.35*bn-1.5*bd;
            if(sc>fs){fs=sc;ft=to;fd=bd;fn=bn;}
        }
        if(ft>=0){
            int left=fn+std::max(2,fn/10);int src[MAXN],ns=0;for(int i=0;i<n;++i)if(s.nodes[i].owner==1&&avail[i]>0&&i!=ft&&m.dd[i][ft]<=fd)src[ns++]=i;
            std::sort(src,src+ns,[&](int a,int b){return m.dd[a][ft]!=m.dd[b][ft]?m.dd[a][ft]<m.dd[b][ft]:avail[a]>avail[b];});
            for(int k=0;k<ns&&left>0;++k){int i=src[k];int x=std::min(avail[i],left);if(x>0&&pc<MAXP){plan[pc++]={i,ft,x,m.dd[i][ft]};avail[i]-=x;left-=x;}}
        }
    }
#endif
#if P2_LEFTOVER
    // Send remaining surplus toward the friendly node closest to the enemy.
    int nearEnemy[MAXN];for(int i=0;i<n;++i){nearEnemy[i]=1000;for(int j=0;j<n;++j)if(s.nodes[j].owner==2)nearEnemy[i]=std::min(nearEnemy[i],m.dd[i][j]);}
    for(int i=0;i<n;++i)if(s.nodes[i].owner==1&&avail[i]>0){
        int to=-1,best=1000000;
        for(int j=0;j<n;++j)if(j!=i&&s.nodes[j].owner==1&&nearEnemy[j]<nearEnemy[i]){int v=nearEnemy[j]+m.dd[i][j];if(v<best){best=v;to=j;}}
        if(to>=0){plan[pc++]={i,to,avail[i],m.dd[i][to]};avail[i]=0;}
    }
#endif
    std::vector<Order> out;out.reserve(pc);for(int q=0;q<pc;++q)out.push_back({plan[q].from,plan[q].to,plan[q].troops});return out;
}
