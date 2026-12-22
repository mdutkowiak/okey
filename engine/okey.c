/* Okey (Metin2) – silnik decyzji.
 * Stan: dla każdego z 3 kolorów maska talii (8 bitów) i maska ręki (8 bitów) + punkty.
 * Rekurencja z pamięcią podręczną; kolory są symetryczne, więc stan jest sortowany. */
typedef unsigned char u8; typedef unsigned short u16; typedef unsigned int u32; typedef unsigned long long u64;
#ifdef __wasm__
#define EXPORT(n) __attribute__((export_name(#n))) n
static u8 *grab(u64 bytes){ u32 p=(u32)((bytes+65535)>>16); u32 r=__builtin_wasm_memory_grow(0,p); return r==(u32)-1?0:(u8*)(r<<16); }
#else
#include <stdlib.h>
#define EXPORT(n) n
static u8 *grab(u64 b){ return calloc(b,1); }
#endif
#define POP __builtin_popcount
#define CTZ __builtin_ctz

typedef struct { float u,p3,p4,ev; } Val;
typedef struct { float p3,p4,ev; } Mem;

static u64 *tab; static Mem *mem;                     /* tab[i]==0: puste */
static u32 cap,cnt,capMax;
static float wA=1,wB=1,wE=1e-4f;                      /* wagi: P300, P400, średnia */
static u16 ubS[256];              /* górne ograniczenie punktów (×3) */
static const u16 share[8]={50,60,70,80,90,100,100,100};
static int ready;

/* wynik analizy: [typ, k0,k1,k2 (karty kolor*8+nr, 255=brak), pkt/10] + Val */
typedef struct { u32 kind,c0,c1,c2,pts; float u,p3,p4,ev; } Act;
static Act out[48];

static u32 slotOf(u64 k){ k*=0x9E3779B97F4A7C15ull; return (u32)(k>>32)&(cap-1); }
static void clearTab(void){ for(u32 i=0;i<cap;i++) tab[i]=0; cnt=0; }

int EXPORT(init)(u32 log2cap){
  if(!ready){ for(int m=0;m<256;m++){ u32 s=0; for(int i=0;i<8;i++) if(m>>i&1) s+=share[i]; ubS[m]=s; } ready=1; }
  if(!tab){ tab=(u64*)grab(8ull<<log2cap); mem=(Mem*)grab((u64)sizeof(Mem)<<log2cap); if(!tab||!mem) return 0; cap=1u<<log2cap; capMax=cap/20*17; cnt=0; }
  return 1;
}
void EXPORT(setWeights)(float a,float b,float e){ if(a!=wA||b!=wB||e!=wE){ wA=a;wB=b;wE=e; if(tab) clearTab(); } }
Act* EXPORT(results)(void){ return out; }
u32 EXPORT(used)(void){ return cnt; }

typedef struct { u8 d[3],h[3]; } St;

static int upper(const St*s){ /* maks. dalsze punkty /10 */
  u32 n=0,t=0; for(int c=0;c<3;c++){ u8 m=s->d[c]|s->h[c]; n+=POP(m); t+=ubS[m]; }
  u32 a=n/3*10, b=t/30; return a<b?a:b;
}
static float util(float p3,float p4,float ev){ return wA*p3+wB*p4+wE*ev; }

static Val solve(St s,int pts);
static Val after(St s,int pts,int gain){ Val v=solve(s,pts+gain); v.ev+=gain*10; v.u+=wE*gain*10; return v; }

/* wywołuje cb dla każdego układu na ręce */
#define EACH_SET(H,BODY) do{ \
  for(int n_=0;n_<6;n_++) for(int a_=0;a_<3;a_++) if((H)[a_]>>n_&1) for(int b_=0;b_<3;b_++) if((H)[b_]>>(n_+1)&1) \
    for(int c_=0;c_<3;c_++) if((H)[c_]>>(n_+2)&1){ int x0=a_*8+n_,x1=b_*8+n_+1,x2=c_*8+n_+2; \
      int g=(a_==b_&&b_==c_)?n_+5:n_+1; BODY } \
  u8 all_=(H)[0]&(H)[1]&(H)[2]; for(int n_=0;n_<8;n_++) if(all_>>n_&1){ int x0=n_,x1=8+n_,x2=16+n_,g=n_+2; BODY } }while(0)
#define RM(S,x) (S).h[(x)>>3]&=~(1<<((x)&7))

