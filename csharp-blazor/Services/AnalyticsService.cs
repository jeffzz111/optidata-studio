namespace csharp_blazor.Services;

/// <summary>
/// Analytical SQL layer over <see cref="LibraryStore"/>: CTEs, window
/// functions and segmentation, mirroring the analytical page of the demo.
/// </summary>
public sealed class AnalyticsService
{
    public const double FinePerDay = 0.25;

    private readonly LibraryStore _store;

    public AnalyticsService(LibraryStore store)
    {
        _store = store;
    }

    public Dictionary<string, object?> Summary() =>
        _store.Query("""
            SELECT
              (SELECT count(*) FROM loans) AS total_loans,
              (SELECT count(*) FROM loans WHERE return_date IS NULL) AS open_loans,
              (SELECT count(*) FROM loans WHERE return_date > due_date) AS late_returns,
              (SELECT count(*) FROM loans WHERE return_date IS NULL AND due_date < current_date) AS overdue_now,
              (SELECT round(avg(GREATEST(0, return_date - due_date)), 1)
                 FROM loans WHERE return_date IS NOT NULL) AS avg_days_late,
              (SELECT round(avg(return_date - loan_date), 1)
                 FROM loans WHERE return_date IS NOT NULL) AS avg_loan_days,
              (SELECT round(CAST(sum(GREATEST(0, COALESCE(return_date, current_date) - due_date) * 0.25) AS DOUBLE), 2)
                 FROM loans WHERE NOT fine_paid) AS outstanding_fines;
            """).FirstOrDefault() ?? new();

    public List<Dictionary<string, object?>> MonthlyCirculation() =>
        _store.Query("""
            WITH monthly AS (
              SELECT date_trunc('month', loan_date) AS month,
                     count(*) AS loans,
                     count(*) FILTER (WHERE return_date IS NOT NULL) AS returned,
                     avg(GREATEST(0, return_date - due_date)) AS avg_days_late
              FROM loans
              GROUP BY 1
            )
            SELECT strftime(month, '%Y-%m') AS month,
                   loans,
                   returned,
                   round(coalesce(avg_days_late, 0), 1) AS avg_days_late,
                   round(avg(loans) OVER (ORDER BY month ROWS BETWEEN 2 PRECEDING AND CURRENT ROW), 1)
                     AS moving_avg_3m
            FROM monthly
            ORDER BY month;
            """);

    public List<Dictionary<string, object?>> GenrePerformance() =>
        _store.Query("""
            WITH loan_stats AS (
              SELECT b.genre,
                     count(*) AS loans,
                     count(*) FILTER (WHERE l.return_date > l.due_date) AS late_returns,
                     count(*) FILTER (WHERE l.return_date IS NULL) AS active,
                     avg(GREATEST(0, l.return_date - l.due_date)) AS avg_days_late
              FROM loans l JOIN books b USING (book_id)
              GROUP BY b.genre
            ),
            stock AS (
              SELECT genre, sum(copies_total) AS copies FROM books GROUP BY genre
            )
            SELECT s.genre,
                   l.loans,
                   s.copies,
                   round(l.loans * 1.0 / s.copies, 2) AS turnover,
                   round(l.late_returns * 100.0 / l.loans, 1) AS late_pct,
                   round(coalesce(l.avg_days_late, 0), 1) AS avg_days_late,
                   l.active
            FROM loan_stats l JOIN stock s USING (genre)
            ORDER BY l.loans DESC, s.genre;
            """);

    public List<Dictionary<string, object?>> MemberSegmentation() =>
        _store.Query("""
            WITH activity AS (
              SELECT member_id,
                     max(loan_date) AS last_loan,
                     count(*) AS frequency,
                     count(*) FILTER (WHERE return_date IS NULL) AS open_loans
              FROM loans
              GROUP BY member_id
            ),
            scored AS (
              SELECT m.member_id,
                     m.name,
                     current_date - a.last_loan AS recency_days,
                     a.frequency,
                     a.open_loans,
                     4 - ntile(3) OVER (ORDER BY a.last_loan DESC) AS r_score,
                     4 - ntile(3) OVER (ORDER BY a.frequency) AS f_score
              FROM members m JOIN activity a USING (member_id)
            )
            SELECT member_id, name, recency_days, frequency, open_loans,
                   r_score, f_score, r_score + f_score AS rfm_score,
                   CASE
                     WHEN r_score + f_score >= 5 THEN 'Champion'
                     WHEN r_score + f_score >= 3 THEN 'Regular'
                     ELSE 'At risk'
                   END AS segment
            FROM scored
            ORDER BY rfm_score DESC, frequency DESC;
            """);

    public List<Dictionary<string, object?>> DemandPareto() =>
        _store.Query("""
            WITH per_book AS (
              SELECT b.title, count(*) AS loans
              FROM loans l JOIN books b USING (book_id)
              GROUP BY b.book_id, b.title
            ),
            ranked AS (
              SELECT title,
                     loans,
                     row_number() OVER (ORDER BY loans DESC) AS rank,
                     sum(loans) OVER (ORDER BY loans DESC ROWS UNBOUNDED PRECEDING) AS cumulative,
                     sum(loans) OVER () AS total
              FROM per_book
            )
            SELECT title, loans, rank, round(cumulative * 100.0 / total, 1) AS cumulative_pct
            FROM ranked
            ORDER BY rank;
            """);

