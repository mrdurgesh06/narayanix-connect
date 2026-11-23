using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using NarayanixConnect.Api.Data;
using NarayanixConnect.Api.Dtos;

namespace NarayanixConnect.Api.Controllers;

/// <summary>Public: anyone (employer, college) can verify a certificate by its ID / QR code.</summary>
[ApiController]
[Route("api/certificates")]
public class CertificateController : ControllerBase
{
    private static readonly Regex IdPattern =
        new(@"^[A-Z0-9-]{8,40}$", RegexOptions.Compiled | RegexOptions.CultureInvariant);

    private readonly AppDbContext _db;
    private readonly ILogger<CertificateController> _logger;

    public CertificateController(AppDbContext db, ILogger<CertificateController> logger)
    {
        _db = db;
        _logger = logger;
    }

    // Strict per-IP limit ("verify" policy in Program.cs) so nobody can try IDs in bulk.
    [HttpGet("verify/{id}")]
    [EnableRateLimiting("verify")]
    public async Task<IActionResult> Verify(string id)
    {
        var certificateId = (id ?? string.Empty).Trim().ToUpperInvariant();

        if (!IdPattern.IsMatch(certificateId))
        {
            return NotFound(new { success = false, message = "Certificate not found." });
        }

        try
        {
            var cert = await _db.Certificates.AsNoTracking()
                .FirstOrDefaultAsync(c => c.CertificateId == certificateId);

            if (cert is null)
            {
                return NotFound(new { success = false, message = "Certificate not found." });
            }

            // A revoked certificate is still returned (status = Revoked) so the verify page can say so.
            return Ok(new { success = true, data = cert.ToPublicDto() });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Verify certificate failed");
            return StatusCode(500, new { success = false, message = "Unable to verify right now. Please try again." });
        }
    }
}
