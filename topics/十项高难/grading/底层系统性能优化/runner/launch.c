/* WSL2 x86-64. Never load answer-controlled code before dropping privileges.
 * The PID namespace init stays outside the measured cgroup. The worker waits
 * on a private socket until the host has put it into its fresh cgroup. */
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <grp.h>
#include <linux/filter.h>
#include <linux/seccomp.h>
#include <linux/audit.h>
#include <sched.h>
#include <signal.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mount.h>
#include <sys/prctl.h>
#include <sys/resource.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

static void die(const char *reason) {
    perror(reason);
    _exit(125);
}

#define CHECK(expr) do { if ((expr) < 0) die(#expr); } while (0)

static void directory(const char *p) {
    if (mkdir(p, 0755) && errno != EEXIST) die(p);
}

static void bind_path(const char *src, const char *dst, int writable, int device) {
    struct stat st;
    CHECK(stat(src, &st));
    if (S_ISDIR(st.st_mode)) {
        directory(dst);
    } else {
        int f = open(dst, O_CREAT | O_EXCL | O_WRONLY, 0644);
        CHECK(f);
        close(f);
    }
    /* A non-recursive bind excludes host submounts, including WSL drivers. */
    CHECK(mount(src, dst, NULL, MS_BIND, NULL));
    unsigned long flags = MS_BIND | MS_REMOUNT | MS_NOSUID;
    if (!device) flags |= MS_NODEV;
    if (!writable) flags |= MS_RDONLY;
    CHECK(mount(NULL, dst, NULL, flags, NULL));
}

static void isolate(const char *path, int build, char **mounts, int count) {
    CHECK(mount(NULL, "/", NULL, MS_REC | MS_PRIVATE, NULL));
    CHECK(mount("tmpfs", path, "tmpfs", MS_NOSUID | MS_NODEV, "size=1m,mode=0755"));
    CHECK(chdir(path));
    directory("usr");
    directory("dev");
    directory("proc");
    directory("input");
    directory("etc");
    directory("var");
    directory(".old");
    CHECK(symlink("usr/bin", "bin"));
    CHECK(symlink("usr/sbin", "sbin"));
    CHECK(symlink("usr/lib", "lib"));
    CHECK(symlink("usr/lib64", "lib64"));
    CHECK(symlink("/proc/self/fd", "dev/fd"));
    CHECK(symlink("/proc/self/fd/0", "dev/stdin"));
    CHECK(symlink("/proc/self/fd/1", "dev/stdout"));
    CHECK(symlink("/proc/self/fd/2", "dev/stderr"));
    CHECK(symlink("/tmp", "var/tmp"));
    CHECK(symlink("/tmp", "dev/shm"));
    const char *dev[] = {"dev/null", "dev/zero", "dev/urandom", "dev/random", NULL};
    for (int i = 0; dev[i]; i++) {
        char src[32];
        snprintf(src, sizeof(src), "/%s", dev[i]);
        bind_path(src, dev[i], 1, 1);
    }
    bind_path("/usr/lib", "usr/lib", 0, 0);
    bind_path("/usr/lib64", "usr/lib64", 0, 0);
    if (build) {
        directory("etc/ssl");
        directory("etc/ssl/certs");
        bind_path("/usr/bin", "usr/bin", 0, 0);
        bind_path("/usr/sbin", "usr/sbin", 0, 0);
        bind_path("/usr/include", "usr/include", 0, 0);
        bind_path("/usr/share", "usr/share", 0, 0);
        bind_path("/usr/libexec", "usr/libexec", 0, 0);
    } else {
        directory("tmp");
    }
    for (int i = 0; i < count; i++, mounts += 3)
        bind_path(mounts[2], mounts[1], mounts[0][0] == 'w', 0);
    CHECK(mount("proc", "proc", "proc", MS_NOSUID | MS_NODEV | MS_NOEXEC | MS_RDONLY,
                "subset=pid"));
    CHECK(syscall(SYS_pivot_root, ".", ".old"));
    CHECK(chdir("/"));
    CHECK(umount2("/.old", MNT_DETACH));
    CHECK(rmdir("/.old"));
    CHECK(mount(NULL, "/", NULL, MS_REMOUNT | MS_RDONLY | MS_NODEV | MS_NOSUID, NULL));
    CHECK(chdir(build ? "/answer" : "/out"));
}

/* Deny new namespaces, access to kernel interfaces outside the task, and
 * non-local sockets. clone3 returns ENOSYS so glibc can use clone for threads. */
