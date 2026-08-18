//! 命令里执行阻塞工作的辅助。
//!
//! `#[tauri::command(async)]` 加在**同步**函数上并不会把函数体丢到阻塞线程池 ——
//! 宏只是把它包进 `respond_async_serialized(async move { $path(args) })`（见
//! tauri-macros 的 `body_async`），函数体照旧在 tokio 的 **worker** 线程上内联跑完，
//! `sync_threadpool` 只是个 tracing 标签。worker 数量等于 CPU 核数，于是双核机器上
//! 两个几秒级的命令（取词最坏 5 秒、插件子进程、系统 OCR）就能把整条 IPC 通道堵住：
//! 前端的 initStore、各服务并行的 run_binary 全排在后面，并发退化成串行。

/// 在当前线程上执行阻塞工作，同时把 tokio worker 让出去。
///
/// tokio 收到通知后会把这个 worker 上排队的任务交给新补的 worker，闭包跑完再把
/// worker 收回来。相比 `spawn_blocking` 的好处是闭包仍在当前线程上执行，
/// 于是 `tauri::State<'_>` 这类带生命周期的参数不必改签名。
///
/// 不在 tokio runtime 里（被 Rust 侧普通线程直接调用）时它等价于直接调闭包，
/// 所以这些函数在命令之外复用也是安全的。
#[inline]
pub fn in_place<F, R>(f: F) -> R
where
    F: FnOnce() -> R,
{
    tokio::task::block_in_place(f)
}
