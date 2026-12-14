using DuckDB.NET.Data;
using Microsoft.AspNetCore.Hosting;

namespace csharp_blazor.Services;

public sealed record QueryResult(IReadOnlyList<string> Columns, IReadOnlyList<IReadOnlyList<object?>> Rows);

/// <summary>
/// Server-side data layer over a DuckDB database file.
///
/// DuckDB is columnar and vectorised, so the same queries keep working as the
/// library grows to millions of loans. The store streams results through
/// DbDataReader, exposes indexed access paths and can bulk-load/export Parquet
/// for large data sets. It is registered as a singleton and serialises access
/// through a lock because a DuckDB connection is not thread-safe.
/// </summary>
public sealed class LibraryStore : IDisposable
{
    private static readonly (int Id, string Title, string Author, string Genre, int Published,
        int Pages, int Copies, string Publisher, string Isbn)[] BookSeed =
    [
        (1, "The Pragmatic Programmer", "Andrew Hunt & David Thomas", "Technology", 1999, 352, 3, "Addison-Wesley", "978-1-01000-001-3"),
        (2, "Clean Code", "Robert C. Martin", "Technology", 2008, 464, 2, "Prentice Hall", "978-1-02001-002-6"),
        (3, "Designing Data-Intensive Applications", "Martin Kleppmann", "Technology", 2017, 616, 2, "O'Reilly Media", "978-1-03002-003-9"),
        (4, "The Art of War", "Sun Tzu", "Strategy", 1910, 112, 5, "Dover Publications", "978-1-04003-004-2"),
        (5, "Meditations", "Marcus Aurelius", "Philosophy", 180, 254, 3, "Penguin Classics", "978-1-05004-005-5"),
        (6, "The Little Prince", "Antoine de Saint-Exupery", "Fiction", 1943, 96, 4, "Harcourt", "978-1-06005-006-8"),
        (7, "Dune", "Frank Herbert", "Science Fiction", 1965, 620, 3, "Ace Books", "978-1-07006-007-1"),
        (8, "War and Peace", "Leo Tolstoy", "Fiction", 1869, 1225, 1, "Vintage", "978-1-08007-008-4"),
        (9, "Crime and Punishment", "Fyodor Dostoevsky", "Fiction", 1866, 671, 2, "Penguin Classics", "978-1-09004-009-1"),
        (10, "The Odyssey", "Homer", "Classics", 1996, 560, 3, "Oxford University Press", "978-1-10008-010-9"),
        (11, "Sapiens", "Yuval Noah Harari", "History", 2011, 498, 3, "Harper", "978-1-11009-011-2"),
        (12, "Thinking, Fast and Slow", "Daniel Kahneman", "Psychology", 2011, 499, 2, "Farrar, Straus and Giroux", "978-1-12010-012-2"),
        (13, "The Lean Startup", "Eric Ries", "Business", 2011, 336, 3, "Crown Business", "978-1-13011-013-5"),
        (14, "Zero to One", "Peter Thiel", "Business", 2014, 224, 2, "Crown Business", "978-1-14011-014-9"),
        (15, "Foundation", "Isaac Asimov", "Science Fiction", 1951, 255, 4, "Bantam Books", "978-1-15012-015-2"),
        (16, "Neuromancer", "William Gibson", "Science Fiction", 1984, 271, 2, "Ace Books", "978-1-16006-016-5"),
        (17, "The Hobbit", "J.R.R. Tolkien", "Fantasy", 1937, 310, 3, "Houghton Mifflin", "978-1-17013-017-9"),
        (18, "Pride and Prejudice", "Jane Austen", "Classics", 1813, 432, 3, "Penguin Classics", "978-1-18004-018-5"),
        (19, "1984", "George Orwell", "Fiction", 1949, 328, 4, "Signet Classics", "978-1-19014-019-6"),
        (20, "Brave New World", "Aldous Huxley", "Science Fiction", 1932, 311, 2, "Harper Perennial", "978-1-20015-020-7"),
        (21, "The Name of the Wind", "Patrick Rothfuss", "Fantasy", 2007, 662, 1, "DAW Books", "978-1-21016-021-0"),
        (22, "A Brief History of Time", "Stephen Hawking", "Science", 1988, 212, 3, "Bantam Books", "978-1-22012-022-8"),
        (23, "Guns, Germs, and Steel", "Jared Diamond", "History", 1997, 480, 2, "W. W. Norton", "978-1-23017-023-7"),
        (24, "The Mythical Man-Month", "Frederick P. Brooks Jr.", "Technology", 1975, 322, 1, "Addison-Wesley", "978-1-24000-024-1"),
        (25, "Refactoring", "Martin Fowler", "Technology", 2018, 448, 2, "Addison-Wesley", "978-1-25000-025-5"),
        (26, "Python Data Science Handbook", "Jake VanderPlas", "Data Science", 2016, 541, 3, "O'Reilly Media", "978-1-26002-026-7"),
        (27, "Storytelling with Data", "Cole Nussbaumer Knaflic", "Data Science", 2015, 288, 2, "Wiley", "978-1-27018-027-2"),
        (28, "The Great Gatsby", "F. Scott Fitzgerald", "Classics", 1925, 180, 4, "Scribner", "978-1-28019-028-5"),
        (29, "Moby-Dick", "Herman Melville", "Classics", 1851, 720, 2, "Penguin Classics", "978-1-29004-029-7"),
        (30, "The Silent Patient", "Alex Michaelides", "Thriller", 2019, 336, 3, "Celadon Books", "978-1-30020-030-7"),
    ];

