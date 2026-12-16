using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace NarayanixConnect.Api.Services;

/// <summary>Pure helpers (no database, no Azure) so the rules can be unit-tested on their own.</summary>
public static class CertificateRules
{
    // No 0/O, 1/I look-alikes: IDs are read out and typed by people.
    public const string IdAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    public static readonly Regex RequestKeyPattern = new(@"\A[A-Za-z0-9-]{16,64}\z", RegexOptions.Compiled | RegexOptions.CultureInvariant);
    public static readonly Regex ProjectCodePattern = new(@"\A[A-Z0-9][A-Z0-9-]{1,29}\z", RegexOptions.Compiled | RegexOptions.CultureInvariant);

    public static bool TryDate(string? value, out DateOnly date) =>
        DateOnly.TryParseExact((value ?? string.Empty).Trim(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out date);

    /// <summary>Today in India (so a certificate made late in the evening is not dated "yesterday").</summary>
    public static DateOnly TodayIndia(DateTime utcNow) => DateOnly.FromDateTime(utcNow.AddHours(5.5));

    /// <summary>"3 Months", "6 Weeks" or "12 Days", from the two dates (end date included). Same rule as the browser.</summary>
    public static string CalcDuration(DateOnly start, DateOnly end)
    {
        var days = end.DayNumber - start.DayNumber + 1;
        if (days < 1) return string.Empty;

        var months = days / 30.44;
        var whole = (int)Math.Round(months, MidpointRounding.AwayFromZero);
        if (whole >= 1 && Math.Abs(months - whole) <= 0.15)
            return $"{whole} Month{(whole == 1 ? "" : "s")}";

        if (days >= 14)
        {
            var weeks = (int)Math.Round(days / 7.0, MidpointRounding.AwayFromZero);
            return $"{weeks} Week{(weeks == 1 ? "" : "s")}";
        }

        return $"{days} Day{(days == 1 ? "" : "s")}";
    }

    /// <summary>Lower-case letters / digits with single spaces: "  Aarav   SHARMA. " -> "aarav sharma".</summary>
    public static string NormalizeName(string? value)
    {
        var sb = new StringBuilder();
        var lastSpace = true;
        foreach (var ch in (value ?? string.Empty).Normalize(NormalizationForm.FormKC))
        {
            if (char.IsLetterOrDigit(ch)) { sb.Append(char.ToLowerInvariant(ch)); lastSpace = false; }
            else if (!lastSpace) { sb.Append(' '); lastSpace = true; }
        }
        return sb.ToString().Trim();
    }

    /// <summary>
    /// Keys that identify "the same person doing the same program on the same project". Two certificates are a
    /// potential duplicate when they share any key (same name+college, or same e-mail).
    /// </summary>
    public static IReadOnlyList<string> DuplicateKeys(string studentName, string? email, string college, string programType, string projectName)
    {
        var keys = new List<string>(2);
        var project = NormalizeName(projectName);
        var type = (programType ?? string.Empty).Trim().ToLowerInvariant();
        var name = NormalizeName(studentName);
        if (name.Length == 0 || project.Length == 0) return keys;

        keys.Add($"n|{name}|{NormalizeName(college)}|{type}|{project}");
        if (!string.IsNullOrWhiteSpace(email))
            keys.Add($"e|{email!.Trim().ToLowerInvariant()}|{type}|{project}");
        return keys;
    }

    /// <summary>Folder-safe, lower-case label for a blob file name.</summary>
    public static string Slug(string? value, int max = 60)
    {
        var sb = new StringBuilder();
        var lastDash = true;
        foreach (var ch in (value ?? string.Empty).Normalize(NormalizationForm.FormD))
        {
            if (ch < 128 && char.IsAsciiLetterOrDigit(ch)) { sb.Append(char.ToLowerInvariant(ch)); lastDash = false; }
            else if (!lastDash && char.GetUnicodeCategory(ch) != UnicodeCategory.NonSpacingMark) { sb.Append('-'); lastDash = true; }
        }
        var s = sb.ToString().Trim('-');
        if (s.Length > max) s = s[..max].Trim('-');
        return s.Length == 0 ? "image" : s;
    }

    /// <summary>"NarayaniX Connect" -> "NARAYANIX-CONNECT" (A-Z, 0-9, '-', at most 30 characters).</summary>
    public static string ProjectCodeFrom(string? name)
    {
        // Slug() falls back to "image" when nothing usable is left; that is wrong for a project code.
        var code = (name ?? string.Empty).Any(char.IsAsciiLetterOrDigit) ? Slug(name, 30).ToUpperInvariant().Trim('-') : string.Empty;
        if (code.Length < 2) code = "PROJECT";
        return code;
    }

    public static string NewBatchCode(DateTime utcNow) =>
        $"NXB-{utcNow:yyyyMMdd}-{RandomNumberGenerator.GetString(IdAlphabet, 6)}";

    /// <summary>NXC-INT-2026-7K9Q2M (INT = Internship, TRN = Training). Random, so IDs cannot be guessed.</summary>
    public static string NewCertificateId(string programType, int year, ISet<string> used)
    {
        var code = string.Equals(programType, "Training", StringComparison.OrdinalIgnoreCase) ? "TRN" : "INT";
        string id;
        do { id = $"NXC-{code}-{year}-{RandomNumberGenerator.GetString(IdAlphabet, 6)}"; }
        while (!used.Add(id));
        return id;
    }

    /// <summary>Case-insensitive match of a spreadsheet cell against saved projects (code first, then name).</summary>
    public static T? MatchByCodeOrName<T>(IEnumerable<T> items, string? text, Func<T, string> code, Func<T, string> name) where T : class
    {
        var wanted = (text ?? string.Empty).Trim();
        if (wanted.Length == 0) return null;
        var list = items as IList<T> ?? items.ToList();
        return list.FirstOrDefault(x => string.Equals(code(x), wanted, StringComparison.OrdinalIgnoreCase))
            ?? list.FirstOrDefault(x => string.Equals(name(x), wanted, StringComparison.OrdinalIgnoreCase))
            ?? list.FirstOrDefault(x => NormalizeName(name(x)) == NormalizeName(wanted));
    }
}