/* karty, z których nie da się już ułożyć niczego, nie wpływają na wynik – usuwamy je */
static void dropDead(St*s){
  u8 m[3],any,all,run=0; for(int c=0;c<3;c++) m[c]=s->d[c]|s->h[c];
  any=m[0]|m[1]|m[2]; all=m[0]&m[1]&m[2];
  u8 st=any&(any>>1)&(any>>2); run=st|st<<1|st<<2|all;
  for(int c=0;c<3;c++){ s->d[c]&=run; s->h[c]&=run; }
}
static Val solve(St s,int pts){
  dropDead(&s);
  int ub=upper(&s);
  if(pts>=40) pts=40; else if(pts+ub<30) pts=0; else if(pts>=30&&pts+ub<40) pts=30;
  if(ub==0){ Val v={0,pts>=30,pts>=40,0}; v.u=util(v.p3,v.p4,0); return v; }
  if(!(s.d[0]|s.d[1]|s.d[2])&&POP(s.h[0])+POP(s.h[1])+POP(s.h[2])<6){ /* pusta talia: najwyżej jeden układ */
    int g0=0; EACH_SET(s.h,{ if(g>g0) g0=g; }); int p=pts+g0; Val v={0,p>=30,p>=40,g0*10}; v.u=util(v.p3,v.p4,v.ev); return v; }
  /* sortowanie kolorów */
  u32 k[3]; for(int c=0;c<3;c++) k[c]=(u32)s.d[c]<<8|s.h[c];
  u32 t; if(k[0]<k[1]){t=k[0];k[0]=k[1];k[1]=t;} if(k[1]<k[2]){t=k[1];k[1]=k[2];k[2]=t;} if(k[0]<k[1]){t=k[0];k[0]=k[1];k[1]=t;}
  for(int c=0;c<3;c++){ s.d[c]=k[c]>>8; s.h[c]=k[c]&255; }
  u64 key=((u64)k[0]<<38)|((u64)k[1]<<22)|((u64)k[2]<<6)|(u32)pts; 
  u32 i=slotOf(key); while(tab[i]){ if(tab[i]==key){ Mem m=mem[i]; Val v={util(m.p3,m.p4,m.ev),m.p3,m.p4,m.ev}; return v; } i=(i+1)&(cap-1); }
  int nd=POP(s.d[0])+POP(s.d[1])+POP(s.d[2]), nh=POP(s.h[0])+POP(s.h[1])+POP(s.h[2]);
  Val r={0,0,0,0};
  if(nd&&nh<5){
    for(int c=0;c<3;c++) for(u32 m=s.d[c];m;m&=m-1){ u8 b=m&-m; St q=s; q.d[c]&=~b; q.h[c]|=b; Val v=solve(q,pts); r.u+=v.u;r.p3+=v.p3;r.p4+=v.p4;r.ev+=v.ev; }
    float f=1.0f/nd; r.u*=f;r.p3*=f;r.p4*=f;r.ev*=f;
  } else {
    r.p3=pts>=30; r.p4=pts>=40; r.u=util(r.p3,r.p4,0);
    EACH_SET(s.h,{ St q=s; RM(q,x0);RM(q,x1);RM(q,x2); Val v=after(q,pts,g); if(v.u>r.u) r=v; });
    if(nd) for(int c=0;c<3;c++) for(u32 m=s.h[c];m;m&=m-1){ St q=s; q.h[c]&=~(m&-m); Val v=solve(q,pts); if(v.u>r.u) r=v; }
  }
  r.u=util(r.p3,r.p4,r.ev);
  if(cnt>=capMax) clearTab();                          /* pełna pamięć: zaczynamy ją zapełniać od nowa */
  i=slotOf(key); while(tab[i]) i=(i+1)&(cap-1);
  tab[i]=key; mem[i].p3=r.p3; mem[i].p4=r.p4; mem[i].ev=r.ev; cnt++;
  return r;
}

/* Przy pełnej talii stanów jest zbyt wiele, więc z planowania wypadają karty talii o najmniejszym
 * znaczeniu (traktowane jak puste losy), aż zostanie co najwyżej `total` kart na ręce i w talii. */
u32 EXPORT(trim)(u32 deck,u32 hand,int total){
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
int EXPORT(analyze)(u32 deck,u32 hand,int pts,int drawable){
  if(cnt>capMax/10*4) clearTab();
  St s; int n=0;
  for(int c=0;c<3;c++){ s.d[c]=deck>>(8*c); s.h[c]=hand>>(8*c); }
  #define PUT(K,A,B,C,G,V) do{ Act*o=&out[n++]; Val v_=V; o->kind=K;o->c0=A;o->c1=B;o->c2=C;o->pts=G;o->u=v_.u;o->p3=v_.p3;o->p4=v_.p4;o->ev=v_.ev; }while(0)
  EACH_SET(s.h,{ St q=s; RM(q,x0);RM(q,x1);RM(q,x2); PUT(1,x0,x1,x2,g,after(q,pts,g)); });
  if(drawable) for(int c=0;c<3;c++) for(u32 m=s.h[c];m;m&=m-1){ int x=c*8+CTZ(m); St q=s; RM(q,x); PUT(0,x,255,255,0,solve(q,pts)); }
  return n;
}
