namespace csharp_blazor.Services;

public sealed record DigitizationJob(string Id, string Title, int Pages, int Priority);

public sealed record ScheduledTask(
    string JobId,
    string Title,
    int Scanner,
    int StartDay,
    int EndDay,
    int Pages,
    int Priority);

public sealed record ScannerLoad(string Name, int BusyDays, double Utilization);

public sealed record ScheduleResult(
    IReadOnlyList<ScheduledTask> Tasks,
    int Makespan,
    int TotalPages,
    IReadOnlyList<ScannerLoad> Loads,
    double AverageUtilization);

public sealed record Reputation(int Risk, string Band, string Label);

public static class ComputeService
{
    public static readonly IReadOnlyDictionary<int, string> PriorityLabels = new Dictionary<int, string>
    {
        [1] = "Low",
        [2] = "Medium",
        [3] = "High",
    };

    /// <summary>Greedy list scheduling: order jobs by the rule, then always
    /// place the next job on the scanner that frees up first.</summary>
    public static ScheduleResult Schedule(
        IReadOnlyList<DigitizationJob> jobs,
        int scannerCount,
        int pagesPerDay,
        string rule)
    {
        scannerCount = Math.Max(1, scannerCount);
        pagesPerDay = Math.Max(1, pagesPerDay);

        var ordered = rule switch
        {
            "longest" => jobs.OrderByDescending(j => j.Pages).ThenByDescending(j => j.Priority).ToList(),
            "shortest" => jobs.OrderBy(j => j.Pages).ThenByDescending(j => j.Priority).ToList(),
            _ => jobs.OrderByDescending(j => j.Priority).ThenByDescending(j => j.Pages)
                      .ThenBy(j => j.Title, StringComparer.Ordinal).ToList(),
        };

        var available = new int[scannerCount];
        var tasks = new List<ScheduledTask>(ordered.Count);

        foreach (var job in ordered)
        {
            var chosen = 0;
            for (var i = 1; i < scannerCount; i++)
            {
                if (available[i] < available[chosen]) chosen = i;
            }

            var start = available[chosen];
            var duration = Math.Max(1, (int)Math.Ceiling(job.Pages / (double)pagesPerDay));
            var end = start + duration;
            available[chosen] = end;

            tasks.Add(new ScheduledTask(job.Id, job.Title, chosen, start, end, job.Pages, job.Priority));
        }

        var makespan = tasks.Count == 0 ? 0 : tasks.Max(t => t.EndDay);
        var loads = new List<ScannerLoad>();
        for (var scanner = 0; scanner < scannerCount; scanner++)
        {
            var busy = tasks.Where(t => t.Scanner == scanner).Sum(t => t.EndDay - t.StartDay);
            loads.Add(new ScannerLoad(
                $"Scanner {(char)('A' + scanner)}",
                busy,
                makespan == 0 ? 0 : busy / (double)makespan));
        }

        return new ScheduleResult(
            tasks,
            makespan,
            jobs.Sum(j => j.Pages),
            loads,
            loads.Count == 0 ? 0 : loads.Average(l => l.Utilization));
    }

    /// <summary>0-100 borrower risk (higher = worse) from overdue loans,
    /// late returns, average lateness and unpaid fines.</summary>
    public static Reputation ScoreRisk(
        int overdueLoans,
        int lateReturns,
        int returnedLoans,
        double avgDaysLate,
        double fineDue)
    {
        var lateRatio = returnedLoans > 0 ? lateReturns / (double)returnedLoans : 0;
        var raw = Math.Min(overdueLoans * 22.0, 40.0)
                  + lateRatio * 45.0
                  + Math.Min(avgDaysLate * 1.5, 15.0)
                  + (fineDue > 0 ? 10.0 : 0.0);
        var risk = (int)Math.Min(100.0, Math.Round(raw, MidpointRounding.AwayFromZero));

        return risk switch
        {
            < 25 => new Reputation(risk, "excellent", "Excellent standing"),
            < 50 => new Reputation(risk, "good", "Good standing"),
            <= 70 => new Reputation(risk, "watch", "Watch list"),
            _ => new Reputation(risk, "high", "High risk"),
        };
    }

    public static double RentalFee(int pages) => Math.Max(1, (int)Math.Ceiling(pages / 100.0)) * 0.5;
}
