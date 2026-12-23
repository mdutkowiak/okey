#pragma once
/* Mała sieć oceniająca układy z początku partii (do okey.c).
 * Wejście: stan PO ruchu (ręka < 5 kart), bez martwych kart. Wyjście: P300, P400, średnie dalsze punkty. */
#define NF 397
#define H1 256
#define H2 32
typedef struct { float w1[NF][H1],b1[H1],w2[H2][H1],b2[H2],w3[3][H2],b3[3]; } Net;

static void sortColors(St*s){
  u32 k[3],t; for(int c=0;c<3;c++) k[c]=(u32)s->d[c]<<8|s->h[c];
  if(k[0]<k[1]){t=k[0];k[0]=k[1];k[1]=t;} if(k[1]<k[2]){t=k[1];k[1]=k[2];k[2]=t;} if(k[0]<k[1]){t=k[0];k[0]=k[1];k[1]=t;}
  for(int c=0;c<3;c++){ s->d[c]=k[c]>>8; s->h[c]=k[c]&255; }
}
/* najlepszy możliwy zestaw układów jednokolorowych z maski (punkty/10) */
static u8 packT[256]; static int packReady;
static void packInit(void){ for(int m=0;m<256;m++){ int b=0; for(int i=0;i<6;i++) if((m>>i&7)==7){ int v=i+5+packT[m&~(7<<i)]; if(v>b)b=v; } packT[m]=b; } packReady=1; }
static int clampi(int x,int a,int b){ return x<a?a:x>b?b:x; }
static int count(const St*s){ return POP(s->d[0]|s->h[0])+POP(s->d[1]|s->h[1])+POP(s->d[2]|s->h[2]); }
/* numery aktywnych wejść; s posortowany, pts znormalizowane */
static int feats(const St*s,int pts,short*f){
  int k=0,nd=0,nh=0; u8 m[3],any,all,hany=s->h[0]|s->h[1]|s->h[2];
  for(int c=0;c<3;c++){ m[c]=s->d[c]|s->h[c]; nd+=POP(s->d[c]); nh+=POP(s->h[c]);
    for(int i=0;i<8;i++){ if(s->d[c]>>i&1) f[k++]=c*8+i; else if(s->h[c]>>i&1) f[k++]=24+c*8+i; }
    for(int i=0;i<6;i++) if((m[c]>>i&7)==7) f[k++]=48+(c*6+i)*4+POP(s->h[c]>>i&7); }
  any=m[0]|m[1]|m[2]; all=m[0]&m[1]&m[2];
  for(int i=0;i<6;i++) if((any>>i&7)==7) f[k++]=120+i*4+POP(hany>>i&7);
  for(int i=0;i<8;i++) if(all>>i&1) f[k++]=144+i*4+(s->h[0]>>i&1)+(s->h[1]>>i&1)+(s->h[2]>>i&1);
  if(!packReady) packInit();
  int ub=upper(s)+pts,pk=packT[m[0]]+packT[m[1]]+packT[m[2]]+pts; /* ile punktów jest jeszcze w zasięgu względem progów */
  f[k++]=269+clampi(ub-30,0,31); f[k++]=301+clampi(ub-39,0,31); f[k++]=333+clampi(pk-14,0,31); f[k++]=365+clampi(pk-24,0,31);
  f[k++]=176+pts; f[k++]=217+(nd>46?46:nd); f[k++]=264+(nh>4?4:nh);
  return k;
}
static float expo(float x){ /* e^x, dokładność ~1e-6 */
  if(x<-30)x=-30; if(x>30)x=30; float y=x*1.44269504f; int i=(int)(y+(y<0?-0.5f:0.5f)); float r=(y-i)*0.69314718f;
  float p=1+r*(1+r*(0.5f+r*(0.16666667f+r*(0.04166667f+r*(0.00833333f+r*0.00138889f)))));
  union{u32 u;float f;} v; v.u=(u32)(i+127)<<23; return p*v.f; }
