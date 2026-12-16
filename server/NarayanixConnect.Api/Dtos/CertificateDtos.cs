using NarayanixConnect.Api.Entities;

namespace NarayanixConnect.Api.Dtos;

/// <summary>
/// One certificate as sent by the Generate / Edit form. Branding is chosen by ID and resolved on the server:
/// the browser can never supply a blob path, signer name or designation of its own.
/// </summary>
public class CertificateInput
{
    // Section A - student
    public string? StudentName { get; set; }
    public string? StudentEmail { get; set; }
    public string? College { get; set; }
    public string? RegistrationNumber { get; set; }

    // Section B - program
    public string? ProgramType { get; set; }
    public string? Domain { get; set; }      // empty = project's default domain
    public string? TechStack { get; set; }   // empty = project's technology stack
    public string? StartDate { get; set; }   // yyyy-MM-dd
    public string? EndDate { get; set; }     // yyyy-MM-dd
    public string? IssueDate { get; set; }   // yyyy-MM-dd, empty = today (India)
    public string? Duration { get; set; }    // empty = calculated from the dates

    // Section C - branding (IDs of saved master records)
    public int? CompanyLogoId { get; set; }  // empty = the default logo
    public int? ProjectId { get; set; }
    public int? SignatoryId { get; set; }
    /// <summary>null/empty = the signatory's own seal, "none" = no seal, otherwise a seal key listed in /options.</summary>
    public string? SealKey { get; set; }

    /// <summary>Set after the admin confirmed the "possible duplicate" warning.</summary>
    public bool ConfirmDuplicate { get; set; }
}

/// <summary>One spreadsheet row of a bulk upload.</summary>
public class BulkRowInput
{
    public int RowNumber { get; set; }              // number shown to the admin (Excel row)
    public string? StudentName { get; set; }
    public string? StudentEmail { get; set; }
    public string? College { get; set; }
    public string? RegistrationNumber { get; set; }
    public string? ProgramType { get; set; }        // empty = batch default
    public string? Project { get; set; }            // project NAME or CODE; empty = batch default project
    public string? Domain { get; set; }
    public string? TechStack { get; set; }
    public string? StartDate { get; set; }
    public string? EndDate { get; set; }
    public string? IssueDate { get; set; }
    public string? Duration { get; set; }
}

public class SkippedRowInput
{
    public int RowNumber { get; set; }
    public string? StudentName { get; set; }
    public string? Reason { get; set; }
}

public class BulkRequest
{
    /// <summary>Client-generated unique key (16-64 chars). The same key can never create a second batch.</summary>
    public string? RequestKey { get; set; }
    public string? FileName { get; set; }
    public int? CompanyLogoId { get; set; }
    public int? DefaultProjectId { get; set; }
    public int? SignatoryId { get; set; }
    public string? SealKey { get; set; }
    public string? DefaultProgramType { get; set; }
    public List<BulkRowInput>? Rows { get; set; }
    /// <summary>Row numbers flagged as possible duplicates that the admin explicitly chose to issue anyway.</summary>
    public List<int>? AcceptedDuplicateRows { get; set; }
    /// <summary>Rows the admin left out (kept in the batch report).</summary>
    public List<SkippedRowInput>? SkippedRows { get; set; }
}

public class RevokeRequest
{
    public string? Reason { get; set; }
}

/// <summary>Repair: re-point an existing certificate at saved assets. The certificate ID / QR / link never change.</summary>
public class AssetRepairRequest
{
    public int? CompanyLogoId { get; set; }
    public int? ProjectId { get; set; }
    public int? SignatoryId { get; set; }
    public string? SealKey { get; set; }
    /// <summary>When true the project's name and description are copied too (default: only its logo).</summary>
    public bool UpdateProjectText { get; set; }
}

/// <summary>Everything the admin sees (includes the private e-mail).</summary>
public record CertificateDto(
    string Id, string CertificateId, string ProgramType, string StudentName, string? StudentEmail,
    string College, string Domain, string TechStack, string ProjectName, string? ProjectDescription,
    string? CompanyLogo, string? Signature, string? ProjectLogoUrl, DateOnly StartDate, DateOnly EndDate, DateOnly IssueDate, string? Duration,
    string SignerName, string SignerDesignation, string Status, string? RevokedReason,
    DateTime? RevokedAt, DateTime CreatedAt, DateTime UpdatedAt,
    string? CompanySeal, string? RegistrationNumber, int? CompanyLogoId, int? ProjectId, int? SignatoryId, int? BatchId);

