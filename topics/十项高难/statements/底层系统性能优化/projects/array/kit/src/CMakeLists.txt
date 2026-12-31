cmake_minimum_required(VERSION 3.18)
project(array_task LANGUAGES C CXX ASM)

# All three libraries are built from the local source trees.
add_compile_options("-ffile-prefix-map=${CMAKE_CURRENT_SOURCE_DIR}=.")
set(FETCHCONTENT_FULLY_DISCONNECTED ON CACHE BOOL "")
set(BLOSC_LZ4_SOURCE_DIR "${CMAKE_CURRENT_SOURCE_DIR}/lz4-1.11.1" CACHE PATH "")
set(BLOSC_ZSTD_SOURCE_DIR "${CMAKE_CURRENT_SOURCE_DIR}/zstd-1.6.0" CACHE PATH "")
set(BUILD_STATIC ON CACHE BOOL "")
set(DEACTIVATE_ZLIB ON CACHE BOOL "")
foreach(flag BUILD_SHARED BUILD_TESTS BUILD_BENCHMARKS BUILD_EXAMPLES BUILD_PLUGINS
             BUILD_FUZZERS BLOSC_ENABLE_ZFP)
    set(${flag} OFF CACHE BOOL "")
endforeach()
add_subdirectory(c-blosc2-3.9.2 blosc2 EXCLUDE_FROM_ALL)

add_executable(array array.cpp)
target_compile_features(array PRIVATE cxx_std_17)
target_compile_options(array PRIVATE -Wall -Wextra)
target_include_directories(array PRIVATE "${SDK}" zstd-1.6.0/lib lz4-1.11.1/lib)
target_link_libraries(array PRIVATE "${SDK}/libarray_driver.a" blosc2_static pthread dl m)
