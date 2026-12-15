import { lazy, Suspense } from "react";
import { createBrowserRouter, Outlet, RouterProvider, ScrollRestoration, useLocation } from "react-router-dom";
import { Footer, Navbar, SkeletonGroup, Skeleton, Toaster } from "@/components";
import LandingPage from "@/features/landing/LandingPage";
import ModelInfoPage from "@/features/model-info/ModelInfoPage";
import NotFoundPage from "@/features/NotFoundPage";

// /peta is lazy: MapLibre must stay out of the initial bundle (PRD Phase 3, step 9).
// /dashboard is lazy too: Recharts joins it in Phase 7.
const MapPage = lazy(() => import("@/features/map-explorer/MapPage"));
const DashboardPage = lazy(() => import("@/features/dashboard/DashboardPage"));
const ComponentGallery = import.meta.env.DEV ? lazy(() => import("@/features/dev/ComponentGallery")) : null;

function RouteFallback() {
  return (
    <SkeletonGroup label="Memuat halaman" className="page-container pt-10">
      <Skeleton className="h-8 w-64" />
      <Skeleton className="mt-3 h-4 w-96 max-w-full" />
      <Skeleton className="mt-8 h-80 w-full" rounded="lg" />
    </SkeletonGroup>
  );
}

function AppLayout() {
  const { pathname } = useLocation();
  const fullBleed = pathname.startsWith("/peta");
  return (
    // the map page is an app screen: exactly one viewport tall, nothing scrolls but its own panels
    <div className={fullBleed ? "flex h-dvh flex-col overflow-hidden" : "flex min-h-dvh flex-col"}>
      <a
        href="#konten"
        className="sr-only z-50 rounded-md bg-card px-3 py-2 text-[length:var(--text-sm)] font-semibold text-primary shadow-float focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Lewati ke konten
      </a>
      <Navbar />
      {/* at least one screen tall: while a page loads, its skeleton is short and the footer would show, then jump (CLS) */}
      <main id="konten" className={fullBleed ? "flex min-h-0 flex-1 flex-col" : "min-h-[calc(100vh-var(--navbar-h))] flex-1"}>
        <Suspense fallback={<RouteFallback />}>
          <Outlet />
        </Suspense>
      </main>
      {fullBleed ? null : <Footer />}
      <Toaster />
      <ScrollRestoration />
    </div>
  );
}

const router = createBrowserRouter([
  {
    element: <AppLayout />,
    children: [
      { path: "/", element: <LandingPage /> },
      { path: "/peta", element: <MapPage /> },
      { path: "/dashboard", element: <DashboardPage /> },
      { path: "/metodologi", element: <ModelInfoPage /> },
      ...(ComponentGallery ? [{ path: "/_komponen", element: <ComponentGallery /> }] : []),
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);

export default function App() {
  return <RouterProvider router={router} future={{ v7_startTransition: true }} />;
}
