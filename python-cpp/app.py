"""OptiData Studio - Python (NiceGUI) + C++ demo application.

A browser/server app over a server-side DuckDB database. The C++ core
(cpp/core.exe) performs scheduling and reputation scoring.
"""

from __future__ import annotations

import html
import math
from datetime import date, timedelta
from typing import Any

from nicegui import ui

from analytics import run_analysis, summary_kpis
from core_bridge import reputation, schedule
from library_db import FINE_PER_DAY, LibraryStore

STORE = LibraryStore()
STORE.seed()

PRIORITY_LABELS = {1: 'Low', 2: 'Medium', 3: 'High'}
PRIORITY_COLORS = {1: '#3b82f6', 2: '#f59e0b', 3: '#ef4444'}
BAND_COLORS = {'excellent': '#22c55e', 'good': '#eab308', 'watch': '#f97316', 'high': '#ef4444'}
BAND_LABELS = {'excellent': 'Excellent standing', 'good': 'Good standing', 'watch': 'Watch list', 'high': 'High risk'}

DEFAULT_JOBS = [
    {'id': 'job-1', 'title': 'Meditations', 'pages': 254, 'priority': 2},
    {'id': 'job-2', 'title': 'The Art of War', 'pages': 112, 'priority': 3},
    {'id': 'job-3', 'title': 'Dune', 'pages': 620, 'priority': 2},
    {'id': 'job-4', 'title': 'War and Peace', 'pages': 1225, 'priority': 1},
    {'id': 'job-5', 'title': 'Clean Code', 'pages': 464, 'priority': 2},
    {'id': 'job-6', 'title': 'The Odyssey', 'pages': 560, 'priority': 1},
    {'id': 'job-7', 'title': 'Sapiens', 'pages': 498, 'priority': 2},
    {'id': 'job-8', 'title': 'Thinking, Fast and Slow', 'pages': 499, 'priority': 3},
    {'id': 'job-9', 'title': 'The Little Prince', 'pages': 96, 'priority': 1},
    {'id': 'job-10', 'title': 'Crime and Punishment', 'pages': 671, 'priority': 2},
]

EXAMPLE_QUERIES = [
    ('Active loans', 'Every book currently out, with borrower and due date',
     """SELECT b.title, m.name AS member, l.loan_date, l.due_date,
       CASE WHEN l.due_date < current_date THEN 'OVERDUE' ELSE 'on time' END AS status
FROM loans l
JOIN books b USING (book_id)
JOIN members m USING (member_id)
WHERE l.return_date IS NULL
ORDER BY l.due_date
LIMIT 50;"""),
    ('Most borrowed books', 'Top 10 titles by number of loans',
     """SELECT b.title, b.author, count(*) AS times_borrowed
FROM loans l JOIN books b USING (book_id)
GROUP BY b.book_id, b.title, b.author
ORDER BY times_borrowed DESC, b.title
LIMIT 10;"""),
    ('Genre popularity', 'Share of all loans per genre',
     """SELECT b.genre, count(*) AS loans,
  round(count(*) * 100.0 / sum(count(*)) OVER (), 1) AS pct
FROM loans l JOIN books b USING (book_id)
GROUP BY b.genre ORDER BY loans DESC;"""),
    ('Overdue loans', 'Still out and past their due date',
     """SELECT b.title, m.name AS member, l.due_date,
  current_date - l.due_date AS days_overdue
FROM loans l
JOIN books b USING (book_id)
JOIN members m USING (member_id)
WHERE l.return_date IS NULL AND l.due_date < current_date
ORDER BY days_overdue DESC;"""),
    ('Unpaid fines', 'Loans with an outstanding late fee',
     """SELECT b.title, m.name AS member, l.due_date, l.return_date,
  CAST(GREATEST(0, COALESCE(l.return_date, current_date) - l.due_date) * 0.25 AS DOUBLE) AS fine,
  l.fine_paid
FROM loans l
JOIN books b USING (book_id)
JOIN members m USING (member_id)
WHERE GREATEST(0, COALESCE(l.return_date, current_date) - l.due_date) > 0
  AND NOT l.fine_paid
ORDER BY fine DESC;"""),
    ('Books per publisher', 'Catalog size per publishing house',
     """SELECT publisher, count(*) AS titles, round(avg(pages)) AS avg_pages
FROM books GROUP BY publisher ORDER BY titles DESC, publisher;"""),
]

SCHEMA_OVERVIEW = [
    ('books', '30 titles with genre, publisher, ISBN and copies',
     [('book_id', 'INTEGER PK'), ('title', 'VARCHAR'), ('author', 'VARCHAR'), ('genre', 'VARCHAR'),
      ('published', 'INTEGER'), ('pages', 'INTEGER'), ('copies_total', 'INTEGER'),
      ('publisher', 'VARCHAR'), ('isbn', 'VARCHAR')]),
    ('members', '16 library members',
     [('member_id', 'INTEGER PK'), ('name', 'VARCHAR'), ('email', 'VARCHAR'),
      ('joined', 'DATE'), ('status', 'VARCHAR')]),
    ('loans', '180 loans; return_date NULL = on loan',
     [('loan_id', 'INTEGER PK'), ('book_id', 'INTEGER'), ('member_id', 'INTEGER'),
      ('loan_date', 'DATE'), ('due_date', 'DATE'), ('return_date', 'DATE nullable'),
      ('fine_paid', 'BOOLEAN')]),
]

YEAR_FILTERS = {
    'All years': lambda year: True,
    '2020 and later': lambda year: year >= 2020,
    '2000 - 2019': lambda year: 2000 <= year < 2020,
    '1980 - 1999': lambda year: 1980 <= year < 2000,
    'Before 1980': lambda year: year < 1980,
}

