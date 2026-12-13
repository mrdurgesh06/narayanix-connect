using NarayanixConnect.Api.Services;
using System.Globalization;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NarayanixConnect.Api.Data;
using NarayanixConnect.Api.Dtos;
using NarayanixConnect.Api.Entities;
using NarayanixConnect.Api.Options;
using NarayanixConnect.Api.Security;

namespace NarayanixConnect.Api.Controllers;

/// <summary>
/// Admin panel: issue (single or bulk from Excel), edit, revoke / restore and delete
/// internship + training certificates.
/// </summary>
[ApiController]
[Route("api/admin/certificates")]
[Authorize]
public class AdminCertificatesController : ControllerBase
{
    private const int MaxBulkRows = 500;
    private const long MaxLogoBytes = 3 * 1024 * 1024;

    // No 0/O, 1/I look-alikes: IDs are read out and typed by people.
    private const string IdAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    private readonly AppDbContext _db;
    private readonly CertificateAssets _uploads;
    private readonly ILogger<AdminCertificatesController> _logger;

    public AdminCertificatesController(AppDbContext db, CertificateAssets uploads, ILogger<AdminCertificatesController> logger)
    {
        _db = db;
        _uploads = uploads;
        _logger = logger;
    }

    private async Task<bool> Available(IEnumerable<Certificate> certs)
    {
        try
        {
            var keys = certs.SelectMany(c => new[] { c.CompanyLogo, c.Signature,
                CertificateAssets.Valid(c.ProjectLogoUrl, "project") ? c.ProjectLogoUrl : null });
            foreach (var key in keys.OfType<string>().Distinct())
            {
                var bytes = await _uploads.Read(key, HttpContext.RequestAborted);
                if (bytes == null || !HasValidSignature(Path.GetExtension(key).ToLowerInvariant(), bytes, bytes.Length))
                    return false;
            }
            return true;
        }
        catch (Exception) { return false; }
    }

    /* ---------------- list ---------------- */

    [HttpGet]
    [RequirePermission(PermissionCatalog.CertificatesView)]
    public async Task<IActionResult> GetAll()
    {
        try
        {
            var items = await _db.Certificates.AsNoTracking()
                .OrderByDescending(c => c.CreatedAt)
                .Take(5000)
                .ToListAsync();

            return Ok(items.Select(c => c.ToDto()));
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Load certificates failed");
            return StatusCode(500, new { success = false, message = "Unable to load certificates." });
        }
    }

    /* ---------------- create (single) ---------------- */

