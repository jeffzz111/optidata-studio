package com.optidata.web;

import com.optidata.db.LibraryStore;
import com.optidata.service.AnalyticsService;
import com.optidata.service.ChartService;
import com.optidata.service.ComputeService;
import com.optidata.service.MlService;
import com.optidata.service.PlannerService;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;

@Controller
public class LibraryController {

    public record Example(String label, String description, String sql) {
    }

    public record SchemaTable(String name, String description, List<String[]> columns) {
    }

    private static final List<Example> EXAMPLES = List.of(
            new Example("Active loans", "Every book currently out, with borrower and due date", """
                    SELECT b.title, m.name AS member, l.loan_date, l.due_date,
                           CASE WHEN l.due_date < current_date THEN 'OVERDUE' ELSE 'on time' END AS status
                    FROM loans l
                    JOIN books b USING (book_id)
                    JOIN members m USING (member_id)
                    WHERE l.return_date IS NULL
                    ORDER BY l.due_date LIMIT 50;"""),
            new Example("Most borrowed books", "Top 10 titles by number of loans", """
                    SELECT b.title, b.author, count(*) AS times_borrowed
                    FROM loans l JOIN books b USING (book_id)
                    GROUP BY b.book_id, b.title, b.author
                    ORDER BY times_borrowed DESC, b.title LIMIT 10;"""),
            new Example("Genre popularity", "Share of all loans per genre", """
                    SELECT b.genre, count(*) AS loans,
                           round(count(*) * 100.0 / sum(count(*)) OVER (), 1) AS pct
                    FROM loans l JOIN books b USING (book_id)
                    GROUP BY b.genre ORDER BY loans DESC;"""),
            new Example("Overdue loans", "Still out and past their due date", """
                    SELECT b.title, m.name AS member, l.due_date,
                           current_date - l.due_date AS days_overdue
                    FROM loans l
                    JOIN books b USING (book_id)
                    JOIN members m USING (member_id)
                    WHERE l.return_date IS NULL AND l.due_date < current_date
                    ORDER BY days_overdue DESC;"""),
            new Example("Unpaid fines", "Loans with an outstanding late fee", """
                    SELECT b.title, m.name AS member, l.due_date, l.return_date,
                           CAST(GREATEST(0, COALESCE(l.return_date, current_date) - l.due_date) * 0.25 AS DOUBLE) AS fine
                    FROM loans l
                    JOIN books b USING (book_id)
                    JOIN members m USING (member_id)
                    WHERE GREATEST(0, COALESCE(l.return_date, current_date) - l.due_date) > 0
                      AND NOT l.fine_paid
                    ORDER BY fine DESC;"""),
            new Example("Books per publisher", "Catalog size per publishing house", """
                    SELECT publisher, count(*) AS titles, round(avg(pages)) AS avg_pages
                    FROM books GROUP BY publisher ORDER BY titles DESC, publisher;""")
    );

    private static final List<SchemaTable> SCHEMA = List.of(
            new SchemaTable("books", "30 titles with genre, publisher, ISBN and copies", List.of(
                    new String[]{"book_id", "INTEGER PK"}, new String[]{"title", "VARCHAR"},
                    new String[]{"author", "VARCHAR"}, new String[]{"genre", "VARCHAR"},
                    new String[]{"published", "INTEGER"}, new String[]{"pages", "INTEGER"},
                    new String[]{"copies_total", "INTEGER"}, new String[]{"publisher", "VARCHAR"},
                    new String[]{"isbn", "VARCHAR"})),
            new SchemaTable("members", "16 library members", List.of(
                    new String[]{"member_id", "INTEGER PK"}, new String[]{"name", "VARCHAR"},
                    new String[]{"email", "VARCHAR"}, new String[]{"joined", "DATE"},
                    new String[]{"status", "VARCHAR"})),
            new SchemaTable("loans", "180 loans; return_date NULL = on loan", List.of(
                    new String[]{"loan_id", "INTEGER PK"}, new String[]{"book_id", "INTEGER"},
                    new String[]{"member_id", "INTEGER"}, new String[]{"loan_date", "DATE"},
                    new String[]{"due_date", "DATE"}, new String[]{"return_date", "DATE nullable"},
                    new String[]{"fine_paid", "BOOLEAN"}))
    );

    private final LibraryStore store;
    private final AnalyticsService analytics;
    private final ChartService charts;
    private final PlannerService planner;

    public LibraryController(LibraryStore store, AnalyticsService analytics,
                             ChartService charts, PlannerService planner) {
        this.store = store;
        this.analytics = analytics;
        this.charts = charts;
        this.planner = planner;
    }

