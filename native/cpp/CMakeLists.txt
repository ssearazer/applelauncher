# A Minecraft launcher made with the AppleLauncher builder, in C++.
# Build: cmake -B build && cmake --build build --config Release   (Visual Studio 2022 or LLVM MinGW)
cmake_minimum_required(VERSION 3.16)
project(launcher LANGUAGES CXX)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
if(MSVC)
  add_compile_options(/utf-8)
  set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded")
endif()

include(FetchContent)
# the window: WebView2 through the webview library
FetchContent_Declare(webview GIT_REPOSITORY https://github.com/webview/webview GIT_TAG 0.12.0)
set(WEBVIEW_BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(WEBVIEW_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(WEBVIEW_BUILD_DOCS OFF CACHE BOOL "" FORCE)
set(WEBVIEW_BUILD_SHARED_LIBRARY OFF CACHE BOOL "" FORCE)
FetchContent_MakeAvailable(webview)
# reading and writing JSON
FetchContent_Declare(json URL https://github.com/nlohmann/json/releases/download/v3.12.0/json.tar.xz)
FetchContent_MakeAvailable(json)

# windows.h defines min/max macros that break std::min/std::max
add_compile_definitions(NOMINMAX)
add_executable(launcher WIN32 src/main.cpp)
target_link_libraries(launcher PRIVATE webview::core_static nlohmann_json::nlohmann_json winhttp bcrypt shell32)
if(MINGW)
  target_link_options(launcher PRIVATE -static -municode)
endif()
