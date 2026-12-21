#include "engine.hpp"
#include <algorithm>
#include <vector>
#include <cmath>
#include <climits>
using namespace std;

// ======== aggressive expansion + waste-free defense (v9) ========
#ifndef CFG_RESERVE
#define CFG_RESERVE 6
#endif
#ifndef CFG_GARR
#define CFG_GARR 6
#endif
#ifndef CFG_DEFENSE
#define CFG_DEFENSE 1
#endif
#ifndef CFG_DURABLE
#define CFG_DURABLE 1
#endif
#ifndef CFG_ATTACKENEMY
#define CFG_ATTACKENEMY 1
#endif
#ifndef CFG_MINSCORE
#define CFG_MINSCORE 0.5
#endif
#ifndef CFG_TIMEW
#define CFG_TIMEW 2.0
#endif
#ifndef CFG_SLACK
#define CFG_SLACK 0
#endif
static const int H = 30;

struct NS { int owner; int troops; };
static const State* S;
static int N,T,R;
static vector<int> G, ARR;
static vector<NS> TL;
static vector<int> DISP;
static inline int& arrAt(int i,int r,int o){ return ARR[(i*(H+1)+r)*3+o]; }
static inline NS&  tlAt(int i,int r){ return TL[(size_t)i*(H+1)+r]; }
static inline int  D(int i,int j){ return S->dist[i][j]; }

static NS resolve(int i,int r,NS cur){
    int base=cur.troops+(cur.owner!=0?G[i]:0);
    int s[3]={0,0,0}; bool p[3]={false,false,false};
    s[cur.owner]+=base; p[cur.owner]=true;
    for(int o=1;o<=2;o++){ int a=arrAt(i,r,o); if(a>0){s[o]+=a;p[o]=true;} }
    int ord[3],m=0; for(int o=0;o<3;o++) if(p[o]) ord[m++]=o;
    for(int x=0;x<m;x++)for(int y=x+1;y<m;y++)
        if(s[ord[y]]>s[ord[x]]||(s[ord[y]]==s[ord[x]]&&ord[y]<ord[x])) swap(ord[x],ord[y]);
    int top=s[ord[0]],sec=(m>1?s[ord[1]]:0); bool tie=(m>1&&top==sec);
    NS nx; if(tie){nx.owner=cur.owner;nx.troops=0;} else {nx.owner=ord[0];nx.troops=top-sec;}
    return nx;
}
static bool surviveWith(int i,int start){
    NS buf[H+1]; buf[0]={1,start};
    for(int r=0;r<H;r++){ buf[r+1]=resolve(i,r,buf[r]); if(buf[r+1].owner!=1) return false; }
    return true;
}
static double evalTL(int i,NS* after){
    int upto=min(H,R); double v=0;
    for(int r=0;r<upto;r++){ int o=after[r].owner; v+=(o==1?1.0:(o==2?-1.0:0.0)); }
    if(R>H){ int o=after[H].owner; v+=(o==1?1.0:(o==2?-1.0:0.0))*(R-H); }
    return (double)G[i]*v;
}
static void recompute(int J,int a){ for(int r=a;r<H;r++) tlAt(J,r+1)=resolve(J,r,tlAt(J,r)); }

