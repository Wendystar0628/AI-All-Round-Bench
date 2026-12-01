#include "engine.hpp"
#include <algorithm>
#include <array>
#include <cmath>
#include <vector>
// ---- holdout_params.hpp（原样并入，按用户 12-01 要求评最后的快版本 robust_lead_bot.cpp）----
struct Params {
    double targetGrowth=10;
    double targetCent=30;
    double enemyBonus=23.0808477;
    double needPenalty=0.5;
    double distPenalty=0.549127701;
    double rallyProj=1.77519168;
    double rallyTroops=0.0187361028;
    double rallyThreat=0.2;
    int expandOwn=3;
    int expandCount=1;
    int reserveBase=2;
    int reserveDiv=10;
    int threatDiv=3;
    int threatDen=3;
    int useGrowth=1;
    double marginAdd=10;
    double marginMul=0.512340639;
    double attackNeed=0.45;
    double attackDist=4.94064328;
    double attackEnemy=17.3192421;
    double homeBonus=0;
    double weakBonus=0;
    int weakTroops=12;
    double attackThreshold=76.3053281;
    int attackMin=8;
    int bufferBase=0;
    double bufferMul=0.100355631;
    int followup=1;
};
static constexpr Params P;
// ---- holdout_params.hpp 结束 ----

namespace {
constexpr int MAXN=24,MAXH=24;
struct Snap{int owner,troops;};
struct Sum{
    int v[3]={0,0,0};bool p[3]={false,false,false};
    void add(int o,int x){if(o>=0&&o<=2&&x>0){v[o]+=x;p[o]=true;}}
};
struct Model{
    const State&s;int n,H;Snap tl[MAXN][MAXH+1];Sum arr[MAXN][MAXH+1];double central[MAXN];
    Model(const State&st):s(st),n((int)st.nodes.size()){
        H=std::min(MAXH,std::max(1,st.max_turns-st.turn+1));
        for(int i=0;i<n;++i){central[i]=0;tl[i][0]={s.nodes[i].owner,s.nodes[i].troops};for(int j=0;j<n;++j)if(i!=j)central[i]+=double(s.nodes[j].growth)/(s.dist[i][j]+2.0);}
        for(auto&f:s.fleets)if(f.turns_left>=1&&f.turns_left<=H)arr[f.to][f.turns_left].add(f.owner,f.troops);
        for(int i=0;i<n;++i){Snap c=tl[i][0];for(int k=1;k<=H;++k){if(c.owner)c.troops+=s.nodes[i].growth;Sum a=arr[i][k];if(a.p[0]||a.p[1]||a.p[2])resolve(c,a);tl[i][k]=c;}}
    }
    static void resolve(Snap&c,const Sum&a){
        int sum[3]={0,0,0};bool part[3]={false,false,false};sum[c.owner]=c.troops;part[c.owner]=true;
        for(int o=0;o<3;++o)if(a.p[o]){sum[o]+=a.v[o];part[o]=true;}
        int b=-1,q=-1;for(int o=0;o<3;++o)if(part[o]){if(b<0||sum[o]>sum[b]){q=b;b=o;}else if(q<0||sum[o]>sum[q])q=o;}
        if(q>=0&&sum[b]==sum[q])c.troops=0;else{c.owner=b;c.troops=sum[b]-(q>=0?sum[q]:0);}
    }
    int need(int to,int d)const{
        Snap c=tl[to][d-1];if(c.owner)c.troops+=s.nodes[to].growth;Sum a=arr[to][d];
        int sum[3]={0,0,0};bool part[3]={false,false,false};sum[c.owner]=c.troops;part[c.owner]=true;
        for(int o=0;o<=2;++o)if(a.p[o]){sum[o]+=a.v[o];part[o]=true;}
        int other=-1;for(int o=0;o<=2;++o)if(o!=1&&part[o])other=std::max(other,sum[o]);
        return other<0?1:std::max(1,other-sum[1]+1);
    }
    int threat(int i)const{
        int out=0;for(int j=0;j<n;++j)if(s.nodes[j].owner==2){int d=s.dist[i][j];out=std::max(out,s.nodes[j].troops+s.nodes[j].growth*d-s.nodes[i].troops-s.nodes[i].growth*d);}return std::max(0,out);
    }
};
} // namespace

#ifndef LEAD_TURN
#define LEAD_TURN 100
#endif
#ifndef LEAD_RATIO
#define LEAD_RATIO 115
#endif

