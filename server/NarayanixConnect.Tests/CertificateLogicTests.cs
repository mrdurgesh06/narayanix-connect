using NarayanixConnect.Api.Entities;
using NarayanixConnect.Api.Services;
using Xunit;

namespace NarayanixConnect.Tests;

/// <summary>Pure-logic tests: no database, no Azure.</summary>
public class CertificateRulesTests
{
    [Theory]
    [InlineData("2026-01-01", "2026-03-31", "3 Months")]
    [InlineData("2026-01-01", "2026-01-31", "1 Month")]
    [InlineData("2026-01-01", "2026-01-21", "3 Weeks")]
    [InlineData("2026-01-01", "2026-01-05", "5 Days")]
    [InlineData("2026-01-01", "2026-01-01", "1 Day")]
    public void Duration_is_calculated_from_dates(string start, string end, string expected) =>
        Assert.Equal(expected, CertificateRules.CalcDuration(DateOnly.Parse(start), DateOnly.Parse(end)));

    [Fact]
    public void Dates_must_be_iso_format()
    {
        Assert.True(CertificateRules.TryDate("2026-02-28", out _));
        Assert.False(CertificateRules.TryDate("28/02/2026", out _));
        Assert.False(CertificateRules.TryDate("2026-02-30", out _));
        Assert.False(CertificateRules.TryDate(null, out _));
    }

    [Fact]
    public void Today_uses_india_time()
    {
        // 20:00 UTC on 13 Dec is already 14 Dec 01:30 in India.
        Assert.Equal(new DateOnly(2026, 12, 14), CertificateRules.TodayIndia(new DateTime(2026, 12, 13, 20, 0, 0, DateTimeKind.Utc)));
    }

    [Fact]
    public void Duplicate_keys_ignore_case_spacing_and_punctuation()
    {
        var a = CertificateRules.DuplicateKeys("Aarav  Sharma", null, "IIT Delhi", "Internship", "SCORAM");
        var b = CertificateRules.DuplicateKeys("aarav sharma.", null, "iit delhi", "internship", "scoram");
        Assert.Equal(a, b);
        Assert.Single(a);
    }

    [Fact]
    public void Duplicate_keys_include_email_and_differ_by_project_or_type()
    {
        var withEmail = CertificateRules.DuplicateKeys("A B", "A@B.com", "X", "Internship", "P");
        Assert.Equal(2, withEmail.Count);
        Assert.Contains("e|a@b.com|internship|p", withEmail);
        Assert.NotEqual(CertificateRules.DuplicateKeys("A B", null, "X", "Internship", "P"), CertificateRules.DuplicateKeys("A B", null, "X", "Training", "P"));
        Assert.NotEqual(CertificateRules.DuplicateKeys("A B", null, "X", "Internship", "P"), CertificateRules.DuplicateKeys("A B", null, "X", "Internship", "Q"));
    }

    [Fact]
    public void Certificate_ids_have_the_public_format_and_are_unique()
    {
        var used = new HashSet<string>();
        for (var i = 0; i < 2000; i++)
        {
            var id = CertificateRules.NewCertificateId(i % 2 == 0 ? "Internship" : "Training", 2026, used);
            Assert.Matches(@"^NXC-(INT|TRN)-2026-[A-HJ-NP-Z2-9]{6}$", id);
        }
        Assert.Equal(2000, used.Count);
    }

    [Theory]
    [InlineData("NarayaniX Connect", "NARAYANIX-CONNECT")]
    [InlineData("  Dialoo!  ", "DIALOO")]
    [InlineData("", "PROJECT")]
    public void Project_code_is_derived_from_name(string name, string expected) =>
        Assert.Equal(expected, CertificateRules.ProjectCodeFrom(name));

    [Fact]
    public void Slug_is_blob_safe()
    {
        Assert.Equal("narayanix-logo", CertificateRules.Slug("  NarayaniX / Logo  "));
        Assert.Equal("image", CertificateRules.Slug("???"));
    }

    private sealed record P(string Code, string Name);

    [Fact]
    public void Project_matching_uses_code_then_name_then_normalised_name()
    {
        var list = new[] { new P("SCORAM", "SCORAM"), new P("NARAYANIX-CONNECT", "NarayaniX Connect") };
        Assert.Equal("SCORAM", CertificateRules.MatchByCodeOrName(list, " scoram ", x => x.Code, x => x.Name)?.Code);
        Assert.Equal("NARAYANIX-CONNECT", CertificateRules.MatchByCodeOrName(list, "narayanix  connect.", x => x.Code, x => x.Name)?.Code);
        Assert.Null(CertificateRules.MatchByCodeOrName(list, "Unknown", x => x.Code, x => x.Name));
        Assert.Null(CertificateRules.MatchByCodeOrName(list, "", x => x.Code, x => x.Name));
    }

    [Theory]
    [InlineData("0123456789abcdef", true)]
    [InlineData("short", false)]
    [InlineData("has space 0123456789", false)]
    public void Request_key_pattern(string key, bool ok) => Assert.Equal(ok, CertificateRules.RequestKeyPattern.IsMatch(key));
}

public class ImageInspectorTests
{
    private static byte[] Png(int w, int h, byte colorType)
    {
        var b = new List<byte> { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, (byte)'I', (byte)'H', (byte)'D', (byte)'R' };
        b.AddRange(new[] { (byte)(w >> 24), (byte)(w >> 16), (byte)(w >> 8), (byte)w });
        b.AddRange(new[] { (byte)(h >> 24), (byte)(h >> 16), (byte)(h >> 8), (byte)h });
        b.AddRange(new byte[] { 8, colorType, 0, 0, 0, 0, 0, 0, 0 });
        return b.ToArray();
    }

