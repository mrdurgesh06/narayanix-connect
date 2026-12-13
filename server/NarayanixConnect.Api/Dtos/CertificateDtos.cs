using NarayanixConnect.Api.Entities;

namespace NarayanixConnect.Api.Dtos;

/// <summary>One certificate as sent by the admin form / one row of the Excel import.</summary>
public class CertificateInput
{
    public string? ProgramType { get; set; }
    public string? StudentName { get; set; }
    public string? StudentEmail { get; set; }
    public string? College { get; set; }
    public string? Domain { get; set; }
    public string? TechStack { get; set; }
    public string? ProjectName { get; set; }
    public string? ProjectDescription { get; set; }
    public string? CompanyLogo { get; set; }
    public string? Signature { get; set; }
    public string? ProjectLogoUrl { get; set; }
    public string? StartDate { get; set; }   // yyyy-MM-dd
    public string? EndDate { get; set; }     // yyyy-MM-dd
    public string? IssueDate { get; set; }   // yyyy-MM-dd, empty = today
    public string? Duration { get; set; }
    public string? SignerName { get; set; }
    public string? SignerDesignation { get; set; }
}

public class BulkCertificateRequest
{
    public List<CertificateInput>? Rows { get; set; }
}

public class RevokeRequest
{
    public string? Reason { get; set; }
}

/// <summary>Everything the admin sees (includes the private e-mail).</summary>
public record CertificateDto(
    string Id, string CertificateId, string ProgramType, string StudentName, string? StudentEmail,
    string College, string Domain, string TechStack, string ProjectName, string? ProjectDescription,
    string? CompanyLogo, string? Signature, string? ProjectLogoUrl, DateOnly StartDate, DateOnly EndDate, DateOnly IssueDate, string? Duration,
    string SignerName, string SignerDesignation, string Status, string? RevokedReason,
    DateTime? RevokedAt, DateTime CreatedAt, DateTime UpdatedAt);

/// <summary>What the public verify page gets: only what is already printed on the certificate. No e-mail.</summary>
public record CertificatePublicDto(
    string CertificateId, string ProgramType, string StudentName, string College, string Domain,
    string TechStack, string ProjectName, string? ProjectDescription, string? CompanyLogo, string? Signature, string? ProjectLogoUrl,
    DateOnly StartDate, DateOnly EndDate, DateOnly IssueDate, string? Duration,
    string SignerName, string SignerDesignation, string Status);

public static class CertificateMapping
{
    public static CertificateDto ToDto(this Certificate c) =>
        new(c.Id.ToString(), c.CertificateId, c.ProgramType, c.StudentName, c.StudentEmail, c.College,
            c.Domain, c.TechStack, c.ProjectName, c.ProjectDescription, c.CompanyLogo, c.Signature, c.ProjectLogoUrl, c.StartDate,
            c.EndDate, c.IssueDate, c.Duration, c.SignerName, c.SignerDesignation, c.Status,
            c.RevokedReason, c.RevokedAt, c.CreatedAt, c.UpdatedAt);

    public static CertificatePublicDto ToPublicDto(this Certificate c) =>
        new(c.CertificateId, c.ProgramType, c.StudentName, c.College, c.Domain, c.TechStack, c.ProjectName,
            c.ProjectDescription,
            c.Status == CertificateStatuses.Active && c.CompanyLogo != null ? "company" : null,
            c.Status == CertificateStatuses.Active && c.Signature != null ? "signature" : null,
            c.Status != CertificateStatuses.Active ? null :
                c.ProjectLogoUrl?.StartsWith("project/") == true ? "project/image" : c.ProjectLogoUrl,
            c.StartDate, c.EndDate, c.IssueDate, c.Duration,
            c.SignerName, c.SignerDesignation, c.Status);
}
