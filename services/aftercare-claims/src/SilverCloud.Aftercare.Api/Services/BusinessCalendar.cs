namespace SilverCloud.Aftercare.Api.Services;

/// <summary>Weekday calendar used for bench turnaround and SLA calculations.</summary>
public static class BusinessCalendar
{
    public static bool IsBusinessDay(DateOnly day) =>
        day.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday);

    /// <summary>Adds <paramref name="days"/> business days to <paramref name="start"/>.</summary>
    public static DateOnly AddBusinessDays(DateOnly start, int days)
    {
        if (days < 0) throw new ArgumentOutOfRangeException(nameof(days));
        var cursor = start;
        var remaining = days;
        while (remaining > 0)
        {
            cursor = cursor.AddDays(1);
            if (IsBusinessDay(cursor)) remaining--;
        }
        return cursor;
    }

    /// <summary>Business days strictly after <paramref name="from"/> up to and including <paramref name="to"/>.</summary>
    public static int BusinessDaysBetween(DateOnly from, DateOnly to)
    {
        if (to <= from) return 0;
        var count = 0;
        for (var cursor = from.AddDays(1); cursor <= to; cursor = cursor.AddDays(1))
        {
            if (IsBusinessDay(cursor)) count++;
        }
        return count;
    }
}
