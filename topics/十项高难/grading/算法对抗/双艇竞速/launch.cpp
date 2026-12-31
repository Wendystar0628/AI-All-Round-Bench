// 评分用启动器：把一份静态程序关进只读目录，只放行计算和标准流所需的系统调用。
// 过滤规则改自 meow-ai-arena 的 C++ 沙箱（MIT）。
#include <linux/audit.h>
#include <linux/filter.h>
#include <linux/seccomp.h>
#include <sys/prctl.h>
#include <sys/syscall.h>
#include <unistd.h>
#include <cstddef>
#include <cerrno>
#include <vector>
#ifndef __x86_64__
#error Linux x86-64 required
#endif
static bool restrict_calls() {
    std::vector<struct sock_filter> f;
    // Load architecture and verify AUDIT_ARCH_X86_64
    f.push_back(BPF_STMT(BPF_LD | BPF_W | BPF_ABS, static_cast<__u32>(offsetof(struct seccomp_data, arch))));
    f.push_back(BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, AUDIT_ARCH_X86_64, 1, 0));
    f.push_back(BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_KILL_PROCESS));
    // Load syscall number
    f.push_back(BPF_STMT(BPF_LD | BPF_W | BPF_ABS, static_cast<__u32>(offsetof(struct seccomp_data, nr))));

    const int allowed[] = {
        __NR_read, __NR_write, __NR_writev, __NR_readv,
        __NR_brk, __NR_mmap, __NR_munmap, __NR_mremap, __NR_mprotect, __NR_madvise,
        __NR_fstat, __NR_lseek, __NR_close, __NR_ioctl,
        __NR_rt_sigaction, __NR_rt_sigprocmask, __NR_rt_sigreturn, __NR_sigaltstack,
        __NR_arch_prctl, __NR_set_tid_address, __NR_set_robust_list, __NR_rseq,
        __NR_futex, __NR_getrandom, __NR_prlimit64, __NR_uname,
        __NR_clock_gettime, __NR_clock_getres, __NR_gettimeofday, __NR_time, __NR_nanosleep, __NR_clock_nanosleep,
        __NR_getpid, __NR_gettid, __NR_getuid, __NR_geteuid, __NR_getgid, __NR_getegid,
        __NR_sched_yield, __NR_sched_getaffinity,
        __NR_exit, __NR_exit_group,
        __NR_execve  // needed for the immediate execve() after installing filter
    };
    for (int nr : allowed) {
        f.push_back(BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, static_cast<__u32>(nr), 0, 1));
        f.push_back(BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ALLOW));
    }
    // Return EPERM for benign readlink/access/openat probes from static glibc startup,
    // kill everything else (socket/connect/fork/clone/kill/ptrace/mount/etc.)
    const int eperm_nrs[] = {
        __NR_readlink, __NR_readlinkat, __NR_access, __NR_faccessat, __NR_stat, __NR_newfstatat, __NR_openat
    };
    for (int nr : eperm_nrs) {
        f.push_back(BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, static_cast<__u32>(nr), 0, 1));
        f.push_back(BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ERRNO | (EPERM & SECCOMP_RET_DATA)));
    }
    f.push_back(BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_KILL_PROCESS));
    struct sock_fprog prog{};
    prog.len = static_cast<unsigned short>(f.size());
    prog.filter = f.data();
    return prctl(PR_SET_SECCOMP, SECCOMP_MODE_FILTER, &prog) == 0;
}

int main(int argc, char **argv) {
    if (argc != 2 || chroot(argv[1]) != 0 || chdir("/") != 0 ||
        prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) != 0 || !restrict_calls()) {
        static const char error[] = "racing-runner: setup failed\n";
        write(2, error, sizeof(error) - 1);
        return 120;
    }
    char program[] = "/player";
    char *args[] = {program, nullptr};
    char *env[] = {nullptr};
    execve(program, args, env);
    static const char error[] = "racing-runner: exec failed\n";
    write(2, error, sizeof(error) - 1);
    return 127;
}
