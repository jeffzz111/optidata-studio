export interface SchemaColumn {
  name: string
  type: string
}

export interface SchemaTable {
  table: string
  description: string
  columns: SchemaColumn[]
}

export interface ExampleQuery {
  label: string
  description: string
  sql: string
}

export const SEED_SQL = `
CREATE TABLE books (
  book_id INTEGER PRIMARY KEY,
  title VARCHAR NOT NULL,
  author VARCHAR NOT NULL,
  genre VARCHAR NOT NULL,
  published INTEGER,
  pages INTEGER NOT NULL,
  copies_total INTEGER NOT NULL,
  publisher VARCHAR NOT NULL,
  isbn VARCHAR NOT NULL
);

CREATE TABLE members (
  member_id INTEGER PRIMARY KEY,
  name VARCHAR NOT NULL,
  email VARCHAR NOT NULL,
  joined DATE NOT NULL,
  status VARCHAR NOT NULL
);

CREATE TABLE loans (
  loan_id INTEGER PRIMARY KEY,
  book_id INTEGER NOT NULL,
  member_id INTEGER NOT NULL,
  loan_date DATE NOT NULL,
  due_date DATE NOT NULL,
  return_date DATE,
  fine_paid BOOLEAN NOT NULL DEFAULT FALSE
);

INSERT INTO books VALUES
  (1, 'The Pragmatic Programmer', 'Andrew Hunt & David Thomas', 'Technology', 1999, 352, 3, 'Addison-Wesley', '978-1-01000-001-3'),
  (2, 'Clean Code', 'Robert C. Martin', 'Technology', 2008, 464, 2, 'Prentice Hall', '978-1-02001-002-6'),
  (3, 'Designing Data-Intensive Applications', 'Martin Kleppmann', 'Technology', 2017, 616, 2, 'O''Reilly Media', '978-1-03002-003-9'),
  (4, 'The Art of War', 'Sun Tzu', 'Strategy', 1910, 112, 5, 'Dover Publications', '978-1-04003-004-2'),
  (5, 'Meditations', 'Marcus Aurelius', 'Philosophy', 180, 254, 3, 'Penguin Classics', '978-1-05004-005-5'),
  (6, 'The Little Prince', 'Antoine de Saint-Exupery', 'Fiction', 1943, 96, 4, 'Harcourt', '978-1-06005-006-8'),
  (7, 'Dune', 'Frank Herbert', 'Science Fiction', 1965, 620, 3, 'Ace Books', '978-1-07006-007-1'),
  (8, 'War and Peace', 'Leo Tolstoy', 'Fiction', 1869, 1225, 1, 'Vintage', '978-1-08007-008-4'),
  (9, 'Crime and Punishment', 'Fyodor Dostoevsky', 'Fiction', 1866, 671, 2, 'Penguin Classics', '978-1-09004-009-1'),
  (10, 'The Odyssey', 'Homer', 'Classics', 1996, 560, 3, 'Oxford University Press', '978-1-10008-010-9'),
  (11, 'Sapiens', 'Yuval Noah Harari', 'History', 2011, 498, 3, 'Harper', '978-1-11009-011-2'),
  (12, 'Thinking, Fast and Slow', 'Daniel Kahneman', 'Psychology', 2011, 499, 2, 'Farrar, Straus and Giroux', '978-1-12010-012-2'),
  (13, 'The Lean Startup', 'Eric Ries', 'Business', 2011, 336, 3, 'Crown Business', '978-1-13011-013-5'),
  (14, 'Zero to One', 'Peter Thiel', 'Business', 2014, 224, 2, 'Crown Business', '978-1-14011-014-9'),
  (15, 'Foundation', 'Isaac Asimov', 'Science Fiction', 1951, 255, 4, 'Bantam Books', '978-1-15012-015-2'),
  (16, 'Neuromancer', 'William Gibson', 'Science Fiction', 1984, 271, 2, 'Ace Books', '978-1-16006-016-5'),
  (17, 'The Hobbit', 'J.R.R. Tolkien', 'Fantasy', 1937, 310, 3, 'Houghton Mifflin', '978-1-17013-017-9'),
  (18, 'Pride and Prejudice', 'Jane Austen', 'Classics', 1813, 432, 3, 'Penguin Classics', '978-1-18004-018-5'),
  (19, '1984', 'George Orwell', 'Fiction', 1949, 328, 4, 'Signet Classics', '978-1-19014-019-6'),
  (20, 'Brave New World', 'Aldous Huxley', 'Science Fiction', 1932, 311, 2, 'Harper Perennial', '978-1-20015-020-7'),
  (21, 'The Name of the Wind', 'Patrick Rothfuss', 'Fantasy', 2007, 662, 1, 'DAW Books', '978-1-21016-021-0'),
  (22, 'A Brief History of Time', 'Stephen Hawking', 'Science', 1988, 212, 3, 'Bantam Books', '978-1-22012-022-8'),
  (23, 'Guns, Germs, and Steel', 'Jared Diamond', 'History', 1997, 480, 2, 'W. W. Norton', '978-1-23017-023-7'),
  (24, 'The Mythical Man-Month', 'Frederick P. Brooks Jr.', 'Technology', 1975, 322, 1, 'Addison-Wesley', '978-1-24000-024-1'),
  (25, 'Refactoring', 'Martin Fowler', 'Technology', 2018, 448, 2, 'Addison-Wesley', '978-1-25000-025-5'),
  (26, 'Python Data Science Handbook', 'Jake VanderPlas', 'Data Science', 2016, 541, 3, 'O''Reilly Media', '978-1-26002-026-7'),
  (27, 'Storytelling with Data', 'Cole Nussbaumer Knaflic', 'Data Science', 2015, 288, 2, 'Wiley', '978-1-27018-027-2'),
  (28, 'The Great Gatsby', 'F. Scott Fitzgerald', 'Classics', 1925, 180, 4, 'Scribner', '978-1-28019-028-5'),
  (29, 'Moby-Dick', 'Herman Melville', 'Classics', 1851, 720, 2, 'Penguin Classics', '978-1-29004-029-7'),
  (30, 'The Silent Patient', 'Alex Michaelides', 'Thriller', 2019, 336, 3, 'Celadon Books', '978-1-30020-030-7');

INSERT INTO members VALUES
  (1, 'Ada Lovelace', 'ada@example.org', DATE '2023-03-14', 'active'),
  (2, 'Alan Turing', 'alan@example.org', DATE '2023-05-02', 'active'),
  (3, 'Grace Hopper', 'grace@example.org', DATE '2022-11-20', 'active'),
  (4, 'Linus Torvalds', 'linus@example.org', DATE '2024-01-08', 'active'),
  (5, 'Margaret Hamilton', 'margaret@example.org', DATE '2023-08-30', 'active'),
  (6, 'Donald Knuth', 'donald@example.org', DATE '2022-02-11', 'active'),
  (7, 'Barbara Liskov', 'barbara@example.org', DATE '2024-03-19', 'active'),
  (8, 'Guido van Rossum', 'guido@example.org', DATE '2023-12-05', 'suspended'),
  (9, 'Katherine Johnson', 'katherine@example.org', DATE '2021-09-27', 'active'),
  (10, 'Tim Berners-Lee', 'tim@example.org', DATE '2024-06-14', 'active'),
  (11, 'Radia Perlman', 'radia@example.org', DATE '2023-01-23', 'active'),
  (12, 'Dennis Ritchie', 'dennis@example.org', DATE '2022-07-04', 'inactive'),
  (13, 'Karen Sparck Jones', 'karen@example.org', DATE '2024-02-29', 'active'),
  (14, 'Ken Thompson', 'ken@example.org', DATE '2023-10-17', 'active'),
  (15, 'Shafi Goldwasser', 'shafi@example.org', DATE '2024-04-01', 'active'),
  (16, 'Edsger Dijkstra', 'edsger@example.org', DATE '2022-12-12', 'active');

-- 150 historical loans (all returned)
INSERT INTO loans (loan_id, book_id, member_id, loan_date, due_date, return_date, fine_paid)
SELECT
  CAST(i AS INTEGER) AS loan_id,
  CAST(((i * 7) % 30) + 1 AS INTEGER) AS book_id,
  CAST(((i * 11) % 16) + 1 AS INTEGER) AS member_id,
  CAST(current_date AS DATE) - CAST(30 + (i * 3) % 390 AS INTEGER) AS loan_date,
  CAST(current_date AS DATE) - CAST(30 + (i * 3) % 390 AS INTEGER) + 14 AS due_date,
  LEAST(
    CAST(current_date AS DATE),
    CAST(current_date AS DATE) - CAST(30 + (i * 3) % 390 AS INTEGER) + 3 + CAST(i % 20 AS INTEGER)
  ) AS return_date,
  (i % 5 = 0) AS fine_paid
FROM range(1, 151) AS t(i);

-- one still-active loan per book (return_date IS NULL)
INSERT INTO loans (loan_id, book_id, member_id, loan_date, due_date, return_date, fine_paid)
SELECT
  CAST(1000 + b.book_id AS INTEGER) AS loan_id,
  b.book_id,
  CAST(((b.book_id * 5) % 16) + 1 AS INTEGER) AS member_id,
  CAST(current_date AS DATE) - CAST((b.book_id * 3) % 60 AS INTEGER) AS loan_date,
  CAST(current_date AS DATE) - CAST((b.book_id * 3) % 60 AS INTEGER) + 14 AS due_date,
  NULL AS return_date,
  FALSE AS fine_paid
FROM books AS b;

-- Ada Lovelace (member 1) is the demo's high-risk borrower: chronically late.
UPDATE loans
SET return_date = due_date + CAST(5 + (loan_id % 12) AS INTEGER)
WHERE member_id = 1 AND return_date IS NOT NULL;

UPDATE loans
SET due_date = current_date - CAST(3 + (loan_id % 12) AS INTEGER)
WHERE member_id = 1 AND return_date IS NULL;
`

