# Source from answer/build.sh after setting KIT_DIR and BUILD_DIR.
qemu_usr=${KIT_DIR:?}/deps/usr
qemu_lib=$qemu_usr/lib/x86_64-linux-gnu
export PATH="$KIT_DIR/bin:$qemu_usr/bin:/usr/sbin:/usr/bin:/bin"
export LD_LIBRARY_PATH="$qemu_lib"
export PKG_CONFIG_PATH="$qemu_lib/pkgconfig:$qemu_usr/share/pkgconfig"
export LIBRARY_PATH="$qemu_lib" CPATH="$qemu_usr/include"
export PIP_NO_INDEX=1 PIP_DISABLE_PIP_VERSION_CHECK=1 PIP_NO_CACHE_DIR=1
export PYTHONNOUSERSITE=1 PYTHONPYCACHEPREFIX="${BUILD_DIR:?}/pycache"
