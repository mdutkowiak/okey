/* Trening sieci oceniającej początek partii.
 * gcc -O3 -march=native -ffast-math -fopenmp -o /tmp/train engine/train.c -lm
 * /tmp/train 10 1 1e-4 silver.bin 1400 300000 120000 8000
 * parametry: waga szansy na 300, na 400, średniego wyniku; plik wynikowy; sekundy na dokładne wyniki;
 *            próbek na etap; kroki nauki na dokładnych; kroki na etap; [sieć startowa]
 * wagi trybów: silver 10 1 1e-4, even 1 1 1e-4, gold 1 10 1e-4, avg 0 0 1 */
#include "okey.c"
#include <stdio.h>
#include <string.h>
#include <math.h>
#include <omp.h>
#include <time.h>
#include <unistd.h>
#include <sys/mman.h>
#include <sys/wait.h>
#define NP 2
typedef struct { St s; short pts; float p3,p4,ev; } Smp;
static u64 rs; static u32 rnd(void){ rs^=rs<<13; rs^=rs>>7; rs^=rs<<17; return rs>>16; }
static float rf(void){ return (rnd()&0xFFFFFF)/16777216.f; }
static double now(void){ struct timespec t; clock_gettime(CLOCK_MONOTONIC,&t); return t.tv_sec+t.tv_nsec*1e-9; }
static Net *N; static Smp*data; static long nd_; static long cap_=6000000;

static int drawable(St*s){ return s->d[0]|s->d[1]|s->d[2]; }
static int hands(const St*s){ return POP(s->h[0])+POP(s->h[1])+POP(s->h[2]); }
static void draw1(St*s){ int n=POP(s->d[0])+POP(s->d[1])+POP(s->d[2]),r=rnd()%n; for(int c=0;c<3;c++) for(u32 m=s->d[c];m;m&=m-1) if(!r--){ s->d[c]&=~(m&-m); s->h[c]|=m&-m; return; } }
static void fill(St*s){ while(hands(s)<5&&drawable(s)) draw1(s); }
static float worth(const St*s,int c,int n){
  float w[3][8]; for(int a=0;a<3;a++) for(int i=0;i<8;i++) w[a][i]=(s->h[a]>>i&1)?1.f:(s->d[a]>>i&1)?.45f:0.f;
  float best=0,sum=0;
  for(int st=n-2;st<=n;st++) if(st>=0&&st<6){ float a=st+5,b=st+1; for(int j=st;j<st+3;j++) if(j!=n){ a*=w[c][j]; float q=0; for(int e=0;e<3;e++) if(w[e][j]>q) q=w[e][j]; b*=q; } if(b>a)a=b; sum+=a; if(a>best)best=a; }
  float t=n+2; for(int a=0;a<3;a++) if(a!=c) t*=w[a][n]; sum+=t; if(t>best)best=t; return best+.35f*sum; }
/* jeden ruch (zaszumiony); zwraca zysk */
static int step(St*s,int pts,int useNet,int thr,float noise){
  St b=*s; float bu=-1e9f; int bg=0;
  if(useNet&&rf()>.12f){
    EACH_SET(s->h,{ St q=*s; RM(q,x0);RM(q,x1);RM(q,x2); Val v=value(q,pts+g); float u=v.u+wE*g*10; if(u>bu){bu=u;b=q;bg=g;} });
    for(int c=0;c<3;c++) for(u32 m=s->h[c];m;m&=m-1){ St q=*s; q.h[c]&=~(m&-m); float u=value(q,pts).u; if(u>bu){bu=u;b=q;bg=0;} }
  } else {
    EACH_SET(s->h,{ if(g>=thr){ St q=*s; RM(q,x0);RM(q,x1);RM(q,x2); float u=1000+g+rf()*3; if(u>bu){bu=u;b=q;bg=g;} } });
    for(int c=0;c<3;c++) for(u32 m=s->h[c];m;m&=m-1){ St q=*s; q.h[c]&=~(m&-m); float u=-worth(s,c,CTZ(m))+noise*rf(); if(u>bu){bu=u;b=q;bg=0;} }
  }
  *s=b; return bg; }
