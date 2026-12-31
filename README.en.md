<p align="center"><img src="assets/自述配图/hero-en.png" width="100%" alt="AI All-Round Bench. AI Decathlon covers 13 tasks in 10 categories, with 60–100 minutes per task. AI Aesthetics has an untimed music video and nine other briefs of 60–150 minutes each. AI Decathlon Hard has released ten timed tasks and a replication guide. AI Long-Horizon Engineering and AI Model Archaeology are in preparation."></p>

<h1 align="center">AI All-Round Bench</h1>

<p align="center">A benchmark suite for AI coding agents. Each model completes the same task on its own under uniform conditions and is judged on what it delivers.</p>

<p align="center"><b><a href="https://octathlon.wendystars.com/en/">Results website</a></b>　|　<b><a href="https://space.bilibili.com/241360459/lists/9500819?type=season">Test videos</a></b>　|　<b><a href="测试说明.md">Replication guide (Chinese)</a></b></p>

<p align="center"><a href="README.md">简体中文</a> | English</p>

<p align="center">The task statements and grading guides in this repository are in Chinese.</p>

---

## Contents

- [Introduction](#introduction)
- [AI Decathlon](#ai-decathlon)
- [AI Aesthetics](#ai-aesthetics)
- [AI Decathlon Hard](#ai-decathlon-hard)
- [AI Long-Horizon Engineering (In Preparation)](#ai-long-horizon-engineering-in-preparation)
- [AI Model Archaeology (In Preparation)](#ai-model-archaeology-in-preparation)
- [How Tests Run](#how-tests-run)
  - [Ground Rules](#ground-rules)
  - [Timing and Submission](#timing-and-submission)
  - [Fairness and Isolation](#fairness-and-isolation)
  - [Grading and Publication](#grading-and-publication)
- [Replication](#replication)
- [Repository Layout](#repository-layout)
- [License](#license)

## Introduction

We test **a model together with the coding agent it uses**, such as Claude Code or Codex. Each task starts in a new session with its own workspace. No one answers questions during the run, and the files saved in the workspace at collection time are the submission.

| Topic | Scope | Evaluation | Status |
|---|---|---|---|
| [AI Decathlon](#ai-decathlon) | 13 tasks in 10 categories, 60–100 minutes each | Each task scored 0–100, combined into a weighted total | [Online](https://octathlon.wendystars.com/decathlon/en/) |
| [AI Aesthetics](#ai-aesthetics) | 10 creative directions: an untimed music video and nine tasks of 60–150 minutes | Works shown side by side, with AI judges' reviews and audience voting | [Online](https://octathlon.wendystars.com/aesthetics/en/) |
| [AI Decathlon Hard](#ai-decathlon-hard) | 10 timed tasks of higher difficulty | Scored entirely by programs, averaged over the ten tasks | [Tasks and replication](topics/十项高难/README.md) |
| [AI Long-Horizon Engineering](#ai-long-horizon-engineering-in-preparation) | Real, complex tasks with long time limits, a wide range of tools and internet access | To be decided | In preparation |
| [AI Model Archaeology](#ai-model-archaeology-in-preparation) | Flagship models from each period, tested again | Separate tasks per period, with scores compared only within a period | In preparation |

## AI Decathlon

<p align="center"><img src="assets/自述配图/decathlon-en.png" width="100%" alt="AI Decathlon: 7 standard-judged tasks (Math Reasoning, Performance Optimization, Algorithm Battle, Spatial Reasoning, Geometric Modeling) and 6 open design tasks (Complex Interactive Apps, Game Design & Development, Physics Simulation, Visual Design & Rendering, System Architecture), 60–100 minutes each"></p>

| Task | Category | Time | Description |
|---|---|:---:|---|
| [Formal Proofs](topics/十项全能/题面/数学推理/形式化证明题.md) | Math Reasoning | 60&nbsp;min | Prove 8 theorems in Lean 4 and Mathlib with proofs that compile |
| [Original Math Olympiad Problems](topics/十项全能/题面/数学推理/数学竞赛原创试题.md) | Math Reasoning | 60&nbsp;min | Write full solutions to 24 original competition problems without computing tools |
| [Ray Tracing Render Acceleration](topics/十项全能/题面/性能优化/性能工程/光线追踪渲染加速.md) | Performance Optimization | 60&nbsp;min | Render a Jiangnan garden with CUDA as fast as possible within an image tolerance |
| [Digital Circuit Simulator Acceleration](topics/十项全能/题面/性能优化/性能工程/数字电路仿真器加速.md) | Performance Optimization | 60&nbsp;min | Simulate large synchronous circuits on the CPU as fast as possible with bit-exact output |
| [Siege & Conquest](topics/十项全能/题面/算法对抗/攻城略地.md) | Algorithm Battle | 60&nbsp;min | Write a C++ program that moves troops to capture nodes in two-player matches |
| [Luban Lock Disassembly](topics/十项全能/题面/空间推理/鲁班锁拆解.md) | Spatial Reasoning | 60&nbsp;min | Work out by hand how to take 8 Luban locks fully apart in as few moves as possible |
| [Mechanical Structure Reconstruction](topics/十项全能/题面/几何建模/机械结构重建.md) | Geometric Modeling | 60&nbsp;min | Read 25 sets of engineering drawings and describe each 3D shape by hand as a JSON model |
| [AE-Style Motion Design Editor](topics/十项全能/题面/复杂交互应用/AE风味动效设计编辑器.md) | Complex Interactive Apps | 60&nbsp;min | Build a web-based motion design editor and use it to make a 15-second 「锻字」 (forging a character) demo |
| [Dynamic-Routing Tower Defense](topics/十项全能/题面/游戏设计与开发/动态路由塔防.md) | Game Design & Development | 90&nbsp;min | Build a 3D tower defense game set in cyberspace, where control of nodes reroutes the invaders |
| [Jelly Impact and Wave Tank](topics/十项全能/题面/物理模拟/果冻冲击与造浪水槽.md) | Physics Simulation | 60&nbsp;min | Simulate heavy balls striking jelly, and balls of different densities in a wave tank |
| [Sunshower Fishing Harbor in 3D](topics/十项全能/题面/视觉设计与渲染/太阳雨渔港3D渲染.md) | Visual Design & Rendering | 100&nbsp;min | Create a cel-shaded Three.js diorama of a small fishing harbor in a sunshower |
| [Interstellar Battle Fleet](topics/十项全能/题面/视觉设计与渲染/星际战舰编队.md) | Visual Design & Rendering | 90&nbsp;min | Render a fleet of dozens of voxel warships in real time, with the camera flying into the flagship |
| [Nested Operating Systems](topics/十项全能/题面/系统架构与实现/操作系统嵌套.md) | System Architecture & Implementation | 90&nbsp;min | Build a graphical desktop OS that can launch further systems inside itself |

The **main leaderboard** uses results within the time limits above. On the **Unlimited time** leaderboard, models continue from copies of their timed submissions under the same grading guides, with a combined cap of 300 minutes per task. See the [continuation rules (Chinese)](测试说明.md#十项全能的不限时如何续做).

| Content | Link |
|---|---|
| Overall ranking, score matrix and adjustable weights | [Leaderboard](https://octathlon.wendystars.com/decathlon/en/leaderboard/) |
| Scores, time and gains after extended runs | [Unlimited time](https://octathlon.wendystars.com/decathlon/en/unlimited/) |
| Scores by category | [Categories](https://octathlon.wendystars.com/decathlon/en/categories/) |
| Total, category and task scores per model, with comparison and data downloads | [Models](https://octathlon.wendystars.com/decathlon/en/models/) |
| Statement summary, skills tested, model scores and grading points per task | [Tasks](https://octathlon.wendystars.com/decathlon/en/tasks/) |
| Format and scoring | [About](https://octathlon.wendystars.com/decathlon/en/about/) |
| Zero scores and their causes | [Zero scores](https://octathlon.wendystars.com/decathlon/en/zeros/) |
| Common questions | [FAQ](https://octathlon.wendystars.com/decathlon/en/faq/) |
| Original statements, scoring formulas and test arrangements | [Topic README](topics/十项全能/README.en.md) |

## AI Aesthetics

<p align="center"><img src="assets/自述配图/aesthetics-en.png" width="100%" alt="AI Aesthetics: a showcase of AI design in ten creative directions, in showcase order MV Design, Toon Rendering, Whitebox Rendering, Creative Web Design, Large-Scale Scene Modeling, SVG Animation, Voxel Modeling, Hard-Surface Modeling, Game UI Design, Type & Logo Design; the MV Design task has no time limit, every other task has a minimum and a maximum time between 60 and 150 minutes"></p>

Each of the ten creative directions has one task, and all models work from the same brief. Works can be compared by direction or browsed by model.

| Work | Direction | Time (min–max) | Deliverable |
|---|---|:---:|---|
| [Hibana -Reloaded-](topics/十项审美/题面/MV设计/ヒバナ-Reloaded-MV.md) | MV Design | No limit | A music video for the full song, played in the browser ([half-length brief](topics/十项审美/题面/MV设计/ヒバナ-Reloaded-MV（半曲版）.md)) |
| [Stargazing Studio in an Autumn Garden](topics/十项审美/题面/卡通渲染/秋庭观星画室.md) | Toon Rendering | 90–150&nbsp;min | An interactive cel-shaded diorama of a studio and garden |
| [Glass Greenhouse and Florist's Workshop](topics/十项审美/题面/白模渲染/玻璃温室与花艺工作室.md) | Whitebox Rendering | 60–120&nbsp;min | Materials, lighting and atmosphere for a supplied whitebox model, rendered as six stills |
| [NVIDIA B200 Web Art](topics/十项审美/题面/创意网页设计/NVIDIA_B200网页艺术.md) | Creative Web Design | 60–90&nbsp;min | A scrolling, interactive web artwork about the B200 data center GPU |
| [Holy City in the Sky](topics/十项审美/题面/大型场景建模/天穹圣城.md) | Large-Scale Scene Modeling | 90–150&nbsp;min | An explorable 3D city above a sea of clouds |
| [Twenty-Two Ways to Draw a Pelican](topics/十项审美/题面/SVG动画/鹈鹕的二十二种画法.md) | SVG Animation | 90–150&nbsp;min | An animated short with music, following a pelican through 22 art styles to deliver a letter |
| [Clear Sky Water Park](topics/十项审美/题面/体素建模/晴空水上乐园.md) | Voxel Modeling | 90–150&nbsp;min | A large voxel water park with its rides in motion |
| [Giant Mecha in a Rain-Swept Harbor](topics/十项审美/题面/硬表面建模/雨夜港口的巨型机甲.md) | Hard-Surface Modeling | 90–150&nbsp;min | A 3D scene of a giant humanoid mecha in a stormy harbor |
| [Legend of the Floating Isles: Game UI](topics/十项审美/题面/游戏UI设计/浮空群岛传说游戏UI.md) | Game UI Design | 60–90&nbsp;min | Seven interactive screens with motion for an action RPG |
| [Anime Game Logo](topics/十项审美/题面/字体与Logo设计/二次元游戏Logo.md) | Type & Logo Design | 60–120&nbsp;min | New logos for three anime-style games, built around their Chinese titles |

The website shows images of every work. Works can be downloaded in eight directions, all except MV Design and Whitebox Rendering.

| Content | Link |
|---|---|
| Works by creative direction | [Volumes](https://octathlon.wendystars.com/aesthetics/en/volumes/) |
| Works by designer (tested model) | [Designers](https://octathlon.wendystars.com/aesthetics/en/models/) |
| Audience voting and results by direction | [Vote](https://octathlon.wendystars.com/aesthetics/en/vote/) · [Results](https://octathlon.wendystars.com/aesthetics/en/votes/) |
| AI judges and the directions they review | [Judges](https://octathlon.wendystars.com/aesthetics/en/judges/) |
| How the showcase runs, how stills are chosen and how to open a downloaded work | [Notes](https://octathlon.wendystars.com/aesthetics/en/about/) |
| Original statements, times and ports | [Topic README (Chinese)](topics/十项审美/README.md) |

## AI Decathlon Hard

<p align="center"><img src="assets/自述配图/decathlonhard-en.png" width="100%" alt="AI Decathlon Hard: one timed task in each of 10 fields, namely Robot Motion Control, NP-Hard Optimization, Planning, Spatial Reasoning, Mechanical Design, Electronics Design, Systems Performance, Game AI, Bot Battles and Formal Mathematics, 60–180 minutes each and all scored by programs"></p>

Each of 10 fields has one demanding timed task that calls for a combination of skills. Programs score every task from 0 to 100 on a fixed scale, and the total is the mean of all ten.

> [!NOTE]
> **AI Decathlon Hard scores do not represent a model's overall ability on hard problems in each field.** Each field has only one task, so coverage is limited. The tasks are designed by an individual, and some specialist areas will have gaps. Corrections are welcome in [Issues](https://github.com/Wendystar0628/AI-All-Round-Bench/issues). The tasks will keep improving and will shape what [AI Long-Horizon Engineering](#ai-long-horizon-engineering-in-preparation) tests.

| Task (statements in Chinese) | Field | Time | Description |
|---|---|:---:|---|
| [Humanoid Robot Games](topics/十项高难/statements/机器人运动控制/人形机器人运动会.md) | Robot Motion Control | 120&nbsp;min | Program a simulated humanoid to finish a 100 m obstacle race, a 160 m bicycle obstacle course and a bouldering climb |
| [3D Irregular Packing](topics/十项高难/statements/NP困难算法/三维不规则排样.md) | NP-Hard Optimization | 60&nbsp;min | Pack 960 irregular parts into a container with a 160 × 160 mm base, without overlaps and as low as possible |
| [Sokoban Without Search](topics/十项高难/statements/规划推理/无搜索推箱子.md) | Planning | 90&nbsp;min | Work out the moves for nine maps without programming a solver |
| [Spatial Reasoning and 3D Motion Reconstruction](topics/十项高难/grading/空间推理/paper/task.md) | Spatial Reasoning | 90&nbsp;min | Rebuild a 3D assembly driven by external inputs from 60 images |
| [12-Speed Powershift Transmission](topics/十项高难/statements/机械系统综合设计/十二速动力换挡变速器.md) | Mechanical Design | 120&nbsp;min | Design the gearing, clutches and oil supply, and submit an assembly file with STEP solids |
| [High-Power-Density Three-Phase Drive for a Robot Knee](topics/十项高难/statements/电子系统综合设计/机器人膝关节高功率密度三相驱动板设计.md) | Electronics Design | 180&nbsp;min | Design a three-phase power drive and submit a KiCad schematic, a six-layer PCB and a bill of materials |
| [Low-Level System Optimization](topics/十项高难/statements/底层系统性能优化/底层系统性能优化.md) | Systems Performance | 90&nbsp;min | Speed up two projects, 50 points each: cross-architecture machine emulation, and compressed storage for high-dimensional data |
| [Go Engine](topics/十项高难/statements/博弈智能/围棋对弈引擎.md) | Game AI | 180&nbsp;min | Write the strongest possible 19×19 Go engine from scratch, scored by its results in official matches |
| [Bot Battles](topics/十项高难/statements/算法对抗/task.md) | Bot Battles | 120&nbsp;min | Write a Java team for Paint War and a C++ program for Two-Boat Racing, 50 points each |
| [Formal Mathematics](topics/十项高难/statements/形式化数学/形式化数学.md) | Formal Mathematics | 90&nbsp;min | Complete 26 formal proofs in Lean 4 |

The tasks, grading programs and replication tools are all public. Replication uses the original conditions by default, and hardware calibration is optional. **Scores from different machines should not be compared directly, even after calibration.** Some large files and the third-party practice bots and opponents must be obtained separately.

| Content | Link |
|---|---|
| Statement, deliverables and grading guide for each task | [Topic README (Chinese)](topics/十项高难/README.md) |
| Replication steps, with prompts for the AI that runs the test | [Replication guide (Chinese)](topics/十项高难/复测/README.md) |
| Dependencies for each task | [Environment setup (Chinese)](topics/十项高难/复测/环境搭建.md) |
| Files to obtain or rebuild yourself | [External files (Chinese)](topics/十项高难/复测/外部文件准备.md) |

## AI Long-Horizon Engineering (In Preparation)

<p align="center"><img src="assets/自述配图/longhorizon-en.png" width="100%" alt="AI Long-Horizon Engineering, in preparation: long time limits, a wide range of tools and internet access, with models moving repeatedly between research, building, testing and improving. Current timed tasks run 60–180 minutes, and the time limit for this topic is to be decided"></p>

AI Long-Horizon Engineering gives models long time limits, a wide range of tools and internet access, and tests how they handle real, complex tasks. The tasks, time limits and scoring are still open, and suggestions are welcome in [Issues](https://github.com/Wendystar0628/AI-All-Round-Bench/issues). Progress is in the [topic README (Chinese)](topics/长工程/README.md).

## AI Model Archaeology (In Preparation)

<p align="center"><img src="assets/自述配图/archaeology-en.png" width="100%" alt="AI Model Archaeology, in preparation: 7 periods by release date, all of 2024, the two halves of 2025 and the four quarters of 2026; rosters set for periods 1 and 4 (6 models each), the rest to come. Each period has its own tasks, with scores compared only within a period"></p>

AI Model Archaeology tests flagship models from each period again to show how AI coding agents have changed over time. The series is divided by release date, and each period has its own tasks. Rosters and progress are in the [series README (Chinese)](topics/模型考古/README.md).

## How Tests Run

### Ground Rules

<p align="center"><img src="assets/自述配图/rules-en.png" width="100%" alt="Each task has its own session and workspace. The topic and brief govern subagents, network access and timing information. Only saved work counts."></p>

Models work independently by default and may use subagents only when the brief expressly allows it. File access is limited to the task workspace, the permitted tools and materials, and the paths needed to run them.

### Timing and Submission

<p align="center"><img src="assets/自述配图/run-en.png" width="100%" alt="Timed runs. Standard-judged AI Decathlon tasks and all AI Decathlon Hard tasks receive continuation prompts until the deadline. Open design tasks receive up to five. AI Aesthetics sends up to five before a minimum duration. After an interruption the clock resumes with the time left."></p>

Each timed task has its own clock, which starts when the platform sends the opening prompt. When the agent finishes a turn, the platform may send a **continuation prompt** in the same session. The deadline does not change.

| Tasks | Continuation prompts | Submission |
|---|---|---|
| AI Decathlon, standard-judged | After every normal end of turn | At the deadline |
| AI Decathlon, open design | Up to 5 per task | When the turn after the fifth prompt ends normally, or at the deadline |
| AI Aesthetics, timed | Up to 5 before the minimum time | At the next normal end of turn after the minimum time or the fifth prompt, or at the maximum time |
| AI Aesthetics, MV Design | None | At the first normal end of turn |
| AI Decathlon Hard | After every normal end of turn, plus one halfway reminder of the time left | At the deadline |

If an API error, exhausted quota or machine fault interrupts a run, finished files are kept, time spent on recovery is not counted, and the run resumes with the time left. The full rules are in the [replication guide (Chinese)](测试说明.md#六故障处理).

### Fairness and Isolation

<p align="center"><img src="assets/自述配图/isolation-en.png" width="100%" alt="Separate Windows accounts handle submissions and grading on the same machine. Each session has its own workspace, process management and dedicated ports as needed."></p>

- **Uniform conditions**: every model gets the same machine and tools for a given task. Processors and ports are assigned as the task specifies.
- **Account isolation**: tested models run under a dedicated standard account with no access to the grading material, reference answers or other submissions held by the administrator account.
- **Session isolation**: each task opens a new session with only its public materials. Agent memory is cleared beforehand and automatic memory is turned off.
- **Exclusive measurement**: performance tests that need the whole machine run alone.

### Grading and Publication

<p align="center"><img src="assets/自述配图/grading-en.png" width="100%" alt="Grading tasks can run in parallel when resources allow. AI Decathlon combines weighted scores and AI Decathlon Hard averages its ten tasks. Submissions, score sheets and costs are archived, and scores are published after confirmation."></p>

- **AI Decathlon**: GPT 6.1 Sol verifies the standard-judged tasks against the grading guides. Open design tasks are scored item by item, averaging the item scores for GPT 6.1 Sol and Claude Opus 5.5. The method and its error are described in the [grading notes (Chinese)](topics/十项全能/评分/README.md).
- **AI Aesthetics**: one AI judge reviews each direction. The team captures video and screenshots, selects stills and publishes the works for audience voting once confirmed.
- **AI Decathlon Hard**: scored entirely by programs, with each task worth 10%. A missing submission scores 0, and a model is ranked once all ten tasks are done.

## Replication

> [!CAUTION]
> **Do not give the tested model this whole repository.** It contains the grading guides, full-mark targets and reference answers. Letting a model work inside the repository, or sending it the repository link, makes the test open-book.

1. **Deploy**: the host clones the repository to a directory the tested account cannot read, then installs the dependencies for the chosen tasks.
2. **Prepare**: create a workspace outside the repository that holds only the task's statement and handout materials.
3. **Isolate**: run the model under a separate account or in a virtual machine, cut network access as the statement requires, and check that it cannot open the repository.
4. **Run**: open a blank session in that workspace and start the clock with the opening prompt. A host AI that has read the repository must not answer the task itself.
5. **Grade**: collect the submission at the deadline, grade it in a separate environment with the grading guide, and report how the run was isolated.

The [deployment and test flow (Chinese)](测试说明.md#部署和测试流程) lists what may and may not be handed out for each topic. The [replication guide (Chinese)](测试说明.md) covers the full setup: environment, task handout, timing, failure handling and grading.

- **AI Decathlon**: ray tracing runs on an RTX 4080 and circuit simulation on an i7-14700KF. Different hardware changes speedups and scores, so the baseline and the submission must be measured again on the same machine.
- **AI Decathlon Hard**: install the dependencies for the chosen tasks from the [environment setup (Chinese)](topics/十项高难/复测/环境搭建.md), then follow the [replication guide (Chinese)](topics/十项高难/复测/README.md) to prepare, time and grade the runs.

## Repository Layout

| Content | Location |
|---|---|
| Topic manifest: tasks, times, answering resources, evaluation and weights | `topics/<topic>/专题.json` |
| Original statements and public materials given to tested models | [AI Decathlon](topics/十项全能/题面/), [AI Aesthetics](topics/十项审美/题面/), [AI Decathlon Hard](topics/十项高难/statements/) |
| Grading guides, reference answers, test data and evaluation programs | [AI Decathlon](topics/十项全能/评分/), [AI Decathlon Hard](topics/十项高难/grading/) |
| Replication tools and authoring material for AI Decathlon Hard | [复测/](topics/十项高难/复测/), [authoring/](topics/十项高难/authoring/) |
| Tested models, their agents and reasoning effort | `topics/<topic>/参测.json` |
| Submissions, costs, score sheets and evidence per model | [archives/](archives/)`<topic id>/<vendor>/<model>/`, with untimed runs in [archives/decathlon-if/unlimited/](archives/decathlon-if/unlimited/) |
| Model information and vendor icons | [models.json](models.json), [assets/厂商图标/](assets/厂商图标/) |
| Source of the hub and topic websites | [website/](website/) |
| Figures on this page and their sources | [assets/自述配图/](assets/自述配图/) |

The scheduling programs, the tested models' workspaces and the video projects are kept on the test machine and are not part of this repository.

## License

This project is released under the [MIT License](LICENSE). Vendor names and logos, and third-party works referenced in the tasks, belong to their respective owners.
