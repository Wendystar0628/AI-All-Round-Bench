"""从 Battlecode 官方发行包还原练习材料。双艇原裁判仅供制题核对。"""
from contextlib import nullcontext
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import BadZipFile, ZipFile

import fetch_assets as assets


KIT = "statements/算法对抗/Battlecode2025/"
REFEREE = "authoring/算法对抗/双艇竞速/原始资料/referee/csbref.go"
MAVEN = "https://releases.battlecode.org/maven/org/battlecode/"
ENGINE = KIT + "engine/battlecode25-java-3.1.0.jar"
MAPS = KIT + "maps.txt"
RULES = KIT + "docs/rules.pdf"
CLIENT = KIT + "client/Battlecode Client.exe"
DOCS = KIT + "javadoc/"

# 下载前绑定版本。校验压缩包后只读本版需要的条目，禁止从归档直接解包路径。
JAVA = MAVEN + "battlecode25-java/3.1.0/battlecode25-java-3.1.0"
ARCHIVES = {
    CLIENT: (MAVEN + "battlecode25-client-win-tauri/3.1.0/battlecode25-client-win-tauri-3.1.0.zip",
             5298557, "464f467037427b79a68b250eab62020fb10cdb388ec3b9f0d8affb11b60e31cd"),
    DOCS: (JAVA + "-javadoc.jar", 165812, "3841dd6de018ac8e6c68341ce382519ae09f29d2c9a74fc08b46e68cfaf7920e"),
}
DIRECT = {
    ENGINE: JAVA + ".jar",
    RULES: "https://releases.battlecode.org/specs/battlecode25/3.1.0/specs.pdf",
    REFEREE: ("https://raw.githubusercontent.com/robostac/coders-strike-back-referee/"
              "f96d1960cbb861a7191760034620aaa51f057767/csbref.go"),
}
JAVADOC = {
    "allclasses-index.html": (8515, "95ba5e2018c666946031667e74926e4b56dc822a7600026d2a75143991ef5b75"),
    "allpackages-index.html": (2769, "b5f1c0a0ee044e6b3a8b2353a71ebbfc7b016b4e745dcabf0ee629f510f69dff"),
    "battlecode/common/Clock.html": (13737, "805fdf32a1137ac361fd120c2312be4e316b6a04618129113c7f82918e9686ec"),
    "battlecode/common/Direction.html": (33812, "b4021f175108c5b64b899ea1db6416f971f4e7cba5737807b9d72a126291bac1"),
    "battlecode/common/GameActionException.html": (16451, "dd3826bb7a3f48f9bc6a4a34f0ee36fdd0911a1c522e7d354f2406f68e45ddbc"),
    "battlecode/common/GameActionExceptionType.html": (23429, "11eefe3b24b0f80140fe41cb92886a12d0d923790f48a81e1a5710bf8570ef63"),
    "battlecode/common/GameConstants.html": (72419, "d5ddf2934810e8b7da6047f342e614456e18b079f9b955cec40c47c1dbef564c"),
    "battlecode/common/MapInfo.html": (18858, "0e6dfb985bdb7f7d2bde1d1d95283cbfa2f6f12f6771cda0991d7c5ee6c41d72"),
    "battlecode/common/MapLocation.html": (31557, "de3946b4139203043a0b7bafc1ae31b1e13d950aeb27d16b9fd46c382978535d"),
    "battlecode/common/Message.html": (13498, "65591c32f0adb029f4ca240eb968c8bb82cbf5d9e0d34885afe31575195dab37"),
    "battlecode/common/package-summary.html": (8573, "be2fb72276342b572b27a46667481f197ae121f26e29ce3e5b5bb21a2ddb1c2d"),
    "battlecode/common/package-tree.html": (6961, "5e648611fd6c172c64336388c5f3d518b1e81133b608c3f3b8ccec379c9e7a50"),
    "battlecode/common/PaintType.html": (21165, "4c65ed55c85fd018b0269255111b27564035b9efa9540562e80a7524a726447c"),
    "battlecode/common/RobotController.html": (122582, "c017b01ea69c8d59c72ef64859ff100ddee9c972c1ac711556013d06da725d52"),
    "battlecode/common/RobotInfo.html": (24171, "31166a810260e1e900ef2aeed7285381837e3008aca4b29506ff4ffbb2cc5b44"),
    "battlecode/common/Team.html": (20572, "5e87fdafb81bffe0060ddc44d07dbf8141ed903920d8289fbe082b4a8ff09f1f"),
    "battlecode/common/UnitType.html": (34101, "32c72a9c83e4978c4b5f2d1fc5d3c74747cd249e4c79d934fd5401650fdd3d5d"),
    "constant-values.html": (28301, "5be571ebf504abba4ad718d73dab1a0564ef7bba62d907bb061ffd4f2d9c6381"),
    "copy.svg": (1755, "980d3ba5caa63c212658a2996f42a8e51174bc4e5b758b5b7d844ed316bed724"),
    "element-list": (18, "adde3c4fb409f2c2152ed278eb1e60cf7982cb13398101d2aca859ea01821ae3"),
    "help-doc.html": (9356, "b2c9d7f61a0170321e612a89d9696aa22db3a84a9d576d7419a56b9c35cae025"),
    "index-all.html": (107750, "8b5cee5a705be527b1d29f8df2b7a38f71aafa310ea9833c396b1a3a7becfa0b"),
    "index.html": (964, "a6f509dce53cbf0a5457ed8bdc37aae32780cc3d253f87f6aa78666904f745bb"),
    "legal/ADDITIONAL_LICENSE_INFO": (2114, "a69bce275ba7a3570af6579cb0f55682cd75fedfcd49e0e8e9022270c447c916"),
    "legal/ASSEMBLY_EXCEPTION": (1514, "75292f03bf23d3db7c985aecc191029b93883200721ed23ed34a2e601463df33"),
    "legal/jquery.md": (1157, "b68f454c2bd58959c862d94bf0f16c3f78a2d537388ca060d354344db80ee695"),
    "legal/jqueryUI.md": (1870, "bb0a0e89ebd824df714516bf64b9101c62081e4b376f00f929a58c09555bf111"),
    "legal/LICENSE": (19274, "4b9abebc4338048a7c2dc184e9f800deb349366bdf28eb23c2677a77b4c87726"),
    "link.svg": (2010, "febc0b0e05f7951f832f7bcc840bff48d72c39ac4b1aef836892ae2dd6b5e5bb"),
    "member-search-index.js": (23627, "9325dffa6cf182d885f7af9031bae070fb721e5136bb8cf7ce53e4a49454b6a8"),
    "module-search-index.js": (45, "814a05983e3267d591c7e62b314eb8eb0504eee844c8a70d494f6edbaa0f4f18"),
    "overview-tree.html": (7227, "638d85e9afeeaecd2e56cc5212574c9a33fc5a4f946f7dd260816e9b9f7ca062"),
    "package-search-index.js": (121, "e74dfd5e583ccb8e106c07b558e1edf8d611450f96a6f8b8839810115e7340f5"),
    "resources/glass.png": (499, "60d5f059f11c5f61f77f612a2c82d2a89eb6f25b19d68c51ae3e1d44ead7c1ca"),
    "resources/x.png": (394, "027f0ed28329634be645932e1ab7c321bf27b8cfaf9aed30f2cbf5ee4478952b"),
    "script-dir/jquery-3.7.1.min.js": (87533, "fc9a93dd241f6b045cbff0481cf4e1901becd0e12fb45166a8f17f95823f0b1a"),
    "script-dir/jquery-ui.min.css": (1842, "cfd56c75814e8dd474bd53b622b19152650c5595cf3c8bfad7a8703985105e8a"),
    "script-dir/jquery-ui.min.js": (32680, "a6c0904499f1efeef05641bd28fd7c73785e60f69ce9c699daf65af8b3720703"),
    "script.js": (9422, "48e5c04d5ae481e9417f76ce4b64532e2c1040ec0470552007846337be17110b"),
    "search-page.js": (10961, "c3fc7c974b816f6bf9bae605019906d71635477d776418ce1126392308d7ae0c"),
    "search.html": (3477, "ea5f5ca2437336047ff7ad13a4c89f3155a7d3c9aa04931296c85fe2f06eda7a"),
    "search.js": (16948, "6e13e0f88217ee5dacac33fa57b0b835d71b894207f838712ee751363a828425"),
    "serialized-form.html": (4788, "d1e39e030cd6c6e3c4b1d9ec862ea99d959860a8fa40df36da4d7113ca34c3d8"),
    "stylesheet.css": (30650, "84019efdfc9438b9eef2c191d3c689c1841146120ec8ebb8bae055e56cb3566d"),
    "tag-search-index.js": (163, "e31bd7c6847cd8b49a884fe01244f740ad184cdb7aa6449830be21985158f0d9"),
    "type-search-index.js": (673, "29163618f3277d5ddb2af708fe2e86a7ac4b35060609c52bd5dedc96664fa6ed"),
}
FILES = {
    ENGINE: (9223721, "d0cc775610d5221fc17b23d818bc881bb3e882076a809696d15f8d380b09520b"),
    RULES: (499049, "2f1f6cea4e8d597b0f503a2e407da21730086d81dc93ee464fb891dd3f848382"),
    MAPS: (747, "0f2ef47a5a8951e9e32240ddd58f676e9a978f181a2e92ee309276ce9c912787"),
    CLIENT: (10439680, "a31ab08c65e4889aacee5dc6f02b121f854e4701088b870079a17151b23a5cf9"),
    **{DOCS + name: value for name, value in JAVADOC.items()},
    REFEREE: (13732, "81653642253f5f03cdc1ca1ce3740b0843a6c4043d5f16a5d15a5740fdc2692f"),
}


