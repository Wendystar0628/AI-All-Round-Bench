import java.io.*;
import java.math.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;

/** Run a fixed schedule. Finished replays are kept, missing ones are played. */
public final class Grade {
    static final Path GAMES = Path.of("games");
    static final Path BOTS = Path.of(System.getProperty("paint.bots","涂色大战/bots"));
    static final String REFERENCE = "OldButGold";
    static final int TOTAL = 450, VERSION = 5;
    static final double ZERO = 1200.0, FIRST = 1600.0, ANCHOR = 2000.0, FULL = 2400.0;

    record Opponent(String id, String pkg, double elo, int games) {
        Battle.Team team() throws Exception {
            Path file = BOTS.resolve(id+".jar");
            return new Battle.Team(id,pkg,file);
        }
    }
    static final List<Opponent> PANEL = List.of(
        new Opponent("TheKragle","quals_current_submission",1281.91,50),
        new Opponent("podemice","yorktown",1520.86,50),
        new Opponent("PlaceholderName2","v9",1660.28,50),
        new Opponent("Caterpillow","caterpillow",1774.93,50),
        new Opponent("confused","finals",1951.74,50),
        new Opponent("JustWokeUp","v57_Optimaler",1958.13,50),
        new Opponent("OldButGold","basic45",2000.00,150));

    static String decimal(double v, int places) {
        return BigDecimal.valueOf(v).setScale(places, RoundingMode.HALF_UP).toPlainString();
    }
    static double expected(double elo, double other) {
        return 1.0/(1.0+Math.pow(10,(other-elo)/400.0));
    }
    record Performance(double elo, double q, double points) {
        String rating() { return Double.isFinite(elo) ? decimal(elo,2) : "null"; }
        String rawScore() { return decimal(points,2); }
        // Round the joint contribution directly, never from the displayed score.
        String contribution() { return decimal(points/2,2); }
    }
    static double scoreForElo(double elo) {
        if (elo <= ZERO) return 0;
        if (elo <= FIRST) return 20 * (elo - ZERO) / (FIRST - ZERO);
        if (elo <= ANCHOR) return 20 + 30 * (elo - FIRST) / (ANCHOR - FIRST);
        if (elo >= FULL) return 100;
        return 50 + 50 * (elo - ANCHOR) / (FULL - ANCHOR);
    }

    static Performance performance(int wins) {
        if (wins<0 || wins>TOTAL) throw new IllegalArgumentException("Invalid wins");
        if (wins==0) return new Performance(Double.NEGATIVE_INFINITY,0,0);
        if (wins==TOTAL) return new Performance(Double.POSITIVE_INFINITY,1,100);
        double lo=ANCHOR-4000, hi=ANCHOR+4000;
        for (int i=0;i<64;i++) {
            double mid = (lo+hi)/2, count = 0;
            for (Opponent o:PANEL) count+=o.games*expected(mid,o.elo);
            if (count<wins) lo=mid; else hi=mid;
        }
        double elo=(lo+hi)/2;
        // The equivalent win rate is diagnostic only. Score the unrounded Elo directly.
        return new Performance(elo,expected(elo,ANCHOR),scoreForElo(elo));
    }
    static void curve() {
        System.out.println("wins,losses,win_rate,elo,equivalent_rate,score_100,score");
        for (int w=0;w<=TOTAL;w++) {
            var p=performance(w);
            System.out.println(w+","+(TOTAL-w)+","+decimal((double)w/TOTAL,8)+","+p.rating()+","+
                    decimal(p.q,8)+","+p.rawScore()+","+p.contribution());
        }
    }

    record Slot(Battle.Team opponent, String map, String side) {
        Path dir() { return GAMES.resolve(opponent.name()); }
        String stem() { return map+"-"+side; }
        Battle.Result game(Battle.Team ours) throws Exception {
            Path replay=dir().resolve(stem()+".bc25");
            Path loss=dir().resolve(stem()+".loss");
            boolean first=side.equals("A");
            if (Files.exists(loss))
                return new Battle.Result(first ? "B" : "A",0,"FORFEIT");
            var a=first ? ours : opponent;
            var b=first ? opponent : ours;
            if (Files.exists(replay)) return Battle.read(replay,map,a,b);
            Files.deleteIfExists(dir().resolve(stem()+".log"));
            return Battle.play(dir(),map,stem(),a,b);
        }
    }