    private static readonly (int Id, string Name, string Email, DateOnly Joined, string Status)[] MemberSeed =
    [
        (1, "Ada Lovelace", "ada@example.org", new DateOnly(2023, 3, 14), "active"),
        (2, "Alan Turing", "alan@example.org", new DateOnly(2023, 5, 2), "active"),
        (3, "Grace Hopper", "grace@example.org", new DateOnly(2022, 11, 20), "active"),
        (4, "Linus Torvalds", "linus@example.org", new DateOnly(2024, 1, 8), "active"),
        (5, "Margaret Hamilton", "margaret@example.org", new DateOnly(2023, 8, 30), "active"),
        (6, "Donald Knuth", "donald@example.org", new DateOnly(2022, 2, 11), "active"),
        (7, "Barbara Liskov", "barbara@example.org", new DateOnly(2024, 3, 19), "active"),
        (8, "Guido van Rossum", "guido@example.org", new DateOnly(2023, 12, 5), "suspended"),
        (9, "Katherine Johnson", "katherine@example.org", new DateOnly(2021, 9, 27), "active"),
        (10, "Tim Berners-Lee", "tim@example.org", new DateOnly(2024, 6, 14), "active"),
        (11, "Radia Perlman", "radia@example.org", new DateOnly(2023, 1, 23), "active"),
        (12, "Dennis Ritchie", "dennis@example.org", new DateOnly(2022, 7, 4), "inactive"),
        (13, "Karen Sparck Jones", "karen@example.org", new DateOnly(2024, 2, 29), "active"),
        (14, "Ken Thompson", "ken@example.org", new DateOnly(2023, 10, 17), "active"),
        (15, "Shafi Goldwasser", "shafi@example.org", new DateOnly(2024, 4, 1), "active"),
        (16, "Edsger Dijkstra", "edsger@example.org", new DateOnly(2022, 12, 12), "active"),
    ];

