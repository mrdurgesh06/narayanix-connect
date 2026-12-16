using NarayanixConnect.Api.Dtos;
using NarayanixConnect.Api.Entities;

namespace NarayanixConnect.Api.Services;

/// <summary>The text fields of one certificate, before branding is applied (a form or one spreadsheet row).</summary>
public sealed record CertificateFields(
    string? StudentName, string? StudentEmail, string? College, string? RegistrationNumber,
    string? ProgramType, string? Domain, string? TechStack,
    string? StartDate, string? EndDate, string? IssueDate, string? Duration);

/// <summary>
/// Validates the text fields and snapshots the already-resolved master data (project, logo, signatory, seal) onto a new
/// <see cref="Certificate"/>. Pure: no database or Azure, so single issue, bulk issue and tests all share one rule set.
/// </summary>
public static class CertificateFactory
{
    public static (Certificate? Entity, string? Error) Build(
        CertificateFields f, Project project, CompanyLogo? logo, Signatory signatory, string? sealKey, DateTime utcNow)
    {
        var programType = InputValidator.Clean(f.ProgramType);
        if (string.Equals(programType, CertificateTypes.Internship, StringComparison.OrdinalIgnoreCase)) programType = CertificateTypes.Internship;
        else if (string.Equals(programType, CertificateTypes.Training, StringComparison.OrdinalIgnoreCase)) programType = CertificateTypes.Training;

        var studentName = InputValidator.Clean(f.StudentName);
        var email = InputValidator.Clean(f.StudentEmail);
        var college = InputValidator.Clean(f.College);
        var registration = InputValidator.Clean(f.RegistrationNumber);
        var domain = InputValidator.Clean(f.Domain);
        var techStack = InputValidator.Clean(f.TechStack);
        var duration = InputValidator.Clean(f.Duration);

        if (domain.Length == 0) domain = InputValidator.Clean(project.DefaultDomain);
        if (techStack.Length == 0) techStack = InputValidator.Clean(project.TechStack);

        if (!CertificateTypes.IsValid(programType)) return (null, "Program type must be Internship or Training.");
        if (studentName.Length == 0) return (null, "Student name is required.");
        if (college.Length == 0) return (null, "College / institute is required.");
        if (domain.Length == 0) return (null, "Domain is required (the project has no default domain).");
        if (techStack.Length == 0) return (null, "Technology stack is required (the project has none saved).");

        var tooLong = InputValidator.FirstTooLong(
            ("Student name", studentName, 150), ("College", college, 200), ("Registration number", registration, 60),
            ("Domain", domain, 150), ("Tech stack", techStack, 300), ("Duration", duration, 50));
        if (tooLong is not null) return (null, tooLong);

        if (email.Length > 0 && !InputValidator.IsValidEmail(email))
            return (null, "Please enter a valid student email address (or leave it empty).");

        if (!CertificateRules.TryDate(f.StartDate, out var start) || !CertificateRules.TryDate(f.EndDate, out var end))
            return (null, "Start date and end date are required (format yyyy-mm-dd).");
        if (end < start) return (null, "End date cannot be before the start date.");

        DateOnly issue;
        if (string.IsNullOrWhiteSpace(f.IssueDate)) issue = CertificateRules.TodayIndia(utcNow);
        else if (!CertificateRules.TryDate(f.IssueDate, out issue)) return (null, "Issue date must be in the format yyyy-mm-dd.");

        return (new Certificate
        {
            ProgramType = programType,
            StudentName = studentName,
            StudentEmail = email.Length == 0 ? null : email.ToLowerInvariant(),
            College = college,
            RegistrationNumber = registration.Length == 0 ? null : registration,
            Domain = domain,
            TechStack = techStack,
            // Snapshot of the master data at issue time. Later edits / archiving of the masters never touch these.
            ProjectName = project.Name,
            ProjectDescription = string.IsNullOrWhiteSpace(project.Description) ? null : project.Description,
            ProjectLogoUrl = string.IsNullOrWhiteSpace(project.LogoKey) ? null : project.LogoKey,
            ProjectId = project.Id,
            CompanyLogo = logo?.ImageKey,
            CompanyLogoId = logo?.Id,
            SignerName = signatory.FullName,
            SignerDesignation = signatory.Designation,
            Signature = string.IsNullOrWhiteSpace(signatory.SignatureKey) ? null : signatory.SignatureKey,
            SignatoryId = signatory.Id,
            CompanySeal = string.IsNullOrWhiteSpace(sealKey) ? null : sealKey,
            StartDate = start,
            EndDate = end,
            IssueDate = issue,
            Duration = duration.Length == 0 ? null : duration,
            Status = CertificateStatuses.Active
        }, null);
    }

    /// <summary>
    /// Works out which seal to print: the signatory's own (empty), none ("none"), or one of the registered seals.
    /// </summary>
    public static (string? Key, string? Error) ResolveSeal(string? requested, Signatory signatory, IReadOnlyCollection<string> registeredSeals)
    {
        var r = InputValidator.Clean(requested);
        if (r.Length == 0) return (signatory.SealKey, null);
        if (string.Equals(r, "none", StringComparison.OrdinalIgnoreCase)) return (null, null);
        if (!CertificateAssets.Valid(r, "seal") || !registeredSeals.Contains(r))
            return (null, "The selected company seal is not available.");
        return (r, null);
    }
}
