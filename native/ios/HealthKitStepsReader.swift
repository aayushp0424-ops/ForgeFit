import Foundation
import HealthKit

@MainActor
final class HealthKitStepsReader {
    private let store = HKHealthStore()
    private let stepType = HKQuantityType(.stepCount)
    enum ReadError: LocalizedError { case unavailable, invalidRange }

    func requestReadPermission() async throws {
        guard HKHealthStore.isHealthDataAvailable() else { throw ReadError.unavailable }
        try await store.requestAuthorization(toShare: [], read: [stepType])
        // Completion does not establish read status.
    }

    func recentSteps(now: Date = Date()) async throws -> [String: Int] {
        guard HKHealthStore.isHealthDataAvailable() else { throw ReadError.unavailable }
        let zone = TimeZone.current
        let calendar: Calendar = {
            var local = Calendar(identifier: .gregorian)
            local.timeZone = zone
            return local
        }()
        let today = calendar.startOfDay(for: now)
        guard let start = calendar.date(byAdding: .day, value: -6, to: today),
              let nextDay = calendar.date(byAdding: .day, value: 1, to: today) else {
            throw ReadError.invalidRange
        }
        var interval = DateComponents()
        interval.calendar = calendar
        interval.timeZone = zone
        interval.day = 1
        let predicate = HKQuery.predicateForSamples(withStart: start, end: now, options: .strictStartDate)
        return try await withCheckedThrowingContinuation { continuation in
            let query = HKStatisticsCollectionQuery(
                quantityType: stepType, quantitySamplePredicate: predicate,
                options: .cumulativeSum, anchorDate: today, intervalComponents: interval
            )
            query.initialResultsHandler = { _, result, error in
                if let error { continuation.resume(throwing: error); return }
                let formatter = DateFormatter()
                formatter.locale = Locale(identifier: "en_US_POSIX")
                formatter.calendar = calendar
                formatter.timeZone = zone
                formatter.dateFormat = "yyyy-MM-dd"
                var totals: [String: Int] = [:]
                result?.enumerateStatistics(from: start, to: now) { bucket, _ in
                    guard bucket.startDate >= start, bucket.startDate < nextDay,
                          let value = bucket.sumQuantity()?.doubleValue(for: .count()),
                          value.isFinite, value >= 0, value <= 100_000 else { return }
                    totals[formatter.string(from: bucket.startDate)] = Int(value.rounded())
                }
                continuation.resume(returning: totals)
            }
            store.execute(query)
        }
    }
}