    static List<Slot> schedule() throws Exception {
        Path path = BOTS.resolveSibling("schedule.csv");
        var teams = new LinkedHashMap<String,Battle.Team>();
        for (var opponent:PANEL) teams.put(opponent.id,opponent.team());
        List<Slot> slots = new ArrayList<>(TOTAL);
        var lines = Files.readAllLines(path);
        for (String line:lines.subList(1,lines.size())) {
            String[] row=line.split(",");
            for (String id:List.of(row[3],row[4],REFERENCE))
                for (String side:List.of("A","B")) slots.add(new Slot(teams.get(id),row[0],side));
        }
        return slots;
    }

    static String report(int wins, Map<String,Integer> byTeam) {
        var p=performance(wins);
        StringJoiner teams=new StringJoiner(",","{","}");
        for (Opponent o:PANEL) {
            int w=byTeam.get(o.id);
            teams.add(String.format(Locale.ROOT,
                    "\"%s\":{\"wins\":%d,\"losses\":%d,\"games\":%d,\"win_rate\":%s}",
                    o.id,w,o.games-w,o.games,decimal((double)w/o.games,8)));
        }
        return String.format(Locale.ROOT,
            "{\"status\":\"complete\",\"version\":%d,\"games\":%d,\"wins\":%d,\"losses\":%d,"+
            "\"win_rate\":%s,\"elo\":%s,\"equivalent_rate\":%s,\"score_100\":%s,\"score\":%s,"+
            "\"opponents\":%s}\n",VERSION,TOTAL,wins,TOTAL-wins,decimal((double)wins/TOTAL,8),
            p.rating(),decimal(p.q,8),p.rawScore(),p.contribution(),teams);
    }

    static void run(String[] args) throws Exception {
        if (args.length==2 && args[0].equals("score")) {
            System.out.println(performance(Integer.parseInt(args[1])).contribution());
            return;
        }
        if (args.length==1 && args[0].equals("curve")) { curve(); return; }
        if (args.length<1 || !List.of("start","resume").contains(args[0]))
            throw new IllegalArgumentException("Expected start, resume, score or curve");
        boolean start=args[0].equals("start");
        Path result=Path.of("result.json"), csv=Path.of("games.csv");
        List<Slot> schedule=schedule();

        Path classes=Path.of("classes").toAbsolutePath();
        if (start) {
            try {
                Battle.compile(Path.of(args[1]),Path.of("."));
            } catch (IllegalArgumentException exc) {
                System.err.println(exc.getMessage());
                Files.writeString(result,
                    "{\"status\":\"invalid_submission\",\"version\":"+VERSION+
                    ",\"games\":0,\"score_100\":0.00,\"score\":0.00}\n");
                return;
            }
        }
        if (!Files.isRegularFile(classes.resolve("player/RobotPlayer.class")))
            throw new IOException("No frozen player");
        for (var team:PANEL) Files.createDirectories(GAMES.resolve(team.id));
        var ours=new Battle.Team("Player",Battle.PLAYER,classes);
        int count=0, wins=0;
        Map<String,Integer> byTeam=new LinkedHashMap<>();
        var rows=new StringBuilder("opponent,map,player_side,winner,rounds,reason,win\n");
        try (var pool=Executors.newFixedThreadPool(Integer.getInteger("paint.jobs",4))) {
            var results=new ArrayList<Future<Battle.Result>>();
            for (Slot slot:schedule) results.add(pool.submit(()->slot.game(ours)));
            for (int i=0;i<TOTAL;i++) {
                Slot s=schedule.get(i);
                try {
                    var r=results.get(i).get();
                    int won=r.winner().equals(s.side)?1:0;
                    byTeam.merge(s.opponent.name(),won,Integer::sum);
                    wins+=won; count++;
                    rows.append(String.join(",",s.opponent.name(),s.map,s.side,r.winner(),
                        String.valueOf(r.rounds()),r.reason(),String.valueOf(won))).append('\n');
                } catch (ExecutionException e) {
                    System.err.println("REVIEW "+s.dir().resolve(s.stem())+": "+e.getCause());
                }
                if ((i+1)%30==0) System.out.println("Resolved "+count+"/"+TOTAL+", wins="+wins);
            }
        }
        if (count!=TOTAL) throw new IOException("Incomplete schedule. No score issued.");
        String record=report(wins,byTeam);
        Files.writeString(csv,rows.toString());
        Files.writeString(result,record);
        System.out.print(record);
    }

    public static void main(String[] args) throws Exception { run(args); }
}
