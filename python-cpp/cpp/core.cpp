// OptiData Studio - native compute core.
//
// The Python layer shells out to this executable for the two pieces of
// compute-heavy logic in the demo:
//
//   core schedule <scanners> <pagesPerDay> <rule> <jobCount>
//       stdin : jobCount lines of  id<TAB>title<TAB>pages<TAB>priority
//       stdout: TASK lines  jobId<TAB>title<TAB>scanner<TAB>start<TAB>end<TAB>pages<TAB>priority
//               MAKESPAN<TAB>days
//
//   core risk <overdueLoans> <lateReturns> <returnedLoans> <avgDaysLate> <fineDue>
//       stdout: RISK<TAB>score<TAB>band
//
// Protocol is tab-separated to keep parsing trivial on both sides.

#include <algorithm>
#include <cmath>
#include <iostream>
#include <string>
#include <vector>

namespace {

struct Job {
  std::string id;
  std::string title;
  int pages = 0;
  int priority = 0;
};

struct Task {
  std::string jobId;
  std::string title;
  int scanner = 0;
  int start = 0;
  int end = 0;
  int pages = 0;
  int priority = 0;
};

std::vector<std::string> splitTab(const std::string& line) {
  std::vector<std::string> parts;
  std::string current;
  for (char c : line) {
    if (c == '\t') {
      parts.push_back(current);
      current.clear();
    } else {
      current += c;
    }
  }
  parts.push_back(current);
  return parts;
}

int parseInt(const std::string& value) {
  try {
    return std::stoi(value);
  } catch (...) {
    return 0;
  }
}

double parseDouble(const std::string& value) {
  try {
    return std::stod(value);
  } catch (...) {
    return 0.0;
  }
}

int runSchedule(int argc, char** argv) {
  if (argc < 6) {
    std::cerr << "usage: core schedule <scanners> <pagesPerDay> <rule> <jobCount>\n";
    return 1;
  }

  const int scanners = std::max(1, parseInt(argv[2]));
  const int pagesPerDay = std::max(1, parseInt(argv[3]));
  const std::string rule = argv[4];
  const int jobCount = std::max(0, parseInt(argv[5]));

  std::vector<Job> jobs;
  jobs.reserve(static_cast<size_t>(jobCount));
  std::string line;
  while (static_cast<int>(jobs.size()) < jobCount && std::getline(std::cin, line)) {
    if (line.empty()) continue;
    const std::vector<std::string> parts = splitTab(line);
    if (parts.size() < 4) continue;
    jobs.push_back({parts[0], parts[1], parseInt(parts[2]), parseInt(parts[3])});
  }

  if (rule == "longest") {
    std::stable_sort(jobs.begin(), jobs.end(),
                     [](const Job& a, const Job& b) { return a.pages > b.pages; });
  } else if (rule == "shortest") {
    std::stable_sort(jobs.begin(), jobs.end(),
                     [](const Job& a, const Job& b) { return a.pages < b.pages; });
  } else {  // priority first
    std::stable_sort(jobs.begin(), jobs.end(), [](const Job& a, const Job& b) {
      if (a.priority != b.priority) return a.priority > b.priority;
      return a.pages > b.pages;
    });
  }

  std::vector<int> available(static_cast<size_t>(scanners), 0);
  std::vector<Task> tasks;
  tasks.reserve(jobs.size());

  for (const Job& job : jobs) {
    int chosen = 0;
    for (int i = 1; i < scanners; ++i) {
      if (available[static_cast<size_t>(i)] < available[static_cast<size_t>(chosen)]) chosen = i;
    }
    const int start = available[static_cast<size_t>(chosen)];
    const int duration =
        std::max(1, static_cast<int>(std::ceil(static_cast<double>(job.pages) / pagesPerDay)));
    const int end = start + duration;
    available[static_cast<size_t>(chosen)] = end;
    tasks.push_back({job.id, job.title, chosen, start, end, job.pages, job.priority});
  }

  int makespan = 0;
  for (const Task& task : tasks) makespan = std::max(makespan, task.end);

  for (const Task& task : tasks) {
    std::cout << "TASK\t" << task.jobId << '\t' << task.title << '\t' << task.scanner << '\t'
              << task.start << '\t' << task.end << '\t' << task.pages << '\t' << task.priority
              << '\n';
  }
  std::cout << "MAKESPAN\t" << makespan << '\n';
  return 0;
}

int runRisk(int argc, char** argv) {
  if (argc < 7) {
    std::cerr << "usage: core risk <overdueLoans> <lateReturns> <returnedLoans> <avgDaysLate> <fineDue>\n";
    return 1;
  }

  const int overdue = parseInt(argv[2]);
  const int lateReturns = parseInt(argv[3]);
  const int returnedLoans = parseInt(argv[4]);
  const double avgDaysLate = parseDouble(argv[5]);
  const double fineDue = parseDouble(argv[6]);

  const double lateRatio =
      returnedLoans > 0 ? static_cast<double>(lateReturns) / returnedLoans : 0.0;
  const double raw = std::min(overdue * 22.0, 40.0) + lateRatio * 45.0 +
                     std::min(avgDaysLate * 1.5, 15.0) + (fineDue > 0 ? 10.0 : 0.0);
  const int risk = static_cast<int>(std::min(100.0, std::round(raw)));

  std::string band;
  if (risk < 25) {
    band = "excellent";
  } else if (risk < 50) {
    band = "good";
  } else if (risk <= 70) {
    band = "watch";
  } else {
    band = "high";
  }

  std::cout << "RISK\t" << risk << '\t' << band << '\n';
  return 0;
}

}  // namespace

int main(int argc, char** argv) {
  if (argc < 2) {
    std::cerr << "usage: core <schedule|risk> ...\n";
    return 1;
  }

  const std::string command = argv[1];
  if (command == "schedule") return runSchedule(argc, argv);
  if (command == "risk") return runRisk(argc, argv);

  std::cerr << "unknown command: " << command << '\n';
  return 1;
}