std::vector<Order> decide(const State&s){
    if(s.nodes.empty())return {};Model m(s);int n=m.n;
    int ownCnt=0;for(auto&x:s.nodes)ownCnt+=x.owner==1;if(!ownCnt)return {};
    int avail[MAXN];
    for(int i=0;i<n;++i){
        if(s.nodes[i].owner!=1){avail[i]=0;continue;}
        int vis=0;for(int k=1;k<=m.H;++k)if(m.arr[i][k].p[2]){int def=s.nodes[i].troops+s.nodes[i].growth*k;for(int q=1;q<k;++q)def+=m.arr[i][q].v[1];vis=std::max(vis,m.arr[i][k].v[2]-def+1);}
        int base=std::max((int)P.reserveBase,s.nodes[i].troops/(int)P.reserveDiv);
        if(P.useGrowth)base=std::max(base,s.nodes[i].growth);
        int pot=std::min(s.nodes[i].troops/(int)P.threatDiv,m.threat(i)/(int)P.threatDen);
        int r=std::max(base,std::max(vis,pot));r=std::min(s.nodes[i].troops,r);avail[i]=s.nodes[i].troops-r;
    }
    int rally=-1;double rs=-1e100;
    for(int i=0;i<n;++i)if(s.nodes[i].owner==1){double proj=0;for(int j=0;j<n;++j)if(s.nodes[j].owner!=1){double val=P.targetGrowth*s.nodes[j].growth+P.targetCent*m.central[j]+(s.nodes[j].owner==2?P.enemyBonus:0);proj+=val/(s.dist[i][j]+1.0);}double sc=P.rallyProj*proj+P.rallyTroops*s.nodes[i].troops-P.rallyThreat*m.threat(i);if(sc>rs){rs=sc;rally=i;}}
    std::vector<Order> out;
    if(ownCnt<(int)P.expandOwn){
        struct C{int to,from,d,need;double sc;};std::vector<C> cs;
        for(int to=0;to<n;++to)if(s.nodes[to].owner==0)for(int from=0;from<n;++from)if(s.nodes[from].owner==1&&from!=to){int d=s.dist[from][to];if(d>m.H)continue;int need=m.need(to,d);if(need>avail[from]||m.tl[to][d].owner==1)continue;double sc=P.targetGrowth*s.nodes[to].growth+P.targetCent*m.central[to]-P.needPenalty*need-P.distPenalty*d;cs.push_back({to,from,d,need,sc});}
        std::sort(cs.begin(),cs.end(),[](const C&a,const C&b){return a.sc>b.sc;});
        bool used[MAXN]={false};int took=0;for(auto&c:cs)if(!used[c.to]&&took<(int)P.expandCount&&avail[c.from]>=c.need){out.push_back({c.from,c.to,c.need});avail[c.from]-=c.need;used[c.to]=true;++took;}
    }
    int total=0;for(int i=0;i<n;++i)total+=avail[i];
    long long ownTot=0,enemyTot=0;for(auto&x:s.nodes){if(x.owner==1)ownTot+=x.troops;else if(x.owner==2)enemyTot+=x.troops;}for(auto&f:s.fleets){if(f.owner==1)ownTot+=f.troops;else if(f.owner==2)enemyTot+=f.troops;}
    bool protectLead=s.turn>=LEAD_TURN&&ownTot*100>enemyTot*LEAD_RATIO;
    int attack=-1,an=0,ad=0;double as=-1e100;
    for(int to=0;to<n;++to)if(s.nodes[to].owner!=1){if(protectLead)continue;int d=s.dist[rally][to];if(d>m.H)continue;int need=m.need(to,d);if(m.tl[to][d].owner==1)continue;int margin=(int)(P.marginAdd+P.marginMul*need);if(total<need+margin)continue;double sc=P.targetGrowth*s.nodes[to].growth+P.targetCent*m.central[to]-P.attackNeed*need-P.attackDist*d+(s.nodes[to].owner==2?P.attackEnemy:0);if(to==1)sc+=P.homeBonus;if(s.nodes[to].owner==2&&s.nodes[to].troops<=(int)P.weakTroops)sc+=P.weakBonus;if(sc>as){as=sc;attack=to;an=need;ad=d;}}
    if(attack>=0&&as>(double)P.attackThreshold&&an>=(int)P.attackMin){
        int left=an+std::max((int)P.bufferBase,(int)(P.bufferMul*an));int give=std::min(avail[rally],left);if(give){out.push_back({rally,attack,give});avail[rally]-=give;left-=give;}
        std::vector<int> src;for(int i=0;i<n;++i)if(i!=rally&&s.nodes[i].owner==1&&avail[i]>0)src.push_back(i);std::sort(src.begin(),src.end(),[&](int a,int b){return s.dist[a][attack]<s.dist[b][attack];});
        for(int i:src){if(left<=0&&!P.followup)break;int x=std::min(avail[i],left);if(x){out.push_back({i,attack,x});avail[i]-=x;left-=x;}}
    }
    if(rally>=0)for(int i=0;i<n;++i)if(i!=rally&&s.nodes[i].owner==1&&avail[i]>0){out.push_back({i,rally,avail[i]});avail[i]=0;}
    return out;
}