    // -------------------------------------------------------------- SQL Studio
    @GetMapping("/")
    public String sqlStudio(Model model) {
        model.addAttribute("active", "sql");
        model.addAttribute("examples", EXAMPLES);
        model.addAttribute("schema", SCHEMA);
        model.addAttribute("sqlText", EXAMPLES.get(0).sql());
        return "sql";
    }

    @PostMapping("/sql")
    public String runSql(@RequestParam String sqlText, Model model, jakarta.servlet.http.HttpSession session) {
        model.addAttribute("active", "sql");
        model.addAttribute("examples", EXAMPLES);
        model.addAttribute("schema", SCHEMA);
        model.addAttribute("sqlText", sqlText);
        try {
            Map<String, Object> result = store.runSql(sqlText);
            model.addAttribute("result", result);
            session.setAttribute("lastSqlResult", result);
        } catch (Exception e) {
            model.addAttribute("error", e.getMessage());
        }
        return "sql";
    }

    @GetMapping("/sql/export")
    public void exportCsv(jakarta.servlet.http.HttpSession session,
                          jakarta.servlet.http.HttpServletResponse response) throws java.io.IOException {
        Object stored = session.getAttribute("lastSqlResult");
        if (!(stored instanceof Map<?, ?> result)) {
            response.sendError(404, "No query result to export - run a query first.");
            return;
        }

        @SuppressWarnings("unchecked")
        List<String> columns = (List<String>) result.get("columns");
        @SuppressWarnings("unchecked")
        List<List<Object>> rows = (List<List<Object>>) result.get("rows");

        response.setContentType("text/csv; charset=utf-8");
        response.setHeader("Content-Disposition", "attachment; filename=\"query-result.csv\"");
        var writer = response.getWriter();
        writer.println(columns.stream().map(LibraryController::csvCell).collect(Collectors.joining(",")));
        for (List<Object> row : rows) {
            writer.println(row.stream().map(LibraryController::csvCell).collect(Collectors.joining(",")));
        }
    }

    private static String csvCell(Object value) {
        if (value == null) {
            return "";
        }
        String text = value instanceof java.time.LocalDate date ? date.toString() : value.toString();
        if (text.contains(",") || text.contains("\"") || text.contains("\n") || text.contains("\r")) {
            return "\"" + text.replace("\"", "\"\"") + "\"";
        }
        return text;
    }

    // ----------------------------------------------------------- Visualization
    @GetMapping("/visualization")
    public String visualization(@RequestParam(defaultValue = "echarts") String engine, Model model) {
        model.addAttribute("active", "visualization");
        model.addAttribute("engine", engine);
        model.addAttribute("dashboard", analytics.dashboard());
        return "visualization";
    }

    @GetMapping(value = "/charts/{name}.png", produces = MediaType.IMAGE_PNG_VALUE)
    public ResponseEntity<byte[]> chart(@PathVariable String name) {
        Map<String, Object> dashboard = analytics.dashboard();
        byte[] png = switch (name) {
            case "genre-books" -> charts.genreBooksBar(castRows(dashboard.get("genreBooks")));
            case "genre-loans" -> charts.genreLoansPie(castRows(dashboard.get("genreLoans")));
            case "weekly-stock" -> charts.weeklyStockLines(castRows(dashboard.get("weeklyStock")));
            case "most-read" -> charts.mostReadBubbles(castRows(dashboard.get("mostRead")));
            case "gantt" -> charts.gantt(planner.schedule());
            default -> throw new IllegalArgumentException("Unknown chart: " + name);
        };
        return ResponseEntity.ok().contentType(MediaType.IMAGE_PNG).body(png);
    }

    @GetMapping(value = "/charts/gantt.svg", produces = "image/svg+xml")
    public ResponseEntity<String> ganttSvg() {
        return ResponseEntity.ok()
                .contentType(MediaType.valueOf("image/svg+xml"))
                .body(charts.ganttSvg(planner.schedule()));
    }