static void deal(St*s){ memset(s,0,sizeof*s); for(int c=0;c<3;c++) s->d[c]=255; fill(s); }
/* losowy stan po ruchu o dokładnie n żywych kartach */
static int position(int n,int useNet,St*out,int*pts){
  St s; deal(&s); int p=0,thr=1+rnd()%8; float noise=rf()*4;
  while(drawable(&s)){ p+=step(&s,p,useNet,thr,noise); St q=s; dropDead(&q); int k=count(&q); if(k<n) return 0; if(k==n&&upper(&q)){ *out=q; *pts=p; return 1; } fill(&s); }
  return 0; }
static Val target(St s,int pts){
  Val r={0,0,0,0}; int h=hands(&s),nd=POP(s.d[0])+POP(s.d[1])+POP(s.d[2]);
  if(!nd||h>=5) return bestMove(s,pts);
  if(h==4||nd==1){ for(int c=0;c<3;c++) for(u32 m=s.d[c];m;m&=m-1){ St q=s; q.d[c]&=~(m&-m); q.h[c]|=m&-m; Val v=bestMove(q,pts); r.p3+=v.p3;r.p4+=v.p4;r.ev+=v.ev; } r.p3/=nd;r.p4/=nd;r.ev/=nd; }
  else { int K=20; for(int i=0;i<K;i++){ St q=s; fill(&q); Val v=bestMove(q,pts); r.p3+=v.p3;r.p4+=v.p4;r.ev+=v.ev; } r.p3/=K;r.p4/=K;r.ev/=K; }
  return r; }

/* ---- uczenie (Adam) ---- */
#define NPAR (sizeof(Net)/4)
static float *G[NP],*M1,*M2; static long tstep;
static long holdAt,hold; /* ostatnie próbki dokładne: tylko do kontroli */
static void backprop(const Smp*x,float*gr,double*L){
  Net*g=(Net*)gr; short f[80]; float a[H1],b[H2],o[3],d3[3],d2[H2],d1[H1]; int pts=x->pts; int k=feats(&x->s,pts,f); forward(N,f,k,a,b,o);
  float p=sigm(o[0]),q=sigm(o[1]); d3[0]=pts<30?(p-x->p3):0; d3[1]=pts<40?(q-x->p4)*2:0; d3[2]=(o[2]-x->ev*.01f)*1.f;
  if(pts<30) L[0]+=fabs(p-x->p3); if(pts<40) L[1]+=fabs(q-x->p4); L[2]+=fabs(o[2]*100-x->ev); L[3]+=1;
  memset(d2,0,sizeof d2); memset(d1,0,sizeof d1);
  for(int i=0;i<3;i++){ g->b3[i]+=d3[i]; for(int j=0;j<H2;j++){ g->w3[i][j]+=d3[i]*b[j]; d2[j]+=d3[i]*N->w3[i][j]; } }
  for(int i=0;i<H2;i++) if(b[i]>0){ float e=d2[i]; g->b2[i]+=e; for(int j=0;j<H1;j++){ g->w2[i][j]+=e*a[j]; d1[j]+=e*N->w2[i][j]; } }
  for(int j=0;j<H1;j++) d1[j]=a[j]>0?d1[j]:0;
  for(int j=0;j<H1;j++) g->b1[j]+=d1[j];
  for(int i=0;i<k;i++){ float*w=g->w1[f[i]]; for(int j=0;j<H1;j++) w[j]+=d1[j]; } }