    [Fact]
    public void Accepts_png_and_detects_alpha()
    {
        Assert.True(ImageInspector.TryInspect(Png(400, 200, 6), out var info, out _));
        Assert.Equal("png", info!.Extension.TrimStart('.'));
        Assert.Equal(400, info.Width);
        Assert.True(info.HasTransparency);
        Assert.True(ImageInspector.TryInspect(Png(400, 200, 2), out var opaque, out _));
        Assert.False(opaque!.HasTransparency);
    }

    [Fact]
    public void Rejects_svg_html_and_garbage()
    {
        Assert.False(ImageInspector.TryInspect("<svg xmlns='http://www.w3.org/2000/svg'></svg>"u8, out _, out var e1));
        Assert.False(string.IsNullOrEmpty(e1));
        Assert.False(ImageInspector.TryInspect("<html><script>alert(1)</script></html>"u8, out _, out _));
        Assert.False(ImageInspector.TryInspect(new byte[] { 1, 2, 3 }, out _, out _));
    }

    [Fact]
    public void Rejects_tiny_and_huge_images()
    {
        Assert.False(ImageInspector.TryInspect(Png(2, 2, 6), out _, out _));
        Assert.False(ImageInspector.TryInspect(Png(9000, 100, 6), out _, out _));
        Assert.False(ImageInspector.TryInspect(Png(7000, 7000, 6), out _, out _));
    }
}

public class AssetKeyTests
{
    [Theory]
    [InlineData("company/logo-v20261213101500-1a2b3c4d.png", "company", true)]
    [InlineData("signature/sig.png", "signature", true)]
    [InlineData("seals/seal.webp", "seal", true)]
    [InlineData("company/../setup/profiles.json", "company", false)]
    [InlineData("setup/profiles.json", "company", false)]
    [InlineData("signature/sig.png", "company", false)]
    [InlineData("certificates/x.png", "company", false)]
    [InlineData("company/a.svg", "company", false)]
    public void Only_images_in_the_right_folder_are_readable(string key, string kind, bool ok) =>
        Assert.Equal(ok, CertificateAssets.Valid(key, kind));

    [Fact]
    public void New_keys_are_unique_and_always_valid()
    {
        var a = CertificateAssets.NewKey("company", "My Logo", ".png", DateTime.UtcNow);
        var b = CertificateAssets.NewKey("company", "My Logo", ".png", DateTime.UtcNow);
        Assert.NotEqual(a, b);
        Assert.True(CertificateAssets.Valid(a, "company"));
    }
}

public class CertificateFactoryTests
{
    private static readonly Project Proj = new() { Id = 3, Name = "SCORAM", Description = "EdTech", LogoKey = "project/s.png", DefaultDomain = "Full-Stack", TechStack = "React, .NET" };
    private static readonly Signatory Sig = new() { Id = 2, FullName = "A Founder", Designation = "CEO", SignatureKey = "signature/a.png", SealKey = "seals/s.png" };
    private static readonly CompanyLogo Logo = new() { Id = 1, Name = "Main", ImageKey = "company/l.png" };

    private static CertificateFields Fields(string? domain = null) =>
        new("Aarav Sharma", "A@x.com", "IIT", "R1", "Internship", domain, null, "2026-01-01", "2026-03-31", null, null);

    [Fact]
    public void Snapshot_copies_master_data_and_uses_project_defaults()
    {
        var (c, err) = CertificateFactory.Build(Fields(), Proj, Logo, Sig, Sig.SealKey, DateTime.UtcNow);
        Assert.Null(err);
        Assert.Equal("SCORAM", c!.ProjectName);
        Assert.Equal("Full-Stack", c.Domain);
        Assert.Equal("React, .NET", c.TechStack);
        Assert.Equal("company/l.png", c.CompanyLogo);
        Assert.Equal("signature/a.png", c.Signature);
        Assert.Equal("seals/s.png", c.CompanySeal);
        Assert.Equal("a@x.com", c.StudentEmail);
        Assert.Equal(3, c.ProjectId);
    }

    [Fact]
    public void Rejects_bad_dates_email_and_missing_fields()
    {
        Assert.NotNull(CertificateFactory.Build(Fields() with { EndDate = "2025-12-31" }, Proj, Logo, Sig, null, DateTime.UtcNow).Error);
        Assert.NotNull(CertificateFactory.Build(Fields() with { StudentEmail = "nope" }, Proj, Logo, Sig, null, DateTime.UtcNow).Error);
        Assert.NotNull(CertificateFactory.Build(Fields() with { StudentName = " " }, Proj, Logo, Sig, null, DateTime.UtcNow).Error);
        Assert.NotNull(CertificateFactory.Build(Fields() with { ProgramType = "Other" }, Proj, Logo, Sig, null, DateTime.UtcNow).Error);
    }

    [Fact]
    public void Seal_resolution_follows_signatory_none_or_registered()
    {
        var registered = new[] { "seals/other.png" };
        Assert.Equal("seals/s.png", CertificateFactory.ResolveSeal(null, Sig, registered).Key);
        Assert.Null(CertificateFactory.ResolveSeal("none", Sig, registered).Key);
        Assert.Equal("seals/other.png", CertificateFactory.ResolveSeal("seals/other.png", Sig, registered).Key);
        Assert.NotNull(CertificateFactory.ResolveSeal("seals/unregistered.png", Sig, registered).Error);
        Assert.NotNull(CertificateFactory.ResolveSeal("setup/profiles.json", Sig, registered).Error);
    }
}