std::vector<Order> decide(const State& s){
    S=&s; N=(int)s.nodes.size(); if(N==0) return {};
    T=s.turn; R=s.max_turns-T+1;
    G.assign(N,0); for(int i=0;i<N;i++) G[i]=s.nodes[i].growth;
    ARR.assign((size_t)N*(H+1)*3,0);
    for(const auto&f:s.fleets){ int a=f.turns_left-1;
        if(a<0||a>H||f.to<0||f.to>=N||f.owner<1||f.owner>2) continue;
        arrAt(f.to,a,f.owner)+=f.troops; }
    TL.assign((size_t)N*(H+1),NS{0,0});
    for(int i=0;i<N;i++){ tlAt(i,0)=NS{s.nodes[i].owner,s.nodes[i].troops};
        for(int r=0;r<H;r++) tlAt(i,r+1)=resolve(i,r,tlAt(i,r)); }
    vector<double> NODEVAL(N,0);
    for(int i=0;i<N;i++){ NS tmp[H+1]; for(int r=0;r<=H;r++) tmp[r]=tlAt(i,r); NODEVAL[i]=evalTL(i,tmp); }

    vector<int> myReach(N,999), enReach(N,999);
    for(int j=0;j<N;j++) for(int i=0;i<N;i++){ int d=D(i,j);
        if(s.nodes[i].owner==1) myReach[j]=min(myReach[j],d);
        else if(s.nodes[i].owner==2) enReach[j]=min(enReach[j],d); }
    vector<int> safety(N,0);
    for(int i=0;i<N;i++){ int mn=999; for(int e=0;e<N;e++) if(s.nodes[e].owner==2) mn=min(mn,D(i,e)); safety[i]=mn; }

    // threatened own nodes & min troops to survive
    vector<char> threatened(N,0);
    vector<int> threatSlot(N,-1), minSafe(N,0);
    for(int i=0;i<N;i++) if(s.nodes[i].owner==1){
        NS buf[H+1]; buf[0]=tlAt(i,0); int fl=-1;
        for(int r=0;r<H;r++){ buf[r+1]=resolve(i,r,buf[r]); if(fl<0&&buf[r+1].owner!=1) fl=r+1; }
        if(fl>=0){ threatened[i]=1; threatSlot[i]=fl; }
        // smallest start that survives
        int L=0,Rr=s.nodes[i].troops, P=s.nodes[i].troops;
        if(!surviveWith(i,P)){ // binary search on larger start
            int lo=P,hi=P+3000,best=3000;
            while(lo<=hi){ int mid=(lo+hi)/2; if(surviveWith(i,mid)){best=mid;hi=mid-1;} else lo=mid+1; }
            minSafe[i]=best;
        } else {
            while(L<Rr){ int mid=(L+Rr)/2; if(surviveWith(i,mid)) Rr=mid; else L=mid+1; }
            minSafe[i]=L;
        }
    }

    DISP.assign(N,0);
    for(int i=0;i<N;i++) if(s.nodes[i].owner==1){
        DISP[i]=max(0, s.nodes[i].troops - max(CFG_RESERVE, minSafe[i]));
    }

    vector<Order> orders;

    // ---- DEFENSE: gather waste-free reinforcements to threatened nodes ----
    if(CFG_DEFENSE){
        vector<int> order(N); for(int i=0;i<N;i++) order[i]=i;
        sort(order.begin(),order.end(),[&](int a,int b){return G[a]>G[b];});
        for(int i:order){ if(!threatened[i]) continue;
            int fl=threatSlot[i]; if(fl<0) fl=1;
            // total enemy troops heading to i (rough upper bound of needed reinforcement)
            long long tot=0; for(int r=0;r<=H;r++) tot+=arrAt(i,r,2);
            long long need=tot + 5 + (long long)minSafe[i];
            // sources at distance <= fl+1, not i, with disp
            vector<int> srcs;
            for(int j=0;j<N;j++) if(j!=i&&s.nodes[j].owner==1&&DISP[j]>0){ int d=D(j,i); if(d-1<=fl) srcs.push_back(j); }
            sort(srcs.begin(),srcs.end(),[&](int x,int y){
                if(safety[x]!=safety[y]) return safety[x]>safety[y];
                return DISP[x]>DISP[y]; });
            for(int j:srcs){ if(need<=0)break; int take=(int)min<long long>(DISP[j],need); if(take<=0)continue;
                orders.push_back({j,i,take}); DISP[j]-=take; need-=take;
                int a=D(j,i)-1; if(a<=H) arrAt(i,a,1)+=take; }
        }
        // recompute timelines after defense injections
        for(int i=0;i<N;i++) recompute(i,0);
        for(int i=0;i<N;i++){ NS tmp[H+1]; for(int r=0;r<=H;r++) tmp[r]=tlAt(i,r); NODEVAL[i]=evalTL(i,tmp); }
    }

    // ---- EXPANSION / ATTACK: greedy durable moves ----
    vector<char> planned(N,0);
    for(int it=0; it<2*N; it++){
        double bestScore=CFG_MINSCORE; int bJ=-1,bA=-1,bT=0; vector<pair<int,int>> bAlloc;
        for(int J=0;J<N;J++){
            if(planned[J]) continue;
            int own=s.nodes[J].owner;
            if(own==1) continue;                       // already mine (defense handled above)
            if(own==2 && !CFG_ATTACKENEMY) continue;   // enemy node
            bool offenseEnemy=(own==2);
            if(!offenseEnemy && myReach[J] > enReach[J]+CFG_SLACK) continue; // deep enemy neutrals
            int maxA=min(H-1,19);
            for(int a=1;a<=maxA;a++){
                // sources at distance a+1 with disp
                vector<int> srcs; int totalAvail=0;
                for(int i=0;i<N;i++) if(s.nodes[i].owner==1&&DISP[i]>0&&D(i,J)==a+1){ srcs.push_back(i); totalAvail+=DISP[i]; }
                if(totalAvail<=0) continue;
                NS cur=tlAt(J,a);
                int base=cur.troops+(cur.owner!=0?G[J]:0);
                int side1=(cur.owner==1?base:0)+arrAt(J,a,1);
                int side2=(cur.owner==2?base:0)+arrAt(J,a,2);
                int side0=(cur.owner==0?base:0);
                int need=max(side0,side2)-side1+1;
                if(need<1) need=1;
                int Tt=need+CFG_GARR;
                if(Tt>totalAvail) continue;         // can't win -> don't feed a losing fight
                // durable check
                if(CFG_DURABLE){
                    int idx=(J*(H+1)+a)*3+1; arrAt(J,a,1)+=Tt;
                    NS tmp[H+1]; for(int r=0;r<=H;r++) tmp[r]=tlAt(J,r);
                    for(int r=a;r<H;r++) tmp[r+1]=resolve(J,r,tmp[r]);
                    arrAt(J,a,1)-=Tt;
                    if(tmp[H].owner!=1) continue;    // would be retaken -> skip (avoid waste)
                }
                double dEval;
                {
                    int idx=(J*(H+1)+a)*3+1; arrAt(J,a,1)+=Tt;
                    NS tmp[H+1]; for(int r=0;r<=H;r++) tmp[r]=tlAt(J,r);
                    for(int r=a;r<H;r++) tmp[r+1]=resolve(J,r,tmp[r]);
                    dEval=evalTL(J,tmp)-NODEVAL[J];
                    arrAt(J,a,1)-=Tt;
                }
                if(dEval<=0) continue;
                double prod=(double)(R-a-1);
                double deny=(!offenseEnemy && enReach[J]<=myReach[J]+2)?0.5*G[J]*prod:0.0;
                double cost=(double)Tt + CFG_TIMEW*(double)a + 1.0;
                double score=(dEval+deny)/cost;
                if(score>bestScore){
                    vector<int> ord=srcs;
                    sort(ord.begin(),ord.end(),[&](int x,int y){ if(safety[x]!=safety[y])return safety[x]>safety[y]; return DISP[x]>DISP[y]; });
                    int rem=Tt; vector<pair<int,int>> al;
                    for(int i2:ord){ if(rem<=0)break; if((int)al.size()>=8)break; int tk=min(DISP[i2],rem); if(tk<=0)continue; al.push_back({i2,tk}); rem-=tk; }
                    if(rem>0) continue;
                    bestScore=score; bJ=J; bA=a; bT=Tt; bAlloc=al;
                }
            }
        }
        if(bJ<0) break;
        arrAt(bJ,bA,1)+=bT; recompute(bJ,bA);
        { NS tmp[H+1]; for(int r=0;r<=H;r++) tmp[r]=tlAt(bJ,r); NODEVAL[bJ]=evalTL(bJ,tmp); }
        for(auto&p:bAlloc){ DISP[p.first]-=p.second; orders.push_back({p.first,bJ,p.second}); }
        planned[bJ]=1;
    }
    return orders;
}
