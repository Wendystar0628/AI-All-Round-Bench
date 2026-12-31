# 数组自测

在 `projects/array/` 下运行。检查使用上一次构建的产物，改源码后先执行 `./kit/build`。

```bash
./kit/check --list
./kit/check --baseline               # 跑原版，刷新 quick 的缓存
./kit/check                          # 默认 quick，已有匹配记录时显示比值
./kit/check planes stations --compare  # 只补测缺少的原版，再测当前构建
./kit/check revisit --compare --json   # 逐批看提交和紧接着的复读
./kit/check all --seed 7 --json
cp kit/public/demo.json my.json
./kit/check --case my.json --compare
```

`quick` 包含题面示例 `demo`、特殊位模式 `bits`、交叠修改 `patches`。`all` 再加切片 `planes`、序列和散点 `stations`、更新与复读 `revisit`。可组合多个名字和多个 `--case`。每个样例独立使用同一初始种子，默认 1。数据、预算或请求变化后，旧的原版记录不会用于新负载。缓存位于构建目录下的 `public-array/`。

**使用 `--compare` 时，即使原版因自定义容量过紧等原因失败，工具也会按相同预算继续检查当前程序。** 此时显示 `WARN`，JSON 记录 `baseline_error`，本例不报告比值。此模式下 `PASS`、`FAIL`、JSON 的 `ok` 和退出码取决于当前程序的检查结果。单用 `--baseline` 时只检查原版，原版失败返回非零。

[revisit.json](revisit.json) 使用 1 MiB 的 U16 数组。第一批写完立即在同一进程复读，第二、三批在新进程复读。还会查询远处数据、返回原区域，再由工具新开进程整读。可用它检查交叠写和重开前后的结果，并观察提交耗时变短后，复读是否变慢。它只覆盖三批修改，不执行[正式更新场](../../task.md#核验与计量)的 16 批工作或中间版本抽查。

## 自定义 JSON

复制任一公开样例到可写目录修改。按[题面](../../task.md#资源与场次)填写 `stage`（C/R/L/U/M）、`type`、`shape`。可选 `saved_bytes` 默认取 P，正式测试按例给定容量，上限可能更小。L 场的 `memory_mib` 默认 48，也可取 192。M 场为 512。

- `source` 与补丁的 `data` 使用同样的写法。`{"file":"input.bin"}` 读取相对 JSON 文件的路径，`{"hex":"00 ff"}` 直接给出字节，两者都须恰好足量。`{"pattern":"00 ff"}` 循环填充，`"random"` 生成随机字节，`"field"` 生成 F32 或 U16 合成信号。
- `sessions` 最多五个子数组，每个对应一个新进程，内含按顺序执行的请求。工具在末尾另开进程整读核对。省略 `sessions` 可只测编码和这次整读。
- `{"op":"read"}` 整读。指定 `lo` 和 `hi` 可读区域，也可用 `extent` 指定各轴长度，由工具随机选取起点。`gather` 用 `indices` 指定序号，或用 `count` 生成随机序号。`commit` 的 `patches` 逐项给出区域与 `data`。
- 请求可加 `"repeat":8` 连续执行 8 次，每次重新生成随机部分。用 `"tail":true` 标记要单独测尾延迟的一组同类等量请求。
- 可在紧跟提交的连续 `read` 或 `gather` 上加 `"recheck":true` 标记专用复读，允许跨进程。启用时每一批都须至少有一次专用复读，提交和专用复读均不能兼作 `"tail":true`。这些标记只供自测统计，受测函数仍按普通读取接口接收请求。

## 读数

每次重开核对类型和形状，每次读取逐字节核对。任一样例失败返回非零。每例显示最大归档字节数及其与原始体积之比、峰值内存字节数、编码毫秒数。读写计时含打开、关闭等进程开销的分摊。

| 读数 | 含义 |
|---|---|
| `gather_total_ms`、`region_total_ms`、`full_total_ms` | 普通散点、区域、整读各自的耗时总和。排除专用复读和尾延迟请求。 |
| `update_total_ms` | 全部提交与对应专用复读的耗时总和。未标专用复读时不显示。 |
| `tail_ms` | 本例所有进程中标记为尾延迟的请求，取最慢三次的几何平均。并列逐次计入，只有一两次时全部取用，没有则不显示。 |
| `gather_ms`、`region_ms`、`full_ms`、`commit_ms` | 普通读取各类以及提交本身的平均用时，供诊断。正式评卷按题面比较总耗时和尾延迟。 |

`--json` 另含各版本长度和每次请求的纳秒数。可在 `update_batches` 逐批查看提交用时 `commit_ms`、专用复读次数 `recheck_count`、复读用时 `recheck_ms` 及二者合计 `update_ms`。`commit_session` 和 `last_recheck_session` 从 0 起，分别指提交及最后一次专用复读所在的读写进程。

自测比值为当前值除以原版值，越小越好。峰值来源标为 `memory.peak` 或 `ru_maxrss`，后者表示无法创建 cgroup 时的进程 RSS 估计。公开自测逐例报告实测值，供本机比较，不估算正式分数。

[正式评卷](../../task.md#核验与计量)对 R0～R3、L0～L2、M0、M1 各测三对，逐项分别取原版和答卷三次成本的中位数。其余计分案例各测一对，直接用双方本次成本。时间项的加速倍率为当场原版成本除以答卷成本，越高越好。U 双方每次都另查两个中间版本。边界检查只跑答卷一次。公开自测缓存不进入正式判分。
