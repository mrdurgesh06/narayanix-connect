using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NarayanixConnect.Api.Data;
using NarayanixConnect.Api.Dtos;
using NarayanixConnect.Api.Entities;
using NarayanixConnect.Api.Security;
using NarayanixConnect.Api.Services;

namespace NarayanixConnect.Api.Controllers;

/// <summary>
/// Admin panel: issue, edit, repair assets, revoke / restore and delete internship + training certificates.
/// Branding (logo, project, signatory, seal) is always chosen by ID and resolved here from the SQL master tables;
/// the certificate stores a snapshot of the blob keys, so later changes to a master never alter an issued certificate.
/// </summary>
[ApiController]
[Route("api/admin/certificates")]
[Authorize]
public class AdminCertificatesController(AppDbContext db, CertificateAssets assets, BrandingResolver branding,
    AuditService audit, ILogger<AdminCertificatesController> logger) : ControllerBase
{
    /* ---------------- list ---------------- */

    /// <summary>Without ?page the old array response is kept (older browser tabs); with it: server-side search / filter / paging.</summary>
    [HttpGet]
    [RequirePermission(PermissionCatalog.CertificatesView)]
    public async Task<IActionResult> GetAll([FromQuery] int? page, [FromQuery] int pageSize = 20, [FromQuery] string? search = null,
        [FromQuery] string? type = null, [FromQuery] string? status = null, [FromQuery] int? projectId = null,
        [FromQuery] int? batchId = null, [FromQuery] bool needsRepair = false, CancellationToken ct = default)
    {
        try
        {
            if (page is null)
            {
                var all = await db.Certificates.AsNoTracking().OrderByDescending(c => c.CreatedAt).Take(5000).ToListAsync(ct);
                return Ok(all.Select(c => c.ToDto()));
            }

            var p = Math.Max(1, page.Value);
            var size = Math.Clamp(pageSize, 1, 100);
            IQueryable<Certificate> q = db.Certificates.AsNoTracking();

            if (type is CertificateTypes.Internship or CertificateTypes.Training) q = q.Where(c => c.ProgramType == type);
            if (status is CertificateStatuses.Active or CertificateStatuses.Revoked) q = q.Where(c => c.Status == status);
            if (projectId is not null) q = q.Where(c => c.ProjectId == projectId);
            if (batchId is not null) q = q.Where(c => c.BatchId == batchId);
            if (needsRepair) q = q.Where(c => c.CompanyLogo == null || c.Signature == null);

            var term = (search ?? string.Empty).Trim();
            if (term.Length > 0)
                q = q.Where(c => c.CertificateId.Contains(term) || c.StudentName.Contains(term) || c.College.Contains(term) ||
                                 c.ProjectName.Contains(term) || c.Domain.Contains(term) ||
                                 (c.StudentEmail != null && c.StudentEmail.Contains(term)) ||
                                 (c.RegistrationNumber != null && c.RegistrationNumber.Contains(term)));

            var total = await q.CountAsync(ct);
            var rows = await q.OrderByDescending(c => c.CreatedAt).ThenByDescending(c => c.Id)
                .Skip((p - 1) * size).Take(size).ToListAsync(ct);

            var counts = await db.Certificates.AsNoTracking().GroupBy(_ => 1).Select(g => new
            {
                total = g.Count(),
                internship = g.Count(c => c.ProgramType == CertificateTypes.Internship),
                training = g.Count(c => c.ProgramType == CertificateTypes.Training),
                revoked = g.Count(c => c.Status == CertificateStatuses.Revoked),
                needsRepair = g.Count(c => c.CompanyLogo == null || c.Signature == null)
            }).FirstOrDefaultAsync(ct);

            return Ok(new
            {
                success = true,
                data = new PagedResult<CertificateDto>(rows.Select(c => c.ToDto()).ToList(), total, p, size),
                counts = counts ?? new { total = 0, internship = 0, training = 0, revoked = 0, needsRepair = 0 }
            });
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Load certificates failed");
            return StatusCode(500, new { success = false, message = "Unable to load certificates." });
        }
    }

    [HttpGet("{id:int}")]
    [RequirePermission(PermissionCatalog.CertificatesView)]
    public async Task<IActionResult> GetOne(int id, CancellationToken ct)
    {
        var cert = await db.Certificates.AsNoTracking().FirstOrDefaultAsync(c => c.Id == id, ct);
        return cert is null ? NotFound(new { success = false, message = "Certificate not found." }) : Ok(new { success = true, data = cert.ToDto() });
    }

    [HttpGet("{id:int}/audit")]
    [RequirePermission(PermissionCatalog.CertificatesView)]
    public async Task<IActionResult> Audit(int id, CancellationToken ct)
    {
        var rows = await db.CertificateAudits.AsNoTracking().Where(a => a.CertificateRowId == id)
            .OrderByDescending(a => a.CreatedAt).ThenByDescending(a => a.Id).Take(200).ToListAsync(ct);
        return Ok(new
        {
            success = true,
            data = rows.Select(a => new AuditDto(a.Id, a.CertificateRowId, a.CertificateCode, a.Action, a.Summary, a.DetailsJson, a.AdminName, a.CreatedAt))
        });
    }

    /* ---------------- create (single) ---------------- */

    [HttpPost]
    [RequirePermission(PermissionCatalog.CertificatesCreate)]
    public async Task<IActionResult> Create([FromBody] CertificateInput? input, CancellationToken ct)
    {
        if (input is null) return BadRequest(new { success = false, message = "No data received." });

        var (project, projectError) = await branding.ProjectAsync(input.ProjectId, ct);
        if (project is null) return BadRequest(new { success = false, message = projectError });
        var (signatory, sigError) = await branding.SignatoryAsync(input.SignatoryId, ct);
        if (signatory is null) return BadRequest(new { success = false, message = sigError });
        var (logo, logoError) = await branding.LogoAsync(input.CompanyLogoId, ct);
        if (logoError is not null) return BadRequest(new { success = false, message = logoError });
        var (sealKey, sealError) = CertificateFactory.ResolveSeal(input.SealKey, signatory, await branding.SealsAsync(ct));
        if (sealError is not null) return BadRequest(new { success = false, message = sealError });

        var (entity, error) = CertificateFactory.Build(ToFields(input), project, logo, signatory, sealKey, DateTime.UtcNow);
        if (entity is null) return BadRequest(new { success = false, message = error });

        try
        {
            if (!input.ConfirmDuplicate)
            {
                var existing = await DuplicateFinder.ExistingAsync(db, new[] { entity.StudentName }, ct);
                var dupes = DuplicateFinder.Match(existing, entity);
                if (dupes.Count > 0)
                    return Conflict(new
                    {
                        success = false,
                        code = "POSSIBLE_DUPLICATE",
                        message = $"{entity.StudentName} already has an active {entity.ProgramType.ToLowerInvariant()} certificate for {entity.ProjectName}.",
                        duplicates = dupes
                    });
            }

            entity.CreatedByAdminId = User.AdminId();
            entity.CertificateId = await NewIdAsync(entity.ProgramType, entity.IssueDate.Year, ct);
            db.Certificates.Add(entity);
            await db.SaveChangesAsync(ct);

            await audit.AddAsync(User, "Certificate.Created", $"Certificate {entity.CertificateId} issued to {entity.StudentName}", entity,
                new { entity.ProjectName, entity.ProgramType, entity.CompanyLogo, entity.Signature, entity.CompanySeal, entity.ProjectLogoUrl }, ct);
            await db.SaveChangesAsync(ct);

            return StatusCode(StatusCodes.Status201Created, new { success = true, message = "Certificate created.", data = entity.ToDto() });
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Create certificate failed");
            return StatusCode(500, new { success = false, message = "Unable to create the certificate." });
        }
    }

    /* ---------------- edit ---------------- */

    /// <summary>
    /// Edit text fields. Branding fields are optional: leave them empty to keep what the certificate already has.
    /// The certificate ID, QR code and verification link never change.
    /// </summary>
    [HttpPut("{id:int}")]
    [RequirePermission(PermissionCatalog.CertificatesEdit)]
    public async Task<IActionResult> Update(int id, [FromBody] CertificateInput? input, CancellationToken ct)
    {
        if (input is null) return BadRequest(new { success = false, message = "No data received." });
        var cert = await db.Certificates.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (cert is null) return NotFound(new { success = false, message = "Certificate not found." });

        // Start from the certificate's own snapshot, override only what was explicitly selected.
        var project = new Project
        {
            Id = cert.ProjectId ?? 0, Name = cert.ProjectName, Description = cert.ProjectDescription,
            LogoKey = cert.ProjectLogoUrl, DefaultDomain = cert.Domain, TechStack = cert.TechStack
        };
        var signatory = new Signatory
        {
            Id = cert.SignatoryId ?? 0, FullName = cert.SignerName, Designation = cert.SignerDesignation,
            SignatureKey = cert.Signature ?? string.Empty, SealKey = cert.CompanySeal
        };
        var logo = cert.CompanyLogo is null ? null : new CompanyLogo { Id = cert.CompanyLogoId ?? 0, ImageKey = cert.CompanyLogo };

        if (input.ProjectId is not null)
        {
            var (p, e) = await branding.ProjectAsync(input.ProjectId, ct);
            if (p is null) return BadRequest(new { success = false, message = e });
            project = p;
        }
        if (input.SignatoryId is not null)
        {
            var (s, e) = await branding.SignatoryAsync(input.SignatoryId, ct);
            if (s is null) return BadRequest(new { success = false, message = e });
            signatory = s;
        }
        if (input.CompanyLogoId is not null)
        {
            var (l, e) = await branding.LogoAsync(input.CompanyLogoId, ct);
            if (l is null) return BadRequest(new { success = false, message = e });
            logo = l;
        }

        string? seal;
        if (input.SealKey is null) seal = input.SignatoryId is null ? cert.CompanySeal : signatory.SealKey;
        else
        {
            var (k, e) = CertificateFactory.ResolveSeal(input.SealKey, signatory, await branding.SealsAsync(ct));
            if (e is not null) return BadRequest(new { success = false, message = e });
            seal = k;
        }

        var (changes, error) = CertificateFactory.Build(ToFields(input), project, logo, signatory, seal, DateTime.UtcNow);
        if (changes is null) return BadRequest(new { success = false, message = error });

        try
        {
            var diff = Diff(cert, changes);

            cert.ProgramType = changes.ProgramType;
            cert.StudentName = changes.StudentName;
            cert.StudentEmail = changes.StudentEmail;
            cert.College = changes.College;
            cert.RegistrationNumber = changes.RegistrationNumber;
            cert.Domain = changes.Domain;
            cert.TechStack = changes.TechStack;
            cert.ProjectName = changes.ProjectName;
            cert.ProjectDescription = changes.ProjectDescription;
            cert.ProjectLogoUrl = changes.ProjectLogoUrl;
            cert.ProjectId = input.ProjectId ?? cert.ProjectId;
            cert.CompanyLogo = changes.CompanyLogo;
            cert.CompanyLogoId = input.CompanyLogoId ?? cert.CompanyLogoId;
            cert.Signature = changes.Signature;
            cert.SignerName = changes.SignerName;
            cert.SignerDesignation = changes.SignerDesignation;
            cert.SignatoryId = input.SignatoryId ?? cert.SignatoryId;
            cert.CompanySeal = changes.CompanySeal;
            cert.StartDate = changes.StartDate;
            cert.EndDate = changes.EndDate;
            cert.IssueDate = changes.IssueDate;
            cert.Duration = changes.Duration;

            if (diff.Count > 0)
                await audit.AddAsync(User, "Certificate.Updated", $"Certificate {cert.CertificateId} edited ({diff.Count} field(s))", cert, diff, ct);
            await db.SaveChangesAsync(ct);
            return Ok(new { success = true, message = "Certificate updated.", data = cert.ToDto() });
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Update certificate failed");
            return StatusCode(500, new { success = false, message = "Unable to update the certificate." });
        }
    }

    /// <summary>Repair an existing certificate (e.g. one issued before images were stored) by selecting saved assets. ID / QR / link unchanged.</summary>
    [HttpPut("{id:int}/assets")]
    [RequirePermission(PermissionCatalog.CertificatesEdit)]
    public async Task<IActionResult> RepairAssets(int id, [FromBody] AssetRepairRequest? request, CancellationToken ct)
    {
        if (request is null || (request.CompanyLogoId is null && request.ProjectId is null && request.SignatoryId is null && request.SealKey is null))
            return BadRequest(new { success = false, message = "Select at least one asset to apply." });

        var cert = await db.Certificates.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (cert is null) return NotFound(new { success = false, message = "Certificate not found." });

        var before = new { cert.CompanyLogo, cert.ProjectLogoUrl, cert.Signature, cert.CompanySeal, cert.SignerName, cert.SignerDesignation, cert.ProjectName };
        Signatory? signatory = null;

        if (request.CompanyLogoId is not null)
        {
            var (l, e) = await branding.LogoAsync(request.CompanyLogoId, ct);
            if (l is null) return BadRequest(new { success = false, message = e });
            cert.CompanyLogo = l.ImageKey;
            cert.CompanyLogoId = l.Id;
        }
        if (request.ProjectId is not null)
        {
            var (p, e) = await branding.ProjectAsync(request.ProjectId, ct);
            if (p is null) return BadRequest(new { success = false, message = e });
            cert.ProjectLogoUrl = string.IsNullOrWhiteSpace(p.LogoKey) ? null : p.LogoKey;
            cert.ProjectId = p.Id;
            if (request.UpdateProjectText) { cert.ProjectName = p.Name; cert.ProjectDescription = p.Description; }
        }
        if (request.SignatoryId is not null)
        {
            var (s, e) = await branding.SignatoryAsync(request.SignatoryId, ct);
            if (s is null) return BadRequest(new { success = false, message = e });
            signatory = s;
            cert.Signature = s.SignatureKey;
            cert.SignerName = s.FullName;
            cert.SignerDesignation = s.Designation;
            cert.SignatoryId = s.Id;
            cert.CompanySeal = s.SealKey;
        }
        if (request.SealKey is not null)
        {
            var anchor = signatory ?? new Signatory { SealKey = cert.CompanySeal };
            var (k, e) = CertificateFactory.ResolveSeal(request.SealKey, anchor, await branding.SealsAsync(ct));
            if (e is not null) return BadRequest(new { success = false, message = e });
            cert.CompanySeal = k;
        }

        await audit.AddAsync(User, "Certificate.AssetsRepaired", $"Assets of {cert.CertificateId} repaired", cert,
            new { before, after = new { cert.CompanyLogo, cert.ProjectLogoUrl, cert.Signature, cert.CompanySeal, cert.SignerName, cert.SignerDesignation, cert.ProjectName } }, ct);
        await db.SaveChangesAsync(ct);
        return Ok(new { success = true, message = "Certificate assets updated. The ID and QR code are unchanged.", data = cert.ToDto() });
    }

    /* ---------------- revoke / restore / delete ---------------- */

    [HttpPost("{id:int}/revoke")]
    [RequirePermission(PermissionCatalog.CertificatesEdit)]
    public async Task<IActionResult> Revoke(int id, [FromBody] RevokeRequest? request, CancellationToken ct)
    {
        var reason = InputValidator.Clean(request?.Reason);
        if (reason.Length > 300) return BadRequest(new { success = false, message = "Reason is too long (maximum 300 characters)." });

        var cert = await db.Certificates.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (cert is null) return NotFound(new { success = false, message = "Certificate not found." });

        cert.Status = CertificateStatuses.Revoked;
        cert.RevokedReason = reason.Length == 0 ? null : reason;
        cert.RevokedAt = DateTime.UtcNow;
        await audit.AddAsync(User, "Certificate.Revoked", $"Certificate {cert.CertificateId} revoked", cert, new { reason }, ct);
        await db.SaveChangesAsync(ct);
        return Ok(new { success = true, message = "Certificate revoked.", data = cert.ToDto() });
    }

    [HttpPost("{id:int}/restore")]
    [RequirePermission(PermissionCatalog.CertificatesEdit)]
    public async Task<IActionResult> Restore(int id, CancellationToken ct)
    {
        var cert = await db.Certificates.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (cert is null) return NotFound(new { success = false, message = "Certificate not found." });

        cert.Status = CertificateStatuses.Active;
        cert.RevokedReason = null;
        cert.RevokedAt = null;
        await audit.AddAsync(User, "Certificate.Restored", $"Certificate {cert.CertificateId} restored", cert, ct: ct);
        await db.SaveChangesAsync(ct);
        return Ok(new { success = true, message = "Certificate restored.", data = cert.ToDto() });
    }

    [HttpDelete("{id:int}")]
    [RequirePermission(PermissionCatalog.CertificatesDelete)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        var cert = await db.Certificates.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (cert is null) return NotFound(new { success = false, message = "Certificate not found." });

        // The audit row keeps the public ID after the certificate itself is gone.
        await audit.AddAsync(User, "Certificate.Deleted", $"Certificate {cert.CertificateId} ({cert.StudentName}) deleted", cert,
            new { cert.StudentName, cert.ProjectName, cert.ProgramType }, ct);
        db.Certificates.Remove(cert);
        await db.SaveChangesAsync(ct);
        return Ok(new { success = true, message = "Certificate deleted." });
    }

    /* ---------------- images (private container, proxied) ---------------- */

    /// <summary>
    /// Without ?key: the image files already in that Azure folder (for the "choose an existing image" picker).
    /// With ?key: the image itself. The key must match the folder pattern for the kind, so no arbitrary blob can be read.
    /// </summary>
    [HttpGet("assets/{kind}")]
    public async Task<IActionResult> Assets(string kind, [FromQuery] string? key, CancellationToken ct)
    {
        if (!CertificateAssets.IsKind(kind)) return BadRequest(new { success = false, message = "Unknown image type." });
        if (!CanUseAssets(kind)) return StatusCode(403, new { success = false, message = "You do not have permission to do this." });
        if (!assets.Configured) return StatusCode(503, new { success = false, message = "Azure Blob storage is not configured on the server." });

        try
        {
            if (key is not null)
            {
                if (!CertificateAssets.Valid(key, kind)) return BadRequest(new { success = false, message = "Invalid image path." });
                Response.Headers.CacheControl = "private, max-age=3600";
                var bytes = await assets.Read(key, ct);
                return bytes is null ? NotFound() : File(bytes, CertificateAssets.Mime(key));
            }

            Response.Headers.CacheControl = "private, no-store";
            return Ok(await assets.ListAsync(kind, ct));
        }
        catch (Azure.RequestFailedException ex) when (ex.Status == 404) { return NotFound(); }
        catch (Exception ex)
        {
            logger.LogError(ex, "Azure asset read failed");
            return StatusCode(503, new { success = false, message = "Cannot read Azure assets. Check the container and credentials." });
        }
    }

    /// <summary>Retired: images are uploaded on the Company Logos / Projects / Signatories pages.</summary>
    [HttpPost("assets/{kind}")]
    [HttpPost("project-logo")]
    public IActionResult RetiredUpload() => StatusCode(StatusCodes.Status410Gone, new
    {
        success = false,
        message = "Image upload moved to Certificates > Company Logos / Projects / Authorized Signatories. Reload the admin panel."
    });

    private bool CanUseAssets(string kind)
    {
        var issuer = User.HasPermission(PermissionCatalog.CertificatesCreate) || User.HasPermission(PermissionCatalog.CertificatesEdit);
        return kind switch
        {
            "company" => issuer || User.HasPermission(PermissionCatalog.CertificatesLogos),
            "project" => issuer || User.HasPermission(PermissionCatalog.CertificatesProjects),
            "signature" or "seal" => issuer || User.HasPermission(PermissionCatalog.CertificatesSignatories),
            _ => false
        };
    }

    /* ---------------- helpers ---------------- */

    private static CertificateFields ToFields(CertificateInput i) =>
        new(i.StudentName, i.StudentEmail, i.College, i.RegistrationNumber, i.ProgramType, i.Domain, i.TechStack,
            i.StartDate, i.EndDate, i.IssueDate, i.Duration);

    private static List<object> Diff(Certificate a, Certificate b)
    {
        var list = new List<object>();
        void Check(string field, object? from, object? to)
        {
            if (!Equals(from, to)) list.Add(new { field, from = from?.ToString(), to = to?.ToString() });
        }
        Check("studentName", a.StudentName, b.StudentName);
        Check("studentEmail", a.StudentEmail, b.StudentEmail);
        Check("college", a.College, b.College);
        Check("registrationNumber", a.RegistrationNumber, b.RegistrationNumber);
        Check("programType", a.ProgramType, b.ProgramType);
        Check("domain", a.Domain, b.Domain);
        Check("techStack", a.TechStack, b.TechStack);
        Check("projectName", a.ProjectName, b.ProjectName);
        Check("projectDescription", a.ProjectDescription, b.ProjectDescription);
        Check("projectLogo", a.ProjectLogoUrl, b.ProjectLogoUrl);
        Check("companyLogo", a.CompanyLogo, b.CompanyLogo);
        Check("signature", a.Signature, b.Signature);
        Check("signerName", a.SignerName, b.SignerName);
        Check("signerDesignation", a.SignerDesignation, b.SignerDesignation);
        Check("companySeal", a.CompanySeal, b.CompanySeal);
        Check("startDate", a.StartDate, b.StartDate);
        Check("endDate", a.EndDate, b.EndDate);
        Check("issueDate", a.IssueDate, b.IssueDate);
        Check("duration", a.Duration, b.Duration);
        return list;
    }

    private async Task<string> NewIdAsync(string programType, int year, CancellationToken ct)
    {
        for (var attempt = 0; attempt < 20; attempt++)
        {
            var id = CertificateRules.NewCertificateId(programType, year, new HashSet<string>());
            if (!await db.Certificates.AnyAsync(c => c.CertificateId == id, ct)) return id;
        }
        throw new InvalidOperationException("Could not generate a unique certificate ID.");
    }
}