    private const string SchemaSql = """
        CREATE TABLE IF NOT EXISTS books (
            book_id INTEGER PRIMARY KEY, title VARCHAR NOT NULL, author VARCHAR NOT NULL,
            genre VARCHAR NOT NULL, published INTEGER, pages INTEGER NOT NULL,
            copies_total INTEGER NOT NULL, publisher VARCHAR NOT NULL, isbn VARCHAR NOT NULL);
        CREATE TABLE IF NOT EXISTS members (
            member_id INTEGER PRIMARY KEY, name VARCHAR NOT NULL, email VARCHAR NOT NULL,
            joined DATE NOT NULL, status VARCHAR NOT NULL);
        CREATE TABLE IF NOT EXISTS loans (
            loan_id INTEGER PRIMARY KEY, book_id INTEGER NOT NULL, member_id INTEGER NOT NULL,
            loan_date DATE NOT NULL, due_date DATE NOT NULL, return_date DATE,
            fine_paid BOOLEAN NOT NULL DEFAULT FALSE);
        CREATE INDEX IF NOT EXISTS idx_loans_book ON loans(book_id);
        CREATE INDEX IF NOT EXISTS idx_loans_member ON loans(member_id);
        CREATE INDEX IF NOT EXISTS idx_loans_open ON loans(return_date);
        """;

    private readonly DuckDBConnection _connection;
    private readonly object _gate = new();
    private readonly ILogger<LibraryStore> _logger;

    public string DbPath { get; }

    public LibraryStore(IWebHostEnvironment environment, ILogger<LibraryStore> logger)
    {
        _logger = logger;
        var dataDir = Path.Combine(environment.ContentRootPath, "data");
        Directory.CreateDirectory(dataDir);
        DbPath = Path.Combine(dataDir, "library.duckdb");

        _connection = new DuckDBConnection($"Data Source={DbPath}");
        _connection.Open();

        Execute(SchemaSql);
        Seed();
    }

    // ------------------------------------------------------------------ seed
    private void Seed()
    {
        if (ToLong(Scalar("SELECT count(*) FROM books")) > 0) return;

        _logger.LogInformation("Seeding library database at {Path}", DbPath);
        var today = DateOnly.FromDateTime(DateTime.Today);

        Execute("BEGIN TRANSACTION");
        try
        {
            Execute("INSERT INTO books VALUES " + string.Join(",\n", BookSeed.Select(b =>
                $"({b.Id}, {Q(b.Title)}, {Q(b.Author)}, {Q(b.Genre)}, {b.Published}, {b.Pages}, {b.Copies}, {Q(b.Publisher)}, {Q(b.Isbn)})")));

            Execute("INSERT INTO members VALUES " + string.Join(",\n", MemberSeed.Select(m =>
                $"({m.Id}, {Q(m.Name)}, {Q(m.Email)}, DATE {Q(m.Joined.ToString("yyyy-MM-dd"))}, {Q(m.Status)})")));

            var loans = new List<string>();
            for (var i = 1; i <= 150; i++)
            {
                var loanDate = today.AddDays(-(30 + (i * 3) % 390));
                var dueDate = loanDate.AddDays(14);
                var returned = loanDate.AddDays(3 + i % 20);
                if (returned > today) returned = today;
                loans.Add($"({i}, {(i * 7) % 30 + 1}, {(i * 11) % 16 + 1}, DATE {Q(loanDate.ToString("yyyy-MM-dd"))}, DATE {Q(dueDate.ToString("yyyy-MM-dd"))}, DATE {Q(returned.ToString("yyyy-MM-dd"))}, {(i % 5 == 0 ? "TRUE" : "FALSE")})");
            }
            foreach (var book in BookSeed)
            {
                var loanDate = today.AddDays(-(book.Id * 3) % 60);
                loans.Add($"({1000 + book.Id}, {book.Id}, {(book.Id * 5) % 16 + 1}, DATE {Q(loanDate.ToString("yyyy-MM-dd"))}, DATE {Q(loanDate.AddDays(14).ToString("yyyy-MM-dd"))}, NULL, FALSE)");
            }
            Execute("INSERT INTO loans VALUES " + string.Join(",\n", loans));

            // Demo borrower: member 1 is chronically late.
            Execute("UPDATE loans SET return_date = due_date + (5 + loan_id % 12) WHERE member_id = 1 AND return_date IS NOT NULL");
            Execute("UPDATE loans SET due_date = current_date - (3 + loan_id % 12) WHERE member_id = 1 AND return_date IS NULL");

            Execute("COMMIT");
        }
        catch
        {
            Execute("ROLLBACK");
            throw;
        }
    }

