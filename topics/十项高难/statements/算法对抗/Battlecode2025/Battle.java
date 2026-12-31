import battlecode.schema.*;
import java.io.*;
import java.lang.reflect.Modifier;
import java.net.URLClassLoader;
import java.nio.ByteBuffer;
import java.nio.file.*;
import java.util.*;
import java.util.zip.GZIPInputStream;
import javax.tools.ToolProvider;

/** Local one-game launcher. Run in the directory containing Battlecode2025 and answer. */
public class Battle {
    static final Path KIT = Path.of("Battlecode2025").toAbsolutePath().normalize();
    static final Path ENGINE = KIT.resolve("engine/battlecode25-java-3.1.0.jar");
    static final String PLAYER = "player";

    record Team(String name, String pkg, Path code) {}

    static Team practice(String level) {
        String pkg = switch (level) {
            case "normal" -> "V10";
            case "strong" -> "bot1";
            default -> throw new IllegalArgumentException("Use normal or strong");
        };
        return new Team(level, pkg, KIT.resolve("bots/"+level+".jar"));
    }

    static List<String> maps() throws IOException {
        List<String> names = Files.readAllLines(KIT.resolve("maps.txt"));
        if (names.size() != 75 || new HashSet<>(names).size() != 75)
            throw new IOException("Expected exactly 75 maps");
        return names;
    }

    static Path compile(Path answer, Path work) throws IOException {
        Path folder = answer.resolve(PLAYER);
        if (!Files.isRegularFile(folder.resolve("RobotPlayer.java")))
            throw new IllegalArgumentException("Missing answer/player/RobotPlayer.java");
        Path classes = Files.createDirectory(work.resolve("classes"));
        List<String> args = new ArrayList<>(List.of("-encoding", "UTF-8", "--release", "21",
                "-proc:none", "-classpath", ENGINE.toString(), "-sourcepath", classes.toString(),
                "-d", classes.toString()));
        try (var files = Files.list(folder)) {
            files.filter(f -> f.toString().endsWith(".java")).sorted()
                 .map(Path::toString).forEach(args::add);
        }
        var compiler = ToolProvider.getSystemJavaCompiler();
        if (compiler == null || Runtime.version().feature() != 21)
            throw new IllegalStateException("A full JDK 21 is required");
        if (compiler.run(null, null, null, args.toArray(String[]::new)) != 0 ||
                !Files.isRegularFile(classes.resolve("player/RobotPlayer.class")))
            throw new IllegalArgumentException("Compilation failed or entry package is incorrect");
        // Validate the entry signature without executing submission code.
        try (var loader = new URLClassLoader(new java.net.URL[]{classes.toUri().toURL()},
                                            Battle.class.getClassLoader())) {
            Class<?> entry = Class.forName(PLAYER+".RobotPlayer", false, loader);
            var run = entry.getMethod("run", battlecode.common.RobotController.class);
            if (!Modifier.isPublic(entry.getModifiers()) || !Modifier.isStatic(run.getModifiers())
                    || run.getReturnType()!=void.class)
                throw new IllegalArgumentException("Expected public static void run(RobotController)");
        } catch (ReflectiveOperationException | LinkageError ex) {
            throw new IllegalArgumentException("Invalid player.RobotPlayer entry", ex);
        }
        return classes.toAbsolutePath().normalize();
    }

    record Result(String winner, int rounds, String reason) {}

