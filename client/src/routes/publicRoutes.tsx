import { Route } from "react-router-dom";

import MainLayout from "../layouts/MainLayout";
import Home from "../pages/Home";
import About from "../pages/About";
import ServicesPage from "../pages/ServicesPage";
import IndustriesPage from "../pages/IndustriesPage";
import Contact from "../pages/Contact";
import Proposal from "../pages/Proposal";
import FAQ from "../pages/FAQ";
import VerifyCertificate from "../pages/VerifyCertificate";
import NotFound from "../components/NotFound";

/**
 * The public website. Shared by the browser app (App.tsx) and the build-time prerender (entry-server.tsx)
 * so both always render the same pages. The last route is a real "not found" page for unknown URLs.
 */
export const publicRoutes = (
  <Route element={<MainLayout />}>
    <Route path="/" element={<Home />} />
    <Route path="/about" element={<About />} />
    <Route path="/services" element={<ServicesPage />} />
    <Route path="/industries" element={<IndustriesPage />} />
    <Route path="/contact" element={<Contact />} />
    <Route path="/proposal" element={<Proposal />} />
    <Route path="/faq" element={<FAQ />} />
    {/* Certificate verification (the QR code on every certificate opens /verify/<ID>) */}
    <Route path="/verify" element={<VerifyCertificate />} />
    <Route path="/verify/:id" element={<VerifyCertificate />} />
    <Route path="*" element={<NotFound />} />
  </Route>
);
