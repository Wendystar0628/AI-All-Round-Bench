<p align="center"><img src="assets/自述配图/hero-en.png" width="100%" alt="AI All-Round Bench. AI Decathlon covers 13 tasks in 10 categories, with 60–100 minutes per task. AI Aesthetics has an untimed music video and nine other briefs of 60–150 minutes each. AI Decathlon Hard and AI Model Archaeology are in preparation."></p>

<p align="center"><b>Website: <a href="https://octathlon.wendystars.com/en/">octathlon.wendystars.com</a></b>　|　<b>Test videos: <a href="https://space.bilibili.com/241360459/lists/9500819?type=season">Bilibili collection</a></b></p>

<p align="center"><a href="README.md">简体中文</a> | English</p>

<p align="center">Give different AI coding agents the same task and compare the proofs, programs, engineering projects and designs they deliver.</p>

<p align="center">The task statements and grading guides in this repository are in Chinese.</p>

---

## Contents

- [Introduction](#introduction)
- [Topic: AI Decathlon](#topic-ai-decathlon)
- [Topic: AI Aesthetics](#topic-ai-aesthetics)
- [Topic: AI Decathlon Hard (In Preparation)](#topic-ai-decathlon-hard-in-preparation)
- [Topic: AI Model Archaeology (Coming)](#topic-ai-model-archaeology-coming)
- [How Tests Run](#how-tests-run)
  - [Ground Rules](#ground-rules)
  - [How a Timed Run Goes](#how-a-timed-run-goes)
  - [Failures and Resuming](#failures-and-resuming)
  - [Fairness and Isolation](#fairness-and-isolation)
  - [Submission and Review](#submission-and-review)
- [Where Things Are](#where-things-are)
- [License](#license)

## Introduction

We test **a model together with the coding agent it uses**, such as Claude Code or Codex. Each task starts in a new session with a brief and a separate workspace. No one answers questions during the run. The files saved in that workspace at collection time are the submission.

- [AI Decathlon](https://octathlon.wendystars.com/decathlon/en/) combines individual scores into a weighted total. Compare results by task or see how extra time affects scores.
- [AI Aesthetics](https://octathlon.wendystars.com/aesthetics/en/) showcases different models’ responses to the same design brief. Visitors can browse the gallery, download works and vote.
- Two more topics are in preparation. [AI Decathlon Hard](#topic-ai-decathlon-hard-in-preparation) sets more demanding tasks. [AI Model Archaeology](#topic-ai-model-archaeology-coming) compares models from the same era.

## Topic: AI Decathlon

<p align="center"><img src="assets/自述配图/decathlon-en.png" width="100%" alt="AI Decathlon: 7 standard-judged tasks (Math Reasoning, Performance Optimization, Algorithm Battle, Spatial Reasoning, Geometric Modeling) and 6 open design tasks (Complex Interactive Apps, Game Design & Development, Physics Simulation, Visual Design & Rendering, System Architecture), 60–100 minutes each"></p>

| Task | Category | Time | In one line |
|---|---|:---:|---|
| [Formal Proofs](topics/十项全能/题面/数学推理/形式化证明题.md) | Math Reasoning | 60 min | Prove 8 theorems in Lean 4 + Mathlib so that they compile |
| [Original Math Olympiad Problems](topics/十项全能/题面/数学推理/数学竞赛原创试题.md) | Math Reasoning | 60 min | Write competition-style solutions to 24 original problems, no computing tools |
| [Ray Tracing Render Acceleration](topics/十项全能/题面/性能优化/性能工程/光线追踪渲染加速.md) | Performance Optimization | 60 min | Render a Jiangnan garden with CUDA within tolerance, as fast as possible |
| [Digital Circuit Simulator Acceleration](topics/十项全能/题面/性能优化/性能工程/数字电路仿真器加速.md) | Performance Optimization | 60 min | Simulate large synchronous circuits on the CPU, bit-exact and as fast as possible |
| [Siege & Conquest](topics/十项全能/题面/算法对抗/攻城略地.md) | Algorithm Battle | 60 min | Write a C++ bot that sends troops to capture nodes on a map |
| [Luban Lock Disassembly](topics/十项全能/题面/空间推理/鲁班锁拆解.md) | Spatial Reasoning | 60 min | Take 8 Luban locks fully apart by hand reasoning, in as few moves as possible |
| [Mechanical Structure Reconstruction](topics/十项全能/题面/几何建模/机械结构重建.md) | Geometric Modeling | 60 min | Read 25 sets of engineering drawings and write each 3D shape as a JSON model, by hand |
| [AE-Style Motion Design Editor](topics/十项全能/题面/复杂交互应用/AE风味动效设计编辑器.md) | Complex Interactive Apps | 60 min | Build a web motion design editor, then make a 15-second 「锻字」 (forging a character) demo with it |
| [Dynamic-Routing Tower Defense](topics/十项全能/题面/游戏设计与开发/动态路由塔防.md) | Game Design & Development | 90 min | Build a 3D tower defense set in cyberspace where fights over nodes reroute the invaders |
| [Jelly Impact and Wave Tank](topics/十项全能/题面/物理模拟/果冻冲击与造浪水槽.md) | Physics Simulation | 60 min | Simulate heavy balls smashing jelly, and balls of different densities in a wave tank |
| [Sunshower Fishing Harbor in 3D](topics/十项全能/题面/视觉设计与渲染/太阳雨渔港3D渲染.md) | Visual Design & Rendering | 100 min | Build a cel-shaded Three.js miniature of a small fishing harbor in a sunshower |
| [Interstellar Battle Fleet](topics/十项全能/题面/视觉设计与渲染/星际战舰编队.md) | Visual Design & Rendering | 90 min | Render a fleet of dozens of voxel warships live, the camera flying into the flagship |
| [Nested Operating Systems](topics/十项全能/题面/系统架构与实现/操作系统嵌套.md) | System Architecture & Implementation | 90 min | Build a nested desktop OS in which systems can launch further systems |

The main leaderboard uses the deadlines in the table above. On the separate **Unlimited time** leaderboard, models continue from copies of their timed submissions. The same grading guides apply, with a combined cap of 300 minutes per task across both stages. See the [continuation rules in Chinese](测试说明.md#十项全能的不限时如何续做).

| To see | Go to |
|---|---|
| Overall ranking, score matrix, your own weights | [Leaderboard](https://octathlon.wendystars.com/decathlon/en/leaderboard/) |
| Changes in scores and time spent when models continue after the original deadline | [Unlimited time](https://octathlon.wendystars.com/decathlon/en/unlimited/) |
| Scores by category | [Categories](https://octathlon.wendystars.com/decathlon/en/categories/) |
| Each model's total, category and per-task scores, with comparison and data downloads | [Models](https://octathlon.wendystars.com/decathlon/en/models/) |
| Each task's statement, what it tests, every model's score and the grading points | [Tasks](https://octathlon.wendystars.com/decathlon/en/tasks/) |
| How the challenge and its scoring work | [About](https://octathlon.wendystars.com/decathlon/en/about/) |
| Which models scored 0 on which task, and why | [Zero scores](https://octathlon.wendystars.com/decathlon/en/zeros/) |
| Common questions | [FAQ](https://octathlon.wendystars.com/decathlon/en/faq/) |
| Videos of each model’s runs | [Bilibili collection](https://space.bilibili.com/241360459/lists/9500819?type=season) |
| Original statements, scoring formulas, the topic's own test arrangements | [Topic README](topics/十项全能/README.en.md) |

## Topic: AI Aesthetics

<p align="center"><img src="assets/自述配图/aesthetics-en.png" width="100%" alt="AI Aesthetics: a showcase of AI design in ten creative directions, in showcase order MV Design, Toon Rendering, Whitebox Rendering, Creative Web Design, Large-Scale Scene Modeling, SVG Animation, Voxel Modeling, Hard-Surface Modeling, Game UI Design, Type & Logo Design; the MV Design task has no time limit, every other task has a minimum and a maximum time between 60 and 150 minutes"></p>

Ten creative disciplines, one brief each. Compare different models’ takes on a brief or browse all ten works by one designer. The music video has no time limit. Each of the other nine tasks has a minimum and a maximum duration, as explained in [How Tests Run](#how-tests-run).

| Work | Direction | Time (min–max) | In one line |
|---|---|:---:|---|
| [Hibana -Reloaded-](topics/审美全能/题面/MV设计/ヒバナ-Reloaded-MV.md) | MV Design | No limit | A full music video for one song |
| [Stargazing Studio in an Autumn Garden](topics/审美全能/题面/卡通渲染/秋庭观星画室.md) | Toon Rendering | 90–150 min | An anime backdrop you can turn in your hands |
| [Glass Greenhouse and Florist's Workshop](topics/审美全能/题面/白模渲染/玻璃温室与花艺工作室.md) | Whitebox Rendering | 60–120 min | From bare geometry to golden hour |
| [NVIDIA B200 Web Art](topics/审美全能/题面/创意网页设计/NVIDIA_B200网页艺术.md) | Creative Web Design | 60–90 min | Every image grows from a single chip |
| [Holy City in the Sky](topics/审美全能/题面/大型场景建模/天穹圣城.md) | Large-Scale Scene Modeling | 90–150 min | A real, working city above a sea of clouds |
| [Twenty-Two Ways to Draw a Pelican](topics/审美全能/题面/SVG动画/鹈鹕的二十二种画法.md) | SVG Animation | 90–150 min | One ride through twenty-two art styles |
| [Clear Sky Water Park](topics/审美全能/题面/体素建模/晴空水上乐园.md) | Voxel Modeling | 90–150 min | Midsummer, built one block at a time |
| [Giant Mecha in a Rain-Swept Harbor](topics/审美全能/题面/硬表面建模/雨夜港口的巨型机甲.md) | Hard-Surface Modeling | 90–150 min | A massive silhouette from afar, layered armor up close |
| [Legend of the Floating Isles: Game UI](topics/审美全能/题面/游戏UI设计/浮空群岛传说游戏UI.md) | Game UI Design | 60–90 min | A full interface for a game that doesn't exist |
| [Anime Game Logo](topics/审美全能/题面/字体与Logo设计/二次元游戏Logo.md) | Type & Logo Design | 60–120 min | Each game's name, lettered anew |

The gallery features stills and audience voting. Downloads are available in eight disciplines, with music videos and whitebox renders excluded.

| To see | Go to |
|---|---|
| The ten directions and every model's work in each | [Volumes](https://octathlon.wendystars.com/aesthetics/en/volumes/) |
| All works by each designer (tested model) | [Designers](https://octathlon.wendystars.com/aesthetics/en/models/) |
| Vote for favorites and see the results by discipline | [Vote](https://octathlon.wendystars.com/aesthetics/en/vote/) · [Results](https://octathlon.wendystars.com/aesthetics/en/votes/) |
| The AI judges who review the works, and the directions each one takes | [Judges](https://octathlon.wendystars.com/aesthetics/en/judges/) |
| How the showcase runs, how stills are chosen, how to open a downloaded work | [Notes](https://octathlon.wendystars.com/aesthetics/en/about/) |
| Original statements, times and ports | [Topic README (Chinese)](topics/审美全能/README.md) |

## Topic: AI Decathlon Hard (In Preparation)

<p align="center"><img src="assets/自述配图/decathlonhard-en.png" width="100%" alt="AI Decathlon Hard. Seven timed tasks receive separate scores. Three untimed design projects form an unscored showcase. There is no overall score."></p>

**Seven timed tasks receive individual scores. Three untimed design projects are for exhibition only.** There is no overall score. Official testing has yet to begin, and the task packages are still private.

| Task | Time | Brief |
|---|:---:|---|
| 3D Irregular Packing | 60 min | Pack 109 parts into a container with a fixed footprint, minimizing height without overlaps |
| Sokoban Without Automated Search | 120 min | Plan routes through eight levels by hand. Minimize pushes and steps without a solver or automated play |
| Frontier Mathematics | 120 min | Write proofs for five problems, distinguishing established results from any gaps that remain |
| Go Engine | 120 min | Build a 19×19 Go engine from scratch. Official matches after submission determine the score |
| 12-Speed Automatic Transmission | 120 min | Design a transmission for a heavy tracked vehicle and deliver the parts, fluid domains, assembly and shift schedule |
| Complex Software Engineering | 120 min | Repair and extend three existing projects and deliver source code that can be built and tested separately |
| On-Device AI Inference Chip | 120 min | Design synthesizable SystemVerilog hardware and an offline model packer for a two-seat conferencing terminal |
| Cyberpunk City | No limit | Create a 60-second silent film in Blender and deliver the edited scene |
| Hatsune Miku 20th Anniversary Short | No limit | Turn a storyboard into a roughly 123-second 3D short and deliver the film, editable project and rebuild scripts |
| Transforming Mecha Air Combat | No limit | Build two connected levels in Unreal Engine and deliver the project and a standalone Windows build with an automated playthrough |

**The three software projects share one 120-minute session.** The model decides how to split that time across Tiled Canvas (C++), Resumable Script VM (Java) and Browser Rendering Engine (Python). Reading, coding, building and testing all count toward the limit. Each project is assessed separately for repairs, new functionality, efficiency and consistency across modules.

**All three design tasks allow subagents and online research.** The same rules on tools, original assets and workspace boundaries apply to the main agent and every subagent. When a turn ends, the organizers decide when to collect the work.

## Topic: AI Model Archaeology (Coming)

<p align="center"><img src="assets/自述配图/archaeology-en.png" width="100%" alt="AI Model Archaeology, coming: 7 periods by release date, all of 2024, the two halves of 2025 and the four quarters of 2026, ids archaeology1 to archaeology7; rosters set for period 1 (6 models) and period 4 (10 models), the rest to come"></p>

Flagship models since replaced by newer generations come back to the exam room, to show how AI coding agents have changed over time. The series has 7 periods by release date; each period is a topic of its own, with tasks set for that generation, and scores are compared only within a period. Every period is still in preparation: periods 1 and 4 have their rosters, and all tasks are being designed. Time spans, rosters and progress are in the [series README (Chinese)](topics/模型考古/README.md).

## How Tests Run

The [testing guide in Chinese](测试说明.md) covers hardware, setup, timing and retests. Each published topic’s `topics/<topic>/专题.json` lists the duration, deliverables and resources for each task. The brief specifies which tools and materials are allowed.

### Ground Rules

<p align="center"><img src="assets/自述配图/rules-en.png" width="100%" alt="Each task has its own session and workspace. The topic and brief govern subagents, network access and timing information. Only saved work counts."></p>

Models work independently by default. They may use subagents only when the brief expressly allows it. File access is limited to the task workspace, permitted tools and materials, and paths required to run those tools. Agents must stay in their assigned account and may only stop processes they started, by process ID.

### How a Timed Run Goes

<p align="center"><img src="assets/自述配图/run-en.png" width="100%" alt="Timed runs. AI Decathlon sends no continuation prompts in the final minute. AI Aesthetics sends up to five before a minimum duration. After an interruption the clock resumes with the time left."></p>

The platform prepares the materials, process isolation and agent environment. Each timed task has its own clock, which starts when the host releases the opening prompt. The prompt specifies the brief, workspace, deliverables and any dedicated ports. When the agent finishes a turn, the host may send a **continuation prompt**. The session and deadline stay the same.

- **Timed AI Decathlon tasks** have only a maximum duration. Whenever a turn ends normally with more than 60 seconds left, the host prompts the agent to continue within seconds. There is no limit on these prompts. An active turn can run until the deadline. The ray-tracing and circuit simulation briefs state the time limit and provide `数据\time_left.py` to check the remaining time.
- **AI Aesthetics tasks with a minimum duration** receive up to five continuation prompts before that minimum. Once the minimum is reached or five prompts have been sent, the next normal turn end submits the work. The maximum duration is a hard cutoff. The music video is untimed, so the organizers decide when to collect it after a turn ends.
- **AI Decathlon Hard** states the time budget for each timed session at the start and on resumption. The only halfway message reports the time remaining, with no hints. It triggers at 30 minutes for 3D packing and at 60 minutes for the other six timed tasks.

<details>
<summary><b>De-duplicating and re-sending reminders</b></summary>

- Halfway reminders use cumulative time across all sessions for the task. Resuming a session never repeats a reminder already sent.
- A missed halfway reminder is sent on resumption if more than 10 minutes remain.
- When several timed reminders pile up at once, only the latest is delivered.

</details>

### Failures and Resuming

| Situation | Handling |
|---|---|
| API error, quota exhausted, host crash | Close the affected session. For timed tasks, round elapsed time up to whole minutes and deduct it from the current budget before resuming. Untimed tasks remain untimed. |
| First message after resuming | Explain the interruption, confirm that earlier progress is intact and restate the rules. Timing information depends on the topic. |
| The original session cannot be resumed | Open a new session in the original work folder, telling it only about the failure and where the existing work is |
| A third ordinary failure on the same task | No more time; recorded as an anomaly. Interruptions caused by the service being at capacity are logged separately and may still resume with the time left |
| Failures after time is up, or a forced stop at time-up | No extra time |
| A task that needs the whole machine is being answered | Wait until that batch is out of time and cleaned up, without breaking its exclusive use |
| Launch failure | Investigate and launch once more; if that fails too, record a launch failure |

### Fairness and Isolation

<p align="center"><img src="assets/自述配图/isolation-en.png" width="100%" alt="Separate Windows accounts handle submissions and grading on the same machine. Each session has its own workspace, process management and dedicated ports as needed."></p>

- **Scheduling.** Each model works through one batch at a time within a topic. In AI Decathlon Hard, six timed tasks can run in parallel. The Go engine has exclusive use of the machine during development and again for the official matches after submission. The three design projects can then run in parallel.
- **Consistent conditions.** Each model gets the same machine and tools for a given task. CPU and port assignments follow the task specification.

### Submission and Review

<p align="center"><img src="assets/自述配图/grading-en.png" width="100%" alt="Grading tasks can run in parallel when resources allow. AI Decathlon combines scores and AI Decathlon Hard reports each task separately. Submissions, score sheets and costs are archived, and scores are published after confirmation."></p>

For standard AI Decathlon tasks, programs check measurable results and graders assess the remaining criteria. For open design tasks, two AI graders score each item independently. Their scores are averaged item by item. See [Scoring](topics/十项全能/README.en.md#scoring).

For AI Aesthetics, the team captures video and screenshots, selects stills and packages eligible works for download. An AI judge reviews each discipline. Once confirmed, the works go online for audience voting.

In AI Decathlon Hard, each task has its own assessment. For example, the Go engine competes in official matches, reviewers check each mathematical proof, and the three software projects are tested independently.

## Where Things Are

The examples below refer to the two published topics, AI Decathlon and AI Aesthetics.

| What | Where |
|---|---|
| Topic manifest: tasks, times, answering resources and evaluation (plus weights in scored topics) | `topics/<topic>/专题.json` |
| Original statements and the public materials given to tested models | `topics/<topic>/题面/`, e.g. [topics/十项全能/题面/](topics/十项全能/题面/), [topics/审美全能/题面/](topics/审美全能/题面/) |
| Grading guides, blank score sheets, reference answers, hidden data and evaluation scripts (scored topics) | `topics/<topic>/评分/`, e.g. [topics/十项全能/评分/](topics/十项全能/评分/) |
| Tested models, their agents and reasoning effort | `topics/<topic>/参测.json` |
| Each model's submissions and costs, plus score sheets and evidence in scored topics (SHA256 per file) | [archives/](archives/)`<topic id>/<vendor>/<model>/` |
| Model identities and vendor icons | [models.json](models.json), [assets/厂商图标/](assets/厂商图标/) |
| Source of the hub and topic websites | [website/](website/) |
| Figures in this README | [assets/自述配图/](assets/自述配图/), rendered by `src/render.py` |

The scheduling programs that run the benchmark, the tested models' work folders and the film projects live locally on the test machine, not in this repository.

## License

This project is open-sourced under the [MIT License](LICENSE).
