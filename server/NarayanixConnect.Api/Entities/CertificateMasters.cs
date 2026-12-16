namespace NarayanixConnect.Api.Entities;

/// <summary>Table: nrx_con_company_logo. A saved company logo; the image itself lives in Azure Blob (company/).</summary>
public class CompanyLogo : BaseEntity
{
    public string Name { get; set; } = string.Empty;
    /// <summary>Blob key, e.g. company/narayanix-v20261213101500-1a2b3c4d.png. Never overwritten: a replacement gets a new key.</summary>
    public string ImageKey { get; set; } = string.Empty;
    public bool IsDefault { get; set; }
    public bool IsActive { get; set; } = true;
    public bool IsArchived { get; set; }
    public int? CreatedByAdminId { get; set; }
    public int? UpdatedByAdminId { get; set; }
}

/// <summary>Table: nrx_con_project. Project master data (SCORAM, Dialoo, ...). Logo lives in Azure Blob (project/).</summary>
public class Project : BaseEntity
{
    /// <summary>Short unique code, upper case (A-Z, 0-9, '-'), e.g. SCORAM.</summary>
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? LogoKey { get; set; }
    public string? TechStack { get; set; }
    public string? DefaultDomain { get; set; }
    public bool IsActive { get; set; } = true;
    public bool IsArchived { get; set; }
    public int? CreatedByAdminId { get; set; }
    public int? UpdatedByAdminId { get; set; }
}

/// <summary>Table: nrx_con_signatory. Authorised signer: name, designation, signature image (signature/) and optional seal (seals/).</summary>
public class Signatory : BaseEntity
{
    public string FullName { get; set; } = string.Empty;
    public string Designation { get; set; } = string.Empty;
    public string SignatureKey { get; set; } = string.Empty;
    public string? SealKey { get; set; }
    public bool IsDefault { get; set; }
    public bool IsActive { get; set; } = true;
    public bool IsArchived { get; set; }
    public int? CreatedByAdminId { get; set; }
    public int? UpdatedByAdminId { get; set; }
}

public static class BatchStatuses
{
    public const string Completed = "Completed";
    public const string CompletedWithSkips = "CompletedWithSkips";
}

/// <summary>
/// Table: nrx_con_certificate_batch. One Excel/CSV bulk run. RequestKey is a client-generated idempotency key:
/// the same key can never create a second batch, so a retried request cannot issue duplicates.
/// </summary>
public class CertificateBatch : BaseEntity
{
    public string BatchCode { get; set; } = string.Empty;
    public string RequestKey { get; set; } = string.Empty;
    public string? FileName { get; set; }
    public string ProgramType { get; set; } = CertificateTypes.Internship;
    public string Status { get; set; } = BatchStatuses.Completed;
    public int TotalRows { get; set; }
    public int ValidRows { get; set; }
    public int InvalidRows { get; set; }
    public int SkippedRows { get; set; }
    public int CreatedCount { get; set; }
    public int? CompanyLogoId { get; set; }
    public int? ProjectId { get; set; }
    public int? SignatoryId { get; set; }
    public string? SealKey { get; set; }
    /// <summary>JSON array: one entry per spreadsheet row (created / skipped + reason). Source of the Excel report.</summary>
    public string? ReportJson { get; set; }
    public int? CreatedByAdminId { get; set; }
    public DateTime? CompletedAt { get; set; }
}

public static class WatermarkModes
{
    public const string Project = "project";
    public const string Company = "company";
    public const string None = "none";

    public static bool IsValid(string? v) => v is Project or Company or None;
}

/// <summary>Table: nrx_con_certificate_setting (singleton: one row, Id = 1). Created with defaults on first use.</summary>
public class CertificateSetting : BaseEntity
{
    public const int SingletonId = 1;

    public string OrganizationName { get; set; } = "NarayaniX Connect";
    public string WebsiteText { get; set; } = "www.narayanixconnect.in";
    /// <summary>The QR code / verification link is {VerifyBaseUrl}/{certificateId}.</summary>
    public string VerifyBaseUrl { get; set; } = "https://narayanixconnect.in/verify";
    public string WatermarkMode { get; set; } = WatermarkModes.Project;
    public string DefaultProgramType { get; set; } = CertificateTypes.Internship;
    /// <summary>Maximum size of an uploaded logo / signature / seal image, in MB (1-5).</summary>
    public int MaxImageMb { get; set; } = 3;
    public int? UpdatedByAdminId { get; set; }
}

/// <summary>Table: nrx_con_certificate_audit. Append-only trail of certificate (and master-data) changes.</summary>
public class CertificateAuditLog : BaseEntity
{
    public int? CertificateRowId { get; set; }
    public string? CertificateCode { get; set; }
    public string Action { get; set; } = string.Empty;
    public string Summary { get; set; } = string.Empty;
    public string? DetailsJson { get; set; }
    public int? AdminId { get; set; }
    public string? AdminName { get; set; }
}