export const SCHEMA_OVERVIEW: SchemaTable[] = [
  {
    table: 'books',
    description: '30 titles with genre, page count and total copies',
    columns: [
      { name: 'book_id', type: 'INTEGER PK' },
      { name: 'title', type: 'VARCHAR' },
      { name: 'author', type: 'VARCHAR' },
      { name: 'genre', type: 'VARCHAR' },
      { name: 'published', type: 'INTEGER' },
      { name: 'pages', type: 'INTEGER' },
      { name: 'copies_total', type: 'INTEGER' },
      { name: 'publisher', type: 'VARCHAR' },
      { name: 'isbn', type: 'VARCHAR' },
    ],
  },
  {
    table: 'members',
    description: '16 library members',
    columns: [
      { name: 'member_id', type: 'INTEGER PK' },
      { name: 'name', type: 'VARCHAR' },
      { name: 'email', type: 'VARCHAR' },
      { name: 'joined', type: 'DATE' },
      { name: 'status', type: 'VARCHAR' },
    ],
  },
  {
    table: 'loans',
    description: '180 loans; return_date IS NULL means still on loan',
    columns: [
      { name: 'loan_id', type: 'INTEGER PK' },
      { name: 'book_id', type: 'INTEGER' },
      { name: 'member_id', type: 'INTEGER' },
      { name: 'loan_date', type: 'DATE' },
      { name: 'due_date', type: 'DATE' },
      { name: 'return_date', type: 'DATE nullable' },
      { name: 'fine_paid', type: 'BOOLEAN' },
    ],
  },
]

