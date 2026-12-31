/* Public self-check launcher. A small process forks the target so wait4()
 * will not charge the verifier's resident data to the target when cgroup v2
 * is unavailable. The private runner manages its own process tree. */
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <sched.h>
#include <stdio.h>
#include <sys/resource.h>
#include <sys/wait.h>
#include <unistd.h>

int main(int argc, char **argv) {
    if (argc != 3) return 1;
    cpu_set_t allowed, selected;
    if (sched_getaffinity(0, sizeof(allowed), &allowed)) return 2;
    CPU_ZERO(&selected);
    int count = 0;
    for (int i = 0; i < CPU_SETSIZE && count < 8; ++i) {
        if (CPU_ISSET(i, &allowed)) {
            CPU_SET(i, &selected);
            ++count;
        }
    }
    if (sched_setaffinity(0, sizeof(selected), &selected)) return 3;
    pid_t pid = fork();
    if (pid < 0) return 4;
    if (!pid) {
        if (argv[2][0]) {
            int fd = open(argv[2], O_WRONLY | O_CLOEXEC);
            if (fd < 0 || write(fd, "0", 1) != 1) return 5;
            close(fd);
        }
        if (dup2(STDERR_FILENO, STDOUT_FILENO) < 0) return 6;
        execl(argv[1], argv[1], (char *)NULL);
        perror("exec");
        return 127;
    }
    close(STDIN_FILENO);
    struct rusage usage;
    int status;
    while (wait4(pid, &status, 0, &usage) == -1) {
        if (errno != EINTR) return 7;
    }
    printf("%d %ld\n", status, usage.ru_maxrss * 1024L);
    return 0;
}