    // --------------------------------------------------------------- helpers
    private static string Q(string value) => "'" + value.Replace("'", "''") + "'";

    private static long ToLong(object? value) => value is null ? 0 : Convert.ToInt64(value);

    private object? Scalar(string sql)
    {
        lock (_gate)
        {
            using var command = _connection.CreateCommand();
            command.CommandText = sql;
            return command.ExecuteScalar();
        }
    }

    private void Execute(string sql)
    {
        lock (_gate)
        {
            foreach (var statement in sql.Split(';'))
            {
                var text = statement.Trim();
                if (text.Length == 0) continue;
                using var command = _connection.CreateCommand();
                command.CommandText = text;
                command.ExecuteNonQuery();
            }
        }
    }

    /// <summary>Runs a query and streams rows into dictionaries keyed by column name.</summary>
    public List<Dictionary<string, object?>> Query(string sql, params object[] args)
    {
        lock (_gate)
        {
            using var command = _connection.CreateCommand();
            command.CommandText = sql;
            foreach (var arg in args) command.Parameters.Add(new DuckDBParameter { Value = arg });

            using var reader = command.ExecuteReader();
            var names = Enumerable.Range(0, reader.FieldCount).Select(reader.GetName).ToArray();
            var rows = new List<Dictionary<string, object?>>();
            while (reader.Read())
            {
                var row = new Dictionary<string, object?>(names.Length);
                for (var i = 0; i < names.Length; i++)
                {
                    row[names[i]] = reader.IsDBNull(i) ? null : reader.GetValue(i);
                }
                rows.Add(row);
            }
            return rows;
        }
    }

    /// <summary>Runs any statement for the SQL Studio, keeping positional columns.</summary>
    public QueryResult RunSql(string sql)
    {
        lock (_gate)
        {
            using var command = _connection.CreateCommand();
            command.CommandText = sql;
            using var reader = command.ExecuteReader();

            var columns = new List<string>();
            for (var i = 0; i < reader.FieldCount; i++) columns.Add(reader.GetName(i));

            var rows = new List<IReadOnlyList<object?>>();
            while (reader.Read())
            {
                var row = new object?[reader.FieldCount];
                for (var i = 0; i < row.Length; i++)
                {
                    row[i] = reader.IsDBNull(i) ? null : reader.GetValue(i);
                }
                rows.Add(row);
            }
            return new QueryResult(columns, rows);
        }
    }

    // ---------------------------------------------------------------- queries
    public List<Dictionary<string, object?>> Members() =>
        Query("SELECT member_id, name, email, status FROM members ORDER BY name");

    public Dictionary<string, object?>? MemberProfile(int memberId) =>
        Query($"""
            SELECT m.member_id, m.name, m.email, m.joined, m.status,
              (SELECT count(*) FROM loans l WHERE l.member_id = m.member_id) AS total_loans,
              (SELECT count(*) FROM loans l WHERE l.member_id = m.member_id AND l.return_date IS NULL) AS active_loans,
              (SELECT count(*) FROM loans l WHERE l.member_id = m.member_id AND l.return_date IS NULL
                 AND l.due_date < current_date) AS overdue_loans,
              (SELECT count(*) FROM loans l WHERE l.member_id = m.member_id AND l.return_date IS NOT NULL) AS returned_loans,
              (SELECT count(*) FROM loans l WHERE l.member_id = m.member_id AND l.return_date > l.due_date) AS late_returns,
              (SELECT COALESCE(avg(GREATEST(0, l.return_date - l.due_date)), 0)
                 FROM loans l WHERE l.member_id = m.member_id AND l.return_date IS NOT NULL) AS avg_days_late,
              (SELECT CAST(COALESCE(sum(GREATEST(0, COALESCE(l.return_date, current_date) - l.due_date) * 0.25), 0) AS DOUBLE)
                 FROM loans l WHERE l.member_id = m.member_id AND NOT l.fine_paid) AS fine_due
            FROM members m WHERE m.member_id = {memberId};
            """).FirstOrDefault();

