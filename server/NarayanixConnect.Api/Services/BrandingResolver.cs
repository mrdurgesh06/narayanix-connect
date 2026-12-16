using Microsoft.EntityFrameworkCore;
using NarayanixConnect.Api.Data;
using NarayanixConnect.Api.Entities;

namespace NarayanixConnect.Api.Services;

/// <summary>Loads the saved logo / project / signatory the admin picked, and refuses anything inactive or archived.</summary>
public sealed class BrandingResolver(AppDbContext db)
{
    /// <summary>null id = the default logo (may be none, in which case the built-in logo is printed).</summary>
    public async Task<(CompanyLogo? Logo, string? Error)> LogoAsync(int? id, CancellationToken ct)
    {
        if (id is null)
            return (await db.CompanyLogos.AsNoTracking().FirstOrDefaultAsync(x => x.IsDefault && x.IsActive && !x.IsArchived, ct), null);
        var logo = await db.CompanyLogos.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id && x.IsActive && !x.IsArchived, ct);
        return logo is null ? (null, "The selected company logo is not available.") : (logo, null);
    }

    public async Task<(Project? Project, string? Error)> ProjectAsync(int? id, CancellationToken ct)
    {
        if (id is null) return (null, "Please select a project.");
        var p = await db.Projects.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id && x.IsActive && !x.IsArchived, ct);
        return p is null ? (null, "The selected project is not available.") : (p, null);
    }

    public async Task<(Signatory? Signatory, string? Error)> SignatoryAsync(int? id, CancellationToken ct)
    {
        if (id is null) return (null, "Please select an authorized signatory.");
        var s = await db.Signatories.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id && x.IsActive && !x.IsArchived, ct);
        return s is null ? (null, "The selected signatory is not available.") : (s, null);
    }

    /// <summary>Seal keys that may be chosen: the seals of active signatories.</summary>
    public async Task<List<string>> SealsAsync(CancellationToken ct) =>
        await db.Signatories.AsNoTracking().Where(x => x.IsActive && !x.IsArchived && x.SealKey != null)
            .Select(x => x.SealKey!).Distinct().ToListAsync(ct);
}

public static class DuplicateFinder
{
    /// <summary>
    /// Duplicate key -> IDs of existing ACTIVE certificates, for the given student names. The database narrows by name
    /// (case-insensitive); the precise comparison is done in memory with <see cref="CertificateRules.DuplicateKeys"/>.
    /// </summary>
    public static async Task<Dictionary<string, List<string>>> ExistingAsync(AppDbContext db, IEnumerable<string> studentNames, CancellationToken ct)
    {
        var names = studentNames.Select(n => n.Trim()).Where(n => n.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        var map = new Dictionary<string, List<string>>();
        if (names.Count == 0) return map;

        var rows = await db.Certificates.AsNoTracking()
            .Where(c => c.Status == CertificateStatuses.Active && names.Contains(c.StudentName))
            .Select(c => new { c.CertificateId, c.StudentName, c.StudentEmail, c.College, c.ProgramType, c.ProjectName })
            .ToListAsync(ct);

        foreach (var r in rows)
            foreach (var key in CertificateRules.DuplicateKeys(r.StudentName, r.StudentEmail, r.College, r.ProgramType, r.ProjectName))
            {
                if (!map.TryGetValue(key, out var list)) map[key] = list = new List<string>();
                list.Add(r.CertificateId);
            }
        return map;
    }

    public static List<string> Match(Dictionary<string, List<string>> existing, Certificate c) =>
        CertificateRules.DuplicateKeys(c.StudentName, c.StudentEmail, c.College, c.ProgramType, c.ProjectName)
            .Where(existing.ContainsKey).SelectMany(k => existing[k]).Distinct().ToList();
}
