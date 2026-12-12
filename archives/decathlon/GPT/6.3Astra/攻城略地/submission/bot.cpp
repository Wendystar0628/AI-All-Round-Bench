#include "engine.hpp"
#include <algorithm>
#include <array>
#include <cmath>
#include <vector>
#include <chrono>


namespace {
using namespace std;
constexpr int N=24, H=20, L=44;
int n,g[N],d[N][N],nearby[N][N];
// Zero garrison still has an owner. On a three-way tie the old
// owner also survives, even if it was the neutral side.
struct Army {
    int owner, num;
    void advance(int growth,int a,int b) {
        if(owner) {
            int z=num+growth+(owner==1?a-b:b-a);
            if(z<0) owner=3-owner,z=-z;
            num=z;
        } else if(a||b) {
            if(a>max(b,num)) owner=1,num=a-max(b,num);
            else if(b>max(a,num)) owner=2,num=b-max(a,num);
            else num=max(0,num-max(a,b));
        }
    }
    int val(int p) const {return owner==p?num:-num;}
};
// Event calendar: absolute offsets from the root of the rollout.
// At most 22 simulated turns plus 20 future arrivals are needed.
struct World {
    int turn,t;
    Army site[N];
    int f[L][N][2];
    void send(int i,int j,int q) {
        site[i].num-=q;
        f[t+d[i][j]][j][site[i].owner-1]+=q;
    }
    void step() {
        turn++; t++;
        for(int i=0;i<n;i++) site[i].advance(g[i],f[t][i][0],f[t][i][1]);
    }
};
// a[t] assumes no further dispatches. free[t] excludes troops that
// are needed to absorb known arrivals in the same ownership interval.
// pot[p][t] sums power that p could redirect here by time t.
struct Line {
    Army a[H+1];
    int free[H+1],lost,side;
    int pot[3][H+1];
    // Same-distance dispatches cannot react to an order already made.
    int simultaneous[3][H+1];
};
struct Forecast {
    Line l[N];
    int total[3],income[3];
    void init(const World& w) {
        total[1]=total[2]=income[1]=income[2]=0;
        for(int i=0;i<n;i++){
            auto &x=l[i];
            x.a[0]=w.site[i];
            for(int t=1;t<=H;t++) {
                auto f=w.f[w.t+t][i];
                x.a[t]=x.a[t-1];
                x.a[t].advance(g[i],f[0],f[1]);
            }
            x.side=x.a[H].owner;
            if(x.side) {total[x.side]+=x.a[H].num;income[x.side]+=g[i];}
            x.free[H]=x.a[H].num;
            x.lost=H+1;
            for(int t=H-1;t>=0;t--){
                x.free[t]=x.a[t].num;
                if(x.a[t].owner==x.a[t+1].owner) x.free[t]=min(x.free[t],x.free[t+1]);
                else if(x.a[t].owner) x.lost=t+1;
            }
        }
        for(int i=0;i<n;i++){
            auto &x=l[i];
            for(int p=1;p<=2;p++){
                fill_n(x.pot[p],H+1,0);
                fill_n(x.simultaneous[p],H+1,0);
            }
            for(int k=1;k<n;k++){
                int j=nearby[i][k],a=d[i][j];
                auto &y=l[j];
                if(!y.side)continue;
                if(y.a[0].owner)x.simultaneous[y.a[0].owner][a]+=y.free[0];
                if(y.lost>H) {
                    int *v=x.pot[y.side]+a;
                    int t=0;
                    while(t<=H-a&&!y.a[t].owner)t++;
                    for(;t<=H-a;t++) v[t]+=y.free[t];
                } else {
                    for(int t=0;t<=H-a;t++)if(y.a[t].owner)
                        x.pot[y.a[t].owner][t+a]+=y.free[t];
                }
            }
        }
    }
};
struct Moves {
    int count=0;
    Order data[256];
    void add(int i,int j,int q) {
        if(q>0 && count<256)data[count++]={i,j,q};
    }
    void apply(World &w) const {for(int k=0;k<count;k++){
        auto o=data[k];w.send(o.from,o.to,o.troops);
    }}
};
struct Style {
    double expansion=1, caution=1, reserve=0.9, attack=1; int mode=1;
};
// Each job is a proposed arrival, not a departure. Kinds 0, 1 and 2
// denote defense, neutral expansion and an attack respectively.
struct Job {
    double score;
    int target,time,need,kind;
};
void plan(const World &w,const Forecast &b,int p,Moves &out,Style style={}) {
    int r=3-p, left=201-w.turn, horizon=min(H,left);
    int budget[N]={},guard[N]={},used[N]={};
    Job jobs[3*N]; int nj=0;
    double front[N]={};
    for(int i=0;i<n;i++){
        auto &x=b.l[i];
        if(x.a[0].owner==p) {
            budget[i]=x.free[0];
            int danger=0;
            for(int t=2;t<=min(horizon,10);t++){
                if(x.a[t].owner!=p)break;
                int threat=x.pot[r][t]-x.pot[p][t-1]-(x.a[t].num-x.a[0].num);
                danger=max(danger,threat);
            }
            guard[i]=min(int(budget[i]*style.reserve),int(danger*style.reserve));
        }
        if(x.side==p){
            double value=-40;
            for(int k=1;k<n;k++){
                int j=nearby[i][k];auto &y=b.l[j];
                if(y.side==r) {value=max(value,-double(d[i][j])+g[j]*.32);break;}
                if(!y.side)value=max(value,-d[i][j]*1.1-2.+g[j]*.65-y.a[H].num*.04);
            }
            front[i]=value+.11*g[i];
        }
    }
    for(int i=0;i<n;i++) {
        auto &x=b.l[i];
        int loss=x.lost;
        if(loss<=horizon&&x.a[loss-1].owner==p) {
            int need=x.a[loss].num;
            for(int t=loss+1;t<=horizon;t++){
                if(x.a[t].owner!=r)break;
                need=max(need,x.a[t].num-2*g[i]*(t-loss));
            }
            if(x.pot[p][loss]>=x.a[loss].num){
                need=min(need,x.pot[p][loss]);
                jobs[nj++]={10000.+g[i]*50.-loss*5-need*.1,i,loss,need,0};
            }
        }
        if(x.side==p) continue;
        Job best{-1};
        for(int t=2;t<=min(16,horizon-1);t++){
            int avail=x.pot[p][t];
            if(!avail||x.a[t].owner==p)continue;
            int need=x.a[t].num+1;
            if(need>avail)continue;
            double sc;
            if(!x.side) {
                if(left-t<=double(need-1)/g[i])continue;
                // Gradually admit slower investments as the army grows.
                int wealth=b.total[p]-H*b.income[p];
                if(need>g[i]*max(26,15+wealth/28))continue;
                int gap=1000;
                for(int a=t+1;a<=min(horizon,t+5);a++)
                    gap=min(gap,x.pot[p][a]-need+1+(a-t)*g[i]-x.pot[r][a]);
                int ed=1;
                while(ed<=H&&!x.pot[r][ed])ed++;
                double risk=min(3.,max(0.,-gap/(need+12.)));
                if(w.turn==1) risk=(ed>t+3?0.:ed>t+1?.25:ed>t?.75:2.);
                if(risk*style.caution>1.05 && (need>g[i]*3 || risk>2))continue;
                double eta=t+.86*need/g[i]+risk*style.caution*14+max(0,3-g[i])*1.4;
                sc=style.expansion*1000/eta;
            }else {
                if(!x.a[t-1].owner)continue;
                int defense=x.pot[r][t]-x.simultaneous[r][t];
                need+=int(defense*style.attack+.5);
                if(need>avail) continue;
                int gap=0;
                for(int a=t+1;a<=min(horizon,t+4);a++)
                    gap=max(gap,x.pot[r][a]+x.a[t].num-x.pot[p][a]-g[i]*(a-t));
                double risk=min(2.,gap/(20.+need));
                sc=(1300.+130*g[i])/(t+3+need/(3.+g[i]*2.)+risk*7);
                if(!x.a[0].owner)sc*=1.5;
            }
            if(sc>best.score)best={sc,i,t,need,x.side?2:1};
            if(!x.side)break;
        }
        if(best.score>0)jobs[nj++]=best;
    }
    sort(jobs,jobs+nj,[](auto &a,auto &b){return a.score>b.score;});
    bool done[N]={};
    for(int a=0;a<nj;a++){
        auto [sc,i,t,need,kind]=jobs[a];
        if(done[i])continue;
        // Assign closer sources first. They can wait, so reserve
        // their contribution but only execute departures due now.
        int pool=0,cap[N],limit=1;
        for(;limit<n;limit++){
            int j=nearby[i][limit],h=t-d[i][j];
            if(h<0)break;
            auto &y=b.l[j];
            cap[j]=0;
            if(y.a[h].owner!=p)continue;
            if(y.lost<=horizon&&h<y.lost&&y.a[y.lost-1].owner==p&&y.pot[p][y.lost]>=y.a[y.lost].num)continue;
            int av=y.free[h]-used[j];
            if(kind!=0 && h<y.lost)av-=guard[j];
            cap[j]=max(0,av);
            pool+=cap[j];
        }
        if(pool<need)continue;
        if(kind==1&&w.turn>1){
            int enemy=0;
            for(int h=t;h<=min(horizon,t+4);h++){
                int force=b.l[i].pot[p][h]-need+1+(h-t)*g[i];
                for(int j=0;j<n;j++)if(d[i][j]<=h)force-=used[j];
                enemy=max(enemy,b.l[i].pot[r][h]-force);
            }
            if(enemy*style.caution>(need+g[i]*4)*.90&&need>b.l[i].a[0].num)continue;
        }
        if(kind==2&&style.mode>=2&&pool>need){
            if(pool>need*1.18&&t<=8)need+=int((pool-need)*.77);
            else if(t>8&&pool<need*1.18&&b.l[i].a[0].owner)continue;
        }
        done[i]=true;
        if(kind==0)budget[i]=0;
        for(int k=1;k<limit && need>0;k++){
            int j=nearby[i][k],take=min(need,cap[j]);
            if(!take)continue;
            if(d[i][j]==t){
                out.add(j,i,take);
                budget[j]-=take;
            }else if(w.site[j].owner==p) {
                budget[j]=min(budget[j],max(0,b.l[j].free[t-d[i][j]]-used[j]-take));
            }
            used[j]+=take;
            need-=take;
        }
    }
    for(int i=0;i<n;i++){
        int send=budget[i]-guard[i];
        if(send<=0||w.site[i].owner!=p)continue;
        int dest=-1;double best=b.l[i].side==p?front[i]+.55:-100.;
        for(int j=0;j<n;j++){
            if(b.l[j].side!=p||j==i||d[i][j]>=left)continue;
            if(!b.l[j].a[d[i][j]].owner)continue;
            double sc=front[j]-.34*d[i][j];
            if(sc>best)best=sc,dest=j;
        }
        if(dest>=0)out.add(i,dest,send);
    }
}

// In immediate-defense mode, cover threatened sites first and rebuild
// the timeline so the main planner sees the revised front.
void policy(const World &w,const Forecast &b,int p,Moves &out,Style style={}) {
    if(!style.mode){plan(w,b,p,out,style);return;}
    const int horizon=min(20,201-w.turn);
    Job jobs[N];int nj=0;
    int available[N]={};
    for(int i=0;i<n;i++){
        auto &x=b.l[i];int t=x.lost;
        if(t<=horizon && x.a[t-1].owner==p && x.a[t].num<=x.pot[p][t]){
            int need=x.a[t].num;
            for(int h=t+1;h<=horizon && x.a[h].owner==3-p;h++)
                need=max(need,x.a[h].num-2*g[i]*(h-t));
            jobs[nj++]={g[i]*6.-t-.05*need,i,t,need,0};
        }else if(x.a[0].owner==p)available[i]=x.free[0];
    }
    if(nj==0){plan(w,b,p,out,style);return;}
    sort(jobs,jobs+nj,[](auto &a,auto &b){return a.score>b.score;});
    for(int a=0;a<nj;a++){
        auto [sc,i,t,need,kind]=jobs[a];
        int pool=0;
        for(int k=1;k<n;k++){
            int j=nearby[i][k];
            if(d[i][j]>t)break;
            pool+=available[j];
        }
        if(pool<b.l[i].a[t].num)continue;
        for(int k=1;k<n&&need;k++){
            int j=nearby[i][k];
            if(d[i][j]>t)break;
            int q=min(need,available[j]);
            out.add(j,i,q);need-=q;available[j]-=q;
        }
    }
    if(!out.count){plan(w,b,p,out,style);return;}
    World after=w;
    out.apply(after);
    Forecast f; f.init(after);
    plan(after,f,p,out,style);
}
// Try several simultaneous raids to draw reserves away from the front.
void pressure(const World &w,const Forecast &b,Moves &m) {
    if(w.turn<29||w.turn>=197)return;
    int diff=b.total[1]-b.total[2],rate=b.income[1]-b.income[2];
    if(diff+rate*min(80,181-w.turn)>0)return;
    int army=0,pivot=-1;
    for(int i=0;i<n;i++)if(w.site[i].owner==1&&b.l[i].side==1&&b.l[i].free[0]>army)
        army=b.l[i].free[0],pivot=i;
    if(pivot<0)return;
    int total=b.total[1]-20*b.income[1];
    if(army<max(total*.32,90.))return;
    for(int k=0;k<m.count;k++)if(m.data[k].from==pivot && b.l[m.data[k].to].side!=1)return;
    Job jobs[N];int nj=0;
    for(int j=0;j<n;j++) {
        auto &x=b.l[j];
        int t=d[pivot][j];
        if(x.side!=2 || x.a[t].owner!=2 || w.turn+t>200)continue;
        int need=x.a[t].num+1;
        if(need>army*.48)continue;
        int extra=min(x.pot[2][t-1],max(4,int(army*.045)));
        jobs[nj++]={(g[j]+2.)/(need+10.+t*3.),j,t,need+extra,0};
    }
    int sent=0;
    Moves add;
    sort(jobs,jobs+nj,[](auto &a,auto &b){return a.score>b.score;});
    for(int k=0;k<nj;k++)if(sent+jobs[k].need<=army*.69)
        add.add(pivot,jobs[k].target,jobs[k].need),sent+=jobs[k].need;
    if(add.count<2)return;
    for(int k=0;k<m.count;k++)if(m.data[k].from!=pivot)
        add.add(m.data[k].from,m.data[k].to,m.data[k].troops);
    m=add;
}

// Recover the troop difference after committed neutral costs by
// removing projected growth, then price growth using local control.
double evaluate(const World &w,const Forecast &b) {
    int rem=201-w.turn;
    double score=0;
    for(int i=0;i<n;i++){
        const Line &x=b.l[i];
        if(!rem){
            if(w.site[i].owner)score+=w.site[i].val(1);
            for(int t=1;t<=H;t++)score+=w.f[w.t+t][i][0]-w.f[w.t+t][i][1];
            continue;
        }
        int s=x.a[0].owner,final=x.side;
        if(final){
            int mat=x.a[H].val(1);
            for(int t=0;t<H;t++)if(x.a[t].owner)mat+=(x.a[t].owner==1?-1:1)*g[i];
            score+=mat;
        }
        if(!final) {
            double bias=0;
            for(int t=4;t<=12;t+=2){
                double a=x.pot[1][t],c=x.pot[2][t];
                bias+=(a-c)/(a+c+20.);
            }
            score+=bias*g[i]*1.25;
            continue;
        }
        double gr=0;
        for(int t:{1,3,5,7,10,14}){
            auto a=x.a[t];
            int o=a.owner;
            if(!o)continue;
            double us=x.pot[o][t],them=x.pot[3-o][t];
            double sign=o==1?1:-1;
            double dominance=(us+a.num-them)/(us+them+a.num+15.);
            double own=1;
            if(s&&s!=o && us+a.num<them)own=-.65;
            else if(s&&s!=o && t>3 && them>0)own=.5;
            else if(dominance<-.1)own=.7;
            gr+=sign*(own+.48*dominance);
        }
        score+=gr*2.45*g[i];
    }
    return score;
}
double roll(World w,const Moves &m,const Moves &opp,int depth,Style enemy) {
    m.apply(w);opp.apply(w);
    Forecast b;
    double mid=0;
    for(int t=1;;t++){
        w.step();
        b.init(w);
        if(t==depth||w.turn>200)break;
        if(t==depth/2)mid=b.total[1]-b.total[2]-10*(b.income[1]-b.income[2]);
        Moves a,c;
        policy(w,b,1,a,{.8,4.,.42,1.});
        policy(w,b,2,c,enemy);
        a.apply(w);c.apply(w);
    }
    return evaluate(w,b)+(w.turn<=200?.22*mid:0.);
}
bool same(const Moves &a,const Moves &b) {
    if(a.count!=b.count)return false;
    for(int i=0;i<a.count;i++){
        auto x=a.data[i],y=b.data[i];
        if(x.from!=y.from||x.to!=y.to||x.troops!=y.troops)return false;
    }
    return true;
}

// Concentrate local forces at a single critical point. Keep orders
// of distant garrisons intact, so the next wave keeps moving.
Moves concentrate(const World &w,const Forecast &b,const Moves &base,bool hold) {
    int target=-1,horizon=0;
    double best=0;
    for(int i=0;i<n;i++) {
        auto &x=b.l[i];
        if(x.side!=(hold?1:2))continue;
        int pool=0;
        for(int k=1;k<n;k++){
            int j=nearby[i][k],t=d[i][j];
            if(t>8||t+w.turn>200)break;
            auto &y=b.l[j];
            if(y.a[0].owner==1)pool+=y.free[0];
            if(pool<14||(k+1<n&&d[i][nearby[i][k+1]]==t))continue;
            if(x.a[t].owner!=x.side)continue;
            int enemy=b.l[i].pot[2][t+1]-x.a[t].val(1);
            double sc;
            if(hold) {
                if(enemy<=0)continue;
                sc=(g[i]+1.)*min(pool+0.,enemy+10.)/((t+2.)*(pool*.1+10.));
            }else{
                if(pool<=x.a[t].num)continue;
                sc=(g[i]+2.)/(t+1.)*pool/(enemy+10.);
            }
            if(sc>best)best=sc,target=i,horizon=t;
        }
    }
    if(target<0)return base;
    Moves m;
    for(int j=0;j<n;j++){
        if(w.site[j].owner!=1)continue;
        if(j!=target&&d[target][j]<=horizon&&b.l[j].free[0]>0){
            m.add(j,target,b.l[j].free[0]);
        }else if(j!=target){
            for(int k=0;k<base.count;k++)if(base.data[k].from==j)
                m.add(j,base.data[k].to,base.data[k].troops);
        }
    }
    return m;
}


// Build a timetable for several captures. Each assignment reduces
// subsequent supply, including the stock left for earlier departures.
struct Schedule {
    int free[N][H+1]{};
    int side[N]{},last[N]{};
    void book(int i,int h,int q){
        for(int t=h;t<=H;t++)free[i][t]=max(0,free[i][t]-q);
        for(int t=h-1;t>=0;t--)free[i][t]=min(free[i][t],free[i][t+1]);
    }
    int reach(int i,int t) const {
        int sum=0;
        for(int k=1;k<n;k++){
            int j=nearby[i][k],h=t-d[i][j];
            if(h<0)break;
            sum+=free[j][h];
        }
        return sum;
    }
};
Moves growthPlan(const World &w,const Forecast &b,Style st) {
    Moves m;
    Schedule sch;
    for(int i=0;i<n;i++){
        auto &x=b.l[i];
        sch.side[i]=x.side;
        if(x.lost<=H){
            policy(w,b,1,m,st);return m;
        }
        for(int t=0;t<=H;t++){
            if(x.a[t].owner==1)sch.free[i][t]=x.free[t];
            if(t&&w.f[w.t+t][i][0])sch.last[i]=t;
        }
        if(x.a[0].owner==1){
            int guard=0;
            for(int t=2;t<=9;t++)guard=max(guard,x.pot[2][t]-x.pot[1][t-1]-x.a[t].num+x.a[0].num);
            sch.book(i,0,int(min(guard,x.free[0])*st.reserve));
        }
    }
    for(int turn=0;turn<10;turn++){
        Job best{1e8,-1,0,0,0};
        for(int i=0;i<n;i++){
            auto &x=b.l[i];
            if(sch.side[i]==1)continue;
            bool neutral=!sch.side[i];
            if(!neutral && (w.turn==1||x.a[0].owner==2))continue;
            if(neutral&&x.a[H].num>g[i]*26)continue;
            int ed=1;
            while(ed<=H&&!x.pot[2][ed])ed++;
            for(int t=max(2,sch.last[i]);t<=16;t++){
                int need=x.a[t].num+1;
                if(!neutral&&!x.a[t-1].owner)continue;
                if(!neutral)need+=x.pot[2][t]-x.simultaneous[2][t];
                int supply=sch.reach(i,t);
                if(supply<need)continue;
                double risk=0;
                if(w.turn==1){
                    if(ed<=t)break;
                    risk=ed>=t+4?0:ed==t+1?.6:.15;
                }else{
                    for(int u=t+1;u<=min(H,t+5);u++){
                        int enemy=x.pot[2][u-1];
                        int us=sch.reach(i,u)-x.a[t].num+(u-t)*g[i];
                        risk=max(risk,(enemy-us)/double(14+need));
                    }
                    if(sch.last[i])risk*=.25;
                    if(neutral&&risk*st.caution>1.05)break;
                }
                double eta=t+st.expansion*need/g[i]+max(0,3-g[i])*1.3;
                if(!neutral)eta=(t+.12*need+2.)*.69;
                if(neutral&&sch.last[i])eta*=.28;
                eta+=risk*(w.turn==1?10:st.caution*9);
                if(eta<best.score)best={eta,i,t,need,0};
                break;
            }
        }
        if(best.target<0)break;
        auto [sc,i,t,need,unused]=best;
        for(int k=1;k<n&&need;k++){
            int j=nearby[i][k],h=t-d[i][j];
            if(h<0)break;
            int q=min(need,sch.free[j][h]);
            if(q){
                sch.book(j,h,q);
                if(h==0)m.add(j,i,q);
                need-=q;
            }
        }
        if(!sch.side[i])for(int h=t;h<=H;h++)sch.free[i][h]=1+(h-t)*g[i];
        sch.side[i]=1;
    }
    double rank[N]={};
    for(int i=0;i<n;i++)if(b.l[i].side==1){
        rank[i]=-40;
        for(int j=0;j<n;j++){
            if(b.l[j].side==2)rank[i]=max(rank[i],g[j]*.32-d[i][j]);
            if(!sch.side[j])rank[i]=max(rank[i],g[j]*.64-1.-d[i][j]-w.site[j].num*.04);
        }
        rank[i]+=.1*g[i];
    }
    for(int i=0;i<n;i++)if(w.site[i].owner==1&&sch.free[i][0]){
        double best=rank[i]+.55;
        int dest=-1;
        for(int j=0;j<n;j++)if(b.l[j].a[d[i][j]].owner==1&&rank[j]-.34*d[i][j]>best)
            best=rank[j]-.34*d[i][j],dest=j;
        if(dest>=0)m.add(i,dest,sch.free[i][0]);
    }
    return m;
}


// Shortlist plausible openings from alternative schedules, including
// the default wave and an option to keep the reserve for one more turn.
Moves early(const World &w,const Forecast &b,chrono::steady_clock::time_point stop) {
    Moves options[20];
    int sz=0;
    auto add=[&](Moves m){
        sort(m.data,m.data+m.count,[](Order a,Order b){
            if(a.from!=b.from)return a.from<b.from;
            if(a.to!=b.to)return a.to<b.to;
            return a.troops<b.troops;
        });
        for(int i=0;i<sz;i++)if(same(options[i],m))return;
        options[sz++]=m;
    };
    bool first=w.turn==1;
    auto normal=[&](Style st){
        Moves m;policy(w,b,1,m,st);add(m);
    };
    normal({.8,first?1.:4.,.42,1.});
    add(growthPlan(w,b,{.86,5.,.42,1}));
    add(growthPlan(w,b,{.58,2.5,.2,1}));
    add(growthPlan(w,b,{1.36,3.,.42,1}));
    normal({1.35,1.3,.7,1});
    normal({.5,2.5,.22,1,2});
    if(!first){
        normal({.6,1.75,.4,.68});
        normal({.5,6.,1.,1.});
        add(Moves{});
    }else{
        normal({1.,.61,.7,1.});
        int home=w.site[1].owner==1;
        for(int a=0;a<options[0].count&&sz<18;a++){
            Moves tmp;
            int used=0;
            for(int k=0;k<options[0].count;k++)if(k!=a){
                Order o=options[0].data[k];
                tmp.add(o.from,o.to,o.troops);
                used+=o.troops;
            }
            int pick=-1;
            double best=0;
            for(int i=2;i<n;i++){
                int t=d[home][i];
                if(t>=d[home^1][i]||w.site[i].num+used>=100)continue;
                bool dup=false;
                for(int k=0;k<options[0].count;k++)if(options[0].data[k].to==i)dup=true;
                if(dup)continue;
                double sc=(18-t)*g[i]-.72*w.site[i].num;
                if(sc>best)best=sc,pick=i;
            }
            if(pick>=0)tmp.add(home,pick,w.site[pick].num+1);
            add(tmp);
        }
    }
    if(sz==1)return options[0];
    const Style models[]={{.8,4.,.42,1.},{.8,2.,.7,1.,2},{1.,1.,.86,.88,2},{.66,4.,.38,.7,0},{1.4,1.3,.55,1.}};
    Moves reply[5];
    double ref[5]={};
    for(int j=0;j<5;j++){
        auto st=models[j];
        if(first&&j==0)st.caution=1;
        policy(w,b,2,reply[j],st);
    }
    double best=first?3.:6.;
    int winner=0;
    for(int k=0;k<sz;k++){
        if(chrono::steady_clock::now()>=stop)break;
        double sum=0,bad=1e9;
        for(int j=0;j<5;j++){
            int depth=max(10,17-w.turn)+(j*3%7);
            double val=roll(w,options[k],reply[j],depth,models[j]);
            if(k==0)ref[j]=val;
            double gain=val-ref[j];
            gain=120*gain/(120+abs(gain));
            sum+=gain;
            bad=min(bad,gain);
        }
        double score=sum*.2+bad*.15;
        if(score>best)best=score,winner=k;
    }
    return options[winner];
}


// Additional opening or midgame option: exploit a short window
// before either player can mobilize its entire local supply.
Moves seize(const World &w,const Forecast &b,const Moves &base,int kind) {
    int remaining=201-w.turn;
    Job best{-1};
    for(int i=0;i<n;i++){
        auto &x=b.l[i];
        if(!kind&&x.side)continue;
        if(kind==1&&x.side!=2)continue;
        if(kind==2&&x.side!=1)continue;
        int avail=0;
        for(int k=1;k<n;k++){
            int j=nearby[i][k],t=d[i][j];
            if(t>=remaining||t>(kind?8:13))break;
            auto &y=b.l[j];
            if(w.site[j].owner==1)avail+=y.free[0];
            if(!avail||(k+1<n&&d[i][nearby[i][k+1]]==t))continue;
            int need=x.a[t].num+1;
            double sc=0;
            if(!kind){
                if(avail<need||need>min(25,remaining-t)*g[i])continue;
                double danger=0;
                for(int a=t+1;a<=min(t+5,H);a++)
                    danger=max(danger,(x.pot[2][a]-x.pot[1][a]+need-(a-t)*g[i])/(need+12.));
                if(danger>2)break;
                sc=g[i]*100./(need+5.*t+3.*danger*need);
                need+=min(avail-need,x.pot[2][t+2]);
            }else if(kind==1){
                if(x.a[t].owner!=2||x.a[t-1].owner!=2||avail<need)continue;
                int reaction=x.pot[2][t-1];
                double margin=double(avail-need-reaction)/(need+reaction+20.);
                if(margin<-.28)continue;
                sc=(1.+g[i])*(1.+min(1.5,margin))/(t+2.);
                need=avail;
            }else{
                if(avail<10||x.a[t].owner!=1)continue;
                double value=0;
                for(int z=1;z<n;z++){
                    int a=nearby[i][z],dist=d[i][a];
                    if(dist>9)break;
                    auto &u=b.l[a];
                    if(u.side==1)continue;
                    double wt=u.side==2?1.:1.3;
                    value+=wt*(g[a]+1.)/((dist+1)*(dist+1));
                }
                sc=(value+.1)*(1+.1*g[i])*avail/((avail+35.)*(t+6.));
                need=avail;
            }
            if(sc>best.score)best={sc,i,t,need,kind};
        }
    }
    if(best.score<=0)return base;
    auto [sc,i,t,need,type]=best;
    Moves m;
    for(int k=0;k<n;k++){
        int j=nearby[i][k];
        if(w.site[j].owner!=1)continue;
        if(j!=i&&need>0&&d[i][j]<=t&&b.l[j].free[0]>0){
            int q=min(need,b.l[j].free[0]);
            m.add(j,i,q);
            need-=q;
        }else if(j!=i){
            for(int a=0;a<base.count;a++)if(base.data[a].from==j)
                m.add(j,base.data[a].to,base.data[a].troops);
        }
    }
    return m;
}


// Price how easy it is to attack each production site over the next few
// turns. For a visible launch, units at strictly shorter distances can
// respond. A tie at the defender's node is sufficient to hold it.
double security(const World &w,const Moves &m){
    World next=w;m.apply(next);
    Forecast b;b.init(next);
    double result=0;
    for(int i=0;i<n;i++){
        auto &x=b.l[i];
        int p=x.side;
        if(!p)continue;
        double risk=0;
        for(int t=2;t<=min(11,200-w.turn);t++){
            if(x.a[t].owner!=p)continue;
            int raiders=x.pot[3-p][t];
            if(!raiders)continue;
            int hold=x.a[t].num+x.pot[p][t]-x.simultaneous[p][t];
            int reserve=x.a[t].num+x.pot[p][t+2]-x.pot[3-p][t+2];
            double margin=(raiders-hold)/(12.+.13*(raiders+hold));
            double danger=clamp(.4+.5*margin,0.,1.);
            double recapture=clamp(.7-reserve/(raiders+22.),.2,1.);
            risk=max(risk,danger*recapture*(1.-.052*t));
        }
        double value=(1.+g[i])*(1.-risk);
        result+=p==1?value:-value;
    }
    return result;
}

Moves search(const World &w,const Forecast &b,chrono::steady_clock::time_point stop) {
    int turn=w.turn,lead=b.total[1]-b.total[2],delta=b.income[1]-b.income[2];
    Moves base;
    Style main={.8,4.,.42,1.};
    policy(w,b,1,base,main);
    // A short-lived capture in the flight forecast can reverse in one
    // turn. Require both a real material lead and projected growth.
    if(turn>=199)return base;
    int material=0;
    for(int i=0;i<n;i++){
        if(w.site[i].owner)material+=w.site[i].val(1);
        for(int h=1;h<=H;h++)material+=w.f[h][i][0]-w.f[h][i][1];
    }
    if(turn>30 && material>135 && lead>280 && delta>=3)return base;
    static Moves opts[128];
    int size=0;
    auto push=[&](const Moves &a){
        for(int i=0;i<size;i++)if(same(opts[i],a))return;
        if(size<128)opts[size++]=a;
    };
    push(base);
    push(seize(w,b,base,0));
    push(seize(w,b,base,1));
    push(seize(w,b,base,2));
    if(turn<38)push(growthPlan(w,b,{.65,2.,.35,1}));
    push(concentrate(w,b,base,true));
    push(concentrate(w,b,base,false));
    auto add=[&](Style st){
        Moves m;
        policy(w,b,1,m,st);
        push(m);
    };
    add({1.4,1.8,.12,1});
    add({.6,2.,1.,1.});
    add({1,.75,.5,.62});
    add({.25,1.,0.,1});
    add({1,4.,.75,.3});
    add({1,6.,.87,1});
    add({.7,3.,.25,1.,2});
    push(Moves{});
    int pivot=-1,army=0;
    for(int i=0;i<n;i++)if(w.site[i].owner==1&&b.l[i].free[0]>army)pivot=i,army=b.l[i].free[0];
    if(pivot>=0&&army>=15){
        int z=pivot;
        Moves rest;
        for(int k=0;k<base.count;k++)if(base.data[k].from!=z)rest.data[rest.count++]=base.data[k];
        push(rest);
        for(int j=0;j<n;j++)if(z!=j){
            int t=d[z][j];
            if(t+turn>200)continue;
            auto &x=b.l[j];
            int q=x.a[t].num+1;
            if(x.side==1) {
                if(x.a[t].owner!=1||t>8||army<35)continue;
                q=army;
            }else if(x.side==2){
                if(t>9||q>army)continue;
                q=min(army,q+min(x.pot[2][t-1],int(army*.27)));
                if(t<=6&&army>q*1.2){
                    Moves m=rest;m.add(z,j,army);push(m);
                }
            }else if(x.pot[2][min(H,t+1)]>army*.9||q>army||q>max(26,15+material/28+(b.total[2]-H*b.income[2])/28)*g[j])continue;
            Moves m=rest;m.add(z,j,q);
            push(m);
        }
        if(turn>16&&army>=60){
            Moves a=base;
            pressure(w,b,a);
            push(a);
        }
    }
    if(size==1)return opts[0];
    Style models[]={{.8,4.,.42,1.,0},{.8,2.5,.72,1.,2},{1.1,1.,.24,.86,2}};
    // Compare with the baseline under identical enemy responses.
    // Only score candidates tested against all three models.
    double val[128]={},worst[128];
    fill_n(worst,128,1e9);
    int depth=12;
    Moves replies[3];
    double ref[3]={};
    for(int j=0;j<3;j++)policy(w,b,2,replies[j],models[j]);
    // Orders are simultaneous. Also consider what we would play
    // if the opponent made one of the likely commitments right now.
    // These moves must still perform well against the other replies.
    for(int j=0;j<3;j++){
        if(!replies[j].count)continue;
        World v=w;
        replies[j].apply(v);
        Forecast projected;
        projected.init(v);
        Moves counter;
        policy(v,projected,1,counter,main);
        push(counter);
        if(j==0||j==2){
            push(seize(v,projected,counter,1));
            push(concentrate(v,projected,counter,false));
        }
    }

    for(int k=0;k<size;k++){
        if(chrono::steady_clock::now()>=stop){
            if(!k)return base;
            size=k;
            break;
        }
        for(int j=0;j<3;j++){
            double sc=roll(w,opts[k],replies[j],depth,models[j]);
            if(!k)ref[j]=sc;
            double diff=clamp(sc-ref[j],-240.,240.);
            if(turn>=189)diff+=150.*((sc>0)-(sc<0)-(ref[j]>0)+(ref[j]<0));
            val[k]+=diff;
            worst[k]=min(worst[k],diff);
        }
    }
    int best=0;
    bool behind=lead+min(181-turn,24)*delta<0;
    if(turn>=189){
        behind=material<0;
        for(int j=0;j<3;j++)if(ref[j]<=0)behind=true;
    }
    val[0]=turn>=189?5:behind?34:70;
    // In a stable lead, a garrison can cover several friendly sites
    // until the turn it is dispatched. Discourage irreversible attacks
    // that leave a nearby hostile army free to pick its own targets.
    int own=0,hostile=0,enemyArmy=0;
    for(int i=0;i<n;i++){
        if(w.site[i].owner==1)own+=w.site[i].num;
        if(w.site[i].owner==2)enemyArmy+=w.site[i].num;
        for(int t=1;t<=H;t++){
            own+=w.f[t][i][0];
            if(w.site[i].owner==1)hostile+=w.f[t][i][1];
        }
    }
    bool protect=turn>=45 && !behind && delta>=0 && material>=0
               && (delta>0||material>0) && hostile*10<own;
    auto exposure=[&](const Moves &m){
        if(!protect)return 0.;
        int outgoing=0;
        for(int k=0;k<m.count;k++){
            auto [i,j,q]=m.data[k];
            if(b.l[j].side==2&&b.l[i].side==1)outgoing+=q;
        }
        return max(0.,min(outgoing,enemyArmy)-.28*own)*2.;
    };
    double raw=exposure(base);
    double safe=security(w,base);
    auto costOf=[&](const Moves &candidate){
        double cost=0;
        for(int i=0;i<candidate.count;i++){
            Order o=candidate.data[i];
            int t=d[o.from][o.to];
            auto &x=b.l[o.to];
            if(t>=4&&o.troops>=28&&x.side==1&&x.a[0].owner==1
               && x.lost>H && b.l[o.from].side==1&&b.l[o.from].lost>H){
                int from=20,to=20;
                for(int j=0;j<n;j++)if(b.l[j].side==2){
                    from=min(from,d[o.from][j]);
                    to=min(to,d[o.to][j]);
                }
                if(from<=7&&to>=from+3&&x.a[t].num>=x.a[0].num)
                    cost+=min(o.troops,240)*.26*(to-from);
            }
            int extra=o.troops;
            for(int j=0;j<base.count;j++)if(base.data[j].from==o.from&&base.data[j].to==o.to)extra-=base.data[j].troops;
            if(extra>0&&x.side!=1)cost+=min(55.,extra*.5)+t*3;
        }
        if(turn>=189)return cost*.05;
        return exposure(candidate)-raw+cost*(behind?1.1:2.6)+(safe-security(w,candidate))*(behind?11.:20.);
    };
    for(int k=1;k<size;k++)val[k]+=worst[k]*1.1-costOf(opts[k]);
    for(int k=1;k<size;k++)if(val[k]>val[best])best=k;
    // Blend the top two plans one source at a time, and refine
    // large transfers without having to enumerate all troop counts.
    if(size>=2&&turn>=13&&turn<189&&chrono::steady_clock::now()<stop){
        int second=best?0:1;
        for(int k=0;k<size;k++)if(k!=best&&val[k]>val[second])second=k;
        int first=best,old=size;
        int amount[N]={},other[N]={},peak[N]={};
        for(int k=0;k<opts[first].count;k++){
            auto o=opts[first].data[k];
            amount[o.from]+=o.troops;
            peak[o.from]=max(peak[o.from],o.troops);
        }
        for(int k=0;k<opts[second].count;k++){
            auto o=opts[second].data[k];
            other[o.from]+=o.troops;
        }
        int order[N];
        for(int i=0;i<n;i++)order[i]=i;
        sort(order,order+n,[&](int x,int y){
            return max(amount[x],other[x])>max(amount[y],other[y]);
        });
        for(int j=0;j<n&&size<old+9;j++){
            int i=order[j];
            if(max(amount[i],other[i])<8)break;
            Moves rest;
            int main=-1;
            for(int k=0;k<opts[first].count;k++){
                auto o=opts[first].data[k];
                if(o.from!=i)rest.add(o.from,o.to,o.troops);
                else if(o.troops==peak[i])main=k;
            }
            if(amount[i]!=other[i]){
                Moves a=rest;
                for(int k=0;k<opts[second].count;k++){
                    auto o=opts[second].data[k];
                    if(o.from==i)a.add(i,o.to,o.troops);
                }
                push(a);
            }
            if(main<0)continue;
            auto o=opts[first].data[main];
            auto &x=b.l[o.to];
            int a=d[i][o.to];
            if(!x.side)continue;
            if(amount[i]>=15)push(rest);
            if(o.troops<12)continue;
            int cap=b.l[i].free[0]-amount[i]+o.troops;
            int take=max(1,o.troops/2);
            if(x.a[a].owner==2)take=max(take,x.a[a].num+1);
            for(int q:{take,cap}){
                if(abs(q-o.troops)<6||q<=0||q>cap)continue;
                Moves m=opts[first];m.data[main].troops=q;push(m);
            }
        }
        for(int k=old;k<size;k++){
            if(chrono::steady_clock::now()>=stop)break;
            for(int j=0;j<3;j++){
                double diff=clamp(roll(w,opts[k],replies[j],depth,models[j])-ref[j],-240.,240.);
                val[k]+=diff;
                worst[k]=min(worst[k],diff);
            }
            val[k]+=worst[k]*1.1-costOf(opts[k]);
            if(val[k]>val[best]+20)best=k;
        }
    }
    return opts[best];
}

// Stop feeding a defended point indefinitely when doing so will
// lose the game on production. After a prolonged stalemate, use
// the reserve to try for an extra growth site instead.
bool breakout(const World &w,const Forecast &b,Moves &m) {
    static int last[N],quiet;
    bool change=w.turn==1;
    int diff=0,income=0;
    bool incoming=false;
    for(int i=0;i<n;i++){
        auto x=w.site[i];
        if(last[i]!=x.owner)change=true;
        last[i]=x.owner;
        if(x.owner){
            diff+=x.val(1);
            income+=g[i]*(x.owner==1?1:-1);
        }
        for(int t=1;t<=H;t++){
            auto f=w.f[t][i];
            diff+=f[0]-f[1];
            if(x.owner==1&&f[1])incoming=true;
        }
        if(!x.owner&&b.l[i].side!=0)incoming=true;
    }
    if(change||incoming||diff+income*(201-w.turn)>=0||income>0){
        quiet=0;
        return false;
    }
    if(w.turn<38||w.turn>176)return false;
    ++quiet;
    if(quiet<36)return false;
    int stage=(quiet-36)%35;
    if(stage>11)return false;
    // Redirect production towards a neutral that offers the best
    // chance to gain an income lead. Wait for a local margin before
    // actually paying its garrison cost.
    double best=-1e9;
    int pick=-1,source=-1;
    for(int i=0;i<n;i++)if(!b.l[i].side){
        int need=b.l[i].a[0].num+1;
        for(int j=0;j<n;j++)if(w.site[j].owner==1){
            int t=d[i][j];
            if(t>9 || need-1>=(200-w.turn-t)*g[i])continue;
            int enemy=0;
            for(int k=1;k<n;k++){
                int z=nearby[i][k];
                if(w.site[z].owner==2&&!enemy)enemy=d[i][z];
            }
            double merit=2*(enemy-t)-.20*need/g[i]+.02*min(200,w.site[j].num);
            if(merit>best)best=merit,pick=i,source=j;
        }
    }
    if(pick<0)return false;
    int need=w.site[pick].num+1,t=d[pick][source];
    if(w.site[source].num>=need){
        int gap=10000;
        for(int a=t+1;a<=t+3;a++){
            auto &x=b.l[pick];
            gap=min(gap,x.pot[1][a]-x.pot[2][a-1]+g[pick]*(a-t)-need);
        }
        if(gap>=0||stage>=10)m.add(source,pick,need);
    }
    for(int i=0;i<n;i++)if(w.site[i].owner==1&&i!=source)m.add(i,source,w.site[i].num);
    return true;
}
}
std::vector<Order> decide(const State& s) {
    const auto stop=chrono::steady_clock::now()+chrono::milliseconds(s.turn==1?600:34);
    n=s.nodes.size();
    World w{};
    w.turn=s.turn;
    for(int i=0;i<n;i++){
        g[i]=s.nodes[i].growth;
        w.site[i]={s.nodes[i].owner,s.nodes[i].troops};
        for(int j=0;j<n;j++)d[i][j]=s.dist[i][j],nearby[i][j]=j;
        sort(nearby[i],nearby[i]+n,[i](int a,int b){return d[i][a]<d[i][b];});
    }
    for(auto f:s.fleets)w.f[f.turns_left][f.to][f.owner-1]+=f.troops;
    Forecast b;
    b.init(w);
    Moves m;
    if(!breakout(w,b,m))m=w.turn<12?early(w,b,stop):search(w,b,stop);
    return {m.data,m.data+m.count};
}