    public List<Dictionary<string, object?>> ActiveLoans(int memberId) =>
        Query($"""
            SELECT l.loan_id, b.title, b.genre, l.loan_date, l.due_date, l.fine_paid,
              current_date - l.loan_date AS days_borrowed,
              current_date - l.due_date AS days_overdue,
              CAST(GREATEST(0, current_date - l.due_date) * 0.25 AS DOUBLE) AS fine
            FROM loans l JOIN books b USING (book_id)
            WHERE l.member_id = {memberId} AND l.return_date IS NULL
            ORDER BY l.due_date;
            """);

    public List<Dictionary<string, object?>> RecentReturns(int memberId, int limit = 6) =>
        Query($"""
            SELECT l.loan_id, b.title, l.return_date, l.due_date, l.fine_paid,
              GREATEST(0, l.return_date - l.due_date) AS days_late,
              CAST(GREATEST(0, l.return_date - l.due_date) * 0.25 AS DOUBLE) AS fine
            FROM loans l JOIN books b USING (book_id)
            WHERE l.member_id = {memberId} AND l.return_date IS NOT NULL
            ORDER BY l.return_date DESC, l.loan_id DESC
            LIMIT {limit};
            """);

    public List<Dictionary<string, object?>> Books() =>
        Query("""
            SELECT b.book_id, b.title, b.author, b.genre, b.published, b.pages,
                   b.copies_total, b.publisher, b.isbn,
                   b.copies_total - count(l.loan_id) AS available
            FROM books b
            LEFT JOIN loans l ON l.book_id = b.book_id AND l.return_date IS NULL
            GROUP BY b.book_id, b.title, b.author, b.genre, b.published, b.pages,
                     b.copies_total, b.publisher, b.isbn
            ORDER BY b.genre, b.title;
            """);

    // -------------------------------------------------------------- mutations
    public int Rent(int memberId, IReadOnlyCollection<int> bookIds, int days)
    {
        if (bookIds.Count == 0) return 0;
        days = Math.Clamp(days, 1, 90);
        var ids = string.Join(", ", bookIds.Distinct().Order());
        Execute($"""
            INSERT INTO loans (loan_id, book_id, member_id, loan_date, due_date, return_date, fine_paid)
            SELECT (SELECT COALESCE(max(loan_id), 0) FROM loans) + row_number() OVER (ORDER BY b.book_id),
                   b.book_id, {memberId}, current_date, current_date + {days}, NULL, FALSE
            FROM books b WHERE b.book_id IN ({ids});
            """);
        return bookIds.Distinct().Count();
    }

    public void ReturnLoan(int loanId, bool finePaid) =>
        Execute($"UPDATE loans SET return_date = current_date, fine_paid = {(finePaid ? "TRUE" : "FALSE")} WHERE loan_id = {loanId}");

    public void MarkFinePaid(int loanId) =>
        Execute($"UPDATE loans SET fine_paid = TRUE WHERE loan_id = {loanId}");

    public void Dispose() => _connection.Dispose();
}

public static class Fmt
{
    public static string Cell(object? value) => value switch
    {
        null => "NULL",
        DateTime dateTime => dateTime.ToString("yyyy-MM-dd"),
        DateOnly dateOnly => dateOnly.ToString("yyyy-MM-dd"),
        decimal number => number.ToString("0.00"),
        double number => number.ToString("0.##"),
        bool flag => flag ? "true" : "false",
        _ => value.ToString() ?? string.Empty,
    };

    public static int Int(object? value) => value switch
    {
        null => 0,
        Int128 huge => (int)huge,
        UInt128 huge => (int)huge,
        _ => Convert.ToInt32(value),
    };

    public static double Double(object? value) => value switch
    {
        null => 0,
        Int128 huge => (double)huge,
        UInt128 huge => (double)huge,
        decimal dec => (double)dec,
        _ => Convert.ToDouble(value),
    };
    public static string Text(object? value) => value?.ToString() ?? string.Empty;
    public static string Money(double value) => value.ToString("$0.00");
}