    // -------------------------------------------------------------- Analytics
    @GetMapping("/analytics")
    public String analytics(Model model) {
        model.addAttribute("active", "analytics");
        model.addAttribute("summary", analytics.summary());
        model.addAttribute("monthly", analytics.monthlyCirculation());
        model.addAttribute("aging", analytics.overdueAging());
        model.addAttribute("pareto", analytics.demandPareto());
        model.addAttribute("genre", analytics.genrePerformance());
        model.addAttribute("segments", analytics.memberSegmentation());
        model.addAttribute("turnover", analytics.inventoryTurnover());

        MlService.KMeansResult clusters = MlService.clusterBorrowers(analytics.memberFeatures(), 3);
        List<Map<String, Object>> series = analytics.monthlyLoanSeries();
        List<String> months = series.stream().map(row -> (String) row.get("month")).toList();
        List<Double> loans = series.stream()
                .map(row -> ((Number) row.get("loans")).doubleValue()).toList();
        MlService.RegressionResult regression = MlService.linearRegression(loans, 3);
        List<MlService.AnomalyPoint> anomalies = MlService.detectAnomalies(months, loans, 1.5);

        List<String> extendedMonths = new ArrayList<>(months);
        if (!months.isEmpty()) {
            java.time.YearMonth last = java.time.YearMonth.parse(months.get(months.size() - 1));
            for (int offset = 1; offset <= 3; offset++) {
                extendedMonths.add(last.plusMonths(offset).toString());
            }
        }
        List<Double> trend = new ArrayList<>();
        for (int i = 0; i < extendedMonths.size(); i++) {
            trend.add(Math.round((regression.intercept() + regression.slope() * i) * 10) / 10.0);
        }

        model.addAttribute("clusters", clusters);
        model.addAttribute("regression", regression);
        model.addAttribute("anomalies", anomalies);
        model.addAttribute("months", months);
        model.addAttribute("loanValues", loans);
        model.addAttribute("forecastMonths", extendedMonths.subList(months.size(), extendedMonths.size()));
        model.addAttribute("trendMonths", extendedMonths);
        model.addAttribute("trend", trend);
        return "analytics";
    }

    // ------------------------------------------------------------ Borrow-Return
    @GetMapping("/borrow-return")
    public String borrowReturn(
            @RequestParam(required = false) Integer memberId,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String genre,
            @RequestParam(required = false) String publisher,
            @RequestParam(required = false) String year,
            @RequestParam(required = false) String notice,
            @RequestParam(required = false) Boolean noticeError,
            Model model) {
        List<Map<String, Object>> members = store.members();
        int selectedMember = memberId != null ? memberId
                : members.isEmpty() ? 0 : ((Number) members.get(0).get("member_id")).intValue();
        Map<String, Object> profile = store.memberProfile(selectedMember);

        String genreFilter = genre == null ? "All categories" : genre;
        String publisherFilter = publisher == null ? "All publishers" : publisher;
        String yearFilter = year == null ? "All years" : year;
        String searchText = search == null ? "" : search;

        List<Map<String, Object>> bookRows = store.books();
        for (Map<String, Object> book : bookRows) {
            book.put("fee", ComputeService.rentalFee(((Number) book.get("pages")).intValue()));
        }
        List<String> genres = bookRows.stream().map(b -> (String) b.get("genre")).distinct().sorted().toList();
        List<String> publishers = bookRows.stream().map(b -> (String) b.get("publisher")).distinct().sorted().toList();

        String needle = searchText.trim().toLowerCase();
        List<Map<String, Object>> filtered = bookRows.stream().filter(book -> {
            if (!"All categories".equals(genreFilter) && !genreFilter.equals(book.get("genre"))) return false;
            if (!"All publishers".equals(publisherFilter) && !publisherFilter.equals(book.get("publisher"))) return false;
            if (!yearMatches(((Number) book.get("published")).intValue(), yearFilter)) return false;
            if (needle.isEmpty()) return true;
            String haystack = (book.get("title") + " " + book.get("author") + " " + book.get("genre") + " "
                    + book.get("publisher") + " " + book.get("isbn") + " " + book.get("published")).toLowerCase();
            return haystack.contains(needle);
        }).toList();
        Map<String, List<Map<String, Object>>> grouped = filtered.stream()
                .collect(Collectors.groupingBy(b -> (String) b.get("genre"), TreeMap::new, Collectors.toList()));

        model.addAttribute("active", "borrow");
        model.addAttribute("members", members);
        model.addAttribute("memberId", selectedMember);
        model.addAttribute("profile", profile);
        model.addAttribute("activeLoans", store.activeLoans(selectedMember));
        model.addAttribute("recentReturns", store.recentReturns(selectedMember, 6));
        model.addAttribute("genres", genres);
        model.addAttribute("publishers", publishers);
        model.addAttribute("yearOptions", List.of("All years", "2020 and later", "2000 - 2019", "1980 - 1999", "Before 1980"));
        model.addAttribute("filteredBooks", filtered);
        model.addAttribute("groupedBooks", grouped);
        model.addAttribute("search", searchText);
        model.addAttribute("genreFilter", genreFilter);
        model.addAttribute("publisherFilter", publisherFilter);
        model.addAttribute("yearFilter", yearFilter);
        model.addAttribute("filtersActive", !searchText.isEmpty()
                || !"All categories".equals(genreFilter)
                || !"All publishers".equals(publisherFilter)
                || !"All years".equals(yearFilter));
        model.addAttribute("notice", notice);
        model.addAttribute("noticeError", noticeError != null && noticeError);
        model.addAttribute("finePerDay", LibraryStore.FINE_PER_DAY);

        if (!profile.isEmpty()) {
            ComputeService.Reputation reputation = ComputeService.scoreRisk(
                    number(profile.get("overdue_loans")),
                    number(profile.get("late_returns")),
                    number(profile.get("returned_loans")),
                    decimal(profile.get("avg_days_late")),
                    decimal(profile.get("fine_due")));
            model.addAttribute("reputation", reputation);
            model.addAttribute("reputationColor", switch (reputation.band()) {
                case "high" -> "#ef4444";
                case "watch" -> "#f97316";
                case "good" -> "#eab308";
                default -> "#22c55e";
            });
        }
        return "borrow";
    }