static void check(const char*t,long from,long to){ double L[8][4]={{0}}; long step=(to-from)/40000+1;
  for(long j=from;j<to;j+=step){ Smp*x=&data[j]; short f[80]; float a[H1],b[H2],o[3]; int k=feats(&x->s,x->pts,f); forward(N,f,k,a,b,o); int c=x->pts>=30; float e3=x->pts<30?fabsf(sigm(o[0])-x->p3):0,e4=x->pts<40?fabsf(sigm(o[1])-x->p4):0;
    L[c][0]+=e3;L[c][1]+=e4;L[c][2]+=fabsf(o[2]*100-x->ev);L[c][3]++; L[2][0]+=sigm(o[0])-x->p3; L[2][3]++; }
  double n=L[0][3]+L[1][3]; printf("   %s: |P300| %.4f |P400| %.4f |sr| %.2f  srednie odchylenie P300 %+.4f\n",t,L[0][0]/L[0][3],(L[0][1]+L[1][1])/n,(L[0][2]+L[1][2])/n,L[2][0]/n); }
static void fit(long from,long steps,float lr0,float lr1,float recent){
  /* recent: część próbek z najnowszego zbioru [from,nd_) */
  const int B=512; double t=now(); long nt=nd_-hold; static long idx[512]; 
  for(long st=0;st<steps;st++){
    for(int i=0;i<B;i++){ u64 r=((u64)rnd()<<20)^rnd(); long j; if(rf()<recent) j=from+r%(nd_-from); else { j=r%nt; if(j>=holdAt) j+=hold; } idx[i]=j; }
    #pragma omp parallel num_threads(NP)
    { int id=omp_get_thread_num(); double L[4]={0}; memset(G[id],0,sizeof(Net));
      #pragma omp for schedule(static)
      for(int i=0;i<B;i++) backprop(&data[idx[i]],G[id],L); }
    float lr=lr0*powf(lr1/lr0,(float)st/steps); tstep++; float c1=1-powf(.9f,tstep),c2=1-powf(.999f,tstep),*w=(float*)N; float al=lr*sqrtf(c2)/c1; float*g=G[0],*g2=G[1];
    #pragma omp parallel for num_threads(NP) schedule(static)
    for(long i=0;i<(long)NPAR;i++){ float e=(g[i]+g2[i])/B; M1[i]=.9f*M1[i]+.1f*e; M2[i]=.999f*M2[i]+.001f*e*e; w[i]-=al*M1[i]/(sqrtf(M2[i])+1e-8f); } }
  printf("   fit %ld krokow %.0fs\n",steps,now()-t); fflush(stdout); }

static void normalize(Smp*x){ int ub=upper(&x->s); if(x->pts>=40)x->pts=40; else if(x->pts+ub<30)x->pts=0; else if(x->pts>=30&&x->pts+ub<40)x->pts=30; sortColors(&x->s); }
static volatile long*done_;
static long exactData(double secs){
  long each=1500000; if(each*NP>cap_-nd_) each=(cap_-nd_)/NP; done_[0]=done_[1]=0;
  for(int p=0;p<NP;p++) if(!fork()){ rs=0x9E3779B97F4A7C15ull*(p+77); tab=0; init(22); setWeights(wA,wB,wE); double t0=now(); Smp*o=data+nd_+p*each; long n=0,roots=0;
    while(now()-t0<secs&&n<each){ St s; int pts; if(!position(13+(rnd()%3==0),0,&s,&pts)) continue; if(count(&s)>15) continue;
      clearTab(); solve(s,pts); roots++; 
      for(u32 i=0;i<cap&&n<each;i++) if(tab[i]){ u64 k=tab[i]; Smp x; x.pts=k&63; k>>=6; u32 c[3]={(k>>32)&0xFFFF,(k>>16)&0xFFFF,k&0xFFFF}; for(int j=0;j<3;j++){x.s.d[j]=c[j]>>8;x.s.h[j]=c[j]&255;}
        int m=count(&x.s); if(m<10||hands(&x.s)>4) continue; float pr=m>=14?1:m==13?.5f:m==12?.05f:m==11?.01f:.004f; if(rf()>pr) continue; x.p3=mem[i].p3;x.p4=mem[i].p4;x.ev=mem[i].ev; o[n++]=x; } }
    done_[p]=n; printf("  proces %d: %ld korzeni, %ld probek\n",p,roots,n); fflush(stdout); _exit(0); }
  while(wait(0)>0); long n=done_[0]; memmove(data+nd_+n,data+nd_+each,done_[1]*sizeof(Smp)); return n+done_[1]; }