static float sigm(float x){ return 1.f/(1.f+expo(-x)); }
static void forward(const Net*n,const short*f,int k,float*a,float*b,float*o){
  for(int j=0;j<H1;j++) a[j]=n->b1[j];
  for(int i=0;i<k;i++){ const float*w=n->w1[f[i]]; for(int j=0;j<H1;j++) a[j]+=w[j]; }
  for(int j=0;j<H1;j++) a[j]=a[j]>0?a[j]:0;
  for(int i=0;i<H2;i++){ float s=n->b2[i]; const float*w=n->w2[i];
    float q[8]={0}; for(int j=0;j<H1;j+=8) for(int l=0;l<8;l++) q[l]+=w[j+l]*a[j+l];
    for(int l=0;l<8;l++) s+=q[l]; b[i]=s>0?s:0; }
  for(int i=0;i<3;i++){ float s=n->b3[i]; for(int j=0;j<H2;j++) s+=n->w3[i][j]*b[j]; o[i]=s; }
}
static const Net*net;
#define EXACT_N 9      /* tyle kart i mniej: liczymy dokładnie */
/* wartość stanu po ruchu: dokładna dla małych, z sieci dla dużych */
static Val value(St s,int pts){
  dropDead(&s); int ub=upper(&s);
  if(pts>=40) pts=40; else if(pts+ub<30) pts=0; else if(pts>=30&&pts+ub<40) pts=30;
  if(ub==0||count(&s)<=EXACT_N) return solve(s,pts);
  sortColors(&s);
  short f[80]; float a[H1],b[H2],o[3]; int k=feats(&s,pts,f); forward(net,f,k,a,b,o);
  Val v; v.p3=pts>=30?1:pts+ub<30?0:sigm(o[0]); v.p4=pts>=40?1:pts+ub<40?0:sigm(o[1]); v.ev=o[2]*100; if(v.ev<0)v.ev=0;
  v.u=util(v.p3,v.p4,v.ev); return v;
}
/* najlepszy ruch z ręki 5 kart (talia niepusta albo pusta) */
static Val bestMove(St s,int pts){
  Val r; int nd=s.d[0]|s.d[1]|s.d[2]; if(!nd) return solve(s,pts);
  r.u=-1e9f;
  EACH_SET(s.h,{ St q=s; RM(q,x0);RM(q,x1);RM(q,x2); Val v=value(q,pts+g); v.ev+=g*10; v.u+=wE*g*10; if(v.u>r.u) r=v; });
  for(int c=0;c<3;c++) for(u32 m=s.h[c];m;m&=m-1){ St q=s; q.h[c]&=~(m&-m); Val v=value(q,pts); if(v.u>r.u) r=v; }
  return r;
}

/* suma po wszystkich możliwych uzupełnieniach ręki do 5 kart (każdy zestaw raz: karty w rosnącej kolejności) */
static int fillAll(St s,int pts,int need,int from,Val*r){
  if(!need){ Val v=bestMove(s,pts); r->p3+=v.p3; r->p4+=v.p4; r->ev+=v.ev; return 1; }
  int k=0; for(int x=from;x<24;x++) if(s.d[x>>3]>>(x&7)&1){ St q=s; q.d[x>>3]&=~(1<<(x&7)); q.h[x>>3]|=1<<(x&7); k+=fillAll(q,pts,need-1,x+1,r); }
  return k;
}
/* wartość stanu po ruchu z pełnym dobraniem w przód – dokładniejsza niż samo value() */
static Val look(St s,int pts){
  dropDead(&s); int h=POP(s.h[0])+POP(s.h[1])+POP(s.h[2]),nd=POP(s.d[0])+POP(s.d[1])+POP(s.d[2]);
  if(nd<5-h||h>4||h<2||!upper(&s)) return value(s,pts);
  Val r={0,0,0,0}; int k=fillAll(s,pts,5-h,0,&r);
  r.p3/=k; r.p4/=k; r.ev/=k; r.u=util(r.p3,r.p4,r.ev); return r;
}