CSS = """
<style>
  body, .nicegui-content { background: #0a0a0a !important; color: #fafafa; }
  .q-drawer { background: #0d0d0d !important; border-right: 1px solid #262626; }
  .app-header { background: #0a0a0a !important; border-bottom: 1px solid #262626; }
  .brand-title { font-size: 15px; font-weight: 600; letter-spacing: -0.01em; }
  .brand-sub { font-size: 10px; text-transform: uppercase; letter-spacing: 0.18em; color: #a3a3a3; }
  .nav-section { font-size: 10px; text-transform: uppercase; letter-spacing: 0.18em; color: #737373; margin: 14px 0 4px 2px; }
  .nav-btn { width: 100%; justify-content: flex-start; color: #d4d4d4; font-size: 13px; border-radius: 8px; }
  .nav-btn:hover { background: #1a1a1a; }
  .nav-btn.active { background: #1f1f1f; color: #fff; }
  .page-title { font-size: 22px; font-weight: 600; letter-spacing: -0.02em; }
  .page-sub { font-size: 13px; color: #a3a3a3; }
  .panel { background: #0f0f0f; border: 1px solid #262626; border-radius: 12px; padding: 18px; width: 100%; }
  .panel-title { font-size: 14px; font-weight: 600; }
  .panel-sub { font-size: 12px; color: #a3a3a3; }
  .muted { color: #a3a3a3; }
  .mono { font-family: 'JetBrains Mono', Consolas, monospace; font-size: 12px; }
  .fs-10 { font-size: 10px; }
  .fs-11 { font-size: 11px; }
  .error-text { color: #f87171; font-size: 12px; white-space: pre-wrap; }
  .sql-editor textarea { font-family: 'JetBrains Mono', Consolas, monospace; font-size: 12px; min-height: 190px; }
  .tree-group { border: 1px solid #262626; border-radius: 8px; margin-bottom: 4px; width: 100%; }
  .tree-scroll { max-height: 430px; overflow-y: auto; gap: 4px; }
  .tree-row { padding: 4px 8px; border-bottom: 1px solid #1a1a1a; align-items: flex-start; flex-wrap: nowrap; }
  .tree-row:hover { background: #141414; }
  .tree-row.oos { opacity: 0.6; background: #111111; }
  .book-title { font-size: 13px; font-weight: 500; }
  .book-title.oos { color: #f87171; text-decoration: none; }
  .book-meta { font-size: 11px; color: #a3a3a3; }
  .table-wrap { overflow: auto; max-height: 420px; border: 1px solid #262626; border-radius: 8px; }
  .table-wrap table { width: 100%; border-collapse: collapse; font-family: 'JetBrains Mono', Consolas, monospace; font-size: 11px; }
  .table-wrap th { text-align: left; padding: 6px 10px; background: #111; color: #a3a3a3; border-bottom: 1px solid #262626; position: sticky; top: 0; white-space: nowrap; }
  .table-wrap td { padding: 5px 10px; border-bottom: 1px solid #1a1a1a; white-space: nowrap; }
  .kpi { background: #0f0f0f; border: 1px solid #262626; border-radius: 12px; padding: 14px 18px; min-width: 150px; }
  .kpi-value { font-size: 24px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .kpi-label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.12em; color: #a3a3a3; }
  .rep-bar { position: relative; width: 12px; height: 170px; border-radius: 999px;
    background: linear-gradient(to top, #22c55e, #eab308, #f97316, #ef4444); }
  .rep-marker { position: absolute; left: -6px; width: 24px; height: 3px; border-radius: 2px; background: #fafafa; }
  .badge-red { color: #f87171; border: 1px solid rgba(248, 113, 113, 0.4); background: rgba(248, 113, 113, 0.1); border-radius: 999px; padding: 1px 8px; font-size: 10px; }
  .badge-green { color: #4ade80; border: 1px solid rgba(74, 222, 128, 0.4); background: rgba(74, 222, 128, 0.1); border-radius: 999px; padding: 1px 8px; font-size: 10px; }
  .badge-grey { color: #a3a3a3; border: 1px solid #333; border-radius: 999px; padding: 1px 8px; font-size: 10px; }
  .gantt-row { display: flex; align-items: center; gap: 10px; margin-bottom: 6px; }
  .gantt-lane { width: 86px; font-size: 12px; color: #a3a3a3; flex-shrink: 0; }
  .gantt-track { position: relative; flex: 1; height: 32px; background: #141414; border-radius: 6px; overflow: hidden; }
  .gantt-bar { position: absolute; top: 4px; bottom: 4px; border-radius: 3px; font-size: 10px;
    color: #fff; padding: 0 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 24px; }
  .gantt-axis { display: flex; justify-content: space-between; margin-left: 96px; font-size: 10px; color: #737373; }
</style>
"""


# --------------------------------------------------------------------------- helpers
def panel(title: str, subtitle: str = ''):
    """Creates a styled card with a header. The card is returned un-entered so
    callers can do:  with panel(...) as card: ..."""
    card = ui.card().classes('panel')
    with card:
        ui.label(title).classes('panel-title')
        if subtitle:
            ui.label(subtitle).classes('panel-sub')
    return card




def money(value: float) -> str:
    return f'${float(value):.2f}'


def reputation_for(profile: dict[str, Any]):
    return reputation(
        profile['overdue_loans'],
        profile['late_returns'],
        profile['returned_loans'],
        profile['avg_days_late'],
        profile['fine_due'],
    )


def html_table(columns: list[str], rows: list[list[Any]]) -> str:
    head = ''.join(f'<th>{html.escape(str(column))}</th>' for column in columns)
    body = ''.join(
        '<tr>' + ''.join(f'<td>{html.escape("NULL" if value is None else str(value))}</td>' for value in row) + '</tr>'
        for row in rows
    )
    return f'<div class="table-wrap"><table><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table></div>'


def format_day(day: int) -> str:
    return f'Day {day}'


# --------------------------------------------------------------------------- app shell
@ui.page('/')
def index() -> None:
    ui.dark_mode(True)
    ui.add_head_html(CSS)

    view_state = {'name': 'sql'}

    with ui.header().classes('app-header'):
        with ui.row().classes('items-center gap-2'):
            ui.icon('menu_book').classes('text-xl')
            ui.label('OptiData Studio').classes('brand-title')
            ui.label('book-library demo').classes('brand-sub')

    drawer = ui.left_drawer(value=True).classes('app-drawer')
    content = ui.column().classes('w-full gap-4 p-6')

    def show(name: str) -> None:
        view_state['name'] = name
        content.clear()
        for button in nav_buttons:
            if button.text == VIEW_TITLES[name]:
                button.classes(add='active')
            else:
                button.classes(remove='active')
        with content:
            VIEWS[name]()

    with drawer:
        with ui.row().classes('items-center gap-2 px-2 py-3'):
            ui.icon('account_balance').classes('text-2xl')
            with ui.column().classes('gap-0'):
                ui.label('OptiData Studio').classes('brand-title')
                ui.label('book-library demo').classes('brand-sub')
        nav_buttons = []
        for section, items in (
            ('Data', [('sql', 'SQL Studio'), ('viz', 'VisualizationOfStatus')]),
            ('Analytics', [('analytics', 'Circulation Analytics')]),
            ('Circulation', [('borrow', 'Borrow-Return')]),
            ('Operations', [('planner', 'Digitization Planner')]),
        ):
            ui.label(section).classes('nav-section')
            for key, label in items:
                button = ui.button(label, on_click=lambda _, key=key: show(key)).props('flat no-caps').classes('nav-btn')
                nav_buttons.append(button)
        ui.space()
        with ui.row().classes('items-center gap-2 px-2 py-3'):
            ui.icon('circle', size='8px').classes('text-green-500')
            ui.label('in-browser compute · v0.1.0').classes('muted text-xs')

    show('sql')


