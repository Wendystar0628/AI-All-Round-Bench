// KJ adapter for ngspice-45 shared API. All integration and nonlinear iterations are ngspice's.
// The caller receives ADC voltages only. Motor currents and temperatures are never passed to it.
#include <ngspice/sharedspice.h>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cmath>
#include <algorithm>
#include <vector>
#include <string>
#include <array>
#include <cctype>
#include <map>
namespace {
using namespace std;
using step_fn=int(*)(int,const double*,double*);
struct Edge {double t,v;};
constexpr double T=50e-6,tol=1e-13,tr=20e-9;
double next_tick,dead,sl1,sl2;
int mode,cycle,cycles,abuse_start,abuse_stop,abuse_leg,off_start,off_stop;
int nhold,failed,saved,highres;
step_fn step;
array<vector<Edge>,9> lines;
vector<double> stops;
array<int,7> index_;
double sample[12],start_t,prev[9];
string diag;
int format(char* c,int,void*){
    string s(c);
    if(s.find("stderr")!=string::npos||s.find("Error")!=string::npos||s.find("Warning")!=string::npos){
        if(diag.size()>30000)diag.erase(0,15000);
        diag+=s+"\n";
    }
    return 0;
}
int status(char*,int,void*){return 0;}
int init_data(pvecinfoall,int,void*){return 0;}
int handle_exit(int c,NG_BOOL,NG_BOOL,int,void*){failed=3;diag+="ngspice exit "+to_string(c);return 0;}
double eval(int i,double t){
    auto &w=lines[i];
    if(w.empty())return 0;
    auto a=w[0];
    if(t<=a.t)return a.v;
    for(int k=1;k<(int)w.size();k++){
        auto b=w[k];
        if(t<b.t)return a.v+(b.v-a.v)*(t-a.t)/(b.t-a.t);
        a=b;
    }
    return a.v;
}
void edge(int i,double t,double v){
    auto &w=lines[i];
    double a=w.back().v;
    if(v==a)return;
    if(t>w.back().t+tol)w.push_back({t,a});
    w.push_back({t+tr,v});
    stops.push_back(t);
    stops.push_back(t+tr);
    if(highres)stops.push_back(t+tr*.5);
}
void build(int k,double t,const double* duties){
    stops.clear();
    for(int i=0;i<9;i++){
        prev[i]=eval(i,t);
        lines[i]={{t,prev[i]}};
    }
    bool stress=k>=abuse_start&&k<abuse_stop;
    bool enable=k>=0 && k<cycles && !(k>=off_start&&k<off_stop) && (duties[0]>=0 || stress);
    edge(7,t,enable?3.3:0.);
    bool reset=(off_start>=0 && k>=off_start+10 && k<off_start+20);
    edge(8,t,reset?0.:3.3);
    for(int i=0;i<3;i++){
        int a=i*2,b=a+1;
        double duty=clamp(duties[i],.025,.975);
        double l=(1.-duty)*T*.5, r=T-l;
        if(!enable) {edge(a,t,0);edge(b,t,0);continue;}
        if(k>=abuse_start&&k<abuse_stop){
            int state=(i==abuse_leg);
            if(k==abuse_start){edge(a,t,0);edge(b,t,0);edge(state?a:b,t+dead,3.3);}
            else {edge(a,t,state?3.3:0);edge(b,t,state?0:3.3);}
            continue;
        }
        if(mode==3){
            edge(a,t,0);edge(b,t,0);
            edge(a,t+l,3.3);edge(a,t+r,0.);
        }else{
            edge(a,t,0);
            if(l>dead+tr)edge(b,t,3.3);else edge(b,t,0);
            if(l>dead+tr)edge(b,t+l,0);
            if(r>l+dead+tr){
                edge(a,t+l+dead,3.3);
                edge(a,t+r,0.);
            }
            if(T-r>dead+tr)edge(b,t+r+dead,3.3);
        }
    }
    nhold=0;
    for(double sl:{sl1,sl2})if(sl>0){
        edge(6,t+sl-.25e-6,3.3);edge(6,t+sl,0);
        stops.push_back(t+sl);
        stops.push_back(t+sl+.75e-6);
    }
    next_tick=start_t+(k+1)*T;
    stops.push_back(next_tick);
    sort(stops.begin(),stops.end());
}
int voltage(double* value,double t,char* name,int,void*){
    // The only EXTERNAL devices in the generated netlist are vx0 .. vx8.
    int i=name[2]-'0';
    *value=(i==6 && t<start_t-tol)?3.3:((i>=0&&i<9)?eval(i,t):0.);
    return 0;
}
int sync_step(double t,double *delta,double,int,int,int,void*){
    auto it=upper_bound(stops.begin(),stops.end(),t+tol);
    if(it!=stops.end()&&t+*delta>*it+tol)*delta=*it-t;
    return 0;
}
int data(pvecvaluesall point,int n,int,void*){
    ++saved;
    if(failed||cycle>=cycles)return 0;
    auto v=point->vecsa;
    if(saved==1){
        int i=0;for(auto name:{"h1","h2","h3","vbusfb","vtempfb","vfault","time"}){
            index_[i]=-1;
            for(int j=0;j<n;j++){
                string s(v[j]->name);for(auto &c:s)c=tolower(c);
                if(s==name||s=="v("+string(name)+")"){index_[i]=j;break;}
            }
            if(index_[i]<0){diag+="missing "+string(name)+"\n";failed=2;return 0;}
            ++i;
        }
    }
    const double t=v[index_[6]]->creal;
    if(cycle>=0){
        for(int j=0;j<(sl2>0?2:1);++j){
            double sl=(j?sl2:sl1);
            if(nhold==j&&t>=next_tick-T+sl+.75e-6-tol){
                for(int a=0;a<6;a++)sample[6*j+a]=v[index_[a]]->creal;
                ++nhold;
            }
        }
    }
    if(t<next_tick-tol)return 0;
    if(t>next_tick+2.e-11){
        failed=1;diag+="sync error "+to_string(t*1e9)+" vs "+to_string(next_tick*1e9)+" ns";return 0;
    }
    ++cycle;
    if(cycle>=cycles)return 0;
    double u[3]={.5,.5,.5};
    if(cycle==0){
        for(int i=0;i<6;++i)sample[i]=sample[6+i]=v[index_[i]]->creal;
    }else if(nhold!=(sl2>0?2:1)){
        failed=1;diag+="missing ADC acquisition";return 0;
    }
    if(step(cycle,sample,u)!=0){failed=2;diag+="control error";return 0;}
    build(cycle,start_t+T*cycle,u);
    return 0;
}
}
extern "C" {
int kj_run(char** net,const double* par,step_fn fn){
    static int id=0;
    static bool init=false;
    diag.clear();failed=0;
    if(!init){
        ngSpice_Init(format,status,handle_exit,data,init_data,nullptr,nullptr);
        ngSpice_Init_Sync(voltage,nullptr,sync_step,&id,nullptr);
        ngSpice_Command((char*)"set nomoremode");
        ngSpice_Command((char*)"set noaskquit");
        ngSpice_Command((char*)"set num_threads=1");
        init=true;
    }else{
        ngSpice_Command((char*)"destroy all");
        ngSpice_Command((char*)"remcirc");
    }
    step=fn;cycle=-1;saved=0;start_t=par[0];cycles=(int)par[1];mode=(int)par[2];dead=par[3];
    sl1=par[4];sl2=par[5];abuse_start=(int)par[6];abuse_stop=(int)par[7];abuse_leg=(int)par[8];
    off_start=(int)par[9];off_stop=(int)par[10];highres=(int)par[11];
    for(auto &w:lines)w.clear();
    next_tick=start_t;stops={next_tick};
    int rc=ngSpice_Circ(net);
    if(rc||failed)return -3;
    ngSpice_Command((char*)"run");
    if(cycle<cycles){diag+=" incomplete "+to_string(cycle)+"/"+to_string(cycles);return -4;}
    return failed?-failed:saved;
}
const char* kj_log(){return diag.c_str();}
const double* kj_vec(char* name,int* n){
    auto v=ngGet_Vec_Info(name);
    if(!v||!v->v_realdata){*n=0;return nullptr;}
    *n=v->v_length;
    return v->v_realdata;
}
}

// Integrate a port pair on the original nonuniform grid. Preserve the
// startup contribution to the cumulative sum and the PWM boundary indices.
extern "C" void kj_joule(const double *a,const double *b,double r,
                         const double *half_dt,const long *at,int n,double *means){
    auto watts=[&](long i){double v=a[i]-b[i];return v*v/r;};
    double last=watts(0),sum=0,prev=0;
    long i=0;
    for(int k=0;k<=n;++k){
        for(;i<at[k];++i){
            double p=watts(i+1);
            sum+=half_dt[i]*(p+last);
            last=p;
        }
        if(k)means[k-1]=(sum-prev)/T;
        prev=sum;
    }
}
