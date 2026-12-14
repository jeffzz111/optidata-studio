namespace csharp_blazor.Services;

public sealed record MemberFeature(
    int MemberId,
    string Name,
    double Frequency,
    double RecencyDays,
    double LateRatio,
    double FineDue);

public sealed record ClusterPoint(
    int MemberId,
    string Name,
    double Frequency,
    double RecencyDays,
    double LateRatio,
    double FineDue,
    int Cluster);

public sealed record KMeansResult(
    IReadOnlyList<ClusterPoint> Points,
    IReadOnlyList<string> ClusterLabels,
    IReadOnlyList<int> ClusterSizes);

public sealed record RegressionResult(
    double Slope,
    double Intercept,
    double RSquared,
    IReadOnlyList<double> Forecasts);

public sealed record AnomalyPoint(string Label, double Value, double ZScore);

/// <summary>
/// Small, explainable machine-learning layer over the library data:
/// k-means clustering of borrowers, ordinary least-squares regression for
/// forecasting, and z-score anomaly detection. No external dependencies -
/// swap in ML.NET or a Python model service behind the same records later.
/// </summary>
public static class MlService
{
    /// <summary>k-means++-style deterministic seeding over normalised features.</summary>
    public static KMeansResult ClusterBorrowers(IReadOnlyList<MemberFeature> members, int k = 3, int iterations = 60)
    {
        if (members.Count == 0)
        {
            return new KMeansResult([], [], []);
        }

        k = Math.Clamp(k, 1, members.Count);
        var raw = members.Select(m => new[] { m.Frequency, m.RecencyDays, m.LateRatio, m.FineDue }).ToArray();
        var normalized = Normalize(raw);

        // Deterministic greedy seeding: each next centroid is the point farthest
        // from all previously chosen centroids.
        var centroids = new List<double[]>();
        centroids.Add((double[])normalized[0].Clone());
        while (centroids.Count < k)
        {
            var farthestIndex = 0;
            var farthestDistance = -1.0;
            for (var i = 0; i < normalized.Length; i++)
            {
                var distance = centroids.Min(c => SquaredDistance(normalized[i], c));
                if (distance > farthestDistance)
                {
                    farthestDistance = distance;
                    farthestIndex = i;
                }
            }
            centroids.Add((double[])normalized[farthestIndex].Clone());
        }

        var assignments = new int[normalized.Length];
        for (var iteration = 0; iteration < iterations; iteration++)
        {
            var changed = false;
            for (var i = 0; i < normalized.Length; i++)
            {
                var best = 0;
                var bestDistance = double.MaxValue;
                for (var c = 0; c < centroids.Count; c++)
                {
                    var distance = SquaredDistance(normalized[i], centroids[c]);
                    if (distance < bestDistance)
                    {
                        bestDistance = distance;
                        best = c;
                    }
                }
                if (assignments[i] != best)
                {
                    assignments[i] = best;
                    changed = true;
                }
            }

            if (!changed && iteration > 0) break;

            for (var c = 0; c < centroids.Count; c++)
            {
                var membersOfCluster = Enumerable.Range(0, normalized.Length).Where(i => assignments[i] == c).ToList();
                if (membersOfCluster.Count == 0) continue;
                for (var d = 0; d < centroids[c].Length; d++)
                {
                    centroids[c][d] = membersOfCluster.Average(i => normalized[i][d]);
                }
            }
        }

        var points = Enumerable.Range(0, members.Count)
            .Select(i => new ClusterPoint(
                members[i].MemberId,
                members[i].Name,
                members[i].Frequency,
                members[i].RecencyDays,
                members[i].LateRatio,
                members[i].FineDue,
                assignments[i]))
            .OrderBy(p => p.Cluster)
            .ThenByDescending(p => p.Frequency)
            .ToList();

        // Label clusters by their centroid frequency: the most active cluster is
        // "Champions", the least active one "At risk".
        var clusterStrength = Enumerable.Range(0, k)
            .Select(c => (Cluster: c, Strength: points.Where(p => p.Cluster == c).DefaultIfEmpty().Average(p => p?.Frequency ?? 0)))
            .OrderByDescending(entry => entry.Strength)
            .ToList();

        var labels = new string[k];
        for (var rank = 0; rank < clusterStrength.Count; rank++)
        {
            var label = k switch
            {
                1 => "All borrowers",
                2 => rank == 0 ? "Active" : "Low activity",
                _ => rank switch { 0 => "Champions", 1 => "Regulars", _ => "At risk" },
            };
            labels[clusterStrength[rank].Cluster] = label;
        }

        var sizes = Enumerable.Range(0, k).Select(c => points.Count(p => p.Cluster == c)).ToList();
        return new KMeansResult(points, labels, sizes);
    }

    /// <summary>Ordinary least squares on y over x = 0..n-1, plus future forecasts.</summary>
    public static RegressionResult LinearRegression(IReadOnlyList<double> values, int forecastCount = 3)
    {
        if (values.Count < 2)
        {
            return new RegressionResult(0, values.FirstOrDefault(), 0, Enumerable.Repeat(values.FirstOrDefault(), forecastCount).ToList());
        }

        var n = values.Count;
        var meanX = (n - 1) / 2.0;
        var meanY = values.Average();
        var covariance = 0.0;
        var varianceX = 0.0;
        for (var i = 0; i < n; i++)
        {
            covariance += (i - meanX) * (values[i] - meanY);
            varianceX += (i - meanX) * (i - meanX);
        }

        var slope = varianceX == 0 ? 0 : covariance / varianceX;
        var intercept = meanY - slope * meanX;

        var total = 0.0;
        var residual = 0.0;
        for (var i = 0; i < n; i++)
        {
            var predicted = intercept + slope * i;
            total += (values[i] - meanY) * (values[i] - meanY);
            residual += (values[i] - predicted) * (values[i] - predicted);
        }
        var rSquared = total == 0 ? 0 : 1 - residual / total;

        var forecasts = Enumerable.Range(0, forecastCount)
            .Select(i => intercept + slope * (n + i))
            .ToList();

        return new RegressionResult(slope, intercept, rSquared, forecasts);
    }

    /// <summary>Points more than 1.5 standard deviations from the mean.</summary>
    public static IReadOnlyList<AnomalyPoint> DetectAnomalies(IReadOnlyList<(string Label, double Value)> series, double threshold = 1.5)
    {
        if (series.Count < 3) return [];

        var mean = series.Average(p => p.Value);
        var std = Math.Sqrt(series.Average(p => (p.Value - mean) * (p.Value - mean)));
        if (std == 0) return [];

        return series
            .Select(p => new AnomalyPoint(p.Label, p.Value, (p.Value - mean) / std))
            .Where(p => Math.Abs(p.ZScore) >= threshold)
            .OrderByDescending(p => Math.Abs(p.ZScore))
            .ToList();
    }

    private static double SquaredDistance(double[] a, double[] b) =>
        a.Zip(b).Sum(pair => (pair.First - pair.Second) * (pair.First - pair.Second));

    private static double[][] Normalize(double[][] rows)
    {
        var d = rows[0].Length;
        var result = new double[rows.Length][];
        for (var i = 0; i < rows.Length; i++) result[i] = new double[d];

        for (var j = 0; j < d; j++)
        {
            var min = rows.Min(r => r[j]);
            var max = rows.Max(r => r[j]);
            var span = max - min;
            for (var i = 0; i < rows.Length; i++)
            {
                result[i][j] = span == 0 ? 0 : (rows[i][j] - min) / span;
            }
        }
        return result;
    }
}