VIEW_TITLES = {
    'sql': 'SQL Studio',
    'viz': 'VisualizationOfStatus',
    'analytics': 'Circulation Analytics',
    'borrow': 'Borrow-Return',
    'planner': 'Digitization Planner',
}


# --------------------------------------------------------------------------- SQL Studio
def sql_studio_view() -> None:
    ui.label('SQL Studio').classes('page-title')
    ui.label('A book-library dataset (books, members, loans) queried with DuckDB on the server.').classes('page-sub')
    sql_text = {'value': EXAMPLE_QUERIES[0][2]}

    with ui.row().classes('w-full items-start gap-4 flex-nowrap'):
        with ui.column().classes('flex-1 gap-4 min-w-0'):
            editor_card = panel('Query editor', 'Write SQL and run it against the seeded database.')
            with editor_card:
                editor = ui.textarea(value=sql_text['value']).props('outlined autogrow').classes('w-full sql-editor')
                editor.on_value_change(lambda event: sql_text.update(value=event.value))
                with ui.row().classes('items-center gap-3 pt-2'):
                    run_button = ui.button('Run query', icon='play_arrow').props('no-caps')
                    status = ui.label('').classes('muted text-xs')

            result_card = panel('Result', 'Run a query to see results.')
            with result_card:
                result_box = ui.column().classes('w-full')

        with ui.column().classes('gap-4').style('width: 380px'):
            examples_card = panel('Example queries', 'Click one to load it into the editor.')
            with examples_card:
                for label, description, query in EXAMPLE_QUERIES:
                    with ui.column().classes('gap-0 w-full'):
                        ui.button(label, on_click=lambda _, query=query: editor.set_value(query)).props('flat no-caps align=left').classes('w-full')
                        ui.label(description).classes('muted text-xs px-2')

            schema_card = panel('Schema', 'Tables seeded into DuckDB on load.')
            with schema_card:
                for table, description, columns in SCHEMA_OVERVIEW:
                    with ui.column().classes('gap-0 pb-3'):
                        with ui.row().classes('gap-2 items-baseline'):
                            ui.label(table).classes('mono font-bold')
                            ui.label(description).classes('muted fs-11')
                        for column, column_type in columns:
                            with ui.row().classes('justify-between w-full gap-2'):
                                ui.label(column).classes('mono')
                                ui.label(column_type).classes('mono muted')

    def run_query() -> None:
        try:
            result = STORE.run_sql(sql_text['value'])
            status.set_text(f"{result['rowcount']} rows")
            result_box.clear()
            with result_box:
                if result['columns']:
                    ui.html(html_table(result['columns'], result['rows'])).classes('w-full')
                else:
                    ui.label('Statement executed. No result set.').classes('muted text-sm')
        except Exception as exc:  # noqa: BLE001 - surfaced to the user
            result_box.clear()
            with result_box:
                ui.label(str(exc)).classes('error-text')

    run_button.on_click(run_query)


# --------------------------------------------------------------------------- Visualization
def visualization_view() -> None:
    ui.label('Visualization of Status').classes('page-title')
    ui.label('Live charts computed from the book-library database with DuckDB.').classes('page-sub')
    data = STORE.dashboard()
    totals = data['totals']

    with ui.row().classes('gap-3 flex-wrap'):
        for label, value in (
            ('Titles', totals['books']),
            ('Members', totals['members']),
            ('Loans', totals['loans']),
            ('Active loans', totals['active_loans']),
        ):
            with ui.column().classes('kpi gap-0'):
                ui.label(str(value)).classes('kpi-value')
                ui.label(label).classes('kpi-label')

    with ui.row().classes('w-full gap-4 flex-wrap items-stretch'):
        for title, subtitle, option in (
            (
                'Books by category',
                'Histogram of titles per genre',
                {
                    'grid': {'left': 8, 'right': 8, 'top': 16, 'bottom': 40, 'containLabel': True},
                    'tooltip': {'trigger': 'axis'},
                    'xAxis': {'type': 'category', 'data': [row['genre'] for row in data['genre_books']],
                              'axisLabel': {'rotate': 30, 'color': '#a3a3a3', 'fontSize': 10}},
                    'yAxis': {'type': 'value', 'axisLabel': {'color': '#a3a3a3'}, 'splitLine': {'lineStyle': {'color': '#1c1c1c'}}},
                    'series': [{'type': 'bar', 'barMaxWidth': 28, 'itemStyle': {'color': '#e5e5e5', 'borderRadius': [3, 3, 0, 0]},
                                'data': [row['books'] for row in data['genre_books']]}],
                },
            ),
            (
                'Rental frequency',
                'Share of loans per genre',
                {
                    'color': ['#fafafa', '#f59e0b', '#a3a3a3', '#737373', '#d4d4d4', '#525252', '#e5e5e5', '#8a8a8a', '#666666', '#bdbdbd', '#404040'],
                    'tooltip': {'trigger': 'item'},
                    'legend': {'bottom': 0, 'textStyle': {'color': '#a3a3a3', 'fontSize': 10}},
                    'series': [{'type': 'pie', 'radius': ['42%', '66%'], 'center': ['50%', '44%'],
                                'itemStyle': {'borderColor': '#0a0a0a', 'borderWidth': 2}, 'label': {'show': False},
                                'data': [{'name': row['genre'], 'value': row['loans']} for row in data['genre_loans']]}],
                },
            ),
            (
                'Stock level by week',
                'Available copies vs. copies on loan · last 27 weeks',
                {
                    'grid': {'left': 8, 'right': 12, 'top': 34, 'bottom': 8, 'containLabel': True},
                    'tooltip': {'trigger': 'axis'},
                    'legend': {'top': 0, 'right': 0, 'textStyle': {'color': '#a3a3a3', 'fontSize': 10}},
                    'xAxis': {'type': 'category', 'data': [row['week'] for row in data['weekly_stock']],
                              'axisLabel': {'color': '#a3a3a3', 'fontSize': 10}},
                    'yAxis': {'type': 'value', 'axisLabel': {'color': '#a3a3a3'}, 'splitLine': {'lineStyle': {'color': '#1c1c1c'}}},
                    'series': [
                        {'name': 'Available', 'type': 'line', 'smooth': True, 'symbol': 'none',
                         'data': [row['available'] for row in data['weekly_stock']],
                         'lineStyle': {'color': '#fafafa', 'width': 2}, 'areaStyle': {'color': 'rgba(250,250,250,0.08)'}},
                        {'name': 'On loan', 'type': 'line', 'smooth': True, 'symbol': 'none',
                         'data': [row['on_loan'] for row in data['weekly_stock']],
                         'lineStyle': {'color': '#f59e0b', 'width': 2}},
                    ],
                },
            ),
            (
                'Most read books',
                'Pages vs. loans · bubble size = number of loans',
                {
                    'grid': {'left': 8, 'right': 20, 'top': 24, 'bottom': 8, 'containLabel': True},
                    'tooltip': {'trigger': 'item'},
                    'xAxis': {'type': 'value', 'name': 'pages', 'axisLabel': {'color': '#a3a3a3'},
                              'splitLine': {'lineStyle': {'color': '#1c1c1c'}}},
                    'yAxis': {'type': 'value', 'name': 'loans', 'axisLabel': {'color': '#a3a3a3'},
                              'splitLine': {'lineStyle': {'color': '#1c1c1c'}}},
                    'series': [{
                        'type': 'scatter',
                        'data': [
                            {'name': row['title'], 'value': [row['pages'], row['times_borrowed']],
                             'symbolSize': max(12, math.sqrt(row['times_borrowed']) * 9),
                             'itemStyle': {'color': '#d4d4d4', 'opacity': 0.85}}
                            for row in data['most_read']
                        ],
                    }],
                },
            ),
        ):
            card = panel(title, subtitle)
            with card:
                ui.echart(option).style('width: 100%; height: 300px')


