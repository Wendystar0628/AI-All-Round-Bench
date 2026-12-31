/* PID 1. The serial port stays here. The disk program uses two pipes. */
#include "rv.h"
#include "sha256.h"

static void poweroff(void) {
    SYS(142, 0xfee1dead, 672274793, 0x4321fedc);
    for (;;) {}
}

static void require(int ok, int code) {
    if (!ok) {
        char msg[] = "@ERROR 00\n";
        msg[7] += code/10;
        msg[8] += code%10;
        transfer(1, 1, msg, sizeof msg-1);
        poweroff();
    }
}

static void bind_if_present(const char *src, const char *dest) {
    if (!SYS(48, -100, dest, 0)) /* faccessat */
        require(!call(40, (long)src, (long)dest, 0, 4096, 0, 0), 5);
}

static int mount_guest(void) {
    char uts[6][65];
    u64 mask[16];
    require(!SYS(160, uts, 0, 0) && !__builtin_memcmp(uts[2], "7.0.0-14-generic", 17)
            && !__builtin_memcmp(uts[4], "riscv64", 8), 1);
    require(SYS(123, 0, sizeof mask, mask)>0 && (mask[0]==1 || mask[0]==15), 2);
    require(!SYS(40, "devtmpfs", "/dev", "devtmpfs") &&
            !SYS(40, "proc", "/proc", "proc") &&
            !SYS(40, "tmpfs", "/tmp", "tmpfs"), 3);
    require(!call(40, (long)"/dev/vda", (long)"/work", (long)"ext4", 1, 0, 0)
            && SYS(56, -100, "/work/run", 1)==-30, 4); /* EROFS */
    bind_if_present("/tmp", "/work/tmp");
    bind_if_present("/proc", "/work/proc");
    bind_if_present("/dev", "/work/dev");
    require(!SYS(49, "/tmp", 0, 0), 6); /* chdir */
    struct {unsigned in, out, control, local; unsigned char line, cc[19];} term;
    require(!SYS(29, 0, 0x5401, &term), 7);
    term.in=term.out=term.local=0;
    term.cc[5]=0;
    term.cc[6]=1;
    require(!SYS(29, 0, 0x5402, &term), 8);
    return mask[0]==1 ? 1 : 4;
}

static long launch(int cpus, int in[2], int out[2]) {
    require(!SYS(59, in, 0, 0) && !SYS(59, out, 0, 0), 9); /* pipe2 */
    long child=SYS(220, 17, 0, 0); /* clone(SIGCHLD) */
    require(child>=0, 10);
    if (child==0) {
        long null=SYS(56, -100, "/dev/null", 1);
        if (null<0 || SYS(24,in[0],0,0)!=0 || SYS(24,out[1],1,0)!=1 ||
            SYS(24,null,2,0)!=2) finish(125);
        for (int i=0; i<2; i++) {
            SYS(57, in[i], 0, 0);
            SYS(57, out[i], 0, 0);
        }
        SYS(57, null, 0, 0);
        const char *argv[]={"/work/run", cpus==1 ? "1" : "4", 0};
        const char *envp[]={"PATH=/work/bin:/usr/bin:/bin", "TMPDIR=/tmp", "LC_ALL=C", 0};
        SYS(221, argv[0], argv, envp);
        finish(126);
    }
    SYS(57, in[0], 0, 0);
    SYS(57, out[1], 0, 0);
    return child;
}

static int number(char *dest, int n) {
    if (n>=10) *dest++='0'+n/10;
    *dest='0'+n%10;
    return 1+(n>=10);
}

static int receive(char *cmd) {
    for (int i=0; i<41; i++) {
        require(transfer(0,0,cmd+i,1)==1, 11);
        if (cmd[i]=='\n') return i+1;
    }
    return 0;
}

void _start(void) {
    int cpus=mount_guest(), in[2], out[2], round=0;
    long child=launch(cpus,in,out);
    require(transfer(1,1,"@READY 1\n",9)==1, 12);
    for (;;) {
        char cmd[41], line[109], seq[2];
        int len=receive(cmd);
        if (len==6 && !__builtin_memcmp(cmd,"@STOP\n",6)) break;
        int digits=number(seq,++round);
        require(round<=32 && len==39+digits && !__builtin_memcmp(cmd,"@RUN ",5) &&
                cmd[5]==seq[0] && (digits==1 || cmd[6]==seq[1]) && cmd[5+digits]==' ', 13);
        unsigned char input[72];
        for (int i=0; i<32; i++) input[i]=cmd[6+digits+i];
        require(transfer(1,in[1],input,32)==1, 14);
        require(transfer(0,out[0],input+32,32)==1, 15);
        for (int i=0; i<8; i++) input[i+64]=(u64)cpus>>(8*i);
        for (int i=0; i<6; i++) line[i]="@STEP "[i];
        for (int i=0; i<digits+33; i++) line[i+6]=cmd[i+5];
        int pos=39+digits;
        line[pos++]=' '; line[pos++]='0'; line[pos++]=' ';
        digest(input,line+pos);
        line[pos+64]='\n';
        require(transfer(1,1,line,pos+65)==1, 16);
    }
    SYS(57,in[1],0,0);
    int status;
    char extra;
    require(round && transfer(0,out[0],&extra,1)==0, 17);
    require(SYS(260,child,&status,0)==child && status==0, 18);
    char done[10]="@DONE ";
    int n=6+number(done+6,round);
    done[n++]='\n';
    require(transfer(1,1,done,n)==1, 19);
    poweroff();
}