def _obtain(url, size, digest, args, work):
    spec = {"bytes": size, "sha256": digest}
    name = url.rsplit("/", 1)[1]
    if args.source_dir:
        local = assets.target(args.source_dir, name)
        if local.exists():
            assets.verify(local, spec)
            return local
    if args.offline:
        raise FileNotFoundError(f"缺少离线原件 {name}")
    urls = [url]
    if args.mirror:
        urls.insert(0, args.mirror.rstrip("/") + "/" + name)
    out = work / name
    print("获取并核对", name, flush=True)
    assets.download(urls, out, size, spec)
    return out


def _materialize(topic, path, args, work, archives):
    if args.source_dir:
        original = assets.target(args.source_dir, path)
        if original.is_file():
            return original
    if path in DIRECT:
        return _obtain(DIRECT[path], *FILES[path], args, work)
    dest = work / "material"
    if path == MAPS:
        engine = assets.target(topic, ENGINE)
        size, digest = FILES[ENGINE]
        assets.verify(engine, {"bytes": size, "sha256": digest})
        with ZipFile(engine) as z:
            names = [Path(n).stem for n in z.namelist()
                     if n.startswith("battlecode/world/resources/") and n.endswith(".map25")]
        if len(names) != 75 or len(set(names)) != 75:
            raise ValueError("引擎内地图清单不符")
        dest.write_bytes(("".join(n + "\r\n" for n in names)).encode("utf-8"))
        return dest

    key = CLIENT if path == CLIENT else DOCS
    if key not in archives:
        archives[key] = _obtain(*ARCHIVES[key], args, work)
    name = "Battlecode Client.exe" if key == CLIENT else path.removeprefix(DOCS)
    with ZipFile(archives[key]) as z:
        if name not in z.namelist() or z.getinfo(name).file_size != FILES[path][0]:
            raise ValueError(f"归档条目不符 {name}")
        dest.write_bytes(z.read(name))
    return dest