# --------------------------------------------------------------------------- Analytics
def analytics_view() -> None:
    ui.label('Circulation Analytics').classes('page-title')
    ui.label('SQL analytics over the server-side DuckDB database - CTEs, window functions and segmentation.').classes('page-sub')

    kpis = summary_kpis(STORE)
    with ui.row().classes('gap-3 flex-wrap'):
        for label, value in (
            ('Total loans', kpis.get('total_loans')),
            ('Open loans', kpis.get('open_loans')),
            ('Late returns', kpis.get('late_returns')),
            ('Overdue now', kpis.get('overdue_now')),
            ('Avg. loan days', kpis.get('avg_loan_days')),
            ('Fines outstanding', money(kpis.get('outstanding_fines') or 0)),
        ):
            with ui.column().classes('kpi gap-0'):
                ui.label(str(value)).classes('kpi-value')
                ui.label(label).classes('kpi-label')

    monthly = run_analysis(STORE, 'monthly')
    aging = run_analysis(STORE, 'aging')
    pareto = run_analysis(STORE, 'pareto')
    genre = run_analysis(STORE, 'genre')
    segments = run_analysis(STORE, 'rfm')
    turnover = run_analysis(STORE, 'turnover')

    def chart_card(title: str, subtitle: str, option: dict[str, Any]) -> None:
        card = panel(title, subtitle)
        with card:
            ui.echart(option).style('width: 100%; height: 280px')

    def table_card(title: str, subtitle: str, data: list[dict[str, Any]], keys: list[str]) -> None:
        card = panel(title, subtitle)
        with card:
            if data:
                ui.html(html_table(keys, [[row[key] for key in keys] for row in data])).classes('w-full')
            else:
                ui.label('No data yet.').classes('muted text-sm')

    with ui.row().classes('w-full gap-4 items-stretch flex-wrap'):
        with ui.column().classes('flex-1').style('min-width: 420px'):
            chart_card(
                'Monthly circulation',
                'Loans per month with a 3-month moving average',
                {
                    'grid': {'left': 8, 'right': 12, 'top': 34, 'bottom': 8, 'containLabel': True},
                    'tooltip': {'trigger': 'axis'},
                    'legend': {'top': 0, 'right': 0, 'textStyle': {'color': '#a3a3a3', 'fontSize': 10}},
                    'xAxis': {'type': 'category', 'data': [row['month'] for row in monthly],
                              'axisLabel': {'color': '#a3a3a3', 'fontSize': 10}},
                    'yAxis': {'type': 'value', 'axisLabel': {'color': '#a3a3a3'},
                              'splitLine': {'lineStyle': {'color': '#1c1c1c'}}},
                    'series': [
                        {'name': 'Loans', 'type': 'bar', 'itemStyle': {'color': '#e5e5e5'},
                         'data': [row['loans'] for row in monthly]},
                        {'name': '3-month avg', 'type': 'line', 'smooth': True, 'symbol': 'none',
                         'lineStyle': {'color': '#f59e0b', 'width': 2},
                         'data': [row['moving_avg_3m'] for row in monthly]},
                    ],
                },
            )
        with ui.column().classes('flex-1').style('min-width: 420px'):
            chart_card(
                'Overdue aging',
                'Open overdue loans by age bucket',
                {
                    'grid': {'left': 8, 'right': 12, 'top': 16, 'bottom': 8, 'containLabel': True},
                    'tooltip': {'trigger': 'axis'},
                    'xAxis': {'type': 'category', 'data': [row['bucket'] for row in aging],
                              'axisLabel': {'color': '#a3a3a3', 'fontSize': 10}},
                    'yAxis': {'type': 'value', 'axisLabel': {'color': '#a3a3a3'},
                              'splitLine': {'lineStyle': {'color': '#1c1c1c'}}},
                    'series': [{'type': 'bar', 'barMaxWidth': 40,
                                'itemStyle': {'color': '#ef4444', 'borderRadius': [3, 3, 0, 0]},
                                'data': [row['loans'] for row in aging]}],
                },
            )

    chart_card(
        'Demand Pareto',
        'Loan demand per title with the cumulative share',
        {
            'grid': {'left': 8, 'right': 16, 'top': 34, 'bottom': 8, 'containLabel': True},
            'tooltip': {'trigger': 'axis'},
            'legend': {'top': 0, 'right': 0, 'textStyle': {'color': '#a3a3a3', 'fontSize': 10}},
            'xAxis': {'type': 'category', 'data': [row['title'] for row in pareto],
                      'axisLabel': {'show': False}, 'axisTick': {'show': False}},
            'yAxis': [
                {'type': 'value', 'axisLabel': {'color': '#a3a3a3'},
                 'splitLine': {'lineStyle': {'color': '#1c1c1c'}}},
                {'type': 'value', 'max': 100, 'axisLabel': {'color': '#a3a3a3', 'formatter': '{value}%'},
                 'splitLine': {'show': False}},
            ],
            'series': [
                {'name': 'Loans', 'type': 'bar', 'itemStyle': {'color': '#737373'},
                 'data': [row['loans'] for row in pareto]},
                {'name': 'Cumulative %', 'type': 'line', 'yAxisIndex': 1, 'smooth': True, 'symbol': 'none',
                 'lineStyle': {'color': '#fafafa', 'width': 2},
                 'data': [row['cumulative_pct'] for row in pareto]},
            ],
        },
    )

    with ui.row().classes('w-full gap-4 items-start flex-wrap'):
        with ui.column().classes('flex-1').style('min-width: 420px'):
            table_card(
                'Genre performance',
                'Loans, lateness and turnover per genre',
                genre,
                ['genre', 'loans', 'copies', 'turnover', 'late_pct', 'avg_days_late', 'active'],
            )
        with ui.column().classes('flex-1').style('min-width: 420px'):
            table_card(
                'Member segmentation',
                'RFM-style borrower segments',
                segments,
                ['name', 'recency_days', 'frequency', 'open_loans', 'rfm_score', 'segment'],
            )
    with ui.row().classes('w-full gap-4 items-start flex-wrap'):
        with ui.column().classes('flex-1').style('min-width: 420px'):
            table_card(
                'Inventory turnover',
                'Copy utilisation per title',
                turnover,
                ['title', 'genre', 'copies_total', 'active', 'utilisation'],
            )