    private static boolean yearMatches(int published, String filter) {
        return switch (filter) {
            case "2020 and later" -> published >= 2020;
            case "2000 - 2019" -> published >= 2000 && published < 2020;
            case "1980 - 1999" -> published >= 1980 && published < 2000;
            case "Before 1980" -> published < 1980;
            default -> true;
        };
    }

    @PostMapping("/borrow/rent")
    public String rent(@RequestParam int memberId, @RequestParam(defaultValue = "14") int days,
                       @RequestParam(defaultValue = "false") boolean paid,
                       @RequestParam(defaultValue = "Card") String paymentMethod,
                       @RequestParam(required = false) List<Integer> bookIds) {
        if (bookIds == null || bookIds.isEmpty()) {
            return "redirect:/borrow-return?memberId=" + memberId + "&notice=Select+at+least+one+book&noticeError=true";
        }
        if (!paid) {
            return "redirect:/borrow-return?memberId=" + memberId + "&notice=Collect+the+rental+fee+first&noticeError=true";
        }
        int count = store.rent(memberId, bookIds, days);
        return "redirect:/borrow-return?memberId=" + memberId
                + "&notice=Rented+" + count + "+book(s)+via+" + paymentMethod;
    }

    @PostMapping("/borrow/return")
    public String returnLoan(@RequestParam int memberId, @RequestParam int loanId,
                             @RequestParam(defaultValue = "false") boolean finePaid) {
        store.returnLoan(loanId, finePaid);
        return "redirect:/borrow-return?memberId=" + memberId + "&notice=Book+returned";
    }

    @PostMapping("/borrow/mark-paid")
    public String markPaid(@RequestParam int memberId, @RequestParam int loanId) {
        store.markFinePaid(loanId);
        return "redirect:/borrow-return?memberId=" + memberId + "&notice=Fine+marked+as+paid";
    }

    // -------------------------------------------------------- Digitization
    @GetMapping("/planner")
    public String planner(@RequestParam(defaultValue = "3") int scanners,
                          @RequestParam(defaultValue = "300") int speed,
                          @RequestParam(defaultValue = "priority") String rule,
                          @RequestParam(defaultValue = "echarts") String engine,
                          Model model) {
        planner.configure(scanners, speed, rule);
        ComputeService.Schedule schedule = planner.schedule();
        model.addAttribute("active", "planner");
        model.addAttribute("planner", planner);
        model.addAttribute("schedule", schedule);
        model.addAttribute("priorityLabels", ComputeService.PRIORITY_LABELS);
        model.addAttribute("lanes", schedule.loads().stream().map(ComputeService.ScannerLoad::name).toList());
        model.addAttribute("engine", "jfree".equals(engine) ? "jfree" : "echarts");
        return "planner";
    }

    @PostMapping("/planner/add")
    public String addJob(@RequestParam String title, @RequestParam int pages,
                         @RequestParam(defaultValue = "2") int priority) {
        planner.add(title, pages, priority);
        return "redirect:/planner";
    }

    @PostMapping("/planner/remove")
    public String removeJob(@RequestParam String jobId) {
        planner.remove(jobId);
        return "redirect:/planner";
    }

    @PostMapping("/planner/settings")
    public String plannerSettings(@RequestParam int scanners, @RequestParam int speed,
                                  @RequestParam String rule) {
        planner.configure(scanners, speed, rule);
        return "redirect:/planner";
    }

    // ---------------------------------------------------------------- helpers
    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> castRows(Object value) {
        return (List<Map<String, Object>>) value;
    }

    private static int number(Object value) {
        return value == null ? 0 : ((Number) value).intValue();
    }

    private static double decimal(Object value) {
        return value == null ? 0 : ((Number) value).doubleValue();
    }
}
