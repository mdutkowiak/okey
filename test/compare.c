/* Porównanie: compare sieć.bin waga300 waga400 wagaŚr ile_partii stara(0/1) – te same rozdania dla każdej metody */
#include "../engine/okey.c"
#include "../engine/net.h"
#include <stdio.h>
#include <string.h>
#include <math.h>
#include <time.h>
static u64 rs; static u32 rnd(void){ rs^=rs<<13; rs^=rs>>7; rs^=rs<<17; return rs>>16; }
static Net NN;
static int cards(const St*s){int k=0;for(int c=0;c<3;c++)k+=POP(s->d[c])+POP(s->h[c]);return k;}
/* poprzednia wersja: najmniej ważne karty talii pomijane, aż zostanie 16 */
/* Przy pełnej talii stanów jest zbyt wiele, więc z planowania wypadają karty talii o najmniejszym
 * znaczeniu (traktowane jak puste losy), aż zostanie co najwyżej `total` kart na ręce i w talii. */
u32 oldTrim(u32 deck,u32 hand,int total){
  while(POP(deck)+POP(hand)>total&&deck){
    float lo=1e9f; int lx=-1; float w[24]; for(int x=0;x<24;x++) w[x]=(hand>>x&1)?1.f:(deck>>x&1)?0.6f:0.f;
    for(int x=0;x<24;x++) if(deck>>x&1){
      int c=x>>3,n=x&7; float best=0,sum=0;
      for(int st=n-2;st<=n;st++) if(st>=0&&st<6){ float p=st+5,q=st+1; for(int j=st;j<st+3;j++) if(j!=n){ p*=w[c*8+j]; float b=0; for(int a=0;a<3;a++) if(w[a*8+j]>b) b=w[a*8+j]; q*=b; } if(q>p)p=q; sum+=p; if(p>best)best=p; }
      float t=n+2; for(int a=0;a<3;a++) if(a!=c) t*=w[a*8+n]; if(t>best)best=t; sum+=t;
      best+=0.25f*sum; if(best<lo-1e-6f){lo=best;lx=x;} }
    deck&=~(1u<<lx);
  }
  return deck;
}
/* deck = karty talii brane pod uwagę, drawable = czy w prawdziwej talii coś zostało.
 * Zwraca liczbę ruchów w results(), nieposortowanych. */
int oldAnalyze(u32 deck,u32 hand,int pts,int drawable){
  if(cnt>capMax/10*4) clearTab();
  St s; int n=0;
  for(int c=0;c<3;c++){ s.d[c]=deck>>(8*c); s.h[c]=hand>>(8*c); }
  #undef PUT
  #define PUT(K,A,B,C,G,V) do{ Act*o=&out[n++]; Val v_=V; o->kind=K;o->c0=A;o->c1=B;o->c2=C;o->pts=G;o->u=v_.u;o->p3=v_.p3;o->p4=v_.p4;o->ev=v_.ev; }while(0)
  EACH_SET(s.h,{ St q=s; RM(q,x0);RM(q,x1);RM(q,x2); PUT(1,x0,x1,x2,g,after(q,pts,g)); });
  if(drawable) for(int c=0;c<3;c++) for(u32 m=s.h[c];m;m&=m-1){ int x=c*8+CTZ(m); St q=s; RM(q,x); PUT(0,x,255,255,0,solve(q,pts)); }
  return n;
}
typedef struct {u32 rm;int g;Val v;} Mv;
static Mv pick(St s,int pts,int mode){ Mv b; b.v.u=-1e9f; b.rm=0;b.g=0;
  if(mode==2){ u32 d=0,h=0; for(int c=0;c<3;c++){d|=(u32)s.d[c]<<8*c;h|=(u32)s.h[c]<<8*c;} int n=oldAnalyze(oldTrim(d,h,16),h,pts,1); for(int i=0;i<n;i++) if(out[i].u>b.v.u+2e-5f||(fabsf(out[i].u-b.v.u)<=2e-5f&&out[i].kind)){ b.v.u=out[i].u;b.v.p3=out[i].p3;b.v.p4=out[i].p4;b.v.ev=out[i].ev;b.g=out[i].pts;b.rm=1u<<out[i].c0; if(out[i].kind)b.rm|=1u<<out[i].c1|1u<<out[i].c2; } return b; }
  #define TRY(RMS,G,E) { Val v=E; v.ev+=(G)*10; v.u+=wE*(G)*10; if(v.u>b.v.u){b.v=v;b.g=G;b.rm=RMS;} }
  EACH_SET(s.h,{ St q=s; RM(q,x0);RM(q,x1);RM(q,x2); TRY(1u<<x0|1u<<x1|1u<<x2,g,mode?look(q,pts+g):value(q,pts+g)) });
  for(int c=0;c<3;c++) for(u32 m=s.h[c];m;m&=m-1){ St q=s; q.h[c]&=~(m&-m); TRY((m&-m)<<8*c,0,mode?look(q,pts):value(q,pts)) }
  return b; }