# --------------------------------------------------------------------------- Borrow-Return
def borrow_return_view() -> None:
    ui.label('Borrow & Return').classes('page-title')
    ui.label('Check out requested titles, collect rental fees and process returns.').classes('page-sub')

    members = STORE.members()
    member_options = {str(member['member_id']): member['name'] for member in members}
    state: dict[str, Any] = {
        'member_id': members[0]['member_id'] if members else None,
        'selected': set(),
        'paid': False,
    }

    with ui.row().classes('items-center gap-3'):
        ui.icon('person').classes('muted')
        member_select = ui.select(member_options, value=str(state['member_id']), label='Borrower').classes('w-64')

    profile_row = ui.row().classes('w-full gap-4 items-stretch flex-wrap')
    reputation_card = ui.column().classes('w-full')
    tree_box = ui.column().classes('w-full')
    checkout_box = ui.column().classes('w-full')
    loans_box = ui.column().classes('w-full')
    returns_box = ui.column().classes('w-full')

    filter_state = {'search': '', 'genre': 'All categories', 'publisher': 'All publishers', 'year': 'All years'}

    def toggle_book(book_id: int, checked: bool) -> None:
        if checked:
            state['selected'].add(book_id)
        else:
            state['selected'].discard(book_id)
        render_checkout()
        render_tree_counts()

    genre_count_labels: dict[str, Any] = {}

    def render_tree_counts() -> None:
        for genre, label in genre_count_labels.items():
            total = len([book for book in STORE.books() if book['genre'] == genre])
            selected = len([book_id for book_id in state['selected'] if book_in_genre(book_id, genre)])
            label.set_text(f'{selected}/{total}')

    books_cache: dict[int, dict[str, Any]] = {}

    def book_in_genre(book_id: int, genre: str) -> bool:
        book = books_cache.get(book_id)
        return bool(book and book['genre'] == genre)

    def render_profile() -> None:
        profile_row.clear()
        reputation_card.clear()
        if state['member_id'] is None:
            return
        profile = STORE.member_profile(state['member_id'])
        if profile is None:
            return
        rep = reputation_for(profile)
        color = BAND_COLORS[rep.band]

        with profile_row:
            with ui.card().classes('panel flex-1').style('min-width: 320px'):
                with ui.row().classes('items-center gap-3'):
                    with ui.element('div').classes('flex items-center justify-center rounded-full').style(
                        'width: 48px; height: 48px; background: #262626; font-weight: 600; font-size: 15px'
                    ):
                        ui.label(''.join(part[0] for part in profile['name'].split()[:2]).upper())
                    with ui.column().classes('gap-0'):
                        with ui.row().classes('items-center gap-2'):
                            ui.label(profile['name']).classes('font-semibold')
                            ui.label(profile['status']).classes('badge-grey')
                        ui.label(profile['email']).classes('muted text-xs')
                        ui.label(f"Member since {profile['joined']}").classes('muted text-xs')
                ui.separator()
                with ui.row().classes('gap-2 flex-wrap'):
                    for label, value, danger in (
                        ('Active loans', profile['active_loans'], False),
                        ('Overdue', profile['overdue_loans'], profile['overdue_loans'] > 0),
                        ('Total loans', profile['total_loans'], False),
                        ('Fines due', money(profile['fine_due']), profile['fine_due'] > 0),
                    ):
                        with ui.column().classes('kpi gap-0 py-2').style('min-width: 110px'):
                            ui.label(str(value)).classes('text-lg font-semibold' + (' text-red-400' if danger else ''))
                            ui.label(label).classes('kpi-label')

        with reputation_card:
            with ui.card().classes('panel w-full'):
                with ui.row().classes('w-full items-start justify-between'):
                    with ui.column().classes('gap-0'):
                        ui.label('Borrower reputation').classes('panel-title')
                        ui.label('Risk from overdue loans, late returns and unpaid fines.').classes('panel-sub')
                    ui.icon('shield').classes('muted')
                with ui.row().classes('items-center gap-6 pt-2'):
                    with ui.column().classes('items-center gap-1'):
                        ui.label('High').classes('fs-10 muted')
                        with ui.element('div').classes('rep-bar'):
                            ui.element('div').classes('rep-marker').style(f'bottom: {rep.risk}%')
                        ui.label('Low').classes('fs-10 muted')
                    with ui.column().classes('gap-2 flex-1'):
                        with ui.row().classes('items-center gap-2'):
                            ui.element('div').classes('h-2.5 w-2.5 rounded-full').style(f'background: {color}')
                            ui.label(BAND_LABELS[rep.band]).classes('text-sm font-semibold').style(f'color: {color}')
                        with ui.row().classes('items-baseline gap-1'):
                            ui.label(str(rep.risk)).classes('text-3xl font-semibold').style(f'color: {color}')
                            ui.label('/ 100 risk').classes('muted text-xs')
                        ui.label(f'Credit standing: {100 - rep.risk} / 100').classes('muted text-xs')
                        with ui.row().classes('gap-2 flex-wrap'):
                            for label, value in (
                                ('Late returns', f"{profile['late_returns']} of {profile['returned_loans']}"),
                                ('Avg. days late', f"{profile['avg_days_late']:.1f}"),
                                ('Overdue now', str(profile['overdue_loans'])),
                                ('Unpaid fines', money(profile['fine_due'])),
                            ):
                                with ui.column().classes('kpi gap-0 py-1 px-3').style('min-width: 112px'):
                                    ui.label(value).classes('text-sm font-medium')
                                    ui.label(label).classes('kpi-label')

    def filters_active() -> bool:
        return (
            bool(filter_state['search'])
            or filter_state['genre'] != 'All categories'
            or filter_state['publisher'] != 'All publishers'
            or filter_state['year'] != 'All years'
        )

    def render_tree() -> None:
        tree_box.clear()
        genre_count_labels.clear()
        books = STORE.books()
        books_cache.update({book['book_id']: book for book in books})
        genres = sorted({book['genre'] for book in books})
        publishers = sorted({book['publisher'] for book in books})
        genres_available = ['All categories', *genres]
        publishers_available = ['All publishers', *publishers]

        year_matcher = YEAR_FILTERS[filter_state['year']]
        needle = filter_state['search'].strip().lower()
        filtered = [
            book for book in books
            if (filter_state['genre'] == 'All categories' or book['genre'] == filter_state['genre'])
            and (filter_state['publisher'] == 'All publishers' or book['publisher'] == filter_state['publisher'])
            and year_matcher(book['published'])
            and (
                not needle
                or needle in ' '.join(
                    str(book[key]) for key in ('title', 'author', 'genre', 'publisher', 'isbn', 'published')
                ).lower()
            )
        ]

        with tree_box:
            card = panel('Requested books', 'Ask for titles, categories, publishers, publication years or ISBNs.')
            with card:
                with ui.row().classes('w-full gap-2 flex-wrap'):
                    search_input = ui.input(placeholder='Search by book name, author, category, publisher, year or ISBN…',
                                            value=filter_state['search']).props('outlined dense clearable').classes('flex-1').style('min-width: 260px')

                    def on_search(event) -> None:
                        filter_state['search'] = event.value or ''
                        render_tree()

                    search_input.on_value_change(on_search)
                    genre_select = ui.select(genres_available, value=filter_state['genre'], label='Category').props('outlined dense').classes('w-44')
                    genre_select.on_value_change(lambda event: (filter_state.__setitem__('genre', event.value), render_tree()))
                    publisher_select = ui.select(publishers_available, value=filter_state['publisher'], label='Publisher').props('outlined dense').classes('w-56')
                    publisher_select.on_value_change(lambda event: (filter_state.__setitem__('publisher', event.value), render_tree()))
                    year_select = ui.select(list(YEAR_FILTERS), value=filter_state['year'], label='Publication year').props('outlined dense').classes('w-44')
                    year_select.on_value_change(lambda event: (filter_state.__setitem__('year', event.value), render_tree()))

                with ui.row().classes('w-full justify-between items-center'):
                    ui.label(f'{len(filtered)} title(s) match the request').classes('muted text-xs')
                    if filters_active():
                        def reset_filters() -> None:
                            filter_state.update({'search': '', 'genre': 'All categories',
                                                 'publisher': 'All publishers', 'year': 'All years'})
                            render_tree()
                        ui.button('Reset filters', on_click=reset_filters).props('flat dense no-caps').classes('text-xs')

                if not filtered:
                    ui.label('No books match this request.').classes('muted text-sm w-full text-center py-6')
                else:
                    grouped: dict[str, list[dict[str, Any]]] = {}
                    for book in filtered:
                        grouped.setdefault(book['genre'], []).append(book)
                    with ui.column().classes('w-full tree-scroll'):
                        for genre in sorted(grouped):
                            items = grouped[genre]
                            with ui.expansion(genre, value=True).classes('tree-group'):
                                count_label = ui.label('').classes('muted fs-11')
                                genre_count_labels[genre] = count_label
                                for book in items:
                                    out_of_stock = book['available'] <= 0
                                    with ui.row().classes('tree-row' + (' oos' if out_of_stock else '')):
                                        ui.checkbox(value=book['book_id'] in state['selected'],
                                                    on_change=lambda event, book=book: toggle_book(book['book_id'], event.value)
                                                    ).props('dense' + (' disable' if out_of_stock else ''))
                                        with ui.column().classes('gap-0 flex-1 min-w-0'):
                                            with ui.row().classes('items-center gap-2'):
                                                ui.label(book['title']).classes('book-title' + (' oos' if out_of_stock else ''))
                                                if out_of_stock:
                                                    ui.label('Out of stock').classes('badge-red')
                                                else:
                                                    ui.label(f"{book['available']} of {book['copies_total']} available").classes('muted fs-10')
                                            ui.label(f"{book['author']} · {book['publisher']} · {book['published']} · ISBN {book['isbn']}").classes('book-meta')
                                        ui.label(money(rental_fee(book))).classes('muted mono')
            render_tree_counts()

    def render_checkout() -> None:
        checkout_box.clear()
        selected_books = [books_cache[book_id] for book_id in sorted(state['selected']) if book_id in books_cache]
        total = sum(rental_fee(book) for book in selected_books)
        with checkout_box:
            card = panel('Checkout', 'Rental fees are collected before the books leave the desk.')
            with card:
                if not selected_books:
                    ui.label('Select available titles in the tree to build the final selection.').classes('muted text-sm')
                else:
                    for book in selected_books:
                        with ui.row().classes('w-full items-center justify-between border-b border-[#1a1a1a] py-1'):
                            ui.label(book['title']).classes('text-sm truncate')
                            with ui.row().classes('items-center gap-2'):
                                ui.label(money(rental_fee(book))).classes('muted mono')
                                ui.button(icon='close', on_click=lambda _, book=book: toggle_book(book['book_id'], False)).props('flat dense round size=sm')

                with ui.row().classes('w-full gap-3 items-end flex-wrap'):
                    days_input = ui.number('Borrow length (days)', value=14, min=1, max=90).props('outlined dense').classes('w-40')
                    due_label = ui.label('').classes('muted text-sm pb-2')
                    method_select = ui.select(['Card', 'Cash'], value='Card', label='Payment method').props('outlined dense').classes('w-40')

                    def update_due() -> None:
                        days = max(1, min(90, int(days_input.value or 14)))
                        due_label.set_text(f"Due {(date.today() + timedelta(days=days)).isoformat()}")
                    days_input.on_value_change(lambda _: update_due())
                    update_due()

                with ui.row().classes('w-full items-center justify-between bg-[#141414] border border-[#262626] rounded-lg px-4 py-2'):
                    with ui.column().classes('gap-0'):
                        ui.label('Total rental fee').classes('kpi-label')
                        ui.label(money(total)).classes('text-lg font-semibold')
                    paid_switch = ui.switch('Paid', value=state['paid'])

                    def on_paid(event) -> None:
                        state['paid'] = bool(event.value)
                        rent_button.enabled = bool(state['selected']) and state['paid']
                    paid_switch.on_value_change(on_paid)

                def rent_selected() -> None:
                    if not state['selected'] or not state['paid']:
                        return
                    days = max(1, min(90, int(days_input.value or 14)))
                    count = STORE.rent(state['member_id'], sorted(state['selected']), days)
                    ui.notify(f'Rented {count} book(s) · {money(total)} paid by {method_select.value.lower()}', type='positive')
                    state['selected'].clear()
                    state['paid'] = False
                    refresh_all()

                rent_button = ui.button(f'Rent book(s)', on_click=rent_selected).props('no-caps').classes('w-full')
                rent_button.enabled = bool(state['selected']) and state['paid']
                if selected_books and not state['paid']:
                    ui.label('Collect the rental fee and mark it paid to complete the checkout.').classes('muted text-xs w-full text-center')

    def render_loans() -> None:
        loans_box.clear()
        loans = STORE.active_loans(state['member_id'])
        with loans_box:
            card = panel('Active loans & returns', f'{len(loans)} book(s) currently out.')
            with card:
                if not loans:
                    ui.label('No active loans for this member.').classes('muted text-sm')
                for loan in loans:
                    overdue = loan['days_overdue'] > 0
                    with ui.row().classes('w-full items-center justify-between border-b border-[#1a1a1a] py-2 gap-3'):
                        with ui.column().classes('gap-0 min-w-0'):
                            ui.label(loan['title']).classes('text-sm font-medium truncate')
                            ui.label(loan['genre']).classes('muted text-xs')
                        with ui.column().classes('gap-0'):
                            ui.label(loan['due_date']).classes('mono')
                            ui.label(f"{loan['days_overdue']}d overdue" if overdue else 'on time').classes(
                                'badge-red' if overdue else 'badge-grey')
                        ui.label(f"{loan['days_borrowed']} d").classes('mono muted')
                        if loan['fine'] > 0:
                            with ui.column().classes('gap-0 items-start'):
                                ui.label(money(loan['fine'])).classes('mono text-xs')
                                ui.label('paid' if loan['fine_paid'] else 'unpaid').classes(
                                    'badge-green' if loan['fine_paid'] else 'badge-red')
                        else:
                            ui.label('–').classes('muted text-xs')

                        def open_return(loan=loan) -> None:
                            with ui.dialog() as dialog, ui.card().classes('panel').style('width: 420px; max-width: 92vw'):
                                ui.label('Return book').classes('panel-title')
                                ui.label(loan['title']).classes('panel-sub')
                                with ui.row().classes('w-full gap-2 flex-wrap'):
                                    for label, value in (
                                        ('Loan date', loan['loan_date']),
                                        ('Due date', loan['due_date']),
                                        ('Days borrowed', f"{loan['days_borrowed']} days"),
                                        ('Days overdue', f"{loan['days_overdue']} days" if overdue else 'none'),
                                    ):
                                        with ui.column().classes('kpi gap-0 py-1 px-3').style('min-width: 130px'):
                                            ui.label(str(value)).classes('text-sm font-medium')
                                            ui.label(label).classes('kpi-label')
                                with ui.row().classes('w-full items-center justify-between border border-[#262626] rounded-lg p-3'):
                                    with ui.column().classes('gap-0'):
                                        ui.label('Fine payment').classes('text-sm font-medium')
                                        ui.label(money(loan['fine']) + ' outstanding' if loan['fine'] > 0 else 'No fine for this return').classes('muted text-xs')
                                    fine_switch = ui.switch('Paid', value=loan['fine'] <= 0).props('dense')
                                    if loan['fine'] <= 0:
                                        fine_switch.props('disable')

                                def confirm() -> None:
                                    STORE.return_loan(loan['loan_id'], bool(fine_switch.value))
                                    dialog.close()
                                    ui.notify(f'Returned "{loan["title"]}"', type='positive')
                                    refresh_all()

                                with ui.row().classes('w-full justify-end gap-2'):
                                    ui.button('Cancel', on_click=dialog.close).props('flat no-caps')
                                    ui.button('Confirm return', on_click=confirm).props('no-caps')
                            dialog.open()

                        ui.button('Return', on_click=open_return).props('outline no-caps size=sm')

    def render_returns() -> None:
        returns_box.clear()
        returns = STORE.recent_returns(state['member_id'])
        with returns_box:
            card = panel('Recent returns', 'Returned loans and their fine status.')
            with card:
                if not returns:
                    ui.label('No returns yet for this member.').classes('muted text-sm')
                for loan in returns:
                    with ui.row().classes('w-full items-center justify-between border border-[#262626] rounded-lg px-3 py-2 gap-3'):
                        with ui.column().classes('gap-0 min-w-0'):
                            ui.label(loan['title']).classes('text-sm truncate')
                            late = loan['days_late'] > 0
                            ui.label(f"returned {loan['return_date']} · " + (f"{loan['days_late']}d late" if late else 'on time')).classes('muted text-xs')
                        with ui.row().classes('items-center gap-2'):
                            if loan['fine'] > 0:
                                if loan['fine_paid']:
                                    ui.label('paid').classes('badge-green')
                                else:
                                    ui.label(f"unpaid {money(loan['fine'])}").classes('badge-red')

                                    def mark_paid(loan=loan) -> None:
                                        STORE.mark_fine_paid(loan['loan_id'])
                                        refresh_all()
                                    ui.button('Mark paid', on_click=mark_paid).props('flat dense no-caps').classes('text-xs')
                            else:
                                ui.label('no fine').classes('badge-grey')

    def refresh_all() -> None:
        render_profile()
        render_loans()
        render_returns()
        render_checkout()
        render_tree()

    def on_member_change(event) -> None:
        state['member_id'] = int(event.value)
        state['selected'].clear()
        state['paid'] = False
        refresh_all()

    member_select.on_value_change(on_member_change)

    with ui.row().classes('w-full gap-4 items-start flex-nowrap'):
        with ui.column().classes('flex-[3] min-w-0 gap-4'):
            tree_box
            checkout_box
        with ui.column().classes('flex-[2] min-w-0 gap-4'):
            reputation_card
            loans_box
            returns_box

    refresh_all()