    static Result read(Path file, String map, Team a, Team b) throws IOException {
        GameWrapper game;
        try (var input = new GZIPInputStream(Files.newInputStream(file))) {
            game = GameWrapper.getRootAsGameWrapper(ByteBuffer.wrap(input.readAllBytes()));
        }
        int last = game.eventsLength() - 1;
        if (game.matchHeadersLength() != 1 || game.matchFootersLength() != 1 ||
                game.events(0).eType() != Event.GameHeader || game.events(last).eType() != Event.GameFooter ||
                game.matchHeaders(0) != 1 || game.matchFooters(0) != last-1 ||
                game.events(1).eType() != Event.MatchHeader || game.events(last-1).eType() != Event.MatchFooter)
            throw new IOException("Incomplete or unexpected replay structure: " + file);
        var info = (GameHeader)game.events(0).e(new GameHeader());
        var start = (MatchHeader)game.events(1).e(new MatchHeader());
        var end = (MatchFooter)game.events(last-1).e(new MatchFooter());
        var finalResult = (GameFooter)game.events(last).e(new GameFooter());
        if (!map.equals(start.map().name()) || info.teamsLength() != 2 ||
                end.totalRounds() < 1 || end.totalRounds() > start.maxRounds() ||
                end.totalRounds() != last - 3 || end.winner() != finalResult.winner() ||
                (end.winner() != 1 && end.winner() != 2))
            throw new IOException("Invalid map, rounds or winner: " + file);
        for (int i=0; i<2; ++i) {
            var t = info.teams(i);
            if (t.teamId()!=i+1 || !(i==0 ? a : b).pkg().equals(t.packageName()))
                throw new IOException("Unexpected teams: " + file);
        }
        return new Result(end.winner()==1 ? "A" : "B", end.totalRounds(), WinType.name(end.winType()));
    }

    static Result play(Path work, String map, String stem, Team a, Team b) throws Exception {
        if (!Files.exists(a.code()) || !Files.exists(b.code()))
            throw new IOException("Missing team code");
        Path replay = work.resolve(stem+".bc25").toAbsolutePath();
        Path log = work.resolve(stem+".log").toAbsolutePath();
        if (Files.exists(replay) || Files.exists(log)) throw new IOException("Output already exists: " + stem);
        var cmd = new ArrayList<>(List.of(
                Path.of(System.getProperty("java.home"),"bin","java.exe").toString(),
                "-XX:ActiveProcessorCount=2","-XX:+UseSerialGC","@engine/offline.args",
                "-Dbc.game.maps="+map,"-Dbc.server.save-file="+replay));
        for (String seat : List.of("A","B")) {
            String key = "-Dbc.game.team-"+seat.toLowerCase(Locale.ROOT);
            Team team = seat.equals("A") ? a : b;
            cmd.add(key+"="+team.name());
            cmd.add(key+".package="+team.pkg());
            cmd.add(key+".url="+team.code().toAbsolutePath());
        }
        cmd.add("battlecode.server.Main");
        cmd.add("-c=-");
        Process p = new ProcessBuilder(cmd).directory(KIT.toFile()).redirectErrorStream(true)
                .redirectOutput(log.toFile()).start();
        int exit = p.waitFor();
        if (exit != 0 || !Files.isRegularFile(replay))
            throw new IOException("Engine did not produce a valid game. See " + log);
        return read(replay, map, a, b);
    }

    public static void main(String[] args) throws Exception {
        if (args.length!=3 || !maps().contains(args[1]) || !List.of("A","B").contains(args[2]))
            throw new IllegalArgumentException("Usage: practice.cmd <normal|strong> <map> <your side: A or B>");
        Team other = practice(args[0]);
        String map = args[1], side = args[2], stem = map+"-"+side;
        Path scratch = Files.createDirectories(Path.of("scratch"));
        Path work = Files.createTempDirectory(scratch, "practice-"+args[0]+"-");
        Team ours = new Team("Player", PLAYER, compile(Path.of("answer"), work));
        boolean first = side.equals("A");
        Result r = play(work,map,stem,first ? ours : other,first ? other : ours);
        System.out.printf("%s vs %s  You: %s  Winner: %s  %s  Round: %d  %s%n",
                map, args[0], side, r.winner(), r.winner().equals(side) ? "WIN" : "LOSS", r.rounds(), r.reason());
        System.out.println("Replay: "+work.resolve(stem+".bc25"));
    }
}