/// <summary>What the public verify page gets: only what is already printed on the certificate. No e-mail.</summary>
public record CertificatePublicDto(
    string CertificateId, string ProgramType, string StudentName, string College, string Domain,
    string TechStack, string ProjectName, string? ProjectDescription, string? CompanyLogo, string? Signature, string? ProjectLogoUrl,
    DateOnly StartDate, DateOnly EndDate, DateOnly IssueDate, string? Duration,
    string SignerName, string SignerDesignation, string Status, string? CompanySeal);

public record BrandingDto(string OrganizationName, string WebsiteText, string VerifyBaseUrl, string WatermarkMode);

public record SettingsDto(string OrganizationName, string WebsiteText, string VerifyBaseUrl, string WatermarkMode,
    string DefaultProgramType, int MaxImageMb);

public record LogoDto(int Id, string Name, string ImageKey, bool IsDefault, bool IsActive, bool IsArchived, DateTime CreatedAt, DateTime UpdatedAt);

public record ProjectDto(int Id, string Code, string Name, string? Description, string? LogoKey, string? TechStack, string? DefaultDomain,
    bool IsActive, bool IsArchived, DateTime CreatedAt, DateTime UpdatedAt);

public record SignatoryDto(int Id, string FullName, string Designation, string SignatureKey, string? SealKey,
    bool IsDefault, bool IsActive, bool IsArchived, DateTime CreatedAt, DateTime UpdatedAt);

public record PagedResult<T>(List<T> Items, int Total, int Page, int PageSize);

public record SealOption(string Key, string Label);

public record BatchDto(int Id, string BatchCode, string? FileName, string ProgramType, string Status,
    int TotalRows, int ValidRows, int InvalidRows, int SkippedRows, int CreatedCount,
    int? CompanyLogoId, int? ProjectId, int? SignatoryId, string? SealKey,
    DateTime CreatedAt, DateTime? CompletedAt, string? CreatedBy);

public record BatchReportRow(int Row, string Status, string? StudentName, string? CertificateId, string? Message);

public record AuditDto(int Id, int? CertificateRowId, string? CertificateCode, string Action, string Summary,
    string? DetailsJson, string? AdminName, DateTime CreatedAt);

public static class CertificateMapping
{
    public static CertificateDto ToDto(this Certificate c) =>
        new(c.Id.ToString(), c.CertificateId, c.ProgramType, c.StudentName, c.StudentEmail, c.College,
            c.Domain, c.TechStack, c.ProjectName, c.ProjectDescription, c.CompanyLogo, c.Signature, c.ProjectLogoUrl, c.StartDate,
            c.EndDate, c.IssueDate, c.Duration, c.SignerName, c.SignerDesignation, c.Status,
            c.RevokedReason, c.RevokedAt, c.CreatedAt, c.UpdatedAt,
            c.CompanySeal, c.RegistrationNumber, c.CompanyLogoId, c.ProjectId, c.SignatoryId, c.BatchId);

    public static CertificatePublicDto ToPublicDto(this Certificate c) =>
        new(c.CertificateId, c.ProgramType, c.StudentName, c.College, c.Domain, c.TechStack, c.ProjectName,
            c.ProjectDescription,
            c.Status == CertificateStatuses.Active && c.CompanyLogo != null ? "company" : null,
            c.Status == CertificateStatuses.Active && c.Signature != null ? "signature" : null,
            c.Status != CertificateStatuses.Active ? null :
                c.ProjectLogoUrl?.StartsWith("project/") == true ? "project/image" : c.ProjectLogoUrl,
            c.StartDate, c.EndDate, c.IssueDate, c.Duration,
            c.SignerName, c.SignerDesignation, c.Status,
            c.Status == CertificateStatuses.Active && c.CompanySeal != null ? "seal" : null);

    public static LogoDto ToDto(this CompanyLogo x) =>
        new(x.Id, x.Name, x.ImageKey, x.IsDefault, x.IsActive, x.IsArchived, x.CreatedAt, x.UpdatedAt);

    public static ProjectDto ToDto(this Project x) =>
        new(x.Id, x.Code, x.Name, x.Description, x.LogoKey, x.TechStack, x.DefaultDomain, x.IsActive, x.IsArchived, x.CreatedAt, x.UpdatedAt);

    public static SignatoryDto ToDto(this Signatory x) =>
        new(x.Id, x.FullName, x.Designation, x.SignatureKey, x.SealKey, x.IsDefault, x.IsActive, x.IsArchived, x.CreatedAt, x.UpdatedAt);

    public static SettingsDto ToDto(this CertificateSetting s) =>
        new(s.OrganizationName, s.WebsiteText, s.VerifyBaseUrl, s.WatermarkMode, s.DefaultProgramType, s.MaxImageMb);

    public static BrandingDto ToBranding(this CertificateSetting s) =>
        new(s.OrganizationName, s.WebsiteText, s.VerifyBaseUrl, s.WatermarkMode);
}