# --------------------------------------------------------------------------- Planner
def planner_view() -> None:
    ui.label('Digitization Planner').classes('page-title')
    ui.label('Schedule a queue of books across scanners and inspect the resulting Gantt chart.').classes('page-sub')

    planner_state = {
        'jobs': [dict(job) for job in DEFAULT_JOBS],
        'scanners': 3,
        'speed': 300,
        'rule': 'priority',
        'next_id': 11,
    }

    controls_box = ui.row().classes('w-full gap-4 items-start flex-wrap')
    queue_box = ui.column().classes('w-full')
    output_box = ui.column().classes('w-full')

    def render_controls() -> None:
        controls_box.clear()
        with controls_box:
            card = panel('Planner settings', 'Capacity and scheduling rule for the digitization lab.')
            with card:
                with ui.row().classes('gap-3 items-end flex-wrap'):
                    ui.select(['1', '2', '3', '4', '5'], value=str(planner_state['scanners']), label='Scanners').props('outlined dense').classes('w-32').on_value_change(
                        lambda event: (planner_state.__setitem__('scanners', int(event.value)), render_all()))
                    ui.number('Pages per scanner per day', value=planner_state['speed'], min=50, max=2000, step=50).props('outlined dense').classes('w-56').on_value_change(
                        lambda event: (planner_state.__setitem__('speed', int(event.value or 300)), render_all()))
                    ui.select({'priority': 'Priority first', 'longest': 'Longest jobs first', 'shortest': 'Shortest jobs first'},
                              value=planner_state['rule'], label='Scheduling rule').props('outlined dense').classes('w-52').on_value_change(
                        lambda event: (planner_state.__setitem__('rule', event.value), render_all()))

    def render_queue() -> None:
        queue_box.clear()
        with queue_box:
            card = panel('Queue', f"{len(planner_state['jobs'])} titles")
            with card:
                with ui.row().classes('gap-2 items-end flex-wrap'):
                    title_input = ui.input('Book title').props('outlined dense').classes('w-56')
                    pages_input = ui.number('Pages', value=300, min=1).props('outlined dense').classes('w-28')
                    priority_select = ui.select({'3': 'High', '2': 'Medium', '1': 'Low'}, value='2', label='Priority').props('outlined dense').classes('w-36')

                    def add_job() -> None:
                        title = (title_input.value or '').strip()
                        pages = int(pages_input.value or 0)
                        if not title or pages <= 0:
                            return
                        planner_state['jobs'].append({
                            'id': f"job-{planner_state['next_id']}",
                            'title': title,
                            'pages': pages,
                            'priority': int(priority_select.value),
                        })
                        planner_state['next_id'] += 1
                        title_input.set_value('')
                        render_all()

                    ui.button('Add to queue', icon='add', on_click=add_job).props('no-caps')

                for job in planner_state['jobs']:
                    with ui.row().classes('w-full items-center justify-between border-b border-[#1a1a1a] py-1 gap-2'):
                        ui.label(job['title']).classes('text-sm truncate')
                        with ui.row().classes('items-center gap-3'):
                            ui.label(f"{job['pages']} p").classes('mono muted')
                            ui.label(PRIORITY_LABELS[job['priority']]).classes('badge-grey').style(
                                f"color: {PRIORITY_COLORS[job['priority']]}; border-color: {PRIORITY_COLORS[job['priority']]}")
                            ui.button(icon='delete', on_click=lambda _, job=job: remove_job(job['id'])).props('flat dense round size=sm')

    def remove_job(job_id: str) -> None:
        planner_state['jobs'] = [job for job in planner_state['jobs'] if job['id'] != job_id]
        render_all()

    def render_output() -> None:
        output_box.clear()
        result = schedule(planner_state['jobs'], planner_state['scanners'], planner_state['speed'], planner_state['rule'])

        with output_box:
            with ui.row().classes('gap-3 flex-wrap'):
                for label, value in (
                    ('Titles queued', str(len(planner_state['jobs']))),
                    ('Total pages', f"{sum(job['pages'] for job in planner_state['jobs']):,}"),
                    ('Makespan', f"{result.makespan} d"),
                ):
                    with ui.column().classes('kpi gap-0'):
                        ui.label(value).classes('kpi-value')
                        ui.label(label).classes('kpi-label')

            card = panel('Digitization schedule', f'C++ greedy scheduler · {result.makespan} day makespan')
            with card:
                ui.html(gantt_html(result, planner_state['scanners'])).classes('w-full')
                ui.label('Scanner utilization').classes('text-sm font-medium pt-2')
                for scanner in range(planner_state['scanners']):
                    busy = sum(task.end - task.start for task in result.tasks if task.scanner == scanner)
                    utilization = busy / result.makespan if result.makespan else 0
                    with ui.column().classes('w-full gap-0'):
                        with ui.row().classes('w-full justify-between text-xs muted'):
                            ui.label(f'Scanner {chr(65 + scanner)}')
                            ui.label(f'{round(utilization * 100)}% · {busy} busy days')
                        ui.linear_progress(value=utilization, show_value=False).props('rounded')

    def render_all() -> None:
        render_queue()
        render_output()

    render_controls()
    render_all()


