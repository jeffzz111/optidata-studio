package com.optidata.db;

import org.springframework.stereotype.Component;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Server-side data layer over a DuckDB database.
 *
 * <p>DuckDB is columnar and vectorised, which keeps the same SQL fast as the
 * library grows. Access is serialised on one connection (DuckDB allows a single
 * writer); reads use streaming result sets and prepared statements.</p>
 */
@Component
public class LibraryStore {

    public static final double FINE_PER_DAY = 0.25;

    private record SeedBook(int id, String title, String author, String genre, int published,
                            int pages, int copies, String publisher, String isbn) {
    }

    private record SeedMember(int id, String name, String email, LocalDate joined, String status) {
    }

    private static final List<SeedBook> BOOKS = List.of(
            new SeedBook(1, "The Pragmatic Programmer", "Andrew Hunt & David Thomas", "Technology", 1999, 352, 3, "Addison-Wesley", "978-1-01000-001-3"),
            new SeedBook(2, "Clean Code", "Robert C. Martin", "Technology", 2008, 464, 2, "Prentice Hall", "978-1-02001-002-6"),
            new SeedBook(3, "Designing Data-Intensive Applications", "Martin Kleppmann", "Technology", 2017, 616, 2, "O'Reilly Media", "978-1-03002-003-9"),
            new SeedBook(4, "The Art of War", "Sun Tzu", "Strategy", 1910, 112, 5, "Dover Publications", "978-1-04003-004-2"),
            new SeedBook(5, "Meditations", "Marcus Aurelius", "Philosophy", 180, 254, 3, "Penguin Classics", "978-1-05004-005-5"),
            new SeedBook(6, "The Little Prince", "Antoine de Saint-Exupery", "Fiction", 1943, 96, 4, "Harcourt", "978-1-06005-006-8"),
            new SeedBook(7, "Dune", "Frank Herbert", "Science Fiction", 1965, 620, 3, "Ace Books", "978-1-07006-007-1"),
            new SeedBook(8, "War and Peace", "Leo Tolstoy", "Fiction", 1869, 1225, 1, "Vintage", "978-1-08007-008-4"),
            new SeedBook(9, "Crime and Punishment", "Fyodor Dostoevsky", "Fiction", 1866, 671, 2, "Penguin Classics", "978-1-09004-009-1"),
            new SeedBook(10, "The Odyssey", "Homer", "Classics", 1996, 560, 3, "Oxford University Press", "978-1-10008-010-9"),
            new SeedBook(11, "Sapiens", "Yuval Noah Harari", "History", 2011, 498, 3, "Harper", "978-1-11009-011-2"),
            new SeedBook(12, "Thinking, Fast and Slow", "Daniel Kahneman", "Psychology", 2011, 499, 2, "Farrar, Straus and Giroux", "978-1-12010-012-2"),
            new SeedBook(13, "The Lean Startup", "Eric Ries", "Business", 2011, 336, 3, "Crown Business", "978-1-13011-013-5"),
            new SeedBook(14, "Zero to One", "Peter Thiel", "Business", 2014, 224, 2, "Crown Business", "978-1-14011-014-9"),
            new SeedBook(15, "Foundation", "Isaac Asimov", "Science Fiction", 1951, 255, 4, "Bantam Books", "978-1-15012-015-2"),
            new SeedBook(16, "Neuromancer", "William Gibson", "Science Fiction", 1984, 271, 2, "Ace Books", "978-1-16006-016-5"),
            new SeedBook(17, "The Hobbit", "J.R.R. Tolkien", "Fantasy", 1937, 310, 3, "Houghton Mifflin", "978-1-17013-017-9"),
            new SeedBook(18, "Pride and Prejudice", "Jane Austen", "Classics", 1813, 432, 3, "Penguin Classics", "978-1-18004-018-5"),
            new SeedBook(19, "1984", "George Orwell", "Fiction", 1949, 328, 4, "Signet Classics", "978-1-19014-019-6"),
            new SeedBook(20, "Brave New World", "Aldous Huxley", "Science Fiction", 1932, 311, 2, "Harper Perennial", "978-1-20015-020-7"),
            new SeedBook(21, "The Name of the Wind", "Patrick Rothfuss", "Fantasy", 2007, 662, 1, "DAW Books", "978-1-21016-021-0"),
            new SeedBook(22, "A Brief History of Time", "Stephen Hawking", "Science", 1988, 212, 3, "Bantam Books", "978-1-22012-022-8"),
            new SeedBook(23, "Guns, Germs, and Steel", "Jared Diamond", "History", 1997, 480, 2, "W. W. Norton", "978-1-23017-023-7"),
            new SeedBook(24, "The Mythical Man-Month", "Frederick P. Brooks Jr.", "Technology", 1975, 322, 1, "Addison-Wesley", "978-1-24000-024-1"),
            new SeedBook(25, "Refactoring", "Martin Fowler", "Technology", 2018, 448, 2, "Addison-Wesley", "978-1-25000-025-5"),
            new SeedBook(26, "Python Data Science Handbook", "Jake VanderPlas", "Data Science", 2016, 541, 3, "O'Reilly Media", "978-1-26002-026-7"),
            new SeedBook(27, "Storytelling with Data", "Cole Nussbaumer Knaflic", "Data Science", 2015, 288, 2, "Wiley", "978-1-27018-027-2"),
            new SeedBook(28, "The Great Gatsby", "F. Scott Fitzgerald", "Classics", 1925, 180, 4, "Scribner", "978-1-28019-028-5"),
            new SeedBook(29, "Moby-Dick", "Herman Melville", "Classics", 1851, 720, 2, "Penguin Classics", "978-1-29004-029-7"),
            new SeedBook(30, "The Silent Patient", "Alex Michaelides", "Thriller", 2019, 336, 3, "Celadon Books", "978-1-30020-030-7")
    );

