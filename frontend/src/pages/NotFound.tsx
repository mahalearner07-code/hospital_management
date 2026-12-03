import { Link } from "react-router-dom";
import { Compass } from "lucide-react";
import { btnPrimary } from "../lib/styles";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <div className="grid h-14 w-14 place-items-center rounded-2xl bg-primary-50 text-primary-600">
        <Compass className="h-7 w-7" />
      </div>
      <h1 className="mt-4 text-2xl font-bold text-navy">Page not found</h1>
      <p className="mt-1 max-w-sm text-sm text-slate-500">
        The page you are looking for does not exist or may have been moved. Use the sidebar to continue working.
      </p>
      <Link to="/dashboard" className={`${btnPrimary} mt-5`}>
        Back to dashboard
      </Link>
    </div>
  );
}