    public List<Dictionary<string, object?>> OverdueAging() =>
        _store.Query("""
            WITH open_loans AS (
              SELECT current_date - due_date AS days_overdue
              FROM loans
              WHERE return_date IS NULL AND due_date < current_date
            )
            SELECT
              CASE
                WHEN days_overdue <= 7 THEN '1-7 days'
                WHEN days_overdue <= 30 THEN '8-30 days'
                WHEN days_overdue <= 90 THEN '31-90 days'
                ELSE '90+ days'
              END AS bucket,
              count(*) AS loans,
              max(days_overdue) AS worst_days,
              min(days_overdue) AS min_days
            FROM open_loans
            GROUP BY bucket
            ORDER BY min_days;
            """);

    public List<Dictionary<string, object?>> InventoryTurnover() =>
        _store.Query("""
            SELECT b.title,
                   b.genre,
                   b.copies_total,
                   count(l.loan_id) AS active,
                   round(count(l.loan_id) * 1.0 / b.copies_total, 2) AS utilisation
            FROM books b
            LEFT JOIN loans l ON l.book_id = b.book_id AND l.return_date IS NULL
            GROUP BY b.book_id, b.title, b.genre, b.copies_total
            ORDER BY utilisation DESC, b.title
            LIMIT 15;
            """);

    /// <summary>Per-member features for the ML clustering step.</summary>
    public List<MemberFeature> MemberFeatures() =>
        _store.Query($"""
            SELECT m.member_id, m.name,
                   count(l.loan_id) AS frequency,
                   current_date - max(l.loan_date) AS recency_days,
                   COALESCE(count(*) FILTER (WHERE l.return_date > l.due_date) * 1.0
                     / nullif(count(*) FILTER (WHERE l.return_date IS NOT NULL), 0), 0) AS late_ratio,
                   CAST(COALESCE(sum(GREATEST(0, COALESCE(l.return_date, current_date) - l.due_date) * {FinePerDay})
                     FILTER (WHERE NOT l.fine_paid), 0) AS DOUBLE) AS fine_due
            FROM members m
            LEFT JOIN loans l ON l.member_id = m.member_id
            GROUP BY m.member_id, m.name
            ORDER BY m.name;
            """)
            .Select(row => new MemberFeature(
                Fmt.Int(row["member_id"]),
                Fmt.Text(row["name"]),
                Fmt.Double(row["frequency"]),
                Fmt.Double(row["recency_days"]),
                Fmt.Double(row["late_ratio"]),
                Fmt.Double(row["fine_due"])))
            .ToList();

    /// <summary>Monthly loan counts for regression forecasting.</summary>
    public List<(string Month, double Loans)> MonthlyLoanSeries() =>
        _store.Query("""
            SELECT strftime(date_trunc('month', loan_date), '%Y-%m') AS month, count(*) AS loans
            FROM loans
            GROUP BY 1
            ORDER BY 1;
            """)
            .Select(row => (Fmt.Text(row["month"]), Fmt.Double(row["loans"])))
            .ToList();

    // ---------------------------------------------------- dashboard aggregates
    public Dictionary<string, object?> Totals() =>
        _store.Query("""
            SELECT (SELECT count(*) FROM books) AS books,
                   (SELECT count(*) FROM members) AS members,
                   (SELECT count(*) FROM loans) AS loans,
                   (SELECT count(*) FROM loans WHERE return_date IS NULL) AS active_loans;
            """).FirstOrDefault() ?? new();

    public List<Dictionary<string, object?>> GenreBooks() =>
        _store.Query("SELECT genre, count(*) AS books FROM books GROUP BY genre ORDER BY books DESC, genre");

    public List<Dictionary<string, object?>> GenreLoans() =>
        _store.Query("""
            SELECT b.genre, count(*) AS loans
            FROM loans l JOIN books b USING (book_id)
            GROUP BY b.genre ORDER BY loans DESC, b.genre;
            """);

    public List<Dictionary<string, object?>> MostRead() =>
        _store.Query("""
            SELECT b.title, b.genre, b.pages, count(*) AS times_borrowed
            FROM loans l JOIN books b USING (book_id)
            GROUP BY b.book_id, b.title, b.genre, b.pages
            ORDER BY times_borrowed DESC, b.title LIMIT 15;
            """);

    public List<Dictionary<string, object?>> WeeklyStock() =>
        _store.Query("""
            WITH weeks AS (
              SELECT CAST(date_trunc('week', current_date) AS DATE) - CAST(7 * i AS INTEGER) AS week_start
              FROM range(0, 27) t(i)
            )
            SELECT
              strftime(week_start, '%b %d') AS week,
              GREATEST((SELECT sum(copies_total) FROM books) - (
                SELECT count(*) FROM loans l
                WHERE l.loan_date < week_start + 7
                  AND (l.return_date IS NULL OR l.return_date >= week_start + 7)
              ), 0) AS available,
              (SELECT count(*) FROM loans l
                WHERE l.loan_date < week_start + 7
                  AND (l.return_date IS NULL OR l.return_date >= week_start + 7)) AS on_loan
            FROM weeks ORDER BY week_start;
            """);
}