#define LOAD(field) BPF_STMT(BPF_LD | BPF_W | BPF_ABS, offsetof(struct seccomp_data, field))
#define RETURN(code) BPF_STMT(BPF_RET | BPF_K, (code))
#define DENY(name) BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, SYS_##name, 0, 1), RETURN(SECCOMP_RET_ERRNO | EPERM)
static void restrict_worker(void) {
    struct sock_filter code[] = {
        LOAD(arch),
        BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, AUDIT_ARCH_X86_64, 1, 0),
        RETURN(SECCOMP_RET_KILL_PROCESS),
        LOAD(nr),
        BPF_JUMP(BPF_JMP | BPF_JGE | BPF_K, 0x40000000u, 0, 1),
        RETURN(SECCOMP_RET_KILL_PROCESS),
        DENY(unshare), DENY(setns), DENY(mount), DENY(umount2), DENY(pivot_root),
        DENY(open_by_handle_at), DENY(ptrace), DENY(process_vm_readv), DENY(process_vm_writev),
        DENY(bpf), DENY(perf_event_open), DENY(io_uring_setup),
        DENY(add_key), DENY(request_key), DENY(keyctl),
        BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, SYS_clone3, 0, 1),
        RETURN(SECCOMP_RET_ERRNO | ENOSYS),
        BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, SYS_clone, 0, 3),
        LOAD(args[0]),
        BPF_JUMP(BPF_JMP | BPF_JSET | BPF_K, CLONE_NEWUSER | CLONE_NEWPID |
                 CLONE_NEWNET | CLONE_NEWNS | CLONE_NEWIPC | CLONE_NEWUTS | CLONE_NEWCGROUP, 0, 1),
        RETURN(SECCOMP_RET_ERRNO | EPERM),
        LOAD(nr),
        BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, SYS_socket, 0, 3),
        LOAD(args[0]),
        BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, AF_UNIX, 1, 0),
        RETURN(SECCOMP_RET_ERRNO | EAFNOSUPPORT),
        RETURN(SECCOMP_RET_ALLOW),
    };
    struct sock_fprog prog = {sizeof(code) / sizeof(*code), code};
    CHECK(setrlimit(RLIMIT_CORE, &(struct rlimit){0, 0}));
    CHECK(setgroups(0, NULL));
    CHECK(setresgid(65534, 65534, 65534));
    CHECK(setresuid(65534, 65534, 65534));
    CHECK(prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0));
    CHECK(prctl(PR_SET_SECCOMP, SECCOMP_MODE_FILTER, &prog));
}

static void guard_parent(void) {
    CHECK(prctl(PR_SET_PDEATHSIG, SIGKILL));
}

int main(int argc, char **argv) {
    if (argc < 7 || getuid() != 0) return 125;
    int ctl = atoi(argv[1]), build = atoi(argv[3]), count = atoi(argv[4]);
    int arg = 5 + 3 * count;
    if (arg >= argc) return 125;
    guard_parent();
    CHECK(setsid());
    CHECK(unshare(CLONE_NEWNS | CLONE_NEWPID | CLONE_NEWNET | CLONE_NEWIPC |
                  CLONE_NEWUTS | CLONE_NEWCGROUP));
    CHECK(sethostname("judge", 5));
    pid_t init = fork();
    CHECK(init);
    if (init) {
        close(ctl);
        close(0); close(1); close(2);
        int status;
        CHECK(waitpid(init, &status, 0));
        return WIFEXITED(status) ? WEXITSTATUS(status) : 125;
    }
    guard_parent();
    umask(022);
    isolate(argv[2], build, argv + 5, count);
    for (int i = 1; i < arg; i++) memset(argv[i], 0, strlen(argv[i]));
    pid_t worker = fork();
    CHECK(worker);
    if (!worker) {
        restrict_worker();
        if (!build) CHECK(setenv("LD_LIBRARY_PATH", "/out/lib", 1));
        char go;
        if (send(ctl, "ready", 5, MSG_NOSIGNAL) != 5 ||
            recv(ctl, &go, 1, 0) != 1 || go != 'g') _exit(125);
        close(ctl);
        execv(argv[arg], argv + arg);
        perror("execv");
        _exit(126);
    }
    /* Reap even detached descendants before stopping the external clock. */
    close(0); close(1); close(2);
    int status, rc = 125;
    pid_t pid;
    while ((pid = wait(&status)) > 0) {
        if (pid == worker) rc = WIFEXITED(status) ? WEXITSTATUS(status) : -WTERMSIG(status);
    }
    if (errno != ECHILD) return 125;
    struct timespec ts;
    CHECK(clock_gettime(CLOCK_MONOTONIC_RAW, &ts));
    char record[96];
    int n = snprintf(record, sizeof(record), "%d %lld", rc,
                     1000000000LL * ts.tv_sec + ts.tv_nsec);
    return send(ctl, record, n, MSG_NOSIGNAL) == n ? 0 : 125;
}