export const EXAMPLE_QUERIES: ExampleQuery[] = [
  {
    label: 'Active loans',
    description: 'Every book currently out, with borrower and due date',
    sql: `SELECT
  b.title,
  m.name AS member,
  l.loan_date,
  l.due_date,
  CASE WHEN l.due_date < current_date THEN 'OVERDUE' ELSE 'on time' END AS status
FROM loans l
JOIN books b USING (book_id)
JOIN members m USING (member_id)
WHERE l.return_date IS NULL
ORDER BY l.due_date
LIMIT 50;`,
  },
  {
    label: 'Most borrowed books',
    description: 'Top 10 titles by number of loans',
    sql: `SELECT b.title, b.author, count(*) AS times_borrowed
FROM loans l
JOIN books b USING (book_id)
GROUP BY b.book_id, b.title, b.author
ORDER BY times_borrowed DESC, b.title
LIMIT 10;`,
  },
  {
    label: 'Genre popularity',
    description: 'Share of all loans per genre',
    sql: `SELECT
  b.genre,
  count(*) AS loans,
  round(count(*) * 100.0 / sum(count(*)) OVER (), 1) AS pct
FROM loans l
JOIN books b USING (book_id)
GROUP BY b.genre
ORDER BY loans DESC;`,
  },
  {
    label: 'Overdue loans',
    description: 'Still out and past their due date',
    sql: `SELECT
  b.title,
  m.name AS member,
  l.due_date,
  current_date - l.due_date AS days_overdue
FROM loans l
JOIN books b USING (book_id)
JOIN members m USING (member_id)
WHERE l.return_date IS NULL AND l.due_date < current_date
ORDER BY days_overdue DESC;`,
  },
  {
    label: 'Loans per month',
    description: 'Loan volume over time',
    sql: `SELECT strftime(loan_date, '%Y-%m') AS month, count(*) AS loans
FROM loans
GROUP BY month
ORDER BY month;`,
  },
  {
    label: 'Unpaid fines',
    description: 'Loans with an outstanding late fee',
    sql: `SELECT
  b.title,
  m.name AS member,
  l.due_date,
  l.return_date,
  GREATEST(0, COALESCE(l.return_date, current_date) - l.due_date) * 0.25 AS fine,
  l.fine_paid
FROM loans l
JOIN books b USING (book_id)
JOIN members m USING (member_id)
WHERE GREATEST(0, COALESCE(l.return_date, current_date) - l.due_date) > 0
  AND NOT l.fine_paid
ORDER BY fine DESC;`,
  },
  {
    label: 'Books per publisher',
    description: 'Catalog size and average length per publishing house',
    sql: `SELECT
  publisher,
  count(*) AS titles,
  round(avg(pages)) AS avg_pages,
  min(published) AS oldest,
  max(published) AS newest
FROM books
GROUP BY publisher
ORDER BY titles DESC, publisher;`,
  },
  {
    label: 'Available copies',
    description: 'Copies on the shelf, per title',
    sql: `SELECT
  b.title,
  b.copies_total,
  count(l.loan_id) AS on_loan,
  b.copies_total - count(l.loan_id) AS available
FROM books b
LEFT JOIN loans l ON l.book_id = b.book_id AND l.return_date IS NULL
GROUP BY b.book_id, b.title, b.copies_total
ORDER BY available ASC, b.title
LIMIT 15;`,
  },
]