    private static final List<SeedMember> MEMBERS = List.of(
            new SeedMember(1, "Ada Lovelace", "ada@example.org", LocalDate.of(2023, 3, 14), "active"),
            new SeedMember(2, "Alan Turing", "alan@example.org", LocalDate.of(2023, 5, 2), "active"),
            new SeedMember(3, "Grace Hopper", "grace@example.org", LocalDate.of(2022, 11, 20), "active"),
            new SeedMember(4, "Linus Torvalds", "linus@example.org", LocalDate.of(2024, 1, 8), "active"),
            new SeedMember(5, "Margaret Hamilton", "margaret@example.org", LocalDate.of(2023, 8, 30), "active"),
            new SeedMember(6, "Donald Knuth", "donald@example.org", LocalDate.of(2022, 2, 11), "active"),
            new SeedMember(7, "Barbara Liskov", "barbara@example.org", LocalDate.of(2024, 3, 19), "active"),
            new SeedMember(8, "Guido van Rossum", "guido@example.org", LocalDate.of(2023, 12, 5), "suspended"),
            new SeedMember(9, "Katherine Johnson", "katherine@example.org", LocalDate.of(2021, 9, 27), "active"),
            new SeedMember(10, "Tim Berners-Lee", "tim@example.org", LocalDate.of(2024, 6, 14), "active"),
            new SeedMember(11, "Radia Perlman", "radia@example.org", LocalDate.of(2023, 1, 23), "active"),
            new SeedMember(12, "Dennis Ritchie", "dennis@example.org", LocalDate.of(2022, 7, 4), "inactive"),
            new SeedMember(13, "Karen Sparck Jones", "karen@example.org", LocalDate.of(2024, 2, 29), "active"),
            new SeedMember(14, "Ken Thompson", "ken@example.org", LocalDate.of(2023, 10, 17), "active"),
            new SeedMember(15, "Shafi Goldwasser", "shafi@example.org", LocalDate.of(2024, 4, 1), "active"),
            new SeedMember(16, "Edsger Dijkstra", "edsger@example.org", LocalDate.of(2022, 12, 12), "active")
    );

