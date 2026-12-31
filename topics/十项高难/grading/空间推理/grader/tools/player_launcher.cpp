// Portable Windows launcher. No installer, shell, registry or cwd changes.
// Build for both names, linking only the OS and the static MinGW runtime.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <cstdio>
#include <string>
#include <vector>

static std::wstring quote(const std::wstring& arg) {
    std::wstring out(1, L'"');
    size_t n = 0;
    for (wchar_t c : arg) {
        if (c == L'\\') { ++n; continue; }
        out.append(c == L'"' ? 2*n+1 : n,L'\\');
        out.push_back(c);
        n=0;
    }
    out.append(2*n,L'\\');
    out.push_back(L'"');
    return out;
}

int wmain(int argc, wchar_t** argv) {
    std::vector<wchar_t> path(32768);
    auto count = GetModuleFileNameW(nullptr, path.data(), DWORD(path.size()));
    if (!count || count>=path.size()) return 125;
    std::wstring full(path.data(),count);
    auto sep=full.find_last_of(L"\\/");
    auto dir=full.substr(0,sep+1), file=full.substr(sep+1);
#ifdef VIEW_SUBMISSION
    dir+=L"..\\..\\paper\\viewer\\";
#endif
    auto python=dir+L"runtime\\python.exe";
#ifdef SPATIAL_GRADER
    auto script=dir+L"judge.py";
#else
    auto script=dir+(_wcsicmp(file.c_str(),L"check.exe")==0? L"check.py" : L"view.py");
#endif
    auto cmd=quote(python)+L" -I -B -X utf8 -u "+quote(script);
    for (int i=1;i<argc;++i) {
        cmd+=L" ";cmd+=quote(argv[i]);
    }
    STARTUPINFOW start{};
    start.cb=sizeof start;
    PROCESS_INFORMATION child{};
    if (!CreateProcessW(python.c_str(), cmd.data(), nullptr, nullptr, TRUE,
                        0, nullptr, nullptr, &start, &child)) {
        fwprintf(stderr,L"Cannot start the bundled runtime (Windows %lu).\n",GetLastError());
        return 126;
    }
    CloseHandle(child.hThread);
    WaitForSingleObject(child.hProcess,INFINITE);
    DWORD rc=125;
    GetExitCodeProcess(child.hProcess,&rc);
    CloseHandle(child.hProcess);
    return int(rc);
}