static long netData(int n,long total,int useNet,int seed){
  long each=total/NP; 
  for(int p=0;p<NP;p++) if(!fork()){ rs=0x9E3779B97F4A7C15ull*(seed*100+n*7+p+1); tab=0; init(20); setWeights(wA,wB,wE); net=N; Smp*o=data+nd_+p*each; long k=0; 
    while(k<each){ St s; int pts; if(!position(n,useNet,&s,&pts)) continue; if(cnt>capMax/2) clearTab(); Val v=target(s,pts); Smp x={s,pts,v.p3,v.p4,v.ev}; normalize(&x); o[k++]=x; } _exit(0); }
  while(wait(0)>0); return each*NP; }
int main(int c,char**v){
  setbuf(stdout,0); float a=atof(v[1]),b=atof(v[2]),e=atof(v[3]); double secs=atof(v[5]); long M=atol(v[6]);
  init(16); setWeights(a,b,e); rs=12345;
  N=mmap(0,sizeof(Net),3,MAP_SHARED|MAP_ANONYMOUS,-1,0); data=mmap(0,cap_*sizeof(Smp),3,MAP_SHARED|MAP_ANONYMOUS|MAP_NORESERVE,-1,0); done_=mmap(0,64,3,MAP_SHARED|MAP_ANONYMOUS,-1,0);
  G[0]=calloc(NPAR,4);G[1]=calloc(NPAR,4);M1=calloc(NPAR,4);M2=calloc(NPAR,4); net=N;
  #define INIT(A,n,sc) for(long i=0;i<(long)(sizeof(A)/4);i++) ((float*)A)[i]=(rf()-.5f)*2*sc;
  INIT(N->w1,NF,.12f) INIT(N->w2,H1,.12f) INIT(N->w3,H2,.15f)
  if(c>9){ FILE*q=fopen(v[9],"rb"); if(!q||fread(N,sizeof(Net),1,q)!=1) return 1; fclose(q); } /* start od gotowej sieci */
  double t0=now(); char fn[300]; snprintf(fn,300,"%s.exact",v[4]); long k; FILE*o=fopen(fn,"rb");
  if(o){ k=fread(data,sizeof(Smp),cap_,o); fclose(o); } else { k=exactData(secs); o=fopen(fn,"wb"); fwrite(data,sizeof(Smp),k,o); fclose(o); }
  nd_=k; hold=30000; holdAt=k-hold; printf("dokladne: %ld probek %.0fs\n",k,now()-t0);
  long E1=c>7?atol(v[7]):60000,E2=c>8?atol(v[8]):8000;
  fit(0,E1,2e-3f,1e-4f,0); check("trening",0,k-hold); check("kontrola",k-hold,k);
  if(M) for(int sweep=0;sweep<2;sweep++) for(int n=14;n<=23;n++){ long m=sweep?M:M/2; if(nd_+m>cap_) nd_=cap_-m; k=netData(n,m,sweep,sweep+1); long f=nd_; nd_+=k; printf("etap %d.%d  %.0fs\n",sweep+1,n,now()-t0); check("przed nauka",f,nd_); fit(f,E2,7e-4f,1e-4f,.5f); check("po nauce",f,nd_); check("kontrola",holdAt,holdAt+hold);
    o=fopen(v[4],"wb"); fwrite(N,sizeof(Net),1,o); fclose(o); }
  if(M) fit(0,E1,5e-4f,1e-5f,0); check("kontrola",holdAt,holdAt+hold);
  o=fopen(v[4],"wb"); fwrite(N,sizeof(Net),1,o); fclose(o); printf("gotowe %.0fs\n",now()-t0);
}
