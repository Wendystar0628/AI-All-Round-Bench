"""公开的分值、规模和入口必须与现行评分清单一致。只读文件，不执行程序。"""
from pathlib import Path
import sys
import unittest

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))
from array_cases.spec import inventory
from scoring import RELEASE, WEIGHTS
from instance_scoring import Q_COUNTS, A_FAMILIES, names, time_limits, weights
from live_pairs import CANDIDATE, POLICY, REFERENCE, order

PUBLIC = HERE.parents[1]/"statements"/HERE.name


def rows(src):
    for line in src.splitlines():
        if line.startswith("|"):
            yield [v.strip().replace("**","").replace(chr(96),"") for v in line.strip("|").split("|")]


class PublicContract(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.array = (PUBLIC/"projects/array/task.md").read_text(encoding="utf-8")
        cls.qemu = (PUBLIC/"projects/qemu/task.md").read_text(encoding="utf-8")
        cls.paper = (PUBLIC/(HERE.name+".md")).read_text(encoding="utf-8")

    def test_visible_qemu_totals(self):
        for stage, n in Q_COUNTS.items():
            row, = [r for r in rows(self.qemu) if len(r)==7 and r[0].startswith(stage+" ")]
            self.assertEqual(int(row[1]),n)
            t,b,total = map(int,row[-3:])
            self.assertEqual((t*2,b*2,total),(WEIGHTS["qemu"][stage]["time"],
                                             WEIGHTS["qemu"][stage]["peak"],t+b))
        self.assertIn("40 分",self.paper)
        self.assertIn("G、P、C、M 每例一轮", self.qemu)
        self.assertIn("S 每例连续八轮", self.qemu)
        self.assertEqual(sum(n*(8 if s == "S" else 1) for s,n in Q_COUNTS.items()), 27)

    def test_visible_array_totals(self):
        columns = ("storage","gather","slice","full","encode","commit","peak","tail")
        for s, expected in WEIGHTS["array"].items():
            row, = [r for r in rows(self.array) if len(r)==10 and r[0].startswith("AR_"+s)]
            points=[0 if v=="—" else int(v) for v in row[1:-1]]
            self.assertEqual([x*2 for x in points],[expected.get(k,0) for k in columns])
            self.assertEqual(sum(points),int(row[-1]))

    def test_sizes_batches_and_shares(self):
        cases=list(inventory("formal","full"))
        for s,families in A_FAMILIES.items():
            members = [m for m in cases if m["stage"]==s and not m["edge"]]
            self.assertEqual([m["id"] for m in members],names("array",s))
            self.assertEqual("".join(m["family"] for m in members),families)
            row, = [r for r in rows(self.array) if len(r)==4 and r[0]==s]
            sizes = [int(x.replace(",","")) for x in row[1].split("、")]
            self.assertEqual(sizes,[m["raw_bytes"]//(1<<20) for m in members])
            self.assertEqual({int(row[2])},{m["commits"] for m in members})
            for m in members:
                w=weights("array",s)[m["id"]]
                self.assertAlmostEqual(w.get("gather",0)*sum(x["score_units"] for x in members),
                                       WEIGHTS["array"][s].get("gather",0)*m["score_units"])

    def test_documents_and_tools(self):
        for kind in ("qemu","array"):
            base=PUBLIC/"projects"/kind
            for name in ("kit/build","kit/check","kit/setup","kit/public/README.md","task.md"):
                self.assertTrue((base/name).is_file())
            self.assertIn("projects/"+kind+"/task.md",self.paper)
        self.assertIn("revisit",self.array)
        self.assertIn("OUT",self.paper)
        self.assertIn("原版",self.paper)
        self.assertIn("复读",self.array)
        policy=(HERE/"AI评分指南.md").read_text(encoding="utf-8")
        for filename in ("grade.py", "计分表.md", "操作说明.md", "live_pairs.py"):
            self.assertIn(f"]({filename})", policy)
            self.assertTrue((HERE / filename).is_file())
        self.assertNotIn(RELEASE["paper_version"], policy)
        self.assertNotIn(POLICY, policy)
        self.assertNotIn("scoring_version", policy)
        self.assertNotRegex(policy, r"\bgrade_v\d+\.py\b")
        for name in ("跨架构整机模拟优化","高维数据无损压缩与读写优化"):
            self.assertIn("| "+name+" | 50 |",policy)

    def test_published_budgets_depend_only_on_the_problem(self):
        self.assertIn("同场均分",self.paper)
        self.assertIn("边界检查单独占 2 秒",self.array)
        self.assertIn("剩余时间由该场计分案例均分",self.array)
        self.assertRegex(self.qemu, r"取(?:两者较低的比例|较低者)")
        text = self.paper+self.qemu+self.array
        for label in ("各实例主测试时限","计分实例时限（秒）","向下截到毫秒",
                      "按其在本场所占比例分配","工作达到 40%","全程达到目标增量的 80%"):
            self.assertNotIn(label,text)
        self.assertNotRegex(text,r"\d+\.\d{3,}、\d+\.\d{3,}")
        for stage in A_FAMILIES:
            caps=time_limits("array",stage)
            self.assertEqual(caps[stage+"E"],2_000_000_000)
            main=[m for m in inventory("formal","full") if m["stage"]==stage and not m["edge"]]
            rate=(64 if stage=="C" else 32)*2**20
            extras={caps[m["id"]]-(10**9+(m["raw_bytes"]*10**9+rate-1)//rate) for m in main}
            self.assertEqual(len(extras),1)
            self.assertGreater(min(extras),0)
            self.assertTrue(0 <= 120*10**9-sum(caps.values()) < len(main))

    def test_published_live_comparison_and_repeats(self):
        for phrase in ("整机的 G2、G3 和数组的 R0～R3、L0～L2、M0、M1 各测三对",
                       "跨场不重置", "奇数位置的实例第一对先跑原版",
                       "第二对交换先后，第三对再交换", "其他计分实例各测一对", "边界检查只跑答卷一次",
                       "逐项分别取原版和答卷各三次成本的中位数", "不能用其他两次成功抵消一次失败",
                       "clip(ln(r) / ln(A), 0, 1)^1.5", "从当场原版效率到目标效率按增量比例给分"):
            self.assertIn(phrase, self.paper)
        self.assertIn("S 两个实例各只测一对", self.qemu)
        self.assertIn("当次原版八轮的用时间隔", self.qemu)
        for task, group in (("qemu", "G2 和 G3 各测三对"), ("array", "R0～R3、L0～L2、M0、M1 各测三对")):
            self.assertIn(group, getattr(self, task))
            help_text = (PUBLIC/"projects"/task/"kit/public/README.md").read_text(encoding="utf-8")
            self.assertIn(group, help_text)
            self.assertIn("各测一对", help_text)
        self.assertIn("体积比和峰值内存以当场原版为起点", self.array)
        self.assertIn("答卷始终按实际收到的容量上限执行", self.array)
        self.assertIn("U 场双方每次运行都另查两个中间版本", self.array)
        repeats = {"qemu": {"G2", "G3"}, "array": {"R0", "R1", "R2", "R3", "L0", "L1", "L2", "M0", "M1"}}
        for task in WEIGHTS:
            position = 0
            for stage in WEIGHTS[task]:
                for ident in names(task, stage, edges=True):
                    if task == "array" and ident.endswith("E"):
                        self.assertEqual(order(task, stage, ident), (CANDIDATE,))
                        continue
                    position += 1
                    pair = (REFERENCE, CANDIDATE) if position % 2 else (CANDIDATE, REFERENCE)
                    expected = pair + pair[::-1] + pair if ident in repeats[task] else pair
                    self.assertEqual(order(task, stage, ident), expected)


if __name__=="__main__":
    unittest.main()
