import { Link } from "react-router-dom";

/** Shown for any address that is not a page of the website. The server also answers 404 for these. */
function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center bg-slate-100 px-6 py-20 text-center">

      <p className="text-8xl font-bold text-blue-600" aria-hidden="true">
        404
      </p>

      <h1 className="mt-4 text-3xl font-bold">
        Page Not Found
      </h1>

      <p className="mt-3 text-gray-500">
        The page you are looking for doesn't exist.
      </p>

      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Link
          to="/"
          className="rounded-xl bg-blue-600 px-8 py-3 text-white hover:bg-blue-700"
        >
          Go Home
        </Link>
        <Link to="/services" className="rounded-xl border border-slate-300 px-6 py-3 text-slate-700 hover:bg-white">
          Our Services
        </Link>
        <Link to="/contact" className="rounded-xl border border-slate-300 px-6 py-3 text-slate-700 hover:bg-white">
          Contact Us
        </Link>
      </div>

    </div>
  );
}

export default NotFound;
