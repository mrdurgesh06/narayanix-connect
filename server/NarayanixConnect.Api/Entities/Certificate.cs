namespace NarayanixConnect.Api.Entities;

public static class CertificateStatuses
{
    public const string Active = "Active";
    public const string Revoked = "Revoked";
}

public static class CertificateTypes
{
    public const string Internship = "Internship";
    public const string Training = "Training";

    public static bool IsValid(string? value) => value == Internship || value == Training;
}

/// <summary>Table: nrx_con_certificate. One row per issued internship / training certificate.</summary>
public class Certificate : BaseEntity
{
    /// <summary>Public, unguessable ID printed on the certificate, e.g. NXC-INT-2026-7K9Q2M.</summary>
    public string CertificateId { get; set; } = string.Empty;

    public string ProgramType { get; set; } = CertificateTypes.Internship;

    public string StudentName { get; set; } = string.Empty;
    public string? StudentEmail { get; set; }   // private: never returned by the public verify API
    public string College { get; set; } = string.Empty;

    public string Domain { get; set; } = string.Empty;        // e.g. Full-Stack Development
    public string TechStack { get; set; } = string.Empty;     // e.g. React, Node.js, MongoDB
    public string ProjectName { get; set; } = string.Empty;   // e.g. SCORAM
    public string? ProjectDescription { get; set; }           // e.g. an Education Technology Platform
    public string? CompanyLogo { get; set; }
    public string? Signature { get; set; }
    public string? ProjectLogoUrl { get; set; }               // optional
    public string? CompanySeal { get; set; }                  // optional blob key (seals/...)
    public string? RegistrationNumber { get; set; }           // optional student registration / roll number

    // Provenance only (no foreign keys): which master rows were used. The blob keys above are the
    // authoritative snapshot, so editing or archiving a master row never changes an issued certificate.
    public int? CompanyLogoId { get; set; }
    public int? ProjectId { get; set; }
    public int? SignatoryId { get; set; }
    public int? BatchId { get; set; }

    public DateOnly StartDate { get; set; }
    public DateOnly EndDate { get; set; }
    public DateOnly IssueDate { get; set; }
    public string? Duration { get; set; }                     // optional override; otherwise calculated from the dates

    public string SignerName { get; set; } = string.Empty;
    public string SignerDesignation { get; set; } = string.Empty;

    public string Status { get; set; } = CertificateStatuses.Active;
    public string? RevokedReason { get; set; }
    public DateTime? RevokedAt { get; set; }

    public int? CreatedByAdminId { get; set; }
}
