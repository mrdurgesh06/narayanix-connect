using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using NarayanixConnect.Api.Data;
using NarayanixConnect.Api.Dtos;
using NarayanixConnect.Api.Entities;

namespace NarayanixConnect.Api.Services;

public static class RowStatuses
{
    public const string Valid = "Valid";
    public const string Invalid = "Invalid";
    public const string Duplicate = "Duplicate";
}

/// <summary>Result of checking one spreadsheet row (sent to the admin so they can correct it before issuing).</summary>
public sealed record RowCheckDto(int Row, string Status, string? StudentName, int? ProjectId, string? ProjectName,
    List<string> Errors, List<string> Duplicates);

/// <summary>Shared batch context resolved once from the common selections.</summary>
public sealed class BulkContext
{
    public CompanyLogo? Logo { get; init; }
    public Signatory Signatory { get; init; } = null!;
    public string? SealKey { get; init; }
    public Project? DefaultProject { get; init; }
    public string DefaultProgramType { get; init; } = CertificateTypes.Internship;
    public List<Project> Projects { get; init; } = new();
}

public sealed class CheckedRow
{
    public required RowCheckDto Dto { get; init; }
    public Certificate? Entity { get; init; }
}

/// <summary>Validates bulk rows authoritatively on the server (the browser's own check is only a convenience).</summary>
public sealed class BulkCertificateService(AppDbContext db, BrandingResolver branding)
{
    public const int MaxRows = 500;

    public async Task<(BulkContext? Context, string? Error)> ResolveContextAsync(BulkRequest request, CancellationToken ct)
    {
        var (signatory, sigError) = await branding.SignatoryAsync(request.SignatoryId, ct);
        if (signatory is null) return (null, sigError);
        var (logo, logoError) = await branding.LogoAsync(request.CompanyLogoId, ct);
        if (logoError is not null) return (null, logoError);
        var (seal, sealError) = CertificateFactory.ResolveSeal(request.SealKey, signatory, await branding.SealsAsync(ct));
        if (sealError is not null) return (null, sealError);

        Project? defaultProject = null;
        if (request.DefaultProjectId is not null)
        {
            var (p, e) = await branding.ProjectAsync(request.DefaultProjectId, ct);
            if (p is null) return (null, e);
            defaultProject = p;
        }

        var settings = await CertificateSettingsStore.GetAsync(db, ct);
        var type = InputValidator.Clean(request.DefaultProgramType);
        if (!CertificateTypes.IsValid(type)) type = CertificateTypes.IsValid(settings.DefaultProgramType) ? settings.DefaultProgramType : CertificateTypes.Internship;

        var projects = await db.Projects.AsNoTracking().Where(p => p.IsActive && !p.IsArchived).ToListAsync(ct);
        return (new BulkContext { Logo = logo, Signatory = signatory, SealKey = seal, DefaultProject = defaultProject, DefaultProgramType = type, Projects = projects }, null);
    }

    public async Task<List<CheckedRow>> CheckAsync(BulkContext ctx, IReadOnlyList<BulkRowInput> rows, CancellationToken ct)
    {
        var existing = await DuplicateFinder.ExistingAsync(db, rows.Select(r => r.StudentName ?? string.Empty), ct);
        var seenInFile = new Dictionary<string, int>();
        var result = new List<CheckedRow>(rows.Count);
        var now = DateTime.UtcNow;

        foreach (var row in rows)
        {
            var errors = new List<string>();
            var dupes = new List<string>();

            Project? project = ctx.DefaultProject;
            if (!string.IsNullOrWhiteSpace(row.Project))
            {
                project = CertificateRules.MatchByCodeOrName(ctx.Projects, row.Project, p => p.Code, p => p.Name);
                if (project is null) errors.Add($"Project \"{row.Project!.Trim()}\" was not found. Use a saved project name or code.");
            }
            else if (project is null) errors.Add("No project: fill the Project column or choose a default project.");

            Certificate? entity = null;
            if (project is not null)
            {
                var type = string.IsNullOrWhiteSpace(row.ProgramType) ? ctx.DefaultProgramType : row.ProgramType;
                var fields = new CertificateFields(row.StudentName, row.StudentEmail, row.College, row.RegistrationNumber, type,
                    row.Domain, row.TechStack, row.StartDate, row.EndDate, row.IssueDate, row.Duration);
                var (built, error) = CertificateFactory.Build(fields, project, ctx.Logo, ctx.Signatory, ctx.SealKey, now);
                if (built is null) errors.Add(error ?? "Invalid row.");
                else entity = built;
            }

            if (errors.Count == 0 && entity is not null)
            {
                foreach (var key in CertificateRules.DuplicateKeys(entity.StudentName, entity.StudentEmail, entity.College, entity.ProgramType, entity.ProjectName))
                {
                    if (seenInFile.TryGetValue(key, out var firstRow) && firstRow != row.RowNumber)
                        dupes.Add($"Same student, program and project as row {firstRow} in this file.");
                    else seenInFile[key] = row.RowNumber;
                }
                var inDb = DuplicateFinder.Match(existing, entity);
                if (inDb.Count > 0) dupes.Add($"Already issued: {string.Join(", ", inDb.Take(3))}.");
                dupes = dupes.Distinct().ToList();
            }

            var status = errors.Count > 0 ? RowStatuses.Invalid : dupes.Count > 0 ? RowStatuses.Duplicate : RowStatuses.Valid;
            result.Add(new CheckedRow
            {
                Dto = new RowCheckDto(row.RowNumber, status, string.IsNullOrWhiteSpace(row.StudentName) ? null : row.StudentName.Trim(),
                    project?.Id, project?.Name, errors, dupes),
                Entity = status == RowStatuses.Invalid ? null : entity
            });
        }
        return result;
    }

    public static string? ValidateShape(BulkRequest? request)
    {
        if (request?.Rows is null || request.Rows.Count == 0) return "There are no rows to process.";
        if (request.Rows.Count > MaxRows) return $"A batch can contain at most {MaxRows} rows (received {request.Rows.Count}).";
        var numbers = request.Rows.Select(r => r.RowNumber).ToList();
        if (numbers.Distinct().Count() != numbers.Count) return "Row numbers must be unique.";
        return null;
    }

    public static string SerializeReport(IEnumerable<BatchReportRow> rows) =>
        JsonSerializer.Serialize(rows, new JsonSerializerOptions(JsonSerializerDefaults.Web));

    public static List<BatchReportRow> ParseReport(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return new();
        try { return JsonSerializer.Deserialize<List<BatchReportRow>>(json, new JsonSerializerOptions(JsonSerializerDefaults.Web)) ?? new(); }
        catch (JsonException) { return new(); }
    }
}