    [HttpPost]
    [RequirePermission(PermissionCatalog.CertificatesCreate)]
    public async Task<IActionResult> Create([FromBody] CertificateInput? input)
    {
        var (entity, error) = Build(input);
        if (entity is null)
        {
            return BadRequest(new { success = false, message = error });
        }

        try
        {
            if (!await Available(new[] { entity })) return BadRequest(new { message = "Selected Azure image is invalid or unavailable. Check storage and reselect." });
            entity.CreatedByAdminId = User.AdminId();
            entity.CertificateId = await NewIdAsync(entity.ProgramType, entity.IssueDate.Year, new HashSet<string>());

            _db.Certificates.Add(entity);
            await _db.SaveChangesAsync();

            return StatusCode(StatusCodes.Status201Created, new
            {
                success = true,
                message = "Certificate created.",
                data = entity.ToDto()
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Create certificate failed");
            return StatusCode(500, new { success = false, message = "Unable to create the certificate." });
        }
    }

    /* ---------------- bulk (Excel rows parsed in the browser) ---------------- */

    [HttpPost("bulk")]
    [RequirePermission(PermissionCatalog.CertificatesCreate)]
    public async Task<IActionResult> Bulk([FromBody] BulkCertificateRequest? request)
    {
        var rows = request?.Rows;
        if (rows is null || rows.Count == 0)
        {
            return BadRequest(new { success = false, message = "No rows to import." });
        }

        if (rows.Count > MaxBulkRows)
        {
            return BadRequest(new { success = false, message = $"Please import at most {MaxBulkRows} rows at a time." });
        }

        // All-or-nothing: if even one row is wrong nothing is created, so the admin can fix the
        // sheet and upload it again without ending up with duplicates.
        var entities = new List<Certificate>();
        var errors = new List<object>();

        for (var i = 0; i < rows.Count; i++)
        {
            var (entity, error) = Build(rows[i]);
            if (entity is null)
            {
                errors.Add(new { index = i, message = error });
            }
            else
            {
                entities.Add(entity);
            }
        }

        if (errors.Count > 0)
        {
            return BadRequest(new
            {
                success = false,
                message = $"{errors.Count} row(s) have problems. Nothing was imported.",
                errors
            });
        }

        try
        {
            if (!await Available(entities)) return BadRequest(new { message = "Selected Azure image is invalid or unavailable. Check storage and reselect." });
            var adminId = User.AdminId();
            var used = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var entity in entities)
            {
                entity.CreatedByAdminId = adminId;
                entity.CertificateId = Candidate(entity.ProgramType, entity.IssueDate.Year, used);
            }
            // Check all generated IDs with a single SQL round trip per attempt.
            for (int attempt = 0; attempt < 5; attempt++)
            {
                var candidates = entities.Select(e => e.CertificateId).ToArray();
                var taken = await _db.Certificates.Where(c => candidates.Contains(c.CertificateId))
                    .Select(c => c.CertificateId).ToListAsync();
                if (taken.Count == 0) break;
                if (attempt == 4) throw new InvalidOperationException("Certificate ID collision");
                foreach (var row in entities.Where(e => taken.Contains(e.CertificateId)))
                    row.CertificateId = Candidate(row.ProgramType, row.IssueDate.Year, used);
            }

            _db.Certificates.AddRange(entities);
            await _db.SaveChangesAsync();

            return StatusCode(StatusCodes.Status201Created, new
            {
                success = true,
                message = $"{entities.Count} certificate(s) created.",
                count = entities.Count,
                data = entities.Select(c => c.ToDto())
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Bulk certificate import failed");
            return StatusCode(500, new { success = false, message = "Unable to import the certificates." });
        }
    }

    /* ---------------- edit ---------------- */

    [HttpPut("{id:int}")]
    [RequirePermission(PermissionCatalog.CertificatesEdit)]
    public async Task<IActionResult> Update(int id, [FromBody] CertificateInput? input)
    {
        var (changes, error) = Build(input);
        if (changes is null)
        {
            return BadRequest(new { success = false, message = error });
        }

        try
        {
            var cert = await _db.Certificates.FirstOrDefaultAsync(c => c.Id == id);
            if (cert is null)
            {
                return NotFound(new { success = false, message = "Certificate not found." });
            }

            if (!await Available(new[] { changes })) return BadRequest(new { message = "Selected Azure image is invalid or unavailable. Check storage and reselect." });
            // The printed ID never changes (QR codes already point to it).
            cert.ProgramType = changes.ProgramType;
            cert.StudentName = changes.StudentName;
            cert.StudentEmail = changes.StudentEmail;
            cert.College = changes.College;
            cert.Domain = changes.Domain;
            cert.TechStack = changes.TechStack;
            cert.ProjectName = changes.ProjectName;
            cert.ProjectDescription = changes.ProjectDescription;
            cert.CompanyLogo = changes.CompanyLogo;
            cert.Signature = changes.Signature;
            cert.ProjectLogoUrl = changes.ProjectLogoUrl;
            cert.StartDate = changes.StartDate;
            cert.EndDate = changes.EndDate;
            cert.IssueDate = changes.IssueDate;
            cert.Duration = changes.Duration;
            cert.SignerName = changes.SignerName;
            cert.SignerDesignation = changes.SignerDesignation;

            await _db.SaveChangesAsync();
            return Ok(new { success = true, message = "Certificate updated.", data = cert.ToDto() });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Update certificate failed");
            return StatusCode(500, new { success = false, message = "Unable to update the certificate." });
        }
    }

    /* ---------------- revoke / restore ---------------- */

    [HttpPost("{id:int}/revoke")]
    [RequirePermission(PermissionCatalog.CertificatesEdit)]
    public async Task<IActionResult> Revoke(int id, [FromBody] RevokeRequest? request)
    {
        var reason = InputValidator.Clean(request?.Reason);
        if (reason.Length > 300)
        {
            return BadRequest(new { success = false, message = "Reason is too long (maximum 300 characters)." });
        }

        var cert = await _db.Certificates.FirstOrDefaultAsync(c => c.Id == id);
        if (cert is null)
        {
            return NotFound(new { success = false, message = "Certificate not found." });
        }

        cert.Status = CertificateStatuses.Revoked;
        cert.RevokedReason = reason.Length == 0 ? null : reason;
        cert.RevokedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync();

        return Ok(new { success = true, message = "Certificate revoked.", data = cert.ToDto() });
    }

    [HttpPost("{id:int}/restore")]
    [RequirePermission(PermissionCatalog.CertificatesEdit)]
    public async Task<IActionResult> Restore(int id)
    {
        var cert = await _db.Certificates.FirstOrDefaultAsync(c => c.Id == id);
        if (cert is null)
        {
            return NotFound(new { success = false, message = "Certificate not found." });
        }

        cert.Status = CertificateStatuses.Active;
        cert.RevokedReason = null;
        cert.RevokedAt = null;
        await _db.SaveChangesAsync();

        return Ok(new { success = true, message = "Certificate restored.", data = cert.ToDto() });
    }

    /* ---------------- delete ---------------- */

    [HttpDelete("{id:int}")]
    [RequirePermission(PermissionCatalog.CertificatesDelete)]
    public async Task<IActionResult> Delete(int id)
    {
        var cert = await _db.Certificates.FirstOrDefaultAsync(c => c.Id == id);
        if (cert is null)
        {
            return NotFound(new { success = false, message = "Certificate not found." });
        }

        _db.Certificates.Remove(cert);
        await _db.SaveChangesAsync();

        return Ok(new { success = true, message = "Certificate deleted." });
    }

    /* ---------------- project logo upload ---------------- */

    [HttpGet("assets/{kind}")]
    public async Task<IActionResult> Assets(string kind, [FromQuery] string? key)
    {
        if (!User.HasPermission(PermissionCatalog.CertificatesCreate) &&
            !User.HasPermission(PermissionCatalog.CertificatesEdit)) return Forbid();
        if (kind is not ("company" or "signature" or "project")) return BadRequest();
        Response.Headers.CacheControl = "private, no-store";
        try
        {
            var ct = HttpContext.RequestAborted;
            if (key != null)
            {
                if (!CertificateAssets.Valid(key, kind)) return BadRequest();
                var bytes = await _uploads.Read(key, ct);
                return bytes == null ? NotFound() : File(bytes, CertificateAssets.Mime(key));
            }
            var keys = new List<string>();
            await foreach (var blob in _uploads.Store.GetBlobsAsync(prefix: kind + "/", cancellationToken: ct))
                if (CertificateAssets.Valid(blob.Name, kind) && blob.Properties.ContentLength is > 0 and <= MaxLogoBytes)
                    keys.Add(blob.Name);
            return Ok(keys);
        }
        catch (Exception) { return StatusCode(503, new { message = "Cannot read Azure assets. Check container and credentials." }); }
    }

    [HttpPost("project-logo")]
    [RequestSizeLimit(MaxLogoBytes + 1024 * 1024)]
    public Task<IActionResult> LegacyUpload(IFormFile? image) => UploadProjectLogo("project", image);

    [HttpPost("assets/{kind}")]
    [RequestSizeLimit(MaxLogoBytes + 1024 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxLogoBytes + 1024 * 1024)]
    public async Task<IActionResult> UploadProjectLogo(string kind, IFormFile? image)
    {
        if (!User.HasPermission(PermissionCatalog.CertificatesCreate) &&
            !User.HasPermission(PermissionCatalog.CertificatesEdit)) return Forbid();
        if (kind is not ("company" or "signature" or "project")) return BadRequest();
        if (image is null || image.Length == 0)
        {
            return BadRequest(new { success = false, message = "No file uploaded." });
        }

        if (image.Length > MaxLogoBytes)
        {
            return BadRequest(new { success = false, message = "File is too large (maximum 3 MB)." });
        }

        // SVG is not allowed (it can carry scripts).
        var extension = Path.GetExtension(image.FileName).ToLowerInvariant();
        if (extension is not (".png" or ".jpg" or ".jpeg" or ".webp"))
        {
            return BadRequest(new { success = false, message = "Only PNG, JPG or WEBP images are allowed." });
        }

        try
        {
            var header = new byte[12];
            int read;
            await using (var stream = image.OpenReadStream())
            {
                read = await stream.ReadAsync(header.AsMemory(0, header.Length));
            }

            if (!HasValidSignature(extension, header, read))
            {
                return BadRequest(new { success = false, message = "The file is not a valid image." });
            }

            var label = System.Text.RegularExpressions.Regex.Replace(
                Path.GetFileNameWithoutExtension(image.FileName), "[^A-Za-z0-9_-]", "-").Trim('-','_');
            if (label.Length == 0) label = kind;
            var key = $"{kind}/{label[..Math.Min(label.Length, 100)]}-{Guid.NewGuid():N}{extension}";
            await using var source = image.OpenReadStream();
            await _uploads.Store.GetBlobClient(key).UploadAsync(source, overwrite: false,
                cancellationToken: HttpContext.RequestAborted);
            return Ok(new { image = key });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Project logo upload failed");
            return StatusCode(500, new { success = false, message = "Unable to upload the image." });
        }
    }

    /* ---------------- helpers ---------------- */

    /// <summary>Validates one certificate (form or Excel row). Returns the entity (no ID yet) or an error text.</summary>
    private static (Certificate? Entity, string? Error) Build(CertificateInput? input)
    {
        if (input is null)
        {
            return (null, "No data received.");
        }

        var programType = InputValidator.Clean(input.ProgramType);
        // Be forgiving with case: "internship", "TRAINING" ...
        if (string.Equals(programType, CertificateTypes.Internship, StringComparison.OrdinalIgnoreCase))
        {
            programType = CertificateTypes.Internship;
        }
        else if (string.Equals(programType, CertificateTypes.Training, StringComparison.OrdinalIgnoreCase))
        {
            programType = CertificateTypes.Training;
        }

        var studentName = InputValidator.Clean(input.StudentName);
        var email = InputValidator.Clean(input.StudentEmail);
        var college = InputValidator.Clean(input.College);
        var domain = InputValidator.Clean(input.Domain);
        var techStack = InputValidator.Clean(input.TechStack);
        var projectName = InputValidator.Clean(input.ProjectName);
        var projectDescription = InputValidator.Clean(input.ProjectDescription);
        var logoUrl = InputValidator.Clean(input.ProjectLogoUrl);
        var duration = InputValidator.Clean(input.Duration);
        var signerName = InputValidator.Clean(input.SignerName);
        var signerDesignation = InputValidator.Clean(input.SignerDesignation);

        if (!CertificateTypes.IsValid(programType))
        {
            return (null, "Program type must be Internship or Training.");
        }

        if (studentName.Length == 0 || college.Length == 0 || domain.Length == 0 ||
            techStack.Length == 0 || projectName.Length == 0)
        {
            return (null, "Student name, college, domain, tech stack and project name are required.");
        }

        if (signerName.Length == 0 || signerDesignation.Length == 0)
        {
            return (null, "Signer name and designation are required.");
        }

        var tooLong = InputValidator.FirstTooLong(
            ("Student name", studentName, 150), ("College", college, 200), ("Domain", domain, 150),
            ("Tech stack", techStack, 300), ("Project name", projectName, 150),
            ("Project description", projectDescription, 200), ("Duration", duration, 50),
            ("Signer name", signerName, 100), ("Signer designation", signerDesignation, 100),
            ("Project logo URL", logoUrl, 500));
        if (tooLong is not null)
        {
            return (null, tooLong);
        }

        if (email.Length > 0 && !InputValidator.IsValidEmail(email))
        {
            return (null, "Please enter a valid student email address (or leave it empty).");
        }

        var company = string.IsNullOrEmpty(input.CompanyLogo) ? null : input.CompanyLogo;
        var signature = string.IsNullOrEmpty(input.Signature) ? null : input.Signature;
        if ((company != null && !CertificateAssets.Valid(company, "company")) ||
            (signature != null && !CertificateAssets.Valid(signature, "signature")))
            return (null, "Invalid company logo or signature.");

        if (logoUrl.Length > 0 && !CertificateAssets.Valid(logoUrl, "project") &&
            !(Uri.TryCreate(logoUrl, UriKind.Absolute, out var uri) &&
              (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps)))
        {
            return (null, "Project logo must be a valid http(s) link.");
        }

        if (!TryDate(input.StartDate, out var start) || !TryDate(input.EndDate, out var end))
        {
            return (null, "Start date and end date are required (format yyyy-mm-dd).");
        }

        if (end < start)
        {
            return (null, "End date cannot be before the start date.");
        }

        DateOnly issue;
        if (string.IsNullOrWhiteSpace(input.IssueDate))
        {
            // India time, so a certificate made late in the evening is not dated "yesterday".
            issue = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(5.5));
        }
        else if (!TryDate(input.IssueDate, out issue))
        {
            return (null, "Issue date must be in the format yyyy-mm-dd.");
        }

        return (new Certificate
        {
            ProgramType = programType,
            StudentName = studentName,
            StudentEmail = email.Length == 0 ? null : email.ToLowerInvariant(),
            College = college,
            Domain = domain,
            TechStack = techStack,
            ProjectName = projectName,
            ProjectDescription = projectDescription.Length == 0 ? null : projectDescription,
            CompanyLogo = company, Signature = signature,
            ProjectLogoUrl = logoUrl.Length == 0 ? null : logoUrl,
            StartDate = start,
            EndDate = end,
            IssueDate = issue,
            Duration = duration.Length == 0 ? null : duration,
            SignerName = signerName,
            SignerDesignation = signerDesignation,
            Status = CertificateStatuses.Active
        }, null);
    }

    private static bool TryDate(string? value, out DateOnly date) =>
        DateOnly.TryParseExact((value ?? string.Empty).Trim(), "yyyy-MM-dd",
            CultureInfo.InvariantCulture, DateTimeStyles.None, out date);

    /// <summary>NXC-INT-2026-7K9Q2M (INT = Internship, TRN = Training). Random, so IDs cannot be guessed.</summary>
    private static string Candidate(string type, int year, HashSet<string> used)
    {
        var code = type == CertificateTypes.Training ? "TRN" : "INT";
        string id;
        do { id = $"NXC-{code}-{year}-{RandomNumberGenerator.GetString(IdAlphabet, 6)}"; }
        while (!used.Add(id));
        return id;
    }

    private async Task<string> NewIdAsync(string programType, int year, HashSet<string> used)
    {
        var code = programType == CertificateTypes.Training ? "TRN" : "INT";

        for (var attempt = 0; attempt < 20; attempt++)
        {
            var suffix = new string(Enumerable.Range(0, 6)
                .Select(_ => IdAlphabet[RandomNumberGenerator.GetInt32(IdAlphabet.Length)])
                .ToArray());

            var id = $"NXC-{code}-{year}-{suffix}";

            if (used.Contains(id) || await _db.Certificates.AnyAsync(c => c.CertificateId == id))
            {
                continue;
            }

            used.Add(id);
            return id;
        }

        throw new InvalidOperationException("Could not generate a unique certificate ID.");
    }

    private static bool HasValidSignature(string extension, byte[] h, int length) => extension switch
    {
        ".png" => length >= 8 && h[0] == 0x89 && h[1] == 0x50 && h[2] == 0x4E && h[3] == 0x47,
        ".jpg" or ".jpeg" => length >= 3 && h[0] == 0xFF && h[1] == 0xD8 && h[2] == 0xFF,
        ".webp" => length >= 12 && h[0] == 0x52 && h[1] == 0x49 && h[2] == 0x46 && h[3] == 0x46
                   && h[8] == 0x57 && h[9] == 0x45 && h[10] == 0x42 && h[11] == 0x50,
        _ => false
    };
}
