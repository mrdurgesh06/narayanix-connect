import { useLayoutEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";

import "./certificate.css";
import logoFull from "../assets/logo-full.png";
import { useSettings } from "../context/SettingsContext";
import {
  DEFAULT_BRANDING,
  durationAdjective,
  durationOf,
  formatDate,
  verifyUrl,
  type Branding,
  type PublicCertificate,
} from "../api/certificates";

/** Ready-to-use image URLs. Admin screens pass these (object URLs of the private Azure images); the public
 *  verify page omits them and the images are read from the public certificate-image endpoint instead. */
export type CertificateImages = {
  company?: string | null;
  project?: string | null;
  signature?: string | null;
  seal?: string | null;
};

// 297mm in CSS pixels (96 dpi).
const PAGE_WIDTH_PX = (297 * 96) / 25.4;

/** The certificate itself: a fixed A4-landscape page. */
export function CertificatePage({
  cert, images, branding = DEFAULT_BRANDING,
}: { cert: PublicCertificate; images?: CertificateImages; branding?: Branding }) {
  const { settings } = useSettings();

  const isTraining = cert.programType === "Training";
  const duration = durationOf(cert);
  const durationAdj = duration ? durationAdjective(duration) : "";
  const programWord = isTraining ? "Training" : "Internship";

  const nameClass =
    cert.studentName.length > 38 ? "name s" : cert.studentName.length > 26 ? "name m" : "name";

  const base = (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(/\/+$/, "");
  const image = (kind: string) => base + "/api/certificates/" + encodeURIComponent(cert.certificateId) + "/image/" + kind;
  const active = cert.status === "Active";
  let company: string;
  let projectImage: string | null | undefined;
  let signature: string;
  let seal: string;
  if (images) {
    company = images.company || logoFull;
    projectImage = images.project;
    signature = images.signature ?? "";
    seal = images.seal ?? "";
  } else {
    company = active && cert.companyLogo ? image("company") : logoFull;
    projectImage = active && cert.projectLogoUrl?.startsWith("project/") ? image("project") : active ? cert.projectLogoUrl : null;
    signature = active && cert.signature ? image("signature") : "";
    seal = active && cert.companySeal ? image("seal") : "";
  }
  const watermark = branding.watermarkMode === "none" ? null : branding.watermarkMode === "company" ? company : projectImage || company;
  const orgName = branding.organizationName || DEFAULT_BRANDING.organizationName;
  const orgUpper = orgName.toUpperCase();

  const project = (
    <>
      <b>{cert.projectName}</b>
      {cert.projectDescription ? <>, {cert.projectDescription},</> : null}
    </>
  );

  return (
    <div className="nxc-cert">
      <div className="b1" />
      <div className="b2" />

      <svg className="geo" viewBox="0 0 297 210" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <pattern id="nxc-dots" width="12" height="12" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r=".45" className="dot" />
          </pattern>
        </defs>
        <rect width="297" height="210" fill="url(#nxc-dots)" />
        <path className="ln" d="M0 170 L70 130 L120 150 L190 100 L297 140" fill="none" />
        <path className="ln" d="M297 20 L240 50 L200 30 L150 60" fill="none" />
      </svg>

      {watermark ? <img className="wm" src={watermark} onError={e => { e.currentTarget.hidden = true; }} alt="" /> : null}

      <header>
        <img className="logo-main" src={company} onError={e => { e.currentTarget.onerror = null; if (e.currentTarget.getAttribute("src") !== logoFull) e.currentTarget.src = logoFull; }} alt={orgName} />

        <div className="hc">
          <div className="co">{orgUpper}</div>
          <h1>CERTIFICATE OF {programWord.toUpperCase()} COMPLETION</h1>
          <div className="sub">
            {durationAdj ? `${durationAdj.replace(/^./, (c) => c.toUpperCase())} ` : ""}
            {isTraining ? "Training Program" : "Technical Internship"}
          </div>
        </div>

        {/* Optional project logo. Without one, an empty block keeps the title centred. */}
        <div className="proj">
          {projectImage ? (
            <>
              <span>PROJECT</span>
              <img src={projectImage} onError={e => { e.currentTarget.hidden = true; }} alt={cert.projectName} />
            </>
          ) : null}
        </div>
      </header>

      <main>
        <p className="cert">This is to certify that</p>
        <div className={nameClass}>{cert.studentName}</div>
        <div className="college">{cert.college}</div>

        <p className="body">
          has successfully completed a {durationAdj ? `${durationAdj} ` : ""}
          {isTraining ? (
            <>
              training program in <b>{cert.domain}</b>
            </>
          ) : (
            "technical internship"
          )}{" "}
          with <b>{orgName}</b> from <b>{formatDate(cert.startDate)}</b> to{" "}
          <b>{formatDate(cert.endDate)}</b>.
        </p>

        {isTraining ? (
          <p className="body">
            During the training, the student worked on {project} and gained practical knowledge of{" "}
            <b>{cert.techStack}</b>, including hands-on exercises, project workflows, and assigned
            technical tasks. The student demonstrated dedication, willingness to learn, and
            professional conduct throughout the training program.
          </p>
        ) : (
          <p className="body">
            During the internship, the student worked on {project} and gained practical exposure to{" "}
            <b>
              {cert.domain} ({cert.techStack})
            </b>
            , including relevant software development practices, project workflows, and assigned
            technical responsibilities. The student demonstrated dedication, willingness to learn,
            and professional conduct while completing the assigned internship activities.
          </p>
        )}

        <p className="body">
          We appreciate the student&rsquo;s contribution and wish them continued success in their
          professional journey.
        </p>
      </main>

      <div className="fields">
        <div>
          <span>{programWord} {isTraining ? "Course" : "Domain"}</span>
          <b>{cert.domain}</b>
        </div>
        <div>
          <span>Duration</span>
          <b>{duration || "—"}</b>
        </div>
        <div>
          <span>Project</span>
          <b>{cert.projectName}</b>
        </div>
        <div>
          <span>Certificate ID</span>
          <b>{cert.certificateId}</b>
        </div>
        <div>
          <span>Issue Date</span>
          <b>{formatDate(cert.issueDate)}</b>
        </div>
      </div>

      <footer>
        <div className="qr">
          <div className="qrbox">
            <QRCodeSVG value={verifyUrl(cert.certificateId, branding)} level="M" marginSize={0} />
          </div>
          <span>Scan to verify</span>
        </div>

        <div className="seal">{seal ? <img src={seal} onError={e => { e.currentTarget.hidden = true; }} alt="Company seal" /> : null}</div>

        <div className="sig">
          <div className="sl">{signature ? <img src={signature} alt="Signature unavailable" /> : null}</div>
          <b>{cert.signerName}</b>
          <i>{cert.signerDesignation}</i>
          <em>{orgName}</em>
        </div>
      </footer>

      <div className="foot">
        {branding.websiteText} &nbsp;|&nbsp; {settings.email}
      </div>

      {cert.status === "Revoked" ? <div className="revoked">REVOKED</div> : null}
    </div>
  );
}

/**
 * Shows the certificate scaled to the width of its container (works on phones too).
 * `window.print()` prints only this element, unscaled, on one A4 landscape page (see certificate.css).
 */
export default function CertificateView({
  cert, images, branding,
}: { cert: PublicCertificate; images?: CertificateImages; branding?: Branding }) {
  const holder = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const el = holder.current;
    if (!el) return;

    const update = () => setScale(Math.min(1, el.clientWidth / PAGE_WIDTH_PX));
    update();

    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={holder} className="w-full">
      <div style={{ height: `calc(210mm * ${scale})`, overflow: "hidden" }}>
        <div
          className="nxc-print-root"
          style={{ width: "297mm", height: "210mm", transform: `scale(${scale})`, transformOrigin: "top left" }}
        >
          <CertificatePage cert={cert} images={images} branding={branding} />
        </div>
      </div>
    </div>
  );
}