def gantt_html(result, scanner_count: int) -> str:
    if not result.tasks or result.makespan == 0:
        return '<div class="muted text-sm py-6 text-center" style="color:#a3a3a3">Add a job to see the schedule.</div>'
    rows = []
    for scanner in range(scanner_count):
        bars = []
        for task in result.tasks:
            if task.scanner != scanner:
                continue
            left = task.start / result.makespan * 100
            width = max((task.end - task.start) / result.makespan * 100, 0.6)
            label = html.escape(task.title)
            bars.append(
                f'<div class="gantt-bar" style="left:{left:.3f}%;width:{width:.3f}%;background:{PRIORITY_COLORS[task.priority]}" '
                f'title="{label} · {task.pages} pages · day {task.start}-{task.end}">{label}</div>'
            )
        rows.append(
            f'<div class="gantt-row"><div class="gantt-lane">Scanner {chr(65 + scanner)}</div>'
            f'<div class="gantt-track">{"".join(bars)}</div></div>'
        )
    ticks = []
    step = max(1, math.ceil(result.makespan / 8))
    day = 0
    while day <= result.makespan:
        ticks.append(day)
        day += step
    if ticks[-1] != result.makespan:
        ticks.append(result.makespan)
    axis = '<div class="gantt-axis">' + ''.join(f'<span>{format_day(tick)}</span>' for tick in ticks) + '</div>'
    legend = ''.join(
        f'<span style="display:inline-flex;align-items:center;gap:6px;margin-right:16px">'
        f'<span style="width:10px;height:10px;border-radius:50%;background:{PRIORITY_COLORS[priority]};display:inline-block"></span>'
        f'{PRIORITY_LABELS[priority]} priority</span>'
        for priority in (3, 2, 1)
    )
    return ''.join(rows) + axis + f'<div style="font-size:11px;color:#a3a3a3;margin-top:10px">{legend}</div>'


def rental_fee(book: dict[str, Any]) -> float:
    return max(1, math.ceil(book['pages'] / 100)) * 0.5


VIEWS = {
    'sql': sql_studio_view,
    'viz': visualization_view,
    'analytics': analytics_view,
    'borrow': borrow_return_view,
    'planner': planner_view,
}


if __name__ in {'__main__', '__mp_main__'}:
    ui.run(port=8080, title='OptiData Studio', reload=False, show=False, dark=True)