    private static final String SCHEMA = """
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

    private final Connection connection;
    private final Object lock = new Object();

    public LibraryStore() {
        try {
            Path dataDir = Path.of("data");
            Files.createDirectories(dataDir);
            Path dbPath = dataDir.resolve("library.duckdb").toAbsolutePath();
            connection = DriverManager.getConnection("jdbc:duckdb:" + dbPath);
            createSchema();
            seed();
        } catch (SQLException | IOException e) {
            throw new IllegalStateException("Cannot open the library database", e);
        }
    }

    private void createSchema() throws SQLException {
        try (var stmt = connection.createStatement()) {
            for (String statement : SCHEMA.split(";")) {
                if (!statement.isBlank()) {
                    stmt.execute(statement);
                }
            }
        }
    }

    private void seed() throws SQLException {
        long existing = count("SELECT count(*) FROM books");
        if (existing > 0) {
            return;
        }

        LocalDate today = LocalDate.now();
        connection.setAutoCommit(false);
        try {
            execute("DELETE FROM loans");
            execute("DELETE FROM members");
            execute("DELETE FROM books");

            try (PreparedStatement stmt = connection.prepareStatement(
                    "INSERT INTO books VALUES (?,?,?,?,?,?,?,?,?)")) {
                for (SeedBook book : BOOKS) {
                    stmt.setInt(1, book.id());
                    stmt.setString(2, book.title());
                    stmt.setString(3, book.author());
                    stmt.setString(4, book.genre());
                    stmt.setInt(5, book.published());
                    stmt.setInt(6, book.pages());
                    stmt.setInt(7, book.copies());
                    stmt.setString(8, book.publisher());
                    stmt.setString(9, book.isbn());
                    stmt.addBatch();
                }
                stmt.executeBatch();
            }

            try (PreparedStatement stmt = connection.prepareStatement(
                    "INSERT INTO members VALUES (?,?,?,?,?)")) {
                for (SeedMember member : MEMBERS) {
                    stmt.setInt(1, member.id());
                    stmt.setString(2, member.name());
                    stmt.setString(3, member.email());
                    stmt.setObject(4, member.joined());
                    stmt.setString(5, member.status());
                    stmt.addBatch();
                }
                stmt.executeBatch();
            }

            try (PreparedStatement stmt = connection.prepareStatement(
                    "INSERT INTO loans VALUES (?,?,?,?,?,?,?)")) {
                for (int i = 1; i <= 150; i++) {
                    LocalDate loanDate = today.minusDays(30 + (i * 3) % 390);
                    LocalDate dueDate = loanDate.plusDays(14);
                    LocalDate returned = loanDate.plusDays(3 + i % 20);
                    if (returned.isAfter(today)) {
                        returned = today;
                    }
                    stmt.setInt(1, i);
                    stmt.setInt(2, (i * 7) % 30 + 1);
                    stmt.setInt(3, (i * 11) % 16 + 1);
                    stmt.setObject(4, loanDate);
                    stmt.setObject(5, dueDate);
                    stmt.setObject(6, returned);
                    stmt.setBoolean(7, i % 5 == 0);
                    stmt.addBatch();
                }
                for (SeedBook book : BOOKS) {
                    LocalDate loanDate = today.minusDays((book.id() * 3) % 60);
                    stmt.setInt(1, 1000 + book.id());
                    stmt.setInt(2, book.id());
                    stmt.setInt(3, (book.id() * 5) % 16 + 1);
                    stmt.setObject(4, loanDate);
                    stmt.setObject(5, loanDate.plusDays(14));
                    stmt.setObject(6, null);
                    stmt.setBoolean(7, false);
                    stmt.addBatch();
                }
                stmt.executeBatch();
            }

            // Demo borrower: member 1 is chronically late.
            execute("UPDATE loans SET return_date = due_date + (5 + loan_id % 12) "
                    + "WHERE member_id = 1 AND return_date IS NOT NULL");
            execute("UPDATE loans SET due_date = current_date - (3 + loan_id % 12) "
                    + "WHERE member_id = 1 AND return_date IS NULL");

            connection.commit();
        } catch (SQLException e) {
            connection.rollback();
            throw e;
        } finally {
            connection.setAutoCommit(true);
        }
    }

    // ------------------------------------------------------------------ core
    public long count(String sql) {
        synchronized (lock) {
            try (var stmt = connection.createStatement(); ResultSet rs = stmt.executeQuery(sql)) {
                rs.next();
                return rs.getLong(1);
            } catch (SQLException e) {
                throw new IllegalStateException(e.getMessage(), e);
            }
        }
    }

    public void execute(String sql) {
        synchronized (lock) {
            try (var stmt = connection.createStatement()) {
                stmt.execute(sql);
            } catch (SQLException e) {
                throw new IllegalStateException(e.getMessage(), e);
            }
        }
    }

    /** Runs a read query and maps rows to column-name keyed maps. */
    public List<Map<String, Object>> query(String sql, Object... params) {
        synchronized (lock) {
            try (PreparedStatement stmt = connection.prepareStatement(sql)) {
                for (int i = 0; i < params.length; i++) {
                    stmt.setObject(i + 1, params[i]);
                }
                try (ResultSet rs = stmt.executeQuery()) {
                    ResultSetMetaData meta = rs.getMetaData();
                    int columnCount = meta.getColumnCount();
                    List<Map<String, Object>> rows = new ArrayList<>();
                    while (rs.next()) {
                        Map<String, Object> row = new LinkedHashMap<>();
                        for (int c = 1; c <= columnCount; c++) {
                            row.put(meta.getColumnLabel(c), normalize(rs.getObject(c)));
                        }
                        rows.add(row);
                    }
                    return rows;
                }
            } catch (SQLException e) {
                throw new IllegalStateException(e.getMessage(), e);
            }
        }
    }

    private static Object normalize(Object value) {
        if (value instanceof LocalDate date) return date.toString();
        if (value instanceof java.sql.Date date) return date.toLocalDate().toString();
        if (value instanceof BigDecimal decimal) return decimal.doubleValue();
        return value;
    }

    // --------------------------------------------------------------- queries
    public List<Map<String, Object>> members() {
        return query("SELECT member_id, name, email, status FROM members ORDER BY name");
    }

    public Map<String, Object> memberProfile(int memberId) {
        List<Map<String, Object>> rows = query("""
                SELECT m.member_id, m.name, m.email, m.joined, m.status,
                  (SELECT count(*) FROM loans l WHERE l.member_id = m.member_id) AS total_loans,
                  (SELECT count(*) FROM loans l WHERE l.member_id = m.member_id AND l.return_date IS NULL) AS active_loans,
                  (SELECT count(*) FROM loans l WHERE l.member_id = m.member_id AND l.return_date IS NULL
                     AND l.due_date < current_date) AS overdue_loans,
                  (SELECT count(*) FROM loans l WHERE l.member_id = m.member_id AND l.return_date IS NOT NULL) AS returned_loans,
                  (SELECT count(*) FROM loans l WHERE l.member_id = m.member_id AND l.return_date > l.due_date) AS late_returns,
                  (SELECT COALESCE(avg(GREATEST(0, l.return_date - l.due_date)), 0)
                     FROM loans l WHERE l.member_id = m.member_id AND l.return_date IS NOT NULL) AS avg_days_late,
                  (SELECT CAST(COALESCE(sum(GREATEST(0, COALESCE(l.return_date, current_date) - l.due_date) * ?), 0) AS DOUBLE)
                     FROM loans l WHERE l.member_id = m.member_id AND NOT l.fine_paid) AS fine_due
                FROM members m WHERE m.member_id = ?;
                """, FINE_PER_DAY, memberId);
        return rows.isEmpty() ? Map.of() : rows.get(0);
    }

    public List<Map<String, Object>> activeLoans(int memberId) {
        return query("""
                SELECT l.loan_id, b.title, b.genre, l.loan_date, l.due_date, l.fine_paid,
                  current_date - l.loan_date AS days_borrowed,
                  current_date - l.due_date AS days_overdue,
                  CAST(GREATEST(0, current_date - l.due_date) * ? AS DOUBLE) AS fine
                FROM loans l JOIN books b USING (book_id)
                WHERE l.member_id = ? AND l.return_date IS NULL
                ORDER BY l.due_date;
                """, FINE_PER_DAY, memberId);
    }

    public List<Map<String, Object>> recentReturns(int memberId, int limit) {
        return query("""
                SELECT l.loan_id, b.title, l.return_date, l.due_date, l.fine_paid,
                  GREATEST(0, l.return_date - l.due_date) AS days_late,
                  CAST(GREATEST(0, l.return_date - l.due_date) * ? AS DOUBLE) AS fine
                FROM loans l JOIN books b USING (book_id)
                WHERE l.member_id = ? AND l.return_date IS NOT NULL
                ORDER BY l.return_date DESC, l.loan_id DESC
                LIMIT ?;
                """, FINE_PER_DAY, memberId, limit);
    }

    public List<Map<String, Object>> books() {
        return query("""
                SELECT b.book_id, b.title, b.author, b.genre, b.published, b.pages,
                       b.copies_total, b.publisher, b.isbn,
                       b.copies_total - count(l.loan_id) AS available
                FROM books b
                LEFT JOIN loans l ON l.book_id = b.book_id AND l.return_date IS NULL
                GROUP BY b.book_id, b.title, b.author, b.genre, b.published, b.pages,
                         b.copies_total, b.publisher, b.isbn
                ORDER BY b.genre, b.title;
                """);
    }

    // ------------------------------------------------------------- mutations
    public int rent(int memberId, List<Integer> bookIds, int days) {
        if (bookIds.isEmpty()) {
            return 0;
        }
        int borrowDays = Math.max(1, Math.min(90, days));
        synchronized (lock) {
            try {
                long nextId = count("SELECT COALESCE(max(loan_id), 0) FROM loans");
                String placeholders = String.join(",", bookIds.stream().distinct().sorted()
                        .map(id -> String.valueOf(id)).toList());
                execute("""
                        INSERT INTO loans (loan_id, book_id, member_id, loan_date, due_date, return_date, fine_paid)
                        SELECT %d + row_number() OVER (ORDER BY b.book_id), b.book_id, %d,
                               current_date, current_date + %d, NULL, FALSE
                        FROM books b WHERE b.book_id IN (%s);
                        """.formatted(nextId, memberId, borrowDays, placeholders));
                return bookIds.stream().distinct().toList().size();
            } catch (IllegalStateException e) {
                throw new IllegalStateException("Rent failed: " + e.getMessage(), e);
            }
        }
    }

    public void returnLoan(int loanId, boolean finePaid) {
        execute("UPDATE loans SET return_date = current_date, fine_paid = "
                + (finePaid ? "TRUE" : "FALSE") + " WHERE loan_id = " + loanId);
    }

    public void markFinePaid(int loanId) {
        execute("UPDATE loans SET fine_paid = TRUE WHERE loan_id = " + loanId);
    }

    // ------------------------------------------------------------- ad-hoc SQL
    public Map<String, Object> runSql(String sql) {
        synchronized (lock) {
            try (var stmt = connection.createStatement()) {
                boolean hasResultSet = stmt.execute(sql);
                if (hasResultSet) {
                    try (ResultSet rs = stmt.getResultSet()) {
                        ResultSetMetaData meta = rs.getMetaData();
                        int columnCount = meta.getColumnCount();
                        List<String> columns = new ArrayList<>();
                        for (int c = 1; c <= columnCount; c++) {
                            columns.add(meta.getColumnLabel(c));
                        }
                        List<List<Object>> rows = new ArrayList<>();
                        while (rs.next()) {
                            List<Object> row = new ArrayList<>();
                            for (int c = 1; c <= columnCount; c++) {
                                row.add(normalize(rs.getObject(c)));
                            }
                            rows.add(row);
                        }
                        return Map.of("columns", columns, "rows", rows, "rowcount", rows.size());
                    }
                }
                return Map.of("columns", List.of(), "rows", List.of(), "rowcount", stmt.getUpdateCount());
            } catch (SQLException e) {
                throw new IllegalStateException(e.getMessage(), e);
            }
        }
    }
}