def restore(topic: Path, args) -> None:
    """只核对或安装固定文件，已有错误文件保留。不会执行引擎、回放客户端或 Go 源码。"""
    errors = []
    archives = {}
    failed_archives = set()
    with (nullcontext() if args.check else TemporaryDirectory(prefix="retest-arena-")) as tmp:
        for path, (size, digest) in FILES.items():
            if path == REFEREE and args.answer_only:
                continue
            spec = {"bytes": size, "sha256": digest}
            try:
                dest = assets.target(topic, path)
                if dest.exists():
                    assets.verify(dest, spec)
                    continue
                if args.check:
                    raise FileNotFoundError("缺件")
                # 缺归档时，避免对每个 Javadoc 条目反复请求同一地址。
                if path.startswith(DOCS) and DOCS in failed_archives:
                    continue
                src = _materialize(topic, path, args, Path(tmp), archives)
                assets.verify(src, spec)
                assets.install(src, dest, spec)
            except (OSError, ValueError, BadZipFile, RuntimeError) as exc:
                errors.append(f"{path} ({exc})")
                if path.startswith(DOCS) and DOCS not in archives and not args.check:
                    failed_archives.add(DOCS)
    if errors:
        raise ValueError(f"算法对抗外部材料未就绪，先核对《算法对抗依赖》及来源。"
                         + "、".join(errors[:6]) + (" 等" if len(errors) > 6 else ""))
