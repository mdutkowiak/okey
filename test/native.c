#include "../engine/okey.c"
#include <stdio.h>
#include <string.h>
#include <time.h>
static u32 C(const char*s){u32 m=0;for(;*s;s+=2){int c=s[0]=='B'?0:s[0]=='R'?1:2;m|=1u<<(c*8+s[1]-'1');}return m;}
static int T_=24;static void nm(u32 x){printf("%c%d","BRY"[x>>3],(x&7)+1);}
static void run(const char*t,const char*hand,u32 deck,int pts,int drop){
 clock_t a=clock();int n=analyze(trim(deck,C(hand),T_),C(hand),pts,1);double s=(double)(clock()-a)/CLOCKS_PER_SEC;
 printf("%s drop%d deck%d %.2fs states %u \n",t,drop,POP(deck),s,cnt);
 for(int k=0;k<3&&k<n;k++){int b=k;for(int i=k;i<n;i++)if(out[i].u>out[b].u)b=i;Act q=out[b];out[b]=out[k];out[k]=q;
  printf("   %s ",q.kind?"play":"disc");nm(q.c0);if(q.kind){nm(q.c1);nm(q.c2);}printf(" EV %.1f P3 %.4f P4 %.4f\n",q.ev+pts*10,q.p3,q.p4);}}
int main(int c,char**v){setbuf(stdout,0);init(24);int m=c>1?atoi(v[1]):0;if(c>2)T_=atoi(v[2]);
 if(m==1)setWeights(100,1,1e-4);if(m==2)setWeights(1,100,1e-4);
 u32 A=0xFFFFFF;
#define T(t,h,g,p,d) clearTab();run(t,h,A&~C(h)&~C(g),p,d)
T("g3d","B8Y6B2B3B5","B1Y1Y2R5R6R7B6B7Y8Y3Y4Y5",22,0);
 T("g3c","Y4Y6B2Y3Y5","B1Y1Y2R5R6R7B6B7Y8",15,0);
 T("g3b","B6B7Y8Y3Y5","B1Y1Y2R5R6R7",9,0);
 T("g2b","B4B1R4Y3B5","B2Y1Y2R6R8Y7",6,0);
 T("g3","R5B7Y8R6R7","B1Y1Y2",0,2);
 T("g2","B4Y7R6R8B5","B2Y1Y2",0,2);
 T("start","B4Y1B2R8B5","",0,2);
 T("20","R5B7Y8R6R7","B1Y1Y2R1",0,0);
}