static u32 C(const char*s){u32 m=0;for(;*s;s+=2){int c=s[0]=='B'?0:s[0]=='R'?1:2;m|=1u<<(c*8+s[1]-'1');}return m;}
static void show(const char*t,const char*h,const char*gone,int pts){ St s; u32 H=C(h),D=0xFFFFFF&~H&~C(gone); for(int c=0;c<3;c++){s.h[c]=H>>8*c;s.d[c]=D>>8*c;}
  for(int mode=0;mode<2;mode++){ clock_t a=clock(); Mv m=pick(s,pts,mode); printf("%s tryb%d: ",t,mode); for(int x=0;x<24;x++) if(m.rm>>x&1) printf("%c%d","BRY"[x>>3],(x&7)+1); printf("  P3 %.3f P4 %.3f sr %.1f  %.1fms\n",m.v.p3,m.v.p4,m.v.ev+pts*10,(clock()-a)*1e3/CLOCKS_PER_SEC); } }
int main(int c,char**v){ setbuf(stdout,0); FILE*f=fopen(v[1],"rb"); if(fread(&NN,sizeof NN,1,f)!=1) return 1; net=&NN; init(24); setWeights(atof(v[2]),atof(v[3]),atof(v[4])); int G=atoi(v[5]),old=atoi(v[6]);
  show("start ","B4Y1B2R8B5","",0); show("g2 (.75)","B4Y7R6R8B5","B2Y1Y2",0); show("g2b (.784 .021 318)","B4B1R4Y3B5","B2Y1Y2R6R8Y7",6); show("g3 (>=.96 .11 346)","R5B7Y8R6R7","B1Y1Y2",0); show("g3b (1 .225 358)","B6B7Y8Y3Y5","B1Y1Y2R5R6R7",9);
  double sum[3][3]={{0}},first[3][3]={{0}},dsq=0;
  for(int g=0;g<G;g++){ double sc[3]={0}; for(int mode=0;mode<=(old?2:1);mode++){ rs=(g+1)*0x9E3779B97F4A7C15ull; for(int i=0;i<9;i++)rnd(); u8 k[24]; for(int i=0;i<24;i++)k[i]=i; for(int i=23;i;i--){int j=rnd()%(i+1);u8 t=k[i];k[i]=k[j];k[j]=t;}
      St s={{255,255,255},{0,0,0}}; int p=0,at=0; Val e; int fst=1;
      for(;;){ while(POP(s.h[0])+POP(s.h[1])+POP(s.h[2])<5&&at<24){int x=k[at++]; s.d[x>>3]&=~(1<<(x&7)); s.h[x>>3]|=1<<(x&7);} 
        if(cards(&s)<=15){ if(cnt>capMax/2) clearTab(); e=solve(s,p); e.ev+=p*10; break; }
        Mv m=pick(s,p,mode); if(fst){first[mode][0]+=m.v.p3;first[mode][1]+=m.v.p4;first[mode][2]+=m.v.ev;fst=0;} p+=m.g; for(int j=0;j<3;j++) s.h[j]&=~(m.rm>>8*j); }
      sum[mode][0]+=e.p3;sum[mode][1]+=e.p4;sum[mode][2]+=e.ev; sc[mode]=e.p3; } dsq+=(sc[1]-sc[2])*(sc[1]-sc[2]);
    if((g+1)%(old?20:200)==0||g==G-1) for(int m=0;m<=(old?2:1);m++) printf("%d partii tryb%d: 300 %.4f  400 %.4f  sr %.2f | obiecane %.4f %.4f %.1f%s\n",g+1,m,sum[m][0]/(g+1),sum[m][1]/(g+1),sum[m][2]/(g+1),first[m][0]/(g+1),first[m][1]/(g+1),first[m][2]/(g+1),m==2?"  <- stara wersja":""); }
  if(old) printf("blad std roznicy P300: %.4f\n",sqrt(dsq)/G); }
